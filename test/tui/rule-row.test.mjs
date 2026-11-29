// Unit d1 tests D8-D15: the rule row against the artboard, the one live accent, the derived state, the clock, the render budget, the title.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bindLanguage } from "../../extensions/i18n/t.ts";
import { createAccent, ACCENT_PRIORITY } from "../../extensions/ui/accent.ts";
import { createBus } from "../../extensions/state/bus.ts";
import { createChrome } from "../../extensions/ui/chrome.ts";
import { clock as fmtClock, defaultPanelKey, ruleRow } from "../../extensions/ui/rule-row.ts";
import { createMachine, createTitleWriter, derivePhase, titleOf } from "../../extensions/ui/state-machine.ts";
import { STATES, TIERS, look, frame, goldenRows, diffRows, ruleInput, cellsOfLines } from "./chrome-fixtures.mjs";
import { strip } from "./helpers.mjs";

let lang = "en";
bindLanguage(() => lang);
const cells = (s) => [...s].length;

function fakeClock() {
  let t = 1000;
  const timers = new Set();
  return {
    now: () => t, active: () => timers.size,
    every(fn, ms) { const timer = { fn, ms }; timers.add(timer); return () => timers.delete(timer); },
    advance(ms) { t += ms; for (const timer of [...timers]) timer.fn(); },
  };
}
const machineWith = (env = {}) => {
  const clock = fakeClock(), bus = createBus(), ticks = [];
  const machine = createMachine({ bus, env, now: clock.now, every: clock.every, onTick: () => ticks.push(clock.now()) });
  machine.sessionStart({ hasModel: true });
  return { clock, bus, machine, ticks };
};

test("D8 the rule row and the input row of the six states at 150, 80 and 44 equal the artboard's, by role grid", () => {
  for (const state of STATES) for (const tier of Object.keys(TIERS)) {
    const [rule, input] = frame(state, tier);
    const want = goldenRows(state, tier);
    const diff = diffRows([want[0], want[1]], [rule, input]);
    assert.equal(diff, "", `${state}-${tier}\n${diff}`);
  }
});

test("D8 the rule row fits every width from 20 to 200 in both languages, with no fold row and with a long one", () => {
  for (const l of ["en", "es"]) for (const state of STATES) {
    lang = l;
    for (let w = 20; w <= 200; w++) {
      for (const fold of [() => "", (max) => ("x".repeat(70)).slice(0, max)]) {
        const row = strip(ruleRow({ ...ruleInput(state, "narrow"), fold, rail: w >= 140 ? 40 : 0 }, w, look));
        assert.equal(cells(row), w, `${l} ${state} width ${w}: |${row}|`);
      }
    }
  }
  lang = "en";
  assert.equal(fmtClock(42e3), "0:42");
  assert.equal(fmtClock(72e3), "1:12");
  assert.equal(fmtClock(3723e3), "1:02:03");
  assert.equal(defaultPanelKey({}, "linux"), "alt+p");
  assert.equal(defaultPanelKey({}, "win32"), "alt+o");
  assert.equal(defaultPanelKey({ WSL_DISTRO_NAME: "Ubuntu" }, "linux"), "alt+o");
});

