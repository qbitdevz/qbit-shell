# Unit b: the right rail and its fold

Part of `00-plan.md`. Spec chain: P2 ("changes/tasks panel, worker view, usage/cost, jobs"); S6.1 (direction "1. Riel lateral": a right rail at 140+ columns with tasks, workers, jobs, changes
and usage; folds into one summary row when narrow). Specification: `design/tui/01-ledger-rail.html`, the six states at 150, 80 and 44 columns. Two parts, two commits:
**b1** layout host, rail frame, fold row, `alt+p` panel, tasks and changes; **b2** workers, jobs, usage and the worker view (`alt+a`). Builds on a, d, e.
Port: `lib/shell-sidebar-layout.ts` (technique only), `lib/shell-changes.ts` and the Git worker, `lib/shell-usage.ts` (parsing idea), see `00-plan.md` section 6.

## Rule

1. **The rail is a view over facts that exist elsewhere; it owns no state.** Each section reads one slice of the live state (unit a2 bus) filled by a named source. A section whose source is missing is
   empty with its words (`no tasks yet`, `clean`, `connect a model to see usage`), never invented.
2. **Wide, 140 columns or more, with guard G1 true and the setting `rail` not `off`: the rail is drawn**, 40 columns on the right, `--panel` surface, one-column inset, covering the transcript region only; the
   three chrome rows (rule, input, status) stay full width (the artboard). **Otherwise the facts fold into one summary row inside the rule row** (S7.3: the fold applies from 139 down, so 100 to 139 folds too).
3. **A fact appears once on a screen.** With the rail, the rule row carries no summary; without it, the fold row carries the summary and `alt+p` opens the full panel. Cost and context stay in the status bar and are not
   repeated by the rail (`design/tui/task-analysis.md`: "each fact appears once"); the rail's usage section holds only the windows, the turn and the cache.
4. **Sections, in this order**: tasks, workers, jobs, changes, usage. `workers` and `jobs` are drawn only when this session has any record; `tasks`, `changes`, `usage` always (their empty states, as in the idle state).
5. **Nothing wraps in the rail.** Every row is cut with `…` to 38 cells (the inset leaves 38 of 40), paths from the left keeping the file name.
6. **Reading is bounded and read-only.** The rail never writes a task file, never changes the Git state, and caps every read (below).

## Trigger

- **Layout**: `session_start`, and every render, check `tui.mode`, `tui.terminal.columns` and the identity of `tui.layoutRoot` (Pi re-mounts its own root when it switches between regular and fullscreen, which drops ours).
  If the conditions for the rail hold and it is not mounted, mount it; if they stopped holding, restore Pi's root. Resize across 140 mounts or unmounts on the next render.
- **Data refresh**, each source with its own trigger (a render never starts a read):
  - tasks: `tool_result` of `qbit_declare` and of `write` or `edit` on the task file path, `session_start`, and the end of each agent run.
  - changes: `tool_execution_end` of `write`, `edit`, `bash`, `agent_settled`, `session_start`; trailing debounce 500 ms, skipped while the user is typing (editor changed in the last 250 ms) and while another run of the same source is in flight.
  - workers: a 1 s poll while any record is `running` or the worker view is open, otherwise a directory-change check at `agent_settled` and `session_start`.
  - jobs: `tool_execution_start` and `_end` of `bash`.
  - usage: `message_end`, `after_provider_response`, `session_start`.
- **Keys**: `alt+p` (default; S7.8 gives the Windows and WSL default) toggles the rail at wide and opens the panel at narrow and phone; `alt+a` opens the worker view (b2); `esc` closes either.

## Effect

### b1. Layout host (`extensions/ui/rail-host.ts`)

Pi's fullscreen root is `VStack[ transcript ScrollView, dock VStack ]` (`chat-viewport.js`, plan section 4). The host reads the current root through the private `layoutRoot` field and the layout-node symbol, takes the two entries, and
builds `VStack[ HStack[ transcript(grow 1), rail(basis 40, no grow, no shrink) ], dock ]`, installing it with the public `tui.setLayoutRoot`. Mouse handling of the original root is kept (the transcript box and the dock still
receive their events; the rail gets none in v1). Guard G1 (plan section 4) must hold before any of this; on any thrown error the host restores the original root and marks itself failed for the session (`/qbit:status` shows `rail: unavailable (reason)`).
The host caches the rail's lines by a digest of its inputs (revision, width, language, depth, selection); an idle session re-renders the rail zero times per second after the first frame.

### The rail frame and sections (`extensions/ui/rail.ts`, `rail-sections.ts`)

Header row: `// ` in `--ok` (never bold), name in `--muted` bold, count right-aligned in `--muted`. Rows indent two cells under the header.

