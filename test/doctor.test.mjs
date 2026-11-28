// Unit (c): `qbit doctor`, the read-only health report (docs/build/phase2/unit-c-doctor.md). Probes are injected.
import { test } from "node:test";
import assert from "node:assert/strict";
import { closeSync, ftruncateSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CREDENTIAL_NAME } from "../bin/backup.mjs";
import { formatDoctor, runDoctor } from "../bin/doctor.mjs";
import { TESTED_PI } from "../bin/setup.mjs";

const NOW = new Date("2026-11-28T12:00:00.000Z");
const nodeFs = () => process.getBuiltinModule("node:fs");

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "qbit-doctor-"));
  const home = join(dir, "home");
  const core = join(dir, "core");
  mkdirSync(home);
  mkdirSync(join(core, "extensions"), { recursive: true });
  writeFileSync(join(core, "extensions", "a.ts"), "");
  writeFileSync(join(core, "extensions", "b.ts"), "");
  writeFileSync(join(home, "AGENTS.md"), "rules");
  return { dir, home, core };
}
const base = (f, over = {}) => ({
  env: {}, home: f.home, version: "0.1.0", nodeVersion: "26.13.1", now: () => NOW,
  packageRoot: join(f.dir, "checkout"), execPath: process.execPath,
  pi: { version: "1.6.0", cli: "/pi/cli.js" },
  qbitAi: { root: f.core, version: "0.1.0", manifest: { extensions: ["./extensions/a.ts", "./extensions/b.ts"] } },
  find: (n) => `/bin/${n}`, piVersion: () => TESTED_PI[0], ...over,
});
const get = (r, id) => r.checks.find((c) => c.id === id);
const without = (...names) => (n) => (names.includes(n) ? undefined : `/bin/${n}`);

test("D1 a healthy install passes everything it requires, exits ok, and shows no warning", () => {
  const f = fixture();
  const r = runDoctor(base(f));
  assert.equal(r.ok, true);
  assert.equal(r.counts.fail, 0);
  assert.equal(r.counts.warn, 0);
  for (const id of ["pi", "qbit-ai", "extension:a.ts", "extension:b.ts", "node", "git", "home", "qbit-vault", "memory"]) assert.equal(get(r, id).status, "pass", id);
  for (const id of ["install", "settings", "rules", "login", "backups"]) assert.equal(get(r, id).status, "info", id);
  assert.match(get(r, "pi").detail, /1\.6\.0 \(bundled, tested\)/);
  assert.match(get(r, "login").detail, /\/login/);
});

test("D2 Pi: a bundled Pi that cannot be found or does not start fails; another version warns", () => {
  const f = fixture();
  const gone = runDoctor(base(f, { pi: { error: "the bundled Pi is not installed" }, piVersion: () => undefined }));
  assert.equal(get(gone, "pi").status, "fail");
  assert.equal(gone.ok, false);
  assert.ok(get(gone, "pi").remedy);
  const dead = runDoctor(base(f, { piVersion: () => undefined }));
  assert.equal(get(dead, "pi").status, "fail");
  const other = runDoctor(base(f, { piVersion: () => "9.9.9" }));
  assert.equal(get(other, "pi").status, "warn");
  assert.equal(other.ok, true);
});

test("D3 the pinned qbit-ai: not resolvable fails; a listed extension that is missing fails and names the file; no list fails", () => {
  const f = fixture();
  const none = runDoctor(base(f, { qbitAi: { error: "the qbit-ai core is not installed" } }));
  assert.equal(get(none, "qbit-ai").status, "fail");
  assert.equal(none.ok, false);
  const missing = runDoctor(base(f, { qbitAi: { root: f.core, version: "0.1.0", manifest: { extensions: ["./extensions/a.ts", "./extensions/gone.ts"] } } }));
  assert.equal(get(missing, "extension:a.ts").status, "pass");
  assert.equal(get(missing, "extension:gone.ts").status, "fail");
  assert.equal(missing.ok, false);
  const nolist = runDoctor(base(f, { qbitAi: { root: f.core, version: "0.1.0", manifest: undefined } }));
  assert.equal(get(nolist, "extensions").status, "fail");
});

test("D4 Node older than 22.19 warns and stays ok; git missing fails", () => {
  const f = fixture();
  const old = runDoctor(base(f, { nodeVersion: "22.18.0" }));
  assert.equal(get(old, "node").status, "warn");
  assert.equal(old.ok, true);
  const nogit = runDoctor(base(f, { find: without("git") }));
  assert.equal(get(nogit, "git").status, "fail");
  assert.ok(get(nogit, "git").remedy);
  assert.equal(nogit.ok, false);
});

