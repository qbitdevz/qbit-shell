# Unit a: the release artifact and its workflow

Part of `00-plan.md`. Spec chain: product.md 3.4, 5.3 (steps 3 and 5), 5.9 (trust), 7.3; D49.2, D49.11, D49.13. Status:
**built, except `newest-pi.yml`** (not written; see Known limits). Files: `scripts/build-release.mjs`,
`scripts/release-smoke.mjs`, `.github/workflows/release.yml`, `test/release-build.test.mjs`, `test/release-smoke.test.mjs`,
`package.json` (`qbitShell.node`). Choices: `docs/decisions.md` S3 points 3 to 6, 16, 17, amended by S4.2 and S4.4.

## Rule

A qbit-shell release is a GitHub Release whose assets are everything an install needs, so installing downloads from one
place and runs no `npm`. It is built by a workflow from a tag, never by hand, and **created as a draft**: the owner publishes
it (Working Agreement rule 5; owner decision S4.4, "Con el CI verde y una prueba a mano por sistema"). Nothing is signed with a
paid certificate; every asset is covered by a SHA-256 line and by GitHub's free build provenance. The build work in this
repository creates no tag and no release.

## What a release contains

| Asset | What |
|---|---|
| `qbit-shell-<version>-<os>-<arch>.tar.gz` (`.zip` on Windows) for `win32-x64`, `darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-arm64` | `bin/`, `package.json`, `package-lock.json`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, `release.json`, and `node_modules/` made by `npm ci --omit=dev --ignore-scripts` from the lockfile: the exact Pi (`@earendil-works/pi-coding-agent`, 1.6.0 today) and the exact qbit-ai commit (`#96fd791...`) |
| `release.json` | `{ qbitShell, qbitAi: { commit, version }, pi, node, tag, commit, targets }`. The copy inside each archive has the same fields without `targets`, plus `platform` and `files` (the number of files in the archive besides `release.json`). `node` is the private Node the installer fetches (S3.4); it lives in `package.json` under `qbitShell.node` and nowhere else |
| `package-lock.json` | the lockfile the archives were built from (readable without unpacking) |
| `SHA256SUMS` | `sha256  filename` (`sha256sum` format, sorted) for every other asset |
| `install.sh`, `install.ps1` | the install scripts of this tag (unit b); copied into the release only when they exist in `scripts/`, so a release made before unit b has none and says so in the log |

No Node is in the archive: the installer downloads it from nodejs.org and verifies it there (unit b). Archives are per
system because the production dependencies are installed on the machine that builds them and Pi ships prebuilt native pieces for
every system inside one package (`pi-tui/native/<os>/prebuilds/<os>-<arch>/*.node`); per-system archives keep each download to
what runs.

Measured (2026-11-28, tag-less local builds of the commit under test): `win32-x64` zip 34.2 MiB, 16,195 files, 117.4 MiB of
`node_modules` unpacked (built on Windows 11); `linux-x64` tar.gz 25.7 MiB, 16,177 files, the same 117.4 MiB unpacked (built on
Ubuntu in WSL, Node 24.22.3). The other three targets are built for the first time by CI.

## The five systems and their free runners (S4.2)

| Target | Runner label (public repository, free) | Archive |
|---|---|---|
| win32-x64 | `windows-latest` | `.zip` |
| darwin-arm64 | `macos-latest` | `.tar.gz` |
| darwin-x64 | `macos-15-intel` | `.tar.gz` |
| linux-x64 | `ubuntu-latest` | `.tar.gz` |
| linux-arm64 | `ubuntu-24.04-arm` | `.tar.gz` |

Sources and the watch-points (the Intel Mac runner) are in `docs/decisions.md` S4.2. Each target is built on its own system
(the builder refuses another platform), so nothing is cross-built or emulated and every archive is smoke-tested on the system it is for.

## Trigger

`release.yml` runs on a tag push `v*`, on manual dispatch (builds and smoke-tests everything, publishes nothing) and on a pull
request that touches `scripts/`, `bin/`, `package*.json` or the workflow itself (same as dispatch). It fails when the tag is not
`v` plus the version in `package.json`, when the lockfile holds an ssh address, when the staged tree does not print the pinned
versions with `--version`, or when the archive lists a different number of files than `release.json` says.

