// The state of the session, derived and never set by hand (unit d1, docs/build/phase6/unit-d-status.md rules 2 and 3), the clock of the working
// state, and the terminal title. Priority: no model > waiting > stopped > working > ready. The shell only reads Pi's events; nothing here draws.
import { t } from "../i18n/t.ts";
import type { Bus, Phase } from "../state/bus.ts";

export interface Conditions { noModel: boolean; prompts: number; stopped: boolean; running: boolean }
export const derivePhase = (c: Conditions): Phase => (c.noModel ? "nomodel" : c.prompts > 0 ? "waiting" : c.stopped ? "stopped" : c.running ? "working" : "idle");

const FRAMES = ["◐", "◓", "◑", "◒"];
export const glyphOf = (phase: Phase, frame = 0): string => ({ idle: "○", working: FRAMES[frame % 4], waiting: "◆", stopped: "✗", nomodel: "○" })[phase];
/** The state word; `clock` is the elapsed time of the run, only used while working. */
export function wordOf(phase: Phase, clock = ""): string {
  switch (phase) {
    case "working": return t("state.working", { t: clock }).trim();
    case "waiting": return t("state.waiting");
    case "stopped": return t("state.stopped");
    case "nomodel": return t("state.nomodel");
    default: return t("state.ready");
  }
}
export const titleOf = (phase: Phase, session?: string | null): string => `qbit-shell · ${glyphOf(phase)} ${wordOf(phase)}${session ? ` · ${session}` : ""}`;

/** Pi prompts that wait for a person. `editor` is Pi's own multi-line prompt, not an ask. */
const ASKS = new Set(["confirm", "select", "custom", "input"]);
const TICK_MS = 250;
type Every = (fn: () => void, ms: number) => () => void;
const everyUnref: Every = (fn, ms) => { const h = setInterval(fn, ms); h.unref?.(); return () => clearInterval(h); };

export interface MachineOptions { bus: Bus; env: Record<string, string | undefined>; now?: () => number; every?: Every; onTick?: () => void }
export interface View { phase: Phase; elapsedMs: number; frame: number }
export function createMachine({ bus, env, now = Date.now, every = everyUnref, onTick }: MachineOptions) {
  const c: Conditions = { noModel: false, prompts: 0, stopped: false, running: false };
  let errored = false, runStart = 0, frame = 0, stop: (() => void) | undefined, phase: Phase = "idle";
  const apply = (): void => {
    const next = derivePhase(c);
    if (next === phase) return;
    phase = next;
    if (next === "working" && !env.QBIT_REDUCE_MOTION && !stop) stop = every(() => { frame = (frame + 1) % 4; onTick?.(); }, TICK_MS);
    else if (next !== "working") { stop?.(); stop = undefined; }
    bus.publish({ phase, waitingSince: next === "waiting" ? now() : null });
  };
  return {
    view: (): View => ({ phase, elapsedMs: c.running ? now() - runStart : 0, frame }),
    sessionStart({ hasModel }: { hasModel: boolean }) { Object.assign(c, { noModel: !hasModel, prompts: 0, stopped: false, running: false }); errored = false; apply(); },
    modelChanged(hasModel: boolean) { c.noModel = !hasModel; apply(); },
    agentStart() { if (!c.running) runStart = now(); Object.assign(c, { running: true, stopped: false }); errored = false; apply(); },
    agentEnd() { Object.assign(c, { running: false, stopped: errored }); apply(); },
    agentSettled(aborted: boolean) { Object.assign(c, { running: false, stopped: errored || aborted }); apply(); },
    messageEnd(m: { role?: string; stopReason?: string }) { if (m.role === "assistant" && (m.stopReason === "error" || m.stopReason === "aborted")) errored = true; },
    promptStart(kind: string) { if (ASKS.has(kind)) { c.prompts++; apply(); } },
    promptEnd(kind: string) { if (ASKS.has(kind)) { c.prompts = Math.max(0, c.prompts - 1); apply(); } },
    dispose() { stop?.(); stop = undefined; },
  };
}
export type Machine = ReturnType<typeof createMachine>;

/** The terminal title, at most one write a second: the first change goes out at once, later ones wait for the second to end and send the latest. */
export function createTitleWriter({ set, now = Date.now, later = (fn, ms) => { const h = setTimeout(fn, ms); h.unref?.(); return () => clearTimeout(h); } }: { set: (title: string) => void; now?: () => number; later?: (fn: () => void, ms: number) => () => void }) {
  let last = -Infinity, written: string | undefined, wanted = "", cancel: (() => void) | undefined;
  const flush = (): void => { cancel = undefined; if (wanted !== written) { set(wanted); written = wanted; last = now(); } };
  return {
    update(title: string) {
      wanted = title;
      if (cancel || title === written) return;
      const wait = 1000 - (now() - last);
      if (wait <= 0) flush(); else cancel = later(flush, wait);
    },
    dispose() { cancel?.(); cancel = undefined; },
  };
}
