// The status bar (unit d1, docs/build/phase6/unit-d-status.md): one row on --raised. Left: branch, dirty count, the mode chip. Right, most volatile last:
// model and effort, context gauge, cost. Every fact has a drop order so no width overflows (rule 5); cost and context percent are never dropped.
// The staged fit (richest variant that fits, dropping the long pieces first) and the gauge arithmetic (round(percent / 100 * cells), warning from 80 and
// error from 95) are adapted from gentle-shell's lib/shell-bar.ts and lib/shell-gauge.ts (MIT, see THIRD_PARTY_NOTICES.md); the stages, glyphs, roles
// and the tier baselines are qbit-shell's own, from the artboard, and no code is pasted.
import { t } from "../i18n/t.ts";
import { tierOf } from "../state/bus.ts";
import type { Depth } from "./depth.ts";
import type { Token, ThemeName } from "./palette.ts";
import { style } from "./style.ts";

export interface Look { depth: Depth; theme: ThemeName; transparent?: boolean }
export interface StatusInput {
  branch: string | null; dirty: number | null; mode: "normal" | "auto" | "yolo";
  model: string | null; effort: string | null; percent: number | null; cost: number | null;
}
type Part = readonly [text: string, role: Token, bold?: boolean];

const GAUGE_CELLS = 8, GAP = 2;
const SEP: Part = ["  │  ", "line"];
const width = (s: string): number => [...s].length;
export const cut = (s: string, max: number): string => (width(s) <= max ? s : max <= 0 ? "" : `${[...s].slice(0, max - 1).join("")}…`);
const total = (parts: readonly Part[]): number => parts.reduce((n, p) => n + width(p[0]), 0);

/** `claude-sonnet-5-5` to `sonnet-5-5`: the provider path and the vendor prefix go; any other id is kept, and a long one is cut. */
export function modelShort(id: string): string {
  const name = id.slice(id.lastIndexOf("/") + 1).replace(/^claude-/, "");
  return cut(name, 20);
}
const EFFORT: Record<string, string> = { minimal: "min", medium: "med", xhigh: "xhi", off: "" };
export const effortShort = (level: string): string => EFFORT[level] ?? level;

const noLead = (branch: string): string => branch.slice(branch.indexOf("/") + 1);
const chip = (mode: StatusInput["mode"]): string => (mode === "yolo" ? `! ${t("mode.yolo")}` : mode === "auto" ? `! ${t("mode.auto")}` : "");

/** Context fill: 80 percent and over turns the number --warn, 95 and over --err, with the glyph ! before it. */
function ctxParts(percent: number, gauge: boolean): Part[] {
  const p = Math.round(Math.max(0, Math.min(100, percent))), role: Token = p >= 95 ? "err" : p >= 80 ? "warn" : "text";
  const num = `${p >= 80 ? "!" : ""}${p}%`, filled = Math.round((p / 100) * GAUGE_CELLS);
  return gauge ? [["ctx ", "muted"], ["━".repeat(filled), "text"], ["─".repeat(GAUGE_CELLS - filled), "track"], [` ${num}`, role]] : [["ctx ", "muted"], [num, role]];
}

/** Stage 0 is the richest. 0 gauge and full model name, 1 percent only, 2 short model name, 3 no model, 4 branch without its first folder, 5 branch cut. */
function right(i: StatusInput, stage: number, tier: string): Part[][] {
  const segs: Part[][] = [];
  if (!i.model) { if (stage < 3) segs.push([[t("state.nomodel"), "warn", true]]); return segs; }
  if (stage < 3) {
    const effort = !i.effort || i.effort === "off" ? "" : stage < 2 ? i.effort : effortShort(i.effort);
    segs.push([[`${stage < 2 ? cut(i.model, 32) : modelShort(i.model)}${effort ? ` · ${effort}` : ""}`, "text"]]);
  }
  if (i.percent !== null) segs.push(ctxParts(i.percent, stage === 0 && tier === "wide"));
  if (i.cost !== null) segs.push([[`$${i.cost.toFixed(2)}`, "text"]]);
  return segs;
}
const joinRight = (segs: Part[][]): Part[] => [...segs.flatMap((s, n) => (n ? [SEP, ...s] : s)), [segs.length ? " " : "", "text"]];

export function statusRow(i: StatusInput, w: number, look: Look): string {
  const tier = tierOf(w), base = tier === "wide" ? 0 : tier === "narrow" ? 2 : 4;
  const extras: Part[] = [...(i.dirty ? [[` ±${i.dirty}`, "warn"] as Part] : []), ...(chip(i.mode) ? [[` ${chip(i.mode)}`, "warn", true] as Part] : [])];
  for (let stage = base; stage <= 5; stage++) {
    const r = joinRight(right(i, stage, tier)), room = w - total(r) - total(extras) - 1 - (total(r) ? GAP : 0);
    const name = !i.branch ? "" : stage < 4 ? i.branch : stage === 4 ? noLead(i.branch) : cut(noLead(i.branch), room);
    if (room < 0 || width(name) > room) continue;
    return paint([[" ", "text"], ...(name ? [[name, "text"] as Part] : []), ...extras], r, w, look);
  }
  // even without a branch the row does not fit (under 24 columns): the facts that never go, cut with …, are better than a wrong width
  const r = joinRight(right(i, 5, tier)), text = cut([...r.map((p) => p[0])].join("").trimEnd(), w - 1);
  return style("raised", ` ${text}`.padEnd(w), { ...look, fg: "text" });
}

function paint(left: Part[], r: Part[], w: number, look: Look): string {
  const gap: Part = [" ".repeat(Math.max(0, w - total(left) - total(r))), "text"];
  return [...left, gap, ...r].filter((p) => p[0]).map(([text, role, bold]) => style(role, text, { ...look, bg: "raised", bold })).join("");
}
