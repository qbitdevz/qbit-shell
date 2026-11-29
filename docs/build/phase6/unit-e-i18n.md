# Unit e: one string catalog, Spanish (voseo) first, English as an option

Part of `00-plan.md`. Spec chain: P2; `docs/decisions.md` S6.2 ("Español con voseo desde la primera versión"; English is an option in settings).
Builds on unit a2 (settings store). Port: none of gentle-shell's strings; only the idea of a typed key table (`assets/design-canvas/canvas-i18n.js`, structure only).

## Rule

1. **Every string the user can read lives in the catalog**: chrome labels, state words, card text, command output, notices, errors, palette labels, help. No literal
   user-facing text in any other file. A test fails on a user-facing literal (below).
2. **Spanish is the source language of the copy, English is complete.** Keys are the same in both; a key missing in either fails a test. The default is `es` regardless of the
   system locale (S6.2). The setting is `language` in `qbit-shell.json`, changed by `/qbit:language es|en`.
3. **Voseo, not tuteo.** Second person is `vos` forms: `contá`, `elegí`, `escribí`, `apretá`, `podés`, `querés`, `tenés`. A test lints the Spanish values for tuteo forms (a short deny list:
   `puedes`, `quieres`, `tienes`, `elige`, `escribe`, `cuenta` as imperative, `pulsa`, `haz`) and for `tú`.
4. **The model's text is not translated.** The core, the rules and everything the model reads stay English (qbit-ai is English). Only what the user reads in the shell changes
   language. Pi's own dialogs and `/settings` stay English (gap 15).
5. **Keys are not translated.** `y`, `s`, `n`, `tab`, `esc`, `alt+p`, `alt+k` are the same in both languages (muscle memory and the help text stay valid when the language changes).
   In Spanish the `s` chip reads `sesión` (allow for this session), so the letter keeps a Spanish mnemonic as well.

## Trigger

- Any component calls `t(key, params?)`; the active language is read from the store at call time (not cached in strings), and `/qbit:language` publishes a new revision so
  every component re-renders. A language change takes effect without restart.
- Lazy loading: both catalogs are small (below) and loaded at start.

## Effect

- `extensions/i18n/en.ts` and `es.ts` each export a `const` object typed by one `Keys` type in `t.ts`; `t(key, params)` interpolates `{name}` placeholders and calls plural functions
  (`plural(n, {one, other})` for Spanish and English: both have one/other). A missing key in a language falls back to English once and records a `console`-free diagnostic in
  `/qbit:status`. Params that are missing render as an empty string and are counted as a failure by the tests.
- Lengths: the catalog stores the full text and the short forms the layout needs as separate keys (`*.short`, `*.phone`), never as truncation of the long one, so the Spanish
  text is chosen, not cut. Truncation with `…` is still the layout's last resort (`design/system.md`, "Spacing and layout").
- Numbers and dates: `1,84`-style decimal comma in Spanish? **No.** The chrome shows `$1.84`, `38%`, `0:42`, `1:12` the same in both languages: they are fixed-format
  telemetry in a monospace grid, and the artboard shows them that way. Dates in recent sessions use `Intl.DateTimeFormat` with the active language (`ayer 18:20`, `mar 14:02`; `yesterday 18:20`,
  `Tue 14:02`) through a catalog helper, not a literal.

### The copy deck (keys the first units need; the full list is built with the units)

Key names are dotted, lowercase. Spanish voseo first. Columns show the English that the artboard shows (the golden fixtures use `en`).

