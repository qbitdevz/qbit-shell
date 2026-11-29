// Unit a1 tests A4, A10-A14: style helpers by depth; nothing outside the token set.
import { test } from "node:test";
import assert from "node:assert/strict";
import { style, gradient } from "../../extensions/ui/style.ts";
import { PALETTE, TOKENS, GRADIENT } from "../../extensions/ui/palette.ts";
import { strip } from "./helpers.mjs";

const FG = ["text", "muted", "accent", "info", "ok", "warn", "err"];
const DEPTHS = ["truecolor", "256", "16", "none"];
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return `${n >> 16};${(n >> 8) & 255};${n & 255}`; };
const colors = (s) => [...s.matchAll(/\x1b\[(?:1;)?(38;[0-9;]+|[1-9]\d*)m/g)].map((m) => m[1]);

test("A10 none: no color escape, bold and underline kept, text unchanged", () => {
  for (const r of FG) assert.equal(style(r, "hi", { depth: "none" }), "hi");
  assert.equal(style("text", "hi", { depth: "none", bold: true }), "\x1b[1mhi\x1b[0m");
  assert.equal(style("accent", "hi", { depth: "none", underline: true }), "\x1b[4mhi\x1b[0m");
  assert.equal(gradient("hello", { depth: "none" }), "hello");
  assert.equal(style("panel", "hi", { depth: "none" }), "hi");
});

test("roles resolve to the token at each depth", () => {
  for (const th of ["dark", "light"]) for (const r of FG) {
    const v = PALETTE[th][r];
    assert.equal(style(r, "x", { theme: th }), `\x1b[38;2;${rgb(v.hex)}mx\x1b[0m`);
    assert.equal(style(r, "x", { theme: th, depth: "256" }), `\x1b[38;5;${v.c256}mx\x1b[0m`);
    assert.equal(style(r, "x", { theme: th, depth: "16" }), v.c16 === null ? "x" : `\x1b[${v.c16}mx\x1b[0m`);
  }
});

test("surfaces paint a background at truecolor and 256; nothing at 16, none, or when transparent", () => {
  assert.equal(style("panel", "x"), `\x1b[38;2;${rgb(PALETTE.dark.text.hex)};48;2;${rgb(PALETTE.dark.panel.hex)}mx\x1b[0m`);
  assert.equal(style("raised", "x", { depth: "256", fg: "accent" }), "\x1b[38;5;81;48;5;235mx\x1b[0m");
  assert.equal(style("accent", "x", { depth: "256", bg: "raised" }), "\x1b[38;5;81;48;5;235mx\x1b[0m");
  assert.doesNotMatch(style("panel", "x", { depth: "16" }), /48;/);
  assert.doesNotMatch(style("raised", "x", { transparent: true }), /48;/);
  assert.match(style("bg", "x", { transparent: true }), /48;2;/);
});

test("A11 gradient over 10 cells: 10 distinct truecolor stops, three bands at 256, one color at 16", () => {
  const tc = colors(gradient("qbit-shell"));
  assert.equal(tc.length, 10);
  assert.equal(new Set(tc).size, 10);
  assert.equal(tc[0], `38;2;${rgb("#2d7fff")}`);
  assert.equal(tc[9], `38;2;${rgb("#3dff8b")}`);
  assert.deepEqual([...new Set(colors(gradient("qbit-shell", { depth: "256" })))], ["38;5;33", "38;5;81", "38;5;84"]);
  assert.equal(strip(gradient("qbit-shell", { depth: "256" })), "qbit-shell");
  assert.deepEqual(colors(gradient("qbit-shell", { depth: "16" })), ["96"]);
});

test("A12 light gradient uses the text-safe stops", () => {
  assert.equal(colors(gradient("abcdefghij", { theme: "light" }))[0], `38;2;${rgb(GRADIENT.light.stops[0])}`);
  assert.deepEqual([...new Set(colors(gradient("abcdefghij", { theme: "light", depth: "256" })))], ["38;5;26", "38;5;30", "38;5;22"]);
});

test("A13 every styled call ends with a reset", () => {
  for (const depth of DEPTHS) for (const r of [...FG, "panel"]) for (const bold of [false, true]) {
    const s = style(r, "x", { depth, bold });
    if (s !== "x") assert.ok(s.endsWith("\x1b[0m"), `${depth} ${r}`);
  }
  for (const depth of ["truecolor", "256", "16"]) assert.ok(gradient("abc", { depth }).endsWith("\x1b[0m"));
});

test("A14 an escape inside the text re-opens our style and nothing leaks past the end", () => {
  const out = style("text", `a ${style("err", "bad", { depth: "256" })} b`, { depth: "256" });
  assert.equal(out, "\x1b[38;5;255ma \x1b[38;5;203mbad\x1b[0m\x1b[38;5;255m b\x1b[0m");
});

test("A4 --line and --track never color text; glyph-only strings are fine", () => {
  for (const r of ["line", "track"]) {
    assert.throws(() => style(r, "label"), /decoration/);
    assert.throws(() => style(r, "42%"), /decoration/);
    assert.match(style(r, "───", { depth: "256" }), /38;5;(238|240)m/);
    assert.match(style(r, "━━ │ ╭╮"), /38;2;/);
  }
});

test("no style helper emits a color outside the token set", () => {
  const allowed = { truecolor: new Set(), 256: new Set(), 16: new Set() };
  for (const th of ["dark", "light"]) {
    for (const k of TOKENS) {
      const v = PALETTE[th][k];
      allowed.truecolor.add(rgb(v.hex)); allowed[256].add(String(v.c256)); if (v.c16 !== null) allowed[16].add(String(v.c16));
    }
    GRADIENT[th].bands256.forEach((c) => allowed[256].add(String(c)));
    allowed[16].add(String(GRADIENT[th].c16));
  }
  const samples = [];
  for (const theme of ["dark", "light"]) for (const depth of ["truecolor", "256", "16"]) {
    for (const r of [...FG, "panel", "raised", "bg"]) samples.push([depth, style(r, "x", { theme, depth, bold: true, bg: "panel" })]);
    samples.push([depth, gradient("qbit-shell", { theme, depth })]);
  }
  let seen = 0;
  for (const [depth, s] of samples) for (const m of s.matchAll(/\x1b\[([0-9;]*)m/g)) {
    const p = m[1].split(";");
    for (let i = 0; i < p.length && p[0] !== ""; i++) {
      if (p[i] === "38" || p[i] === "48") {
        if (p[i + 1] === "2") { i += 4; continue; } // truecolor: stops and surfaces checked below
        assert.ok(allowed[256].has(p[i + 2]), `256: ${p[i + 2]}`); i += 2; seen++;
      } else if (depth === "16" && !["0", "1", "4"].includes(p[i])) { assert.ok(allowed[16].has(p[i]), `16: ${p[i]}`); seen++; }
      else assert.ok(["0", "1", "4"].includes(p[i]) || depth === "truecolor", `unexpected ${p[i]}`);
    }
  }
  assert.ok(seen > 40);
  // truecolor: flat colors are tokens; gradient cells lie on a segment between two of the theme's stops
  for (const theme of ["dark", "light"]) {
    const [a, b, c] = GRADIENT[theme].stops.map((h) => rgb(h).split(";").map(Number));
    for (const m of gradient("0123456789abcdef", { theme }).matchAll(/38;2;(\d+);(\d+);(\d+)/g)) {
      const px = [+m[1], +m[2], +m[3]];
      const on = (p, q) => px.every((v, i) => v >= Math.min(p[i], q[i]) - 1 && v <= Math.max(p[i], q[i]) + 1);
      assert.ok(on(a, b) || on(b, c), `${theme} ${px}`);
    }
    for (const r of [...FG, "panel", "raised", "bg"]) for (const m of style(r, "x", { theme, bg: "raised" }).matchAll(/[34]8;2;(\d+;\d+;\d+)/g)) assert.ok(allowed.truecolor.has(m[1]), m[1]);
  }
});

test("D2-1 `on` paints the text role over another token, also for the surface roles (the primary chip: --bg on --accent)", () => {
  for (const depth of ["truecolor", "256"]) {
    const s = style("bg", " y ", { depth, on: "accent", bold: true });
    const want = depth === "truecolor" ? [rgb(PALETTE.dark.bg.hex), rgb(PALETTE.dark.accent.hex)] : [PALETTE.dark.bg.c256, PALETTE.dark.accent.c256];
    assert.ok(s.startsWith(`\x1b[1;${depth === "truecolor" ? `38;2;${want[0]};48;2;${want[1]}` : `38;5;${want[0]};48;5;${want[1]}`}m`), JSON.stringify(s));
    assert.equal(strip(s), " y ");
  }
  assert.equal(style("bg", " y ", { depth: "none", on: "accent" }), " y ");
});

test("D2-2 gradient `at` maps the text onto part of the gradient: a one-cell edge takes its own step, the whole range is the default", () => {
  const first = (s) => s.match(/38;2;(\d+;\d+;\d+)/)[1];
  const g = GRADIENT.dark, steps = gradient("x".repeat(24), {}).match(/38;2;\d+;\d+;\d+/g).map((m) => m.slice(5));
  assert.equal(first(gradient("a", { at: [6 / 23, 6 / 23] })), steps[6]);
  assert.equal(first(gradient("a", { at: [17 / 23, 17 / 23] })), steps[17]);
  assert.equal(first(gradient("ab", { at: [0, 1] })), rgb(g.stops[0]));
  assert.equal(gradient("abc", { at: [0, 1] }), gradient("abc"));
});
