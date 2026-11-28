# Unit j: messages between sessions

Part of `00-plan.md`. Spec chain: P3 ("cross-session messages"); D45 ("messages between sessions"); S3 "Hablar entre sesiones". Builds on c (the card, the one-card queue) and f1 (commands, palette). Port: gentle-shell `lib/orchestrator-presence.ts` (same-user presence files with bounded synchronous I/O), `lib/orchestrator-message-card.ts`, `lib/session-messaging-grants.ts` (consent with a reason),
`lib/agents-messaging.ts`, `lib/agents-message-delivery.ts`, `lib/orchestrator-scope.ts` (what is in scope of "same project"). Not taken: agent-initiated messaging, the catalog and alias machinery, the task-alias protocol, the Herdr and Tower presence feeds.

## Rule

1. **The user sends, the user receives, in this phase** (owner decision 5; recommended). A message is sent by the user with `/qbit:send`; there is no tool for the agent to send one and none is added (zero model-facing bytes). The agent of the sending session cannot cause a message.
2. **Nothing reaches a model until the receiving user says yes.** An arriving message is shown in a card; `y` hands it to the agent as one clearly labeled user message, `n` discards it. A message that nobody answers stays in the inbox; it is never delivered by itself.
3. **Same user, same home.** Sessions find each other only through files inside the same qbit home (`QBIT_HOME`, default `~/.qbit-shell/agent`), under a folder only the user can read (`0700`, Windows ACL through `bin/private.mjs`). This is a convenience between a person's own terminals, not an authorization boundary against other processes of the same user; the README says so.
4. **Small and rate-limited.** A message is at most 2 KiB of text; a receiver keeps at most 20 pending and accepts at most 10 per minute from one sender; excess is dropped with one notice, not queued without bound.
5. **Text from a file is untrusted.** Names and text are sanitized (control characters and escapes made visible, length cut), the card shows exactly what the agent would receive, and the framing sentence says who sent it and that the user approved passing it on.
6. **Only one card at a time, and not over a question.** The inbox card has the lowest priority in the approvals queue of unit c: asks first, then error cards, then messages. A message that arrives while the agent works shows a counter and waits for `agent_settled`.
7. **No UI, no bus.** Print and JSON modes neither publish presence nor read the inbox. RPC mode publishes presence but shows no card, so its messages wait.

## Trigger

- `session_start` (tui and rpc): create the bus folders, write the presence file, start the heartbeat (every 10 s) and the inbox watcher (`fs.watch` on the session's own inbox folder with a 2 s poll as the fallback for filesystems where watch is unreliable; both `unref`'d). `session_shutdown`: remove the presence file and the inbox folder if empty, stop timers.
- `/qbit:send [session] <text>`, `/qbit:sessions`, `/qbit:inbox`. Argument completion for `<session>` lists live sessions (name, folder, state).
- `agent_settled` and `ui_prompt_end`: the queue may now show an inbox card.

## Effect

### Presence (`extensions/bus/presence.ts`)

`<home>/bus/sessions/<id>.json`: `{ v:1, id, pid, cwd, project (hash), name, startedAt, beat, state, version }`, written atomically (temp file in the same folder, mode `0600`, rename). `id` is the Pi session id when `ctx.sessionManager` exposes it (verify at build), else 16 random bytes in hex. `name` is `pi.getSessionName()` or the folder name. `state` mirrors the rule row (`ready`, `working`, `waiting`, `stopped`) so `/qbit:sessions` can show it; it carries no prompt text.
A reader treats a file as alive when its `pid` is alive (`process.kill(pid, 0)`; on Windows the same call) and `beat` is under 45 s old; readers delete files whose pid is dead and beat older than 5 minutes. Reads are bounded: at most 64 files, each under 4 KiB, malformed files skipped.

### Sending (`extensions/bus/send.ts`)

`/qbit:send` with no session opens a chooser of live sessions other than this one (name, folder, state, how long ago it started); with a session argument (name, or id prefix of at least 4 characters; ambiguous names are refused with the list) and the text, it writes
`<home>/bus/inbox/<recipientId>/<epoch-ms>-<senderId>-<rand>.json` `{ v:1, from:{ id, name, cwd }, text, t }` atomically. The sender sees `sent to <name>` (and `<name> is working: it will be shown when it stops` when the recipient's state is `working`). Text over 2 KiB is refused with the length. Sending to a session that has gone (no presence) is refused. No acknowledgement flows back in v1.

### Receiving (`extensions/bus/inbox.ts`, `extensions/bus/inbox-card.ts`)

The watcher reads new files (at most 20 per pass), validates the schema and the size, checks that the sender's presence file exists and is alive, applies the rate limit, and appends accepted messages to an in-memory pending list (the files stay until handled, so a crash does not lose them; the next start of the same session id finds them, which is rare since ids are per session, and unclaimed inbox folders of dead sessions are swept after 24 hours).
Visible effects, in order of intrusion: a `✉ N` segment in the status bar's left side (`--accent`, plain; added to unit d's left segments and tested here) and the same count in the terminal title; when the state is `ready` or after `agent_settled`, the inbox card:

