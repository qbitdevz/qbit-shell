// The rail frame (unit b1, docs/build/phase6/unit-b-rail.md): the 40-column ledger on the --panel surface, one blank row on top, one cell of inset each side, a
// `// name` header with its count, then the rows of each section, one blank row between sections. Nothing wraps: every row is cut to its 38 cells with `…`
// (paths lose their start and keep the file name). When the region is shorter than the content, sections lower in the order lose rows first, each down to its
// floor (the active task never goes) and a "+N more" row says what is hidden. A pure function of the live state; the view caches it by a digest of its inputs.
// Nothing here is taken from gentle-shell: lib/shell-sidebar.ts and lib/shell-panel.ts, which the plan lists for unit b, were not read.
import type { Bus, QbitState } from "../state/bus.ts";
import { sectionsOf, type RailRow, type Section, type Seg } from "./rail-sections.ts";
import type { Look } from "./status-bar.ts";
import { style } from "./style.ts";

export const RAIL_WIDTH = 40;
interface Cell { ch: string; role: Seg["role"]; bold?: boolean }
const blank = (): Cell => ({ ch: " ", role: "text" });
const cellsOf = (segs: readonly Seg[]): Cell[] => segs.flatMap((s) => [...s.text].map((ch): Cell => ({ ch, role: s.role, bold: s.bold })));

/** The row's cells for `inner` columns: left part, a gap of text-colored blanks, right part; too long and the left part is cut (the right one stays). */
function fit(row: RailRow, inner: number): Cell[] {
  const right = cellsOf(row.right ?? []), room = Math.max(0, inner - right.length - (right.length ? 1 : 0));
  let left = cellsOf(row.left);
  if (left.length > room) {
    const over = left.length - room, from = row.left.findIndex((s) => s.cut === "start");
    if (from >= 0 && room > 0) { // the path keeps its end: …/dir/file-name.js
      const before = cellsOf(row.left.slice(0, from)), seg = cellsOf([row.left[from]]), keep = Math.max(1, seg.length - over - 1);
      left = [...before, { ...seg[0], ch: "…" }, ...seg.slice(seg.length - keep)].slice(0, room);
    } else left = room > 0 ? [...left.slice(0, room - 1), { ...left[Math.min(room, left.length) - 1], ch: "…" }] : [];
  }
  return [...left, ...Array.from({ length: Math.max(0, inner - left.length - right.length) }, blank), ...right].slice(0, inner);
}

/** A cell run per style, painted on --panel. `mark` replaces the left inset (the panel's selection). */
function paint(cells: Cell[], look: Look): string {
  const out: string[] = [];
  for (let i = 0; i < cells.length;) {
    let j = i;
    while (j < cells.length && cells[j].role === cells[i].role && !!cells[j].bold === !!cells[i].bold) j++;
    out.push(style(cells[i].role, cells.slice(i, j).map((c) => c.ch).join(""), { ...look, bg: "panel", bold: cells[i].bold }));
    i = j;
  }
  return out.join("");
}

const headerRow = (s: Section): RailRow => ({ left: [{ text: "// ", role: "ok" }, { text: s.name, role: "muted", bold: true }], right: s.count ? [{ text: s.count, role: "muted" }] : undefined });
type Line = { row?: RailRow };

/** The lines of the rail for a region `height` rows tall, as rows of the sections that fit; blank lines are `{}`. */
function arrange(sections: Section[], height: number): Line[] {
  const keep = sections.map((s) => Math.min(s.items.length, s.cap));
  const rows = (s: Section, k: number): number => 1 + (k >= s.items.length ? s.items.length : k + 1);
  const total = (): number => 1 + sections.reduce((n, s, i) => n + rows(s, keep[i]), 0) + Math.max(0, sections.length - 1);
  while (total() > height) {
    let i = sections.length - 1;
    while (i >= 0 && keep[i] <= sections[i].floor) i--;
    if (i < 0) break;
    keep[i]--;
  }
  const lines: Line[] = [{}];
  sections.forEach((s, i) => {
    if (i) lines.push({});
    lines.push({ row: headerRow(s) }, ...s.items.slice(0, keep[i]).map((row) => ({ row })));
    if (keep[i] < s.items.length) lines.push({ row: s.more(s.items.length - keep[i]) });
  });
  return lines;
}

/** One row of `width` cells: an inset cell (`▸` when `selected`), the row cut to fit, an inset cell, painted on --panel. Undefined is a blank row. */
export function paintRow(row: RailRow | undefined, look: Look, width = RAIL_WIDTH, selected = false): string {
  const inner = Math.max(1, width - 2), body = row ? fit(row, inner) : Array.from({ length: inner }, blank);
  return paint([selected ? { ch: "▸", role: "accent", bold: true } : blank(), ...body, blank()], look);
}

/** The ids of the rows the panel can select, in order, as drawn in a region `height` rows tall. */
export const railIds = (state: Readonly<QbitState>, height: number): string[] => arrange(sectionsOf(state), height).slice(0, height).flatMap(({ row }) => (row?.id ? [row.id] : []));

export interface RailOptions { height: number; look: Look; width?: number; /** The id of the selected row (the panel). */ selected?: string }
/** Exactly `height` lines of `width` cells (40 by default), the first row blank. */
export function renderRail(state: Readonly<QbitState>, { height, look, width = RAIL_WIDTH, selected }: RailOptions): string[] {
  const lines = arrange(sectionsOf(state), height).slice(0, height);
  const out = lines.map(({ row }) => paintRow(row, look, width, !!row?.id && row.id === selected));
  while (out.length < height) out.push(paint(Array.from({ length: width }, blank), look));
  return out;
}

export interface RailView { lines(): string[]; render(width: number): string[]; builds(): number }
/** The rail as the layout host draws it: cached by a digest of revision, width, height, look and selection, so an idle session renders it once. */
export function createRailView({ bus, look, height, rows = height, selected = () => undefined }: { bus: Bus; look: () => Look; height: () => number; rows?: () => number; selected?: () => string | undefined }): RailView {
  let key = "", lines: string[] = [], full: string[] = [], builds = 0;
  const build = (width: number): void => {
    const l = look(), k = JSON.stringify([bus.revision(), width, height(), rows(), l.depth, l.theme, l.transparent, selected()]);
    if (k === key) return;
    key = k; builds++;
    lines = renderRail(bus.get(), { height: height(), look: l, width, selected: selected() });
    const fill = paint(Array.from({ length: width }, blank), l);
    full = [...lines, ...Array.from({ length: Math.max(0, rows() - lines.length) }, () => fill)];
  };
  return { lines: () => (build(RAIL_WIDTH), lines), render: (width) => (build(width), full), builds: () => builds };
}