| Section | Header count | Rows (artboard) |
|---|---|---|
| tasks | `2/5` (done/total of non-dropped tasks) | `✓ 2 done` folded line; `◐ active title` (title in `--text` bold); `○ pending` (`--muted`); when the phase is waiting the active task is `◆` (`--accent`); when stopped it is `✗ title (paused)` (`--err`); a task the file marks blocked is `! title (blocked)` (`--warn`); dropped tasks are hidden. More than six open rows: the rest become `+N more` (`--muted`). Empty: `no tasks yet` |
| workers (b2) | `1 running`, or `3 done` when none runs | per worker: `◐ role   1:12` (state glyph, role, elapsed right-aligned), then a `--muted` detail row (last touched file, else the first edit surface, else the unit) and `14k tok · $0.21`; finished: `✓ explore   0:38` then `9k tok · $0.04`; failed or cut off: `✗` with the status word. `▸` marks the selected worker in the worker view |
| jobs (b2) | running count, else the number finished | `◐ npm test   0:41`; finished `✓ npm test   0:58`; failed `✗ npm test   0:58 · failed`. At most five finished. The artboard's "142 pass" is **not** shown: no source (gap 6) |
| changes | `4 files +67 −4` | `M src/update/check.js    +18 −3` (the letter is bold: `M` in `--warn`, `A` in `--ok`, `D` in `--err`, `R` and `U` in `--muted`; `+n` in `--ok` and `−n` in `--err`, both regular, as in the system's glyph table). Up to eight rows, then `+N more`. Empty: `clean` |
| usage | none | `5h   ━━━───── 41%   resets 2h 10m` and `7d   ━─────── 12%` **only when a provider parser supplied them** (gap 7); `turn   $0.12`; `cache hit   82%`. No model: `connect a model to see usage` |

Between sections one blank row only when height allows; when the rail is taller than the region (36 rows at the test size; one section can overflow), sections lower in order lose rows first: usage keeps two rows, then changes
shortens to `+N more`, then workers and jobs collapse to their header, tasks never lose the active row. Nothing scrolls in v1 (the rail is a ledger, not a list; the full lists are one key away in the panel and the viewer).

### The fold row (`extensions/ui/fold.ts`)

`foldRow(state, width, t)` returns the summary text for the rule row (unit d places it). Parts, each omitted when empty: `done/total tasks` when the task total is above zero; `N worker(s)` and `N job(s)` only for ones running now;
`N files +added −removed` when files changed; then `alt+p panel` (the real binding). Variants by width: the full text, the text without `alt+p panel`, the phone form `2/5 · 1w · 1j · 4f`, and nothing (the rule fills with `─`). The
artboard's exact outputs are the tests. Idle with nothing to count: only the hint.

### The panel (`extensions/ui/panel.ts`)

`alt+p` at narrow, phone or without the rail opens the five sections in one overlay (`ctx.ui.custom` with `overlay: true`, anchor `top-right`, width 40 or the whole width at phone, maxHeight the region above the dock, margin bottom
3 rows so the chrome stays visible). It captures input: up and down move a selection through sections' rows, `enter` on a changed file shows its diff in a second overlay (b1's only drill-down, `git diff HEAD -- <path>` capped at 200 KB and 4,000 lines, "too large, open it in your editor" beyond), `esc` or `alt+p` closes. At wide, `alt+p` toggles the rail; the setting `rail` (`auto`, `off`) is saved.

### b2. The worker view (`extensions/ui/worker-view.ts`), `alt+a`

