// Unit e tests E1-E13 (docs/build/phase6/unit-e-i18n.md): the catalog, t(), the voseo lint, the width rules and the literal-string scan.
// Components that draw the six states do not exist yet (units d, b, c); E10, E11 and E13's frames are carried by those units. Here the same
// guarantee is given per string: each Spanish string has a width rule for the region it is drawn in (44-column tier first).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync, mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { en } from "../../extensions/i18n/en.ts";
import { es } from "../../extensions/i18n/es.ts";
import { makeTranslator, t, tm, plural, tfit, when, diagnostics, resetDiagnostics } from "../../extensions/i18n/t.ts";
import { createShell } from "../../extensions/qbit-shell.ts";
import { SCHEMA, settingsPath } from "../../extensions/state/store.ts";
import { root, sandbox } from "../helpers/env.mjs";

const keys = Object.keys(en);
const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
const width = (s) => [...s].length;

test("E1 both catalogs have the same keys, no empty values", () => {
  const diff = [...keys.filter((k) => !(k in es)).map((k) => `missing in es: ${k}`), ...Object.keys(es).filter((k) => !(k in en)).map((k) => `missing in en: ${k}`)];
  assert.deepEqual(diff, []);
  for (const k of keys) assert.ok(en[k].trim() && es[k].trim(), k);
});

test("placeholder sets are the same in both languages for every key", () => {
  for (const k of keys) assert.equal(holes(es[k]), holes(en[k]), k);
});

// --- source scan over extensions/ (E2, E3, E4, E8) ---
const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith(".ts") ? [p] : []; });
const sources = walk(join(root, "extensions")).filter((p) => !/i18n[\\/](en|es|t)\.ts$/.test(p)).map((p) => ({ file: relative(root, p).replaceAll("\\", "/"), src: readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1") }));
/** The text of each argument of the call whose "(" is at `open`, split on top-level commas. */
function args(src, open) {
  const out = [];
  let depth = 0, from = open + 1, quote = "";
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (quote) { if (c === "\\") i++; else if (c === quote) quote = ""; continue; }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c) && --depth === 0) { out.push(src.slice(from, i).trim()); return out.filter(Boolean); }
    else if (c === "," && depth === 1) { out.push(src.slice(from, i).trim()); from = i + 1; }
  }
  throw new Error("unbalanced call");
}
const calls = (re) => sources.flatMap(({ file, src }) => [...src.matchAll(re)].map((m) => ({ file, name: m[1], args: args(src, m.index + m[0].length - 1) })));
const lit = (a) => /^["']([^"']*)["']$/.exec(a ?? "")?.[1];

