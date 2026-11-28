# Phase 1, piece 1: self-contained runtime

Spec chain: `qbit-ai/odd/tasks/product-parity.md` P1 (S2, S5, S7); `qbit-ai/docs/product/product.md` sections 3, 5, 7, 8.2, 9
(Phase 0b and Phase 1); decisions D45, D48, D49 (personal import removed; no telemetry). Open points: `docs/decisions.md` S1 and S2.

## Rule

1. qbit-shell runs **its own Pi**: the exact version in `package.json` (`@earendil-works/pi-coding-agent` 1.6.0, a plain
   dependency, not a peer, not optional), started as `process.execPath <pi cli> -e <qbit-ai root> <arguments>`.
   `bin/` never starts `pi` by name, never looks it up on `PATH`, never uses a shell (`bin/launch.mjs`, `bin/resolve.mjs`).
2. The qbit-ai core is its own dependency too, pinned to a full commit (`96fd791…`: the merge that adds `QBIT_PI_COMMAND` for workers; S1 pinned `322a878…`), loaded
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
7. **Workers start the bundled Pi.** The launcher sets `QBIT_PI_COMMAND` for the Pi child to the JSON array
   `[process.execPath, <absolute path of the bundled Pi cli>]` (qbit-ai host contract, `docs/build/delegation/01-runner.md`
   section 3), so a delegated worker never looks `pi` up on PATH. A value the user set is kept only if it is a JSON array of
   non-empty strings without control characters (what qbit-ai's runner accepts); otherwise it is replaced and one line on stderr
   says so. Empty counts as unset.
8. `qbit --version` (also `-v`, `version`) prints three lines: `qbit-shell <v>`, `qbit-ai <v>`, `pi <v>`.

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
| `test/launch.test.mjs` | Home resolution, `~/.pi` refusal, node + Pi cli + `-e` arguments, telemetry defaults and user override, outside `PI_CODING_AGENT_DIR` never wins; `QBIT_PI_COMMAND` in the Pi child's env (set, user value kept when valid, replaced with a note when invalid, empty = unset). |
| `test/e2e-scripted.test.mjs` | Phase 1 exit, end to end (below). |
| `test/resolve.test.mjs` | Pi and qbit-ai resolve inside this package's `node_modules`. |
| `test/setup.test.mjs` | The check logic with injected probes: node floor, tested/untested/dead Pi, required vs optional, model heuristic. |
| `test/package.test.mjs` | Pins (Pi 1.6.0 exact, qbit-ai `96fd791…` over https, no ssh in the lockfile), licence and notices, README status, `.gitattributes`, CI shape, no Gentle/Engram naming in sources. |

The tracing test found a real thing while being written: this machine's `PATH` contains `~/.pi/agent/bin`, and the optional
`qbit-vault` lookup stats every PATH folder. The sandbox now removes the owner's tool folders from PATH (a clean machine has
none); the lookup itself is a PATH search, not a read of home.

## The end-to-end session (`test/e2e-scripted.test.mjs`, `test/helpers/scripted-provider.mjs`)

No network, no key. A node `http` server on 127.0.0.1 (random port) speaks the OpenAI chat-completions stream and answers each
request from a script; it is declared as provider `scripted` in a `models.json` inside a temporary `QBIT_HOME` (the form the
qbit-ai Phase 0 spike proved, `docs/build/phase0/01-phase0.md` 2.5). The sandbox has an empty `HOME`/`USERPROFILE` with canary
files, a PATH without any `pi`, `PI_OFFLINE=1`, `QBIT_MEMORY=off`, and the fs trace preload (inherited by the worker). The test
runs `node bin/qbit.mjs --mode rpc --model scripted/scripted-1 --no-skills` in a temporary git folder, sends one `prompt` and
closes stdin at `agent_end`. The script: `write` without a declaration, then `subagent_run` (explore), then the worker answers, then
the model ends. The explore worker runs on the scripted model through `delegation.models.explore` in the home's `settings.json`.
It proves, in about 4 seconds:

1. The session completes (`agent_end`, exit 0, no provider error).
2. The qbit-ai core (`R01 Read-only by default.`) and its tools are in the system prompt the server receives: `-e` loads qbit-ai.
3. A guard acts: the first write is refused ("Blocked: call qbit_declare before the first write of this task.") and that text is the
   tool result in the server's next request; `x.txt` is not written.
4. A `subagent_run` worker starts with no `pi` on PATH (only `QBIT_PI_COMMAND` can have started it), calls the server once without
   the core in its prompt, and its report comes back to the main model. With the launcher's `QBIT_PI_COMMAND` line removed the test
   fails (checked; the session never ends and the 50 s guard kills it).
5. No path under `~/.pi`, `~/.qbit-ai`, `~/.qbit-shell` (real or temporary home) was opened, nothing else in the real home outside this
   checkout, the temp folders and node's folder was read, and the canary files are untouched. Two kinds of path are not counted:
   a PATH search for the optional `qbit-vault`, and Pi's own probe of the folders above the project (`AGENTS.md`, `CLAUDE.md`,
   `.agents/skills`): where the temp folder is under the real home (Windows) those folders include the owner's home itself.
   The test's own sandbox (the created path and its realpath, case-insensitive; on a Windows runner `tmpdir()` is the 8.3 `RUNNER~1`
   spelling while the run reads the long `runneradmin` one) is not the owner's either; the classifier is `test/helpers/reads.mjs`,
   proven on Windows-shaped paths in `test/reads.test.mjs`.

It runs on every system in CI (`npm test`); nothing is skipped. It needs `git` (already a setup requirement).

## Phase 1 exit status (product.md section 9)

| Item | Status |
|---|---|
| A test greps the source and fails on `"pi"` as a command | Met (`no-spawn-pi.test.mjs`). |
| Pi pinned dependency, qbit-ai pinned | Met (Pi 1.6.0; qbit-ai `96fd791`). |
| One resolver for the launcher and the workers' setting | Met: the launcher's resolved Pi cli is what `QBIT_PI_COMMAND` carries. |
| With `pi` absent from PATH, `qbit` with the scripted provider completes a session and a worker run | Met locally on Windows (`e2e-scripted.test.mjs`); **the three-system CI run has not happened**: nothing is pushed. |
| No file of the owner's is read (empty HOME) | Met in the setup and the e2e tests, with the two uncounted probes above. |

Phase 1 is not called done by inference: the owner approves the exit, after the first green CI run on the three systems.

## Known limits

- Workers now start the bundled Pi, but only through `QBIT_PI_COMMAND`; a run outside the launcher (plain `pi -e qbit-ai`) still uses `pi` from PATH.
- Start-up of the real TUI is exercised only up to Pi's own "no models" notice; the e2e uses RPC mode (what the spike proved), not the TUI.
- If the worker cannot start, the e2e fails slowly (the 50 s guard), not quickly.
- `*_API_KEY` is a heuristic for "a model is configured"; providers that use other variables get a hint they do not need.
  The hint prints on every start until a model is found, not only the first.
- CI has not run on this branch: nothing is pushed. `npm ci` was checked locally with `GIT_SSH_COMMAND=false` (S1; the new lockfile entry was edited to https the same way); macOS and Linux runs of the clean-HOME and e2e tests are still to be seen. The trace test records `fs` calls made from JavaScript (not module loading, not native code).
- Pi 1.7.0 exists upstream; the pin stays at the tested 1.6.0 (D49 point 13: a weekly newest-Pi job, not built).