test("D5 optional integrations: missing is info with what they enable, never warn or fail; qbit-jay or the interim memory tool counts", () => {
  const f = fixture();
  const r = runDoctor(base(f, { find: without("qbit-vault", "qbit-jay", "engram") }));
  for (const id of ["qbit-vault", "memory"]) {
    assert.equal(get(r, id).status, "info", id);
    assert.equal(get(r, id).required, false, id);
    assert.match(get(r, id).detail, /optional/i, id);
  }
  assert.equal(r.ok, true);
  assert.equal(r.counts.warn, 0);
  assert.match(runDoctor(base(f, { find: without("engram") })).checks.find((c) => c.id === "memory").detail, /qbit-jay/);
  assert.equal(get(runDoctor(base(f, { find: without("qbit-jay") })), "memory").status, "pass");
});

test("D6 home: absent is info (the first start creates it); a file in its place fails; unwritable fails", () => {
  const f = fixture();
  const absent = runDoctor(base(f, { home: join(f.dir, "nowhere") }));
  assert.equal(get(absent, "home").status, "info");
  assert.equal(absent.ok, true);
  const file = join(f.dir, "afile");
  writeFileSync(file, "x");
  const bad = runDoctor(base(f, { home: file }));
  assert.equal(get(bad, "home").status, "fail");
  assert.equal(bad.ok, false);
  const fs = { ...nodeFs(), accessSync: (p, mode) => { if (p === f.home && mode) throw Object.assign(new Error("EACCES"), { code: "EACCES" }); } };
  const ro = runDoctor(base(f, { fs }));
  assert.equal(get(ro, "home").status, "fail");
});

test("D7 settings.json: absent is info, a JSON object passes, broken JSON and a non-object fail with a remedy", () => {
  const f = fixture();
  assert.equal(get(runDoctor(base(f)), "settings").status, "info");
  writeFileSync(join(f.home, "settings.json"), '{"theme":"x"}');
  assert.equal(get(runDoctor(base(f)), "settings").status, "pass");
  writeFileSync(join(f.home, "settings.json"), "{broken");
  const bad = runDoctor(base(f));
  assert.equal(get(bad, "settings").status, "fail");
  assert.equal(bad.ok, false);
  assert.match(get(bad, "settings").remedy, /backup restore/);
  writeFileSync(join(f.home, "settings.json"), "[1]");
  assert.equal(get(runDoctor(base(f)), "settings").status, "fail");
});

test("D8 AGENTS.md is the user's own: present or absent, it is info only", () => {
  const f = fixture();
  assert.equal(get(runDoctor(base(f)), "rules").status, "info");
  const empty = join(f.dir, "h2");
  mkdirSync(empty);
  const r = runDoctor(base(f, { home: empty }));
  assert.equal(get(r, "rules").status, "info");
  assert.equal(r.counts.warn, 0);
});

test("D9 backups: the count and the newest id are reported", () => {
  const f = fixture();
  const id = "20261101T000000000Z";
  mkdirSync(join(f.home, "backups", id), { recursive: true });
  writeFileSync(join(f.home, "backups", id, "manifest.json"), JSON.stringify({ id, createdAt: "2026-11-01T00:00:00.000Z", reason: "r", files: [] }));
  const b = get(runDoctor(base(f)), "backups");
  assert.equal(b.status, "info");
  assert.match(b.detail, new RegExp(`^1 snapshot, newest ${id}`));
});

test("D10 install layout: a source checkout is info; an installed release is checked against `current`, the ledger and the private Node", () => {
  const f = fixture();
  const root = join(f.dir, "qbs");
  const pkg = join(root, "versions", "0.2.0");
  mkdirSync(pkg, { recursive: true });
  mkdirSync(join(root, "runtime", "node-24.22.3"), { recursive: true });
  const priv = join(root, "runtime", "node-24.22.3", "node");
  const inst = (over = {}) => runDoctor(base(f, { packageRoot: pkg, execPath: priv, ...over }));
  assert.equal(get(runDoctor(base(f)), "install").status, "info");
  assert.match(get(runDoctor(base(f)), "install").detail, /source checkout|no install layout/i);
  writeFileSync(join(root, "current"), "0.2.0\n");
  writeFileSync(join(root, "ledger.json"), "{}");
  const good = inst();
  assert.equal(get(good, "install").status, "pass");
  assert.equal(get(good, "runtime").status, "pass");
  writeFileSync(join(root, "current"), "0.1.0\n");
  assert.equal(get(inst(), "install").status, "warn");
  writeFileSync(join(root, "current"), "0.2.0\n");
  assert.equal(get(inst({ execPath: "/usr/bin/node" }), "runtime").status, "warn");
  assert.equal(get(inst({ execPath: "/usr/bin/node" }), "runtime").required, false);
  const noLedger = join(f.dir, "qbs2");
  mkdirSync(join(noLedger, "versions", "0.2.0"), { recursive: true });
  writeFileSync(join(noLedger, "current"), "0.2.0");
  const r = runDoctor(base(f, { packageRoot: join(noLedger, "versions", "0.2.0"), execPath: priv }));
  assert.equal(get(r, "install").status, "warn");
  assert.match(get(r, "install").detail, /ledger/);
});

