# Unit i: prompt history and Vim editing

Part of `00-plan.md`. Spec chain: P3 ("history and Vim"); D45 ("prompt history and Vim"). Two parts, two commits: **i1** prompt history; **i2** Vim editing. Both extend the one editor class of unit d (`QbitEditor`, its `onKey` and `decorate` hook list) and register their commands in the catalog of unit f1.
Port: **i1** gentle-shell `extensions/history/index.ts`, `store.ts`, `session-scan.ts`, `selector-helpers.ts`, `atomic-write.ts`, `hide-prompts.ts`, `load-shared-history.ts`, trimmed to about a third (those files carry `SPDX-FileCopyrightText: 2026 ExoPro. Inspired by @jasonish/pi-prompt-history`, MIT: the notice goes into
`THIRD_PARTY_NOTICES.md` with the unit and the original project's own notice is checked at build, plan section 6); **i2** gentle-shell `lib/vim-normal-engine.ts`, `lib/vim-operator-engine.ts`, `lib/vim-policy.ts` for the command grammar and the table of motions. **Not taken in i2**: `lib/vim-editor-adapter.ts` (an adapter over Pi's private editor state, audited by its authors against Pi 1.6.0 and 1.6.1; S7.13
chooses the translator below instead, which touches no private state) and `lib/vim-visual-engine.ts` (visual mode is outside v1).

## Rule

### i1. History

