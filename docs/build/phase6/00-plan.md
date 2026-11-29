# Phase 6: the TUI, the `/qbit:*` commands and the control layer

Spec chain: `qbit-ai/odd/tasks/product-parity.md` P2 (TUI with the qbitdev identity: banner, theme, status bar, changes and
tasks panel, worker view, usage and cost, jobs, notice cards) and P3 (`/qbit:*` palette, permission modes, model profiles with
fallbacks, history and Vim, stats, messages between sessions), with S3, S5 (port MIT code from gentle-shell with notices),
S6 (qbitdev identity) and S7 (specification first, tests first, open details decided with the recommended option);
decisions D45 (scope items 2 and 3), D48 (qbit-shell is the product on Pi) and D49 (no telemetry, update announced never
installed, owner-approved merges and releases). The owner's TUI choices are `docs/decisions.md` S6: direction "1. Riel
lateral", Spanish with voseo first and English as an option, dark by default and light opt-in, error and warning colors
approved. The chosen artboard `design/tui/01-ledger-rail.html` is the specification for the screen (Working Agreement,
"Design before build" rule 3). Visual language: `design/system.md`. Task analysis: `design/tui/task-analysis.md`.

Open technical choices: `docs/decisions.md` S7 (decided by Opus, pending owner review). Real product decisions for the
owner: section 9 of this file, in plain words, and `resumen.md` in Spanish.

Status: written 2026-11-28, documents only. Nothing here is built. Branch `feat/tui-spec`. The spec of this phase touches no
product code, no `package.json`, no workflow.

## 1. What Phase 6 delivers

A person runs `qbit` and gets, in the terminal Pi already owns:

1. the qbitdev look (theme, status bar, rule row, banner, cards) in dark by default and light by choice, truecolor with 256
   and 16-color fallbacks (unit a);
2. a live right rail with tasks, workers, jobs, changes and usage at 140 columns or more, folded into one summary row
   below that, with `alt+p` for the full panel (unit b);
3. the "bit0 asks" card whenever the agent waits for an OK, at most one on screen, answered with `y`, `s`, `n` or `tab`
   (unit c), and the state word "waiting for your OK" in the rule row, the status bar and the terminal title (unit d);
4. every user-facing string in one catalog, Spanish (voseo) first and English as an option (unit e);
5. `/qbit:*` commands behind one palette (`alt+k`), starting with status, doctor, mode, profiles, usage and stats (unit f);
6. permission modes Normal, Auto and YOLO where destructive actions still ask (unit g);
7. model profiles with fallbacks (unit h), prompt history and Vim editing (unit i), messages between sessions (unit j).

Exit criterion: for each of the six states of the artboard (idle, working, waiting for your OK, worker running, error, no
model) and each of the three widths (150 x 36, 80 x 26, 44 x 30), the rendered frame of a fixture session equals the
artboard's text grid and its role grid (section 5), `npm test` is green on the five systems, and a look with Playwright at
1440 and 390 px of the HTML rendering of those frames shows no difference the owner would call a regression. The look is
the owner's judgment (rule 5); the tests only prove the grid.

## 2. The shape of the work: one more Pi package

