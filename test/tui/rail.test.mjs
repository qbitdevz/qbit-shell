// Unit b1 tests B6-B11 (docs/build/phase6/unit-b-rail.md): the rail's frame and its tasks and changes sections against the artboard's grids, the section
// rules, row cutting, the overflow policy, the glyph and word of each task state without color, and the render cache.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createBus } from "../../extensions/state/bus.ts";
import { bindLanguage } from "../../extensions/i18n/t.ts";
import { createRailView, renderRail } from "../../extensions/ui/rail.ts";
import { cellsOf, diffGrid, parseAnsi, toTokens } from "./grid.mjs";
import { MOCK, CHANGES, CLEAN, look, stateOf, task } from "./rail-fixtures.mjs";
import { cellsOfLines, frame } from "./chrome-fixtures.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "../helpers/env.mjs";
import { strip } from "./helpers.mjs";

let lang = "en";
bindLanguage(() => lang);
const rail = (state, o = {}) => renderRail(state, { height: 33, look, ...o });
const text = (row) => row.map((c) => c.ch).join("");
const cells = (s) => [...s].length;

/** The rows of the sections b1 owns, by header name: from the header to the row before the next blank row. */
function blocks(rows) {
  const out = {};
  rows.forEach((row, i) => {
    const m = /^ \/\/ (tasks|changes)\b/.exec(text(row));
    if (!m) return;
    let j = i + 1;
    while (j < rows.length && text(rows[j]).trim()) j++;
    out[m[1]] = rows.slice(i, j);
  });
  return out;
}
const golden = (state) => cellsOf(JSON.parse(readFileSync(join(root, "test/tui/golden", `${state}-wide.json`), "utf8"))).map((row) => row.slice(110));

test("B6 the tasks and changes sections of the six states, columns 111 to 150 of the wide frame, equal the artboard's by role grid", () => {
  for (const state of Object.keys(MOCK)) {
    const lines = rail(stateOf(state));
    assert.equal(lines.length, 33, `${state} rows`);
    const got = cellsOfLines(lines), want = blocks(golden(state)), have = blocks(got);
    assert.deepEqual(Object.keys(have), Object.keys(want), `${state} sections`);
    for (const name of Object.keys(want)) {
      const diff = diffGrid(want[name], have[name]);
      assert.equal(diff, "", `${state} ${name}\n${diff}`);
    }
    for (const [y, row] of got.entries()) {
      assert.equal(row.length, 40, `${state} row ${y + 1} is 40 cells`);
      assert.ok(row.every((c) => c.bg === "panel"), `${state} row ${y + 1} is on --panel`);
    }
    assert.equal(text(got[0]).trim(), "", "the first row is blank, as in the artboard");
  }
});

test("B7 tasks and changes are always drawn with their empty words; a folder without Git has no changes section; workers, jobs and usage wait for part b2", () => {
  const names = (state) => strip(rail(state).join("\n")).split("\n").flatMap((l) => /^ \/\/ (\w+)/.exec(l)?.[1] ?? []);
  assert.deepEqual(names(stateOf("working")), ["tasks", "changes"]);
  assert.deepEqual(names(stateOf("idle", { changes: null })), ["tasks"]);
  const idle = strip(rail(stateOf("idle")).join("\n"));
  assert.match(idle, /no tasks yet/);
  assert.match(idle, /clean/);
  lang = "es";
  try { assert.match(strip(rail(stateOf("idle")).join("\n")), /todavía no hay tareas[\s\S]*limpio/); } finally { lang = "en"; }
});

test("B8 every row is exactly 40 cells with the inset; a long title ends with …; a long path keeps its file name and loses its start", () => {
  const long = "x".repeat(120);
  const files = [{ path: "src/a/very/long/directory/structure/that/goes/on/and/on/file-name.test.js", status: "M", added: 120, removed: 33 }, { path: "short.js", status: "D", added: 0, removed: 7 }, { path: "bin/blob.bin", status: "A", added: 0, removed: 0 }];
  const state = stateOf("working", { tasks: [task("active", long), task("pending", "y".repeat(80))], changes: { files, added: 120, removed: 40 } });
  const rows = strip(rail(state).join("\n")).split("\n");
  for (const row of rows) assert.equal(cells(row), 40, `|${row}|`);
  assert.match(rows.find((r) => r.includes("◐")), /^ ◐ x{35}… $/);
  assert.match(rows.find((r) => r.includes("○")), /^ ○ y{35}… $/);
  const path = rows.find((r) => r.includes("file-name.test.js"));
  assert.match(path, /^ M …[^ ]*file-name\.test\.js +\+120 −33 $/);
  assert.match(rows.find((r) => r.includes("short.js")), /^ D short\.js +−7 $/);
  assert.match(rows.find((r) => r.includes("blob.bin")), /^ A bin\/blob\.bin +\+0 $/);
  lang = "es";
  try { for (const row of strip(rail(state).join("\n")).split("\n")) assert.equal(cells(row), 40); } finally { lang = "en"; }
});

