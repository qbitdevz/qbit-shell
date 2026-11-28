// Units (c) and (d): the command words `doctor` and `backup`, and the launcher end to end with the bundled Pi.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CREDENTIAL_NAME, createBackup, configFiles, listBackups } from "../bin/backup.mjs";
import { parseCommand } from "../bin/commands.mjs";
import { cli, realHome, root, sandbox } from "./helpers/env.mjs";

const trace = join(root, "test", "helpers", "trace-fs.cjs");
const qbit = (s, args, extra = {}) => spawnSync(process.execPath, [cli, ...args], { env: { ...s.env, ...extra }, encoding: "utf8", timeout: 90_000, cwd: s.base });

test("parseCommand: a command word counts only as the first argument with its own flags", () => {
  assert.deepEqual(parseCommand(["doctor"]), { name: "doctor", json: false });
  assert.deepEqual(parseCommand(["doctor", "--json"]), { name: "doctor", json: true });
  assert.deepEqual(parseCommand(["backup", "list"]), { name: "backup", action: "list", json: false });
  assert.deepEqual(parseCommand(["backup", "list", "--json"]), { name: "backup", action: "list", json: true });
  assert.deepEqual(parseCommand(["backup", "restore", "20261128T101112345Z"]), { name: "backup", action: "restore", id: "20261128T101112345Z" });
  for (const usage of [["backup"], ["backup", "nope"], ["backup", "list", "x"], ["backup", "restore"], ["backup", "restore", "--json"], ["backup", "restore", "a", "b"]]) {
    assert.deepEqual(parseCommand(usage), { name: "backup", action: "usage" }, usage.join(" "));
  }
});

test("parseCommand: anything else goes to Pi unchanged", () => {
  for (const argv of [[], ["doctor", "now"], ["doctor", "--json", "x"], ["-p", "doctor"], ["--model", "x", "backup", "list"], ["setup"], ["update"], ["hello"]]) {
    assert.equal(parseCommand(argv), undefined, argv.join(" "));
  }
});

test("`qbit doctor` with the bundled Pi, no pi on PATH and an empty HOME: reports, exits 0, creates nothing", () => {
  const s = sandbox();
  const r = qbit(s, ["doctor"]);
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /^qbit-shell \S+ doctor/);
  assert.match(r.stdout, /pass\s+pi\s+pi 1\.6\.0 \(bundled, tested\)/);
  assert.match(r.stdout, /pass\s+qbit-ai/);
  assert.match(r.stdout, /info\s+login/);
  assert.equal(existsSync(s.qbitHome), false, "a read-only report does not create the home");
});

test("`qbit doctor --json` prints only JSON; exit 1 and a fail when git is missing", () => {
  const s = sandbox();
  const ok = JSON.parse(qbit(s, ["doctor", "--json"]).stdout);
  assert.equal(ok.ok, true);
  assert.equal(ok.checks.find((c) => c.id === "pi").status, "pass");
  const r = qbit(s, ["doctor", "--json"], { PATH: s.base, Path: s.base });
  assert.equal(r.status, 1, r.stderr);
  const bad = JSON.parse(r.stdout);
  assert.equal(bad.ok, false);
  assert.equal(bad.checks.find((c) => c.id === "git").status, "fail");
});

test("`qbit doctor` opens nothing of the owner's and never the credential file", () => {
  const s = sandbox();
  mkdirSync(s.qbitHome, { recursive: true });
  writeFileSync(join(s.qbitHome, CREDENTIAL_NAME), "SECRET-BYTES");
  const traceFile = join(s.base, "trace.log");
  const r = qbit(s, ["doctor"], { NODE_OPTIONS: `--require ${JSON.stringify(trace)}`, QBIT_TRACE_FILE: traceFile });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  const traced = readFileSync(traceFile, "utf8").split("\n").filter(Boolean);
  assert.ok(traced.length > 0);
  const norm = (p) => p.replace(/\\/g, "/").toLowerCase();
  const forbidden = [join(s.home, ".pi"), join(s.home, ".qbit-ai"), join(s.home, ".qbit-shell"), join(realHome, ".pi"), join(realHome, ".qbit-ai")].map(norm);
  assert.deepEqual(traced.filter((p) => forbidden.some((f) => norm(p).startsWith(f))), []);
  assert.deepEqual(traced.filter((p) => norm(p).endsWith(CREDENTIAL_NAME)), []);
  assert.equal(readFileSync(join(s.qbitHome, CREDENTIAL_NAME), "utf8"), "SECRET-BYTES");
  assert.equal(r.stdout.includes("SECRET"), false);
});

test("`qbit backup list` and `restore` through the launcher", () => {
  const s = sandbox();
  const empty = qbit(s, ["backup", "list"]);
  assert.equal(empty.status, 0, empty.stderr);
  assert.match(empty.stdout, /no backups/);
  assert.equal(existsSync(s.qbitHome), false, "listing creates nothing");
  mkdirSync(s.qbitHome, { recursive: true });
  writeFileSync(join(s.qbitHome, "settings.json"), '{"v":1}');
  const m = createBackup({ home: s.qbitHome, paths: configFiles(s.qbitHome), reason: "test" });
  writeFileSync(join(s.qbitHome, "settings.json"), '{"v":2}');
  const list = qbit(s, ["backup", "list"]);
  assert.match(list.stdout, new RegExp(`${m.id}\\s+\\S+\\s+test\\s+1 files`));
  assert.deepEqual(JSON.parse(qbit(s, ["backup", "list", "--json"]).stdout).map((b) => b.id), [m.id]);
  const back = qbit(s, ["backup", "restore", m.id]);
  assert.equal(back.status, 0, back.stderr);
  assert.match(back.stdout, /restored settings\.json/);
  assert.equal(readFileSync(join(s.qbitHome, "settings.json"), "utf8"), '{"v":1}');
  assert.equal(listBackups(s.qbitHome).length, 2, "the state before the restore was kept");
  const unknown = qbit(s, ["backup", "restore", "20990101T000000000Z"]);
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /not found/);
  const usage = qbit(s, ["backup"]);
  assert.equal(usage.status, 2);
  assert.match(usage.stderr, /usage: qbit backup/);
});
