# Unit b: the install scripts (b1 `install.sh`, b2 `install.ps1`)

Part of `00-plan.md`. Spec chain: product.md 5.2, 5.3, 5.4, 5.8, 5.9; D49.2, D49.3, D49.8, D49.11. Ports: gentle-ai
`scripts/install.sh` and `scripts/install.ps1`, gentle-shell `scripts/bootstrap.sh` (pinned Node with SHA-256), via the held
`feat/p1-install` (its dry-run vocabulary, marked PATH block, test seams and checksum tests are kept; its npm, global-Pi and
`~/.qbit-ai` parts are replaced). Status: **specified, not built**. Files: `scripts/install.sh`, `scripts/install.ps1`,
`test/install-sh.test.mjs`, `test/install-ps1.test.mjs`, `test/helpers/fake-release.mjs`. Choices: S3 points 1, 2, 4, 6, 15, 16.
Two sub-units because the pair is over 800 lines: b1 writes the shared contract (layout, ledger, shim) with `install.sh`; b2 holds
`install.ps1` to the same contract and the same test vectors.

## Rule

One command installs qbit-shell for the current user: no administrator rights, no `sudo`, no system folder, no registry beyond
the user `Path`, nothing in `~/.pi`, no read or write of Pi's credential file (its name appears in neither script). The user's own
Node, npm and Pi are never run, read or changed. Every download is verified before use. A failure leaves the system as it was
before that step; running the command again continues or repairs.

```sh
curl -fsSL https://github.com/qbitdevz/qbit-shell/releases/latest/download/install.sh | sh        # macOS, Linux, WSL
irm https://github.com/qbitdevz/qbit-shell/releases/latest/download/install.ps1 | iex              # Windows PowerShell
```

Options: `--dry-run`, `--version <x.y.z>`, `--no-modify-path`, `-h`; PowerShell `-DryRun`, `-Version`, `-NoPathUpdate`; with `iex`
no parameters can be passed, so `QBIT_DRY_RUN=1`, `QBIT_VERSION`, `QBIT_NO_MODIFY_PATH=1` are read too. `QBIT_ROOT` overrides
`~/.qbit-shell` (refused inside `~/.pi`). Output: `==> step`, then `ok` / `warn` / `would ...` lines.

## Steps, in this order

1. **Platform.** Linux, macOS, WSL, Windows; `x64` or `arm64` -> the asset name; five archives exist (`win32-x64`, `darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-arm64`, S4.2); any other system (for example Windows on ARM) stops and says so.
2. **Release.** Fetch `release.json` and `SHA256SUMS` from `releases/latest/download/` (or `download/v<version>/`). No release
   at that address says so (a repository with only draft or pre-releases has no `latest`).
3. **Archive.** Download to a private temp folder, compare its SHA-256 with `SHA256SUMS`; mismatch deletes it and stops.
4. **Node.** `release.json.node` -> `<root>/runtime/node-<ver>/` from `https://nodejs.org/dist/v<ver>/`, SHA-256 compared with that
   release's `SHASUMS256.txt` (HTTPS only, bounded redirects), member paths checked, extracted `node --version` must match. A folder
   already there that runs is reused. The GPG signature of `SHASUMS256.txt` is not checked.
5. **Stage and switch.** Unpack to `<root>/versions/.staging-<pid>`, run the private Node on its `bin/qbit.mjs --version` with an empty
   `PATH`, rename to `versions/<version>`, write the `NODE` file (folder name of the runtime), then write `current` through a temp
   file and rename. A dead process's `.staging-*` is removed; a live one stops the install.
6. **Launcher.** `<root>/bin/qbit` (POSIX `sh`) or `qbit.cmd`: marked as generated; reads `current`, runs the private Node on that
   version's `bin/qbit.mjs`. An existing file at that path without the marker is never replaced (stop and say).
7. **Ledger.** `<root>/ledger.json` lists every path created in this run and the PATH entry (plan section 2).
8. **PATH.** POSIX: one marked block (`# >>> qbit-shell >>>` ... `# <<< qbit-shell <<<`) in `~/.zshrc`, or `~/.bashrc`
   (`~/.bash_profile` on macOS without one), rewritten in place so there is one; a symlinked, read-only or unknown-shell profile, or
   `--no-modify-path`, prints the exact line and edits nothing. Windows: the **user** `Path` only, `<root>\bin` first, no duplicate.
9. **Doctor.** Runs `qbit doctor` and prints it; a non-zero exit is a warning, the install is still reported as done, and the last
   line says what to fix. No model login here (Phase 3).

`--dry-run` runs only read-only probes and prints `would ...` for the rest, ending with `Dry run: nothing was changed.`
Installing over an existing install of the same version repairs missing pieces and downloads nothing it already has; over another
version it changes nothing and points at `qbit update`.

## Test seams (environment only, not for users)

`QBIT_RELEASE_BASE_URL` (default the GitHub address; `file://` allowed), `QBIT_NODE_DIST_URL`, `QBIT_INSTALL_UNAME_S`,
`QBIT_INSTALL_UNAME_M`, `QBIT_INSTALL_PATH_STORE` (a file standing for the Windows user `Path`). They change where a read comes
from, never what is checked.

## Tests

`test/helpers/fake-release.mjs` builds a tiny release in a temp folder (a real archive with a stub `bin/qbit.mjs`, a `SHA256SUMS`
computed at run time, a stub Node archive with a runnable `node` and its `SHASUMS256.txt`). `test/install-sh.test.mjs` (POSIX and
Git Bash): help and unknown option; dry run writes and runs nothing; no `latest` release; wrong archive checksum (exit 1, nothing
left, no profile edit); wrong Node checksum; real run (layout, `current`, `NODE`, shim runs, ledger lists every created path, one
PATH block, `~/.pi` and the credential name never appear); second run changes nothing; a different installed version points at
`qbit update`; `--no-modify-path`; unknown shell prints the line; foreign `qbit` at the shim path is never replaced; interrupted
install (a stale `.staging-*`) is cleaned; static contract (no `sudo`, `su`, `doas`, `eval`, pipe into a shell, no credential name;
Node pin comes from `release.json`). `test/install-ps1.test.mjs` (Windows only, skipped and reported elsewhere): the same vectors
plus `iex` without `exit`, the user `Path` merge (other entries kept in order, no duplicate, stale qbit entry replaced) and
`qbit.cmd` with awkward arguments (`a&b`, `"x y"`, `%PATH%`) reaching Pi unchanged.

CI `e2e-install` (3 systems): PATH stripped of node, npm and pi, empty HOME, the real script against the just-built artifact served
by a loopback server; asserts the launcher's Node is `<root>/runtime/...`, the pinned Pi and qbit-ai are the ones loaded (Phase 1
scripted session completes), `qbit doctor` exits 0 with `0 warn`, nothing written outside `<root>`, the temp folder, and the user
PATH or one profile; prints the install time (target under 3 minutes). On Windows it runs under `powershell.exe` (5.1) and `pwsh`.

## Known limits

- Real downloads from nodejs.org and GitHub are exercised only in CI and `release-smoke`; local tests use the fake release.
- Alpine (musl) cannot run the downloaded Node: the script says so and stops.
- `qbit.cmd` passes arguments through `cmd.exe`; characters `cmd` itself interprets are the risk the awkward-argument test covers.
- macOS and Windows warn about a downloaded, unsigned script on first run (no paid signing, D49.11); the README says so.
- WSL installs inside the Linux side; it never touches the Windows install.