qbit-shell gains a second Pi package next to qbit-ai: the repository root itself, with a `pi` manifest
(`extensions: ./extensions/qbit-shell.ts`, `themes: ./themes/*.json`). The launcher passes it as a second `-e` (today
`bin/launch.mjs` passes only qbit-ai's root; the change is one array element and its test). Pi loads `.ts` directly, so there
is no build step (same as qbit-ai). The release archive adds `extensions/`, `themes/` and `design/system.md`-derived token
data to its file list (unit a changes `scripts/build-release.mjs` and its test, nothing else of Phase 2).

```
extensions/qbit-shell.ts          entry: registers everything below, one file per unit loaded from it
extensions/ui/                    palette, styles, rail, card, status, rule row, panel overlay      (units a, b, c, d)
extensions/i18n/                  es.ts, en.ts, t.ts                                                  (unit e)
extensions/commands/              catalog, palette, one file per command                              (unit f and later)
extensions/control/               modes, profiles, fallback                                            (units g, h)
extensions/editor/                history, vim                                                         (unit i)
extensions/bus/                   cross-session messages                                               (unit j)
extensions/state/                 settings store, live state, sources (git, tasks, workers, usage)     (units a, b)
themes/qbit-dark.json, qbit-light.json   Pi themes made from design/system.md                            (unit a)
test/tui/                         unit tests, golden extractor, fixtures                               (every unit)
```

Rules for the whole phase:

1. **Zero model-facing bytes.** The shell adds nothing to the system prompt, no tool and no skill (unit j registers no tool in
   this phase). A test runs the scripted provider with and without the shell package and requires byte-identical first
   requests. This keeps qbit-ai's byte ceilings (Phase 0) true for the product.
2. **No faked data.** Each fact on screen comes from a named source (table in each unit). When the source does not exist, the
   element is not drawn, with its empty state in words (`design/system.md`, "Section header"). Section 7 lists the gaps.
3. **Pi is pinned (1.6.0), so private surfaces may be touched but must be proved.** Section 4 lists each private surface; each
   has a guard that checks the shape and the version, and a documented degradation when the guard fails. A Pi bump
   re-runs the guards (D49.13 weekly job).
4. **No user file is rewritten except the shell's own** (`<home>/qbit-shell.json`, `<home>/profiles.json`, history and bus
   folders). Two exceptions, both explicit and both after a snapshot with `bin/backup.mjs`: `/qbit:profiles apply` writes the
   worker model map in `settings.json` (unit h), and nothing else touches Pi's or qbit-ai's files.
5. **Headless is unchanged.** With `ctx.hasUI` false (print and JSON modes) the shell's extra asks and chrome are off; qbit-ai's
   guards still run as today. In RPC mode dialogs go through Pi's protocol, the chrome is not drawn.
6. **Free tier, no telemetry (D49.8).** Nothing leaves the machine. Stats, history, usage and messages are local files.
7. **Ports carry notices.** Section 6. The look, names, glyphs and assets of gentle-shell are not used.

## 3. Units, build order, size

Size = code + tests, in lines, estimated; the limit per unit is about 800. Units a, b, d, f and i have parts, each under the
limit; the parts are separate commits (D49.4, small reviewable work units).

| Step | Part | Document | Code | Tests | Total | Needs |
|---|---|---|---|---|---|---|
| 1 | a1 tokens, styles by color depth, Pi themes | `unit-a-theme.md` | 300 | 220 | 520 | - |
| 2 | a2 package skeleton, settings store, live state bus, golden harness | `unit-a-theme.md` | 260 | 300 | 560 | a1 |
| 3 | e catalog, `t()`, language setting | `unit-e-i18n.md` | 410 | 160 | 570 | a2 |
| 4 | d1 status bar, rule row, editor shell, waiting line, terminal title | `unit-d-status.md` | 300 | 280 | 580 | a, e |
| 5 | d2 banner, recent sessions, no-model screen, and the pure card renderer `card.ts` | `unit-d-status.md`, `unit-c-approval-card.md` | 330 | 300 | 630 | d1 |
| 6 | b1 rail frame, fold row, panel, tasks and changes | `unit-b-rail.md` | 430 | 330 | 760 | a, d, e |
| 7 | b2 workers, jobs, usage sections and their sources, worker view | `unit-b-rail.md` | 420 | 340 | 760 | b1 |
| 8 | f1 command catalog, palette, status, doctor, panel, language, theme | `unit-f-commands.md` | 400 | 300 | 700 | a, e, b |
| 9 | c the ask card, the error card, the confirm wrapper, trace entries | `unit-c-approval-card.md` | 270 | 260 | 530 | a, d, d2 |
| 10 | g permission modes | `unit-g-permission-modes.md` | 380 | 380 | 760 | c, f1 |
| 11 | h model profiles with fallbacks | `unit-h-profiles.md` | 400 | 300 | 700 | c, f1 |
| 12 | f2 `/qbit:usage` and `/qbit:stats` | `unit-f-commands.md` | 300 | 280 | 580 | b2, f1 |
| 13 | i1 prompt history | `unit-i-history-vim.md` | 380 | 300 | 680 | f1 |
| 14 | i2 Vim editing (normal and insert, motions, delete, yank, put, undo) | `unit-i-history-vim.md` | 430 | 340 | 770 | i1 |
| 15 | j messages between sessions | `unit-j-messages.md` | 380 | 320 | 700 | c, f1 |

