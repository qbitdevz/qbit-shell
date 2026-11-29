# Unit a: theme, tokens, and the package skeleton

Part of `00-plan.md`. Spec chain: P2 (identity, theme), S6 (qbitdev), `docs/decisions.md` S6.3 and S6.4 (dark default, light opt-in,
error and warning colors approved). Visual source: `design/system.md` (tokens, gradient, fallbacks, contrast, glyphs).
Two parts, built as two commits: **a1** tokens, styles and Pi themes; **a2** the package skeleton, the settings store, the live
state bus and the golden harness.

## Rule

1. Every color the shell draws is a token of `design/system.md`; no hex or SGR number appears outside `extensions/ui/palette.ts`.
   A test greps the source for `#[0-9a-f]{6}` and `\x1b[` outside the palette and the style module and fails on a match.
2. Dark is the default (S6.3). Light is chosen by the user (`/qbit:theme light`, or `qbitShell.theme` in `qbit-shell.json`); the shell
   never follows the terminal's background on its own. If the user's Pi `settings.json` already names a `theme`, the shell does not
   override it (the user's choice wins); `/qbit:status` says which theme is active and why.
3. Exactly one strong accent element per screen (`design/system.md`, "The one accent per screen"). The chrome components never draw the
   gradient themselves: they ask `accent.claim(owner)`, and the arbitration is in one place (below).
4. Every state has a glyph and a word, never color alone; `NO_COLOR` keeps glyphs, words, bold and underline (`design/system.md`, Contrast rule 3 and 5).
5. The theme code adds no model-facing byte (plan rule 1).

## Trigger

- `session_start` (any mode with UI): load `qbit-shell.json`, resolve the theme, call `ctx.ui.setTheme("qbit-dark" | "qbit-light")` unless rule 2 applies, install
  the chrome that unit d and b provide. In RPC, print and JSON modes nothing is drawn.
- `/qbit:theme dark|light` (registered by unit f1 through the registry; the effect lives here): `setTheme`, store, repaint.
- Terminal color depth is resolved once at start and never again (it does not change inside a session). `QBIT_COLOR=truecolor|256|16|none`
  overrides detection (used by tests and by users with a wrong `COLORTERM`).

## Effect

### a1. Palette and styles (`extensions/ui/palette.ts`, `style.ts`, `depth.ts`)

- `palette.ts`: the twelve color tokens of `design/system.md`, dark and light, each as `{hex, c256, c16, origin}`, plus `gradient` stops (dark 3 stops, light 3
  stops, 24 steps, three-band 256 `33, 81, 84`, 16-color `cyan`). The 16-color column is the mapping of the system's "Fallbacks and modes" table (accent
  bright cyan, ok green, warn yellow, err red, muted bright black; panels become a rule). It is derived data of `design/system.md`, written once, and a test
  compares the hex of every token with the markdown table (parsed) so the two cannot drift.
- `depth.ts`: `detectDepth(env, tui)` returns `truecolor | 256 | 16 | none`. Order: `NO_COLOR` set and non-empty gives `none`; `QBIT_COLOR`; Pi's
  `getTerminalColorMode()` says `truecolor` or `256color`; if it says `256color` and `TERM` is `linux`, `vt100`, `xterm` or `screen` with no `256color` in it, and `COLORTERM` is
  empty, the depth is `16`. Pi has no 16-color mode (plan section 4), so `16` exists only in the shell's chrome.
- `style.ts`: `style(role, text, {bold, underline, depth, theme})` returns SGR-wrapped text, resetting at the end of each call. Roles are the tokens
  (`bg panel raised line track text muted accent info ok warn err`) plus `gradient(text, width)`. `none` returns the text with bold or underline only. Light uses
  the `--gradient-light` stops. Backgrounds (`panel`, `raised`) are omitted at 16 and `none` and replaced by a rule where the system says so. A `transparent` option
  (setting `qbitShell.transparentChrome`, default false) leaves `panel` and `raised` unpainted, as the system's "Transparent chrome" row allows.
- `accent.ts`: `claim(owner, priority)` and `release(owner)` for the single strong accent. Priority order from the artboard states: `idle` wordmark, `working` live rule,
  `waiting` the card edge, `error` none (red is a state, not the accent). When two owners claim, the higher priority wins and the other draws its plain variant.
  A test renders the six states and counts strong-accent elements (gradient cells or bold-accent card edge) and requires exactly one, and zero in `error`.
