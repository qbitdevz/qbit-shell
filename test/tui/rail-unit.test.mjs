// Unit b1 wiring (docs/build/phase6/unit-b-rail.md, "Trigger"): which Pi event refreshes which source, what the unit hands the chrome (fold, rail, dirty count),
// the panel key, and what it does without a UI. Sources and the host have their own tests; this one proves they are connected.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ScrollView, VStack } from "@earendil-works/pi-tui";
import { bindLanguage } from "../../extensions/i18n/t.ts";
import { createRailUnit } from "../../extensions/ui/rail-unit.ts";
import { fakeCtx, fakePi, tmp, unitDeps } from "./shell-fakes.mjs";

bindLanguage(() => "en");
const tick = () => new Promise((r) => setImmediate(r));
const settle = async () => { for (let i = 0; i < 8; i++) await tick(); };
const declared = (taskFile) => ({ type: "message", message: { role: "toolResult", toolName: "qbit_declare", details: { declaration: { taskFile, level: "Tracked", rulesAtStake: [], interface: "none" } } } });

function clock() {
  let now = 1000;
  const timers = [];
  return { api: { now: () => now, schedule(fn, ms) { const t = { at: now + ms, fn }; timers.push(t); return () => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); }; } }, async advance(ms) {
    const end = now + ms;
    for (;;) { timers.sort((a, b) => a.at - b.at); const n = timers[0]; if (!n || n.at > end) break; timers.shift(); now = n.at; n.fn(); await settle(); }
    now = end;
  } };
}
function setup({ rail = "auto", entries, mode = "tui" } = {}) {
  const cwd = tmp("b1-unit"), time = clock(), runs = { status: 0, diff: 0 };
  mkdirSync(join(cwd, "odd/tasks"), { recursive: true });
  const taskFile = "odd/tasks/f.md";
  const write = (text) => writeFileSync(join(cwd, taskFile), text);
  write("## Tasks\nT1 S1 done first\nT2 S1 active second\n");
  const run = async (_cwd, args) => { runs[args[0]]++; return args[0] === "status" ? { code: 0, stdout: " M a.js\0" } : { code: 0, stdout: "5\t2\ta.js\0" }; };
  const { pi, fire } = fakePi(), shortcuts = {}, saved = [];
  pi.registerShortcut = (key, o) => { shortcuts[key] = o; };
  const chrome = { branch: null, model: null, effort: null, percent: null, cost: null, dirty: null, worker: false, rail: 0, panelKey: "alt+p" };
  const deps = unitDeps(tmp("b1-home"), { chrome, settings: { current: { theme: "dark", transparentChrome: false, rail }, save(patch) { saved.push(patch); deps.settings.current = { ...deps.settings.current, ...patch }; return { ok: true }; } } });
  createRailUnit({ run, ...time.api }).register(pi, deps);
  const { ctx, calls } = fakeCtx({ entries: entries ?? [declared(taskFile)] });
  ctx.cwd = cwd; ctx.mode = mode; ctx.hasUI = mode !== "print";
  calls.widgets = {}; calls.custom = [];
  ctx.ui.setWidget = (key, factory, options) => { calls.widgets[key] = { factory, options }; };
  ctx.ui.custom = async (factory, options) => { calls.custom.push({ factory, options }); };
  return { cwd, time, runs, pi, fire, shortcuts, saved, chrome, deps, ctx, calls, write, taskFile };
}
function piTui(columns, rows = 36) {
  const transcript = new ScrollView({ render: () => ["t"], invalidate() {} }), dock = new VStack([{ component: { render: () => ["d"], invalidate() {} } }]);
  const root = new VStack([{ component: transcript, basis: 0, grow: 1, shrink: 1, minSize: 1 }, { component: dock, basis: "auto", grow: 0, shrink: 1, minSize: 1 }]);
  const tui = { mode: "fullscreen", terminal: { columns, rows }, layoutRoot: root, requestRender() {}, setLayoutRoot(c) { this.layoutRoot = c; } };
  return { tui, root };
}

