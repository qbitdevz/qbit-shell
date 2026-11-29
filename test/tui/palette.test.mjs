// Unit a1 tests A1-A5: tokens against design/system.md, contrast, 256-color picks, no stray colors in source.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { root } from "../helpers/env.mjs";
import { PALETTE, TOKENS, GRADIENT } from "../../extensions/ui/palette.ts";
import { contrast, parseColorTable, parseContrastTable, systemMd } from "./helpers.mjs";

const THEMES = { dark: "Color, dark (default)", light: "Color, light" };

test("A1 every token hex equals the table in design/system.md", () => {
  for (const [theme, heading] of Object.entries(THEMES)) {
    const md = parseColorTable(heading);
    assert.equal(Object.keys(md).length, 12, `${theme}: table rows parsed`);
    for (const k of TOKENS) assert.equal(PALETTE[theme][k].hex, md[k].hex, `${theme} --${k}`);
  }
});

test("A2 dark and light each have all twelve tokens with every field", () => {
  assert.equal(TOKENS.length, 12);
  for (const theme of ["dark", "light"]) for (const k of TOKENS) {
    const v = PALETTE[theme][k];
    assert.match(v.hex, /^#[0-9a-f]{6}$/, `${theme} ${k}`);
    assert.ok(Number.isInteger(v.c256) && v.c256 >= 0 && v.c256 <= 255);
    assert.ok(["brand", "derived", "proposed"].includes(v.origin));
  }
});

test("A3 text tokens reach 4.5:1 on every surface and match the system's contrast table within 0.1", () => {
  const table = parseContrastTable();
  assert.ok(Object.keys(table).length >= 36, "table parsed");
  for (const theme of ["dark", "light"]) for (const text of ["text", "muted", "accent", "ok", "warn", "err"]) {
    for (const surface of ["bg", "panel", "raised"]) {
      const c = contrast(PALETTE[theme][text].hex, PALETTE[theme][surface].hex);
      assert.ok(c >= 4.5, `${theme} ${text} on ${surface}: ${c.toFixed(2)}`);
      assert.ok(Math.abs(c - table[`${text}|${theme}|${surface}`]) <= 0.1, `${theme} ${text}/${surface} ${c.toFixed(2)} vs doc ${table[`${text}|${theme}|${surface}`]}`);
    }
  }
  for (const theme of ["dark", "light"]) for (const s of ["bg", "panel"]) {
    assert.ok(contrast(PALETTE[theme].info.hex, PALETTE[theme][s].hex) >= 4.5, `${theme} info on ${s}`);
  }
});

test("A5 256-color picks equal the table; the gradient rows equal the system's", () => {
  for (const [theme, heading] of Object.entries(THEMES)) {
    const md = parseColorTable(heading);
    for (const k of TOKENS) assert.equal(PALETTE[theme][k].c256, md[k].c256, `${theme} --${k}`);
  }
  assert.deepEqual(GRADIENT.dark.stops, ["#2d7fff", "#35e0ff", "#3dff8b"]);
  assert.deepEqual(GRADIENT.dark.bands256, [33, 81, 84]);
  assert.equal(GRADIENT.dark.steps, 24);
  const light = systemMd.match(/--gradient-light` \| `(#\w+)` → `(#\w+)` → `(#\w+)`/i);
  assert.deepEqual(GRADIENT.light.stops, light.slice(1, 4).map((s) => s.toLowerCase()));
});

test("16-color map follows the system's fallback row; surfaces have no 16-color form", () => {
  const d = PALETTE.dark;
  assert.deepEqual([d.accent.c16, d.ok.c16, d.warn.c16, d.err.c16, d.muted.c16], [96, 32, 33, 31, 90]);
  for (const s of ["bg", "panel", "raised"]) assert.equal(d[s].c16, null);
  assert.equal(GRADIENT.dark.c16, 96);
});

test("rule 1: no hex color or raw SGR escape in extensions/ outside palette.ts and style.ts", () => {
  const files = [];
  const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? walk(p) : /\.(ts|mjs)$/.test(n) && files.push(p); } };
  walk(join(root, "extensions"));
  assert.ok(files.length >= 4);
  for (const f of files) {
    if (/ui[\\/](palette|style)\.ts$/.test(f)) continue;
    const src = readFileSync(f, "utf8");
    assert.doesNotMatch(src, /#[0-9a-f]{6}\b/i, f);
    assert.ok(!src.includes("\x1b[") && !src.includes("\u001b["), f);
  }
});
