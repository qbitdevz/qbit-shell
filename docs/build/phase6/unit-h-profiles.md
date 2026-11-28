# Unit h: model profiles with fallbacks

Part of `00-plan.md`. Spec chain: P3 ("model profiles with fallbacks"); D45 ("model profiles with fallbacks"); the owner's rule that he is never billed without knowing it (Working Agreement, "Free tier only"; here: a fallback never moves silently to a much costlier model).
Builds on c (cards: the warn notice and the error card chips) and f1 (the command and the palette). Port: gentle-shell `lib/model-fallback-policy.ts` (which errors move on, which never do, the cooldown idea), `lib/model-fallback-store.ts` (chain storage and validation),
`lib/model-fallback-notice.ts`, `lib/profiles-orchestrator.ts` and `lib/agent-profiles.ts` (profile names and the atomic JSON write only), `lib/model-price-ratio.ts` (price comparison). Not taken: agent personas and the session profile binding stack (P5 owns personas), per-agent chains.

## Rule

1. **A profile is the user's own named choice of models.** It holds: a main model and thinking level, an ordered fallback chain of up to four more models, and optionally a model per worker role (`explore`, `worker`, `verify`, `review`). Every model in it was named by the user; the shell never adds one.
2. **Nothing changes the model without a trace the user can read.** Using a profile, a fallback and a return are each one visible line (a notice card or a trace entry) naming the old and the new model and the reason.
3. **A fallback happens only for errors where another model can succeed**: `quota`, `auth`, `rate_limit`, `provider_unavailable`, `timeout`, `network` (after Pi's own retries). It **never** happens for `context_length` (another model may silently truncate or cost differently: the error card suggests `/compact`), `invalid_request`, a refusal, a user abort, or `unavailable` (the model id does not exist).
4. **At most one switch per message the user sends**, and never to a model that costs more than twice as much per token as the failed one **without asking** (the card with `y` allow once or `n` stay stopped). Models with no price in Pi's registry (local models) are never blocked by the price rule and are never counted as costlier.
5. **A failed model rests before it is tried again**: 30 minutes after `quota` or `auth`, 2 minutes after a transient error (the values of the source policy). A profile whose whole chain is resting stops with the error card and says when the first model is back.
6. **The chain applies to the main session.** Workers run in qbit-ai's own runner with one model per role (gap 14); `workers` in a profile writes that map into `settings.json` only on an explicit command and after a snapshot (below). A worker that runs out of quota ends cut off as it does today.
7. **Zero model-facing bytes.** Profiles are not shown to the model; the model does not know it was switched, except that the continuation message after a switch is the user-visible `Continue where you stopped.`

## Trigger

- `/qbit:profiles` (list), `/qbit:profiles use <name> [--default]`, `save <name> [--fallback a,b,c]`, `delete <name>`, `fallback <name> <a,b,c>`, `workers <name> role=model ...` and `default <name>|none`. Argument completion names profiles and the registry's models.
- `message_end` of an assistant message with `stopReason: "error"`, with `after_provider_response` (status, headers) remembered for that request: classify and maybe fall back. `agent_settled` when the run ended on that error (the switch is made when the run has stopped; a handler never switches mid-stream).
- `session_start` (startup only): apply the default profile unless the command line named a model (`--model`, `--models`, `--provider` found in `process.argv`); `model_select` (the user changed model by hand: the active profile name is dropped so the label never lies).

## Effect

### Storage (`extensions/control/profiles-store.ts`)

`<home>/profiles.json`, `{ schema: "qbit-shell.profiles/v1", default?, profiles: { <name>: { model, thinking?, fallbacks: [], workers?: { <role>: model }, note? } } }`. Names match `[a-z0-9][a-z0-9-]{0,23}`; at most 20 profiles; model references are `provider/id` strings checked against the registry when saved and when used (an unknown model is refused with the nearest names). Reads never throw; a malformed file is left untouched and reported in `/qbit:status`. Writes are atomic and `0600`
(same helper as unit a2). The file is added to the backup set like `qbit-shell.json`. The session records which profile it uses with `pi.appendEntry("qbit-profile", { name })`; on resume the entry is read back so the label and the chain continue.

### Using a profile

`use <name>`: look up the model objects in the registry, `pi.setModel(model)`, `pi.setThinkingLevel(level)` (clamped to what the model supports; the clamp is said), append the session entry, publish the profile name to the status bar (`sonnet-5-5 · med · work`, the short form of unit d keeps the name only when there is room). A profile whose main model has no usable credentials
stops at the first step with `no login for <provider>: run /login` and changes nothing. `--default` also writes `default`. With no argument `/qbit:profiles` shows a card: one row per profile (`▸` for the active one, name, main model and effort, number of fallbacks) and the last switch if any.

### Falling back (`extensions/control/fallback.ts`, `fallback-policy.ts`)

1. `classify(error, status, headers)` returns a category by status first (401 and 403 `auth`, 402 or quota words `quota`, 429 `rate_limit` unless the body says quota, 5xx and 529 or `overloaded` `provider_unavailable`, 408 `timeout`, connection errors `network`, 400 with context words `context_length`, other 400 `invalid_request`), then by message patterns (the regexes of the source policy, re-read at build against the providers actually used, noted in the test names).
2. If the category falls back and the active profile has a next model that is not resting and has credentials: compute the price ratio; if above 2 ask with the card (`Switch to <model>? It costs about <n>x more per token`), otherwise switch silently except for the notice below.
3. Switch: mark the failed model resting, `pi.setModel(next)`, append a `qbit-card` trace entry `⚠ <old> → <new> · <reason>` (and a warn card when the switch was an answer to an ask), set the "switched this prompt" flag, and send one continuation: `pi.sendUserMessage("Continue where you stopped.", { deliverAs: "followUp" })`. The flag is cleared by the next real user message (`input` event with a source other than `extension`), which is what makes it one switch per user message.
4. No next model, all resting, or the flag is set: do nothing; the error card of unit c appears, with the chips `r retry` and `m other model` and a line `Profile <name> has no model left; <first> is back at <time>`.
5. Return: nothing automatic. After the resting time the first model is simply available again; the next `use` or the next session start picks it. (An automatic return would be a second silent switch; S7.12.)

The continuation is the only thing the model sees, and it is the same sentence the error card's `r retry` sends. It is an English sentence in the user's turn, as if typed, and the session shows it as a user message line so the transcript tells the truth.

### Worker models (`workers`)

`workers <name> explore=<m> worker=<m> ...` stores the map in the profile. `use <name>` does not touch `settings.json`. A separate step, `/qbit:profiles apply-workers <name>`, shows a card with the keys it will set (`delegation.models.<role>`), takes a snapshot with `bin/backup.mjs` (reason `profiles apply-workers`), writes the keys with a read-modify-write that keeps every other key and the file's formatting rules (2-space JSON, trailing newline), and says that new worker runs use them. The role names and the settings key come from qbit-ai (`delegation/config.ts`, verified at build against the pinned commit; Phase 1 S2.3 shows the key).
If the file is malformed, nothing is written.

## Data it needs

| Data | Source | Today |
|---|---|---|
| Models, prices, credentials | `ctx.modelRegistry` (models, cost per million tokens, available models), `ctx.model` | Pi yes; local models unpriced (gap 12) |
| The error and its status and headers | `message_end` (`stopReason`, `errorMessage`), `after_provider_response` (`status`, `headers`) | Pi yes; headers depend on the provider |
| Switch and continue | `pi.setModel`, `pi.setThinkingLevel`, `pi.sendUserMessage` | Pi yes; a retry hook does not exist (gap 13) |
| Is this a new user message | `input` event `source` | Pi yes (qbit-ai uses the same, `guards/task-state.ts`) |
| Worker model keys | `settings.json` `delegation.models.<role>` read by qbit-ai (`delegation/config.ts`) | qbit-ai yes; one model per role, no chain (gap 14) |
| CLI model flags | `process.argv` of the Pi process | yes |

## Tests (written first)

`test/tui/fallback-policy.test.mjs`: H1 the category table: every status and message pattern gives its category; H2 `quota`, `auth`, `rate_limit`, `provider_unavailable`, `timeout`, `network` fall back, `context_length`, `invalid_request`, `unavailable` and aborts never do; H3 cooldowns: 30 min for quota and auth, 2 min for transient, a model back after its time (fake clock); H4 price ratio above 2 asks, at or below does not, an unpriced model never asks and is never "costlier"; H5 one switch per user message, cleared only by a real `input`.
`test/tui/fallback.test.mjs`: H6 error then settle switches to the next model, appends the trace, sends exactly one continuation; H7 no second switch when the next model also fails in the same prompt; the error card appears; H8 all resting: no switch, the card names the return time; H9 the price ask: `n` leaves the run stopped, `y` switches; H10 a model without credentials is skipped; H11 `model_select` by hand drops the active profile label; H12 a failure of `setModel` is reported and nothing else changes; H13 no UI: a switch to a model that is not costlier than twice and the continuation still work without a card (the trace entry is appended), because a headless run should survive a quota error; a switch that would need the price ask is not made and the error stands (nobody can answer).
`test/tui/profiles-store.test.mjs`: H14 name rules and limits; H15 unknown model refused with nearest names; H16 atomic write, `0600`, malformed file untouched; H17 file in the backup set; H18 the session entry restores the label on resume.
`test/tui/profiles-command.test.mjs`: H19 `use` sets model and thinking (clamped, said), appends the entry, updates the label; H20 `use` with no login changes nothing and says why; H21 `--default` writes; startup applies the default and skips it when `--model` is in argv; H22 `save` captures the current model; H23 `apply-workers` snapshots first, keeps every other key and the format, refuses on a malformed file, and asks for nothing when there is nothing to change; H24 every output string is from the catalog in both languages.
`test/tui/fallback-pin.test.mjs`: H25 against the installed Pi: `setModel`, `setThinkingLevel`, `sendUserMessage` with `deliverAs` and the `after_provider_response` event shape exist.
**Visual check**: H26 the profiles card, the warn notice of a switch and the price ask at the three widths (role grid, Playwright look).

## Byte and size budget

Model-facing bytes: 0 (the continuation sentence is a user turn of 31 bytes, sent only after a switch). Persisted: `profiles.json` under 8 KiB (a test caps it), one entry per profile use. Code about 400 lines (`profiles-store.ts` 90, `profiles-command.ts` 120, `fallback.ts` 110, `fallback-policy.ts` 80), tests about 300.

## Known limits

- Fallback needs Pi to have given up first (its own retries); the user waits for those retries.
- The switch is made after the run stops and continues with a message, so the partial turn that failed is not replayed; a tool call cut in the middle is the model's to redo (the continuation says to continue, and the model sees the session).
- No chain for workers (qbit-ai takes one model per role). A worker cut off by a limit is reported by qbit-ai as it is today.
- A subscription provider that reports a reset time exposes it only through headers some providers send; without it the resting time is the fixed one.
- The price rule uses Pi's registry prices, which can be out of date; a local or unlisted model is treated as unpriced.
- No automatic return to the first model (S7.12), by design.
- Writing the worker models changes the user's `settings.json` (after a snapshot) and only by an explicit command; that is the one place the shell edits a file it does not own.
