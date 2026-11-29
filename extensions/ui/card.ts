// The notice card box (unit c, docs/build/phase6/unit-c-approval-card.md), the pure renderer built with unit d2 because the no-model screen needs it:
// a rounded box with the title in the kind color, an optional right label, `verb  text` rows or paragraphs or numbered steps, an optional bit0 sprite, and
// one row of key chips. It draws and never decides: the ask card, the error card and the trace entries (unit c, step 9) feed it. It is written from the
// artboard's own generator (design/tui/_src/content.mjs and lib.mjs, qbitdev's): gentle-shell's lib/shell-card.ts, which the plan lists for unit c, was not read
// and nothing is taken from it, so there is no notice for this file. Text from tools is untrusted: control characters are made visible by the caller (unit c).
import { cut, type Look } from "./status-bar.ts";
import type { Token } from "./palette.ts";
import { style } from "./style.ts";

export type CardKind = "ask" | "info" | "ok" | "warn" | "err";
export interface Chip { key: string; label: string; primary?: boolean }
/** `verb text` (the verb column is the longest verb plus two), a plain paragraph, or a numbered step `1  /cmd  what it does`. */
export type CardRow = { verb: string; text: string; bold?: boolean } | { text: string } | { n: string; cmd: string; text: string };
export interface CardSpec {
  kind: CardKind; title: string; label?: string; rows: CardRow[]; chips?: Chip[];
  /** bit0 beside the rows; dropped under 60 columns. */
  sprite?: boolean;
  /** Widest the box gets: 96 (the system's --card-max) unless a screen says less. */
  max?: number;
}

/** A run of cells in one style. No role: written as is (spaces and line ends). */
interface Part { s: string; role?: Token; bold?: boolean; bg?: Token; on?: Token }
const EDGE: Record<CardKind, Token> = { ask: "accent", info: "accent", ok: "ok", warn: "warn", err: "err" };
const SPRITE_WIDTH = 10; // 8 cells of bit0 and a gap of 2
const SPRITE: Part[][] = [
  [{ s: "   ●    ", role: "ok" }],
  [{ s: " ╱▔▔▔▔╲ ", role: "accent" }],
  [{ s: "▕", role: "accent" }, { s: " " }, { s: "•", role: "accent", bold: true }, { s: "  " }, { s: "•", role: "accent", bold: true }, { s: " " }, { s: "▏", role: "accent" }],
  [{ s: " ╲▁▁▁▁╱ ", role: "accent" }],
];

const len = (ps: Part[]): number => ps.reduce((n, p) => n + [...p.s].length, 0);
const sp = (n: number): Part => ({ s: " ".repeat(Math.max(0, n)) });
const blank = (s: string): boolean => /^\s*$/.test(s);

function clip(ps: Part[], w: number): Part[] {
  const out: Part[] = [];
  let n = 0;
  for (const p of ps) {
    if (n >= w) break;
    const s = [...p.s].slice(0, w - n).join("");
    out.push({ ...p, s });
    n += [...s].length;
  }
  return out;
}
/** Cut to `w` cells with a closing … when something was lost. */
function fit(ps: Part[], w: number): Part[] {
  if (len(ps) <= w) return ps;
  const kept = clip(ps, Math.max(0, w - 1));
  return [...kept, { ...(kept[kept.length - 1] ?? {}), s: "…" }];
}
/** Word wrap with a hanging indent for the lines after the first; a word that does not fit alone stays whole (`fit` cuts it later). */
function wrap(ps: Part[], w: number, hang = 0): Part[][] {
  const lines: Part[][] = [[]];
  let n = 0;
  for (const p of ps) for (const word of p.s.split(/(\s+)/)) {
    if (!word) continue;
    const cur = lines[lines.length - 1];
    if (blank(word)) { if (n > 0 || lines.length === 1) { cur.push({ ...p, s: word }); n += [...word].length; } continue; }
    const size = [...word].length;
    if (n + size > w && n > (lines.length > 1 ? hang : 0)) {
      while (cur.length && blank(cur[cur.length - 1].s)) cur.pop();
      lines.push([sp(hang)]);
      n = hang;
    }
    lines[lines.length - 1].push({ ...p, s: word });
    n += size;
  }
  for (const l of lines) while (l.length && blank(l[l.length - 1].s)) l.pop();
  return lines;
}

