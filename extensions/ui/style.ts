// Role to escape resolution by color depth (unit a1). Every SGR the chrome emits is built here from PALETTE.
import type { Depth } from "./depth.ts";
import { GRADIENT, PALETTE, SURFACES, type Token, type ThemeName } from "./palette.ts";

export type Role = Token;
export interface StyleOptions {
  bold?: boolean; underline?: boolean; depth?: Depth; theme?: ThemeName;
  /** Background token. Surface roles passed as `role` mean "fill with this surface" and take this as their text role. */
  bg?: Token; fg?: Token;
  /** Fill with this token and write the text in `role`, whatever `role` is: the primary chip is --bg on --accent. */
  on?: Token;
  /** Leave panel and raised unpainted (qbitShell.transparentChrome). */
  transparent?: boolean;
}

const RESET = "\x1b[0m";
const ESC = "\x1b[";
const DECOR = new Set<Token>(["line", "track"]);
const WORDS = /[\p{L}\p{N}]/u;
const rgb = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const cache = new Map<string, string>();

function fgCode(role: Token, depth: Depth, theme: ThemeName): string {
  const v = PALETTE[theme][role];
  if (depth === "truecolor") return `38;2;${rgb(v.hex).join(";")}`;
  if (depth === "256") return `38;5;${v.c256}`;
  return depth === "16" && v.c16 !== null ? String(v.c16) : "";
}
function bgCode(role: Token, depth: Depth, theme: ThemeName, transparent: boolean): string {
  if (depth === "16" || depth === "none" || (transparent && (role === "panel" || role === "raised"))) return "";
  const v = PALETTE[theme][role];
  return depth === "truecolor" ? `48;2;${rgb(v.hex).join(";")}` : `48;5;${v.c256}`;
}
function open(codes: (string | false | undefined)[]): string {
  const list = codes.filter(Boolean);
  return list.length ? `${ESC}${list.join(";")}m` : "";
}
/** Wrap text; any reset already inside it re-opens our style so nothing leaks to or from neighbours. */
function wrap(text: string, start: string): string {
  if (!start) return text;
  return `${start}${text.replace(/\x1b\[0?m/g, (m) => m + start)}${RESET}`;
}

export function style(role: Role, text: string, o: StyleOptions = {}): string {
  const depth = o.depth ?? "truecolor", theme = o.theme ?? "dark";
  const surface = SURFACES.includes(role);
  const fgRole = o.on ? role : surface ? (o.fg ?? "text") : role;
  const bgRole = o.on ?? (surface ? role : o.bg);
  if (DECOR.has(fgRole) && WORDS.test(text)) throw new Error(`style: --${fgRole} is decoration and cannot color text ("${text}")`);
  const key = [fgRole, bgRole, o.bold, o.underline, depth, theme, o.transparent].join("|");
  let start = cache.get(key);
  if (start === undefined) {
    start = open([o.bold && "1", o.underline && "4", depth !== "none" && fgCode(fgRole, depth, theme), bgRole && bgCode(bgRole, depth, theme, !!o.transparent)]);
    cache.set(key, start);
  }
  return wrap(text, start);
}

/** The accent gradient across the cells of `text`: 24 interpolated steps, three bands at 256, plain cyan at 16, none at none. */
/** `at` maps the text onto part of the gradient (0 to 1): a one-cell edge of the mark takes its own step. */
export function gradient(text: string, o: Pick<StyleOptions, "depth" | "theme" | "bold" | "bg" | "transparent"> & { at?: [number, number] } = {}): string {
  const depth = o.depth ?? "truecolor", theme = o.theme ?? "dark";
  const cells = [...text];
  if (depth === "none") return o.bold ? wrap(text, `${ESC}1m`) : text;
  const bg = o.bg && bgCode(o.bg, depth, theme, !!o.transparent);
  const g = GRADIENT[theme];
  const pick = (i: number): string => {
    const [lo, hi] = o.at ?? [0, 1], x = lo + (cells.length > 1 ? (i / (cells.length - 1)) * (hi - lo) : 0);
    if (depth === "256") return `38;5;${g.bands256[Math.min(2, Math.floor(x * 3))]}`;
    const s = Math.round(x * (g.steps - 1)) / (g.steps - 1) * 2, k = Math.min(1, Math.floor(s));
    const [a, b] = [rgb(g.stops[k]), rgb(g.stops[k + 1])];
    return `38;2;${a.map((c, j) => Math.round(c + (b[j] - c) * (s - k))).join(";")}`;
  };
  if (depth === "16") return wrap(text, open([o.bold && "1", String(g.c16)]));
  return cells.map((c, i) => wrap(c, open([o.bold && "1", pick(i), bg]))).join("");
}
