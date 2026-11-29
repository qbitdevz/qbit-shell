# Unit d: status bar, rule row, the "waiting for your OK" line, and the banner

Two parts, two commits: **d1** the status bar, the rule row, the editor shell and the waiting line (this part); **d2** the banner, the recent sessions and the no-model screen (at the end of this file).

Part of `00-plan.md`. Spec chain: P2 (status bar, notice cards); S6.1 (the artboard is the specification); task analysis "What they must see first" items 1 and 3
(does it need me; is it moving). Specification: `design/tui/01-ledger-rail.html`, the three chrome rows at every width (rule row, input row, status row; `design/system.md`
`--chrome-rows` 3). Builds on a (tokens, store, bus) and e (strings). Port: logic only from gentle-shell `lib/shell-bar.ts` (segment fitting, gauge arithmetic), `lib/shell-prompt.ts`
(editor re-hosting), `lib/shell-gauge.ts`.

## Rule

1. **Three chrome rows, always, in this order from the bottom**: status bar (one row, `--raised`), input row (`›` prompt, no frame), rule row (a `─` or `━` rule with the state label).
   The rail and the cards never take these rows.
2. **One persistent place for state**: the rule row's label, `glyph + word` (`○ ready`, `◐ working 0:42`, `◆ waiting for your OK`, `✗ stopped`, `○ no model`). The same state is also in
   the terminal title. The status bar does not repeat it (no fact twice on a screen).
3. **The state is derived, never set by hand**, from Pi events, with this priority: `no model` > `waiting` > `stopped` > `working` > `ready`.
4. **The gradient rule is the one live accent** while the agent works (unit a `accent.claim`); in `waiting` the card owns the accent and the rule is a plain `─`; in `stopped` there is no
   accent and the state is red (`--err` is a state, not an accent).
5. **Every fact in the status bar has a drop order**, so no width overflows: segments disappear in the order given below, never wrap, never push a neighbour off screen.
6. If another extension already installed a custom editor, the shell leaves the editor alone and draws the rule row as a widget above it (the three-row contract degrades, nothing breaks).

## Trigger

- `session_start`: install the footer (`ctx.ui.setFooter`) and the editor (`ctx.ui.setEditorComponent(QbitEditor)` when `ctx.ui.getEditorComponent()` is empty), hide Pi's own working row
  (`setWorkingVisible(false)`), publish the first state.
- Events that move the state: `agent_start` (working, start the clock), `agent_settled` and `agent_end` (ready unless stopped), `message_end` with assistant `stopReason` of `error` or `aborted`
  and `agent_settled` not followed by a new run (stopped), `ui_prompt_start` kinds `confirm`, `select`, `custom` and `input` (waiting; `ui_prompt_end` ends it), `model_select` and `session_start`
  (no model when `ctx.model` is undefined), `agent_start` of a retry clears `stopped`.
- `tui.terminal` resize: layout recomputed from the new width (Pi calls `render(width)` again; no listener needed).
- A 250 ms timer while `working`, only if `QBIT_REDUCE_MOTION` is unset: steps the `◐ ◓ ◑ ◒` glyph and the clock; `unref`'d and cleared the moment the state leaves `working`.

## Effect

### The rule row (inside `QbitEditor`, `extensions/ui/editor.ts`)

`QbitEditor extends CustomEditor`. It renders Pi's editor, then replaces the first line (Pi's top border) with the rule row and removes the last line (bottom border), keeping the content lines, the
cursor marker and the autocomplete list below. The first line and last line are the editor's borders in Pi 1.6.0 (guard G4: a test renders a fake editor state and checks that the first and last line
contain only border characters; mismatch gives the widget fallback of Rule 6). The prompt prefix `›` is drawn in `--accent` bold when live (`ready`, `working`, `waiting`) and `--muted` when blocked
(`no model`, `stopped`); wrapped lines are indented two cells. The empty editor shows the per-state placeholder (`prompt.*` keys, `--muted`, italic) as a drawn overlay on the empty first content row, never as
editor text, so `getEditorText()` stays empty. Other units extend the editor through a hook list on the class (`onKey(data) -> consumed`, `decorate(lines)`): history (i1) and Vim (i2) register there, so
there is one editor class.

