# Decisions

## S1. Phase 0b and Phase 1: open points of the first runtime piece

Date: 2026-11-28. Status: decided by Opus, pending owner review. Each point takes the recommended option.
Specification: `docs/build/phase1/01-runtime.md`.

1. **qbit-ai is pinned as `git+https://github.com/qbitdevz/qbit-ai.git#<sha>`, not `github:qbitdevz/qbit-ai#<sha>`.** npm
   writes the `github:` shorthand into the lockfile as `git+ssh://git@github.com/...`, which a CI runner without an ssh key
   cannot fetch. The https form (and the lockfile entry edited to https) installed with `npm ci` and ssh disabled
   (`GIT_SSH_COMMAND=false`). A test fails if the lockfile holds an ssh address. The sha is `322a87839863f43239f192a7b5aeead888a7714e`.
   Not chosen: the shorthand; a tag (none exists yet).
2. **Pi is resolved by `import.meta.resolve` of its entry plus a walk up to its package folder**, then `bin.pi`
   (`dist/bundle/cli.js`). Pi's `exports` list only `.` (import condition) and `./rpc-entry`, so `require.resolve` of the
   package or of its `package.json` is refused. Not chosen: a path guessed under `node_modules/`.
3. **Telemetry off through the environment variable `PI_TELEMETRY=0`**, not by writing `enableInstallTelemetry: false` into
   `settings.json` (both documented by Pi). The variable needs no write to a file the user may edit, applies to every start,
   and a value the user sets wins. Not chosen: editing settings (it would have to guard against overwriting the user's file).
4. **Also `PI_SKIP_VERSION_CHECK=1`.** Not asked: Pi's request to pi.dev for a newer version would suggest updating a pinned
   Pi; updates will come through `qbit update` (D49 point 7). Remove the line in `bin/launch.mjs` if the owner wants Pi's notice.
5. **Home `~/.qbit-shell/agent`, no migration** from `~/.qbit-ai/agent` or `~/.pi`. Inside `~/.pi` is refused. Existing
   qbit-ai users start empty and run `/login`, consistent with D49 point 5.
6. **The "no model" hint** is one line on every start until a non-empty `auth.json`, a `models.json` or an `*_API_KEY`
   variable exists, and never blocks (product 5.6 said the first run shows a screen and exits; the screen and `qbit login`
   belong to Phase 3). Not chosen: exit 0 without starting Pi.
7. **Setup checks.** Kept: node (now floor 22.19.0, Pi's own), git (required), qbit-vault (optional). Dropped: the personal
   import and the Engram line (no Engram name in this product; memory tooling is Phase 3). Added: the bundled Pi runs `--version`
   offline, the qbit-ai core resolves, and a model line. Pi version other than 1.6.0 warns, as before.
8. **The launcher keeps no Windows shim code.** With Pi started as `node <cli>` there is nothing to quote; `quoteForCmdShim`
   and `buildSpawn` are not ported and a test fails any shell option in `bin/`.
9. **`"private": true`, version `0.1.0-alpha.0`.** The product is released through GitHub Releases (D49 point 2), not npm; this
   also prevents an accidental publish. CI installs with `npm ci`.
10. **Owner's folders in the clean-HOME test.** The sandbox PATH drops folders that hold `pi` and folders inside the real
    `~/.pi`, `~/.qbit-ai`, `~/.qbit-shell`; the trace preload covers the launcher and the Pi probe.

Resolved in S2: the workers' Pi-command setting and the scripted-provider session. Still open: a first CI run on the three systems.

## S2. Phase 1 exit: workers and the scripted session

Date: 2026-11-28. Status: decided by Opus, pending owner review. Each point takes the recommended option.
Specification: `docs/build/phase1/01-runtime.md`.

1. **qbit-ai is pinned to `96fd791942c8dbea6c7259cb22f10cca31d8bd94`** (the merge of `fix/worker-pi`, which adds `QBIT_PI_COMMAND`), same
   https form as S1.1. `npm install` writes the `git+ssh` address into the lockfile again; the entry is edited to `git+https`
   by hand and the existing test (no ssh in the lockfile) guards it. Anyone who runs `npm install` must repeat the edit.
2. **`QBIT_PI_COMMAND` is set by the launcher for the Pi child** to `[process.execPath, <bundled Pi cli>]`, JSON. A user-set value
   is kept only when it is what qbit-ai's runner accepts (JSON array of non-empty strings, no control characters), not merely
   valid JSON: a valid-JSON value of another shape (`{}`, `"pi"`) would make every delegation refuse, so it is replaced. The
   replacement prints one line on stderr. An empty value counts as unset, silently. Not chosen: always overwriting (it would
   silently drop a deliberate override); keeping any valid JSON.
3. **The end-to-end session runs in RPC mode**, as the Phase 0 spike did, with the worker model set through `delegation.models.explore`
   in the home's `settings.json` (the worker defaults to a Claude model id that the scripted server does not serve). Not chosen: print mode (unproven).
4. **No skip on any system.** The test needs only node, git and loopback, all on the CI runners. Not chosen: skipping on Windows or macOS.
5. **The "no owner file is read" check excludes two kinds of probe**: a PATH search for `qbit-vault`, and Pi's own probe of
   the folders above the project for `AGENTS.md`, `CLAUDE.md` and `.agents/skills`. Without the second, the test fails on
   Windows because the temp folder is under the owner's profile. Not chosen: moving the sandbox outside the profile (not possible
   with the system temp folder on Windows).

## S3. Phase 2: open points of the install, update, doctor, backup and uninstall pieces

Date: 2026-11-28. Status: decided by Opus, pending owner review. Each point takes the recommended option. Specification:
`docs/build/phase2/00-plan.md` and `unit-a` to `unit-f`. Points the owner should read in plain words are at the end of `00-plan.md`
(updates notice, first systems, what backups copy, when to publish).

1. **Root `~/.qbit-shell` on every system, Windows included** (`QBIT_ROOT` overrides; the agent folder stays `<root>/agent`, `QBIT_HOME`
   still overrides it). product.md 5.4 wrote `%LOCALAPPDATA%\qbit-ai` before D48 named the product; the launcher built in Phase 1
   already uses `~/.qbit-shell`, and one path on three systems is simpler to document and test. Not chosen: `%LOCALAPPDATA%`.
2. **`current` is a one-line text file, not a symlink or junction.** Windows symlinks need a privilege and junctions cannot be renamed
   over atomically; a temp file renamed over `current` is atomic on all three. The launcher shim reads it on every start. Each version
   folder has a `NODE` file naming its runtime. `previous` is the same kind of file. Not chosen: symlinks.
3. **One archive per system** (five since S4.2: `win32-x64`, `darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-arm64`, each built on the matching free runner) with `npm ci --omit=dev
   --ignore-scripts` from the lockfile. Pi ships prebuilt natives for every system inside one package, so a single archive would work but
   every user downloads all of them. `--ignore-scripts` assumes no dependency needs an install script; the builder fails loudly if a run
   proves otherwise. Not chosen: one universal archive; running install scripts.
4. **Private Node 24.22.3, pinned in `package.json` and carried by `release.json`.** nodejs.org `index.json` (2026-11-28): 24.22.3 is the
   newest 24.x (LTS), the middle of the CI matrix 22, 24, 26; 26.13.1 is also LTS. The installer verifies the archive against
   `SHASUMS256.txt` of that release (GPG signature not checked). Each qbit-shell release may change the pin; the tested matrix stays 22, 24, 26.
   Not chosen: Node 22 (oldest, first to end its support); embedding a hash in the script (goes stale).
5. **Provenance with `actions/attest-build-provenance` v4.2.2** (commit `4d101475d8b20a2381f78447822ac1eab6504dd8`), free on public
   repositories (docs.github.com, 2026-11-28), verified by hand with `gh attestation verify`; the installer checks `SHA256SUMS` only, so
   users need no `gh`. The workflow creates a **draft** release: the owner publishes (Working Agreement rule 5). Not chosen: publishing from CI.
6. **Nothing is installed from npm at install time.** The archive already holds production `node_modules` (Pi, qbit-ai). This replaces
   D46's `npm install -g --prefix` on a machine that might have no npm, and removes a network dependency from the install.
7. **Uninstall keeps `<root>/agent` (sessions, memory, sign-in, backups) unless `--purge`**, as product.md 5.7 says; it deletes only paths
   the ledger lists and names any other file it finds. The self-removal helper (a copy of Node in a temp folder) is the plan; if the first Windows
   CI run shows a leftover, the point is reopened.
8. **Backups cover `settings.json`, `AGENTS.md` and `qbit-setup.json`; not `models.json` or `mcp.json`** (superseded by S4.3: the owner chose to include both, with permissions for the user only) (they can hold keys or tokens; a backup
   would copy a secret to a second place). Pi's credential file is refused by name. Owner point 3 in `00-plan.md`. Not chosen: backing up everything.
   Backups live in `<home>/backups`, not `<root>/backups` as product.md 5.4 drew: `QBIT_HOME` can point anywhere, a restore needs the files it
   protects beside it, and uninstall keeps one folder. Folder mode `0700` on POSIX.
9. **Doctor: what is optional or not yet created is `info`, never `warn`** (product.md 7.4: a clean VM shows no warning). The held version warned on
   a missing home, `AGENTS.md`, Engram and qbit-vault; those are now `info`. `warn` is left for a real deviation (untested Pi, old Node, a pointer
   that names another version, running on another Node).
10. **Doctor drops the held `events` and `review` checks.** They mirrored constants of the qbit-ai core (5 MB cap, 30 days) that the shell must not
    know and that Phase 4 reworks. They return when the core reports them itself.
11. **The `memory` check looks for `qbit-jay`, then the interim tool (`engram`) on PATH, and prints the name it found.** S1.7 said no Engram name in
    this product; the task asks for the optional memory integration to be reported and product.md 5.5 names the interim tool. The name appears
    only when that tool is found; no branding is used. The owner can drop the second name when qbit-jay is ready.
12. **Doctor never opens or stats Pi's credential file; `login` is always `info`.** Risk found then: `qbit setup`'s model
    hint (`modelConfigured`, S1.6) read that file to see whether it was empty. Fixed in S4 (stat only, never opened, tested).
13. **Update check reads `releases/latest/download/release.json`**, a plain file, not the GitHub API (no rate limit, no token). The start-up notice
    is on by default, at most one line per 24 hours, from a cached result refreshed by a detached child that never delays start; off with
    `QBIT_NO_UPDATE_CHECK=1`; sends no custom header. Owner point 1, confirmed in S4.1. Not chosen: asking at every start; installing by itself (D49.7 forbids it).
14. **Two versions are kept: current and previous.** Rollback is a pointer swap, offline. Older versions and unused runtimes are deleted only when
    the ledger lists them. product.md 5.7 said "previous and one more"; one is enough for an undo and halves the disk use.
15. **The install scripts are two sub-units (b1 `install.sh` with the shared contract, b2 `install.ps1`)** because together they pass 800 lines. Re-running
    the installer repairs the same version and, for a different version, points at `qbit update` instead of switching.
16. **CI before the first tag.** "The previous tag" is an artifact of the same builder with a lower version, served by a loopback server standing for
    GitHub. The real addresses are tested only by `release-smoke` after the owner publishes. Weekly `newest-pi` opens an issue on failure.
17. **A repository whose only releases are pre-releases has no `releases/latest`.** The installer says so and offers `--version`. Recommended when the
    owner publishes: mark `v0.1.0` as a normal release (the first one, after the approvals of `00-plan.md` point 4).
18. **`doctor` and `backup` live in `bin/commands.mjs`**, separate from `setup.mjs`, and run before the launcher creates the home, so they work with a
    broken Pi or core and create nothing. The held `exec.mjs`, `update.mjs`, `upgrade.mjs` are not ported (global Pi, npm owner proofs, two commands).

## S4. Phase 2: the owner's answers to the four open points

Date: 2026-11-28. Status: **decided by the owner** (answers recorded verbatim, the way he gave them). These replace the
recommended options of S3 where they differ; the affected points of S3 carry a pointer to this entry. Specification:
`docs/build/phase2/00-plan.md` section 6 and `unit-a` to `unit-f`.

1. **Update notice.** Owner: "Un aviso por día al arrancar, con interruptor". Once a day at start, with a switch to turn it off; it
   never installs by itself (D49.7). This is the behaviour already specified in S3.13 (at most one line per 24 hours, cached
   result, off with `QBIT_NO_UPDATE_CHECK=1`); S3.13 stands, now confirmed. Unit e keeps it; the switch is documented in the README
   when unit e is built.
2. **First systems.** Owner: "También Mac Intel y Linux ARM". Five targets: `win32-x64`, `darwin-arm64`, `darwin-x64`,
   `linux-x64`, `linux-arm64`. Replaces the three of S3.3. Free runners for each, checked live on 2026-11-28 (all five exist for
   public repositories; none needs a paid plan or a larger-runner subscription):

   | Target | Label | Source |
   |---|---|---|
   | win32-x64 | `windows-latest` | github/docs `data/reusables/actions/supported-github-runners.md`, table "Standard runners for public repositories" (renders at docs.github.com "GitHub-hosted runners") |
   | darwin-arm64 | `macos-latest` (also `macos-15`, `macos-26`) | same table, macOS arm64, 3 cores (M1) |
   | darwin-x64 | `macos-15-intel` (also `macos-26-intel`) | same table, macOS Intel, 4 cores; also actions/runner-images README, rows "macOS 15" and "macOS 26", x64 |
   | linux-x64 | `ubuntu-latest` | same table |
   | linux-arm64 | `ubuntu-24.04-arm` (also `ubuntu-22.04-arm`, `ubuntu-26.04-arm`) | same table, Linux arm64; actions/runner-images README, "Ubuntu 24.04 Arm64" |

   The same page says "Use of the standard GitHub-hosted runners is free and unlimited on public repositories." Last change of
   that file found: commit `524f421` of 2026-11-16 (github/docs). Every target has a free runner, so every target is built and
   smoke-tested on its own system, with nothing emulated. Two things to watch, written down because no date is published for them:
   the Intel Mac runner exists only for the two macOS images that still carry an Intel label (15 and 26, actions/runner-images
   README), and no retirement date was found for them (not verified further), so `darwin-x64` is the target most likely to
   lose its free runner; and Node's own
   `darwin-x64` binary exists for the pinned 24.22.3 (nodejs.org `SHASUMS256.txt`) but a future Node major may drop it. If either
   happens, `darwin-x64` is built on `macos-latest` (arm64) with `--os`/`--cpu` set for npm and tested under Rosetta, or dropped
   with a note in the release; this is not needed today. Windows ARM stays out (not asked; its runner `windows-11-arm` exists).
3. **Backups of `models.json` and `mcp.json`.** Owner: "Sí, con permisos solo para tu usuario". Included. The backup folder and
   every file in it are readable only by the user: `0700` folders and `0600` files on POSIX; on Windows the ACL of the backups
   folder is rewritten with `icacls` (inheritance removed, one entry: full control for the current user's SID, inherited by
   everything below), which also drops SYSTEM, Administrators and Users on that folder. If the folder cannot be restricted,
   nothing is copied (the error names the path, never content). The content is never printed or logged: `backup list` shows ids,
   times, reasons and counts; `restore` names paths; manifests hold sizes and SHA-256 only. Replaces S3.8 for these two files;
   Pi's credential file is still refused by name and never backed up. Implemented in `bin/private.mjs` and `bin/backup.mjs`.
4. **First public release.** Owner: "Con el CI verde y una prueba a mano por sistema". The owner approves publishing once CI is
   green and one manual run per system has been done. The workflow creates a **draft release only** (S3.5 stands); it never
   publishes, never marks a release latest, and no tag or release is created by the build work. The manual runs are five
   (one per target); their results go in the release note, which the draft carries as a checklist.

Also in this change (not an owner choice, a fix the owner's standing rule required): `qbit setup`'s model hint no longer opens
Pi's credential file. S3.12 and S1.6 said it read the file to see whether it was empty, which broke "qbit never reads, copies or
prints credential files". It now decides by `stat` (a file larger than an empty object counts), never opens the file, and a test
(`test/credentials.test.mjs`) fails if any code path opens it. The hint is still only a hint: Pi owns login.

## S6. TUI direction and visual choices (decided by the owner)

Date: 2026-11-28. Status: decided by the owner on the artboards in `design/tui/` (branch `design/tui`).

1. Direction: "1. Riel lateral" (`design/tui/01-ledger-rail.html`): a right rail at 140+ columns with
   tasks, workers, jobs, changes and usage; folds into one summary row below 100 columns. This artboard
   is the specification for the TUI.
2. UI language: "Español con voseo desde la primera versión"; English is an option in settings.
3. Theme: "Siempre oscuro, claro a elección" (dark default, light opt-in).
4. Error and warning colors: "Sí, usalos" — #FF6B6B / #FFC857 dark, #C62828 / #8A5A00 light, as in
   `design/system.md`.
5. Not yet decided, the designer's recommended defaults stand until the owner says otherwise: bit0
   below 60 columns keeps the name and drops the sprite; without truecolor the gradient falls back to
   three bands, plain cyan on 16 colors.
6. The mock repository name `qbitdev/qbit-shell` in the artboards is a typo for `qbitdevz/qbit-shell`.