## Effect

- `scripts/build-release.mjs --out <dir> [--tag vX.Y.Z] [--commit <sha>]`: stages the listed files, runs
  `npm ci --omit=dev --ignore-scripts` in the stage (no install script of any dependency runs), runs `bin/qbit.mjs --version` from
  the stage and checks the three versions, writes `release.json`, packs with the system `tar` (`System32\tar.exe` on Windows, which
  is bsdtar and writes the `.zip`), lists the archive and compares the count, writes `<archive>.sha256`, prints name, size, sha256
  and counts. `--finalize --dir <dir> --tag <t> --commit <sha> [--notes <file>]` checks all five archives against their side files,
  writes `release.json` and `SHA256SUMS`, copies the lockfile and the install scripts that exist, removes the side files and
  writes the draft's note (with the verify commands and the owner's checklist). Pure pieces (`stage`, `releaseJson`, `sumsFile`,
  `parseSums`, `verifySums`, `assertTag`, `assertLockfileHttps`, `readPins`) are exported for tests.
- `release.yml`, three job groups, every action pinned by a full commit SHA:
  1. `build` (matrix of the five runners; read-only token, no write permission anywhere in it): `setup-node` with the exact
     private Node version, the builder, `upload-artifact` with `retention-days: 1`.
  2. `smoke` (same matrix, needs `build`, a different job and so a different clean runner): downloads the archive and runs
     `scripts/release-smoke.mjs`. Which Node runs what: **the runner's own preinstalled Node runs only the driver script**
     (download, verify, unpack with the system `tar`, start processes). **The archive is run only by the private Node**, the exact
     version named in the archive's `release.json`, downloaded from nodejs.org and checked against that release's `SHASUMS256.txt`.
     The child's `PATH` is that Node's folder first, then every other folder that holds no `node`, `npm`, `npx`, `corepack` or `pi`;
     the driver searches that `PATH` itself and fails if another Node, npm or any Pi is reachable (the npm that ships inside the
     private Node's own folder is allowed). `HOME`, `USERPROFILE` and `QBIT_HOME` are fresh folders; `NODE_OPTIONS`, `npm_*`,
     `PI_*` and `QBIT_*` are dropped. It then runs `node --version`, `qbit --version` and `qbit setup` from the unpacked archive and
     checks exit codes and output (versions, "(bundled, tested)", "Setup done"). The smoke runs on the archive artifact of the same
     run, checked against the build job's checksum, not on the draft's assets (a draft is not readable with the read-only token).
  3. `publish` (ubuntu; only on a tag; the only job with `contents: write`, `id-token: write`, `attestations: write`): downloads the
     five archives, runs `--finalize`, attests every asset with `actions/attest-build-provenance` (v4.2.2, commit
     `4d101475d8b20a2381f78447822ac1eab6504dd8`, checked 2026-11-28) and creates the release with
     `gh release create --draft --verify-tag` using the job's own token. No other secret exists, and `publish` needs every smoke job to
     pass, so a failed smoke makes no draft. The step is **re-runnable**: it lists the releases (`gh release list --json tagName,isDraft`,
     which includes drafts for a token with `contents: write`); a leftover **draft** for the tag (a run that died during the upload) is
     deleted with `gh release delete --yes` (the tag stays) and created again; a **published** release for the tag stops the job with
     an error and is never touched. The attestation step runs again on a re-run; a second attestation of the same bytes is harmless.
  `--finalize` checks everything first (archive present, side file present, checksum equal; each failure names the file) and removes the
  `.sha256` side files only after `SHA256SUMS` was written and verified, so a failed run leaves the folder as found.
- Provenance is verified by anyone with `gh attestation verify <file> --repo qbitdevz/qbit-shell`; the installer does not need
  `gh` and checks `SHA256SUMS` only. The release note says both.

## Free tier (checked live 2026-11-28)

- Actions: standard GitHub-hosted runners, all five labels above, are free and unlimited on public repositories (docs.github.com,
  "GitHub-hosted runners", table "Standard runners for public repositories"); the repository must stay public (product.md 7.1).
- Provenance: the `actions/attest-build-provenance` README at the pinned commit: "If you are on a GitHub Free, GitHub Pro, or GitHub
  Team plan, artifact attestations are only available for public repositories"; a public repository uses Sigstore's public-good
  instance. Free while public; if the repository ever goes private, drop the step (the build must still pass). Note from the same
  README: from v4 the action is a wrapper on `actions/attest`, which the authors recommend for new work; kept as the task asked,
  worth revisiting when v4 is retired.
- Releases: docs.github.com, "About releases": each file under 2 GiB, no limit on a release's total size or bandwidth. Five archives
  of 25 to 35 MiB are far inside it. Workflow artifacts expire after one day.
- Minutes: unlimited on public repositories; macOS runners are the slowest to start. A tag run is 5 builds + 5 smokes + 1 publish.

## Tests

`test/release-build.test.mjs` R1 to R14 (no network): the five targets and their runner labels; archive names; pins read from
`package.json` and the lockfile and the Node pin being one value; `release.json` shape; `stage` copies only the listed files and
none of `test/`, `docs/`, `scripts/`, `.github/`, `.git`, `node_modules`; `sumsFile` format, `parseSums`, a mutated or missing asset
fails `verifySums`; tag/version mismatch refuses; a lockfile with `git+ssh` refuses; static checks of the workflows (every `uses:`
pinned by a 40-hex SHA in every workflow, the attest action at its pinned commit, no `secrets.` at all, write permissions only in
`publish`, `--draft` present and no publish/latest flag anywhere, `retention-days: 1`, `--verify-tag`, a runner label per target,
`setup-node` pinned to `qbitShell.node`, `needs` chain). `test/release-smoke.test.mjs` S1 to S3: the nodejs.org file names, the
PATH cleaning and the smoke environment. `test/release-advisories.test.mjs` A1 to A17: `finalize` (good folder, missing archive,
checksum mismatch, missing side file, wrong tag; nothing deleted on failure), `download` (timeout signal, bounded retry of network
errors, timeouts and 5xx, no retry of a 404, a real abort), git next to node (a shim folder keeps `git` reachable without letting node
or npm through), `pickArchive`, both argument parsers, and the re-runnable publish step.

## Smoke driver details

- `download` (nodejs.org file and checksums): 120 s timeout per attempt, 4 attempts, pauses of 2, 4, 8 s; retries network errors,
  timeouts, 408, 429 and 5xx; a 404 fails at once.
- On a runner where `git` lives in the same folder as `node` (Homebrew, `/opt/homebrew/bin`), `cleanPath` would drop it. The driver
  resolves git's absolute path first and, if the clean PATH lost it, puts a folder `<work>/gitbin` holding only a `git` shim (a shell
  script, `git.cmd` on Windows) that runs the real git by absolute path, at the end of the clean PATH. Node, npm and Pi stay out. The real build and smoke are the `release.yml` jobs on a pull request or dispatch.

## Known limits

- Builds are not reproducible bit for bit (tar and zip timestamps); provenance says where they came from, not that they repeat.
- `--ignore-scripts` assumes neither Pi nor qbit-ai needs an install script. Their prebuilt natives are in the package; the staged
  tree is run with `--version` before packing, and the builder fails loudly if a piece is missing.
- Packing the Windows zip took about four minutes on the developer machine (16k small files, real-time scanning); on Linux it took
  four seconds. CI times for the Windows job are not known yet.
- `darwin-arm64`, `darwin-x64` and `linux-arm64` have not run anywhere yet; `linux-x64` and `win32-x64` were built and smoke-tested
  locally. First run on macOS is the first CI run.
- `release: published` smoke (the real one-line install from the real URL) needs unit b and can only run after the owner publishes
  the first draft.
- `newest-pi.yml` (weekly newest-Pi check, D49.13) is not written: it needs the install end-to-end job of unit b to be useful.
- The workflow's smoke checks the archive artifact of the run; the draft's own bytes are the same files, compared by checksum in
  `--finalize`, but the draft is not downloaded again.