test("D11 the run is read only and never touches the credential file, not even to look at it", () => {
  const f = fixture();
  writeFileSync(join(f.home, CREDENTIAL_NAME), "SECRET-BYTES");
  writeFileSync(join(f.home, "settings.json"), "{}");
  const listing = (d) => readdirSync(d, { recursive: true }).map(String).sort();
  const before = { files: listing(f.home), agents: readFileSync(join(f.home, "AGENTS.md"), "utf8"), cred: readFileSync(join(f.home, CREDENTIAL_NAME), "utf8") };
  const touched = [];
  const real = nodeFs();
  const fs = new Proxy(real, {
    get: (t, k) => (typeof t[k] === "function" ? (...a) => { if (typeof a[0] === "string") touched.push(a[0]); return t[k](...a); } : t[k]),
  });
  const text = formatDoctor(runDoctor(base(f, { fs }))).join("\n");
  assert.ok(touched.length > 0, "the proxy sees the reads");
  assert.equal(touched.some((p) => p.toLowerCase().endsWith(CREDENTIAL_NAME)), false);
  assert.deepEqual(listing(f.home), before.files);
  assert.equal(readFileSync(join(f.home, "AGENTS.md"), "utf8"), before.agents);
  assert.equal(readFileSync(join(f.home, CREDENTIAL_NAME), "utf8"), before.cred);
  assert.equal(text.includes("SECRET"), false);
});

test("D12 formatDoctor: header, one line per check, fix lines under warn and fail, a summary", () => {
  const f = fixture();
  const lines = formatDoctor(runDoctor(base(f, { find: without("git"), piVersion: () => "9.9.9" })));
  assert.match(lines[0], /^qbit-shell 0\.1\.0 doctor/);
  assert.ok(lines.some((l) => /^FAIL\s+git/.test(l)));
  assert.ok(lines.some((l) => /^warn\s+pi/.test(l)));
  assert.ok(lines.some((l) => /^pass\s+node/.test(l)));
  assert.ok(lines.some((l) => /^\s+fix:/.test(l)));
  assert.match(lines.at(-1), /fix the FAIL lines/);
  assert.match(formatDoctor(runDoctor(base(f))).at(-1), /healthy/);
});

test("D13 a check that throws becomes a fail of its own and does not stop the others", () => {
  const f = fixture();
  const r = runDoctor(base(f, { piVersion: () => { throw new Error("boom"); } }));
  assert.equal(get(r, "pi").status, "fail");
  assert.match(get(r, "pi").detail, /boom/);
  assert.equal(get(r, "git").status, "pass");
});

test("D14 the doctor output carries no third-party product branding", () => {
  const f = fixture();
  const text = JSON.stringify(runDoctor(base(f, { find: without("engram", "qbit-jay", "qbit-vault") })));
  assert.equal(/gentle/i.test(text), false);
});

test("D15 the numbers: counts add up to the checks and a clean run has the documented order", () => {
  const f = fixture();
  const r = runDoctor(base(f));
  assert.equal(r.counts.pass + r.counts.info + r.counts.warn + r.counts.fail, r.checks.length);
  assert.deepEqual(r.checks.map((c) => c.id), [
    "install", "pi", "qbit-ai", "extension:a.ts", "extension:b.ts", "node", "git", "home", "settings", "rules", "qbit-vault", "memory", "login", "backups",
  ]);
});

test("D16 an event log and a review state of the core are not the shell's to check", () => {
  const f = fixture();
  mkdirSync(join(f.home, "events"));
  const fd = openSync(join(f.home, "events", "2026-11.jsonl"), "w");
  ftruncateSync(fd, 6 * 1024 * 1024);
  closeSync(fd);
  const r = runDoctor(base(f));
  assert.equal(r.checks.some((c) => c.id === "events" || c.id === "review"), false);
  assert.equal(r.counts.warn, 0);
});
