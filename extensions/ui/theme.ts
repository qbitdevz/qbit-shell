// Which Pi theme the shell selects at start (unit a, rule 2): dark by default, light by the user's choice, and never over a theme
// the user's own Pi settings already name. The themes are themes/qbit-dark.json and qbit-light.json.
import type { Settings } from "../state/store.ts";

export interface ThemeChoice { name: "qbit-dark" | "qbit-light"; apply: boolean; why: string }

export function resolveTheme(settings: Pick<Settings, "theme">, piSettings: { theme?: string }): ThemeChoice {
  const name = settings.theme === "light" ? "qbit-light" : "qbit-dark";
  const why = settings.theme === "light" ? "chosen in qbit-shell.json (light)" : "default (dark)";
  if (piSettings.theme) return { name, apply: false, why: `your Pi settings name the theme "${piSettings.theme}"` };
  return { name, apply: true, why };
}