Total about 9,800 lines. Why this order. Steps 1 to 3 are the base everything draws and speaks with. The status bar (4) comes
before the rail (6, 7) because the fold row and the waiting state live in the rule row and the bar. The banner and no-model screen (5)
need the card box of unit c: the pure `renderCard` function (`card.ts`) and its goldens are built with d2; the interactive ask and error
cards, the wrapper and the trace entries stay in step 9 (the split is noted at the top of unit c). The palette (8) comes before the units that register
commands (9 to 15). The approval card (9) comes before the modes (10) because Normal mode's asks are shown by the card; before it exists,
the modes can be tested against the native dialog. Core before extras, as the owner asked (S4 of the spec): messages and Vim are last.

Steps 1 to 9 are the "screen" milestone: after step 9 every state of the artboard exists. Steps 10 to 15 are the "control"
milestone. Neither milestone is released by the build work (Working Agreement rule 5).

## 4. Private Pi surfaces the phase touches (pinned 1.6.0)

Checked in `node_modules/@earendil-works/pi-tui` and `pi-coding-agent` of this repository on 2026-11-28.

| Surface | Public? | Used by | Guard and degradation |
|---|---|---|---|
| `TUI.setLayoutRoot(component)`, `VStack`, `HStack`, `ScrollView` of `@earendil-works/pi-tui` | public exports (`tui.d.ts`, `index.d.ts`) | b1 | none needed |
| The fullscreen TUI's current root, field `layoutRoot` (TypeScript `private`), and the layout-node symbol `Symbol.for("@earendil-works/pi-tui/layout-node")` | private field, global symbol | b1 | Guard G1: Pi version is 1.6.0, `tui.mode === "fullscreen"`, the root exposes the node function and its node is a `vstack` of two entries (scroll view, dock). Mismatch: no rail, the fold row and `alt+p` panel serve at every width |
| `createChatViewport` shape: root `VStack[transcript ScrollView, dock VStack]` | private to the coding agent (`chat-viewport.js`) | b1 | same guard |
| `ctx.ui` is one shared object per runner (`runner.uiContext`), so a replacement of `confirm` made by one extension is seen by the others | not documented | c | Guard G2: the object is extensible and `confirm` is a function. Mismatch: Pi's native dialog stays, the card is not shown, the state word still comes from `ui_prompt_start` |
| The main editor's render shape: first and last lines are its borders (`Editor.render`, public class, unspecified output) | behavior of a public class | d1 | Guard G4: a pin test renders the installed editor; mismatch moves the rule row to a widget above the editor |
| The key binding names `tui.editor.*` and `tui.input.newLine` that the Vim translator emits | public (`keybindings.md`) | i2 | Guard G3: a pin test lists them in the installed defaults; a missing name disables the matching Vim key |
| qbit-ai's worker records `<home>/workers/<id>/run.json` and the process-wide runner slot `Symbol.for("qbit-ai.delegation")` | qbit-ai internals at the pinned commit | b2 | Guard G5: shape test against the pinned qbit-ai; mismatch: worker rows read what they can, the stop key is hidden |
| Fullscreen is the default `tuiMode`; `regular` mode keeps native scrollback | public setting (`settings.md`) | b1, d | In regular mode there is no layout root: fold row only, no rail, no panel overlay inside scrollback (the panel opens as `ctx.ui.custom`) |

Everything else uses documented API: `registerCommand`, `registerShortcut`, `setFooter`, `setWidget`, `setHeader`,
`setEditorComponent` with `CustomEditor`, `custom` (inline and overlay), `notify`, `setStatus`, `setTitle`, `setTheme`,
events `session_start`, `tool_execution_*`, `tool_call`, `message_end`, `agent_*`, `after_provider_response`,
`ui_prompt_start/end`, `model_select`, and `ctx.getContextUsage()`, `ctx.sessionManager`, `pi.setModel`,
`pi.setThinkingLevel`, `pi.getSettings`, `pi.appendEntry`, `pi.sendUserMessage`.