```
╭─ message from api-work ─────────── ~/work/api ╮
│ please check that the new route is mounted   │
│  y  give it to the agent   n  discard   i  inbox │
╰───────────────────────────────────────────────╯
```

(card kind `info`; `y`, `n`, `i`; the right label is the sender's folder shortened; text wraps inside the box and is cut at 12 rows with `…`). `y` sends one user message to this session: `Note from another qbit session ("<name>", <cwd>); the user chose to pass it on:\n<text>` with `deliverAs: "followUp"` when the agent is running (it cannot be, by the rule above, but the option is set), and appends a trace entry. `n` deletes the file and appends a trace entry without the text. `i` opens the inbox list.
`/qbit:inbox` lists pending messages (sender, age, first line) and lets the user deliver (`enter`) or discard (`d`) each. A message older than 24 hours is dropped when seen.

### `/qbit:sessions`

A card listing live sessions: name, folder, state, time since start. Read-only. This is the only place presence is shown besides the chooser.

## Data it needs

| Data | Source | Today |
|---|---|---|
| This session's id and name | `ctx.sessionManager` (session id), `pi.getSessionName()` | Pi yes (the id accessor to verify at build) |
| Other sessions | the presence files | the shell builds it; Pi has no registry of running sessions |
| A private folder on every system | `bin/private.mjs` `makePrivate` (0700 on POSIX, ACL narrowed on Windows) | qbit-shell yes (Phase 2) |
| Process liveness | `process.kill(pid, 0)` | yes |
| Delivering text to the agent | `pi.sendUserMessage` | Pi yes |
| Idle and waiting state | the bus state of unit d | yes |

## Tests (written first)

`test/tui/presence.test.mjs`: J1 write, refresh and remove; the file is `0600` in a `0700` folder on POSIX and passes the ACL check on Windows through `bin/private.mjs` (skipped off Windows, as in Phase 2); J2 alive and dead detection with a fake `kill`; J3 sweep of files with a dead pid and an old beat, never of a live one; J4 the caps (64 files, 4 KiB) and a malformed file skipped; J5 `state` carries no text; J6 print and JSON modes write nothing, RPC writes presence only.
`test/tui/send.test.mjs`: J7 write is atomic (a killed writer leaves no half file in the inbox, only a temp file that is swept); J8 name resolution: exact, id prefix of 4 or more, ambiguous refused with the list, unknown refused; J9 refuses over 2 KiB and to a recipient without presence; J10 sending to a working session says it will wait; J11 the sender's own folder is not offered.
`test/tui/inbox.test.mjs`: J12 a valid message becomes pending and raises the counter; J13 malformed, oversized, unknown-sender and over-rate messages are dropped, the rate-limit notice appears once; J14 20 pending max; J15 the card appears only when idle, after `agent_settled`, and after an ask or error card has been answered (queue priority); never two cards at once; J16 `y` sends exactly one user message with the framing and the sanitized text, removes the file, appends a trace entry with the text; `n` removes the file and appends a trace without text; J17 escape sequences and control characters in name or text are visible escapes; J18 a file older than 24 hours is dropped; J19 no model-facing byte before `y`: the first request to the scripted provider is identical with 20 pending messages (differential); J20 `/qbit:inbox` lists, delivers and discards; J21 the watcher falls back to polling when `fs.watch` throws.
`test/tui/messages-two-process.test.mjs`: J22 two real Node processes with the same temp home (not Pi): A publishes, B sends, A's pending list shows the message within 3 s; stale A after `SIGKILL` is not offered after the 45 s beat window (fake clock).
`test/tui/messages-view.test.mjs`: J23 golden: the inbox card at the three widths (role grid), the `✉ N` segment in the status bar at the three widths without overflow; J24 Spanish fixtures do not overflow.
**Visual check**: J25 the card and the sessions list (Playwright look at 1440 and 390 px).

## Byte and size budget

Model-facing bytes: 0 before `y`; after `y` the approved text (at most 2 KiB plus a 90-byte frame) in one user message. Persisted: a presence file under 1 KiB per live session; inbox files under 3 KiB each, at most 20 per session; trace entries under 400 bytes. Code about 380 lines (`presence.ts` 110, `send.ts` 80, `inbox.ts` 110, `inbox-card.ts` 80), tests about 320. Timers: one heartbeat (10 s), one poll (2 s), both `unref`'d; the poll reads one directory listing.

## Known limits

- Same user, same machine, same home only. No network, no other users, no sessions with another `QBIT_HOME`.
- Not an authorization boundary: any process of the same user can write into the inbox folder; the receiving user's `y` is the control. The card shows the sender's name from the file, which a local process can choose; the folder shown is the sender's reported one.
- No replies, no read receipts, no delivery to a session that is not running, no history of messages beyond the trace entries.
- The agent cannot send. When the owner wants that, it needs its own approval flow and a tool (a model-facing cost), so it is a later piece.
- Presence of a process that hangs (alive but not rendering) looks alive until the beat is 45 s stale; the sender sees `working` or the last state.
- On network file systems `fs.watch` is unreliable; the 2 s poll covers it with that delay.