1. **Local only, on by default, one switch to turn it off and one command to erase it** (owner decision 3). Nothing is sent anywhere (D49.8). Pi already keeps every prompt inside its session files; the history is an index of what the user typed, not a new kind of data.
2. **It records prompts the user typed**, not slash commands, not messages from extensions or other sessions (`input` events whose source is `extension`), not prompts that look like they carry a credential (the patterns of unit c's masking list plus `sk-`, `ghp_`, `AKIA`, `-----BEGIN`), not entries over 8 KiB.
3. **Bounded.** At most 5,000 entries and 2 MiB; the file is compacted to the newest entries at `session_shutdown`; an append that would pass the cap drops the oldest first.
4. **Search inserts, never sends.** The chosen prompt goes into the editor for the user to edit and send.
5. **A deleted entry stays deleted** (a tombstone line), and `clear` removes the file after a confirmation card.

### i2. Vim

1. **Off by default; `/qbit:vim on|off` saves it.** When off, the editor is exactly Pi's.
2. **A key translator, not a second editor.** Vim keys are turned into the keys of Pi's own editor (`keybindings.md`: `tui.editor.*`) and into the editor's public methods (`getText`, `getLines`, `getCursor`, `setText`, `insertTextAtCursor`). No private field is read or written, so a Pi bump does not break it the way an adapter over private state would
   (S7.13). What Pi's editor cannot express through those means is not in v1 (below).
3. **The mode is always visible**: `NORMAL` or `INSERT` on the right of the rule row (unit d's `ruleRight` slot), `--accent` for insert, `--warn` for normal, with the word, never color alone.
4. **Esc is shared with Pi**: in insert mode the first Esc goes to normal mode and is consumed; in normal mode Esc passes to Pi (abort the run, or clear the prompt, whatever Pi does). So two presses abort a running agent.
5. **`enter` submits in both modes** (Pi's behavior); there is no ex line and no search in v1.

## Trigger

- i1: `input` event (record), `ctrl+r` shortcut (`pi.registerShortcut`, documented) opens the selector (`ctx.ui.custom`, overlay), `session_shutdown` (compact), `/qbit:history on|off|clear|status`.
- i2: every key in `QbitEditor.onKey` while Vim is on; `/qbit:vim on|off|status`; `session_start` reads the setting.

## Effect

### i1. Store and selector (`extensions/editor/history-store.ts`, `history-view.ts`)

File `<home>/history/prompts.jsonl`, one JSON per line: `{ v:1, t:<epoch ms>, p:<project root hash>, text }` and tombstones `{ v:1, del:<hash of text>, p }`. Append with `O_APPEND`, mode `0600`, one `write` per line (lines under the pipe atomic limit are not guaranteed on all systems, so a reader tolerates a torn last line). The project key is a SHA-256 of the realpath
of the Git root or the cwd, so the file never holds a readable path list. Reading is lazy: the selector loads the newest 500 entries of the chosen scope, more on scrolling (up to the cap), and never holds more than 2 MiB.

Selector: a centered overlay (`60%`, `minWidth 40`, full width at phone), a filter line, rows newest first (`fuzzyFilter`), a two-row preview of the selected entry, scope `this project` or `everywhere` toggled by `tab`, `enter` inserts into the editor (`setText` or `insertTextAtCursor` when the draft is not empty, after a confirmation chip), `ctrl+d` deletes the entry
(tombstone, no card), `esc` closes. Keys come from the catalog and the binding is the effective one. Empty history: `nothing yet`.

`/qbit:history status` says on or off, entry count, size, newest date. `clear` opens the ask card (unit c) `erase all prompt history?` and removes the file on `y`.

### i2. The translator (`extensions/editor/vim.ts`, `vim-keys.ts`)

State: `mode` (`insert` at start, as the prompt is for typing), a count buffer, a pending operator, one register (a string, linewise flag). The translator is one function `feed(key, editor) -> { consumed, emit: string[] }`: `consumed` tells `QbitEditor` to stop, `emit` is a list of raw key sequences passed to `super.handleInput` in order (so Pi's own cursor, delete, undo and kill ring do the editing).

| Normal-mode key | Becomes |
|---|---|
| `h` `l` | `left`, `right` (count times) |
| `j` `k` | `down`, `up` (count times; at the first or last line they fall through to Pi's history navigation like the arrows do) |
| `0` `^` `$` | `home`, `home` (first non-blank approximated by `home`), `end` |
| `w` `b` `e` | word right, word left, word end (Pi's `cursorWordRight`, `cursorWordLeft`, and word right then left for `e`) |
| `gg` `G` | first line start, last line end (`ctrl+home` style movement through repeated `up` / `down` and `home` / `end` for a multi-line draft) |
| `i` `a` `I` `A` | switch to insert; `a` after one `right`; `I` after `home`; `A` after `end` |
| `o` `O` | `end` or `home` then a new line (`shift+enter` sequence, the binding `tui.input.newLine`), `O` then `up`, and insert |
| `x` `X` | `delete`, `backspace` (count times); the deleted text goes to the register |
| `dd` `D` `cc` `C` | line delete (`home`, delete to line end, then the line break), `D` to line end (`tui.editor.deleteToLineEnd`), `cc` and `C` the same plus insert |
| `dw` `cw` `d$` `d0` | `tui.editor.deleteWordForward`, `deleteToLineEnd`, `deleteToLineStart`, with `c` entering insert |
| `yy` `yw` `y$` | text read with `getLines` and `getCursor` into the register (no edit) |
| `p` `P` | `insertTextAtCursor(register)` after or at the cursor (linewise: on a new line) |
| `u` | the editor's undo binding (`tui.editor.undo`, the effective key of the platform) |
| `esc` | not consumed in normal mode (Pi's) |
| anything else | consumed and ignored (no stray characters in normal mode), except `enter` and the modified keys of Pi (`ctrl+*`, `alt+*`, function keys), which pass through |

Counts (`3j`, `2dd`, `4x`) are supported for the keys above. Insert mode passes everything to Pi except `esc`.
Not in v1 (listed in `00-plan.md` section 8): visual mode, text objects (`ciw`, `ci"`), `.` repeat, marks, `f`/`t` jumps, macros, `:` and `/`. The translator rejects unknown operator combinations (`dj`) by clearing the pending operator, consuming the key.

Decoration: `ruleRight` publishes `NORMAL` or `INSERT`; the prompt glyph stays `›`; the cursor in normal mode is a block (the base editor's own fake cursor; if it cannot be changed without private state the mode word is the only cue, noted as a limit).

## Data it needs

| Data | Source | Today |
|---|---|---|
| The submitted prompt and its source | `input` event (`text`, `source`) | Pi yes |
| Project root | `git rev-parse --show-toplevel` at start, else `ctx.cwd` | yes |
| Editor text, lines, cursor | `Editor.getText`, `getLines`, `getCursor`, `setText`, `insertTextAtCursor` | Pi public API yes |
| The editor's key bindings (word moves, delete, undo, newline) | the keybinding manager (`tui.editor.*`, `tui.input.newLine`) | Pi yes; the effective key per platform is read, not assumed |
| Setting | `qbit-shell.json` (`history`, `vim`) | yes |
| First non-blank, `e`, line-wise `yy` of a wrapped line | none in Pi's public editor | approximated or absent; see limits |

## Tests (written first)

`test/tui/history-store.test.mjs` (i1): I1 append and read in order, newest first; I2 dedupe of the same text twice in a row; I3 slash commands, extension-sourced messages, empty, over 8 KiB and credential-looking prompts are not recorded; I4 per-project and global scopes; project key is a hash, no path appears in the file; I5 cap by count and by bytes drops the oldest; I6 a torn last line and a malformed middle line are skipped; I7 a tombstone hides an entry in both scopes and survives compaction; I8 `clear` removes the file; I9 off records nothing and reads nothing; I10 mode `0600` on POSIX and the folder is created on first write only; I11 the history file is not in the backup set (a prompt file is data, not config; `backup list` unchanged).
`test/tui/history-view.test.mjs` (i1): I12 golden of the selector at the three widths; I13 filter, scope toggle, delete, insert into an empty and a non-empty draft; I14 `ctrl+r` registered once; I15 the selector never sends; I16 Spanish fixtures do not overflow.
`test/tui/vim-keys.test.mjs` (i2): I17 every row of the table against a fake editor that implements the public methods and records emitted keys: expected emit lists and expected text results for fixed drafts (single line, three lines, wrapped long line, empty); I18 counts; I19 pending operator rules (`d` then `d`, `d` then `x` cancels); I20 `esc` consumed in insert, passed in normal; I21 unknown keys ignored in normal, modified keys pass through; I22 the register and `p`/`P` for charwise and linewise; I23 `u` uses the effective undo key of the platform argument (win32, linux, WSL); I24 insert mode passes every key through unchanged.
`test/tui/vim-editor.test.mjs` (i2): I25 against the real `Editor` class of the installed Pi: type text, `esc`, `0`, `x`, `A`, text, `dd`, `u`: the draft text after each step equals the vim-expected one (only public methods and key sequences are used); I26 the rule row shows the mode word with a glyph-free word (`NORMAL`), in `none` depth too; I27 Vim off leaves `QbitEditor` byte-identical in behavior (differential test with a key script); I28 with a foreign editor installed Vim stays off and says so.
`test/tui/vim-pin.test.mjs` (i2): I29 the `tui.editor.*` binding names the translator uses exist in the installed Pi's keybinding defaults.
**Visual check**: I30 the selector and the rule row with `NORMAL` at the three widths (role grid; Playwright look).

## Byte and size budget

Model-facing bytes: 0. Persisted: `history/prompts.jsonl` at most 2 MiB (i1). Code: i1 about 380 lines (`history-store.ts` 170, `history-view.ts` 150, `history-command.ts` 60), tests 300; i2 about 430 (`vim.ts` 150, `vim-keys.ts` 200, `vim-command.ts` 40, decoration 40), tests 340. Selector render under 4 ms for 500 rows by call count (windowed rows).

## Known limits

- History: the first release does not import old session prompts (gentle-shell does, with a slow scan; `qbit history import` could reuse unit f2's session scanner later). A new install starts with an empty history.
- History is plain text on disk like the sessions that already hold the same text; anyone with the user's account can read it. `clear` erases it; a secret typed into a prompt that the filter does not recognize is stored.
- Prompts typed in a worker are not recorded (workers have no user input).
- Vim v1 is the daily subset. First-non-blank (`^`) is `home`; `e` is approximate; `yy` on a wrapped logical line copies the logical line; `.`, visual mode and text objects are absent. The translator emits Pi's keys, so anything Pi's editor does differently from Vim (for instance word boundaries) is Pi's.
- Normal mode's cursor is the base editor's cursor; the mode word is the cue.
- A user remap of `tui.editor.*` in `keybindings.json` is honored (the translator asks for the effective key), but a binding set to nothing makes the corresponding Vim key do nothing.