Pi facts that shape the design (all from Pi's docs, read 2026-11-28):

- Pi's color mode is `"256color" | "truecolor"` only (`getTerminalColorMode`, `colors.d.ts`); there is no 16-color mode. The 16-color
  and `NO_COLOR` fallbacks of `design/system.md` are therefore drawn by the shell's own chrome (unit a). Pi's own widgets
  (messages, tool boxes, the editor) on a 16-color terminal use Pi's 256-color approximation. Named in section 7.
- Pi's default theme is `system` (the terminal's colors). S6.3 asks for always-dark with light opt-in, so the shell selects its
  own theme at start unless the user's settings name another one (unit a).
- Built-in `alt+p` is `app.model.cycleBackward` on Windows and WSL (`keybindings.md`). The artboard's `alt+p panel` hint
  therefore cannot be the default there; S7 point 8.
- The extension API has no hook to make Pi's own dialogs translatable: Pi's `/settings`, `/model` and similar stay in English.

## 5. Tests across the phase, and the visual check

Every unit lists its own tests (IDs `A1..`, `B1..`, and so on) and writes them first, each seen failing. Shared rules:

1. **Pure render functions.** Every component is `render(width) -> string[]` plus state. Tests call it with a width, strip or
   keep the escapes, and assert on cells. No terminal is started by `npm test`.
2. **Golden grids from the artboard, not typed by hand.** `scripts/extract-artboard.mjs` (written in unit a2, read-only
   on `design/tui/*.html`) parses each `<pre class="grid">` figure of `01-ledger-rail.html` into `test/tui/golden/<state>-<tier>.json`:
   rows of cells `{ch, fg, bg, bold}` where `fg` and `bg` are the token names read from the artboard's own classes (`f-accent`, `b-panel`,
   gradient `f-gr0..23` collapsed to `gradient`). The extractor is deterministic and a test fails when the HTML and the goldens
   differ (so a redesign cannot leave stale goldens). 18 goldens: six states x three tiers; dark and light share the glyph grid and differ only by
   token values, so one grid serves both.
3. **Role-grid comparison.** Our frame is rendered with a fixture session that reproduces the artboard's mock data (`test/tui/fixtures/`), the
   escapes are parsed back to cells, each color is mapped back to its token through the palette (inverse of unit a1), and the two
   grids are compared. Text must match exactly in the structural cells (glyphs, rails, rules, chips, numbers); free prose of the
   transcript (the mock agent's sentences) is compared as "present and not overflowing", because the transcript is Pi's.
   Rail cells (columns 110 to 149 at 150 wide) must match exactly. Any difference prints a side-by-side diff of the two rows.
4. **Widths.** 150 x 36, 80 x 26, 44 x 30, plus the breakpoint edges 139/140 and 99/100/60/59 columns, and 20 columns (nothing
   overflows, nothing throws).
5. **Languages.** The goldens are English (the artboard is English). Spanish gets the same fixtures with a check that no line
   overflows its region at the three widths and that the structural cells (glyphs, gauges, numbers) do not move.
6. **Color depths.** The same frame at truecolor, 256, 16 and `NO_COLOR`: the glyph grid is identical; every state is readable
   without color (glyph and word, `design/system.md` rule 3 of Contrast); 256-color picks are the table's.
7. **Playwright look, by hand, at the end of each milestone.** `scripts/visual-report.mjs` (unit a2) renders the frames of the six
   states to the same HTML grid format as the artboards (reusing the cell-to-span conventions of `design/tui/_src`) and writes
   `design/tui/impl/<state>-<tier>.html`; the report script then opens each at 1440 and 390 px with Playwright and saves a PNG
   next to the artboard's PNG. If Playwright is not available the script says so and the check is reported as not run (Working
   Agreement, "Design before build" rule 4). Playwright is run with `npx` on demand, not added to `package.json`.
8. **Real terminal smoke (CI).** One test starts the bundled Pi in a pseudo terminal for each of the three widths using the scripted
   provider of Phase 1, waits for the first frame, sends `alt+p`, `alt+k`, `ctrl+c`, and asserts exit 0 and that no row exceeded the width.
   POSIX only (a pseudo terminal; on Windows the ConPTY test is "to verify at build" and the render-level tests carry the proof).
