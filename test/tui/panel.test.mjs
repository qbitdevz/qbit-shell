// Unit b1 tests B45-B46 (docs/build/phase6/unit-b-rail.md): the alt+p panel carries the rail's rows at its own width, moves a selection through them,
// shows a file's diff behind enter, and never lets file text reach the terminal as control codes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createBus } from "../../extensions/state/bus.ts";
import { bindLanguage } from "../../extensions/i18n/t.ts";
import { createDiffView, createPanel, readDiff } from "../../extensions/ui/panel.ts";
import { renderRail } from "../../extensions/ui/rail.ts";
import { cellsOfLines } from "./chrome-fixtures.mjs";
import { MOCK, look } from "./rail-fixtures.mjs";
import { strip } from "./helpers.mjs";

bindLanguage(() => "en");
const KEYS = { matches: (data, id) => ({ "tui.select.up": "up", "tui.select.down": "down", "tui.select.confirm": "enter", "tui.select.cancel": "esc" })[id] === data };
function panel(width = 40, over = {}) {
  const bus = createBus({ language: "en", ...MOCK.working }), log = { done: 0, diff: [], renders: 0 };
  const p = createPanel({ bus, look: () => look, width, height: () => 26, panelKey: "alt+p", keys: KEYS, done: () => log.done++, openDiff: (path) => log.diff.push(path), requestRender: () => log.renders++, ...over });
  return { p, bus, log };
}

test("B45 the panel at 80 and at 44 columns is the rail's rows at the panel's width, with one row of keys under them; nothing is selected at first", () => {
  for (const [columns, width] of [[80, 40], [44, 44]]) {
    const { p, bus } = panel(width);
    const lines = p.render(width);
    assert.equal(lines.length, 26);
    assert.deepEqual(lines.slice(0, 25), renderRail(bus.get(), { height: 25, look, width }), `${columns} columns`);
    assert.match(strip(lines[25]), /^ up\/down move · enter diff · esc close\s*$/);
    for (const line of lines) assert.equal([...strip(line)].length, width);
    assert.equal(p.selected(), undefined);
  }
});

test("B45 up and down walk the rows of every section; the selected row wears ▸; enter on a file opens its diff, on a task it does nothing; esc and the panel key close", () => {
  const { p, log } = panel();
  p.handleInput("down");
  assert.equal(p.selected(), "task:done");
  let rows = cellsOfLines(p.render(40));
  const marked = rows.findIndex((r) => r[0].ch === "▸");
  assert.ok(marked > 0 && rows[marked][0].fg === "accent" && rows[marked][0].bold);
  p.handleInput("enter");
  assert.deepEqual(log.diff, [], "a task row has no drill-down");
  for (let i = 0; i < 4; i++) p.handleInput("down");
  assert.equal(p.selected(), "file:src/update/check.js");
  p.handleInput("enter");
  assert.deepEqual(log.diff, ["src/update/check.js"]);
  for (let i = 0; i < 20; i++) p.handleInput("down");
  assert.equal(p.selected(), "file:docs/update.md", "the selection stops at the last row");
  for (let i = 0; i < 20; i++) p.handleInput("up");
  assert.equal(p.selected(), "task:done", "and at the first");
  p.handleInput("esc");
  p.handleInput("\x1bp");
  assert.equal(log.done, 2);
  p.handleInput("x");
  assert.equal(log.done, 2, "other keys are ignored");
});

test("B45 the panel follows the live state while it is open, asks for a render when it changes, and lets go of the bus when disposed", () => {
  const { p, bus, log } = panel();
  const before = log.renders;
  bus.publish({ tasks: [] });
  assert.equal(log.renders, before + 1);
  assert.match(strip(p.render(40).join("\n")), /no tasks yet/);
  p.handleInput("down");
  bus.publish({ changes: { files: [], added: 0, removed: 0 } });
  assert.equal(p.selected(), undefined, "a selection whose row vanished is dropped, not left pointing at nothing");
  const seen = log.renders;
  p.dispose();
  bus.publish({ tasks: [{ id: "T9", state: "active", title: "x" }] });
  assert.equal(log.renders, seen, "no render after dispose");
});

test("B45 the diff of a file: git diff HEAD for that path, no color, no external driver, capped at 200 KB and 4,000 lines, control codes removed", async () => {
  const seen = [];
  const run = (stdout, extra = {}) => async (cwd, args) => (seen.push([cwd, args]), { code: 0, stdout, ...extra });
  const ok = await readDiff("/p", "-weird name.js", run("@@ -1 +1 @@\n-old\n+new \x1b[31mred\x1b[0m\x07\n"));
  assert.deepEqual(seen[0], ["/p", ["diff", "--no-color", "--no-ext-diff", "HEAD", "--", "-weird name.js"]]);
  assert.deepEqual(ok, { kind: "ok", lines: ["@@ -1 +1 @@", "-old", "+new red"] });
  assert.deepEqual(await readDiff("/p", "a", run("")), { kind: "empty" });
  assert.deepEqual(await readDiff("/p", "a", run("x\n".repeat(4001))), { kind: "large" });
  assert.deepEqual(await readDiff("/p", "a", run("y".repeat(200 * 1024 + 1))), { kind: "large" });
  assert.deepEqual(await readDiff("/p", "a", run("", { truncated: true })), { kind: "large" });
  assert.equal((await readDiff("/p", "a", run("x\n".repeat(4000)))).kind, "ok");
  assert.deepEqual(await readDiff("/p", "a", async () => ({ code: 1, stdout: "", timedOut: true })), { kind: "failed" });
});

test("B45 the diff view paints additions and deletions, scrolls, and closes on esc; a large or empty diff says so in words", () => {
  let closed = 0;
  const lines = ["diff --git a/x b/x", "@@ -1,2 +1,2 @@", "-gone", "+added", " same", ...Array.from({ length: 40 }, (_, i) => ` ctx ${i}`)];
  const view = createDiffView({ title: "src/x.js", result: { kind: "ok", lines }, height: () => 10, look: () => look, keys: KEYS, done: () => closed++, requestRender() {} });
  const first = view.render(60);
  assert.equal(first.length, 10);
  const cells = cellsOfLines(first);
  assert.match(strip(first[0]), /src\/x\.js/);
  assert.ok(cells.some((r) => r.some((c) => c.ch === "+" && c.fg === "ok")) && cells.some((r) => r.some((c) => c.ch === "-" && c.fg === "err")));
  view.handleInput("down"); view.handleInput("down");
  assert.notDeepEqual(view.render(60), first);
  view.handleInput("esc");
  assert.equal(closed, 1);
  for (const [result, words] of [[{ kind: "large" }, /too large, open it in your editor/], [{ kind: "empty" }, /no diff to show/], [{ kind: "failed" }, /could not read the diff/]]) {
    const v = createDiffView({ title: "a", result, height: () => 10, look: () => look, keys: KEYS, done() {}, requestRender() {} });
    assert.match(strip(v.render(60).join("\n")), words);
  }
});
