// qbit-shell's Pi extension: the entry the package manifest names (unit a2, docs/build/phase6/00-plan.md section 2).
// It registers the settings store, the live state and the theme choice, then each later unit's `register(pi, deps)` in order.
// A unit that throws is caught, named once to the user (text from the catalog, unit e), and the others keep loading. Units talk through `deps` (store, bus)
// and never reach into each other. Zero model-facing bytes: nothing here touches the system prompt, tools or skills, and
// nothing is drawn unless Pi runs the full-screen TUI (ctx.mode === "tui").
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { homedir } from "node:os";
import { join } from "node:path";
import { bindLanguage, t, tm, type Msg } from "./i18n/t.ts";
import { createBus, type Bus } from "./state/bus.ts";
import { loadSettings, saveSettings, type Settings } from "./state/store.ts";
import { createAccent, type AccentArbiter } from "./ui/accent.ts";
import { chromeUnit, type ChromeData } from "./ui/chrome.ts";
import { railUnit } from "./ui/rail-unit.ts";
import type { HostStatus } from "./ui/rail-host.ts";
import type { Hook } from "./ui/editor.ts";
import { headerUnit } from "./ui/header.ts";
import { detectDepth } from "./ui/depth.ts";
import { resolveTheme, type ThemeChoice } from "./ui/theme.ts";

type Env = Record<string, string | undefined>;
export interface Deps {
  home: string; env: Env; bus: Bus;
  /** The one strong accent of the screen: the live rule, the banner and the card claim it here (unit a, rule 3). */
  accent: AccentArbiter;
  settings: { current: Settings; warn?: Msg; reload(): void; save(patch: Record<string, unknown>): ReturnType<typeof saveSettings> };
  /** Set at session start in the TUI; `/qbit:status` says which theme is active and why. */
  themeChoice?: ThemeChoice;
  /** The plain values the status bar and the rule row draw; set by the chrome unit (d1), whose slots units b1 and b2 fill. */
  chrome?: ChromeData;
  /** The rail host's state, for `/qbit:status` (unit b1): `unavailable` carries the reason. */
  rail?: { status(): HostStatus };
  /** Key and decoration hooks of the one editor class; units push theirs at registration and the chrome unit hands them to the editor. */
  editorHooks: Hook[];
}
export interface Unit { name: string; register(pi: ExtensionAPI, deps: Deps): void }

/** Register `units` in order. Returns the names of those that threw; their warnings go out once at the next session start. */
export function registerUnits(pi: ExtensionAPI, deps: Deps, units: readonly Unit[]): string[] {
  const failed: { unit: string; why: string }[] = [];
  for (const unit of units) {
    try {
      unit.register(pi, deps);
    } catch (error) {
      failed.push({ unit: unit.name, why: (error as Error)?.message ?? String(error) });
    }
  }
  let told = false;
  pi.on("session_start", (_event: unknown, ctx: ExtensionContext) => {
    if (told || !ctx.hasUI) return;
    told = true;
    for (const f of failed) ctx.ui.notify(t("shell.unitFailed", { unit: f.unit, why: f.why }), "warning");
  });
  return failed.map((f) => f.unit);
}

const stateUnit: Unit = {
  name: "state",
  register(pi, deps) {
    pi.on("session_start", (_event: unknown, ctx: ExtensionContext) => {
      deps.settings.reload();
      if (deps.settings.warn && ctx.hasUI) ctx.ui.notify(tm(deps.settings.warn), "warning");
      const piMode = ctx.mode === "tui" ? ctx.ui.theme.getColorMode() : undefined;
      deps.bus.publish({ language: deps.settings.current.language, depth: detectDepth(deps.env, piMode), width: process.stdout.columns || 80, mode: deps.settings.current.permissionMode });
    });
  },
};

const themeUnit: Unit = {
  name: "theme",
  register(pi, deps) {
    pi.on("session_start", (_event: unknown, ctx: ExtensionContext) => {
      if (ctx.mode !== "tui") return; // RPC, print and JSON modes draw nothing
      const choice = (deps.themeChoice = resolveTheme(deps.settings.current, pi.getSettings() as { theme?: string }));
      if (!choice.apply) return;
      const result = ctx.ui.setTheme(choice.name);
      if (!result.success) ctx.ui.notify(t("shell.unitFailed", { unit: "theme", why: result.error ?? "unknown" }), "warning");
    });
  },
};

/** One line per later unit when it exists (unit d1 is the status bar, the rule row and the editor, d2 the banner and the no-model screen, b1 the rail and the fold row; c, f and the others follow). */
const LATER_UNITS: readonly Unit[] = [chromeUnit, railUnit, headerUnit];

export function createShell(pi: ExtensionAPI, { home, env = process.env, units = LATER_UNITS }: { home: string; env?: Env; units?: readonly Unit[] }): Deps {
  const settings: Deps["settings"] = {
    current: loadSettings(home).settings,
    reload() { const r = loadSettings(home); settings.current = r.settings; settings.warn = r.warn; },
    save(patch) { const r = saveSettings(home, patch); if (r.ok) { settings.current = r.settings; deps.bus.publish({ language: r.settings.language, mode: r.settings.permissionMode }); } return r; },
  };
  const deps: Deps = { home, env, bus: createBus(), accent: createAccent(), settings, editorHooks: [] };
  bindLanguage(() => settings.current.language); // every t() reads the store at call time
  registerUnits(pi, deps, [stateUnit, themeUnit, ...units]);
  return deps;
}

/** Pi's own home is the launcher's QBIT_HOME (PI_CODING_AGENT_DIR); the shell's files live in it. */
export default function qbitShell(pi: ExtensionAPI): void {
  createShell(pi, { home: process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent"), env: process.env });
}