9. **Pin guards.** One test per private surface of section 4, run against the installed Pi: it fails when Pi is bumped without re-proving
   the surface.

## 6. Port plan (MIT; notices stay in `THIRD_PARTY_NOTICES.md`)

Source: gentle-shell 5.1.0, MIT, copyright (c) 2025 Mario Zechner (its `LICENSE`; the entry already exists in
`THIRD_PARTY_NOTICES.md`). The shell's trademarks (`TRADEMARKS.md`: gentle-shell, gentle-pi, their logos) are not used: no
`gentle` identifier, command, status key, file name, glyph or color survives a port. Each ported file carries a header naming
the source file and what changed; the notices file lists it when the unit is built. "Adapts" means the logic is re-written to
the qbit contracts with the original as reference; nothing is pasted without review.

| Unit | gentle-shell files read (all under `src/gentle-shell/`) | What is taken | What is not taken |
|---|---|---|---|
| a1 | `lib/gauge-theme.ts`, `lib/terminal-theme.ts`, `lib/theme-customization.ts` | idea of role-to-style resolution by color depth | its themes, palettes, gauge glyphs |
| a2 | `lib/pi-settings.ts`, `lib/agent-home.ts` (atomic write pattern) | write-temp-then-rename with a schema marker | its config home and file names |
| b1 | `lib/shell-sidebar-layout.ts` (551), `lib/shell-sidebar.ts` (131), `lib/shell-panel.ts` (163), `lib/shell-changes.ts` (532), `lib/shell-git-worker.ts` (158), `lib/shell-untracked-lines.ts` (178), `lib/shell-untracked-cache.ts` (142), `lib/session-changes.ts` | the technique of re-hosting Pi's layout node in a stack with a rail, the per-section render cache keyed by a digest, the Git inventory (status, numstat, untracked line counts with caps), the debounce after idle | its card styles, header placements, density options, hover and mouse role system, sidebar sections other than the five; the 50-column rail (ours is 40) |
| b2 | `extensions/gentle-todo.ts`, `lib/shell-todo.ts` (task rows idea only), `lib/background-jobs.ts`, `lib/jobs-view.ts`, `lib/jobs-widget.ts`, `lib/shell-usage.ts` (653), `lib/shell-usage-view.ts`, `lib/agents-widget.ts` (`formatElapsed`), `lib/bridge-cost.ts` | elapsed and token formatting, parsing of provider rate-limit headers (only providers verified live at build), job record shape | the todo tool, the jobs tools (no model-facing tool in this phase), the agents overlay |
| c | `lib/shell-card.ts` (454), `lib/native-choice-list.ts`, `lib/card-content-policy.ts`, `extensions/ask-user-choice.ts` (idea of one-keypress choice) | card box drawing helpers, wrap-to-width, one-key answer handling | `lib/review-consent-*` (review is qbit-ai's), its tones and neon/float styles, its mascot-less layout |
| d | `lib/shell-bar.ts` (744), `lib/shell-prompt.ts` (304), `lib/shell-gauge.ts`, `extensions/gentle-agent-status.ts`, `extensions/gentle-tps.ts` | segment fitting by priority, gauge arithmetic, title/state publication | the petal glyph and state names, the OSC 7501 activity record, its tps policy |
| e | `lib/reply-language-anchor.ts` (idea only), `assets/design-canvas/canvas-i18n*.js` (structure of key tables only) | typed key table with params | its strings |
| f1 | `lib/command-palette.ts` (486), `lib/command-palette-catalog.ts` (82), `lib/keymaps.ts` (291), `lib/keymaps-customize.ts` | grouped curated palette, filter, key hint display, saved-but-not-applied marker | its catalog, group names, mouse hover |
| f2 | `lib/stats-collector.ts` (434), `lib/stats-view.ts` (431), `lib/shell-stats.ts`, `extensions/history/session-scan.ts` (233), `lib/shell-usage-view.ts` | bounded session-file scan, range arithmetic in local days, per-model aggregation | the Power-user rail, its charts |
| g | `lib/permission-mode-policy.ts` (59), `lib/yolo-session-policy.ts` (410), `lib/auto-permission-answers.ts`, `lib/auto-permission-memory.ts`, `lib/destructive-command-guard.ts` (374, read to avoid re-implementing what R44 covers), `lib/execution-surface-guard.ts` | the policy file with schema marker and atomic write, the session-memory of "allow this session", the mode state machine | the model-judged Auto classifier (`auto-permission-classifier.ts`, `-runtime.ts`: it makes extra paid model calls, S7 point 9), "SUPER-YOLO", the system-prompt additions (zero model bytes) |
| h | `lib/model-fallback-policy.ts` (150), `lib/model-fallback-store.ts` (143), `lib/model-fallback-notice.ts`, `lib/profiles-orchestrator.ts` (203), `lib/agent-profiles.ts` (profile name validation and atomic JSON only), `lib/model-price-ratio.ts` | the error-category table that decides when to move on and when never to, chain storage, price-ratio check | its agent personas and session profile binding (P5 owns personas) |
| i1 | `extensions/history/index.ts` (1424), `store.ts` (1125), `session-scan.ts`, `selector-helpers.ts` (538), `atomic-write.ts`, `hide-prompts.ts`, `load-shared-history.ts` | the append-only store with per-project and global scope, search, dedupe, tombstones, GC; trimmed to about a third | the opt-in env switches, legacy migration, the seed bootstrap |
| i2 | `lib/vim-editor-adapter.ts` (424), `lib/vim-normal-engine.ts` (154), `lib/vim-operator-engine.ts` (416), `lib/vim-visual-engine.ts` (107), `lib/vim-policy.ts` (49) | normal and insert engine, motions, the adapter over Pi's private `Editor` state and its audit comment | visual mode and the full operator grammar in v1 (listed in section 8) |
| j | `lib/orchestrator-presence.ts` (517), `lib/orchestrator-message-card.ts` (105), `lib/session-messaging-grants.ts` (135), `lib/agents-messaging.ts` (235), `lib/agents-message-delivery.ts` (198), `lib/orchestrator-scope.ts` | same-user presence files with bounded sync I/O, message delivery, the consent-with-reason idea | agent-initiated messaging, the catalog and alias machinery |

**Notice for `extensions/history/*`**: those files of gentle-shell carry `SPDX-FileCopyrightText: 2026 ExoPro. Inspired by
@jasonish/pi-prompt-history` and `SPDX-License-Identifier: MIT`. Unit i1 adds a second entry to `THIRD_PARTY_NOTICES.md` for that
copyright holder and, at build, checks whether `@jasonish/pi-prompt-history` has its own notice that must also be carried
(not verified here). gentle-ai is not read by this phase.

## 7. Data gaps found (named, not faked)

"Today" is as of qbit-shell on Pi 1.6.0 and the pinned qbit-ai (`96fd791`).

| # | Data the screen wants | Where | Who provides it today | Gap and what the screen does |
|---|---|---|---|---|
| 1 | A side column next to the transcript | b1 | Pi: no API. `setLayoutRoot` is public, the current root is a private field | Guard G1. Without it the fold row and the panel overlay serve |
| 2 | A structured approval request (the command, the reason, the destination, the size) | c | Pi: `ctx.ui.confirm(title, message)` only; `ui_prompt_start` carries kind and title. qbit-ai: guard verdicts carry `title`, `question`, `reason`, `detail` but call `confirm(title, question)` with two strings (`guards/runner.ts`) | The card shows `run` (from the pending tool call seen at `tool_execution_start`), `goes` and `size` (derived for `git push` and commit through Git), and the guard's question. `why` is shown only when qbit-ai passes it. **Seam asked of qbit-ai**: an event on `pi.events` before the confirm with `{id, title, question, reason, detail, tool, input}`. Not blocking |
| 3 | Per-worker tokens and cost | b2 | qbit-ai `RunRecord` has no usage. The worker's Pi session file (`RunRecord.session`) has assistant `usage` and `cost` per message (Pi's `session-format.md`) | Read the tail of that file (cap 1 MiB). Local models: tokens only. No qbit-ai change needed; a `usage` field on the record would be cheaper (seam, not blocking) |
| 4 | A worker's live steps (thread view) | b2 | Same session file (tool calls and results with times) | Read-only tail, polled 1 s while open. The brief comes from the run's `task.md` in `<home>/workers/<id>/` (name verified at build) |
| 5 | Tasks with state | b1 | qbit-ai: the open task file's `## Tasks` lines `T<n> ... <pending\|active\|blocked\|done\|dropped>` (`rules/task.md`), found through the session's `qbit_declare` call. Pi: no task list | Rail reads the file (cap 64 KiB), never writes it. No declaration (Routine work): `no tasks yet`. No new todo tool: that would add model-facing bytes |
| 6 | Background jobs with state, elapsed, exit code and a notice when they finish | b2 | Pi: `bash` runs blocking, `tool_execution_*` events give start, end, `durationMs`, error flag. qbit-ai: `subagent_run background:true` (workers, not commands) | The jobs section lists bash executions in flight and the last five finished this session (command, elapsed, ok or exit state). **True detached jobs do not exist**; owner decision 2 |
| 7 | Subscription usage windows (`5h`, `7d`, reset) | b2, f2 | Pi: `after_provider_response` gives headers when the provider exposes them (`extensions.md`: "Header availability depends on provider and transport") | No parser is written for any provider until its header names are verified live at build (Working Agreement: check live sources). Until then the two window rows are omitted (task-analysis gap 3), `turn` and `cache hit` stay |
| 8 | Session cost, cache hit, context fill | d, b2 | Pi: assistant `usage` and `cost` in session entries; `ctx.getContextUsage()`; model context window from the registry | Available. Subscription logins record $0 (Claude bridge): shown as `sub` only if a provider flag exists (verify at build); otherwise cost shows `$0.00` honestly with the model name beside it. No price is invented |
| 9 | Terminal width and color depth | a1 | Pi: `tui.terminal.columns`, `getTerminalColorMode()` (256 or truecolor); env `COLORTERM`, `TERM`, `NO_COLOR` | 16-color is the shell's own detection from env, since Pi has no 16-color mode |
| 10 | Changes (files, `+/-`) | b1 | Git through `git status` and `git diff --numstat` run by the shell. Pi: nothing | Non-Git folder: section hidden. Worker worktrees: only those the runner records in `RunRecord.cwd` that still exist |
| 11 | Spanish copy | e | The artboards are English only | A Spanish deck is written in unit e and must be read by the owner before release. Widths are tested, not designed |
| 12 | Which model costs more than another (for fallback) | h | Pi model registry exposes per-million-token cost per model (`AnyModel["cost"]`, `types.d.ts`) | Available for registry models; local models: unpriced, never blocked |
| 13 | A hook to retry a failed turn on another model | h | Pi: none. `pi.setModel` and `pi.sendUserMessage` exist | Fallback switches the model and then sends one continuation message, capped at one switch per user prompt |
| 14 | Worker model fallback | h | qbit-ai reads one model per role from `delegation.models` | Chains apply to the main session only. Worker chains need qbit-ai. Named in unit h |
| 15 | Translating Pi's own dialogs | e | none | Stay English. Known limit |
| 16 | A way to ask the user while print mode runs | g | none | The shell's modes are inactive without UI; qbit-ai guards unchanged |
| 17 | A listing of recent sessions for extensions, and a way to resume one from a key | d2 | Pi: session files and the `/resume` built-in; `ctx.switchSession` only in command context | The banner reads the files (or the SDK listing if documented for extensions, verify at build) and resumes through the shell's own `/qbit:resume` command |
| 18 | A panel key that is free on every system | b1 | Pi binds `alt+p` to `app.model.cycleBackward` on Windows and WSL | The default panel key there is `alt+o` (S7.8); hints print the real binding; user remap in `qbit-shell.json` |
| 19 | Tool hints (read-only, destructive) on every tool | g | Pi supports `ToolAnnotations`; whether built-in, qbit-ai and MCP tools declare them is not verified | Undeclared tools are treated as unknown (ask in Normal and Auto); verify at build and list which tools declare them |
| 20 | qbit-ai's R44 classifier as a function | g | not exported | The shell keeps a small backstop list; seam asked of qbit-ai |