An overlay over the transcript region (left of the rail at wide, so the rail stays; the artboard's state 04) showing: header `workers › role   running 1:12 · model · 14k tok · $0.21`, a rule, `brief  <the task text>`, one row per step
`0:03  ✓ read  src/update/check.js   0.1s` (time since start, state glyph, tool, target, duration or `+lines`), a failure line in `--err` when a step failed, and `returns  <what it returns>`. Keys: `up`/`down` select among workers, `s` stops the running worker, `m` moves focus to the input row (the text is sent to the main session as a steering message, as the artboard says),
`esc` returns. `s` needs the runner's cancel (gap below, guard G5); without it the key is not drawn.

## Data it needs

| Data | Source | Today |
|---|---|---|
| Open task file and its tasks | session entry `message` / role `toolResult` / `toolName: "qbit_declare"` / `details.declaration.taskFile` (qbit-ai `guards/task-state.ts` `rebuild`), then the file's `## Tasks` lines. A line is parsed by its state keyword: the first of `pending active blocked done dropped` after the id; the title is the text after the state (the pattern of `rules/task.md`; the product-parity task file shows `- P1 ... - pending - <title>`); if no text follows, the route | qbit-ai: yes (file and entry exist). Parsing is the shell's. Routine work has no declaration (empty state) |
| Git changes | `git status --porcelain=v1 -z`, `git diff --numstat HEAD`, and for untracked text files a line count (files up to 1 MiB, at most 64 files, 8 MiB total; binary by NUL in the first 8,000 bytes gives `+0`), each with a 2 s timeout, run by the shell with `execFile` in the session cwd and in each existing worker cwd | shell builds it; Pi gives none |
| Workers | `<home>/workers/<id>/run.json` (qbit-ai `RunRecord`: id, agent, unit, cwd, surfaces, model, status, turns, session, touched, startedAt, endedAt, report, error), read by directory listing, capped at 50 records, malformed files skipped | qbit-ai: yes (file format named in `delegation/runner.ts`; stable only per pin, guard G5) |
| Worker tokens and cost | the worker's Pi session file, `RunRecord.session`: sum of assistant `usage` and `cost`; tail read capped at 1 MiB, and from the whole file only the last 200 lines when larger | Pi's session format documents it; qbit-ai does not keep it on the record (gap 3). Local or unpriced models: tokens only, no `$` |
| Worker steps and brief | the same session file (tool calls, results, timestamps) and the run's task file in the worker folder | same (gap 4) |
| Stop a worker | qbit-ai's runner `cancel(id)` through the process-wide slot `Symbol.for("qbit-ai.delegation")` (`delegation/state.ts`) | qbit-ai internal slot, no public API (guard G5); otherwise the key is hidden |
| Jobs | Pi events `tool_execution_start/end` of `bash` (id, `args.command`, `durationMs`, `isError`) | Pi yes; real detached jobs: no (gap 6, owner decision 2) |
| Usage windows | `after_provider_response` headers, parser per provider verified live at build | gap 7: rows omitted until a parser exists |
| Turn cost and cache hit | the last assistant `usage` (input, output, cacheRead, cacheWrite, `cost.total`); cache hit is `cacheRead / (input + cacheRead)` | Pi yes |
| Elapsed times | `Date.now()` against the stored start | yes |

## Tests (written first)

`test/tui/fold.test.mjs`: B1 the artboard's fold strings at 80 columns (`2/5 tasks · 1 worker · 1 job · 4 files +67 −4 · alt+p panel`, `5/6 tasks · 4 files +67 −4 · alt+p panel`, `3/5 tasks · 4 files +67 −4`, and idle hint only) and at 44 (`2/5 · 1w · 1j · 4f`, `5/6 · 4f`, `3/5 · 4f`); B2 parts with zero running are omitted; B3 edge widths 59, 60, 99, 100, 139, 140 pick the documented tier; B4 Spanish plural and form fit; B5 for every width from 20 to 139 the result fits the slot the rule row offers.
`test/tui/rail.test.mjs`: B6 golden: the rail columns (110 to 149) of the six states at 150 equal the artboard's cells by role grid, including the section headers, counts, glyph colors, `▸` in the worker state, and the empty states of idle and no model; B7 section rules (workers and jobs only when non-empty; tasks, changes, usage always); B8 row cutting: every row is at most 38 cells, long paths keep the file name, a 120-cell title ends with `…`; B9 overflow policy: with 80 changed files and 30 tasks the rail is exactly the region height, the active task row stays, `+N more` lines are right; B10 the glyph and word of each task state in `none` depth; B11 re-rendering an unchanged state returns the same array (identity) and calls no source.
`test/tui/rail-host.test.mjs`: B12 mount builds `VStack[HStack[transcript, rail], dock]` from a fake root of the pinned shape and calls `setLayoutRoot` with it; B13 at 139 columns no rail and the original root is restored; at 140 the rail returns; B14 a foreign root (different shape, regular mode, version mismatch) leaves the original and marks the host unavailable with a reason; B15 an exception while mounting restores the original root; B16 a re-mount of Pi's own root (mode switch) is detected on the next render and our root is re-installed; B17 the transcript width is `columns - 40` and the dock stays full width; B18 pin test against the installed Pi (guard G1): `createChatViewport` root shape, `setLayoutRoot` presence, `layoutRoot` field name, and the layout-node symbol contract.
`test/tui/tasks-source.test.mjs`: B19 parse of the template of `rules/task.md` and of the product-parity file style (`- P1 ... - pending - title`), states and titles; B20 dropped hidden, done folded; B21 no `qbit_declare` entry gives the empty state; B22 a task file path outside the cwd or with `..` is refused; B23 file larger than 64 KiB is read to the cap and the parse is the part read; B24 the file is never opened for writing (fs spy).
`test/tui/changes-source.test.mjs`: B25 against a temp Git repository: modified, added staged, untracked text, untracked binary, deleted, renamed give the right letters and counts; B26 non-Git folder hides the section; B27 caps (64 files, 1 MiB, 8 MiB) hold with a generated tree; B28 a Git command that exceeds 2 s is killed and the section keeps the last good value with no error line; B29 debounce: ten `tool_execution_end` events in 100 ms start one Git run; no run while typing; B30 no Git command in the 5 s after the first when nothing changed (counter).
`test/tui/workers-source.test.mjs` (b2): B31 records parsed from a fixture folder, running before finished, at most 50, a malformed `run.json` skipped; B32 tokens and cost summed from a fixture session file with a tail cap; an unpriced model gives tokens only; B33 a missing session file gives no token line; B34 `s` is hidden when the runner slot has no `cancel`, and calls it once when present (fake slot); B35 stopping asks nothing and refreshes the record.
`test/tui/jobs-source.test.mjs` (b2): B36 start and end events produce running and finished rows, at most five finished; B37 a failed bash is `✗ ... failed`; B38 elapsed uses `durationMs` when present.
`test/tui/usage-source.test.mjs` (b2): B39 `turn` and `cache hit` from a fixture usage; B40 no window rows when no parser matched; B41 a parser (once one exists for a verified provider) never keeps account details beyond the plan name.
`test/tui/worker-view.test.mjs` (b2): B42 golden: the worker view of the artboard at the three widths; B43 key handling; B44 `m` releases focus to the editor without closing the overlay.
`test/tui/panel.test.mjs`: B45 golden: the panel at 80 and 44 equals the rail's rows at the panel width; B46 `alt+p` at wide toggles the rail and saves the setting.
**Visual check**: B47 the role-grid comparison of plan section 5 for all six states at 150, 80 and 44, and the Playwright look at 1440 and 390 px (by hand, reported as run or not run).

## Byte and size budget

Model-facing bytes: 0. Persisted bytes: none beyond the `rail` setting. Reads per refresh: tasks 64 KiB, workers 50 `run.json` (about 2 KiB each) plus at most 1 MiB tail per running worker, changes bounded as above. Render: the rail is 40 columns by the region height; cached by digest,
a warm frame costs one array comparison; a cold frame under 4 ms in the test at 150 x 36 by call count (no clock). Code about 850 lines for b1 + b2 (430 and 420), tests 670.

## Known limits

- The rail is Pi-internal-dependent (guard G1); the panel overlay is the permanent fallback and has the same facts.
- No mouse on the rail in v1 (hover and click roles are gentle-shell's and are not ported).
- Between 100 and 139 columns the product folds although a 40-column rail would physically fit (S7.3: the transcript keeps a 100-column measure).
- The rail does not scroll; very long task or change lists show `+N more` and the rest is in the panel.
- Untracked files over 1 MiB and binaries show `+0`; the count is a convenience, Git is the truth.
- A worker's `run.json` format belongs to qbit-ai at the pinned commit; a qbit-ai bump re-runs guard G5.
- The usage windows (5h, 7d) of the artboard are absent until a provider parser is verified; the artboard's rows are shown as a gap, not simulated.
- In regular tuiMode (terminal scrollback) there is no layout root: the fold row and the panel overlay only.

## b1 as built (2026-11-29)

Built: the layout host and its pin test, the rail frame with the tasks and changes sections, the fold row, the panel with the diff drill-down, the tasks source and the changes source. Not built (part b2): workers, jobs and usage sections, their sources, the worker view. Where the artboard's grids and this unit's text disagreed, the grids won, because the exit criterion is the grid:

- No indent under a header (rows start at the header's column); the active task's title is `--text` and not bold; the glyph and its space carry the state color (`✗ ` in `--err`, `◆ ` and `◐ ` in `--accent`, `! ` in `--warn`) and the words `(paused)` and `(blocked)` are `--text`.
- The artboard's third fold string for the error state is `3/5 tasks · 4 files +67 −4 · alt+p panel` (the hint is there at 80 columns); the form without the hint appears only when the slot is too short for it.
- The fold row is composed from the catalog's `fold.full`, `fold.short` and `fold.phone`: each form is split at its ` · ` and a part is dropped when its counter is zero. Order of forms: full with hint, full, short with hint, short, phone; under 60 columns only the phone form. The rule row asks `fold(max, width)` and now also folds at 140 columns and more when no rail is drawn (rail off, regular mode, host unavailable); with a rail it keeps the wide hint.
- Refresh triggers use `tool_execution_start` and `tool_execution_end` (observe-only), not `tool_result`: the skeleton test forbids a `tool_result` handler because one can rewrite what the model sees. A declaration is read from the end event's `result.details.declaration.taskFile`; a write or edit is matched to the task file by the path its start event carried.
- The rail's height is the terminal rows less the three chrome rows; Pi's own dock may be one row taller (its spacer above the editor), in which case the last row of an overflowing rail is clipped by the layout.
- `/qbit:status` reads `deps.rail.status()`: `on`, `off` (setting, mode or columns) or `unavailable` with the reason.
- Untracked files have no `git diff HEAD` output: their diff view says `no diff to show`.
