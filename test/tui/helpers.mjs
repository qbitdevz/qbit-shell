// Shared by the TUI tests: parse design/system.md, WCAG contrast, ANSI helpers.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "../helpers/env.mjs";

export const systemMd = readFileSync(join(root, "design/system.md"), "utf8");

/** Rows of the "## Color, dark|light" tables: { token: { hex, c256 } } */
export function parseColorTable(heading) {
  const start = systemMd.indexOf(`## ${heading}`);
  const end = systemMd.indexOf("\n## ", start + 4);
  const out = {};
  for (const m of systemMd.slice(start, end).matchAll(/^\| `--(\w+)` \| `(#[0-9A-Fa-f]{6})` \| (\d+) \|/gm)) {
    out[m[1]] = { hex: m[2].toLowerCase(), c256: Number(m[3]) };
  }
  return out;
}

/** The contrast table: { "text|dark|bg": 17.8, ... } for the rows "X on bg / panel / raised". */
export function parseContrastTable() {
  const out = {};
  for (const m of systemMd.matchAll(/^\| `--(\w+)` on `--bg` \/ `--panel` \/ `--raised` \| ([\d. /]+) \| ([\d. /]+) \|/gm)) {
    for (const [theme, col] of [["dark", m[2]], ["light", m[3]]]) {
      col.split("/").map((s) => Number(s.trim())).forEach((v, i) => { out[`${m[1]}|${theme}|${["bg", "panel", "raised"][i]}`] = v; });
    }
  }
  return out;
}

const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
export const SGR = /\x1b\[[0-9;]*m/g;
export const strip = (s) => s.replace(SGR, "");
