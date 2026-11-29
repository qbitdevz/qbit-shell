// Unit c, the pure card renderer built with unit d2 (tests C1-C8, docs/build/phase6/unit-c-approval-card.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { bindLanguage } from "../../extensions/i18n/t.ts";
import { renderCard } from "../../extensions/ui/card.ts";
import { noModelSpec } from "../../extensions/ui/header.ts";
import { TIERS, look, goldenRows, cellsOfLines } from "./chrome-fixtures.mjs";
import { diffGrid } from "./grid.mjs";
import { askSpec, errorSpec } from "./shell-fakes.mjs";
import { strip } from "./helpers.mjs";

let lang = "en";
bindLanguage(() => lang);
const cells = (s) => [...s].length;
/** Columns the left pane has: the rail's 40 are unit b1's, so the wide tier compares the first 110. */
const PANE = { wide: 110, narrow: 80, phone: 44 };
const PAD = { wide: 2, narrow: 2, phone: 1 };

/** The card of a golden: the rows from the one that opens with ╭ to the one that opens with ╰, cut to the pane. */
function goldenCard(state, tier) {
  const rows = goldenRows(state, tier, 0).map((r) => r.slice(0, PANE[tier]));
  const first = (r) => r.find((c) => c.ch !== " ")?.ch;
  const from = rows.findIndex((r) => first(r) === "╭"), to = rows.findIndex((r, i) => i > from && first(r) === "╰");
  return rows.slice(from, to + 1);
}
const drawn = (spec, tier, l = look) => renderCard(spec, PANE[tier] - 2 * PAD[tier], l).map((line) => " ".repeat(PAD[tier]) + line + " ".repeat(PANE[tier] - PAD[tier] - cells(strip(line))));

test("C1 the ask card, the error card and the no-model card at 150, 80 and 44 equal the artboard's, by role grid", () => {
  for (const tier of Object.keys(TIERS)) {
    for (const [state, spec] of [["ok", askSpec(tier === "phone")], ["error", errorSpec()], ["nomodel", noModelSpec()]]) {
      const diff = diffGrid(goldenCard(state, tier), cellsOfLines(drawn(spec, tier)));
      assert.equal(diff, "", `${state}-${tier}\n${diff}`);
    }
  }
});

test("C2 the box is never wider than 96 (72 for the no-model card) or than the width, and every line has the box's width", () => {
  for (const w of [12, 20, 30, 44, 80, 96, 97, 150, 300]) {
    for (const [spec, max] of [[askSpec(false), 96], [errorSpec(), 96], [noModelSpec(), 72]]) {
      const lines = renderCard(spec, w, look).map(strip);
      const box = Math.min(max, w);
      for (const line of lines) assert.equal(cells(line), box, `width ${w}: |${line}|`);
    }
  }
  assert.deepEqual(renderCard(askSpec(false), 7, look), [], "too narrow for a box: nothing is drawn, nothing throws");
});

test("C3 below 60 columns the sprite is gone and `bit0 asks` stays; from 60 it is drawn once", () => {
  const sprite = (w) => renderCard(askSpec(false), w, look).map(strip).join("\n");
  for (const w of [59, 44, 30]) { assert.ok(!/[●╱╲▕]/.test(sprite(w)), `no sprite at ${w}`); assert.match(sprite(w), /bit0 asks/); }
  for (const w of [60, 80, 150]) { assert.equal(sprite(w).split("●").length - 1, 1, `one sprite at ${w}`); assert.match(sprite(w), /bit0 asks/); }
});

test("C4 a row longer than the box wraps inside it; a word longer than the column is cut with …; no row is lost", () => {
  const long = { kind: "info", title: "t", rows: [{ verb: "run", text: "word ".repeat(30).trim() }, { verb: "why", text: "x".repeat(90) }] };
  const lines = renderCard(long, 40, look).map(strip);
  assert.ok(lines.length > 6, "the long text wrapped to more rows");
  for (const line of lines) assert.equal(cells(line), 40);
  assert.ok(lines.some((l) => /x…/.test(l)), "the unbreakable word is cut with …");
  const hang = lines.filter((l) => l.startsWith("│ ") && l.includes("word")).slice(1);
  assert.ok(hang.every((l) => l.startsWith("│      ") && !l.startsWith("│       ")), "wrapped rows hang under the text, past the verb column (verb + 2)");
});

test("C5 only the ask card draws a strong accent edge: bold accent box characters; the others use their own state color", () => {
  const strong = (spec) => cellsOfLines(renderCard(spec, 80, look)).flat().filter((c) => c.fg === "accent" && c.bold && /[─│╭╮╰╯]/u.test(c.ch)).length;
  assert.ok(strong(askSpec(false)) > 20);
  for (const spec of [errorSpec(), noModelSpec(), { ...errorSpec(), kind: "info" }]) assert.equal(strong(spec), 0);
});

test("C6 at depth none the glyphs, words and edge characters stay and no color escape is written; 16 colors keep them too", () => {
  for (const spec of [askSpec(false), errorSpec(), noModelSpec()]) {
    const plain = renderCard(spec, 80, { ...look, depth: "none" });
    const colored = renderCard(spec, 80, look);
    assert.ok(plain.every((l) => [...l.matchAll(/\x1b\[([0-9;]*)m/g)].every((m) => ["", "0", "1"].includes(m[1]))), "no color escape: only reset and bold");
    assert.deepEqual(plain.map(strip), colored.map(strip));
    assert.deepEqual(renderCard(spec, 80, { ...look, depth: "16" }).map(strip), colored.map(strip));
  }
});

test("C7 Spanish at 44 columns does not overflow and the chip letters stay at the same cells", () => {
  const en = renderCard(askSpec(true), 42, look).map(strip);
  lang = "es";
  try {
    const es = renderCard(askSpec(true), 42, look).map(strip);
    assert.ok(es.every((l) => cells(l) === 42), es.join("\n"));
    const chipRows = (rows) => rows.filter((l) => /\b[ysn]  |tab/.test(l) && l.startsWith("│  "));
    assert.ok(chipRows(es).every((l) => /^│  (y|s|n|tab)  /.test(l)), "each chip row starts at the same cell");
    assert.ok(chipRows(en).length > 0 && chipRows(es).length > 0);
    for (const spec of [errorSpec(), noModelSpec()]) assert.ok(renderCard(spec, 42, look).every((l) => cells(strip(l)) === 42));
  } finally { lang = "en"; }
});

test("C8 exactly one primary chip per card: filled --bg bold on --accent", () => {
  for (const spec of [askSpec(false), errorSpec()]) {
    assert.equal(spec.chips.filter((c) => c.primary).length, 1);
    assert.equal(cellsOfLines(renderCard(spec, 80, look)).flat().filter((c) => c.bg === "accent").length, ` ${spec.chips[0].key} `.length, "only the primary chip's key sits on the accent");
  }
});
