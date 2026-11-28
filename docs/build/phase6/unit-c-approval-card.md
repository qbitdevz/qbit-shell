# Unit c: notice cards, and the "bit0 asks" approval card

Part of `00-plan.md`. Spec chain: P2 ("notice cards"); S6.1; the brand promise "the agent asks for your OK" (`design/tui/task-analysis.md`: the one job). Specification: `design/tui/01-ledger-rail.html`, state 03
"Waiting for your OK" (card with bit0, `y` `s` `n` `tab`), state 05 "Error" (red card, `l` `r` `m`) and the card of state 06 "No model configured" (the banner and the no-model card are built in unit d2 with the card component from here).
Components and cards: `design/system.md` ("Notice card", "Key chip", "bit0"). Builds on a, d, e. **Build split:** the pure box renderer `extensions/ui/card.ts` ("The card component" below) and its goldens C1 to C8 are built with unit d2 (build step 5), because the banner screen needs the no-model card; everything else here (ask card, error card, wrapper, queue, trace entries; tests C9 onward) is build step 9. Port: logic only from gentle-shell `lib/shell-card.ts` (box drawing and wrap helpers), `lib/native-choice-list.ts` and
`extensions/ask-user-choice.ts` (one-key answer handling). Its tones, neon and float styles and its consent components for review are not taken.

## Rule

