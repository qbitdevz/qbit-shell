// Phase 1 exit: with `pi` absent from PATH, an empty HOME and a scripted provider (no network, no key), `qbit` completes a
// session: the qbit-ai core is loaded (-e), a guard acts, a delegated worker starts through QBIT_PI_COMMAND and reports,
// and nothing of the owner's is read. One run, shared by the assertions below. Runs on every system; no skip.
import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, isAbsolute, dirname } from "node:path";
import { cli, realHome, root, sandbox } from "./helpers/env.mjs";
import { norm, ownerReads, strayReads } from "./helpers/reads.mjs";
import { declareProvider, messageTexts, startScriptedProvider, text, toolCall } from "./helpers/scripted-provider.mjs";

const trace = join(root, "test", "helpers", "trace-fs.cjs");
const CORE_MARKER = "R01 Read-only by default."; // first rule of qbit-ai's rules/core.md
const WORKER_REPORT = "WORKER-REPORT: scripted worker finished";
const GUARD_REFUSAL = "Blocked: call qbit_declare before the first write of this task.";

const isWorker = (body) => messageTexts(body, "user").some((t) => t.includes("Carry out the task above."));
const hasToolResult = (body, needle) => messageTexts(body, "tool").some((t) => t.includes(needle));

// The script: main request 1 writes without a declaration (the guard refuses); request 2 sees the refusal and delegates;
// the worker's only request answers with its report; the main request after it sees the report and ends.
function respond({ body }) {
  if (isWorker(body)) return text(WORKER_REPORT);
  if (hasToolResult(body, WORKER_REPORT)) return text("All done.");
  if (hasToolResult(body, GUARD_REFUSAL)) return toolCall("subagent_run", { agent: "explore", task: "Report that you started." });
  return toolCall("write", { path: "x.txt", content: "hello" });
}

let run;
let provider;
let s;

before(async () => {
  s = sandbox();
  provider = await startScriptedProvider(respond);
  const model = declareProvider(s.qbitHome, provider.baseUrl);
  // the explore worker runs on the scripted model too (qbit-ai reads delegation.models from the home settings)
  writeFileSync(join(s.qbitHome, "settings.json"), JSON.stringify({ delegation: { models: { explore: model } } }));
  const project = join(s.base, "project");
  mkdirSync(project, { recursive: true });
  spawnSync("git", ["init", "-q"], { cwd: project, env: s.env });
  const traceFile = join(s.base, "trace.log");
  const env = { ...s.env, PI_OFFLINE: "1", QBIT_MEMORY: "off", NODE_OPTIONS: `--require ${JSON.stringify(trace)}`, QBIT_TRACE_FILE: traceFile };
  delete env.QBIT_PI_COMMAND;

  const child = spawn(process.execPath, [cli, "--mode", "rpc", "--model", model, "--no-skills"], { env, cwd: project, stdio: ["pipe", "pipe", "pipe"] });
  let out = "";
  let err = "";
  child.stderr.on("data", (d) => (err += d));
  const finished = new Promise((ok) => {
    let sent = false;
    const events = [];
    child.stdout.on("data", (d) => {
      out += d;
      for (const line of out.split("\n")) {
        if (line.includes('"agent_end"') && !sent) {
          sent = true;
          child.stdin.end();
        }
      }
    });
    child.on("close", (code) => ok({ code, events }));
  });
  child.stdin.write(JSON.stringify({ type: "prompt", message: "Create x.txt, then ask a worker to report." }) + "\n");
  const timer = setTimeout(() => child.kill(), 50_000);
  const { code } = await finished;
  clearTimeout(timer);
  const traced = existsSync(traceFile) ? readFileSync(traceFile, "utf8").split("\n").filter(Boolean) : [];
  run = { code, out, err, traced, project };
}, { timeout: 60_000 });

after(async () => {
  await provider?.close();
});

test("the session completes: agent_end, exit 0, no provider error", () => {
  assert.ok(run.out.includes('"agent_end"'), `no agent_end.\nstdout: ${run.out.slice(-1500)}\nstderr: ${run.err.slice(-1500)}`);
  assert.equal(run.code, 0, run.err);
  assert.ok(!/"stopReason":"error"/.test(run.out), run.out.slice(-1500));
});

