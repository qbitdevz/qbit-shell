// Unit (d): config backups of the qbit-shell home (docs/build/phase2/unit-d-backups.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CREDENTIAL_NAME, DEFAULT_KEEP, backupConfig, configFiles, createBackup, listBackups, restoreBackup, restoreFile, snapshotFile } from "../bin/backup.mjs";
import { root } from "./helpers/env.mjs";

function home() {
  const dir = mkdtempSync(join(tmpdir(), "qbit-backup-"));
  mkdirSync(join(dir, "agent"));
  return join(dir, "agent");
}
const at = (iso) => () => new Date(iso);
const put = (h, name, text) => writeFileSync(join(h, name), text);

test("B1 createBackup copies existing files, writes a manifest and returns it", () => {
  const h = home();
  put(h, "settings.json", '{"a":1}');
  put(h, "AGENTS.md", "rules");
  const m = createBackup({ home: h, paths: configFiles(h), reason: "test", now: at("2026-11-28T10:11:12.345Z") });
  assert.equal(m.id, "20261128T101112345Z");
  assert.equal(m.version, 1);
  assert.equal(m.reason, "test");
  assert.equal(m.createdAt, "2026-11-28T10:11:12.345Z");
  assert.deepEqual(m.files.map((f) => [f.path, f.existed]), [["settings.json", true], ["AGENTS.md", true], ["qbit-setup.json", false], ["models.json", false], ["mcp.json", false], ["qbit-shell.json", false]]);
  const dir = join(h, "backups", m.id);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")), m);
  const settings = m.files[0];
  assert.match(settings.sha256, /^[0-9a-f]{64}$/);
  assert.equal(settings.size, 7);
  assert.equal(readFileSync(join(dir, settings.stored), "utf8"), '{"a":1}');
  assert.equal(m.files[2].stored, undefined);
});

test("B2 nothing existing gives no backup; the same content again gives no duplicate", () => {
  const h = home();
  assert.equal(createBackup({ home: h, paths: configFiles(h), reason: "x" }), undefined);
  assert.equal(existsSync(join(h, "backups")), false);
  put(h, "settings.json", "{}");
  assert.ok(createBackup({ home: h, paths: configFiles(h), reason: "x", now: at("2026-01-01T00:00:00.000Z") }));
  assert.equal(createBackup({ home: h, paths: configFiles(h), reason: "y", now: at("2026-01-02T00:00:00.000Z") }), undefined);
  put(h, "settings.json", '{"changed":true}');
  assert.ok(createBackup({ home: h, paths: configFiles(h), reason: "z", now: at("2026-01-03T00:00:00.000Z") }));
  assert.equal(listBackups(h).length, 2);
});

test("B3 two backups in the same millisecond get distinct ids", () => {
  const h = home();
  put(h, "AGENTS.md", "one");
  const a = createBackup({ home: h, paths: configFiles(h), reason: "a", now: at("2026-02-02T00:00:00.000Z") });
  put(h, "AGENTS.md", "two");
  const b = createBackup({ home: h, paths: configFiles(h), reason: "b", now: at("2026-02-02T00:00:00.000Z") });
  assert.equal(a.id, "20260202T000000000Z");
  assert.equal(b.id, "20260202T000000000Z-2");
});

test("B4 retention keeps the 20 newest and leaves foreign entries alone", () => {
  const h = home();
  assert.equal(DEFAULT_KEEP, 20);
  mkdirSync(join(h, "backups", "not-a-backup"), { recursive: true });
  writeFileSync(join(h, "backups", "notes.txt"), "mine");
  mkdirSync(join(h, "backups", "20200101T000000000Z"), { recursive: true }); // id-shaped, no manifest
  for (let i = 0; i < 23; i++) {
    put(h, "settings.json", JSON.stringify({ i }));
    createBackup({ home: h, paths: configFiles(h), reason: `n${i}`, now: at(new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()) });
  }
  const list = listBackups(h);
  assert.equal(list.length, 20);
  assert.equal(list[0].reason, "n22");
  assert.equal(list[19].reason, "n3");
  for (const keep of ["not-a-backup", "notes.txt", "20200101T000000000Z"]) assert.ok(existsSync(join(h, "backups", keep)), keep);
  const g = home();
  for (let i = 0; i < 5; i++) {
    put(g, "settings.json", String(i));
    createBackup({ home: g, paths: configFiles(g), reason: "r", keep: 2, now: at(new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()) });
  }
  assert.equal(listBackups(g).length, 2);
});