test("session start reads the tasks of the open task file, registers the host widget and the panel key, and the first Git read follows after the debounce", async () => {
  const s = setup();
  await s.fire("session_start", {}, s.ctx);
  assert.deepEqual(s.deps.bus.get().tasks.map((t) => [t.id, t.state]), [["T1", "done"], ["T2", "active"]]);
  assert.equal(s.calls.widgets["qbit-rail-host"].options.placement, "belowEditor");
  assert.equal(typeof s.shortcuts["alt+p"].handler, "function");
  assert.match(s.shortcuts["alt+p"].description, /\w/);
  assert.equal(s.runs.status, 0, "the Git read waits for its debounce");
  await s.time.advance(600); await settle();
  assert.equal(s.runs.status, 1);
  assert.equal(s.deps.bus.get().changes.files.length, 1);
  assert.equal(s.chrome.dirty, 1);
  assert.equal(s.chrome.fold(100, 80), "1/2 tasks · 1 file +5 −2 · alt+p panel");
  assert.equal(s.chrome.fold(100, 44), "1/2 · 1f");
});

test("each source has its own trigger: the end of a declaration, of a write to the task file, of a run; Git after write, edit, bash and the settled agent, never after a read (observe-only events: the shell registers no tool_result handler)", async () => {
  const s = setup();
  await s.fire("session_start", {}, s.ctx);
  await s.time.advance(600); await settle();
  const tasks = () => s.deps.bus.get().tasks.map((t) => t.state).join();
  let calls = 0;
  assert.equal(tasks(), "done,active");
  s.write("## Tasks\nT1 S1 done first\nT2 S1 done second\n");
  assert.equal(tasks(), "done,active", "nothing polls the file");
  const tool = async (toolName, { args, result } = {}) => { const toolCallId = `c${++calls}`; await s.fire("tool_execution_start", { toolCallId, toolName, args }, s.ctx); await s.fire("tool_execution_end", { toolCallId, toolName, result, isError: false }, s.ctx); };
  await tool("write", { args: { path: "src/other.js" } });
  assert.equal(tasks(), "done,active", "a write somewhere else is not a trigger");
  await tool("edit", { args: { path: join(s.cwd, "odd/tasks/f.md") } });
  assert.equal(tasks(), "done,done");
  s.write(["## Tasks", "T1 S1 done first", "T2 S1 blocked second", ""].join("\n"));
  await s.fire("agent_end", {}, s.ctx);
  assert.equal(tasks(), "done,blocked", "the end of a run");
  writeFileSync(join(s.cwd, "odd/tasks/g.md"), ["## Tasks", "T1 S1 pending other", ""].join("\n"));
  await tool("qbit_declare", { result: { details: { declaration: { taskFile: "odd/tasks/g.md" } } } });
  assert.equal(tasks(), "pending", "the declaration names a new file");
  await tool("qbit_declare", { result: { details: { declaration: { taskFile: "../escape.md" } } } });
  assert.equal(tasks(), "", "a path that climbs out of the project is refused: the empty state");
  await s.time.advance(600); await settle(); // the Git reads the tool events above asked for
  let before = s.runs.status;
  for (const [event, payload] of [["tool_execution_end", { toolName: "read" }], ["tool_execution_start", { toolName: "bash", args: { command: "ls" } }]]) { await s.fire(event, payload, s.ctx); await s.time.advance(600); await settle(); }
  assert.equal(s.runs.status, before, "a read or a start is not a trigger");
  for (const [event, payload] of [["tool_execution_end", { toolName: "write" }], ["tool_execution_end", { toolName: "edit" }], ["tool_execution_end", { toolName: "bash" }], ["agent_settled", { aborted: false }]]) {
    before = s.runs.status;
    await s.fire(event, payload, s.ctx); await s.time.advance(600); await settle();
    assert.equal(s.runs.status, before + 1, `${event} ${payload.toolName ?? ""}`);
  }
});