function rowParts(r: CardRow, verbWidth: number): { parts: Part[]; hang: number } {
  if ("verb" in r) return { parts: [{ s: r.verb.padEnd(verbWidth), role: "muted" }, { s: r.text, role: "text", bold: r.bold }], hang: verbWidth };
  if ("cmd" in r) return { parts: [{ s: `${r.n}  `, role: "muted" }, { s: r.cmd, role: "accent", bold: true }, { s: `  ${r.text}`, role: "text" }], hang: r.n.length + 4 };
  return { parts: [{ s: r.text, role: "text" }], hang: 0 };
}

/** `' y '` on --raised in --accent and its label in --muted; the primary chip is --bg bold on --accent. Wrapped to `w`, two cells between chips. */
function chipLines(chips: Chip[], w: number): Part[][] {
  const lines: Part[][] = [[]];
  let n = 0;
  for (const c of chips) {
    const parts: Part[] = c.primary
      ? [{ s: ` ${c.key} `, role: "bg", on: "accent", bold: true }, { s: ` ${c.label}`, role: "text", bold: true }]
      : [{ s: ` ${c.key} `, role: "accent", bg: "raised" }, { s: ` ${c.label}`, role: "muted" }];
    const size = len(parts) + 2;
    if (n + size > w && n > 0) { lines.push([]); n = 0; }
    lines[lines.length - 1].push(...parts, sp(2));
    n += size;
  }
  return lines.map((l) => l.slice(0, -1));
}

const ink = (p: Part, look: Look): string => (p.role ? style(p.role, p.s, { ...look, bold: p.bold, bg: p.bg, on: p.on }) : p.s);

/** The box as lines of exactly `min(max, width)` cells; nothing when that is under 12 cells. Left-aligned: the screen puts its margin before it. */
export function renderCard(spec: CardSpec, width: number, look: Look): string[] {
  const w = Math.min(spec.max ?? 96, width);
  if (w < 12) return [];
  const edge: Part = { s: "", role: EDGE[spec.kind], bold: spec.kind === "ask" };
  const E = (s: string): Part => ({ ...edge, s });
  const inner = w - 4, sprite = !!spec.sprite && width >= 60;
  const verbWidth = Math.max(0, ...spec.rows.map((r) => ("verb" in r ? [...r.verb].length : 0))) + 2;
  const text = spec.rows.flatMap((r) => { const { parts, hang } = rowParts(r, verbWidth); return wrap(parts, inner - (sprite ? SPRITE_WIDTH : 0), hang); });
  const body = Array.from({ length: Math.max(text.length, sprite ? SPRITE.length : 0) }, (_, k) => [...(sprite ? [...(SPRITE[k] ?? [sp(8)]), sp(2)] : []), ...(text[k] ?? [])]);
  const foot = spec.chips?.length ? [[], ...chipLines(spec.chips, inner)] : [];
  const row = (ps: Part[]): Part[] => { const f = fit(ps, inner); return [E("│ "), ...f, sp(inner - len(f)), E(" │")]; };

  const head: Part[] = [E("╭─ "), { s: cut(spec.title, Math.max(1, w - 5)), role: "text", bold: true }, E(" ")];
  let right: Part[] = spec.label ? [E(" "), { s: spec.label, role: "muted" }, E(" ")] : [];
  if (w - 1 - len(head) - len(right) < 1) right = [];
  const top = fit([...head, E("─".repeat(Math.max(0, w - 1 - len(head) - len(right)))), ...right, E("╮")], w);
  return [top, ...body.map(row), ...foot.map(row), [E(`╰${"─".repeat(w - 2)}╯`)]].map((ps) => ps.map((p) => ink(p, look)).join(""));
}