test("B9 overflow: with 80 changed files and 30 tasks the rail is exactly the region height, the active task stays, and the +N more lines count what is hidden", () => {
  const tasks = [...Array.from({ length: 10 }, (_, i) => task("done", `d${i}`, `T${i}`)), task("active", "the active one"), ...Array.from({ length: 19 }, (_, i) => task("pending", `p${i}`, `P${i}`))];
  const files = Array.from({ length: 80 }, (_, i) => ({ path: `src/f${i}.js`, status: "M", added: 1, removed: 0 }));
  const state = stateOf("working", { tasks, changes: { files, added: 80, removed: 0 } });
  const at = (height) => strip(rail(state, { height }).join("\n")).split("\n");
  const roomy = at(33);
  assert.equal(roomy.length, 33);
  assert.ok(roomy.some((r) => r.includes("+14 more")), "tasks: the done line and six of 20 open rows are shown");
  assert.ok(roomy.some((r) => r.includes("+72 more")), "changes: eight shown of 80");
  assert.equal(roomy.filter((r) => /^ M src/.test(r)).length, 8);
  const tight = at(12);
  assert.equal(tight.length, 12);
  assert.ok(tight.some((r) => r.includes("◐ the active one")), "the active task never goes");
  assert.ok(tight.some((r) => r.includes("// changes")) && tight.some((r) => /\+80 more/.test(r)), "changes shrinks to its +N more line first");
  for (const h of [2, 5, 8, 12, 20, 40]) assert.equal(at(h).length, h, `height ${h}`);
});

test("B10 without color each task state is its glyph and its word; dropped tasks are hidden and the count is done/total of the rest", () => {
  const tasks = [task("done", "a"), task("done", "b"), task("active", "work"), task("pending", "later"), task("blocked", "stuck"), task("dropped", "gone")];
  const plain = { ...look, depth: "none" };
  const rows = (phase) => strip(renderRail(stateOf("working", { tasks, phase }), { height: 33, look: plain }).join("\n")).split("\n").map((r) => r.slice(1, 39).trimEnd());
  const run = rows("working");
  assert.ok(run.includes("// tasks                           2/5"), run.join("|"));
  assert.deepEqual(run.slice(2, 6), ["✓ 2 done", "◐ work", "○ later", "! stuck (blocked)"]);
  assert.ok(!run.some((r) => r.includes("gone")));
  assert.ok(rows("waiting").includes("◆ work"));
  assert.ok(rows("stopped").includes("✗ work (paused)"));
  for (const depth of ["none", "16"]) assert.ok(renderRail(stateOf("working"), { height: 33, look: { ...look, depth } }).every((l) => cells(strip(l)) === 40));
});

test("B11 an unchanged state returns the same array and renders nothing again; a published change, a resize or another height renders once", () => {
  const bus = createBus({ language: "en", ...MOCK.working });
  const view = createRailView({ bus, look: () => look, height: () => 33 });
  const first = view.lines();
  for (let i = 0; i < 50; i++) assert.equal(view.lines(), first, "the same array");
  assert.equal(view.builds(), 1);
  bus.publish({ changes: { ...CHANGES, files: CHANGES.files.slice(0, 2) } });
  const second = view.lines();
  assert.notEqual(second, first);
  assert.equal(view.builds(), 2);
  bus.publish({ changes: bus.get().changes });
  assert.equal(view.lines(), second, "publishing the same value changes nothing");
  assert.equal(view.builds(), 2);
  let h = 33;
  const tall = createRailView({ bus, look: () => look, height: () => h });
  const a = tall.lines(); h = 20;
  assert.notEqual(tall.lines(), a);
  assert.equal(tall.lines().length, 20);
});

test("one strong accent per screen: the rail adds none to any state; the six frames keep the artboard's count (one in working and worker, none elsewhere)", () => {
  const strong = (c) => (c.ch === "━" && ["gradient", "info", "accent", "ok"].includes(c.fg)) || c.fg === "gradient" || (c.fg === "accent" && c.bold && /[─│╭╮╰╯]/u.test(c.ch));
  const groups = (rows) => { const hit = rows.flatMap((row, y) => (row.some(strong) ? [y] : [])); return hit.filter((y, i) => i === 0 || y !== hit[i - 1] + 1).length; };
  for (const state of Object.keys(MOCK)) {
    assert.equal(groups(cellsOfLines(rail(stateOf(state)))), 0, `${state}: the rail has no strong cell`);
    assert.equal(groups([...cellsOfLines(rail(stateOf(state))), ...cellsOfLines(frame(state, "wide"))]), state === "working" || state === "worker" ? 1 : 0, state);
  }
  // the only accent the rail uses is plain: the glyphs of live and waiting tasks
  const accent = cellsOfLines(rail(stateOf("working"))).flat().filter((c) => c.fg === "accent");
  assert.ok(accent.length > 0 && accent.every((c) => !c.bold));
});