- `themes/qbit-dark.json`, `themes/qbit-light.json`: Pi themes (schema in `themes.md`) made from the tokens so Pi's own UI (messages, tool boxes, editor, markdown,
  diffs) matches. Mapping: `accent` to `--accent`, `text` to `--text`, `muted` to `--muted`, `dim` to `--track` raised to the 4.5:1 floor (Pi's `dim` carries text,
  and the system forbids text in `--track`; so `dim` takes `--muted`), `border` and `borderMuted` to `--line`, `success` to `--ok`, `error` to `--err`,
  `warning` to `--warn`, `selectedBg` to `--raised`, `toolPendingBg` and `toolSuccessBg` to `--panel`, `toolErrorBg` to `--panel` with `error` text; Markdown, syntax and diff
  roles from the same tokens with the minimum contrast the system states. `appearance` set to `dark` and `light`. The themes pass Pi's schema and a contrast test
  (every text token on every background token of its theme is 4.5:1 or more, WCAG 2.x formula as the system's table).

### a2. Skeleton, settings store, live state, harness

- `extensions/qbit-shell.ts`: default export `(pi) => void`. Registers, in order: store, state bus, theme, then each later unit's `register(pi, deps)` guarded by a feature list
  (a unit that does not exist yet is skipped). Anything that throws inside one unit is caught, reported once with `ctx.ui.notify(t("shell.unitFailed", {unit}), "warning")` and
  the others keep loading. No unit may touch another's internals; they talk through the bus and the registry.
- `package.json` (root) gets the `pi` manifest and the extra `files` entries; `bin/launch.mjs` passes `-e <qbit-shell root>` second (qbit-ai stays first, so its
  guards register first and the shell's `tool_call` handlers run after them). `bin/resolve.mjs` gains `resolveShellRoot()` (the root of this version folder). Tests:
  `test/launch.test.mjs` keeps passing with the extra argument; the release builder's file list test includes `extensions/` and `themes/`.
- `state/store.ts`: `<home>/qbit-shell.json`, `{ schema: "qbit-shell.settings/v1", language, theme, transparentChrome, rail, permissionMode, vim, history, ... }`. Reads never throw
  (malformed gives defaults and one `warn` line in `/qbit:status`, and the file is not overwritten until the user changes a setting, then the previous file is snapshotted with
  `bin/backup.mjs`). Writes: temp file in the same folder, mode `0600`, rename (port of the pattern in gentle-shell's `permission-mode-policy.ts`). The file is added to
  `configFiles` of `bin/backup.mjs` (one line, with the test) so backups and `doctor` cover it.
- `state/bus.ts`: a tiny typed event emitter plus a snapshot object (`QbitState`): `{ phase: idle|working|waiting|stopped|nomodel, waitingSince, tasks, workers, jobs, changes,
  usage, mode, profile, language, depth, width, tier }`. Units publish their slice; renderers read it; every publish bumps a revision so components can cache by digest.
  `tier` is `wide` (>= 140), `narrow` (60 to 139) or `phone` (< 60) computed from `tui.terminal.columns`; edges 139/140 and 59/60 are asserted in tests. (S7.3: 100 to 139 folds.)
- Golden harness (`test/tui/`): `scripts/extract-artboard.mjs` (described in plan section 5.2), `test/tui/grid.mjs` (`parseAnsi(lines, depth) -> cells`, `toTokens(cells, palette)`,
  `diffGrid(a, b) -> string`), `test/tui/fixtures/*.json` (the six states' data, copied from `design/tui/_src/content.mjs` values by a script, not by hand), and
  `scripts/visual-report.mjs`.

### a2 as built (2026-11-29)

- Built: `extensions/qbit-shell.ts` (units registered in order: state, theme, then `LATER_UNITS`; a throwing unit is named once at the next session start),
  `state/store.ts`, `state/bus.ts`, `ui/theme.ts`, the `pi` manifest, `resolveShellRoot()`, the second `-e` in `bin/launch.mjs`, `qbit-shell.json` in `bin/backup.mjs`,
  `extensions/` and `themes/` in the release file list, `scripts/extract-artboard.mjs`, `test/tui/grid.mjs` and 18 goldens in `test/tui/golden/`.
- Golden files are named by the artboard's own state ids: `idle`, `working`, `ok` (waiting for your OK), `worker`, `error`, `nomodel`. A golden stores rows as text plus
  runs `[length, fg, bg, bold]` (a cell-per-object file would be about 2.6 MB); `cellsOf()` expands it to `{ch, fg, bg, bold}`.
- Settings: `permissionMode` stores `normal` or `auto` only (YOLO is never saved, S7.9). A stored `dark` cannot be told from the default, so `/qbit:status` says "default (dark)" for both.
- A16 runs on the artboard's goldens now (one strong-accent element per state, none in `error`); the same check on rendered frames lands with units d and b.
- A27 compares the whole first request body; the run with the shell proves the package loaded through the warning it prints for a malformed `qbit-shell.json`.
- Gradient ambiguity: its end stops and 256-color bands equal the info, accent and ok tokens, so a parsed frame names those cells by token; `diffGrid` accepts an expected
  `gradient` cell there. Interior steps parse to `gradient`.
- Deferred to the units that have something to render: `test/tui/fixtures/*.json` (with their script) and `scripts/visual-report.mjs` (d1 onward); the unit-failed copy moves to the catalog with unit e.

## Data it needs

| Data | Source | Today |
|---|---|---|
| Terminal width, color mode | `tui.terminal.columns`, `getTerminalColorMode()`, env | Pi yes; 16-color: shell's own (gap 9) |
| User's theme choice | `pi.getSettings().theme` | Pi yes |
| Token values | `design/system.md` | yes, parsed in a test |
| Home folder | launcher (`QBIT_HOME`) | qbit-shell yes |

## Tests (written first)

`test/tui/palette.test.mjs`: A1 every token hex equals the markdown table; A2 dark and light each have all twelve tokens; A3 contrast of each text token on each surface is 4.5:1
or more for dark and light, computed with the WCAG formula (the numbers of the system's table within 0.1); A4 `--line` and `--track` are never used as text color by any style
call (a style spy over a full render); A5 256-color picks equal the table.
`test/tui/depth.test.mjs`: A6 `NO_COLOR` wins over `QBIT_COLOR`; A7 each override; A8 `TERM=linux` no `COLORTERM` gives 16; A9 truecolor passes through.
`test/tui/style.test.mjs`: A10 `none` returns text with no color escape and bold only on the title role; A11 `gradient` over 10 cells has 10 distinct stops at truecolor, three bands at 256, one color at 16;
A12 light gradient uses the text-safe stops; A13 every call ends with a reset; A14 a style call over a string with an embedded escape does not leak color into the next cell.
`test/tui/accent.test.mjs`: A15 one claim wins by priority; A16 exactly one strong accent in each of the six states and none in `error`; A17 releasing restores the plain variant.
`test/tui/themes.test.mjs`: A18 both theme files pass Pi's schema (loaded with `loadThemeFromPath`); A19 the contrast check of A3 on Pi's roles; A20 no custom key outside the schema.
`test/tui/store.test.mjs`: A21 defaults on missing file; A22 malformed file gives defaults and is not rewritten; A23 a write snapshots first, is atomic (a killed temp file leaves the old file),
mode `0600` on POSIX; A24 the file is in the backup list.
`test/tui/skeleton.test.mjs`: A25 a unit that throws does not stop the others and notifies once; A26 `launch` passes both `-e` in order; A27 first request with and without the shell is byte-identical
(scripted provider); A28 no-UI modes draw nothing and register nothing that blocks.
`test/tui/golden.test.mjs`: A29 the extractor output equals the committed goldens (so the HTML and the goldens cannot differ); A30 18 goldens exist with the expected sizes; A31 `diffGrid` reports the first
differing cell with row and column.

## Byte and size budget

Model-facing bytes: 0. Source: about 560 lines of code and 520 of tests in a1 and a2 together with the table in plan section 3. Files on disk: `qbit-shell.json` under 4 KiB (a test caps it; settings
written are only scalars). Render: `style()` is allocation-light and memoized per (role, depth, theme); a frame of 150 x 36 makes under 600 style calls from cache.

## Known limits

- Pi's own widgets on a 16-color terminal use Pi's 256-color approximation; only the shell's chrome honors 16 colors.
- Light mode is opt-in and untested on terminals with a dark background image (the system's transparent mode is the only mitigation).
- The depth guess for 16 colors depends on `TERM` and `COLORTERM`; a terminal that lies needs `QBIT_COLOR`.
- The Pi theme file cannot express the gradient, `raised` or `track` roles (Pi's schema is strict); those exist only in the chrome.
- Truecolor in tmux needs `COLORTERM=truecolor` set by the user; documented in the README when built.