test("E2 every key used through t(), tk() and tm-style { key: tk() } exists; params at the call site match the placeholders", () => {
  // Only files that import the catalog's t(): palette.ts has its own local `t` for color tokens.
  const used = calls(/(?<![\w.$])(t|tk)\(/g).filter((c) => /from "[^"]*i18n\/t\.ts"/.test(sources.find((s) => s.file === c.file).src));
  assert.ok(used.length >= 3, "the scan found the shell's own calls");
  for (const c of used) {
    const key = lit(c.args[0]);
    assert.ok(key, `${c.file}: ${c.name}() takes a literal key, got ${c.args[0]}`);
    assert.ok(key in en, `${c.file}: unknown key ${key}`);
    const given = c.args[1]?.startsWith("{") ? [...c.args[1].slice(1, -1).matchAll(/(?:^|,)\s*(\w+)\s*(?::|(?=,|$))/g)].map((m) => m[1]).sort().join(",") : undefined;
    if (c.name === "t") assert.equal(given ?? "", holes(en[key]), `${c.file}: params of t("${key}")`);
  }
});

test("E3 unused keys are reported (warning until the end of the phase, then a failure)", (ctx) => {
  const text = sources.map((s) => s.src).join("\n");
  const unused = keys.filter((k) => !text.includes(`"${k}"`));
  ctx.diagnostic(`${unused.length} of ${keys.length} keys are not used yet (later units use them)`);
});

test("E8 nothing reaches the screen as a literal: UI calls and descriptions take t(), tm() or tfit() results", () => {
  const sinks = calls(/\.(notify|setStatus|setWidget|setTitle|setHeader|setFooter|confirm|select|input|editor)\(/g);
  for (const c of sinks) for (const a of c.args.slice(0, c.name === "setStatus" || c.name === "setWidget" ? 2 : 1)) {
    if (c.name === "setStatus" && a === c.args[0]) continue; // the status key is an id, not text
    if (c.name === "setWidget" && a === c.args[0]) continue;
    // components, factories and a title built by the code that reads the catalog (state-machine.ts) only need to not be a string literal
    if (["setTitle", "setWidget", "setFooter", "setHeader"].includes(c.name)) { assert.doesNotMatch(a, /^["'`]/, `${c.file}: ${c.name}(${a}) is a literal`); continue; }
    assert.match(a, /^(t|tm|tfit)\(/, `${c.file}: ${c.name}(${a}) shows text that is not from the catalog`);
  }
  for (const { file, src } of sources) assert.deepEqual([...src.matchAll(/\b(description|label|placeholder|hint)\s*:\s*["'`][^"'`]{2,}/g)].map((m) => m[0]), [], `${file}: a literal where the catalog is needed`);
});

test("E5 plural: one for 1, other for 0 and 2, both languages", () => {
  for (const [n, want] of [[0, "other"], [1, "one"], [2, "other"]]) assert.equal(plural(n, { one: "one", other: "other" }), want);
  assert.equal(makeTranslator({ en, es }, () => "es").t("word.job.one"), "trabajo");
  assert.equal(makeTranslator({ en, es }, () => "en").t("word.job.other"), "jobs");
});

// --- Spanish copy lint ---
test("E6 voseo: no tuteo forms and no tú; the second-person imperatives of the deck are voseo", () => {
  const deny = /\b(puedes|quieres|tienes|elige|escribe|cuenta|pulsa|haz|conecta|elige|contesta|responde|aprieta|pregunta tú|tú)\b/iu;
  for (const k of keys) assert.ok(!deny.test(es[k]), `${k}: ${es[k]}`);
  for (const [k, word] of [["prompt.idle", "contá"], ["prompt.idle", "querés"], ["prompt.waiting", "respondé"], ["prompt.waiting", "escribí"], ["prompt.error", "apretá"], ["nomodel.step1", "conectá"], ["nomodel.step2", "elegí"], ["rail.usage.nomodel", "conectá"], ["worker.prompt", "escribile"]]) assert.ok(es[k].includes(word), `${k} should say ${word}: ${es[k]}`);
  assert.ok(es["card.key.s"].includes("sesión"), "the s chip keeps a Spanish mnemonic");
  assert.equal(es["card.title.asks"], "bit0 pregunta");
  assert.equal(es["state.waiting"], "esperando tu OK");
});

test("E7 no escape, tab, newline, wide or emoji character in any value; key names stay the same in both languages", () => {
  const bad = /[\x00-\x1f\x7f]|[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹯＀-｠]|[\u{1f300}-\u{1faff}☀-➿]/u;
  for (const lang of [en, es]) for (const k of keys) assert.ok(!bad.test(lang[k]), `${k}: ${JSON.stringify(lang[k])}`);
  for (const k of ["hint.idle", "hint.rule", "worker.keys", "worker.keys.phone", "fold.full"]) for (const chunk of en[k].match(/\b(alt\+\w|esc|tab|\{panelKey\})\b|\{panelKey\}/g) ?? []) assert.ok(es[k].includes(chunk), `${k} keeps ${chunk}`);
  for (const k of ["fold.phone", "fold.short", "fold.full"]) assert.match(es[k], /\{done\}\/\{total\}/);
  assert.equal(es["mode.yolo"], "YOLO");
});

test("catalog size caps: each file under 24 KiB", () => {
  for (const f of ["en.ts", "es.ts"]) assert.ok(statSync(join(root, "extensions/i18n", f)).size < 24 * 1024, f);
});

// --- t() behavior (E9, E12) ---
test("t() interpolates, counts a missing param, and reads the language at call time", () => {
  let lang = "es";
  const T = makeTranslator({ en, es }, () => lang);
  assert.equal(T.t("state.working", { t: "0:42" }), "trabajando 0:42");
  lang = "en";
  assert.equal(T.t("state.working", { t: "0:42" }), "working 0:42");
  assert.equal(T.t("state.working", {}), "working ");
  assert.deepEqual(T.diagnostics().missingParams, ["state.working:t"]);
  lang = "fr";
  assert.equal(T.t("state.ready"), "listo", "an unknown language is Spanish, the default whatever the system locale");
});

test("E12 a key missing in es falls back to English once and is reported, without throwing", () => {
  const partial = { ...es };
  delete partial["state.ready"];
  const T = makeTranslator({ en, es: partial }, () => "es");
  assert.equal(T.t("state.ready"), "ready");
  T.t("state.ready");
  assert.deepEqual(T.diagnostics().fallbacks, ["state.ready"]);
  assert.equal(T.t("no.such.key"), "no.such.key");
});

test("tm() renders a {key, params} message in the active or a named language", () => {
  assert.equal(tm({ key: "settings.warn.ignored", params: { keys: "language" } }, "en"), "qbit-shell.json: ignored invalid value for language");
  assert.match(tm({ key: "settings.warn.notJson" }, "es"), /no es un JSON válido/);
});

test("when(): same-format time in both languages, words from the catalog, weekday and month from Intl", () => {
  const now = new Date("2026-11-27T10:00:00Z");
  const at = (iso, lang) => when(new Date(iso), { now, lang, timeZone: "UTC" });
  assert.equal(at("2026-11-26T18:20:00Z", "es"), "ayer 18:20");
  assert.equal(at("2026-11-26T18:20:00Z", "en"), "yesterday 18:20");
  assert.equal(at("2026-11-24T14:02:00Z", "es"), "mar 14:02");
  assert.equal(at("2026-11-24T14:02:00Z", "en"), "Tue 14:02");
  assert.equal(at("2026-11-27T09:05:00Z", "es"), "hoy 09:05");
  assert.equal(at("2026-11-02T09:05:00Z", "es"), "2 nov 09:05");
  assert.equal(at("2026-11-02T09:05:00Z", "en"), "Nov 2 09:05");
});

test("E9 switching the language setting changes the next string without a restart; Spanish is the default", () => {
  const h = join(sandbox().base, "agent");
  mkdirSync(h, { recursive: true });
  const pi = { on() {}, getSettings: () => ({}) };
  const deps = createShell(pi, { home: h, env: {} });
  assert.equal(t("state.ready"), "listo");
  writeFileSync(settingsPath(h), JSON.stringify({ schema: SCHEMA, language: "en" }));
  deps.settings.reload();
  assert.equal(t("state.ready"), "ready");
  writeFileSync(settingsPath(h), JSON.stringify({ schema: SCHEMA, language: "es" }));
  deps.settings.reload();
  assert.equal(t("state.ready"), "listo");
  assert.deepEqual(diagnostics(), { fallbacks: [], missingParams: [] });
  resetDiagnostics();
});

// --- width rules (E10, E13): every key has a rule for the region it is drawn in; both languages must obey it ---
const SAMPLE = { t: "12:34", n: "9", done: "2", total: "5", w: "1", j: "1", files: "4", added: "+67", removed: "−4", model: "claude-sonnet-5-5", unit: "doctor", why: "boom", panelKey: "alt+p", mode: "Normal", schema: "qbit-shell.settings/v1", keys: "language, vim" };
const fill = (s, lang) => s.replace(/\{(\w+)\}/g, (_, p) => ({ workersWord: lang["word.worker.other"], jobsWord: lang["word.job.other"], filesWord: lang["word.file.other"] })[p] ?? SAMPLE[p] ?? `<${p}>`);
const WRAP = (inner, lines) => ({ inner, lines });
// [pattern, max cells on one line | { inner, lines } for text that wraps]. Phone tier: 44 columns; narrow tier: 80; wide: 150.
const RULES = [
  [/^tagline$/, 66], [/^tagline\.phone[12]$/, 41], [/^recent(\.none)?$/, 40],
  [/^hint\.idle$/, 43], [/^hint\.panel$/, 12], [/^hint\.rule$/, 60],
  [/^state\./, 25],
  [/^prompt\..*\.phone$/, 41], [/^prompt\./, 77],
  [/^rail\.(tasks|workers|jobs|changes|usage)$/, 14], [/^rail\.[a-z]+\.empty$/, 36], [/^rail\.usage\.nomodel$/, 36],
  [/^rail\.(done|finished|running)$/, 20], [/^rail\.changes\.count$/, 22],
  [/^usage\.resets$/, 18], [/^usage\.(turn|cache)$/, 12],
  [/^fold\.phone$/, 19], [/^fold\.short$/, 56], [/^fold\.full$/, 100],
  [/^rail\.(task\.|more$)/, 38], [/^panel\.desc$/, 60], [/^panel\.(keys|diff\.keys|diff\.(large|empty|failed))$/, 38],
  [/^word\./, 12],
  [/^card\.title\./, 20], [/^card\.label\./, 10], [/^card\.mode$/, 14], [/^card\.row\./, 8], [/^card\.note\./, 40], [/^card\.key\./, 33],
  [/^card\.error\.login$/, WRAP(36, 4)], [/^card\.error\.title\./, 20],
  [/^nomodel\.title$/, 24], [/^nomodel\.label$/, 12], [/^nomodel\.body$/, 68], [/^nomodel\.step[12]$/, 65],
  [/^worker\.(brief|returns)$/, 8], [/^worker\.title$/, 12], [/^worker\.keys$/, 40], [/^worker\.keys\.phone$/, 14], [/^worker\.prompt\.phone$/, 41], [/^worker\.prompt$/, 77],
  [/^mode\./, 6], [/^cmd\.palette\.title$/, 30], [/^cmd\.group\./, 20], [/^when\./, 10],
  [/^(shell\.unitFailed|settings\.warn\.|resume\.)/, WRAP(60, 3)],
];
const wrapLines = (s, inner) => { let n = 1, cur = 0; for (const w of s.split(" ")) { if (width(w) > inner) return Infinity; if (cur && cur + 1 + width(w) > inner) { n++; cur = width(w); } else cur += (cur ? 1 : 0) + width(w); } return n; };

test("E10 every string has a width rule and both languages obey it (phone tier 44 columns first)", () => {
  const used = new Set();
  for (const k of keys) {
    const rule = RULES.find(([re]) => re.test(k));
    assert.ok(rule, `no width rule for ${k}`);
    used.add(rule[0]);
    for (const [name, lang] of [["es", es], ["en", en]]) {
      const text = fill(lang[k], lang);
      if (typeof rule[1] === "number") assert.ok(width(text) <= rule[1], `${name} ${k}: ${width(text)} > ${rule[1]}: ${text}`);
      else assert.ok(wrapLines(text, rule[1].inner) <= rule[1].lines, `${name} ${k} does not wrap into ${rule[1].lines} lines of ${rule[1].inner}: ${text}`);
    }
  }
  assert.deepEqual(RULES.filter(([re]) => !used.has(re)).map(([re]) => String(re)), [], "a rule that matches no key is stale");
});

test("E10 the card's chip lines fit the 40-cell phone box: y, s with n, tab, and the error card's l, r, m", () => {
  for (const lang of [es, en]) {
    assert.ok(width(`s  ${lang["card.key.s"]}   n  ${lang["card.key.n"]}`) <= 38);
    assert.ok(width(`y  ${lang["card.key.y"]}`) <= 38 && width(`tab  ${lang["card.key.tab"]}`) <= 38);
    assert.ok(width(`l  ${lang["card.key.login"]}   r  ${lang["card.key.retry"]}`) <= 38 && width(`m  ${lang["card.key.model"]}`) <= 38);
    assert.ok(width(`${lang["card.title.asks"]}`) + 2 + width(fill(lang["card.mode"], lang)) + 6 <= 44, "title and mode fit one border row");
  }
});

test("E10 the rule row at 44 columns: each state word with the right-hand segment the artboard draws beside it", () => {
  for (const lang of [es, en]) {
    const row = (word, right) => width(`─ ◆ ${fill(lang[word], lang)} ─ ${right} ─`);
    assert.ok(row("state.working", fill(lang["fold.phone"], lang)) <= 44, "working shows the full phone fold");
    for (const word of ["state.waiting", "state.stopped", "state.ready"]) assert.ok(row(word, "5/6 · 4a") <= 44, word);
  }
});

test("E13 tfit picks the longest form that fits: fold.full, fold.short, fold.phone at 139, 80 and 59 columns", () => {
  const forms = ["fold.full", "fold.short", "fold.phone"];
  for (const [name, lang, T] of [["es", es, makeTranslator({ en, es }, () => "es")], ["en", en, makeTranslator({ en, es }, () => "en")]]) {
    const params = { done: 2, total: 5, w: 1, j: 1, files: 4, added: "+67", removed: "−4", panelKey: "alt+p", workersWord: lang["word.worker.one"], jobsWord: lang["word.job.one"], filesWord: lang["word.file.other"] };
    const at = (max) => T.tfit(forms, params, max);
    assert.ok(width(at(80 - 23)) <= 80 - 23, `${name} at 80 columns`);
    assert.equal(at(200), T.t("fold.full", params));
    assert.equal(at(12), [...T.t("fold.phone", params)].slice(0, 11).join("") + "…", `${name}: last resort is a cut with …`);
    assert.equal(at(44 - 24), T.t("fold.phone", params), `${name}: the phone form at 44 columns`);
    assert.notEqual(at(60 - 23), T.t("fold.full", params), `${name}: the long form does not fit at 60 columns`);
  }
  assert.equal(tfit(["fold.phone"], { done: 1, total: 2, w: 0, j: 0, files: 0 }, 40), tm({ key: "fold.phone", params: { done: 1, total: 2, w: 0, j: 0, files: 0 } }));
});
