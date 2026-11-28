# Phase 1, piece 1: self-contained runtime

Spec chain: `qbit-ai/odd/tasks/product-parity.md` P1 (S2, S5, S7); `qbit-ai/docs/product/product.md` sections 3, 5, 7, 8.2, 9
(Phase 0b and Phase 1); decisions D45, D48, D49 (personal import removed; no telemetry). Open points: `docs/decisions.md` S1.

## Rule

1. qbit-shell runs **its own Pi**: the exact version in `package.json` (`@earendil-works/pi-coding-agent` 1.6.0, a plain
   dependency, not a peer, not optional), started as `process.execPath <pi cli> -e <qbit-ai root> <arguments>`.
   `bin/` never starts `pi` by name, never looks it up on `PATH`, never uses a shell (`bin/launch.mjs`, `bin/resolve.mjs`).
2. The qbit-ai core is its own dependency too, pinned to a full commit (`322a878…`, qbit-ai main when Phase 0a ended), loaded
   for the run with `-e` (Pi docs: `docs/cli.md`, `docs/packages.md`).
3. The home is `~/.qbit-shell/agent` (override `QBIT_HOME`), set as `PI_CODING_AGENT_DIR` for Pi, whatever the caller had
   set. A `QBIT_HOME` inside `~/.pi` is refused. Nothing is read from `~/.pi` or `~/.qbit-ai`; there is no personal-rules
   import (D49 point 5), and nothing is copied into the home.
4. Telemetry: the launcher sets `PI_TELEMETRY=0` (Pi `docs/environment-variables.md`: "Override install/update telemetry and
   provider attribution headers"; the matching setting is `enableInstallTelemetry`, default true, `docs/settings.md`
   "Updates, telemetry, and warnings"). It also sets `PI_SKIP_VERSION_CHECK=1` ("Disable the `pi.dev` latest-version
   request"): Pi moves only with a qbit-shell release. A value the user set in the environment is kept.
5. With no model configured (no non-empty `auth.json`, no `models.json`, no `*_API_KEY` variable) `qbit` prints one line
   saying to run `/login`, then starts. Credentials stay Pi's; qbit-shell never reads them.
6. `qbit setup` checks: bundled Pi (resolves, starts with `--version` offline, version is the tested one), qbit-ai core,
   node >= 22.19, git (required), qbit-vault (optional), model (optional). Exit 1 only when a required item is missing.
   It writes `qbit-setup.json` in the home. First run of `qbit` does the same and prints it to stderr; later runs are silent.
7. `qbit --version` (also `-v`, `version`) prints three lines: `qbit-shell <v>`, `qbit-ai <v>`, `pi <v>`.

## Effect

- `bin/qbit.mjs` launcher; `bin/launch.mjs` pure construction (home, environment, argument list); `bin/resolve.mjs` finds Pi
  (entry resolved with `import.meta.resolve`, because Pi's `exports` allow only its entry, then the package folder above it and
  `bin.pi`) and qbit-ai (`require.resolve("qbit-ai/package.json")`); `bin/setup.mjs` the checks.
- Ported from qbit-ai and changed: `command: "pi"` and the Windows `.cmd` quoting (`quoteForCmdShim`, `buildSpawn`) are gone
  (not needed: node runs Pi's JavaScript directly); `probePiVersion` runs the bundled Pi; `personal.mjs` is not ported;
  the Engram line of the checks is not ported (no Engram name in this product; memory tooling comes in Phase 3).
- Repository skeleton (Phase 0b): README, MIT LICENSE (qbitdev / Leandro M. Alvarez 2026), THIRD_PARTY_NOTICES.md,
  `.gitattributes` as qbit-ai's, `package.json` (bin `qbit`, engines node >=22.19), `package-lock.json`, and
  `.github/workflows/ci.yml` (ubuntu, macOS, Windows; Node 22, 24, 26; actions pinned by SHA; `contents: read`; `npm ci`).
- Free tier: CI uses standard GitHub-hosted runners, free and unlimited on public repositories (docs.github.com, checked
  2026-11-28; the repository must stay public). No secrets, no paid service, no network use at run time beyond `npm ci`.

## Tests (`npm test`, `node --test`)

| File | What it proves |
|---|---|
| `test/no-spawn-pi.test.mjs` | Phase 1 exit: no file in `bin/` spawns `"pi"`, uses `command: "pi"`, looks `pi` up on PATH, sets a shell option or imports `exec`. The scanner is tested on bad and good samples (comments are ignored). |
| `test/setup-clean.test.mjs` | Phase 1 exit: `qbit setup` with `pi` removed from PATH, empty HOME/USERPROFILE and QBIT_HOME passes with the bundled Pi; a fs-tracing preload (inherited by the Pi probe) shows no path under `~/.pi`, `~/.qbit-ai`, `~/.qbit-shell` of the temp HOME or the real home was opened; canary files there are untouched and not copied; default home is `<HOME>/.qbit-shell/agent`; missing git gives exit 1. |
| `test/version.test.mjs` | Phase 1 exit: `qbit --version`, `-v`, `version` print the three versions. |
| `test/launch.test.mjs` | Home resolution, `~/.pi` refusal, node + Pi cli + `-e` arguments, telemetry defaults and user override, outside `PI_CODING_AGENT_DIR` never wins. |
| `test/resolve.test.mjs` | Pi and qbit-ai resolve inside this package's `node_modules`. |
| `test/setup.test.mjs` | The check logic with injected probes: node floor, tested/untested/dead Pi, required vs optional, model heuristic. |
| `test/package.test.mjs` | Pins (Pi 1.6.0 exact, qbit-ai full sha over https, no ssh in the lockfile), licence and notices, README status, `.gitattributes`, CI shape, no Gentle/Engram naming in sources. |

The tracing test found a real thing while being written: this machine's `PATH` contains `~/.pi/agent/bin`, and the optional
`qbit-vault` lookup stats every PATH folder. The sandbox now removes the owner's tool folders from PATH (a clean machine has
none); the lookup itself is a PATH search, not a read of home.

## Known limits

- **Workers still start `pi` from PATH.** `extensions/delegation/runner.ts:309` is in qbit-ai (not editable here). Product 3.3
  proposes a setting that the host provides; it is not built. Until then a delegated worker on a machine without a global `pi`
  fails. The Phase 1 exit item "a worker run with `pi` absent" is therefore **not met**.
- **The scripted-provider session is not run.** The exit item "`qbit` with the scripted provider completes a session" needs the
  provider server that Phase 0a only spiked; not built here. Start-up of the real TUI was exercised only up to Pi's own
  "no models" notice (`qbit --help`, `qbit list`).
- The `-e` load of qbit-ai is not proven by a model session here, only by the argument list (unit test) and Pi starting.
- `*_API_KEY` is a heuristic for "a model is configured"; providers that use other variables get a hint they do not need.
  The hint prints on every start until a model is found, not only the first.
- CI has not run: nothing is pushed. `npm ci` was checked locally with `GIT_SSH_COMMAND=false`; macOS and Windows runs of
  the clean-HOME test are still to be seen. The trace test records `fs` calls made from JavaScript (not module loading, not native code).
- Pi 1.7.0 exists upstream; the pin stays at the tested 1.6.0 (D49 point 13: a weekly newest-Pi job, not built).