1. **At most one ask card on a screen.** Concurrent requests queue first-in first-out; the card shows `+N waiting` on its right label. bit0 appears only inside the ask card, once, next to the words `bit0 asks`
   (`bit0 pregunta`). Below 60 columns the sprite is dropped and the name stays (S6.5, designer's default).
2. **The card shows the decision, not the log.** Rows `run`, `why`, `goes`, `size`, each **only when the shell has the fact** (`00-plan.md` gap 2); a row is omitted, never filled with a guess. Then one row of key chips, one primary
   (filled `y`). It fits the width without scrolling at 150, 80 and 44 (wraps inside the box).
3. **Destructive and guard questions always ask, every time.** The `s` chip (allow for this session) exists only for the shell's own mode asks (unit g), never for a qbit-ai guard confirmation (R44 and the others): a guard is
   asked again each time (S7.7, "destructive actions still ask").
4. **The card never answers for the user.** There is no timeout by default; a closed session, an aborted run, or an `AbortSignal` from the caller resolves as "denied" and removes the card.
5. **Every answer leaves a one-row trace in the transcript** (a TUI-only entry, no model context): `✓ allowed once · git push origin feat/update-notice`, `✓ allowed for this session · ...`, `✗ denied · ...`, `✗ denied and said: ...`.
   The text is cut at 200 cells and the secrets-looking parts are masked (below).
6. **Text from tools is untrusted terminal text**: control characters and escape sequences are shown as visible escapes (`\x1b`), never executed; lines are cut to the box.
7. Cards add no model-facing bytes (entries are `appendEntry`, rendered by `registerEntryRenderer`, which "do not participate in LLM context", `extensions.md`).

## Trigger

- **Ask card, from two feeds**, one component:
  1. *Guard and tool questions that go through Pi's `confirm`* (qbit-ai guards R44 and others: `ctx.ui.confirm(title, question)`, `guards/runner.ts`). At `session_start` the shell wraps `ctx.ui.confirm` on the runner's shared UI object (guard G2, plan section 4;
     the object is one plain object per runner, `extensions/runner.js` `wrapUIPromptContext`) with a function that queues a card. The wrapper is re-installed at every `session_start` (a session switch builds a new runner). When `ctx.mode !== "tui"` or `hasUI` is false the original runs.
  2. *The shell's own asks* (unit g Normal and Auto modes) call `approvals.request({source:"mode", tool, input, key})` directly.
- **Context for the rows**: the shell records every call at `tool_execution_start` (tool name, args, call id; kept until `tool_execution_end`). When a `confirm` arrives and exactly one call is between start and end, the card uses it for `run`. With several (parallel tools) the card shows the
  guard's question only and says nothing about which call. It cannot be wrong; it can be vague.
- **Error card**: `agent_settled` after an assistant message with `stopReason: "error"` (and `after_provider_response` status). **No-model card**: unit d2 asks for it when `ctx.model` is undefined. **Warn and info cards** (a fallback switched model, a message arrived from another session, an update notice): other units call `cards.notice(kind, spec)`.

## Effect

### The card component (`extensions/ui/card.ts`)

`renderCard({kind, title, label, rows, chips, sprite}, width, theme, t)` returns the rounded box (`╭ ╮ ╰ ╯ ─ │`), max 96 cells wide, centered in the available width minus the two-cell pad; the title and the edge in the kind color
(`ask` `--accent` bold edge, `warn`, `ok`, `err`, `info`); optional right label in `--muted`; body rows; a blank row; one chip row. Rows are `verb  text` with the verb in `--muted` in a column four cells wide; the text wraps inside the box to its own column. Chips: `' y '` on `--raised` in `--accent`
followed by its label in `--muted`; the primary chip is `--bg` bold on `--accent`. The sprite is the 4-row 8-column bit0 of the artboard (antenna node in `--ok`, hexagon and eyes in `--accent`), left of the rows; below 60 columns it is dropped and the rows start at the box edge. A box at 44
columns is 42 cells wide; the artboard's phone card is the golden.

### The ask card (`extensions/ui/ask-card.ts`)

Mounted with `ctx.ui.custom(factory, { blocked: { kind: "permission", message: title } })`, inline (it replaces the editor while pending, so the transcript stays above it and the rule row and the input row stay below, as in the artboard). The component renders the card, then the rule
row in the waiting state (`◆ waiting for your OK`, unit d) and the input row with the waiting placeholder. Keys:

| Key | Effect |
|---|---|
| `y` | allow once; resolves `true` |
| `s` | allow for this session (shown only for mode asks); resolves `true` and stores the key in the session memory of unit g |
| `n`, `esc` | deny; resolves `false` (for a mode ask, the tool is blocked with the reason `The user declined: <question>`) |
| `tab`, or any other printable key | starts the text mode: the typed text is the instruction. `enter` sends it: the call is denied and the text goes to the agent as a steering message (`pi.sendUserMessage(text, {deliverAs:"steer"})`) so it reads it before its next step. For a mode ask the text is also carried in the block reason. `esc` returns to the keys |
| `ctrl+c` | Pi's own interrupt, forwarded to the base behavior (the run aborts, the card resolves denied) |

`y`, `s` and `n` act only while the text is empty. A first character that is none of them starts the text mode; to write a sentence that begins with y, s or n press `tab` first. The chips row at narrow widths wraps as the artboard shows (`y allow once   s allow this session   n deny` then `tab say what to change`).

Rows built by `ask-context.ts`:

| Row | From | Today |
|---|---|---|
| `run` | the pending call: `bash` gives the first 3 lines of `args.command`; `write` and `edit` give `write <path>` and `edit <path>`; other tools their name and a 60-cell summary of the arguments; the guard's `question` when no call is attributable | Pi gives it (`tool_execution_start`) |
| `why` | **only** from a structured seam (gap 2); omitted today | qbit-ai does not pass it to `confirm` |
| `goes` | for `git push [remote] [ref]`: the remote name and `git remote get-url <remote>` with the userinfo part removed (`https://user:pass@host/x` shows `host/x`); for `curl`, `wget`, `ssh`, `scp`, `gh`: the host of the first URL or target. One Git or parse step, 1 s timeout, failure omits the row | the shell derives it |
| `size` | for push: `git rev-list --count <remote>/<branch>..HEAD` and `git diff --shortstat <remote>/<branch>...HEAD`, as `3 commits · 4 files · +67 −4`; for commit: staged shortstat; otherwise omitted | the shell derives it |
| label (right) | mode ask: `Normal mode asks before {what}`; guard: `qbit guard · {title}` (the guard's title, for example `Push`, `Recursive delete`) | yes |

Masking in the trace row (rule 5) and in any text the shell logs: `Bearer <token>`, `Authorization:` headers, `--password`, `-p<value>` after `mysql` or `psql`, `token=`, `key=`, `secret=`, `password=` and the URL userinfo part are replaced by `…` (`<masked>` in the catalog). The qbit-ai guards already refuse credential-looking commands (A12); this
is defense in depth for the trace.

### The error card (`extensions/ui/error-card.ts`)

Mounted like the ask card (blocking, so its keys can be single letters; `esc` dismisses it and returns the editor). Built from the last assistant error: status 401 or 403: `login expired` (chips `l /login`, `r retry`, `m other model`); 429 or a quota message: `limit reached` (`r retry`, `m other model`, plus the retry-after when the header exists); 5xx or overloaded:
`provider unavailable` (`r`, `m`); network failure: `offline` (`r`); context too long: `context full` (`c /compact`); anything else: `model stopped` with the provider's message cut to two rows. Body: what happened, what was kept (`files changed`, `tasks done of total`, from the rail's state: tasks stay as they were, the paused task is marked `✗` in the rail). `l` puts `/login` in the editor (an extension cannot run a Pi built-in directly, gap noted below),
`m` puts `/model` in the editor, `r` sends a continuation message to the agent (`Continue where you stopped.`, `pi.sendUserMessage`). Unit h adds the fallback chips when a chain exists.

### The trace entries (`extensions/ui/card-entry.ts`)

`pi.registerEntryRenderer("qbit-card", ...)` renders one-row entries (`✓`/`✗` glyph, outcome word, summary cut to the width, in `--muted` with the glyph in its state color). `pi.appendEntry("qbit-card", { kind, outcome, summary, ts })` at each answer. Resumed sessions re-render them.

### Queue and focus (`extensions/ui/approvals.ts`)

`approvals.request(spec) -> Promise<{decision, text?}>`: FIFO queue, one mounted component at a time, `signal`/`timeout` honored, an unmount on `session_shutdown` that resolves everything pending as denied. Exposes `pending()` for the status line and the rail (`◆` on the active task, unit b).

## Data it needs

| Data | Source | Today |
|---|---|---|
| The question and its title | `ctx.ui.confirm(title, message)` (qbit-ai guards) and `approvals.request` (unit g) | yes |
| The pending call | `tool_execution_start` (tool, args, id) | Pi yes |
| Reason from the agent (`why`) | structured qbit-ai event, not sent today | **gap 2** (seam asked of qbit-ai: `{id, title, question, reason, detail, tool, input}` on `pi.events` before the `confirm`) |
| Destination and size of a push | `git remote get-url`, `git rev-list`, `git diff --shortstat` | the shell derives it; Pi gives none |
| The error and its status | `message_end` (`stopReason`, `errorMessage`), `after_provider_response` (`status`, `retry-after`) | Pi yes (headers depend on the provider) |
| Kept work (`files`, `tasks`) | rail state (unit b) | built in b |
| Running Pi's `/login` or `/model` | none from an extension | the card fills the editor with the command (gap, below) |

## Tests (written first)

`test/tui/card.test.mjs`: C1 golden: the ask card at 150, 80 and 44, the error card at the three widths, the no-model card at the three, by role grid, with the artboard's English; C2 the box is never wider than 96 or than the width minus pad; C3 below 60 columns the sprite is gone and `bit0 asks` stays; C4 a row longer than the box wraps inside it,
a word longer than the column is cut with `…`; C5 exactly one strong accent (card edge) in the waiting frame; C6 `none` depth keeps glyphs, words and the edge characters; C7 Spanish at 44 does not overflow and the chip letters stay at the same cells; C8 the primary chip is one per card.
`test/tui/ask-card.test.mjs`: C9 `y` resolves true and appends a trace; `s` resolves true and stores the session key; `n` and `esc` resolve false; C10 `s` is not offered and not accepted when the source is a guard; C11 typing `x` starts the text mode, `enter` resolves false and sends one steering message with the text; `tab` then `y` types a `y`; C12 `y` after text started is a letter; C13 a second request while one is mounted queues and shows `+1`, and is mounted after the first resolves; C14
`signal` abort resolves false and unmounts; C15 `session_shutdown` resolves all pending as denied; C16 `ctrl+c` reaches the base handler; C17 the `custom()` call carries `blocked.kind` `permission`; C18 two answers in a row produce two trace entries and none enters model context (a fake session records `appendEntry` only).
`test/tui/ask-context.test.mjs`: C19 `run` for bash, write, edit, an MCP-style tool name; C20 one pending call is attributed, two are not; C21 `goes` for `git push origin main` in a temp repo with a remote of every URL shape (https with userinfo, ssh `git@host:path`, local path) never shows userinfo; C22 `size` from a temp repo; C23 a Git failure or a 1 s timeout omits the row and still shows the card; C24 text with `\x1b[31m` and `\r` is shown as visible escapes; C25 masking of the patterns listed.
`test/tui/confirm-wrap.test.mjs`: C26 the wrapper replaces `confirm` on a fake runner object shaped like Pi's and a second fake context obtained from the same runner sees it; C27 the original is called when `mode` is not `tui`; C28 re-installation after a new runner; C29 a handler that calls the original `confirm` captured before the wrap is not double-wrapped; C30 `ui_prompt_start` (from the nested `custom`) still marks `waiting`.
`test/tui/pin-confirm.test.mjs`: C31 against the installed Pi: `runner.uiContext` is a plain extensible object, `confirm` is a function, and `createContext().ui` returns the same object each time (guard G2). A failing pin test degrades to Pi's native dialog (C32, tested with the guard forced false: the native `confirm` runs, the rule row still says waiting).
`test/tui/error-card.test.mjs`: C33 each status class gives its title, chips and kept-work line; C34 `l` and `m` fill the editor with `/login` and `/model` and do not run anything; C35 `r` sends exactly one continuation and clears `stopped`; C36 `esc` returns the editor and keeps `stopped`.
**Visual check**: C37 role-grid and Playwright look for states 03 and 05 (and 06 in d2) at the three widths.

## Byte and size budget

Model-facing bytes: 0 (`appendEntry` only; the steering message after `tab` is the user's own text). Persisted: one entry of at most 400 bytes per answer. Code about 400 lines in all (`card.ts` 130, built with d2, then `ask-card.ts` 90, `ask-context.ts` 90, `error-card.ts` 50, `approvals.ts` 40), tests about 360; 270 and 260 of them are build step 9. Git calls: at most 3 per card, each 1 s timeout, none while the card is idle.

## Known limits

- The card wraps `confirm` only. `qbit_ask` uses `select` and `input` (`guards/a06.ts`), which stay Pi's native dialogs; the rule row still says waiting. A card variant with option chips is a later piece.
- `why` is absent until qbit-ai passes it. Until then the card has `run`, `goes`, `size` and the guard's question; the artboard's four-row card appears only for pushes.
- Several parallel tool calls waiting at once cannot be attributed; the card says what the guard asked, not which call.
- An extension cannot run Pi's built-in `/login` or `/model`; the card puts the command in the editor and the user presses `enter`.
- The error card steals `l`, `r` and `m` while it is open; the user presses `esc` first to type a new prompt.
- The wrapper mutates a Pi object that is not documented as extensible (guard G2); a Pi version that freezes or copies it turns the card off and nothing else.
- A guard question in a non-TUI mode is not shown (no UI), exactly as before.