Rule row content by state and tier (cells, `━` is the gradient when claimed):

| State | Wide (>= 140) | Narrow (60 to 139) | Phone (< 60) |
|---|---|---|---|
| ready | `─ ○ ready ───...` | `─ ○ ready ───... alt+p panel ─` | `─ ○ ready ───...` |
| working | `━ ◐ working 0:42 ━━━...` | `━ ◐ working 0:42 ━ <fold row> ━` | `━ ◐ working 0:42 ━━━ <fold phone> ━` |
| waiting | `─ ◆ waiting for your OK ───...` | `─ ◆ waiting for your OK ─── <fold row> ─` | `─ ◆ waiting for your OK ─ <fold phone> ─` |
| stopped | `─ ✗ stopped ───...` | `─ ✗ stopped ─── <fold row> ─` | `─ ✗ stopped ─ <fold phone> ─` |
| no model | `─ ○ no model ───...` | `─ ○ no model ──── alt+p panel ─` | `─ ○ no model ───...` |

A `ruleRight` slot sits left of the fold row or hint: it is empty unless another unit publishes a word there (Vim's `NORMAL` or `INSERT`, unit i2), and it is dropped first when the row is short. Strings come from `state.*`, `fold.*` and `hint.*` keys; the panel key shown is the actual binding (S7.8). The `<fold row>` is produced by unit b1 (`foldRow(state, width)` returns the summary text or empty); until b1 exists
the slot is empty and the rule fills with `─`. At wide, the rail shows those facts, so the rule carries no summary (the artboard). In the artboard the live glyph and word sit left of the rule; the right side holds only the fold row or a hint.

### The status bar (`extensions/ui/status-bar.ts`, installed with `setFooter`)

One row painted on `--raised`. Left: `branch` (from Pi's `footerData` git branch; a branch is `…` shortened by its first path component when needed), only when the permission mode is not Normal (unit g) a `! YOLO` or `! Auto`
chip in `--warn` bold, and a plain `--accent` `✉ N` when messages from other sessions wait (unit j). Right, most volatile last: `model · effort`, `ctx <gauge> NN%`, `$cost`. Dirty marker `±N` after the branch appears only when the rail is not drawn (wide with rail: the rail lists the changes; the dirty count is wired by b1).

Fit rule, in order, from the artboard's three widths (150, 80, 44) generalised by a deterministic rule: build segment variants from richest to poorest, pick the richest whose total width plus a 2-cell gap fits.

| Order of dropping | What changes |
|---|---|
| 1 | gauge `━━━───── 38%` becomes `38%` (narrow tier) |
| 2 | model name uses the short form: vendor prefix removed (`claude-sonnet-5-5` to `sonnet-5-5`), effort abbreviated (`medium` to `med`, `high` to `high`, `low` to `low`, `xhigh` to `xhi`) |
| 3 | model and effort are removed (phone) |
| 4 | branch loses its leading path component (`feat/update-notice` to `update-notice`) |
| 5 | branch is cut with `…` |
| never | cost, context percent: they are the budget protection of the task analysis, item 5 |

Separators: ` │ ` in `--line`; inside a segment ` · ` in `--muted`. Values in `--text`, labels in `--muted`. The gauge is `━` filled in `--text` and `─` in `--track` over 8 cells, number always beside it. Context fill 80 percent and over turns the number
`--warn`, 95 percent and over `--err`, with the glyph `!` before it (state is never color alone). No model: the right side is just the word `no model`.

### The state line elsewhere

- Terminal title: `setTitle("qbit-shell · <glyph> <word> · <session name>")` on each state change (debounced to one write per second), so a minimized window or a tab shows `◆ esperando tu OK`.
- Native dialogs (Pi's `select`, `confirm`, `input`, which qbit-ai's guards and `qbit_ask` use): `ui_prompt_start` flips the state to `waiting` even when the card (unit c) is not in use, so the rule row says the
  right thing in every case. The card component additionally passes `blocked: { kind: "permission" }` to `custom()` so terminals that support program status show the pane as blocked (`tui.md`).
- `stopped` carries the last error category word in the title only; the card of unit c carries the detail.

## Data it needs

| Data | Source | Today |
|---|---|---|
| Agent start, settle, errors | Pi events `agent_start`, `agent_settled`, `message_end` (`stopReason`, `errorMessage`) | Pi yes |
| Waiting on a prompt | Pi event `ui_prompt_start` / `ui_prompt_end` (kind, title) | Pi yes |
| Model, effort | `ctx.model`, `pi.getThinkingLevel()`, `model_select` | Pi yes |
| Context fill | `ctx.getContextUsage()` (percent, tokens) | Pi yes |
| Session cost | sum of `usage.cost.total` over assistant messages (`message_end`), initial scan of `ctx.sessionManager.getEntries()` | Pi yes; subscription logins read $0 (gap 8) |
| Branch | `footerData` from Pi's footer provider | Pi yes |
| Dirty count | Git inventory of unit b1 | built in b1 |
| Permission mode | unit g | built in g (default Normal, nothing shown) |
| Terminal width | `render(width)` | Pi yes |

## Tests (written first)

`test/tui/status-bar.test.mjs`: D1 golden rows: the status row of the six states at 150, 80 and 44 equals the artboard's (English), compared by role grid; D2 for every width from 20 to 200 the rendered row has
visible width exactly the width (no overflow, no short row) and drops segments in the stated order (monotonic: a wider width never shows fewer segments); D3 cost and context percent are present at every width at or above 24; D4 context 79/80/94/95 percent change the number
role and add `!` at 80; D5 `none` depth: glyph and words remain, no color escape; D6 Spanish fixtures do not overflow and keep the separators at the same cells as English where the segments are the same; D7 model short-name table (claude, gpt, local ids) and a long unknown id is cut with `…`.
`test/tui/rule-row.test.mjs`: D8 golden rows for the six states and three tiers; D9 only `working` carries the gradient; exactly one accent owner per frame (unit a test re-run here with the real components); D10 state priority table: every pair of
simultaneous conditions gives the documented state; D11 `ui_prompt_start` kind `confirm` sets waiting with no card installed, and `ui_prompt_end` restores the previous state; D12 `agent_settled` after an assistant error leaves `stopped`, a new `agent_start` clears it; D13 the timer exists only while
working, is cleared on leaving it, and is absent with `QBIT_REDUCE_MOTION=1` (a fake clock, a call counter); D14 an idle session renders the bar at most once per second after the first frame (revision counter); D15 title writes are debounced to one per second and carry glyph and word.
`test/tui/editor.test.mjs`: D16 the editor's first line becomes the rule row, the last border is removed, the cursor marker survives, autocomplete lines stay below; D17 placeholders are drawn when empty and `getEditorText()` stays empty; D18 guard G4: a drifted editor render (borders not first and last) selects the widget fallback and the three rows still exist;
D19 with a foreign custom editor already installed the shell does not replace it; D20 the hook list calls `onKey` in registration order and stops at the first that consumes.
`test/tui/pin-editor.test.mjs`: D21 against the installed Pi: `Editor.render` of an empty and a multi-line editor has border lines first and last (guard G4).

## Byte and size budget

Model-facing bytes: 0 (the shell does not tell the model the state). Code about 300 lines (`state-machine.ts` 70, `status-bar.ts` 120, `editor.ts` 110), tests about 280. Per-frame: the bar and the rule row are
memoized by (revision, width, language, depth) and re-render at most 4 times per second while working and 1 per second otherwise; one frame at 150 columns under 300 style calls.

## Known limits

- The editor's border shape is a Pi internal behavior (guard G4); a Pi bump that changes it moves the rule row to the widget fallback until the guard is updated.
- Programs that ignore the OSC title (some embedded terminals) show no state in the title; the rule row is the primary place.
- Subscription logins that report $0 per turn show `$0.00` honestly (gap 8); the `sub` mark of the original ecosystem is not used until a provider flag is verified.
- Elapsed time counts the current agent run, not the whole task; a task that spans several runs restarts the clock, as in the artboard (`working 0:42`, then `working 1:12` in the worker view of the same run).
- The 250 ms timer redraws two rows; on a very slow SSH link `QBIT_REDUCE_MOTION=1` removes it.
- The status bar shows the dirty count only after unit b1; between steps 4 and 5 of the build order the narrow and phone rows lack `±N`, and the fixtures for those two tiers are marked pending until then.

## Built (d1, branch `feat/tui-d1`, not committed)

Files: `extensions/ui/{state-machine,status-bar,rule-row,editor,chrome}.ts`; `qbit-shell.ts` gains `deps.accent` and loads `chromeUnit`; `style.ts` `gradient` takes a `bg`; catalog key `hint.panel`
(`{panelKey} panel`, the narrow tier's hint, which no existing key carried). Tests D1 to D21 are in `test/tui/{status-bar,rule-row,editor,pin-editor}.test.mjs` with the artboard's mock
session in `chrome-fixtures.mjs`; the six states at 150, 80 and 44 equal the goldens by role grid (rule row, input row, status row).

Where the artboard and the text above disagree, the artboard (the specification, S6.1) was followed; the owner decides if the text should change:

- The wide rule row shows the hint (`/ commands · alt+p panel · alt+a workers`) in every state, not an empty rule; the worker view shows its keys there.
- The `›` prompt is `--accent` bold in ready, working, stopped and no model, and `--muted` while waiting (the text said the opposite for stopped and waiting).
- Inside the model segment ` · ` is `--text`, not `--muted`; the effort is written in full (`medium`) at the wide tier and abbreviated (`med`) from stage 2.
- The tier sets the starting stage of the status bar (wide: gauge and full model; narrow: percent and short model; phone: no model, branch without its first folder), as the artboard
  shows at 80 and 44 where a width-only rule would keep more; below that the width decides, one stage at a time.
- The no-model word is dropped at the phone tier (the rule row already says it).
- In the artboard the rail's `--panel` runs behind the right 40 columns of the rule row and the input row at 150. `RuleInput.rail` and `ChromeData.rail` paint that; it stays 0 until b1
  draws the rail, so there is no stray panel without a rail. The input text is also kept out of those columns.

Data gaps, shown absent: dirty count `±N` (b1; `ChromeData.dirty`), the fold row (b1; `ChromeData.fold`), the `✉ N` messages (j), the vim word on the rule (i2, formatting not specified), the error
category word in the title (no catalog strings for categories). Cost is absent until a priced assistant message exists; context percent is absent while Pi reports it unknown (right after
compaction); `off` thinking shows no effort. Cost counts assistant `message` entries only, not `usage` entries or summaries. Not ported: `lib/shell-prompt.ts`, `gentle-agent-status.ts`.
Other extensions' `setStatus` texts are no longer shown, because the footer is replaced.

---

# Unit d2: the banner, the recent sessions and the no-model screen

Second part of unit d, a separate commit after d1. Spec: states 01 "Idle" and 06 "No model configured" of `design/tui/01-ledger-rail.html`. Builds on d1, a, c (the card component) and e. Port: none (the banner is drawn from `design/system.md`; the mark is built from `╱ ╲ ▔ ▁ ▕ ▏`).

## Rule (d2)

1. **The banner is the idle screen's one accent** (the gradient wordmark) and is never shown once the session has content (`design/system.md`, "Banner"). When the first user message exists, the header is replaced by an empty one (zero rows).
2. **Recent sessions are this project's**, at most five, the current one excluded, newest first; one row each: title, date, cost when known. Cost is shown only when the whole session file was read (a file over 1 MiB shows no cost, never a partial number).
3. **Resuming is deliberate**: `tab` and `shift+tab` move the `▸` selection and `enter` on an **empty** draft resumes the selected session (S7.19). Pi's own arrow-key prompt recall keeps the arrows, so the two never fight; with text in the editor, `tab` and `enter` do what Pi does.
4. **No model is a first run, not an error**: the no-model card (kind `info`, `--accent` edge, label `first run`) with two ordered steps, `/login` then `/model`, under the banner; the rule row says `○ no model`; the prompt says what to type; error styling is not used.

## Trigger (d2)

`session_start`: `ctx.ui.setHeader(factory)` with the banner header when the session has no user message; `input` (first real user message) or a resumed session with content: header becomes empty; `model_select` and `session_start`: show or hide the no-model card; `terminal resize`: re-layout by tier.

## Effect (d2)

`extensions/ui/banner.ts` renders the three-row mark and the wordmark (`qbit-shell`, gradient across ten cells, light theme text-safe stops), the version (`--muted`) and the tagline (`tagline` keys; the phone tier uses the two-line `tagline.phone1` and `.phone2`; 16-color uses plain accent). `recent.ts` builds the list: the SessionManager listing API when Pi's SDK documents one for extensions (`sdk.md`, verify at build) or else the newest eight files of `<home>/sessions/--<path>--/` by modification time (the folder name rule of `session-format.md`); for each file the first line (the session header: id, time), the session name entry if present, else the first user message cut at 60 cells, and the cost sum when the file is 1 MiB or less. At most 64 KiB read per file for the title.
`/qbit:resume <session-file>` (registered here; palette group Session) calls `ctx.switchSession(path)` after checking that the path is a `.jsonl` inside `<home>/sessions`; the banner's `enter` runs it with `pi.sendUserMessage("/qbit:resume <path>", { expandPromptTemplates: true })` (documented way to dispatch an extension command from a key handler). Keys are handled in `QbitEditor.onKey` (d1 hook) only while the header is visible and the draft is empty.
The no-model card is `renderCard({ kind: "info", ... })` of unit c with the `nomodel.*` keys. The hint row below the sessions is `hint.idle` with the real bindings. At the wide tier the rail's empty sections show beside the banner, so the layout does not jump when the first task starts (the artboard's reason).

## Data it needs (d2)

| Data | Source | Today |
|---|---|---|
| Is there a user message yet | `ctx.sessionManager.getEntries()` and the `input` event | Pi yes |
| Recent sessions of this project | session files under `<home>/sessions/--<path>--/` or the SDK listing | Pi writes them; the shell reads them (a listing API for extensions to verify at build) |
| Model present | `ctx.model` | Pi yes |
| Version | `package.json` of the shell | yes |

## Tests (written first, d2)

`test/tui/banner.test.mjs`: D22 golden: idle at 150, 80 and 44 and no-model at the three widths, by role grid (English), including the wide tier's empty rail sections; D23 the wordmark gradient is the only accent at idle (unit a test) and the card edge is plain accent at no-model; D24 the header is empty after the first user message and after resuming a session with content; D25 `none` and 16-color depths keep the mark and the words; D26 Spanish fixtures fit the three widths.
`test/tui/recent.test.mjs`: D27 title and cost from fixture session files: named, unnamed, over 1 MiB (no cost), empty, malformed first line; D28 at most five, current session excluded, newest first; D29 reads are capped at 64 KiB per file for the title and nothing is written; D30 a project folder with no sessions shows `no recent sessions` (catalog key) and the hint only.
`test/tui/resume.test.mjs`: D31 `tab`/`shift+tab` move the selection only with an empty draft and a visible banner; D32 `enter` on an empty draft dispatches `/qbit:resume` once; with text it does Pi's submit; D33 a path outside `<home>/sessions` or not `.jsonl` is refused with a message; D34 after the first message the keys are Pi's again.
**Visual check**: D35 states 01 and 06 at the three widths (role grid and the Playwright look).

## Byte and size budget (d2)

Model-facing bytes: 0. Reads: at most 8 files, 64 KiB each for titles, up to 1 MiB for a cost. Code about 330 lines (`banner.ts` 70, `recent.ts` 80, `header.ts` 50, plus the pure card renderer `card.ts` 130 that unit c specifies), tests about 300 (200 for d2 and 100 for the card goldens C1 to C8, which move here). Unit d total: d1 580 + d2 630.

## Known limits (d2)

- `enter` on an empty draft is new behavior of the idle screen; a user used to pressing `enter` on nothing sees a session resume. The hint row says so and the selection is visible (`▸`).
- Recent sessions are this project only; a global list is `/resume` of Pi.
- A session file larger than 1 MiB shows its title and no cost; the number on the artboard is shown only when true.
- The banner is drawn from the system's characters; terminals with a font where `▔` and `▁` do not align show a ragged mark (the font recommendation of the system applies).

## Built (d2, branch `feat/tui-d2`, not committed)

Files: `extensions/ui/{card,banner,recent,header}.ts` (117, 22, 63 and 129 lines: 331 of the 330 estimated). `qbit-shell.ts` gains `deps.editorHooks` and loads `headerUnit`; `chrome.ts` hands those hooks
to the editor it installs; `editor.ts` passes the editor to `onKey(data, editor)`, so a hook can read the draft; `style.ts` gains `on` (text role over another token: the primary chip is `--bg` on `--accent`) and
`gradient(..., { at })` (a one-cell edge of the mark takes its own gradient step). Catalog keys `recent.none`, `resume.desc`, `resume.refused`. Tests D22 to D34 are in `test/tui/{card,banner,recent,resume}.test.mjs`
(the card goldens C1 to C8 moved here, as the plan says), plus `N1`/`N2` (no credential file is touched) and four small tests on `style`, `editor`, `i18n` and `skeleton`. They are about 600 lines against the 300 estimated:
the fixtures, the session files and the trace subprocess cost more than the estimate allowed. The idle and no-model frames at 150, 80 and 44 equal the goldens by role grid; a mutation (a one-space shift of the wordmark, another
edge color for the no-model card) makes D22, D23 and C1 fail.

Where the artboard and the text above disagree, the artboard (the specification, S6.1) was followed; the owner decides if the text should change:

- The no-model card's edge is `--warn`, not bold, with the title in `--text` bold (the golden), not kind `info` with an `--accent` edge. Only the wordmark is the strong accent there, which also keeps A16.
- The card is left-aligned after the screen's margin (2 cells, 1 on the phone), not centered; its box is at most 96 cells, and 72 for the no-model card (`CardSpec.max`). The verb column is the longest verb plus two
  (6 in English, as the golden; the plan's four cells would not hold `goes` and `size` as drawn).
- The hint row under the sessions is the artboard's `hint.idle`, which does not mention `tab` and `enter`; the selection is visible (`▸`) but nothing on screen says that `enter` resumes it.
- The wide tier: the header draws in the pane Pi gives it. At 150 columns with the rail (unit b1) that pane is 110, so D22 compares the first 110 columns; the rail's empty sections (columns 111 to 150 of the golden) are b1's.
- The first user message ends the banner through `message_end` of a user message, not `input` as the text says: a2's guard test forbids an `input` handler (it "could change what the model sees"); `message_end` is already listened to.
- `SessionManager.list(cwd)` is documented for extensions (`extensions.md`), but it streams every line of every file of the project and returns no cost, so the bounded scan the text names as the alternative is used. A session's date
  is its file's modification time.

No model: the screen decides from what Pi reports. The chrome unit's state machine derives `nomodel` from `ctx.model` and the `model_select` event; the header reads `bus.phase` and has no other source. No path is built to a credential file and
nothing is stat'ed, opened or read: `N2` runs the unit under the fs trace with a canary credential file in the home and finds no entry for it (`N1` shows the trace would have caught a stat). Limit: when Pi has a login but no model
selected, `ctx.model` is empty and the card still says `/login` first; the first step is then redundant, never wrong.

Data gaps, named, not faked: the version is the shell's `package.json` (`0.1.0-alpha.0`; the artboard's `v0.3.0` is mock data) and is not drawn when that file cannot be read; a session's cost is shown only for a file read whole (up to
1 MiB) and with at least one priced assistant message (`$0.00` for subscription logins, as in d1); `/qbit:resume` is registered but is not in a palette yet (unit f1 builds it, group Session); the rail beside the banner (b1).

Not run: the Playwright look at 1440 and 390 px (D35, `scripts/visual-report.mjs` is outside this part's files) and a real terminal. Not verified against a running Pi 1.6.0: that `setHeader` content sits where the artboard's first rows
are (the golden starts the banner on its third row, two blank rows from the top), that `sendUserMessage("/qbit:resume ...", { expandPromptTemplates: true })` from a key handler dispatches the command (documented, tested with a fake), and
that `tab` and `enter` reach `QbitEditor.handleInput` before Pi's own autocomplete on an empty draft.
