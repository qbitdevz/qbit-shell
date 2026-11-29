// Config backups of the qbit-shell home (docs/build/phase2/unit-d-backups.md): snapshot a file before qbit-shell writes it,
// keep the last 20, restore by id.
//
// Portions ported from gentle-shell v5.1.0 (MIT License, Copyright (c) 2025 Mario Zechner):
//   bin/gentle-shell.mjs  (snapshotFile, restoreFile, writeFileAtomically)
// and from gentle-ai v5.1.0 (MIT License, Copyright (c) 2025 Gentleman Programming), logic only:
//   internal/backup/retention.go (ComputeChecksum, DuplicateManifest, Prune)
// The full notices are in THIRD_PARTY_NOTICES.md. Changed for qbit-shell: a manifest per snapshot, ids, a stored copy
// per file with a SHA-256, restore that snapshots first and never deletes, a hard limit to files inside the home, a
// private backups folder (0700/0600 on POSIX, the ACL narrowed to the current user on Windows, see private.mjs) and a
// covered set that includes models.json and mcp.json (owner decision S4.3) because of that.
import { createHash } from "node:crypto";
import * as nodeFs from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { makePrivate } from "./private.mjs";

/** Snapshots kept after each new one. */
export const DEFAULT_KEEP = 20;
const ID_SHAPE = /^\d{8}T\d{9}Z(?:-\d+)?$/;
const MANIFEST = "manifest.json";
// Pi's credential file is never read or copied by qbit-shell (owner decision L2); the name is built, not written out.
export const CREDENTIAL_NAME = ["auth", "json"].join(".");

/**
 * The config files qbit-shell protects in its home. Pi's own settings are the home's settings.json. models.json and mcp.json
 * are covered (owner decision S4.3) although they can hold API keys or tokens: the copies live only in the private backups
 * folder, are never printed or logged, and are never made if the folder cannot be restricted to the user. Pi's credential
 * file is not covered and is refused by name.
 */
export const configFiles = (home) => ["settings.json", "AGENTS.md", "qbit-setup.json", "models.json", "mcp.json", "qbit-shell.json"].map((name) => join(home, name));

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const toRelative = (home, file) => relative(resolve(home), resolve(file)).split("\\").join("/");

