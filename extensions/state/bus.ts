// The live state every chrome component reads (unit a2). Units publish their slice, renderers read the snapshot and cache by
// `revision`. A publish that changes nothing bumps nothing, so an idle session never invalidates a cache.
import type { Depth } from "../ui/depth.ts";
import type { Changes } from "./changes.ts";
import type { TaskItem } from "./tasks.ts";

export type Phase = "idle" | "working" | "waiting" | "stopped" | "nomodel";
/** wide: rail beside the transcript (>= 140); narrow: folded into one row (60 to 139); phone: under 60. S7.3. */
export type Tier = "wide" | "narrow" | "phone";
export interface QbitState {
  phase: Phase; waitingSince: number | null;
  // Slices owned by their sources; null means "no source yet" (a folder without Git for changes), never an invented value (plan rule 2).
  // tasks and changes are filled by unit b1; workers, jobs and usage by unit b2 (a record with a string `status` is counted as running when it says so).
  tasks: readonly TaskItem[]; workers: readonly unknown[]; jobs: readonly unknown[]; changes: Changes | null; usage: unknown | null;
  mode: "normal" | "auto" | "yolo"; profile: string | null; language: "es" | "en"; depth: Depth; width: number; tier: Tier;
}
export interface Bus {
  get(): Readonly<QbitState>;
  revision(): number;
  publish(patch: Partial<Omit<QbitState, "tier">>): void;
  subscribe(listener: (state: Readonly<QbitState>, revision: number) => void): () => void;
}

export const tierOf = (width: number): Tier => (width >= 140 ? "wide" : width >= 60 ? "narrow" : "phone");

export function createBus(initial: Partial<Omit<QbitState, "tier">> = {}): Bus {
  const base: Omit<QbitState, "tier"> = {
    phase: "idle", waitingSince: null, tasks: [], workers: [], jobs: [], changes: null, usage: null,
    mode: "normal", profile: null, language: "es", depth: "truecolor", width: 80, ...initial,
  };
  const make = (s: Omit<QbitState, "tier">): Readonly<QbitState> => Object.freeze({ ...s, tier: tierOf(s.width) });
  let state = make(base), rev = 0;
  const listeners = new Set<(s: Readonly<QbitState>, r: number) => void>();
  return {
    get: () => state,
    revision: () => rev,
    publish(patch) {
      const next = { ...state, ...patch };
      if ((Object.keys(patch) as (keyof typeof patch)[]).every((k) => Object.is(state[k], next[k]))) return;
      state = make(next);
      rev++;
      for (const fn of listeners) {
        try { fn(state, rev); } catch { /* a bad listener never stops the others */ }
      }
    },
    subscribe(fn) { listeners.add(fn); return () => void listeners.delete(fn); },
  };
}
