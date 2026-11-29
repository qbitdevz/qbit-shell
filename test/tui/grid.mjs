// Cell grids for the golden tests (docs/build/phase6/00-plan.md section 5): expand a golden, parse rendered ANSI lines back to
// cells, map colors back to tokens, and say where two grids differ. A cell is { ch, fg, bg, bold }.
// Known ambiguity, by design of the palette: the gradient's two end stops and its 256-color bands are the same colors as the
// info, accent and ok tokens, so a rendered frame cannot say "gradient" for those cells. toTokens names them by token and
// diffGrid accepts an expected "gradient" cell where the frame has one of those three; interior steps map to "gradient".
import { GRADIENT, PALETTE } from "../../extensions/ui/palette.ts";

/** A golden file's rows as cells[row][col]. */
export const cellsOf = (golden) =>
  golden.rows.map((row) => {
    const chars = [...row.text];
    const cells = [];
    for (const [n, fg, bg, bold] of row.runs) for (let i = 0; i < n; i++) cells.push({ ch: chars[cells.length], fg, bg, bold: !!bold });
    return cells;
  });

const hexOf = (r, g, b) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;

/** Rendered lines to cells with raw colors: "#rrggbb" (truecolor), "c<n>" (256), "s<n>" (16-color code), undefined (default). */
export function parseAnsi(lines) {
  return lines.map((line) => {
    const cells = [];
    let st = { fg: undefined, bg: undefined, bold: false };
    for (const m of line.matchAll(/\x1b\[([0-9;]*)m|([^\x1b]+)/gu)) {
      if (m[2] !== undefined) { for (const ch of m[2]) cells.push({ ch, ...st }); continue; }
      const p = m[1] === "" ? [0] : m[1].split(";").map(Number);
      for (let i = 0; i < p.length; i++) {
        const n = p[i];
        if (n === 0) st = { fg: undefined, bg: undefined, bold: false };
        else if (n === 1) st = { ...st, bold: true };
        else if (n === 22) st = { ...st, bold: false };
        else if (n === 39) st = { ...st, fg: undefined };
        else if (n === 49) st = { ...st, bg: undefined };
        else if ((n === 38 || n === 48) && p[i + 1] === 2) { st = { ...st, [n === 38 ? "fg" : "bg"]: hexOf(p[i + 2], p[i + 3], p[i + 4]) }; i += 4; }
        else if ((n === 38 || n === 48) && p[i + 1] === 5) { st = { ...st, [n === 38 ? "fg" : "bg"]: `c${p[i + 2]}` }; i += 2; }
        else if ((n >= 30 && n <= 37) || (n >= 90 && n <= 97)) st = { ...st, fg: `s${n}` };
      }
    }
    return cells;
  });
}

/** Raw colors to token names for `theme` at truecolor or 256 colors (the depths where a role grid is compared). */
export function toTokens(grid, theme = "dark", depth = "truecolor") {
  if (depth !== "truecolor" && depth !== "256") throw new Error(`toTokens: roles are compared at truecolor and 256 colors, not ${depth}`);
  const name = (raw, fallback, interior) => {
    if (raw === undefined) return fallback;
    const hit = Object.entries(PALETTE[theme]).find(([, v]) => (depth === "truecolor" ? v.hex : `c${v.c256}`) === raw);
    if (hit) return hit[0];
    return interior.includes(raw) ? "gradient" : `?${raw}`;
  };
  const g = GRADIENT[theme];
  const interior = depth === "truecolor" ? gradientSteps(g) : [];
  return grid.map((row) => row.map((c) => ({ ch: c.ch, fg: name(c.fg, "text", interior), bg: name(c.bg, "bg", []), bold: !!c.bold })));
}

function gradientSteps(g) {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const out = [];
  for (let i = 0; i < g.steps; i++) {
    const s = (i / (g.steps - 1)) * 2, k = Math.min(1, Math.floor(s));
    const [a, b] = [rgb(g.stops[k]), rgb(g.stops[k + 1])];
    out.push(hexOf(...a.map((c, j) => Math.round(c + (b[j] - c) * (s - k)))));
  }
  return out;
}

const GRADIENT_ENDS = new Set(["gradient", "info", "accent", "ok"]);
const same = (e, a) => e.ch === a.ch && e.bg === a.bg && !!e.bold === !!a.bold && (e.fg === a.fg || (e.fg === "gradient" && GRADIENT_ENDS.has(a.fg)));

/** "" when the grids are equal; otherwise the first differing cell (1-based row and column) and both rows side by side. */
export function diffGrid(expected, actual) {
  if (expected.length !== actual.length) return `rows: ${expected.length} vs ${actual.length}`;
  const show = (c) => `${JSON.stringify(c.ch)} fg=${c.fg} bg=${c.bg}${c.bold ? " bold" : ""}`;
  for (let y = 0; y < expected.length; y++) {
    if (expected[y].length !== actual[y].length) return `row ${y + 1} width: ${expected[y].length} vs ${actual[y].length}`;
    for (let x = 0; x < expected[y].length; x++) {
      if (same(expected[y][x], actual[y][x])) continue;
      const text = (row) => row.map((c) => c.ch).join("");
      return `row ${y + 1}, col ${x + 1}: expected ${show(expected[y][x])}, got ${show(actual[y][x])} (fg compared as role)\n  expected |${text(expected[y])}|\n  actual   |${text(actual[y])}|`;
    }
  }
  return "";
}