| Key | es | en (artboard) |
|---|---|---|
| `tagline` | software, agentes y automatización, con tu OK | software, agents and automation, with your OK |
| `tagline.phone1` / `.phone2` | software, agentes, automatización / hecho a tu medida, con tu OK | software, agents, automation / built to fit, with your OK |
| `recent` | sesiones recientes | recent sessions |
| `hint.idle` | / comandos  alt+p panel  alt+a workers | / commands  alt+p panel  alt+a workers |
| `state.ready` | listo | ready |
| `state.working` | trabajando {t} | working {t} |
| `state.waiting` | esperando tu OK | waiting for your OK |
| `state.stopped` | detenido | stopped |
| `state.nomodel` | sin modelo | no model |
| `prompt.idle` | contá qué querés hacer, o / para ver comandos | describe what you want, or / for commands |
| `prompt.idle.phone` | contá la tarea, o / para comandos | describe the task, or / for commands |
| `prompt.working` | escribí para encolar un mensaje; se lee después de este paso | type to queue a message; it is read after this step |
| `prompt.working.phone` | escribí para encolar un mensaje | type to queue a message |
| `prompt.waiting` | respondé arriba con y, s o n, o escribí qué cambiar | answer above with y, s or n, or type what to change |
| `prompt.waiting.phone` | respondé arriba, o escribí un cambio | answer above, or type a change |
| `prompt.error` | /login y apretá enter para seguir con la tarea | /login, then press enter to continue the task |
| `prompt.nomodel` | /login para conectar un modelo, después /model | /login to connect a model, then /model |
| `rail.tasks` / `.workers` / `.jobs` / `.changes` / `.usage` | tareas / workers / trabajos / cambios / uso | tasks / workers / jobs / changes / usage |
| `rail.tasks.empty` | todavía no hay tareas | no tasks yet |
| `rail.changes.empty` | limpio | clean |
| `rail.done` | {n} hechas | {n} done |
| `rail.running` | {n} en curso | {n} running |
| `rail.usage.nomodel` | conectá un modelo para ver el uso | connect a model to see usage |
| `usage.resets` | renueva en {t} | resets {t} |
| `usage.turn` / `usage.cache` | turno / caché | turn / cache hit |
| `fold.full` | {done}/{total} tareas · {w} {workersWord} · {j} {jobsWord} · {files} archivos {added} {removed} · alt+p panel | {done}/{total} tasks · {w} worker · {j} job · {files} files {added} {removed} · alt+p panel |
| `fold.phone` | {done}/{total} · {w}w · {j}t · {files}a | {done}/{total} · {w}w · {j}j · {files}f |
| `card.title.asks` | bit0 pregunta | bit0 asks |
| `card.row.run` / `why` / `goes` / `size` | ejecutar / motivo / destino / tamaño | run / why / goes / size |
| `card.note.normal` | el modo Normal pregunta antes de un push | Normal mode asks before a push |
| `card.key.y` / `.s` / `.n` / `.tab` | permitir una vez / permitir en la sesión / denegar / decir qué cambiar | allow once / allow this session / deny / say what to change |
| `card.error.title.login` | sesión vencida | login expired |
| `card.error.login` | {model} respondió 401: venció la sesión. No se perdió nada: {files} archivos cambiados, {done} de {total} tareas hechas. | {model} answered 401: the login expired. Nothing was lost: {files} files changed, {done} of {total} tasks done. |
| `card.key.login` / `.retry` / `.model` | /login / reintentar / otro modelo | /login / retry / other model |
| `nomodel.title` | sin modelo configurado | no model configured |
| `nomodel.label` | primera vez | first run |
| `nomodel.body` | qbit-shell necesita un modelo para trabajar. Dos pasos, una sola vez: | qbit-shell needs a model before it can work. Two steps, once: |
| `nomodel.step1` | /login conectá un proveedor o un modelo local | /login connect a provider or a local model |
| `nomodel.step2` | /model elegí el modelo a usar | /model choose the model to use |
| `worker.brief` / `worker.returns` | encargo / devuelve | brief / returns |
| `worker.keys` | s detener · m mensaje · esc volver | s stop · m message · esc back |
| `mode.normal` / `.auto` / `.yolo` | Normal / Auto / YOLO | Normal / Auto / YOLO |
| `cmd.palette.title` | comandos de qbit | qbit commands |
| `cmd.group.session` / `.config` / `.diagnostics` | Sesión / Configuración / Diagnóstico | Session / Configuration / Diagnostics |
| `shell.unitFailed` | no se pudo cargar {unit}; el resto sigue funcionando | could not load {unit}; the rest keeps working |

Brand note for the owner: `bit0 asks` is the artboard's English title and a brand voice phrase; the Spanish `bit0 pregunta` is a copy choice, listed in the owner's read-through. The wordmark
`qbit-shell`, the tagline's brand words and `bit0` are proper names and are not translated.

## Data it needs

| Data | Source | Today |
|---|---|---|
| Language setting | `qbit-shell.json` (unit a2) | yes |
| Number and date formatting | `Intl` in Node | yes |
| Spanish copy for the six states | this table; the artboards are English only | gap 11: the owner reads it before release |

## Tests (written first)

`test/tui/i18n.test.mjs`: E1 both catalogs have identical key sets (diff printed); E2 every key used in the code via `t("...")` exists (static scan of `extensions/` for `t(` with a literal
key; dynamic keys must go through `tk()` which is listed); E3 no catalog key is unused (warn, not fail, until the end of the phase, then fail); E4 every `{param}` in a string is supplied by every call
site's type (checked by a TypeScript type test over `Keys`); E5 plural helper for 0, 1, 2 in both languages; E6 voseo lint over every `es` value (deny list above) and a positive check that the second-person
imperatives in the deck are voseo; E7 no `es` or `en` value contains a raw `\x1b`, tab, or double-width emoji (chrome grid safety); E8 a literal-string scan: calls to `ui.notify`, `setStatus`, `setWidget` with
a string array, `setTitle`, card builders and command descriptions must receive `t(...)` results (an AST scan with the TypeScript compiler API, allowlist for log-only strings); E9 switching `language` in the store
changes the next render of a fixture frame without restart; E10 the Spanish fixtures of the six states at 150, 80 and 44 columns do not overflow any region, and the structural cells (glyphs, gauges, numbers,
chip letters) are at the same coordinates as in English; E11 `en` frames equal the goldens (this is the artboard test of unit a2 run through `t`); E12 a missing key in `es` falls back to `en` and is reported by `/qbit:status`
without throwing; E13 keys with a `.short` or `.phone` variant are used by the tier that needs them (tier selection is in the layout, tested with the fold row at 139 and 59 columns).

## Byte and size budget

Model-facing bytes: 0. Catalog: about 250 keys at the end of the phase; each file stays under 24 KiB (a test caps it; the table above is the first 60 keys). Code: `t.ts` under 90 lines, `es.ts` and
`en.ts` about 160 lines each, tests 160: total 570, under the unit limit. Memory: both catalogs loaded, under 100 KiB.

## Known limits

- Spanish is voseo (Rioplatense). Other regional forms are not offered; the setting has `es` and `en` only.
- Pi's own UI and error messages from providers stay in the language they arrive in. A provider's error text shown in a card is passed through verbatim after the localized frame.
- Strings assembled from model output (task names, file names, commit titles) are data, not copy, and are never translated.
- The Spanish text is longer than English by about 15 percent; the layout prefers the `.short` keys at the narrow tier, and a string that still does not fit is cut with `…`. The 44-column tier
  is the likely place for a cut and is where the owner should look.
- Right-to-left scripts and wide characters in copy are not supported (the grid assumes one cell per glyph).
