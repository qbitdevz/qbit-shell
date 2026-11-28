// Backups of models.json and mcp.json (owner decision S4.3): the files and the backup folder are readable only by the user,
// and nothing of their content is printed or logged. POSIX: modes 0700 and 0600. Windows: the ACL is restricted to the
// current user (icacls: inheritance removed, one grant for the user's SID).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backupConfig, configFiles, createBackup, listBackups, restoreBackup } from "../bin/backup.mjs";
import { makePrivate } from "../bin/private.mjs";
import { cli, sandbox } from "./helpers/env.mjs";

const SECRET = "sk-SECRET-MUST-NOT-APPEAR";
const posix = process.platform !== "win32";
const win = process.platform === "win32";
const SID = "S-1-5-21-1111111111-2222222222-3333333333-1001";

function home() {
  const dir = mkdtempSync(join(tmpdir(), "qbit-private-"));
  const h = join(dir, "agent");
  mkdirSync(h);
  return h;
}
const put = (h, name, text) => writeFileSync(join(h, name), text);
const walk = (dir) => readdirSync(dir, { recursive: true }).map((n) => join(dir, String(n)));
const files = (dir) => walk(dir).filter((p) => statSync(p).isFile());

test("P1 POSIX: backup folders are 0700 and every stored file and manifest is 0600, even for a 0644 source", { skip: !posix }, () => {
  const h = home();
  put(h, "models.json", `{"apiKey":"${SECRET}"}`);
  chmodSync(join(h, "models.json"), 0o644);
  put(h, "mcp.json", `{"token":"${SECRET}"}`);
  const m = backupConfig({ home: h, reason: "t", now: () => new Date("2026-05-01T00:00:00.000Z") }).manifest;
  const base = join(h, "backups");
  for (const p of [base, join(base, m.id), join(base, m.id, "files")]) assert.equal(statSync(p).mode & 0o777, 0o700, p);
  const stored = files(join(base, m.id));
  assert.ok(stored.length >= 3, "two copies and the manifest");
  for (const p of stored) assert.equal(statSync(p).mode & 0o777, 0o600, p);
  assert.equal(statSync(join(h, "models.json")).mode & 0o777, 0o644, "the source file is not touched");
});

test("P2 POSIX: an existing, too-open backups folder (made by an older version) is tightened", { skip: !posix }, () => {
  const h = home();
  mkdirSync(join(h, "backups"), { mode: 0o755 });
  chmodSync(join(h, "backups"), 0o755);
  put(h, "models.json", "{}");
  backupConfig({ home: h, reason: "t" });
  assert.equal(statSync(join(h, "backups")).mode & 0o777, 0o700);
});

test("P3 makePrivate on win32 restricts the ACL to the current SID: whoami for the SID, then icacls without inheritance", () => {
  const calls = [];
  const run = (cmd, args) => {
    calls.push([cmd, ...args]);
    return cmd.toLowerCase().includes("whoami") ? { status: 0, stdout: `"host\\me","${SID}"\r\n` } : { status: 0, stdout: "" };
  };
  const env = { SystemRoot: "C:\\Windows" };
  makePrivate("C:\\h\\backups", { dir: true, platform: "win32", run, env });
  const icacls = calls.find((c) => c[0].toLowerCase().endsWith("icacls.exe"));
  assert.ok(icacls, "icacls runs");
  assert.match(icacls[0], /^C:\\Windows\\System32\\icacls\.exe$/i, "from System32, not from PATH");
  assert.deepEqual(icacls.slice(1), ["C:\\h\\backups", "/inheritance:r", "/grant:r", `*${SID}:(OI)(CI)F`, "/Q"]);
  // a child that inherits from the restricted folder needs no call of its own
  const before = calls.length;
  makePrivate("C:\\h\\backups\\x", { dir: true, inherited: true, platform: "win32", run, env });
  assert.equal(calls.length, before);
});

test("P4 makePrivate on win32 fails closed: no SID, or icacls failing, throws and never echoes the tool's output", () => {
  const env = { SystemRoot: "C:\\Windows" };
  assert.throws(() => makePrivate("C:\\h\\b", { dir: true, platform: "win32", env, run: () => ({ status: 1, stdout: "" }) }), /could not restrict/);
  const run = (cmd) => (cmd.toLowerCase().includes("whoami") ? { status: 0, stdout: `"a\\b","${SID}"` } : { status: 5, stdout: `ACCESS DENIED ${SECRET}`, stderr: SECRET });
  assert.throws(
    () => makePrivate("C:\\h\\b", { dir: true, platform: "win32", env, run }),
    (e) => !String(e.message).includes(SECRET) && /C:\\h\\b/.test(e.message),
  );
});

