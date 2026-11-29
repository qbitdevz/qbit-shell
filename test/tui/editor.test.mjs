// Unit d1 tests D16-D20: the editor shell. QbitEditor puts the rule row on Pi's top border and drops the bottom border, keeps the content, the cursor
// and the autocomplete list, draws the placeholder over the empty first row, degrades to a widget when the shape drifts or another editor is installed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CURSOR_MARKER } from "@earendil-works/pi-tui";
import { bindLanguage } from "../../extensions/i18n/t.ts";
import { createShell } from "../../extensions/qbit-shell.ts";
import { chromeUnit } from "../../extensions/ui/chrome.ts";
import { QbitEditor } from "../../extensions/ui/editor.ts";
import { newEditor, viewOf, fakeTui, fakeTheme, fakeKeys, clean } from "./chrome-fixtures.mjs";
import { strip } from "./helpers.mjs";
import { sandbox } from "../helpers/env.mjs";

bindLanguage(() => "en");
const plain = (lines) => lines.map((l) => strip(clean(l)));
const cells = (s) => [...s].length;

test("D16 the first line becomes the rule row, the last border is gone, the cursor marker and the autocomplete lines survive", () => {
  const view = viewOf("idle", "narrow");
  const editor = newEditor(view);
  editor.focused = true;
  editor.setText("first line\nsecond");
  let lines = editor.render(80);
  assert.equal(lines[0], view.rule(80));
  assert.deepEqual(plain(lines).slice(1), ["  › first line" + " ".repeat(66), "    second" + " ".repeat(70)]);
  assert.ok(lines.join("").includes(CURSOR_MARKER), "the cursor marker is kept");
  assert.ok(!plain(lines).some((l) => /^─+$/.test(l)), "no bare border line is left");
  editor.autocompleteState = "regular";
  editor.autocompleteList = { render: (w) => ["/help".padEnd(w), "/model".padEnd(w)] };
  lines = editor.render(80);
  assert.deepEqual(plain(lines).slice(3).map((l) => l.trim()), ["/help", "/model"]);
  assert.ok(lines.every((l) => cells(strip(clean(l))) === 80));
});

