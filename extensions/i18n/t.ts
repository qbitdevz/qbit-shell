// t(): the one door to every string the user reads (unit e). The language is read from the settings store at call time (`bindLanguage`), so
// /qbit:language takes effect on the next render. Anything that is not "en" is Spanish, the default whatever the system locale (S6.2). A key
// missing in a language falls back to English once and is recorded for /qbit:status; a missing {param} renders empty and is recorded too.
// Never throws. The model's text is not translated, and neither are data (task names, file names, commit titles).
import { en, type Key } from "./en.ts";
import { es } from "./es.ts";

export type { Key };
export type Lang = "es" | "en";
type Names<S extends string> = S extends `${string}{${infer P}}${infer R}` ? P | Names<R> : never;
export type Params<K extends Key> = Record<Names<(typeof en)[K]>, string | number>;
type Args<K extends Key> = [Names<(typeof en)[K]>] extends [never] ? [] : [params: Params<K>];
/** A message kept as data (a key and its params) until it is shown, so the language is chosen at display time. */
export type Msg = { [K in Key]: { key: K; params?: Partial<Params<K>> } }[Key];
type Catalogs = { en: Readonly<Record<Key, string>>; es: Readonly<Record<string, string | undefined>> };
type Loose = Record<string, string | number | undefined>;

/** Marks a key used dynamically so the scan in test/tui/i18n.test.mjs sees it: `tk("mode.yolo")`. */
export const tk = <K extends Key>(key: K): K => key;
export const plural = <T>(n: number, forms: { one: T; other: T }): T => (n === 1 ? forms.one : forms.other);
const width = (s: string): number => [...s].length;

export function makeTranslator(cats: Catalogs, language: () => string) {
  const fallbacks = new Set<string>(), missing = new Set<string>();
  const lang = (l: string = language()): Lang => (l === "en" ? "en" : "es");
  function t(key: Key, params: Loose = {}, l?: string): string {
    let text = (cats[lang(l)] as Record<string, string | undefined>)[key];
    if (text === undefined) {
      text = (cats.en as Record<string, string | undefined>)[key];
      if (text === undefined) return key;
      fallbacks.add(key);
    }
    return text.replace(/\{(\w+)\}/g, (_, name: string) => {
      if (params[name] === undefined) { missing.add(`${key}:${name}`); return ""; }
      return String(params[name]);
    });
  }
  const tm = (msg: Msg, l?: string): string => t(msg.key, msg.params as Loose, l);
  /** The first form that fits `max` cells; when none does, the last one cut with "…" (the layout's last resort). */
  function tfit(forms: readonly Key[], params: Loose, max: number): string {
    const texts = forms.map((k) => t(k, params));
    return texts.find((s) => width(s) <= max) ?? `${[...texts[texts.length - 1]].slice(0, Math.max(0, max - 1)).join("")}…`;
  }
  /** "yesterday 18:20", "Tue 14:02", "Nov 2 09:05": words from the catalog, weekday and month from Intl, the clock always 24-hour. */
  function when(date: Date, o: { now?: Date; lang?: string; timeZone?: string } = {}): string {
    const l = lang(o.lang), tz = o.timeZone, locale = l === "en" ? "en-US" : "es-AR";
    const fmt = (loc: string, opts: Intl.DateTimeFormatOptions, d = date) => new Intl.DateTimeFormat(loc, { timeZone: tz, ...opts }).format(d).replace(/\.$/, "");
    const day = (d: Date) => Date.parse(fmt("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }, d));
    const ago = Math.round((day(o.now ?? new Date()) - day(date)) / 864e5);
    const clock = fmt("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    const head = ago === 0 ? t("when.today", {}, l) : ago === 1 ? t("when.yesterday", {}, l) : ago > 1 && ago < 7 ? fmt(locale, { weekday: "short" }) : fmt(locale, { day: "numeric", month: "short" });
    return `${head} ${clock}`;
  }
  return { t, tm, tfit, when, diagnostics: () => ({ fallbacks: [...fallbacks].sort(), missingParams: [...missing].sort() }), resetDiagnostics: () => { fallbacks.clear(); missing.clear(); } };
}

let source: () => string = () => "es";
/** The shell binds the settings store here once (createShell). */
export const bindLanguage = (fn: () => string): void => { source = fn; };
const shared = makeTranslator({ en, es }, () => source());

/** `t(key, params?)`: the string in the active language. `params` is required exactly when the English text has {placeholders}. */
export const t = <K extends Key>(key: K, ...[params]: Args<K>): string => shared.t(key, params as Loose | undefined);
export const tm: (msg: Msg, lang?: string) => string = shared.tm;
export const tfit = (forms: readonly Key[], params: Loose, max: number): string => shared.tfit(forms, params, max);
export const when: (date: Date, o?: { now?: Date; lang?: string; timeZone?: string }) => string = shared.when;
export const diagnostics = shared.diagnostics;
export const resetDiagnostics = shared.resetDiagnostics;