test("B5 restore puts the files back, verifies them, and snapshots the current state first", () => {
  const h = home();
  put(h, "settings.json", "before");
  put(h, "AGENTS.md", "rules-before");
  const m = createBackup({ home: h, paths: configFiles(h), reason: "r", now: at("2026-03-01T00:00:00.000Z") });
  put(h, "settings.json", "after");
  put(h, "AGENTS.md", "rules-after");
  const r = restoreBackup({ home: h, id: m.id, now: at("2026-03-02T00:00:00.000Z") });
  assert.deepEqual(r.restored.sort(), ["AGENTS.md", "settings.json"]);
  assert.equal(readFileSync(join(h, "settings.json"), "utf8"), "before");
  assert.equal(readFileSync(join(h, "AGENTS.md"), "utf8"), "rules-before");
  const list = listBackups(h);
  assert.equal(list.length, 2);
  assert.equal(list[0].reason, `before restore ${m.id}`);
  restoreBackup({ home: h, id: list[0].id, now: at("2026-03-03T00:00:00.000Z") }); // undo
  assert.equal(readFileSync(join(h, "settings.json"), "utf8"), "after");
});

test("B6 a file absent at snapshot time is left alone on restore and reported", () => {
  const h = home();
  put(h, "settings.json", "s");
  const m = createBackup({ home: h, paths: configFiles(h), reason: "r", now: at("2026-03-01T00:00:00.000Z") });
  put(h, "AGENTS.md", "created later");
  const r = restoreBackup({ home: h, id: m.id, now: at("2026-03-02T00:00:00.000Z") });
  assert.ok(r.skipped.includes("AGENTS.md"));
  assert.equal(readFileSync(join(h, "AGENTS.md"), "utf8"), "created later");
});

test("B7 a tampered stored file refuses the whole restore and changes nothing", () => {
  const h = home();
  put(h, "settings.json", "s1");
  put(h, "AGENTS.md", "a1");
  const m = createBackup({ home: h, paths: configFiles(h), reason: "r", now: at("2026-03-01T00:00:00.000Z") });
  put(h, "settings.json", "s2");
  put(h, "AGENTS.md", "a2");
  writeFileSync(join(h, "backups", m.id, m.files[1].stored), "tampered");
  assert.throws(() => restoreBackup({ home: h, id: m.id, now: at("2026-03-02T00:00:00.000Z") }), /checksum|damaged/i);
  assert.equal(readFileSync(join(h, "settings.json"), "utf8"), "s2");
  assert.equal(readFileSync(join(h, "AGENTS.md"), "utf8"), "a2");
  assert.equal(listBackups(h).length, 1); // a refused restore takes no pre-restore snapshot
});

test("B8 unknown and traversal ids are refused; a manifest naming a path outside the home is refused", () => {
  const h = home();
  put(h, "settings.json", "s");
  const m = createBackup({ home: h, paths: configFiles(h), reason: "r", now: at("2026-03-01T00:00:00.000Z") });
  for (const id of ["nope", "../x", "..\\x", "", "20260301T000000000Z/../..", "20990101T000000000Z", undefined, 7]) {
    assert.throws(() => restoreBackup({ home: h, id }), /backup|id/i, String(id));
  }
  const file = join(h, "backups", m.id, "manifest.json");
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  manifest.files[0].path = "../outside.txt";
  writeFileSync(file, JSON.stringify(manifest));
  assert.throws(() => restoreBackup({ home: h, id: m.id }), /outside/i);
  assert.equal(existsSync(join(h, "..", "outside.txt")), false);
});