test("D9 only working carries the gradient; with a card holding the accent the live rule is plain; one strong element per frame", () => {
  // a rendered gradient names its end stops by token (grid.mjs), so a heavy rule in info, accent or ok is the gradient
  const strong = (c) => (c.ch === "━" && ["gradient", "info", "accent", "ok"].includes(c.fg)) || (c.fg === "accent" && c.bold && /[─│╭╮╰╯]/u.test(c.ch));
  const count = (rows) => { const hit = rows.flatMap((row, y) => (row.some(strong) ? [y] : [])); return hit.filter((y, i) => i === 0 || y !== hit[i - 1] + 1).length; };
  for (const state of STATES) for (const tier of Object.keys(TIERS)) {
    const rows = cellsOfLines(frame(state, tier));
    assert.equal(count(rows), state === "working" || state === "worker" ? 1 : 0, `${state}-${tier}`);
  }
  const accent = createAccent();
  const { machine, bus } = machineWith();
  const chrome = createChrome({ bus, accent, settings: { current: { theme: "dark", transparentChrome: false } }, env: {} }, { branch: null, model: "m", effort: null, percent: null, cost: null, dirty: null, worker: false, rail: 0, panelKey: "alt+p" }, machine);
  const gradientCells = () => cellsOfLines([chrome.ruleLine(80)])[0].filter((c) => c.ch === "━" && c.fg !== "line").length;
  assert.equal(gradientCells(), 0);
  machine.agentStart();
  assert.ok(gradientCells() > 0 && accent.holder() === "liveRule");
  accent.claim("card", ACCENT_PRIORITY.cardEdge);
  assert.equal(gradientCells(), 0, "the card owns the accent");
  assert.match(strip(chrome.ruleLine(80)), /^─ ◐ working 0:00 ─+$/);
  accent.release("card");
  assert.ok(gradientCells() > 0);
  machine.agentEnd();
  assert.equal(accent.holder(), undefined, "leaving working releases the claim");
});

test("D10 state priority: every combination of conditions gives the documented state", () => {
  for (let n = 0; n < 16; n++) {
    const c = { noModel: !!(n & 1), prompts: n & 2 ? 1 : 0, stopped: !!(n & 4), running: !!(n & 8) };
    const want = c.noModel ? "nomodel" : c.prompts ? "waiting" : c.stopped ? "stopped" : c.running ? "working" : "idle";
    assert.equal(derivePhase(c), want, JSON.stringify(c));
  }
});

test("D11 a confirm, select, input or custom prompt means waiting with no card installed; its end restores the state before it", () => {
  const { machine, bus } = machineWith();
  for (const kind of ["confirm", "select", "input", "custom"]) {
    machine.agentStart();
    machine.promptStart(kind);
    assert.equal(machine.view().phase, "waiting", kind);
    assert.equal(bus.get().phase, "waiting");
    assert.equal(typeof bus.get().waitingSince, "number");
    machine.promptEnd(kind);
    assert.equal(machine.view().phase, "working", kind);
    assert.equal(bus.get().waitingSince, null);
    machine.agentEnd();
  }
  machine.promptStart("editor");
  assert.equal(machine.view().phase, "idle", "Pi's own editor prompt is not an ask");
  machine.promptStart("confirm"); machine.promptStart("select"); machine.promptEnd("select");
  assert.equal(machine.view().phase, "waiting", "two prompts: still waiting after the first ends");
  machine.promptEnd("confirm"); machine.promptEnd("confirm");
  assert.equal(machine.view().phase, "idle", "an unmatched end never goes below zero");
});

test("D12 an assistant error or abort leaves stopped once the run ends; a new run clears it; other messages do not stop anything", () => {
  const { machine } = machineWith();
  const msg = (role, stopReason) => ({ role, stopReason });
  machine.agentStart();
  machine.messageEnd(msg("assistant", "error"));
  assert.equal(machine.view().phase, "working", "the run may still retry");
  machine.agentEnd();
  assert.equal(machine.view().phase, "stopped");
  machine.agentSettled(false);
  assert.equal(machine.view().phase, "stopped");
  machine.agentStart();
  assert.equal(machine.view().phase, "working");
  machine.agentEnd(); machine.agentSettled(false);
  assert.equal(machine.view().phase, "idle");
  machine.agentStart(); machine.messageEnd(msg("assistant", "aborted")); machine.agentEnd(); machine.agentSettled(true);
  assert.equal(machine.view().phase, "stopped");
  machine.agentStart(); machine.messageEnd(msg("toolResult", "error")); machine.messageEnd(msg("assistant", "stop")); machine.agentEnd();
  assert.equal(machine.view().phase, "idle");
  machine.agentStart(); machine.agentEnd(); machine.agentSettled(true);
  assert.equal(machine.view().phase, "stopped", "settled after an abort");
  machine.modelChanged(false);
  assert.equal(machine.view().phase, "nomodel");
  machine.modelChanged(true); machine.sessionStart({ hasModel: true });
  assert.equal(machine.view().phase, "idle", "a new session starts clean");
});

