# Unit c: `qbit doctor`

Part of `00-plan.md` (contract, CI jobs). Spec chain: product.md 5.7 ("Doctor"), 7.4 ("qbit doctor on a clean VM shows no
warning"); D49.7, D49.8. Port: gentle-ai `internal/doctor/doctor.go` (shape only), via the held `feat/p1-commands`
`bin/doctor.mjs`. Status: **built** (`bin/doctor.mjs`, `bin/commands.mjs`; tests `test/doctor.test.mjs`, `test/commands.test.mjs`).
Choices: `docs/decisions.md` S3 points 9 to 12.

## Rule

`qbit doctor` is a read-only health report. It writes nothing, creates no folder (not even the home), starts nothing but
the bundled Pi's `--version` (offline, through the same probe `qbit setup` uses), and never opens Pi's credential file, not
even to check that it exists. Exit code 1 only when a required check is `fail`; otherwise 0. A check that throws becomes a
`fail` of its own and the others still run. It works when Pi or the qbit-ai core cannot be found (that is what it reports).

## Trigger

- `qbit doctor`, `qbit doctor --json`, only as the first argument and with no other argument. Anything else (`qbit doctor now`,
  `qbit -p doctor`) goes to Pi unchanged (`bin/commands.mjs`, `parseCommand`).
- The installer runs it last (unit b) and prints it. `qbit update` runs it on the new version before switching (unit e).

## Effect: the checks, in this order

Status is `pass`, `info`, `warn` or `fail`. Optional or unknowable things are `info`, never `warn`, so a clean install has none.

| id | required | pass | info | warn | fail |
|---|---|---|---|---|---|
| `install` | no | `<root>/current` names this version and `ledger.json` exists | running from a source checkout (no `versions/` parent) | pointer or ledger missing, or pointing at another version | - |
| `runtime` (installed only) | no | running on `<root>/runtime/node-*` | - | running on another Node | - |
| `pi` | yes | bundled Pi starts, tested version | - | another version | cannot be resolved or does not start |
| `qbit-ai` | yes | the pinned core resolves | - | - | not resolvable |
| `extension:<file>` (one per `pi.extensions` entry) | yes | file present | - | - | missing; `extensions` fails when the core lists none |
| `node` | yes | >= 22.19 | - | older | - |
| `git` | yes | on PATH | - | - | not on PATH |
| `home` | yes | exists and writable | does not exist yet | - | a file, or not writable |
| `settings` | yes | `settings.json` parses as a JSON object | absent | - | unparsable or not an object (remedy names `qbit backup restore`) |
| `rules` | no | - | `AGENTS.md` present or absent: it is the user's | - | - |
| `qbit-vault` | no | found | not installed (what that means) | - | - |
| `memory` | no | `qbit-jay` or, until it exists, the interim tool is on PATH | neither | - | - |
| `login` | no | - | always: sign-in is not checked here; run `/login` if Pi asks | - | - |
| `backups` | no | - | count and newest id | - | - |

Dropped from the held version: `events` and `review` (they mirror constants of the qbit-ai core, which Phase 4 reworks;
they come back when the core exposes them).

Text output: header `qbit-shell <version> doctor, home <home>`, one line per check (`pass|info|warn|FAIL  id  detail`), an
indented `fix:` line under each `warn` and `fail`, and a summary. `--json` prints `{ ok, version, home, counts, checks }`
and nothing else. A remedy is a sentence; doctor never runs it.

## Tests (`npm test`)

`test/doctor.test.mjs` D1 to D16 (every row in both directions with injected probes; a clean run has zero `warn`; read-only
proof with a recording file-system proxy that sees reads and never the credential name; the exact check order; checks of the
core are not the shell's). `test/commands.test.mjs`: `parseCommand` accepted and refused forms; through the launcher with the
real bundled Pi, no `pi` on PATH and an empty HOME: text output, exit 0, **the home is not created**, `--json` is pure JSON,
exit 1 with `fail` for git when PATH is empty, and with the fs trace preload no path under the owner's `~/.pi`, `~/.qbit-ai`,
`~/.qbit-shell` and never the credential file (a canary credential file in the home stays untouched and is not printed).
`test/no-spawn-pi.test.mjs` already scans every file in `bin/`.

CI: `e2e-install` runs `qbit doctor` on the installed layout and requires exit 0 and `0 warn` (the `install` and `runtime`
checks are the ones only the installed layout can show).

## Known limits

- Login state is not known: Pi reports it only through its credential file, which qbit-shell does not open. The check is
  always `info`. (`qbit setup`'s model hint does open that file to see whether it is empty; see S3 point 12.)
- `pi` runs the bundled Pi once (about a second); doctor is not instant.
- The installed-layout checks run only on a real layout; they are tested with a temporary one, and for real in `e2e-install`.
- Free disk space and a network probe are not checked (product.md 5.7 lists disk; not built: no remedy qbit could offer).
