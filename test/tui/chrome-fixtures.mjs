// Shared by the unit d1 tests: the artboard's mock session per state, and the frame (rule row, input row, status row) rendered from it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "../helpers/env.mjs";
import { cellsOf, diffGrid, parseAnsi, toTokens } from "./grid.mjs";
import { ruleRow } from "../../extensions/ui/rule-row.ts";
import { statusRow } from "../../extensions/ui/status-bar.ts";
import { inputLayout } from "../../extensions/ui/rule-row.ts";
import { QbitEditor } from "../../extensions/ui/editor.ts";

export const STATES = ["idle", "working", "ok", "worker", "error", "nomodel"];
export const TIERS = { wide: 150, narrow: 80, phone: 44 };
export const look = { depth: "truecolor", theme: "dark" };
const BRANCH = "feat/update-notice", MODEL = { model: "claude-sonnet-5-5", effort: "medium" };
const NARROW = { working: "2/5 tasks · 1 worker · 1 job · 4 files +67 −4 · alt+p panel", ok: "5/6 tasks · 4 files +67 −4 · alt+p panel", error: "3/5 tasks · 4 files +67 −4 · alt+p panel" };
const PHONE = { working: "2/5 · 1w · 1j · 4f", ok: "5/6 · 4f", error: "3/5 · 4f" };

/** What the artboard's mock session says in each state. `dirty` is the rail's job at wide, so the wide row never has it. */
export const SESSION = {
  idle: { phase: "idle", ms: 0, status: { ...MODEL, percent: null, cost: null, dirty: null } },
  working: { phase: "working", ms: 42e3, fold: "working", status: { ...MODEL, percent: 38, cost: 1.84, dirty: 4 } },
  ok: { phase: "waiting", ms: 0, fold: "ok", status: { ...MODEL, percent: 44, cost: 2.31, dirty: 4 } },
  worker: { phase: "working", ms: 72e3, worker: true, status: { ...MODEL, percent: 38, cost: 1.84, dirty: 4 } },
  error: { phase: "stopped", ms: 0, fold: "error", status: { ...MODEL, percent: 38, cost: 1.97, dirty: 4 } },
  nomodel: { phase: "nomodel", ms: 0, status: { model: null, effort: null, percent: null, cost: null, dirty: null } },
};

export const statusInput = (state, tier) => ({ branch: BRANCH, mode: "normal", ...SESSION[state].status, dirty: tier === "wide" ? null : SESSION[state].status.dirty });
export const ruleInput = (state, tier) => {
  const s = SESSION[state];
  const fold = s.fold && tier !== "wide" ? (tier === "narrow" ? NARROW : PHONE)[s.fold] : "";
  return { phase: s.phase, elapsedMs: s.ms, frame: 0, worker: !!s.worker, fold: (max) => (fold.length <= max ? fold : ""), panelKey: "alt+p", rail: tier === "wide" ? 40 : 0, strong: s.phase === "working" };
};
export const viewOf = (state, tier) => ({ rule: (w) => ruleRow(ruleInput(state, tier), w, look), layout: (w) => inputLayout(ruleInput(state, tier), w, look) });

export function fakeTui(rows = 36) { return { terminal: { rows, columns: 80 }, requestRender() {} }; }
export const fakeTheme = { borderColor: (s) => s, selectList: { selectedPrefix: (s) => s, selectedText: (s) => s, description: (s) => s, scrollInfo: (s) => s, noMatch: (s) => s } };
export const fakeKeys = { matches: () => false, getKeys: () => [], getResolvedBindings: () => ({}) };
export const newEditor = (view, tui = fakeTui()) => new QbitEditor(tui, fakeTheme, fakeKeys, view);

/** The three chrome rows of a state at a tier: the editor's lines (rule row and input row) and the status row. */
export const frame = (state, tier) => [...newEditor(viewOf(state, tier)).render(TIERS[tier]), statusRow(statusInput(state, tier), TIERS[tier], look)];

const golden = (state, tier) => JSON.parse(readFileSync(join(root, "test/tui/golden", `${state}-${tier}.json`), "utf8"));
export const goldenRows = (state, tier, from = -3, to) => cellsOf(golden(state, tier)).slice(from, to);
/** Pi's own zero-width cursor and fake-cursor markers are not cells. */
export const clean = (line) => line.replace(/\x1b_pi:[^\x07]*\x07/g, "");
export const cellsOfLines = (lines, theme = "dark") => toTokens(parseAnsi(lines.map(clean)), theme, "truecolor");
export const diffRows = (expected, lines) => diffGrid(expected, cellsOfLines(lines));
