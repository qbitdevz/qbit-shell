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

/** A fake whoami and icacls over an in-memory ACL per path, enough for makePrivate: list, /inheritance:r, /remove, /grant:r. */
function fakeWin({ aces = [{ who: "NT AUTHORITY\\SYSTEM", rights: "(I)(OI)(CI)(F)" }, { who: "host\\me", rights: "(I)(OI)(CI)(F)" }], icaclsStatus = {} } = {}) {
  const acls = new Map();
  const calls = [];
  const acl = (p) => (acls.has(p) ? acls.get(p) : acls.set(p, aces.map((a) => ({ ...a }))).get(p));
  const run = (cmd, args) => {
    calls.push([cmd, ...args]);
    if (cmd.toLowerCase().includes("whoami")) return { status: 0, stdout: `"host\\me","${SID}"\r\n` };
    const [p, op, arg] = args;
    const status = icaclsStatus[op ?? "list"] ?? 0;
    if (status !== 0) return { status, stdout: `ACCESS DENIED ${SECRET}` };
    const list = acl(p);
    if (op === undefined) return { status: 0, stdout: list.map((a, i) => `${i === 0 ? `${p} ` : " ".repeat(p.length + 1)}${a.who}:${a.rights}`).join("\r\n") + "\r\n\r\nSuccessfully processed 1 files; Failed processing 0 files\r\n" };
    if (op === "/inheritance:r") acls.set(p, list.filter((a) => !a.rights.startsWith("(I)")));
    if (op === "/remove") acls.set(p, list.filter((a) => a.who.toLowerCase() !== arg.toLowerCase() && a.who !== arg.replace(/^\*/, "")));
    if (op === "/grant:r") acls.set(p, [...list.filter((a) => a.who !== "host\\me"), { who: "host\\me", rights: arg.endsWith("(OI)(CI)F") ? "(OI)(CI)(F)" : "(F)" }]);
    return { status: 0, stdout: "" };
  };
  return { run, calls, acls };
}
const env = { SystemRoot: "C:\\Windows" };

test("P3 makePrivate on win32: whoami, icacls without inheritance, every other explicit entry removed, one grant, ACL read back", () => {
  const f = fakeWin({ aces: [{ who: "BUILTIN\\Users", rights: "(OI)(CI)(R)" }, { who: "NT AUTHORITY\\SYSTEM", rights: "(I)(OI)(CI)(F)" }, { who: "S-1-5-21-9-9-9-500", rights: "(OI)(CI)(F)" }, { who: "host\\me", rights: "(I)(OI)(CI)(F)" }] });
  makePrivate("C:\\h\\backups", { dir: true, platform: "win32", run: f.run, env });
  const icacls = f.calls.filter((c) => c[0].toLowerCase().endsWith("icacls.exe"));
  assert.ok(icacls.every((c) => /^C:\\Windows\\System32\\icacls\.exe$/i.test(c[0])), "from System32, not from PATH");
  const ops = icacls.map((c) => c.slice(1));
  assert.deepEqual(ops, [
    ["C:\\h\\backups", "/inheritance:r", "/Q"],
    ["C:\\h\\backups"],
    ["C:\\h\\backups", "/remove", "BUILTIN\\Users", "/Q"],
    ["C:\\h\\backups", "/remove", "*S-1-5-21-9-9-9-500", "/Q"],
    ["C:\\h\\backups", "/grant:r", `*${SID}:(OI)(CI)F`, "/Q"],
    ["C:\\h\\backups"],
  ]);
  assert.deepEqual(f.acls.get("C:\\h\\backups"), [{ who: "host\\me", rights: "(OI)(CI)(F)" }]);
});

test("P3b a child that already carries exactly the user's entry is only read, not rewritten; one that does not is rewritten", () => {
  const ok = fakeWin({ aces: [{ who: "host\\me", rights: "(I)(F)" }] });
  makePrivate("C:\\h\\b\\x", { inherited: true, platform: "win32", run: ok.run, env });
  assert.equal(ok.calls.filter((c) => c[0].toLowerCase().endsWith("icacls.exe")).length, 1);
  const wide = fakeWin({ aces: [{ who: "host\\me", rights: "(I)(F)" }, { who: "BUILTIN\\Users", rights: "(I)(R)" }] });
  makePrivate("C:\\h\\b\\y", { inherited: true, platform: "win32", run: wide.run, env });
  assert.deepEqual(wide.acls.get("C:\\h\\b\\y"), [{ who: "host\\me", rights: "(F)" }]);
});

test("P4 makePrivate on win32 fails closed: no SID, any icacls step failing, or a result that is not exactly one entry throws, never echoing the tool's output", () => {
  assert.throws(() => makePrivate("C:\\h\\b", { dir: true, platform: "win32", env, run: () => ({ status: 1, stdout: "" }) }), /could not restrict/);
  for (const op of ["/inheritance:r", "/remove", "/grant:r", "list"]) {
    const f = fakeWin({ aces: [{ who: "BUILTIN\Users", rights: "(OI)(CI)(R)" }, { who: "host\me", rights: "(I)(OI)(CI)(F)" }], icaclsStatus: { [op]: 5 } });
    assert.throws(
      () => makePrivate("C:\\h\\b", { dir: true, platform: "win32", env, run: f.run }),
      (e) => !String(e.message).includes(SECRET) && /could not restrict/.test(e.message) && /C:\\h\\b/.test(e.message),
      op,
    );
  }
  // icacls says it worked but the read-back still shows another entry: the caller must be told
  const stuck = fakeWin({ aces: [{ who: "BUILTIN\Users", rights: "(OI)(CI)(R)" }] });
  const run = (cmd, args) => (args[1] === "/remove" ? { status: 0, stdout: "" } : stuck.run(cmd, args));
  assert.throws(() => makePrivate("C:\\h\\b", { dir: true, platform: "win32", env, run }), /could not restrict/);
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

test("P6b Windows, for real: explicit extra entries (Users read, SYSTEM full) already on the folder are removed, leaving exactly one entry for the user", { skip: !win }, () => {
  const sys32 = join(process.env.SystemRoot ?? "C:\\Windows", "System32");
  const icacls = (...args) => spawnSync(join(sys32, "icacls.exe"), args, { encoding: "utf8" });
  const entries = (path) => icacls(path).stdout.split(/\r?\n/).filter((l) => /:\(/.test(l));
  const dir = join(home(), "extra");
  mkdirSync(dir);
  assert.equal(icacls(dir, "/grant", "*S-1-5-32-545:(OI)(CI)R", "/Q").status, 0);
  assert.equal(icacls(dir, "/grant", "*S-1-5-18:(OI)(CI)F", "/Q").status, 0);
  makePrivate(dir, { dir: true });
  const out = icacls(dir).stdout;
  assert.equal(entries(dir).length, 1, out);
  assert.match(entries(dir)[0], /\(F\)/);
  assert.ok(!/Users|SYSTEM|Administrators|Everyone/i.test(out.replace(dir, "")), out);
  // a file made later in the folder takes the single entry; a file with an extra explicit entry is tightened
  writeFileSync(join(dir, "f"), "x");
  makePrivate(join(dir, "f"), { inherited: true });
  assert.equal(entries(join(dir, "f")).length, 1);
  assert.equal(icacls(join(dir, "f"), "/grant", "*S-1-5-32-545:R", "/Q").status, 0);
  makePrivate(join(dir, "f"), { inherited: true });
  assert.equal(entries(join(dir, "f")).length, 1, icacls(join(dir, "f")).stdout);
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
