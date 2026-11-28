# qbit-shell TUI: task analysis

Traceability: spec P2 (TUI with the qbitdev identity: banner, theme, status bar, changes and tasks panel, live worker view, usage and cost, background jobs, notices as cards) and S6 (identity: qbitdev) of `qbit-ai/odd/tasks/product-parity.md`; decisions D45 (scope item 2), D48 (qbit-shell is the product on Pi) and D49 (answers: no telemetry, update announced never installed, owner-approved merges and releases). Design only. Visual language: `design/system.md`. Artboards: `design/tui/01-ledger-rail.html`, `02-status-band.html`, `03-ok-focus.html`.

## Who and in what situation

**The owner-operator.** A developer (today the owner, tomorrow "anyone", D48 and D49: public, MIT, one-command install) who leads coding work with an agent from a terminal. They are not typing most of the time: they hand over a task and the agent works for seconds to many minutes, with parallel workers and background jobs. They sit in a terminal that may be a full-screen window (150+ columns), a tmux pane or split (80 columns), or an SSH session from a phone or tablet (about 44 columns).

Their attention is split. They look at the terminal in glances between other work. The brand promise is also the product promise: the agent **asks for your OK before it acts** (brand: "agentes que piden tu OK", bit0). So the screen is judged by what it does in a two-second glance after a minute away.

## The one job

> While the agent works, know in one glance whether it needs me, and if it does, decide (allow, deny, redirect) without reading the transcript; if it does not, know that it is on track and what it is costing, and leave.

Everything else (reading diffs, steering, configuring) happens only when the user chooses to dig in, one key away.

## What they must see first, in this order

1. **Does it need me?** The agent is waiting for an OK, a login, or has stopped. A binary, unmissable state.
2. **If yes: the exact decision.** The command or change to approve, why the agent wants it, where it goes (local only, or a remote), and what happens on each answer. Enough to decide without scrolling.
3. **Is it moving?** What is happening now (task or worker) and for how long. A live element that stops being live when work stops.
4. **What changed?** Files touched and the size (`4 files +67 −4`), because the OK is a judgment about changes.
5. **What does it cost?** Session cost, context fill and, for subscription providers, the usage window. Budget protection is a reason to look, not decoration (D49 no telemetry: all numbers are local).
6. **Which workers and jobs run?** Count and state first, details on demand.
7. Everything else (version, model name, key hints) is quiet.

## Natural shape of the information

| Information | Shape | Rate of change | Where it belongs |
|---|---|---|---|
| Needs me / state | One state out of six, with a word and a glyph | Event | The one persistent place for state (rule row or status label) plus the card itself |
| The decision | A short form: run, why, goes, size, then 3 to 4 answers | Event | A card in the flow, or the center of the screen |
| Tasks | Ordered list with done folded; one in progress | Every few seconds | Panel section or one band row |
| Workers | A short list of named actors with state, time, tokens, cost | Seconds | Panel section; full thread behind a key |
| Jobs | A short list of commands with state and elapsed time | Seconds to minutes | Panel section |
| Changes | A tree or list of files with status and `+/−` | On edits | Panel section; diff behind a key |
| Usage and cost | A few numbers and two gauges | Per turn | Status bar (session cost, context) and the panel (windows, turn, cache) |
| Transcript | A scrolling log of prose and tool rows | Continuous | The main pane |

Rule: each fact appears once on a screen. Cost and context are in the status bar, so the panels do not repeat them; branch dirtiness is shown only when no panel shows the change list.

## Key screens and states

| State | The user's question | What must be on screen | What must not |
|---|---|---|---|
| **Idle** | What was I doing? How do I start? | Banner, recent sessions (one selected, enter resumes), the prompt, key hints | A wall of empty panels; hints repeated |
| **Agent working** | Is it moving, how long, how much? | The live element (rule, bar or now line), the current task, workers and jobs running, changes so far, cost | Anything that looks like it wants input |
| **Waiting for your OK** | What exactly does it want to do? Is it safe? | The decision card with bit0, the command, why, where it goes, the change summary, 3 answers with one primary | A second accent; the card hidden under other output; ambiguous keys |
| **Worker running** | What is this worker doing and is it going wrong? | Role, model, tokens, cost, elapsed; its steps as a live thread; stop and message keys; a way back | Losing the main session's state |
| **Error** | What happened, was work lost, what do I do? | One card in red: cause, what was kept, the one action (`/login`, retry, other model); tasks keep their state | A stack trace by default; a modal that blocks reading |
| **No model configured** | How do I get started? | Two ordered steps (`/login`, `/model`), empty states elsewhere that say why they are empty | A broken-looking empty UI; error styling for a normal first run |

