// qbit-shell terminal tokens: the single place where color values live (unit a1, docs/build/phase6/unit-a-theme.md).
// Derived data of design/system.md; test/tui/palette.test.mjs parses that file and fails if the two drift.
// The role-to-style idea follows gentle-shell's lib/gauge-theme.ts (MIT, see THIRD_PARTY_NOTICES.md); no code or palette is taken.

export type ThemeName = "dark" | "light";
export type Token = "bg" | "panel" | "raised" | "line" | "track" | "text" | "muted" | "accent" | "info" | "ok" | "warn" | "err";
/** hex: truecolor; c256: xterm index; c16: SGR foreground code, or null when the role has no 16-color form (surfaces become a rule). */
export interface TokenValue { hex: string; c256: number; c16: number | null; origin: "brand" | "derived" | "proposed" }
export interface Gradient { stops: [string, string, string]; steps: number; bands256: [number, number, number]; c16: number }

export const TOKENS: readonly Token[] = ["bg", "panel", "raised", "line", "track", "text", "muted", "accent", "info", "ok", "warn", "err"];
export const SURFACES: readonly Token[] = ["bg", "panel", "raised"];

const t = (hex: string, c256: number, c16: number | null, origin: TokenValue["origin"]): TokenValue => ({ hex, c256, c16, origin });

export const PALETTE: Record<ThemeName, Record<Token, TokenValue>> = {
  dark: {
    bg: t("#04070d", 232, null, "brand"), panel: t("#0b121b", 234, null, "brand"), raised: t("#101b28", 235, null, "brand"),
    line: t("#16222f", 238, 90, "brand"), track: t("#2a3a4d", 240, 90, "derived"),
    text: t("#e8f2ff", 255, 39, "brand"), muted: t("#8da2b8", 109, 90, "brand"),
    accent: t("#35e0ff", 81, 96, "brand"), info: t("#2d7fff", 33, 94, "brand"), ok: t("#3dff8b", 84, 32, "brand"),
    warn: t("#ffc857", 221, 33, "proposed"), err: t("#ff6b6b", 203, 31, "proposed"),
  },
  light: {
    bg: t("#f4f8fc", 255, null, "brand"), panel: t("#e9f0f7", 254, null, "brand"), raised: t("#ffffff", 231, null, "brand"),
    line: t("#d6e0ea", 252, 90, "brand"), track: t("#b8c6d4", 250, 90, "derived"),
    text: t("#0b1521", 233, 39, "brand"), muted: t("#4f6275", 60, 90, "brand"),
    accent: t("#1a62d1", 26, 36, "derived"), info: t("#1a62d1", 26, 34, "derived"), ok: t("#0b7a45", 22, 32, "derived"),
    warn: t("#8a5a00", 94, 33, "proposed"), err: t("#c62828", 124, 31, "proposed"),
  },
};

export const GRADIENT: Record<ThemeName, Gradient> = {
  dark: { stops: ["#2d7fff", "#35e0ff", "#3dff8b"], steps: 24, bands256: [33, 81, 84], c16: 96 },
  light: { stops: ["#1a62d1", "#0a6f8a", "#0b7a45"], steps: 24, bands256: [26, 30, 22], c16: 36 },
};
