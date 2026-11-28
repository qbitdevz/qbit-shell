# Unit a: the release artifact and its workflow

Part of `00-plan.md`. Spec chain: product.md 3.4, 5.3 (steps 3 and 5), 5.9 (trust), 7.3; D49.2, D49.11, D49.13. Status:
**specified, not built**. Files to write: `scripts/build-release.mjs`, `.github/workflows/release.yml`,
`.github/workflows/newest-pi.yml`, `test/release-build.test.mjs`. Choices: `docs/decisions.md` S3 points 3 to 6, 16, 17.

## Rule

A qbit-shell release is a GitHub Release whose assets are everything an install needs, so installing downloads from one
place and runs no `npm`. It is built by a workflow from a tag, never by hand, and **created as a draft**: the owner publishes
it (Working Agreement rule 5). Nothing is signed with a paid certificate; every asset is covered by a SHA-256 line and by
GitHub's free build provenance.

## What a release contains

| Asset | What |
|---|---|
| `qbit-shell-<version>-<os>-<arch>.tar.gz` (`.zip` on Windows) for `linux-x64`, `darwin-arm64`, `win32-x64` | `bin/`, `package.json`, `package-lock.json`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, `release.json`, and `node_modules/` made by `npm ci --omit=dev --ignore-scripts` from the lockfile: the exact Pi (`@earendil-works/pi-coding-agent`, 1.6.0 today) and the exact qbit-ai commit (`#96fd791...`) |
| `release.json` | `{ qbitShell, qbitAi: { commit, version }, pi, node, tag, commit }`; the same file is inside each archive. `node` is the private Node the installer fetches (S3.4) |
| `package-lock.json` | the lockfile the archives were built from (readable without unpacking) |
| `SHA256SUMS` | `sha256  filename` for every other asset |
| `install.sh`, `install.ps1` | the install scripts of this tag (unit b); the one-liners use `releases/latest/download/` |

No Node is in the archive: the installer downloads it from nodejs.org and verifies it there (unit b). Archives are per
system because Pi ships prebuilt native pieces for every system inside one package (found in `node_modules`:
`pi-tui/native/<os>/prebuilds/<os>-<arch>/*.node`); per-system archives keep each download to what runs.

## Trigger

`release.yml` runs on a tag push `v*` and on manual dispatch (dispatch builds and checks everything, publishes nothing).
It fails when the tag is not `v` plus the version in `package.json`, when the lockfile holds an ssh address, or when
`release.json` and the archive disagree.

## Effect

- `scripts/build-release.mjs --out <dir> [--platform <os>-<arch>]`: stages the files, runs `npm ci --omit=dev --ignore-scripts`
  in the stage (no install script of any dependency runs; the unpacked archive must still run `--version`, which is checked),
  writes `release.json`, packs with the system `tar` (bsdtar writes the `.zip` on Windows), prints the file list with sizes.
  Pure pieces (`stage`, `releaseJson`, `sumsFile`) are exported for tests.
- `release.yml`: `build` job on `ubuntu-latest`, `macos-latest`, `windows-latest` (read-only token) uploads the archive as a
  workflow artifact with `retention-days: 1`; `publish` job (ubuntu; `contents: write`, `id-token: write`, `attestations: write`)
  downloads them, writes `SHA256SUMS` and `release.json`, attests every asset with `actions/attest-build-provenance`
  (v4.2.2, commit `4d101475d8b20a2381f78447822ac1eab6504dd8`, checked 2026-11-28; pinned by SHA like every action here), and
  creates a **draft** release with `gh release create --draft` using the job's own token. No other secret exists.
- Provenance is verified by anyone with `gh attestation verify <file> --repo qbitdevz/qbit-shell`; the installer does not need
  `gh` and checks `SHA256SUMS` only. The release note says both.
- `newest-pi.yml` (weekly cron, D49.13): installs the newest Pi on a throwaway branch of the checkout, runs `npm test` and
  the install end-to-end job, and opens an issue on failure (`issues: write`). It never changes `main`.

## Free tier (checked live 2026-11-28)

- Actions: standard GitHub-hosted runners are free and unlimited on public repositories (docs.github.com, "Choose the runner
  for a job"); the repository must stay public (product.md 7.1).
- Provenance: docs.github.com, "Use artifact attestations": "on a GitHub Free, GitHub Pro, or GitHub Team plan, artifact
  attestations are only available for public repositories"; a public repository uses Sigstore's public instance. Free while
  public; if the repository ever goes private, drop the step (the build must still pass).
- Releases: docs.github.com, "About releases": each file under 2 GiB, no limit on a release's total size or bandwidth.
  Three archives of tens of megabytes are far inside it. Workflow artifacts expire after one day.

## Tests

`test/release-build.test.mjs` (no network): `stage` copies only the listed files and not `test/`, `docs/`, `.github/`, `.git`;
`releaseJson` carries the pinned versions read from `package.json` and the lockfile; the Node pin is a single value used by
the build and read by the installer; `sumsFile` format and a mutated asset fails the check; the tag/version mismatch refuses;
a lockfile with `git+ssh` refuses; static checks of both workflows (every `uses:` pinned by a 40-hex SHA, no `secrets.` except
the implicit token, `contents: read` on `build`, the draft flag present, `retention-days: 1`). CI job `release-build` runs the
real builder on the three systems, unpacks the archive into an empty folder and runs `node bin/qbit.mjs --version` and
`doctor` with the archive's own files (the doctor reports a source-style layout there).

## Known limits

- Builds are not reproducible bit for bit (tar and zip timestamps); provenance says where they came from, not that they repeat.
- `--ignore-scripts` assumes neither Pi nor qbit-ai needs an install script. Their prebuilt natives are in the package; if the
  first real build shows a missing piece, the builder fails loudly and this choice is reopened.
- First run on macOS and Linux has not happened. Intel Macs, Linux ARM and Windows ARM have no archive (plan, owner point 2).
- `release: published` smoke can only run after the owner publishes the first draft.
