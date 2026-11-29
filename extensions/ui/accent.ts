// The single strong accent per screen (design/system.md, "The one accent per screen"; unit a1 rule 3).
// Components ask for the accent; one place decides who gets it. Priority follows the artboard states.
export const ACCENT_PRIORITY = { wordmark: 10, liveRule: 20, cardEdge: 30 } as const; // idle < working < waiting; error claims nothing

export interface AccentArbiter {
  claim(owner: string, priority: number): boolean;
  release(owner: string): void;
  /** true when `owner` currently draws the strong variant. */
  isStrong(owner: string): boolean;
  holder(): string | undefined;
}

export function createAccent(): AccentArbiter {
  const claims = new Map<string, number>(); // insertion order breaks ties: the first claimant keeps it
  const holder = (): string | undefined => {
    let best: string | undefined;
    for (const [owner, p] of claims) if (p > 0 && (best === undefined || p > claims.get(best)!)) best = owner;
    return best;
  };
  return {
    claim(owner, priority) { if (claims.get(owner) !== priority) { claims.delete(owner); claims.set(owner, priority); } return holder() === owner; },
    release(owner) { claims.delete(owner); },
    isStrong: (owner) => holder() === owner,
    holder,
  };
}
