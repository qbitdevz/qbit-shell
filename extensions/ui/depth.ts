// Color depth, resolved once at start (unit a1). Pi has only "256color" and "truecolor"; 16 and none are the shell's own.
export type Depth = "truecolor" | "256" | "16" | "none";
const OVERRIDES: readonly string[] = ["truecolor", "256", "16", "none"];
const LOW_TERM = /^(linux|vt100|xterm|screen)(-.*)?$/;

/** piMode is Pi's getTerminalColorMode(); env is process.env or a stand-in. */
export function detectDepth(env: Record<string, string | undefined>, piMode?: "truecolor" | "256color"): Depth {
  if (env.NO_COLOR) return "none";
  const forced = env.QBIT_COLOR?.trim().toLowerCase();
  if (forced && OVERRIDES.includes(forced)) return forced as Depth;
  if (piMode === "truecolor") return "truecolor";
  const term = env.TERM ?? "";
  if (!env.COLORTERM && LOW_TERM.test(term) && !term.includes("256color")) return "16";
  return "256";
}
