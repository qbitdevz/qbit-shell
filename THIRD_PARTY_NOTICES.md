# Third-party notices

qbit-shell is MIT licensed (see `LICENSE`). It is built to take MIT-licensed code from the projects below, under qbitdev's
own name and identity. Each file that carries ported code will name its source and keep the notice here.

Status today: this repository was started from qbit-ai's launcher (also qbitdev's). Three files contain code ported or adapted from the projects
below (listed under each source); the release builder, smoke driver and workflow are written here and take nothing from them.
The ports are planned in qbit-ai's decision D45; the full port map is `docs/build/phase2/00-plan.md` section 5.

## gentle-shell (gentle-pi) 5.1.0

- Source: gentle-shell, the Pi-based shell of the Gentleman Programming ecosystem.
- Licence: MIT. Copyright (c) 2025 Mario Zechner.
- Ported into qbit-shell: `bin/backup.mjs` (from `bin/gentle-shell.mjs`: `snapshotFile`, `restoreFile`, `writeFileAtomically`; changed to
  take a manifest per snapshot, ids, SHA-256 per file, restore that snapshots first, files only inside the home, and private
  permissions). The header of the file repeats this.
- Adapted into qbit-shell: `extensions/state/store.ts` (the settings file `<home>/qbit-shell.json`), from `lib/permission-mode-policy.ts`: the schema
  marker, and the write to a uniquely named temporary file (exclusive create, mode 0600) followed by a rename, removed when it fails. The code
  is re-written for qbit-shell's settings, validation, snapshot-before-write and error handling; nothing is pasted. The header of the file repeats this.
- Adapted into qbit-shell (TUI part d1; logic only, written new for qbit-shell's contracts, nothing pasted; the header of the file repeats this). `lib/shell-prompt.ts` and
  `extensions/gentle-agent-status.ts`, which the plan lists for unit d, were not used:
  `extensions/ui/status-bar.ts` from `lib/shell-bar.ts` (the staged fit: try the richest variant of the row, drop the long pieces in a fixed order,
  keep context and cost last) and `lib/shell-gauge.ts` (gauge arithmetic: cells = round(percent / 100 x 8), warning from 80 percent, error from 95);
  Its glyphs, state names, colors, OSC 7501 record and tps policy are not used.
- Adapted into qbit-shell (TUI part b1; logic only, written new for qbit-shell's contracts, nothing pasted; the headers of the files repeat this): `extensions/ui/rail-host.ts` from
  `lib/shell-sidebar-layout.ts`, read in part (check the TUI's mode, columns and root identity on every render; install a stack holding a fixed-width rail entry beside the
  scroll view), and `extensions/state/changes.ts` from `lib/shell-git-worker.ts` (execFile with no shell, a deadline and a buffer cap; a failed spawn is "unavailable") and
  `lib/shell-untracked-lines.ts` (lstat then a bounded read; NUL in the first 8,000 bytes is binary; a byte budget per scan). `lib/shell-sidebar.ts`, `lib/shell-panel.ts`,
  `lib/shell-changes.ts`, `lib/shell-untracked-cache.ts` and `lib/session-changes.ts`, which the plan lists for unit b, were not read: the rail, its sections, the fold row, the
  panel and the tasks source take nothing from gentle-shell. Its card styles, density options, mouse roles, banner and 50-column rail are not used.
- TUI part d2 (the card renderer, banner, recent sessions and no-model screen) takes nothing from gentle-shell: `extensions/ui/card.ts` is written from the artboard's own generator
  (`design/tui/_src`), and `lib/shell-card.ts`, which the plan lists for unit c, was not read. No notice is owed for those files.

## gentle-ai 5.1.0

- Source: gentle-ai.
- Licence: MIT. Copyright (c) 2025 Gentleman Programming.
- Ported into qbit-shell: `bin/backup.mjs` (logic only, from `internal/backup/retention.go`: checksum, duplicate detection, prune) and
  `bin/doctor.mjs` (the check shape, from `internal/doctor/doctor.go`; the checks themselves are qbit-shell's own).

## The MIT licence text of both

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation
files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy,
modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Dependencies

Pi (`@earendil-works/pi-coding-agent`) and its dependencies are installed from npm under their own licences; see each
package in `node_modules/` after `npm install`. qbit-ai (qbitdev, MIT) is installed from its GitHub repository at a pinned commit.