## 8. What is deliberately not in this phase

Visual mode and text objects in Vim; agent-initiated cross-session messages; detached background jobs and their tools; a model-judged
Auto mode; worker fallback chains; the desktop and Tower views; sounds; mouse hover roles; light/dark follow-the-terminal (S6.3 chose
always dark, light opt-in); the update notice card (unit e of Phase 2 owns the update line; this phase only gives it a card kind).

## 9. Decisions for the owner, in plain words

Everything technical was decided with the recommended option and is in `docs/decisions.md` S7. These six change what users get or
what they pay. Each has a recommendation; none is decided.

1. **When the model runs out of quota or the login expires mid-task, does qbit switch to the next model by itself?**
   You choose a list of fallback models in a profile. If the first fails for a limit or login reason, qbit can (a) switch to the
   next one and continue, telling you, or (b) stop and ask you. A fallback model can cost more.
   *Recommended: (a) automatic, but only to models in your own list, with a one-line notice, and it asks first if the next model
   is more than twice as expensive per token. Never more than one switch per message you send.*
2. **Do you want background commands now?** Today the agent runs a command and waits for it. A "job" that keeps running
   (a dev server, a long test) while the agent keeps talking needs a new tool for the agent, which adds words to every request and
   needs process safety work. The rail's jobs section would list only commands that are running right now.
   *Recommended: not in this phase; the section shows the commands in flight and the last five. Add real background jobs later as
   their own piece.*