Variants of every state by width:

| Width | Behavior |
|---|---|
| **Wide, 140+ columns** | Room for a side panel or a ledger of facts; the transcript keeps a readable measure. Test size 150 x 36 |
| **Narrow, under 100 columns** | No side panel. Live facts fold into one summary row (`2/5 tasks · 1 worker · 1 job · 4 files +67 −4`), the full panel is one key away (`alt+p`). Test size 80 x 26 |
| **Phone, about 390 px (44 columns)** | Shortest labels (`2/5 · 1w · 1j · 4f`), branch shortened, no mascot sprite (the name `bit0 asks` stays), cards wrap to the width. Test size 44 x 30 |

## Directions and what each bets on

| Direction | Bet | Best at | Weakest at |
|---|---|---|---|
| 01 Ledger rail | Everything live, always visible, at 140+ columns | Watching parallel work and changes | Making the OK unmissable (one card among the transcript); 40 columns lost |
| 02 Status band | One layout at any width; three fixed rows | Predictability and narrow terminals; no breakpoint jump | Detail (one line per concern); permanent 3 rows |
| 03 Focus on your OK | The question is the screen; panels are summoned | Deciding fast, calm | Seeing parallel work without asking |

## Success criteria

Checked on the mockups now and on the implementation later:

1. A person who looks away for a minute and looks back finds out within two seconds whether the agent waits for them (state word, glyph, and the card), in dark and light.
2. The decision card shows command, reason, destination and answers without scrolling, at 150, 80 and 44 columns.
3. At most one accent element per screen; bit0 appears at most once and only in the decision card.
4. No fact is duplicated on a screen; no line overflows at any tier.
5. Every state is readable without color (glyph and word).
6. All text is 4.5:1 or more on its surface.

## Gaps to verify against the backend (named, not faked)

The mockups assume the following exist in Pi plus the qbit-ai and qbit-shell extensions. Each is to be confirmed at implementation; where it is missing the artboard element is dropped, not invented.

1. A **permission request event** that carries the command, an optional reason from the agent, and a destination. The `why` and `goes` lines need the agent to supply them or the extension to derive them (for a `git push`, the remote). Without a reason, the card shows only run, goes and size.
2. **Per-worker** model, tokens, cost and elapsed time, and a live stream of the worker's steps (D45 "live worker view"). Cost for local models is unpriced: show tokens only.
3. **Subscription usage windows** (`5h`, `7d`, reset time) exist only for providers that expose them; for others the row is omitted, not zero.
4. **Changes** (files, `+/−`) come from Git against HEAD, including worktrees workers used; non-Git folders show no changes section.
5. **Background jobs** with state, elapsed time and exit code, and a notice when one finishes.
6. A **terminal width and color-depth** signal, to switch tiers and fall back from truecolor.
7. **Context window size** per model for the gauge.

## Decisions for the owner

1. Which direction (or a mix, for example 02's band below 140 columns with 01's rail above it).
2. The error and warning colors (`--err`, `--warn`): the brand has none; proposed `#FF6B6B` and `#FFC857` in dark, `#C62828` and `#8A5A00` in light.
3. UI language: English strings by default with a Spanish table later, or Spanish from the first release.
4. Whether the gradient `━` rule (the "live" accent) is acceptable on terminals without truecolor, where it falls back to three bands or plain cyan.
5. Whether the sprite of bit0 may be dropped under 60 columns (the name stays), or a one-row mini bit0 is wanted there.
6. Default light or dark: follow the terminal, or always dark with light opt-in as in the brand.