test("the qbit-ai core is in the system prompt the server receives (-e loads qbit-ai)", () => {
  const first = provider.requests.find((r) => !isWorker(r.body));
  assert.ok(first, "no main request reached the server");
  assert.ok(messageTexts(first.body, "system").some((t) => t.includes(CORE_MARKER)), "core rule missing from the system prompt");
  assert.ok((first.body.tools ?? []).some((t) => t.function?.name === "subagent_run"), "qbit-ai tools missing");
});

test("a guard acts: the write without a declaration is refused and the refusal reaches the server", () => {
  const second = provider.requests.filter((r) => !isWorker(r.body))[1];
  assert.ok(second, "the model never got a second request");
  assert.ok(hasToolResult(second.body, GUARD_REFUSAL), "the refusal text did not come back as the tool result");
  assert.ok(!existsSync(join(run.project, "x.txt")), "x.txt was written");
});

test("a worker starts through QBIT_PI_COMMAND (no pi on PATH) and its report returns to the model", () => {
  const workers = provider.requests.filter((r) => isWorker(r.body));
  assert.equal(workers.length, 1, "exactly one worker request expected");
  assert.ok(!messageTexts(workers[0].body, "system").some((t) => t.includes(CORE_MARKER)), "a worker gets no rules from the session");
  const last = provider.requests.filter((r) => !isWorker(r.body)).at(-1);
  assert.ok(hasToolResult(last.body, WORKER_REPORT), "the worker's report did not reach the main model");
  assert.equal(provider.requests.length, 4);
});

test("no file of the owner's is read: nothing under ~/.pi, ~/.qbit-ai, ~/.qbit-shell, nor anywhere else in the real home", () => {
  assert.ok(run.traced.length > 0, "the trace preload is active");
  const allowed = [root, tmpdir(), s.base, dirname(process.execPath), join(dirname(process.execPath), "..")];
  const abs = run.traced.filter((p) => isAbsolute(p));
  const ownerFolders = [join(realHome, ".pi"), join(realHome, ".qbit-ai"), join(realHome, ".qbit-shell"), join(s.home, ".pi"), join(s.home, ".qbit-ai"), join(s.home, ".qbit-shell")];
  assert.deepEqual(ownerReads(abs, ownerFolders), []);
  // a PATH search (the optional qbit-vault lookup stats <PATH folder>/<name>) is not a read of the owner's files
  const pathDirs = (s.env.PATH ?? "").split(delimiter).filter(Boolean).map((d) => norm(d));
  // Pi looks for AGENTS.md, CLAUDE.md and .agents/skills in every folder above the project it runs in. That is its own context
  // discovery for the user's project, not a read by qbit-shell; where the temp folder sits under the real home (Windows) the
  // folders above it are probed. Those probes (the folder, or a context file name inside it) are not counted; any other path is.
  const above = new Set();
  for (let d = norm(run.project); ; d = norm(dirname(d))) {
    above.add(d);
    if (dirname(d) === d || norm(dirname(d)) === d) break;
  }
  const probe = (p) => above.has(norm(p)) || above.has(norm(dirname(p))) || (norm(p).endsWith("/.agents/skills") && above.has(norm(dirname(dirname(p)))));
  // The test's own sandbox is not the owner's. On Windows the temp folder is under the real home, and the run spells its paths
  // differently from tmpdir(): qbit-ai resolves the git root with realpath, so a read of <sandbox>/project/.qbit/settings.json is
  // traced with the long name (C:/Users/runneradmin/...) while tmpdir() on a GitHub runner gives the 8.3 short name (C:/Users/RUNNER~1/...).
  // Both spellings are excluded (the path as created and its realpath). Why it passed locally: here the user name (QuBit) has no
  // 8.3 alias, so tmpdir() and its realpath are identical and the read already fell under the allowed temp folder; the runner's
  // short name was the only difference. test/reads.test.mjs proves the classifier on Windows-shaped paths on every OS.
  const sandboxRoots = [s.base, realpathSync.native(s.base)];
  const strays = strayReads(abs, { realHome, allowed, sandboxRoots, pathDirs, probe });
  assert.deepEqual(strays, []);
  assert.equal(readFileSync(join(s.home, ".pi", "agent", "AGENTS.md"), "utf8"), "CANARY-PI\n");
});