3. **Is the prompt history saved by default?** It is a local file of what you typed, per project and global, with search
   (`ctrl+r`-style). Pi already stores everything you type inside its session files, so it adds no new kind of data.
   *Recommended: on by default, local only, a one-line switch to turn it off and one command to erase it.*
4. **Permission modes: how smart is Auto, and does YOLO stick?** Auto can be (a) fixed rules (read-only and project-local edits go
   through, the rest asks) at no cost, or (b) a second model that judges each action, which makes extra paid calls on your
   account. YOLO can be remembered between sessions or reset to Normal every time. In every mode, destructive actions (qbit-ai's
   shell guard: push, delete, rebase, data rewrites) still ask.
   *Recommended: Auto by fixed rules; YOLO lasts one session and is never saved; the model judge can be proposed later.*
5. **Messages between sessions: only you, or also the agent?** You can send a message from one open session to another
   (`/qbit:send`) and the other asks you before it reads it. Letting the agent do the same on its own is powerful but is also a way
   for text from one session to steer another.
   *Recommended: only you send, the receiver confirms each message; agent-initiated messages later, with their own approval.*
6. **How much Vim now?** Normal and insert modes, moving, delete, copy, paste and undo cover the daily use. Visual mode and the
   full grammar (change inside quotes, repeat counts everywhere) are another 800 lines or so.
   *Recommended: the daily-use subset now, the rest on request.*

