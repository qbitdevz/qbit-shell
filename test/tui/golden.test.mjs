// Unit a2 tests A29-A31 (the golden harness) and A16 on the artboard's own grids. No browser: the goldens come from the HTML by script.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { extractArtboard, goldenFile, serialize } from "../../scripts/extract-artboard.mjs";
import { root } from "../helpers/env.mjs";
import { cellsOf, diffGrid, parseAnsi, toTokens } from "./grid.mjs";
import { style, gradient } from "../../extensions/ui/style.ts";
import { TOKENS } from "../../extensions/ui/palette.ts";

const html = readFileSync(join(root, "design/tui/01-ledger-rail.html"), "utf8");
const dir = join(root, "test/tui/golden");
const goldens = extractArtboard(html);
const STATES = ["idle", "working", "ok", "worker", "error", "nomodel"];
const SIZE = { wide: [150, 36], narrow: [80, 26], phone: [44, 30] };

test("A29 the extractor output equals the committed goldens, byte for byte, and nothing else is in the folder", () => {
  for (const g of goldens) {
    const file = join(dir, goldenFile(g));
    assert.ok(existsSync(file), `${goldenFile(g)} is missing: run node scripts/extract-artboard.mjs`);
    assert.equal(readFileSync(file, "utf8"), serialize(g), `${goldenFile(g)} is stale: run node scripts/extract-artboard.mjs`);
  }
  assert.deepEqual(readdirSync(dir).sort(), goldens.map(goldenFile).sort());
});

test("A30 18 goldens: six states by three tiers, each the size of its tier, every cell a known token", () => {
  assert.deepEqual(goldens.map((g) => `${g.state}-${g.tier}`).sort(), STATES.flatMap((s) => Object.keys(SIZE).map((t) => `${s}-${t}`)).sort());
  for (const g of goldens) {
    const [w, h] = SIZE[g.tier];
    assert.equal(g.cols, w);
    const cells = cellsOf(g);
    assert.equal(cells.length, h, `${g.state}-${g.tier} rows`);
    for (const [y, row] of cells.entries()) {
      assert.equal(row.length, w, `${g.state}-${g.tier} row ${y + 1} width`);
      for (const c of row) assert.ok([...TOKENS, "gradient"].includes(c.fg) && TOKENS.includes(c.bg), JSON.stringify(c));
    }
  }
});

test("the extractor refuses markup it does not know instead of guessing", () => {
  const bad = html.replace('<span class="f-ok">', '<span class="f-ok U">');
  assert.throws(() => extractArtboard(bad), /unknown class/);
  assert.throws(() => extractArtboard(html.replace('<span class="f-ok">', '<span class="f-nope">')), /unknown/);
});

test("A31 diffGrid reports the first differing cell with its row and column, and a size mismatch", () => {
  const a = cellsOf(goldens[0]);
  assert.equal(diffGrid(a, structuredClone(a)), "");
  const b = structuredClone(a);
  b[2][7].ch = "Z";
  const d = diffGrid(a, b);
  assert.match(d, /row 3, col 8/);
  assert.match(d, /"Z"/);
  const c = structuredClone(a);
  c[5][0].fg = c[5][0].fg === "err" ? "ok" : "err";
  assert.match(diffGrid(a, c), /row 6, col 1.*fg/);
  assert.match(diffGrid(a, a.slice(1)), /rows: 36 vs 35/);
});

test("rendered frames parse back to cells and token roles; the gradient's end stops and bands stay token-named, interior steps are gradient", () => {
  const GRAD = { truecolor: ["info", "gradient", "gradient", "ok"], 256: ["info", "accent", "ok", "ok"] };
  for (const depth of ["truecolor", "256"]) {
    const line = style("accent", "ab", { depth }) + style("muted", " ", { depth, bold: true }) + style("raised", "c", { depth, fg: "ok" }) + gradient("qbit", { depth }) + "plain";
    const [row] = toTokens(parseAnsi([line]), "dark", depth);
    assert.deepEqual(
      row.map((c) => [c.ch, c.fg, c.bg, c.bold]),
      [["a", "accent", "bg", false], ["b", "accent", "bg", false], [" ", "muted", "bg", true], ["c", "ok", "raised", false], ...[..."qbit"].map((ch, i) => [ch, GRAD[depth][i], "bg", false]), ...[..."plain"].map((ch) => [ch, "text", "bg", false])],
      depth,
    );
    // an expected gradient cell accepts those token-named stops; any other color is a difference
    const expected = toTokens(parseAnsi([line]), "dark", depth).map((r) => r.map((c, i) => (i >= 4 && i < 8 ? { ...c, fg: "gradient" } : c)));
    assert.equal(diffGrid(expected, [row]), "", depth);
  }
  assert.throws(() => toTokens([[]], "dark", "16"), /not 16/);
});

test("A16 (on the artboard's grids) each state has exactly one strong-accent element; none in the error state", () => {
  // strong = a gradient cell, or a bold-accent box-drawing cell (a card edge). One element = one run of consecutive rows holding such cells
  // (the live rule is one row, the banner three, the card its box); two elements need an unmarked row between them.
  const strong = (c) => c.fg === "gradient" || (c.fg === "accent" && c.bold && /[─│╭╮╰╯]/u.test(c.ch));
  for (const g of goldens.filter((x) => x.tier === "wide")) {
    const rows = cellsOf(g).flatMap((row, y) => (row.some(strong) ? [y] : []));
    const elements = rows.filter((y, i) => i === 0 || y !== rows[i - 1] + 1).length;
    assert.equal(elements, g.state === "error" ? 0 : 1, `${g.state}: rows ${rows.map((y) => y + 1)}`);
  }
});
