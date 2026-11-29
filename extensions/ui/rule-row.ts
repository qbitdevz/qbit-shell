// The rule row and the input row's layout (unit d1, docs/build/phase6/unit-d-status.md). The rule row is the one persistent place for the state:
// `─ <glyph> <word> ───... <right> ─`, a plain `─` except while the agent works and holds the live accent (then `━` in the gradient). What sits on the
// right is the hint (wide with a rail), the fold row of unit b1 (narrow, phone, or wide without a rail) or the worker view's keys. Where the artboard has the rail's panel behind
// the right 40 columns, `rail` paints them; unit b1 sets it only when the rail is really drawn.
import { t } from "../i18n/t.ts";
import { tierOf, type Phase } from "../state/bus.ts";
import { cut, type Look } from "./status-bar.ts";
import { glyphOf, wordOf } from "./state-machine.ts";
import type { Token } from "./palette.ts";
import { gradient, style } from "./style.ts";

export interface RuleInput {
  phase: Phase; elapsedMs: number; frame: number; panelKey: string;
  /** The worker view (unit b2) puts its keys on the right and its own prompt hint. */
  worker?: boolean;
  /** Unit b1's `foldRow`: the summary text that fits `max` cells on a terminal `width` columns wide, or empty. */
  fold?: (max: number, width: number) => string;
  /** Columns of the rail's panel at the right end (0 when no rail is drawn). */
  rail?: number;
  /** True while this row owns the live accent. */
  strong: boolean;
}

const width = (s: string): number => [...s].length;
/** `0:42`, `1:12`, `1:02:03`. */
export function clock(ms: number): string {
  const s = Math.floor(Math.max(0, ms) / 1000), h = Math.floor(s / 3600), pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}
/** `alt+p` is Pi's model-cycle key on Windows and WSL (S7.8), so there the panel key is `alt+o`. Unit b1 passes the real binding when it has one. */
export const defaultPanelKey = (env: Record<string, string | undefined>, platform: string): string => (platform === "win32" || env.WSL_DISTRO_NAME || env.WSL_INTEROP ? "alt+o" : "alt+p");

const LABEL: Record<Phase, { role: Token; bold?: boolean }> = { idle: { role: "muted" }, working: { role: "accent" }, waiting: { role: "accent", bold: true }, stopped: { role: "err" }, nomodel: { role: "warn" } };

function rightText(i: RuleInput, w: number, max: number): string {
  const tier = tierOf(w);
  if (i.worker) return tier === "phone" ? t("worker.keys.phone") : t("worker.keys");
  if (tier === "wide" && (i.rail ?? 0) > 0) return t("hint.rule", { panelKey: i.panelKey }); // the rail carries the summary
  const folded = i.fold?.(max, w) ?? ""; // below 140 columns, or wide without a rail (off, regular mode, host unavailable): the facts fold into this row
  if (folded) return folded;
  return (i.phase === "idle" || i.phase === "nomodel") && tier !== "phone" ? t("hint.panel", { panelKey: i.panelKey }) : "";
}

type Piece = { text: string; kind: "rule" | Token; bold?: boolean };
export function ruleRow(i: RuleInput, w: number, look: Look): string {
  const label = cut(` ${glyphOf(i.phase, i.frame)} ${wordOf(i.phase, clock(i.elapsedMs))} `, Math.max(0, w - 2));
  const max = w - 2 - width(label) - 1 - 2;
  let text = rightText(i, w, max);
  if (width(text) > max) text = "";
  const right = text ? ` ${text} ` : "", fill = Math.max(0, w - 2 - width(label) - width(right));
  const rail = Math.min(i.rail ?? 0, Math.max(0, w - 2));
  const pieces: Piece[] = [{ text: "─", kind: "rule" }, { text: label, kind: LABEL[i.phase].role, bold: LABEL[i.phase].bold }, { text: "─".repeat(fill), kind: "rule" }, { text: right, kind: "muted" }, { text: "─", kind: "rule" }];
  // the pieces in order, each split once at the rail's first column so the part over the rail sits on --panel
  let at = 0;
  const out: string[] = [];
  for (const { text: piece, kind, bold } of pieces) {
    const cells = [...piece], edge = Math.max(0, Math.min(cells.length, w - rail - at));
    at += cells.length;
    const [before, over] = [cells.slice(0, edge).join(""), cells.slice(edge).join("")];
    for (const [part, bg] of [[before, undefined], [over, "panel"]] as const) {
      if (!part) continue;
      if (kind !== "rule") out.push(style(kind, part, { ...look, bg, bold }));
      else out.push(i.strong ? gradient(part.replace(/─/g, "━"), { ...look, bg }) : style("line", part, { ...look, bg }));
    }
  }
  return out.join("");
}

export interface InputLayout {
  /** The styled prefix of the first row, and the blank indent of the others; both `cells` wide. */
  prefix: string; blank: string; cells: number;
  /** The per-state hint shown over the empty first row, and how to paint it (--muted, italic). */
  placeholder: string; dim(text: string): string;
  /** The rail's columns at the right end of every input row, painted, and how many. */
  tail: string; tailCells: number;
}
export function inputLayout(i: Pick<RuleInput, "phase" | "worker" | "rail">, w: number, look: Look): InputLayout {
  const phone = tierOf(w) === "phone", indent = " ".repeat(phone ? 1 : 2), rail = Math.min(i.rail ?? 0, Math.max(0, w - 8));
  const live = i.phase !== "waiting"; // the card owns the accent while an answer is asked (artboard state 03)
  return {
    prefix: indent + (live ? style("accent", "› ", { ...look, bold: true }) : style("muted", "› ", look)), blank: " ".repeat(indent.length + 2), cells: indent.length + 2,
    placeholder: placeholderOf(i, phone), dim: (text) => style("muted", `\x1b[3m${text}`, look),
    tail: rail ? style("panel", " ".repeat(rail), look) : "", tailCells: rail,
  };
}
function placeholderOf({ phase, worker }: Pick<RuleInput, "phase" | "worker">, phone: boolean): string {
  if (worker) return phone ? t("worker.prompt.phone") : t("worker.prompt");
  switch (phase) {
    case "working": return phone ? t("prompt.working.phone") : t("prompt.working");
    case "waiting": return phone ? t("prompt.waiting.phone") : t("prompt.waiting");
    case "stopped": return phone ? t("prompt.error.phone") : t("prompt.error");
    case "nomodel": return phone ? t("prompt.nomodel.phone") : t("prompt.nomodel");
    default: return phone ? t("prompt.idle.phone") : t("prompt.idle");
  }
}