Also for the owner, not a decision: the Spanish text in `unit-e-i18n.md` should be read once before a release (including the
card title "bit0 pregunta", which the artboard has in English as "bit0 asks"). The brand name and `bit0` are not translated.

## 10. Risks

- **The rail depends on a private Pi surface** (section 4, guard G1). The design keeps every fact reachable without the rail, so a Pi bump
  that breaks it costs the side column, not the product. The weekly newest-Pi job (D49.13) runs the pin guards.
- **The card depends on a shared UI object** (guard G2). If Pi stops sharing it, guard confirmations fall back to Pi's dialog; the state
  word still shows. The better fix is the qbit-ai event (gap 2).
- **Frame cost.** Rail and bar are cached by a digest of their inputs; a test fails when an idle session re-renders either more than once per
  second. A render budget of 4 ms per frame at 150 x 36 is asserted on a warm cache in the tests that can measure it (not on CI timing; a
  call counter is used instead of a clock).
- **Estimates.** Units b1, c, g and i2 are close to the limit. If a part passes 800 lines, the card/rail/mode/vim work is split in the commit
  order the unit lists (each unit names its cut line).
- **Windows.** The development machine is Windows; the real-terminal smoke runs on POSIX in CI. ConPTY and Windows Terminal fullscreen behavior
  are verified by hand once per milestone (Working Agreement rule 5: the owner approves).