test("B9 createBackup refuses paths outside the home and the credential file", () => {
  const h = home();
  const other = join(h, "..", "other.json");
  writeFileSync(other, "x");
  assert.throws(() => createBackup({ home: h, paths: [other], reason: "r" }), /outside/i);
  writeFileSync(join(h, CREDENTIAL_NAME), "secret");
  assert.throws(() => createBackup({ home: h, paths: [join(h, CREDENTIAL_NAME)], reason: "r" }), /credential/i);
  assert.equal(existsSync(join(h, "backups")), false);
});

test("B10 snapshotFile and restoreFile restore changed bytes and mode, and remove a created file", () => {
  const h = home();
  const f = join(h, "x.txt");
  writeFileSync(f, "orig");
  if (process.platform !== "win32") chmodSync(f, 0o640);
  const snap = snapshotFile(f);
  assert.equal(snap.existed, true);
  writeFileSync(f, "changed");
  assert.equal(restoreFile(snap), true);
  assert.equal(readFileSync(f, "utf8"), "orig");
  if (process.platform !== "win32") assert.equal(statSync(f).mode & 0o777, 0o640);
  assert.equal(restoreFile(snap), false);
  const g = join(h, "new.txt");
  const none = snapshotFile(g);
  assert.deepEqual(none, { path: g, existed: false });
  writeFileSync(g, "made");
  assert.equal(restoreFile(none), true);
  assert.equal(existsSync(g), false);
  assert.deepEqual(readdirSync(h).filter((n) => n.endsWith(".tmp")), []);
});

test("B11 listBackups skips unreadable directories; no backups folder gives an empty list", () => {
  const h = home();
  assert.deepEqual(listBackups(h), []);
  mkdirSync(join(h, "backups", "20260101T000000000Z"), { recursive: true });
  writeFileSync(join(h, "backups", "20260101T000000000Z", "manifest.json"), "{not json");
  assert.deepEqual(listBackups(h), []);
});

test("B12 the sources never spell the credential file name", () => {
  for (const f of ["backup.mjs", "doctor.mjs", "commands.mjs", "setup.mjs", "launch.mjs", "qbit.mjs", "resolve.mjs"]) {
    const p = join(root, "bin", f);
    assert.ok(existsSync(p), f);
    assert.equal(readFileSync(p, "utf8").includes("auth" + ".json"), false, f);
  }
});

test("B13 the covered files are settings.json, AGENTS.md, qbit-setup.json, models.json and mcp.json (owner decision S4.3), never the credential file", () => {
  const h = home();
  assert.deepEqual(configFiles(h).map((p) => p.slice(h.length + 1)), ["settings.json", "AGENTS.md", "qbit-setup.json", "models.json", "mcp.json", "qbit-shell.json"]);
  assert.ok(!configFiles(h).some((p) => p.toLowerCase().endsWith(CREDENTIAL_NAME)));
  put(h, "models.json", '{"apiKey":"sk-IN-BACKUP"}');
  put(h, "mcp.json", '{"token":"tok-IN-BACKUP"}');
  const m = backupConfig({ home: h, reason: "t", now: at("2026-04-01T00:00:00.000Z") }).manifest;
  assert.deepEqual(m.files.filter((f) => f.existed).map((f) => f.path), ["models.json", "mcp.json"]);
  assert.equal(readFileSync(join(h, "backups", m.id, m.files[3].stored), "utf8"), '{"apiKey":"sk-IN-BACKUP"}');
});

test("B14 backupConfig never throws: a failure comes back as { error }; nothing to protect gives no manifest", () => {
  const h = home();
  assert.deepEqual(backupConfig({ home: h, reason: "t" }), { manifest: undefined });
  put(h, "settings.json", "{}");
  writeFileSync(join(h, "backups"), "a file where the folder should be");
  const r = backupConfig({ home: h, reason: "t" });
  assert.equal(typeof r.error, "string");
});

test("B15 the backups folder is private to the user on POSIX", { skip: process.platform === "win32" }, () => {
  const h = home();
  put(h, "settings.json", "{}");
  createBackup({ home: h, paths: configFiles(h), reason: "r" });
  assert.equal(statSync(join(h, "backups")).mode & 0o077, 0);
});
