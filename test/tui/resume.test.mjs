// Unit d2 tests D31-D34 (resuming from the idle screen) and the no-model rule: the screen never opens a credential file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { bindLanguage, t } from "../../extensions/i18n/t.ts";
import { headerUnit } from "../../extensions/ui/header.ts";
import { root } from "../helpers/env.mjs";
import { fakeCtx, fakePi, headerOf, tmp, unitDeps, user, HEADER, writeSession } from "./shell-fakes.mjs";
import { strip } from "./helpers.mjs";

bindLanguage(() => "en");
const TAB = "\t", SHIFT_TAB = "\x1b[Z", ENTER = "\r";

/** The unit with two recent sessions in this project's folder. */
async function idleScreen({ model = { id: "m" }, withSessions = true } = {}) {
  const home = tmp("d31"), dir = join(home, "sessions", "--p--");
  mkdirSync(dir, { recursive: true });
  const a = withSessions ? writeSession(dir, "a.jsonl", [HEADER, user("First session")], new Date(2026, 10, 28)) : "";
  const b = withSessions ? writeSession(dir, "b.jsonl", [HEADER, user("Second session")], new Date(2026, 10, 27)) : "";
  const deps = unitDeps(home), host = fakePi();
  headerUnit.register(host.pi, deps);
  const c = fakeCtx({ model, dir, file: join(dir, "current.jsonl") });
  await host.fire("session_start", { reason: "startup" }, c.ctx);
  const hook = deps.editorHooks[0];
  const rows = () => headerOf(c.calls).render(80).map(strip);
  const key = (data, text = "") => hook.onKey(data, { getText: () => text });
  return { home, dir, a, b, deps, host, c, hook, rows, key, selected: () => rows().findIndex((l) => l.includes("▸")) };
}

test("D31 tab and shift+tab move the ▸ selection only with an empty draft and a visible banner", async () => {
  const s = await idleScreen();
  const first = s.selected();
  assert.ok(first > 0 && s.rows()[first].includes("First session"));
  assert.equal(s.key(TAB), true);
  assert.ok(s.rows()[s.selected()].includes("Second session"));
  assert.equal(s.key(TAB), true, "wraps around");
  assert.ok(s.rows()[s.selected()].includes("First session"));
  assert.equal(s.key(SHIFT_TAB), true);
  assert.ok(s.rows()[s.selected()].includes("Second session"));
  // text in the draft: Pi's own tab and enter
  assert.equal(s.key(TAB, "some draft"), false);
  assert.equal(s.key(SHIFT_TAB, "x"), false);
  assert.equal(s.key("a"), false, "other keys are never taken");
  assert.ok(s.rows()[s.selected()].includes("Second session"), "a refused key moved nothing");
});

test("D32 enter on an empty draft dispatches /qbit:resume once for the selected session; with text it is Pi's submit", async () => {
  const s = await idleScreen();
  assert.equal(s.key(ENTER, "text"), false);
  assert.deepEqual(s.host.sent, []);
  s.key(TAB);
  assert.equal(s.key(ENTER), true);
  assert.deepEqual(s.host.sent, [[`/qbit:resume ${s.b}`, { expandPromptTemplates: true }]]);
  assert.equal(s.c.calls.switched.length, 0, "the key only dispatches; the command switches");
});

test("D33 /qbit:resume switches to a session file of this home and refuses a path outside it, one that is not .jsonl, one that is missing", async () => {
  const s = await idleScreen();
  const run = (arg) => s.host.commands["qbit:resume"].handler(arg, s.c.ctx);
  const outside = join(tmp("outside"), "x.jsonl");
  writeFileSync(outside, "{}\n");
  const notJsonl = join(s.dir, "notes.txt");
  writeFileSync(notJsonl, "hi");
  for (const bad of [outside, notJsonl, join(s.dir, "gone.jsonl"), join(s.dir, "..", "..", "..", "x.jsonl"), "", "   ", join(s.home, "auth.json")]) await run(bad);
  assert.deepEqual(s.c.calls.switched, []);
  assert.equal(s.c.calls.notify.length, 7);
  assert.ok(s.c.calls.notify.every(([m, level]) => m === t("resume.refused") && level === "warning"));
  await run(`  ${s.a}  `);
  assert.deepEqual(s.c.calls.switched, [s.a]);
  assert.equal(s.host.commands["qbit:resume"].description, t("resume.desc"));
});

test("D34 after the first message, and with no recent sessions or no model, the keys are Pi's again", async () => {
  const s = await idleScreen();
  await s.host.fire("message_end", { message: { role: "user", content: "go" } }, s.c.ctx);
  assert.equal(s.key(TAB), false);
  assert.equal(s.key(ENTER), false);
  assert.deepEqual(s.host.sent, []);
  const none = await idleScreen({ withSessions: false });
  assert.equal(none.key(TAB), false);
  assert.equal(none.key(ENTER), false);
  const nm = await idleScreen({ model: undefined });
  nm.deps.bus.publish({ phase: "nomodel" });
  assert.equal(nm.key(TAB), false, "the no-model card has nothing to select");
  assert.equal(nm.key(ENTER), false);
  // a resumed session that has content never takes the keys either
  const home = tmp("d34"), host = fakePi(), deps = unitDeps(home);
  headerUnit.register(host.pi, deps);
  const c = fakeCtx({ entries: [{ type: "message", message: { role: "user", content: "earlier" } }], dir: join(home, "sessions", "--p--") });
  await host.fire("session_start", { reason: "resume" }, c.ctx);
  assert.equal(deps.editorHooks[0].onKey(TAB, { getText: () => "" }), false);
});

// --- the no-model screen decides from what Pi reports and opens no credential file ---
const trace = join(root, "test", "helpers", "trace-fs.cjs");
const script = join(root, "test", "tui", "nomodel-trace.mjs");
const AUTH = ["auth", "json"].join(".");
function traced(home, ...extra) {
  const file = join(home, "trace.log");
  const r = spawnSync(process.execPath, [script, home, ...extra], { env: { ...process.env, NODE_OPTIONS: `--require ${JSON.stringify(trace)}`, QBIT_TRACE_FILE: file }, encoding: "utf8", timeout: 60_000 });
  return { ...r, paths: existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : [] };
}

test("N1 the trace helper does see a stat of the credential file (it can fail)", () => {
  const home = tmp("n1");
  writeFileSync(join(home, AUTH), "CANARY-CREDENTIAL-DO-NOT-OPEN");
  const r = traced(home, "--touch");
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.ok(r.paths.some((p) => p.endsWith(AUTH)), "the stat is recorded");
});

test("N2 the no-model screen is drawn from Pi's report alone: no stat, no open, no read of any credential file", () => {
  const home = tmp("n2");
  writeFileSync(join(home, AUTH), "CANARY-CREDENTIAL-DO-NOT-OPEN");
  const r = traced(home);
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /no-model screen drawn/);
  assert.ok(r.paths.some((p) => p.includes("sessions")), "the trace is active and saw the sessions folder");
  assert.deepEqual(r.paths.filter((p) => /auth\.json|credentials?|\.env|token|secret/i.test(p.split(/[\\/]/).pop())), []);
});
