# Unit f: the `/qbit:*` commands and the palette

Part of `00-plan.md`. Spec chain: P3 ("/qbit:* palette", "stats"); D45 scope item 3 ("`/qbit:*` commands and control: palette, permission modes, model profiles with fallbacks, prompt history and Vim, stats, messages between sessions").
Two parts, two commits: **f1** the catalog, the palette, and the commands `status`, `doctor`, `panel`, `language`, `theme`, `commands`; **f2** `usage` and `stats`. The commands `mode` (unit g), `profiles` (h), `history` and `vim` (i) and `send` and `inbox` (j) are registered by their own units
and appear in this palette because the catalog already names them. Builds on a, e, b. Port: `lib/command-palette.ts`, `lib/command-palette-catalog.ts`, `lib/keymaps.ts`, `lib/keymaps-customize.ts` (f1); `lib/stats-collector.ts`, `lib/stats-view.ts`, `lib/shell-stats.ts`,
`extensions/history/session-scan.ts` (f2). Plan section 6 has the exact take and leave.

## Rule

1. **One namespace, `qbit:`.** Every command the shell registers is `qbit:<name>`; no command is registered without a catalog entry, no catalog entry names a command that is not registered (the palette lists only what exists now; unbuilt commands are absent, not greyed).
2. **The palette is curated, not a dump.** Grouped as Session, Configuration, Diagnostics (and a small Pi group of built-ins the shell can only point at), each entry a catalog label (unit e), the key bound to it when any, and a one-line description. It is also reachable by typing `/qbit:` in the editor (Pi's own completion lists the same commands).
3. **Commands do one thing and say it in one card or one line.** No command starts a model turn, writes outside the shell's own files, or prints a stack trace. A failing command reports the cause in words and its remedy, exit-code style (`/qbit:doctor`) is inside the text.
4. **Output is data first**: each command builds a plain result object (a table of rows) and then a view renders it as a card (short results) or a scrollable panel (long ones). Tests assert on the object; the golden assert on the view.
5. **Honest about scope today.** `status` shows only what the shell knows; `doctor` is the same report as `qbit doctor` (Phase 2 unit c); `usage` and `stats` show only what the sessions recorded (unpriced and subscription-login turns say so).
6. **Headless-safe.** Commands registered through `registerCommand` also work in RPC mode (output through `notify`); the palette needs `tui` mode and is not registered otherwise.

## Trigger

- `/qbit:<name> [args]` typed, or run from the palette. `alt+k` opens the palette (S7.8: on Windows and WSL the same key; `alt+k` is not a Pi default on any system, `keybindings.md` read 2026-11-28). The palette is also listed in the catalog as `/qbit:commands`.
- Argument completion (`getArgumentCompletions`) for `mode`, `language`, `theme`, `stats`, `profiles`, using the typed prefix.

## Effect

### f1. The catalog and the palette (`extensions/commands/catalog.ts`, `palette.ts`)

`catalog.ts` is a static table `{ id, group, labelKey, descKey, key?, args?, direct }` for every planned command. `palette.ts` intersects it with `pi.getCommands()` (the registered `qbit:` ones) so a catalog row whose unit is not built or failed to load does not appear.
`direct: true` entries run their own handler function in-process from the palette (the same function the command registers, which only needs the UI and settings of an `ExtensionContext`); entries that need Pi's command-only context (`resume`, `new`, anything that switches session) or an argument are inserted into the editor as `/qbit:<id> ` for the user to finish and press `enter`.
Pi built-ins (`/login`, `/model`, `/settings`, `/compact`) are listed in a fourth group as "insert into the editor" entries only (an extension cannot run them; plan gap).

The palette is `ctx.ui.custom(..., { overlay: true, overlayOptions: { anchor: "top-center", width: "60%", minWidth: 40, maxHeight: "70%" } })` (full width at phone). A filter line (`›` and the typed text, `fuzzyFilter` of `pi-tui`) narrows the rows; up/down and `ctrl+n`/`ctrl+p` move; `enter` runs; `esc` closes; group headers in the `// name` style; the selected row is `▸` in `--accent` on `--raised`. It captures input while open, so it passes `blocked` no kind (it is not a question). Empty filter result: `nothing matches` in the catalog language.

Key hints in the rows come from the keybinding manager when a command has a shortcut (`alt+k` itself, `alt+p`, `alt+a`); a key that the user remapped in `keybindings.json` shows the new one (the shell reads the effective binding, never hardcodes the letter in the string).

### f1. The commands

| Command | What it does | Output |
|---|---|---|
| `/qbit:status` | shows what the shell is running with: qbit-shell version, Pi version, qbit-ai commit, home path, model and effort, language, theme and why (`default` or `from your settings`), rail (`on`, `off`, `unavailable: <reason>`), width, tier and color depth, permission mode, profile, history on or off, Vim on or off, and the result of each pin guard G1 to G5 (`ok` or the reason it degraded), and the catalog fallbacks that happened (missing keys) | an info card |
| `/qbit:doctor` | runs the same checks as `qbit doctor` through `runDoctor` and `formatDoctor` of `bin/doctor.mjs`, with the inputs `bin/commands.mjs` builds (one exported helper `doctorInputs(env)` is split out of `runCommand`, no behavior change, its own test) | a card colored by the worst result (`ok`, `warn`, `err`) with one row per check and the `fix:` lines; `--json` is not offered here |
| `/qbit:panel [on\|off]` | toggles or sets the rail (`qbitShell.rail`), or opens the panel when the rail is not available | one-line notice |
| `/qbit:language es\|en` | sets the language (unit e) | one-line notice, takes effect at once |
| `/qbit:theme dark\|light` | sets the theme (unit a) | one-line notice |
| `/qbit:commands` | opens the palette | the palette |

`doctor` runs `runDoctor` synchronously, which starts the bundled Pi with `--version` (offline, a few hundred milliseconds); the command shows `checking…` first and runs on the next tick so the frame paints. It creates no folder and never opens the credential file (Phase 2 unit c rule), and the in-process call adds a test that the credential-name spy sees no open.

### f2. `/qbit:usage` and `/qbit:stats` (`extensions/commands/usage.ts`, `stats.ts`, `state/stats-collector.ts`)

`/qbit:usage` shows this session's money and context in a card: cost, tokens in and out, cache read and write, cache hit, turns, context fill against the window, per model; today's cost across sessions; and the subscription windows when the usage source has them (unit b2; omitted otherwise, with the word `not reported by this provider`). Models with no price show tokens only.

`/qbit:stats [today|7d|30d|all] [--here]` shows a panel (scrollable overlay): totals (sessions, turns, tokens, cost), a per-model table, a per-day bar list for the last seven days (`━` gauges, number beside each), the workers' share (workers' sessions are under the home's `workers/`, kept as a separate row), and the busiest project folders. `--here` limits to the current folder. The collector reads Pi's session files
(`<home>/sessions/--<path>--/<timestamp>_<id>.jsonl`, `session-format.md`) with a streaming line reader and aggregates per local calendar day; it skips lines it cannot parse, never reads message text (it reads only `type`, `timestamp`, and `message.usage` fields by parsing each line and dropping the rest immediately), and never writes. Caps: at most 300 files newest first, 64 MiB read in total, 5 s; when a cap is reached the panel says `partial: the scan stopped at the limit`.
No cache file in v1 (the scan is the cache); the numbers on screen are the numbers on disk at that moment.

## Data it needs

| Data | Source | Today |
|---|---|---|
| Registered commands | `pi.getCommands()` | Pi yes |
| Effective key bindings | the keybinding manager passed to components | Pi yes |
| Versions and paths | `bin/resolve.mjs`, `bin/doctor.mjs` (`installRoot`, `runDoctor`), `package.json` | qbit-shell yes |
| Doctor inputs | helper split from `bin/commands.mjs` | to be extracted in f1 |
| Pin guard results | the guards of plan section 4 | built in their units |
| Session cost and tokens | session entries and session files (`message.usage`, `usage.cost`) | Pi yes; subscription logins and local models record $0 (gap 8, gap 12) |
| Usage windows | unit b2's source | gap 7 |
| Worker sessions | `<home>/workers/<id>/` (`RunRecord.session` paths) | qbit-ai yes |
| Local calendar day | `Intl` | yes |

## Tests (written first)

`test/tui/catalog.test.mjs`: F1 every catalog id has labels and descriptions in both languages; F2 every registered `qbit:` command has a catalog row (the shell cannot register a command that the palette cannot show), checked against the real registration list of a loaded fixture; F3 unregistered catalog ids do not appear in the palette; F4 `direct` entries run, others insert `/qbit:<id> `.
`test/tui/palette.test.mjs`: F5 golden: the palette at 150, 80 and 44 (English), by role grid; F6 filter narrows by fuzzy match and keeps group headers only for non-empty groups; F7 up, down, enter, esc; F8 `enter` on a `direct` entry closes the overlay and runs the handler once; F9 key hints follow a remapped binding; F10 the Pi group inserts text and never executes; F11 the palette is not registered outside `tui` mode.
`test/tui/commands-f1.test.mjs`: F12 `status` contains every field and no secret (a canary value in the environment and in `auth.json`'s name is never printed or opened); F13 `status` shows `rail: unavailable: <reason>` when guard G1 fails; F14 `doctor` produces the same checks, counts and order as `qbit doctor` for a fixture home (compared with `runDoctor` directly), runs offline, creates no folder, never opens the credential file (fs spy); F15 `panel on/off` saves the setting; F16 `language` and `theme` apply and save, an invalid value is refused with the allowed list; F17 every command works in RPC mode (`notify` path) and none throws with no UI.
`test/tui/doctor-inputs.test.mjs`: F18 `runCommand` and the extension produce identical reports from the same inputs.
`test/tui/stats-collector.test.mjs` (f2): F19 aggregation over a generated tree of 20 session files: totals, per model, per local day (including a DST day and a midnight boundary in two time zones), workers separate; F20 a malformed line is skipped, a file that disappears mid-scan is skipped; F21 the caps stop the scan and set `partial`; F22 message text never leaves the parser (a canary string in a message body is absent from the result and from memory after the scan, checked by scanning the result JSON); F23 `--here` filters by folder; F24 unpriced model rows have tokens and no cost; F25 a 300-file, 64 MiB fixture finishes under the 5 s cap by call count and size, not by clock.
`test/tui/usage-stats-view.test.mjs` (f2): F26 golden of the stats panel and the usage card at the three widths; F27 `today`, `7d`, `30d`, `all` ranges; F28 the `not reported` wording when no windows exist; F29 Spanish fixtures do not overflow.
**Visual check**: F30 palette, status card and stats panel through the Playwright look at 1440 and 390 px.

## Byte and size budget

Model-facing bytes: 0 (commands registered with `registerCommand` appear in Pi's command list, which is not part of the model prompt; the first-request identity test of unit a covers it). Code: f1 about 400 lines (`catalog.ts` 90, `palette.ts` 150, `status.ts` 70, `doctor.ts` 50, small commands 40), f2 about 300 (`stats-collector.ts` 170, `stats.ts` 70, `usage.ts` 60). Tests 300 and 280. Stats read at most 64 MiB, held in memory only as aggregates (a few KiB).

## Known limits

- The palette cannot run Pi's own commands or session-switching commands; it inserts text and the user presses `enter`.
- `stats` reads session files that Pi controls; a Pi bump that changes the session format is caught by the stats fixtures and the weekly newest-Pi job.
- Cost numbers are what the provider reported through Pi. Subscription logins report $0 and are shown so; qbit does not estimate a price (a "would have cost" view is not offered).
- Doctor in-process blocks the render for the length of the Pi `--version` probe; on a very slow disk that can be a second.
- No palette mouse support in v1.
- The command list is in English as slash names (`/qbit:status`); only labels and descriptions are translated.
