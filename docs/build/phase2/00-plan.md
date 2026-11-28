# Phase 2: one-command install, update, doctor, backups, uninstall

Spec chain: `qbit-ai/odd/tasks/product-parity.md` P1 (S3, S5, S7); `qbit-ai/docs/product/product.md` sections 5, 7, 9
(Phase 2); decisions D48 and D49 (points 2 install commands in qbit-shell GitHub Releases, 3 private Node, 7 one
`qbit update` with `--check` and `--rollback` that announces and never installs by itself, 8 no telemetry, 11 SHA-256 and
free GitHub provenance, 13 pinned tested Pi per release and a weekly newest-Pi check). Open choices: `docs/decisions.md` S3
(decided by Opus, pending owner review). Real product decisions: the end of this file.

Status: written 2026-11-28. Units (c), (d) and (a) are built on branch `feat/phase2`; (b), (e), (f) are specified only. The owner
answered the four open points of section 6 the same day (`docs/decisions.md` S4).

## 1. What Phase 2 delivers

A person with nothing installed runs one command on macOS, Linux (WSL included) or Windows, with no administrator rights,
and gets a working `qbit`: its own Node, the pinned Pi and the pinned qbit-ai, a launcher on the user's PATH, a record of
every file placed. Later: `qbit doctor`, `qbit update` (with `--check` and `--rollback`), `qbit backup`, `qbit uninstall`.
Nothing is installed from npm at install time; nothing is sent anywhere (D49.8).

Exit criterion (product.md section 9): on clean CI runners of the five systems (S4.2), install, doctor green, update from the
previous tag, rollback, uninstall leaves no file outside its folder; no administrator step; install time recorded (target
under 3 minutes on a runner). A manual run on one clean VM per system is a release check, results in the release note.

## 2. The contract every unit shares

Layout. `<root>` is `~/.qbit-shell` on every system (`QBIT_ROOT` overrides it; never inside `~/.pi`). The agent folder
(`<root>/agent`, `QBIT_HOME` overrides it) is the user's: update never touches it, uninstall keeps it unless `--purge`.

```
<root>/versions/<version>/    one frozen release: bin/, package.json, package-lock.json, node_modules (Pi, qbit-ai), release.json
<root>/current                one line: the active version (text file, not a symlink; switched by write-temp-then-rename)
<root>/runtime/node-<ver>/    the private Node (the only Node qbit ever runs)
<root>/tools/                 Phase 3
<root>/bin/qbit(.cmd)         the launcher shim: runs <root>/runtime/node-*/node <root>/versions/<current>/bin/qbit.mjs
<root>/ledger.json            every path the installer created, plus the PATH entry it added
<root>/agent/                 the home (settings.json, AGENTS.md, sessions, memory, backups/ ...)
```

`release.json` (inside every release and also a release asset): `{ qbitShell, qbitAi: {commit}, pi, node, built, files }`.

Ledger (`ledger.json`): `{ version: 1, root, installedAt, entries: [{ kind: "dir"|"file"|"path-entry"|"profile-block", path|value, release }] }`.
Uninstall removes only what the ledger lists; a path that is not in the ledger is never deleted.

Rules for all units: no administrator rights; nothing in `~/.pi`; Pi's credential file is never read, copied, listed or
backed up; the free tier only (standard GitHub-hosted runners, public repository, GitHub Releases limits checked in unit a);
user files are never replaced unless marked as ours; every step that fails leaves the previous state as it was.

## 3. Units, build order, size

Size = code + tests, in lines, estimated; the limit per unit is about 800. The install scripts are split in two for that.

| Order | Unit | Document | Estimate | State |
|---|---|---|---|---|
| 1 | c. `qbit doctor` | `unit-c-doctor.md` | built: 191 + 71 (commands) + 239 + 95 = 596 | built |
| 2 | d. backups with restore | `unit-d-backups.md` | built: 243 + 215 + 37 + 29 (launcher and setup edits) = 524; plus permissions: `private.mjs` 48 + 190 (tests) | built, permissions added (S4.3) |
| 3 | a. release artifact and workflow | `unit-a-release.md` | built: 271 (builder) + 181 (smoke) + 134 (workflow) + 229 (tests) = ~815 | built; `newest-pi.yml` not yet |
| 4 | b1. `install.sh` (macOS, Linux, WSL) and the ledger | `unit-b-install.md` | 380 + 400 = ~780 | specified |
| 5 | b2. `install.ps1` (Windows) | `unit-b-install.md` | 330 + 400 = ~730 | specified |
| 6 | e. `qbit update`, `--check`, `--rollback`, the start-up notice | `unit-e-update.md` | 330 + 380 = ~710 | specified |
| 7 | f. `qbit uninstall` | `unit-f-uninstall.md` | 200 + 250 = ~450 | specified |

Why this order: doctor and backups need no release and are the checks later units use; the artifact comes before the
installer that downloads it; update needs an installer to have laid out `versions/` and `current`; uninstall needs the ledger.
The first full run of the exit criterion needs units a, b1, b2, e, f; until a real tag exists the CI jobs use an artifact built
in the same run (`docs/decisions.md` S3 point 16).

