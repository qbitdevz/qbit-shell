# qbit-shell

qbit-shell is the product half of qbit: a launcher that runs its **own pinned copy of [Pi](https://www.npmjs.com/package/@earendil-works/pi-coding-agent)** with the **qbit-ai** engineering core loaded, in its own home folder. The engineering (rules, skills, guards, memory, delegation, review) lives in [qbit-ai](https://github.com/qbitdevz/qbit-ai); qbit-shell pins an exact qbit-ai commit and an exact Pi version.

**Status: pre-release.** Nothing is published and there is no one-command installer yet. What works today, from a checkout:

```
npm install
node bin/qbit.mjs setup      # checks the bundled Pi, the qbit-ai core, node and git
node bin/qbit.mjs --version  # qbit-shell, qbit-ai and Pi versions
node bin/qbit.mjs doctor     # read-only health report (add --json for scripts); exit 1 only when a required item fails
node bin/qbit.mjs backup list # snapshots of settings.json, AGENTS.md, models.json, mcp.json and the setup record; `backup restore <id>` puts one back
node bin/qbit.mjs            # starts the bundled Pi with qbit-ai; run /login the first time
```

## What it does

- Runs the Pi that is installed as its own dependency, with the same Node that runs the launcher. It never looks for `pi` on `PATH` and never starts a shell.
- Keeps its data in `~/.qbit-shell/agent` (override with `QBIT_HOME`). It never reads or writes Pi's `~/.pi`, and it imports no personal rules from anywhere.
- Switches off Pi's anonymous install telemetry (`PI_TELEMETRY=0`) and Pi's request to pi.dev for a newer version. qbit-shell sends nothing of its own. A value you set yourself in the environment is respected.
- When no model is configured it tells you to run `/login`. Credentials are Pi's: qbit-shell never reads, copies, prints or backs up Pi's credential file. Its "is a model configured?" hint only asks the file system whether that file exists and is larger than an empty object (a `stat`); it never opens it, and a test fails if any code path does.
- Backups cover `settings.json`, `AGENTS.md`, `qbit-setup.json`, `models.json` and `mcp.json`. The last two can hold keys, so the backups folder and every file in it are readable only by you: `0700`/`0600` on macOS and Linux; on Windows the folder's ACL is rewritten with `icacls` so that only your account has access (SYSTEM and Administrators lose access to that folder; a backup that cannot be made private is not made). Their content is never printed or logged.

## Release builds

A tag `v<version>` makes the `release` workflow build one archive per system on its own free GitHub-hosted runner and smoke-test it on a clean runner of the same system, with no Node or Pi on `PATH` (the archive runs on its own private Node). It then writes `SHA256SUMS`, attests every file with GitHub build provenance and creates a **draft** release. It never publishes: the owner does, after CI is green and a manual run on each system.

| System | Archive | Free runner |
|---|---|---|
| Windows 64-bit | `qbit-shell-<version>-win32-x64.zip` | `windows-latest` |
| macOS, Apple chips | `qbit-shell-<version>-darwin-arm64.tar.gz` | `macos-latest` |
| macOS, Intel chips | `qbit-shell-<version>-darwin-x64.tar.gz` | `macos-15-intel` |
| Linux 64-bit | `qbit-shell-<version>-linux-x64.tar.gz` | `ubuntu-latest` |
| Linux ARM 64-bit | `qbit-shell-<version>-linux-arm64.tar.gz` | `ubuntu-24.04-arm` |

Build one for the machine you are on, then smoke-test it the same way CI does:

```
node scripts/build-release.mjs --out <dir>
node scripts/release-smoke.mjs --dist <dir> --platform <os>-<arch> --work <new empty dir>
```

Check a downloaded release: `sha256sum -c SHA256SUMS --ignore-missing` and `gh attestation verify <file> --repo qbitdevz/qbit-shell`. Details: `docs/build/phase2/unit-a-release.md`.

## Requirements

Node 22.19 or newer and git. Install and update scripts, a private Node, tools, and the interface come in later phases; see `docs/`.

## Licence

MIT, see `LICENSE`. Third-party notices: `THIRD_PARTY_NOTICES.md`.
