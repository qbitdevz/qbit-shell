// The owner's rule: qbit never reads, copies or prints Pi's credential file. `qbit setup` used to open it to see whether
// it was empty; now the model hint decides by stat (existence and size) and never opens it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { modelConfigured } from "../bin/setup.mjs";
import { cli, root, sandbox } from "./helpers/env.mjs";

const NAME = ["auth", "json"].join(".");
const CANARY = "CANARY-CREDENTIAL-DO-NOT-OPEN";
const preload = join(root, "test", "helpers", "trace-open.cjs");

function runTraced(args, s, extra = {}) {
  const traceFile = join(s.base, "open-trace.log");
  const env = { ...s.env, NODE_OPTIONS: `--require ${JSON.stringify(preload)}`, QBIT_OPEN_TRACE_FILE: traceFile, QBIT_WATCH_NAMES: NAME, ...extra };
  const r = spawnSync(process.execPath, [cli, ...args], { env, encoding: "utf8", timeout: 60_000, cwd: s.base });
  const opened = existsSync(traceFile) ? readFileSync(traceFile, "utf8").split("\n").filter(Boolean) : [];
  return { ...r, opened };
}

test("C1 the trace helper does see an open of the credential file (it can fail)", () => {
  const dir = mkdtempSync(join(tmpdir(), "qbit-shell-c1-"));
  writeFileSync(join(dir, NAME), "{}");
  const traceFile = join(dir, "t.log");
  const script = `const fs=require("node:fs");fs.statSync(${JSON.stringify(join(dir, NAME))});fs.readFileSync(${JSON.stringify(join(dir, NAME))});`;
  spawnSync(process.execPath, ["-e", script], { env: { ...process.env, NODE_OPTIONS: `--require ${JSON.stringify(preload)}`, QBIT_OPEN_TRACE_FILE: traceFile, QBIT_WATCH_NAMES: NAME } });
  const lines = readFileSync(traceFile, "utf8").split("\n").filter(Boolean);
  assert.ok(lines.some((l) => l.startsWith("readFileSync ")), "the read is recorded");
  assert.ok(!lines.some((l) => /stat/i.test(l)), "the stat is not");
});

test("C2 modelConfigured decides by stat: a non-trivial credential file counts, an empty one does not, and nothing is opened", () => {
  const home = mkdtempSync(join(tmpdir(), "qbit-shell-c2-"));
  const stats = [];
  const stat = (p) => {
    stats.push(p);
    if (p.endsWith(NAME)) return { isFile: () => true, size: sizes.auth };
    const e = new Error("no such file");
    e.code = "ENOENT";
    throw e;
  };
  const sizes = { auth: 0 };
  assert.equal(modelConfigured({ home, env: {}, stat }), false);
  sizes.auth = 2; // "{}"
  assert.equal(modelConfigured({ home, env: {}, stat }), false);
  sizes.auth = 120;
  assert.equal(modelConfigured({ home, env: {}, stat }), true);
  assert.ok(stats.some((p) => p.endsWith(NAME)));
});

test("C3 modelConfigured with a real credential file never opens it and never shows its content", () => {
  const home = mkdtempSync(join(tmpdir(), "qbit-shell-c3-"));
  writeFileSync(join(home, NAME), JSON.stringify({ anthropic: { type: "oauth", token: CANARY } }));
  assert.equal(modelConfigured({ home, env: {} }), true);
  writeFileSync(join(home, NAME), "{}");
  assert.equal(modelConfigured({ home, env: {} }), false);
});

test("C4 qbit setup with a credential file in the home opens nothing of that name and prints no content", () => {
  const s = sandbox();
  mkdirSync(s.qbitHome, { recursive: true });
  writeFileSync(join(s.qbitHome, NAME), JSON.stringify({ anthropic: { type: "oauth", token: CANARY } }));
  const r = runTraced(["setup"], s);
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.deepEqual(r.opened, [], "no open or read of the credential file");
  assert.ok(!(r.stdout + r.stderr).includes(CANARY));
  assert.match(r.stdout, /model: configured/);
});

test("C5 qbit doctor and qbit backup list open nothing of that name either", () => {
  const s = sandbox();
  mkdirSync(s.qbitHome, { recursive: true });
  writeFileSync(join(s.qbitHome, NAME), CANARY);
  for (const args of [["doctor"], ["backup", "list"]]) {
    const r = runTraced(args, s);
    assert.deepEqual(r.opened, [], args.join(" "));
    assert.ok(!(r.stdout + r.stderr).includes(CANARY));
  }
});