## 4. CI jobs of Phase 2 (each unit adds its own; all on ubuntu, macOS and Windows latest, standard runners)

| Job | Added by | Proves |
|---|---|---|
| `npm test` (exists) | all | unit tests, 3 systems x Node 22, 24, 26 |
| `build` + `smoke` of `release.yml` (the former `release-build`) | a | on each of the five systems: the archive builds from the lockfile, its `release.json` matches the file count, and unpacked in an empty folder with no Node or Pi on PATH it runs `--version` and `setup` with its own private Node |
| `e2e-install` | b | with PATH stripped of node, npm and pi and an empty HOME: the real script installs from the just-built artifact, `qbit --version` uses the private Node, `qbit doctor` exits 0 with no `warn`, the scripted session of Phase 1 completes, install time is printed |
| `e2e-update` | e | install the previous artifact, `qbit update --check` reports the new one and changes nothing, `qbit update` installs it side by side, `qbit --version` shows the new one, `qbit update --rollback` shows the old one, `agent/` is byte for byte unchanged |
| `e2e-uninstall` | f | after install and update, `qbit uninstall` leaves no file outside `<root>/agent` and no PATH entry; with `--purge` nothing of `<root>` remains |
| `release-smoke` (on `release: published`) | a, b | the real one-line command, from the real release URL, on the five systems |
| `newest-pi` (weekly, D49.13) | a | installs the newest Pi on a branch, runs `npm test` and `e2e-install`, opens an issue on failure |

Until two tags exist, "the previous tag" is an artifact of the same builder with a lower version number, served by a local
loopback server standing for GitHub; the real GitHub path is covered only by `release-smoke` after the first publication.

## 5. Port map (MIT, notices stay in `THIRD_PARTY_NOTICES.md`)

| Source (v5.1.0) | Into | Unit |
|---|---|---|
| gentle-shell `bin/gentle-shell.mjs` (`snapshotFile`, `restoreFile`, `writeFileAtomically`) | `bin/backup.mjs` | d (built) |
| gentle-ai `internal/backup/retention.go` (checksum, duplicate, prune) | `bin/backup.mjs` | d (built) |
| gentle-ai `internal/doctor/doctor.go` (check shape) | `bin/doctor.mjs` | c (built) |
| gentle-ai `scripts/install.sh`, `scripts/install.ps1`; gentle-shell `scripts/bootstrap.sh` (pinned Node, SHA-256) | `scripts/install.sh`, `scripts/install.ps1` | b |
| gentle-shell `scripts/pi-update.mjs`, `installer-windows.mjs` | not ported: they update a global Pi; this product switches whole releases | e |
| held branch `feat/p1-commands`: `exec.mjs`, `update.mjs`, `upgrade.mjs` | not ported (global Pi, npm owner proofs, two commands): replaced by unit e | e |

Held work adapted, not copied: the dry-run vocabulary, the marked PATH block, the test seams and the checksum tests of
`feat/p1-install`; the whole of `bin/backup.mjs` and the shape of `bin/doctor.mjs` from `feat/p1-commands`.

## 6. Open points for the owner (plain words, with a recommendation)

Everything technical was decided with the recommended option and is in `docs/decisions.md` S3. These are the ones that
change what users get or what they are told. **All four are answered (S4, 2026-11-28); the owner's words are kept below each.**

1. **Does qbit tell you when a new version exists?** It would ask GitHub once a day, in the background, only the public
   release note of the newest version (nothing about you is sent beyond what any web request carries, such as your IP
   address), and show one line the next time you start. It never installs by itself. A switch turns it off.
   *Recommended: yes, on by default, with the off switch.* (D49.7 says it announces; this is whether it does so by default.)
   **Answered: "Un aviso por día al arrancar, con interruptor"** (S4.1). Unit e builds exactly this.
2. **Which systems get the first release?** Windows 64-bit, macOS with Apple chips, Linux 64-bit: the three free test
   machines. Not covered at first: Macs with Intel chips, Linux or Windows on ARM processors. *Recommended: these three,
   add others when someone asks.*
   **Answered: "También Mac Intel y Linux ARM"** (S4.2): five targets, each with a free runner for public repositories.
3. **Should config backups also copy `models.json` and `mcp.json`?** They may contain API keys or tokens; a backup would
   put a second copy of a secret on disk. *Recommended: no. Backups cover `settings.json`, `AGENTS.md` and the setup record.*
   **Answered: "Sí, con permisos solo para tu usuario"** (S4.3): both files are included; the backup folder and its files are
   readable only by the user (0700/0600; on Windows the ACL is narrowed to the current user); never printed or logged.
4. **When is the first public release published?** You approve every release. *Recommended: after CI is green on the
   three systems, the manual run on one clean machine per system is done, and the release note lists those results.*
   **Answered: "Con el CI verde y una prueba a mano por sistema"** (S4.4). The workflow creates a draft only; the owner publishes.