test("P5 when the folder cannot be made private nothing is copied", () => {
  const h = home();
  put(h, "models.json", `{"apiKey":"${SECRET}"}`);
  const priv = { platform: "win32", env: { SystemRoot: "C:\\Windows" }, run: () => ({ status: 1, stdout: "" }) };
  assert.throws(() => createBackup({ home: h, paths: configFiles(h), reason: "t", priv }), /could not restrict/);
  const r = backupConfig({ home: h, reason: "t", priv });
  assert.match(r.error, /could not restrict/);
  assert.ok(!r.error.includes(SECRET));
  assert.deepEqual(files(h).filter((p) => p.includes("backups")), []);
  assert.deepEqual(listBackups(h), []);
});

test("P6 Windows, for real: the backups folder and a stored file grant access to the current user only", { skip: !win }, () => {
  const h = home();
  put(h, "models.json", `{"apiKey":"${SECRET}"}`);
  put(h, "mcp.json", "{}");
  const m = backupConfig({ home: h, reason: "t" }).manifest;
  assert.ok(m, "a backup was taken");
  const sys32 = join(process.env.SystemRoot ?? "C:\\Windows", "System32");
  const sid = /S-1-[\d-]+/.exec(spawnSync(join(sys32, "whoami.exe"), ["/user", "/fo", "csv", "/nh"], { encoding: "utf8" }).stdout)[0];
  const targets = [join(h, "backups"), join(h, "backups", m.id), join(h, "backups", m.id, m.files[3].stored), join(h, "backups", m.id, "manifest.json")];
  for (const target of targets) {
    const r = spawnSync(join(sys32, "icacls.exe"), [target], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const aces = r.stdout.split(/\r?\n/).filter((l) => /:\(/.test(l) || /\)\s*$/.test(l.trim()) && l.includes("\\"));
    assert.equal(aces.length, 1, `${target}\n${r.stdout}`);
    assert.match(aces[0], /\(F\)/);
    assert.ok(!/Everyone|BUILTIN\\Users|Authenticated Users|NT AUTHORITY\\SYSTEM|Administrators/i.test(r.stdout), r.stdout);
    const bySid = spawnSync(join(sys32, "icacls.exe"), [target, "/findsid", `*${sid}`], { encoding: "utf8" });
    assert.equal(bySid.status, 0, `the ACE of the current user is on ${target}\n${bySid.stdout}`);
  }
});

test("P7 the content of models.json and mcp.json is never printed or logged: backup, list, restore and a refused restore", () => {
  const s = sandbox();
  mkdirSync(s.qbitHome, { recursive: true });
  put(s.qbitHome, "models.json", `{"apiKey":"${SECRET}"}`);
  put(s.qbitHome, "mcp.json", `{"token":"${SECRET}"}`);
  const made = backupConfig({ home: s.qbitHome, reason: "t" });
  assert.ok(made.manifest);
  const run = (args) => spawnSync(process.execPath, [cli, ...args], { env: s.env, encoding: "utf8", timeout: 60_000 });
  const outputs = [];
  for (const args of [["backup", "list"], ["backup", "list", "--json"]]) {
    const r = run(args);
    assert.equal(r.status, 0, r.stderr);
    outputs.push(r.stdout, r.stderr);
  }
  const restore = run(["backup", "restore", made.manifest.id]);
  assert.equal(restore.status, 0, restore.stderr);
  assert.match(restore.stdout, /models\.json/);
  outputs.push(restore.stdout, restore.stderr);
  // damage a stored copy: the refusal names the file, never its content
  writeFileSync(join(s.qbitHome, "backups", made.manifest.id, made.manifest.files[3].stored), `tampered ${SECRET}`);
  const bad = run(["backup", "restore", made.manifest.id]);
  assert.equal(bad.status, 1);
  outputs.push(bad.stdout, bad.stderr);
  for (const o of outputs) assert.ok(!o.includes(SECRET), o);
  assert.ok(!JSON.stringify(made.manifest).includes(SECRET), "the manifest holds hashes and sizes, never content");
});

test("P8 restoring models.json keeps its mode and content, and snapshots the current one first", () => {
  const h = home();
  put(h, "models.json", `{"apiKey":"${SECRET}"}`);
  if (posix) chmodSync(join(h, "models.json"), 0o600);
  const m = backupConfig({ home: h, reason: "t", now: () => new Date("2026-06-01T00:00:00.000Z") }).manifest;
  put(h, "models.json", "{}");
  const r = restoreBackup({ home: h, id: m.id, now: () => new Date("2026-06-01T00:00:01.000Z") });
  assert.ok(r.restored.includes("models.json"));
  assert.equal(readFileSync(join(h, "models.json"), "utf8"), `{"apiKey":"${SECRET}"}`);
  if (posix) assert.equal(statSync(join(h, "models.json")).mode & 0o777, 0o600);
  assert.ok(r.before, "the state before the restore was kept");
});