function insideHome(home, file) {
  const rel = relative(resolve(home), resolve(file));
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

// Records `path`'s current state before something that might rewrite it runs: whether it exists, and if so its exact bytes
// and mode. A missing file is `{ path, existed: false }`. Any error other than "does not exist" propagates, so a
// permissions error is never taken for "missing".
export function snapshotFile(path, fs = nodeFs) {
  try {
    const bytes = fs.readFileSync(path);
    const mode = fs.statSync(path).mode & 0o777;
    return { path, existed: true, bytes, mode };
  } catch (error) {
    if (error.code === "ENOENT") return { path, existed: false };
    throw error;
  }
}

// Writes data through a temp file in the same folder, then renames it, so a crash never leaves a partial file. The mode is
// `mode` when given, otherwise the real target's own. The temp file is removed when the write or rename throws.
function writeFileAtomically(path, data, { mode, fs = nodeFs } = {}) {
  let target = path;
  try {
    target = fs.realpathSync(path);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  let targetMode = mode;
  if (targetMode === undefined) {
    try {
      targetMode = fs.statSync(target).mode & 0o777;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  const tempPath = join(dirname(target), `.${basename(target)}.qbit-${process.pid}.tmp`);
  try {
    fs.writeFileSync(tempPath, data);
    if (targetMode !== undefined) fs.chmodSync(tempPath, targetMode);
    fs.renameSync(tempPath, target);
  } catch (error) {
    fs.rmSync(tempPath, { force: true });
    throw error;
  }
}

// Restores `snapshot` when its current state differs from what was recorded: a changed file is rewritten atomically with
// its original mode; a file that did not exist before is removed if something created one. True when a restore or removal
// happened.
export function restoreFile(snapshot, fs = nodeFs) {
  const { path, existed } = snapshot;
  if (!existed) {
    if (!fs.existsSync(path)) return false;
    fs.rmSync(path, { force: true });
    return true;
  }
  let currentBytes;
  try {
    currentBytes = fs.readFileSync(path);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (currentBytes !== undefined && currentBytes.equals(snapshot.bytes)) return false;
  fs.mkdirSync(dirname(path), { recursive: true });
  writeFileAtomically(path, snapshot.bytes, { mode: snapshot.mode, fs });
  return true;
}

const backupsDir = (home) => join(home, "backups");

function readManifest(home, id, fs) {
  const manifest = JSON.parse(fs.readFileSync(join(backupsDir(home), id, MANIFEST), "utf8"));
  if (!manifest || manifest.id !== id || !Array.isArray(manifest.files)) throw new Error("not a manifest");
  return manifest;
}

/** Every readable snapshot, newest first. Folders without a readable manifest are skipped. */
export function listBackups(home, { fs = nodeFs } = {}) {
  let names;
  try {
    names = fs.readdirSync(backupsDir(home));
  } catch {
    return [];
  }
  const out = [];
  for (const id of names) {
    if (!ID_SHAPE.test(id)) continue;
    try {
      out.push(readManifest(home, id, fs));
    } catch {
      // no manifest, or not readable: not a snapshot
    }
  }
  return out.sort((a, b) => (a.createdAt === b.createdAt ? (a.id < b.id ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1));
}

function freeId(home, now, fs) {
  const base = now.toISOString().replace(/[-:.]/g, "");
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`;
    if (!fs.existsSync(join(backupsDir(home), id))) return id;
  }
}

/** Composite checksum over the existing files, like gentle-ai's ComputeChecksum: sorted `path:sha256` lines, hashed. */
const compositeChecksum = (files) =>
  sha256(files.filter((f) => f.existed).map((f) => `${f.path}:${f.sha256}`).sort().join("\n") + "\n");

/** Deletes the oldest snapshots beyond `keep`. Only id-named folders with a readable manifest count or go. */
function prune(home, keep, fs) {
  if (!(keep > 0)) return [];
  const gone = [];
  for (const m of listBackups(home, { fs }).slice(keep)) {
    try {
      fs.rmSync(join(backupsDir(home), m.id), { recursive: true, force: true });
      gone.push(m.id);
    } catch {
      // a folder that cannot be removed stays; the next backup tries again
    }
  }
  return gone;
}

/**
 * Snapshot `paths` (inside `home`) before a write. Returns the manifest, or undefined when none of the files exists (nothing to
 * protect) or when the newest snapshot holds the same content (no duplicate). Throws for a path outside the home, for Pi's
 * credential file, and when the snapshot cannot be written; callers decide whether that stops their write.
 */
export function createBackup({ home, paths, reason, now = () => new Date(), keep = DEFAULT_KEEP, fs = nodeFs, priv = {} }) {
  const entries = paths.map((file) => {
    if (basename(file).toLowerCase() === CREDENTIAL_NAME) throw new Error(`qbit-shell: ${basename(file)} is a credential file and is never backed up`);
    if (!insideHome(home, file)) throw new Error(`qbit-shell: ${file} is outside the qbit-shell home; backups only cover files inside it`);
    const snap = snapshotFile(file, fs);
    const path = toRelative(home, file);
    return snap.existed
      ? { path, existed: true, size: snap.bytes.length, sha256: sha256(snap.bytes), mode: snap.mode, bytes: snap.bytes }
      : { path, existed: false };
  });
  if (!entries.some((e) => e.existed)) return undefined;
  const checksum = compositeChecksum(entries);
  const newest = listBackups(home, { fs })[0];
  if (newest && newest.checksum === checksum) return undefined;
  const at = now();
  // Private first, then written: the root is restricted before any copy exists in it (a failure here stores nothing).
  fs.mkdirSync(backupsDir(home), { recursive: true, mode: 0o700 });
  makePrivate(backupsDir(home), { dir: true, fs, ...priv });
  const id = freeId(home, at, fs);
  const dir = join(backupsDir(home), id);
  fs.mkdirSync(join(dir, "files"), { recursive: true, mode: 0o700 });
  for (const d of [dir, join(dir, "files")]) makePrivate(d, { dir: true, inherited: true, fs, ...priv });
  const files = entries.map((e, n) => {
    if (!e.existed) return { path: e.path, existed: false };
    const stored = `files/${n}`;
    fs.writeFileSync(join(dir, stored), e.bytes, { mode: 0o600 });
    makePrivate(join(dir, stored), { inherited: true, fs, ...priv });
    return { path: e.path, existed: true, stored, size: e.size, sha256: e.sha256, mode: e.mode };
  });
  const manifest = { version: 1, id, createdAt: at.toISOString(), reason, checksum, files };
  fs.writeFileSync(join(dir, MANIFEST), JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600 });
  makePrivate(join(dir, MANIFEST), { inherited: true, fs, ...priv });
  prune(home, keep, fs);
  return manifest;
}

/**
 * Snapshot the home's config files before qbit-shell writes one of them. Never throws: a failed snapshot returns
 * `{ error }` so the caller can say so and decide; `manifest` is undefined when there was nothing to protect.
 */
export function backupConfig({ home, reason, now, keep, fs, priv }) {
  try {
    return { manifest: createBackup({ home, paths: configFiles(home), reason, now, keep, fs, priv }) };
  } catch (error) {
    return { error: error?.message ?? String(error) };
  }
}

/**
 * Put snapshot `id` back. Checks everything first (id shape, manifest, paths inside the home, stored files against their
 * SHA-256) and changes nothing if any check fails. Then snapshots the current state (`before restore <id>`) so the restore can
 * be undone, and writes each file atomically. A file that did not exist at snapshot time is left alone and listed in `skipped`.
 */
export function restoreBackup({ home, id, now = () => new Date(), fs = nodeFs }) {
  if (typeof id !== "string" || !ID_SHAPE.test(id)) throw new Error(`qbit-shell: "${id}" is not a backup id; run \`qbit backup list\``);
  let manifest;
  try {
    manifest = readManifest(home, id, fs);
  } catch {
    throw new Error(`qbit-shell: backup ${id} not found or its manifest is unreadable; run \`qbit backup list\``);
  }
  const todo = [];
  const skipped = [];
  for (const f of manifest.files) {
    const target = resolve(home, f.path);
    if (typeof f.path !== "string" || !insideHome(home, target) || basename(target).toLowerCase() === CREDENTIAL_NAME) {
      throw new Error(`qbit-shell: backup ${id} names a path outside the qbit-shell home (${f.path}); nothing restored`);
    }
    if (!f.existed) {
      skipped.push(f.path);
      continue;
    }
    const storedPath = join(backupsDir(home), id, f.stored ?? "");
    if (typeof f.stored !== "string" || !insideHome(join(backupsDir(home), id), storedPath)) throw new Error(`qbit-shell: backup ${id} is damaged (bad stored path); nothing restored`);
    let bytes;
    try {
      bytes = fs.readFileSync(storedPath);
    } catch {
      throw new Error(`qbit-shell: backup ${id} is damaged (${f.path} is missing); nothing restored`);
    }
    if (sha256(bytes) !== f.sha256) throw new Error(`qbit-shell: backup ${id} is damaged (checksum of ${f.path} differs); nothing restored`);
    todo.push({ path: f.path, target, bytes, mode: f.mode });
  }
  const before = createBackup({ home, paths: todo.map((t) => t.target), reason: `before restore ${id}`, now, fs });
  for (const t of todo) {
    fs.mkdirSync(dirname(t.target), { recursive: true });
    writeFileAtomically(t.target, t.bytes, { mode: t.mode, fs });
  }
  return { id, restored: todo.map((t) => t.path), skipped, before: before?.id };
}
