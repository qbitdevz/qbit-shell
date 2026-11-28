// Phase 1 exit: `qbit setup` on a machine with no `pi`, an empty HOME and an empty QBIT_HOME passes with the bundled Pi
// and opens nothing of the owner's (~/.pi, ~/.qbit-ai, ~/.qbit-shell).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { cli, pathWithoutPi, realHome, root, sandbox } from "./helpers/env.mjs";

const trace = join(root, "test", "helpers", "trace-fs.cjs");

function run(args, s, extra = {}) {
  const traceFile = join(s.base, "trace.log");
  const env = { ...s.env, NODE_OPTIONS: `--require ${JSON.stringify(trace)}`, QBIT_TRACE_FILE: traceFile, ...extra };
  const r = spawnSync(process.execPath, [cli, ...args], { env, encoding: "utf8", timeout: 60_000, cwd: s.base });
  const traced = existsSync(traceFile) ? readFileSync(traceFile, "utf8").split("\n").filter(Boolean) : [];
  return { ...r, traced };
}

test("the sandbox PATH really has no pi", () => {
  const s = sandbox();
  const r = spawnSync(process.platform === "win32" ? "where" : "which", ["pi"], { env: s.env, encoding: "utf8", shell: false });
  assert.notEqual(r.status, 0, `pi still found: ${r.stdout}`);
  assert.equal(pathWithoutPi(s.env.PATH), s.env.PATH);
});

test("qbit setup passes with the bundled Pi, no pi on PATH, empty HOME and QBIT_HOME", () => {
  const s = sandbox();
  const r = run(["setup"], s);
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /pi 1\.6\.0 \(bundled, tested\)/);
  assert.match(r.stdout, /qbit-ai \d+\.\d+\.\d+/);
  assert.match(r.stdout, /Setup done/);
  assert.ok(!/personal/i.test(r.stdout), "no personal-rules import any more");
  assert.ok(existsSync(join(s.qbitHome, "qbit-setup.json")), "setup records itself in the home");
});

test("qbit setup touches nothing of the owner's and never reads the canary files", () => {
  const s = sandbox();
  const r = run(["setup"], s);
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.ok(r.traced.length > 0, "the trace preload is active");
  assert.ok(r.traced.some((p) => p.startsWith(s.qbitHome)), "the trace sees the qbit home");
  const forbidden = [join(s.home, ".pi"), join(s.home, ".qbit-ai"), join(s.home, ".qbit-shell"), join(realHome, ".pi"), join(realHome, ".qbit-ai")];
  const norm = (p) => p.replace(/\\/g, "/").toLowerCase();
  const hits = r.traced.filter((p) => forbidden.some((f) => norm(p).startsWith(norm(f))));
  assert.deepEqual(hits, []);
  assert.equal(readFileSync(join(s.home, ".pi", "agent", "AGENTS.md"), "utf8"), "CANARY-PI\n");
  assert.equal(readFileSync(join(s.home, ".qbit-ai", "agent", "AGENTS.md"), "utf8"), "CANARY-QBIT-AI\n");
  assert.ok(!existsSync(join(s.qbitHome, "AGENTS.md")), "nothing was copied into the home");
  assert.deepEqual(readdirSync(s.home).sort(), [".pi", ".qbit-ai"]);
});

test("without QBIT_HOME the home is <HOME>/.qbit-shell/agent", () => {
  const s = sandbox();
  const env = { ...s.env };
  delete env.QBIT_HOME;
  const r = spawnSync(process.execPath, [cli, "setup"], { env, encoding: "utf8", timeout: 60_000, cwd: s.base });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.ok(existsSync(join(s.home, ".qbit-shell", "agent", "qbit-setup.json")));
});

test("setup reports a missing git as an error (exit 1)", () => {
  const s = sandbox();
  // PATH holds one empty folder: no git, no pi. The launcher itself runs by absolute node path.
  const r = spawnSync(process.execPath, [cli, "setup"], { env: { ...s.env, PATH: s.base, Path: s.base }, encoding: "utf8", timeout: 60_000, cwd: s.base });
  assert.equal(r.status, 1, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /missing\s+git/);
});