test("D13 the 250 ms timer exists only while working, stops when the state leaves it, and is absent with QBIT_REDUCE_MOTION", () => {
  const { clock, machine, ticks } = machineWith();
  assert.equal(clock.active(), 0);
  machine.agentStart();
  assert.equal(clock.active(), 1);
  clock.advance(250); clock.advance(250);
  assert.deepEqual([machine.view().frame, ticks.length, machine.view().elapsedMs], [2, 2, 500]);
  clock.advance(41500);
  assert.equal(machine.view().elapsedMs, 42000);
  machine.promptStart("confirm");
  assert.equal(clock.active(), 0, "waiting is not working");
  machine.promptEnd("confirm");
  assert.equal(clock.active(), 1);
  machine.agentEnd();
  assert.equal(clock.active(), 0);
  assert.equal(machine.view().elapsedMs, 0, "idle has no clock");
  const quiet = machineWith({ QBIT_REDUCE_MOTION: "1" });
  quiet.machine.agentStart();
  assert.equal(quiet.clock.active(), 0);
  assert.equal(quiet.machine.view().phase, "working");
  const real = createMachine({ bus: createBus(), env: {} });
  real.agentStart();
  real.agentEnd(); // the default timer is unref'd and cleared: the test process would hang otherwise
});

test("D14 an idle session builds the status bar and the rule row once however often Pi asks; a change builds once more", () => {
  const { machine, bus } = machineWith();
  const data = { branch: "main", model: "claude-sonnet-5-5", effort: "medium", percent: 10, cost: 0.5, dirty: null, worker: false, rail: 0, panelKey: "alt+p" };
  const chrome = createChrome({ bus, accent: createAccent(), settings: { current: { theme: "dark", transparentChrome: false } }, env: {} }, data, machine);
  for (let i = 0; i < 100; i++) { chrome.statusLine(150); chrome.ruleLine(150); }
  assert.deepEqual([chrome.builds.status, chrome.builds.rule], [1, 1]);
  chrome.statusLine(80); chrome.ruleLine(80);
  assert.deepEqual([chrome.builds.status, chrome.builds.rule], [2, 2], "another width");
  data.percent = 11;
  chrome.statusLine(80); chrome.ruleLine(80);
  assert.deepEqual([chrome.builds.status, chrome.builds.rule], [3, 2], "new data rebuilds the bar, not the rule");
  bus.publish({ depth: "256" });
  chrome.statusLine(80); chrome.ruleLine(80);
  assert.deepEqual([chrome.builds.status, chrome.builds.rule], [4, 3], "a depth change rebuilds both");
});

test("D15 the title carries glyph and word, and is written at most once a second", () => {
  assert.equal(titleOf("waiting", "fix login"), "qbit-shell · ◆ waiting for your OK · fix login");
  assert.equal(titleOf("idle", undefined), "qbit-shell · ○ ready");
  assert.equal(titleOf("working", "x"), "qbit-shell · ◐ working · x");
  lang = "es";
  assert.equal(titleOf("waiting", "x"), "qbit-shell · ◆ esperando tu OK · x");
  assert.equal(titleOf("nomodel", "x"), "qbit-shell · ○ sin modelo · x");
  lang = "en";
  let t = 0;
  const writes = [], pending = [];
  const writer = createTitleWriter({ set: (s) => writes.push(s), now: () => t, later: (fn, ms) => { pending.push([fn, ms]); return () => pending.splice(0); } });
  writer.update("a"); writer.update("a");
  assert.deepEqual(writes, ["a"]);
  t = 300; writer.update("b"); writer.update("c");
  assert.deepEqual([writes.length, pending.length, pending[0][1]], [1, 1, 700], "one trailing write, scheduled for the end of the second");
  t = 1000; pending[0][0]();
  assert.deepEqual(writes, ["a", "c"]);
  t = 1500; writer.update("c");
  assert.equal(writes.length, 2, "an unchanged title is not written");
  t = 5000; writer.update("d");
  assert.deepEqual(writes, ["a", "c", "d"]);
});