test("the widget the unit registers runs the host on every render: 150 columns mounts the rail and tells the chrome, 100 puts Pi's root back", async () => {
  const s = setup();
  await s.fire("session_start", {}, s.ctx);
  const { tui, root } = piTui(150);
  const widget = s.calls.widgets["qbit-rail-host"].factory(tui, {});
  assert.deepEqual(widget.render(150), [], "it draws nothing itself");
  assert.notEqual(tui.layoutRoot, root);
  assert.equal(s.chrome.rail, 40);
  tui.terminal.columns = 100;
  widget.render(100);
  assert.equal(tui.layoutRoot, root);
  assert.equal(s.chrome.rail, 0);
  assert.equal(typeof s.chrome.fold, "function", "the fold row stays");
  const off = setup({ rail: "off" });
  await off.fire("session_start", {}, off.ctx);
  const p = piTui(150);
  off.calls.widgets["qbit-rail-host"].factory(p.tui, {}).render(150);
  assert.equal(p.tui.layoutRoot, p.root, "the setting rail=off keeps Pi's root");
  assert.equal(off.chrome.rail, 0);
});

test("B46 the panel key toggles the rail and saves the setting at wide; at narrow and phone it opens the panel overlay; with the rail unavailable it opens the panel at wide too", async () => {
  const s = setup();
  await s.fire("session_start", {}, s.ctx);
  const { tui } = piTui(150);
  s.calls.widgets["qbit-rail-host"].factory(tui, {}).render(150);
  const press = () => s.shortcuts["alt+p"].handler(s.ctx);
  await press();
  assert.deepEqual(s.saved, [{ rail: "off" }]);
  assert.equal(s.calls.custom.length, 0);
  await press();
  assert.deepEqual(s.saved, [{ rail: "off" }, { rail: "auto" }]);
  tui.terminal.columns = 80;
  await press();
  assert.equal(s.calls.custom.length, 1);
  const options = (n) => { const o = s.calls.custom[n].options; assert.equal(o.overlay, true); return typeof o.overlayOptions === "function" ? o.overlayOptions() : o.overlayOptions; };
  assert.deepEqual(options(0), { width: 40, anchor: "top-right", maxHeight: 33, margin: { bottom: 3 } });
  tui.terminal.columns = 44;
  await press();
  assert.equal(options(1).width, "100%");
  assert.equal(s.saved.length, 2, "narrow never changes the setting");
  const bad = setup();
  await bad.fire("session_start", {}, bad.ctx);
  const t2 = piTui(150);
  t2.tui.layoutRoot = { render: () => [], invalidate() {} };
  bad.calls.widgets["qbit-rail-host"].factory(t2.tui, {}).render(150);
  await bad.shortcuts["alt+p"].handler(bad.ctx);
  assert.equal(bad.calls.custom.length, 1, "the panel is the permanent fallback");
  assert.deepEqual(bad.saved, []);
  const overlay = await bad.calls.custom[0].factory({ terminal: { columns: 150, rows: 36 }, requestRender() {} }, {}, { matches: () => false }, () => {});
  assert.equal(typeof overlay.render, "function");
  assert.equal(typeof overlay.handleInput, "function");
});

test("without a full-screen UI (print, JSON, RPC) the unit reads nothing, draws nothing and starts no timer", async () => {
  const s = setup({ mode: "print" });
  await s.fire("session_start", {}, s.ctx);
  assert.deepEqual(s.calls.widgets, {});
  assert.deepEqual(s.deps.bus.get().tasks, []);
  await s.fire("tool_execution_end", { toolName: "bash" }, s.ctx);
  await s.time.advance(1000); await settle();
  assert.equal(s.runs.status, 0);
});