test("D16 at the wide tier the text stays out of the rail's columns and those cells are painted as the rail", () => {
  const editor = newEditor(viewOf("working", "wide"));
  editor.setText("x".repeat(400));
  const lines = editor.render(150);
  assert.ok(lines.length > 3, "long text wraps inside the left 106 columns");
  for (const line of lines.slice(1)) assert.equal(cells(strip(clean(line))), 150);
  assert.match(lines[1], /\x1b\[[0-9;]*48;2;11;18;27m {40}\x1b\[0m$/, "40 cells on --panel");
});

test("D17 the placeholder is drawn over the empty first row, never as editor text, and goes away at the first key", () => {
  const editor = newEditor(viewOf("idle", "narrow"));
  assert.equal(editor.getText(), "");
  assert.equal(plain(editor.render(80))[1].trimEnd(), "  › describe what you want, or / for commands");
  assert.equal(editor.getText(), "", "the draft is still empty");
  const phone = plain(newEditor(viewOf("idle", "phone")).render(44))[1].trimEnd();
  assert.equal(phone, " › describe the task, or / for commands");
  editor.handleInput("h");
  assert.equal(editor.getText(), "h");
  assert.equal(plain(editor.render(80))[1].trimEnd(), "  › h");
});

test("D18 guard G4: a render whose borders are not where Pi 1.6.0 puts them selects the widget fallback, and the rows still exist", async () => {
  const { ctx, fire, shell } = harness();
  await fire("session_start", ctx);
  const editor = ctx.editors.at(-1)(fakeTui(), fakeTheme, fakeKeys);
  editor.renderTopBorder = (w) => "─".repeat(w); // a Pi that stopped calling the border hooks
  editor.renderBottomBorder = (w) => "─".repeat(w);
  const lines = editor.render(80);
  assert.equal(lines.length, 3, "Pi's own render is passed through untouched");
  assert.equal(ctx.widgets.length, 1, "the widget fallback is installed once");
  editor.render(80);
  assert.equal(ctx.widgets.length, 1);
  const [key, factory, options] = ctx.widgets[0];
  assert.deepEqual([key, options.placement], ["qbit-rule", "aboveEditor"]);
  assert.match(strip(factory(fakeTui(), {}).render(80)[0]), /^─ ○ (ready|listo) ─+ alt\+[po] panel ─$/);
  assert.ok(ctx.footers.length === 1, "the status bar is installed");
  assert.ok(shell);
});

test("D19 with another extension's editor already installed the shell leaves it alone and draws the rule row as a widget", async () => {
  const { ctx, fire } = harness({ foreignEditor: true });
  await fire("session_start", ctx);
  assert.equal(ctx.editors.length, 0);
  assert.equal(ctx.widgets.length, 1);
  assert.equal(ctx.widgets[0][0], "qbit-rule");
  assert.equal(ctx.footers.length, 1);
  assert.deepEqual(ctx.workingVisible, [false]);
});

test("D20 the hook list calls onKey in registration order and stops at the first that consumes; decorate sees the lines", () => {
  const editor = newEditor(viewOf("idle", "narrow"));
  const seen = [];
  editor.addHook({ onKey: (d) => (seen.push(["a", d]), d === "1") });
  editor.addHook({ onKey: (d) => (seen.push(["b", d]), d === "2"), decorate: (lines) => lines.map((l, i) => (i === 1 ? "DECORATED" : l)) });
  editor.addHook({ onKey: (d) => (seen.push(["c", d]), false) });
  editor.handleInput("1"); editor.handleInput("2"); editor.handleInput("z");
  assert.deepEqual(seen, [["a", "1"], ["a", "2"], ["b", "2"], ["a", "z"], ["b", "z"], ["c", "z"]]);
  assert.equal(editor.getText(), "z", "only the unconsumed key reached Pi's editor");
  assert.equal(editor.render(80)[1], "DECORATED");
});

test("the unit feeds the rows from Pi's events: cost from the entries then from message_end, the state from agent and prompt events, the title from the state", async () => {
  const { ctx, fire, shell } = harness();
  const cost = (total) => ({ role: "assistant", stopReason: "stop", usage: { cost: { total } } });
  ctx.sessionManager.getEntries = () => [{ type: "message", message: cost(0.5) }, { type: "message", message: { role: "user" } }, { type: "message", message: cost(0.25) }, { type: "custom" }];
  await fire("session_start", ctx);
  const footer = ctx.footers[0](fakeTui(), fakeTheme, { getGitBranch: () => "main", onBranchChange: () => () => {} });
  const row = () => strip(footer.render(150)[0]);
  assert.match(row(), /^ main {2,}claude-sonnet-5-5 · medium {2}│ {2}ctx ━+─* 10% {2}│ {2}\$0\.75 $/u);
  await fire("message_end", ctx, { message: cost(0.25) });
  assert.match(row(), /\$1\.00 $/);
  await fire("agent_start", ctx);
  await fire("ui_prompt_start", ctx, { kind: "confirm" });
  assert.equal(shell.bus.get().phase, "waiting");
  assert.match(ctx.titles.at(-1) ?? ctx.titles[0], /^qbit-shell · [○◐◆] /);
  await fire("ui_prompt_end", ctx, { kind: "confirm" });
  await fire("message_end", ctx, { message: { role: "assistant", stopReason: "error" } });
  await fire("agent_end", ctx);
  assert.equal(shell.bus.get().phase, "stopped");
  assert.equal(shell.chrome.cost, 1, "an error message with no usage adds nothing");
  await fire("model_select", { ...ctx, model: undefined });
  assert.equal(shell.bus.get().phase, "nomodel");
  await fire("session_shutdown", ctx);
});

/** A fake Pi and a fake ctx that record what the chrome unit installs. */
function harness({ foreignEditor = false } = {}) {
  const handlers = {};
  const pi = new Proxy({ on: (e, fn) => (handlers[e] ??= []).push(fn), getSettings: () => ({}), getThinkingLevel: () => "medium", getSessionName: () => "demo" }, { get: (t, k) => (k in t ? t[k] : () => undefined) });
  const ctx = {
    hasUI: true, mode: "tui", model: { id: "claude-sonnet-5-5" }, getContextUsage: () => ({ tokens: 10, contextWindow: 100, percent: 10 }), sessionManager: { getEntries: () => [] },
    editors: [], widgets: [], footers: [], workingVisible: [], titles: [],
    ui: {
      theme: { getColorMode: () => "truecolor" }, notify() {}, setTheme: () => ({ success: true }),
      getEditorComponent: () => (foreignEditor ? () => ({}) : undefined),
      setEditorComponent: (f) => ctx.editors.push(f), setWidget: (...a) => ctx.widgets.push(a), setFooter: (f) => ctx.footers.push(f),
      setWorkingVisible: (v) => ctx.workingVisible.push(v), setTitle: (s) => ctx.titles.push(s), setHeader() {},
    },
  };
  const shell = createShell(pi, { home: sandbox().base, env: {}, units: [chromeUnit] });
  const fire = async (event, c, payload = {}) => { for (const fn of handlers[event] ?? []) await fn({ type: event, ...payload }, c); };
  return { ctx, fire, shell, handlers };
}

test("D2-3 a hook's onKey receives the editor, so a hook can read the draft (the idle screen resumes only on an empty one)", () => {
  const editor = newEditor(viewOf("idle", "narrow"));
  const seen = [];
  editor.addHook({ onKey: (d, e) => (seen.push([d, e === editor, e.getText()]), false) });
  editor.handleInput("a"); editor.handleInput("b");
  assert.deepEqual(seen, [["a", true, ""], ["b", true, "a"]]);
});

test("D2-4 the chrome unit gives every hook of deps.editorHooks to the editor it installs", async () => {
  const { ctx, fire, shell } = harness();
  const hook = { onKey: () => false };
  shell.editorHooks.push(hook);
  await fire("session_start", ctx);
  const editor = ctx.editors[0](fakeTui(), fakeTheme, fakeKeys);
  assert.deepEqual(editor.hooks, [hook]);
});
