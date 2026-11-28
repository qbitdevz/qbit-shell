# Unit e: `qbit update` (check, side-by-side install, atomic switch, rollback) and the start-up notice

Part of `00-plan.md`. Spec chain: product.md 5.7 ("Update"), 5.9; D49.7 (one `qbit update`, `--check`, `--rollback`, announces and
never installs by itself), D49.8, D49.13. The held `feat/p1-commands` `update.mjs`, `upgrade.mjs` and `exec.mjs` are **not ported**:
they update a global Pi through npm owner proofs; this product switches whole releases (plan section 5). Status: **specified, not
built**. Files: `bin/update.mjs`, `bin/notice.mjs`, small changes in `bin/commands.mjs` and `bin/qbit.mjs`, `test/update.test.mjs`,
`test/notice.test.mjs`. Choices: S3 points 13, 14, 16; the notice is the owner's answer "Un aviso por día al arrancar, con interruptor" (S4.1): once a day at
start, with a switch (`QBIT_NO_UPDATE_CHECK=1` is specified in S3.13; whether a persistent setting in the home is added is decided when unit e is built), never installs.

## Rule

Pi, Node and qbit-ai move only with a qbit-shell release, because each release pins the exact versions it was tested with.
`qbit update` installs the newest release next to the current one and switches to it in one atomic step; the previous release stays
so `--rollback` is instant and offline. Any failure leaves `current` where it was. `--check` only reports. Nothing here installs
by itself: the start-up notice only prints one line.

## Trigger

- `qbit update`, `qbit update --check`, `qbit update --rollback` (first argument, no other arguments; anything else goes to Pi).
  It works only on an installed layout (`<root>/versions/<v>` with a ledger); in a source checkout it says so and exits 1.
- Start-up notice: an interactive `qbit` start (stderr is a TTY, no `-p`, `--print`, `--mode`, no command word), unless
  `QBIT_NO_UPDATE_CHECK=1`.

## Effect

`--check`: fetch `releases/latest/download/release.json` (a plain file, not the API: no rate limit, no token), compare versions.
Prints `qbit-shell <new> is available (you have <old>)` or `up to date`; exit 0 for both, 1 when GitHub cannot be reached
(`could not reach GitHub: <reason>; nothing was changed`). Writes nothing.

`update`:
1. `--check` logic; nothing newer: print and stop.
2. Download the platform archive and `SHA256SUMS` to a private temp folder inside `<root>`, verify, unpack to `versions/.staging-<pid>`.
3. If `release.json.node` differs from the running runtime, download and verify the new Node into `runtime/node-<ver>/` (same rules as
   unit b); the old runtime is untouched.
4. Run the new version offline: `<private node> versions/.staging-<pid>/bin/qbit.mjs --version` and `doctor --json`; any `fail` stops.
5. Snapshot the config (`backupConfig`, unit d), rename the staging folder to `versions/<new>`, append ledger entries.
6. **Switch**: write `previous` (the old version), then `current` (the new one), each through a temp file and `rename`. The shim reads
   `current` on every start, so the next `qbit` runs the new release; a running session is not disturbed.
7. Prune: keep the current and the previous version, delete older ones and runtimes no kept version names (only paths the ledger lists).
8. Print what changed, including Pi and qbit-ai versions, and the line `qbit update --rollback` undoes it.

`--rollback`: swap `current` and `previous` (same temp-and-rename), after the previous version's `--version` runs. No `previous`: say
so, exit 1, change nothing. A second rollback goes forward again.

Notice (`bin/notice.mjs`): reads `<home>/update-check.json` `{ checkedAt, latest, announcedAt }`. If `latest` is newer and nothing was
announced in the last 24 hours, print one line to stderr (`qbit-shell <new> is available. Run \`qbit update\`.`) and set
`announcedAt`. If `checkedAt` is older than 24 hours, start a detached child that fetches `release.json` (5-second limit, no
custom headers, the version is not sent) and rewrites the file; the start-up never waits for it, and offline is silent. Never runs
in a source checkout or under the test suites. It is the only network use of qbit-shell besides the commands the user types.

## Tests

`test/update.test.mjs`, with a loopback server standing for GitHub and `fake-release.mjs`: `--check` reports newer, equal and older
(never downgrades), writes nothing, exit codes for the unreachable case; a full update (side by side, `current` and `previous`
written, version dirs, ledger, the old tree byte for byte unchanged, config snapshot taken, `agent/` untouched); corrupted archive
and corrupted Node refuse and leave `current` as it was; a new version whose doctor fails is not switched to; `--rollback` and a
second rollback; no `previous`; prune keeps exactly two; a crash between the two renames (injected) leaves either the old or the new
`current`, never an empty file; refusal in a source checkout; `parseCommand` forms. `test/notice.test.mjs`: prints once per day,
silent offline, silent with `QBIT_NO_UPDATE_CHECK=1`, silent without a TTY or in `--mode rpc`, never delays start (the refresh is
detached; tested with a server that never answers), sends no custom header, writes only `update-check.json`.

CI `e2e-update` (3 systems): install the previous artifact, `qbit update --check`, `qbit update`, `qbit --version`, `qbit update
--rollback`, `qbit --version`, compare `agent/` before and after, `qbit doctor` green after each step.

## Known limits

- Windows: a running `qbit` holds files of its own version open, so pruning an old version that is still running fails; it is retried
  at the next update and listed in the output, never forced.
- Only the newest release is offered; a pinned older version is `install --version` (unit b), not `update`.
- The notice is skipped for non-interactive runs by design, so a pure scripted use never hears of new versions; `--check` is for that.
- The signature of the release is its SHA-256 line (and provenance, checked by hand with `gh`); the update does not run `gh`.
