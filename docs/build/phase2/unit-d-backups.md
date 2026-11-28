# Unit d: backups of the config, with restore

Part of `00-plan.md`. Spec chain: product.md 5.7 ("Backups"); D49.5 (the user's own files are theirs). Ports: gentle-shell
`bin/gentle-shell.mjs` (`snapshotFile`, `restoreFile`, `writeFileAtomically`), gentle-ai `internal/backup/retention.go`
(checksum, duplicate detection, prune), via the held `feat/p1-commands` `bin/backup.mjs`. Status: **built** (`bin/backup.mjs`,
`bin/commands.mjs`, one change in `bin/setup.mjs`; tests `test/backup.test.mjs`, `test/setup-backup.test.mjs`, `test/commands.test.mjs`).
Choices: `docs/decisions.md` S3 points 7 and 8, amended by S4.3.

## Rule

Before qbit-shell writes a config file it does not exclusively own, it takes a snapshot, and any snapshot can be put back
with `qbit backup restore <id>`. Backups cover exactly `settings.json`, `AGENTS.md`, `qbit-setup.json`, `models.json` and `mcp.json` of the home. The last two can hold
API keys or tokens; the owner chose to include them (`docs/decisions.md` S4.3: "Sí, con permisos solo para tu usuario"), so the
backup folder and every file in it are private to the user, and Pi's credential file is still refused by name and never read.
A backup lives only inside the home it protects, in `<home>/backups/`.

## Trigger

- `qbit setup` snapshots the previous `qbit-setup.json` before rewriting it (`reason: "qbit setup"`). A failed snapshot is
  printed and setup goes on.
- Unit e (`qbit update`) snapshots the three files before switching versions; unit f (`qbit uninstall`, without `--purge`)
  before removing anything. They call `backupConfig({ home, reason })`, which never throws.
- `qbit backup list [--json]`, `qbit backup restore <id>`. `qbit backup` alone or with another form prints the usage and exits 2.

## Permissions (S4.3, `bin/private.mjs`)

- POSIX: `<home>/backups`, each snapshot folder and its `files/` are `0700`; every stored copy and every `manifest.json` is `0600`
  (written with that mode, then `chmod`ed; an older, too-open `backups/` folder is tightened on the next backup). The source file's own
  mode is untouched and recorded in the manifest.
- Windows (no mode bits): the ACL of `<home>/backups` is rewritten with `<SystemRoot>/System32/icacls.exe`:
  `/inheritance:r /grant:r *<current SID>:(OI)(CI)F`. The SID comes from `whoami /user`. Everything below inherits that single entry, so
  only the current user can read, change or delete it; SYSTEM, Administrators and Users lose access to that folder (a SYSTEM backup
  tool would not see it). `/T` is not used: it strips the inherited entries of files and would leave them unreadable. Both programs are
  started from System32 by full path, never through `PATH`.
  `/inheritance:r` drops only the inherited entries: an entry the folder already carries explicitly (found on the GitHub Windows runner,
  where the P6 test saw 3 entries instead of 1) stays. So `makePrivate` runs `/inheritance:r`, lists the ACL (`icacls <path>`), removes
  every entry that is not the current user's (`/remove`, by name or `*SID`), grants the user, and **reads the ACL back: it must be exactly
  one entry, the user's, with full control, or it throws**. A stored file or sub-folder (`inherited: true`) is read back too (one `icacls`
  call) and is rewritten only if it is not already exactly that, so a copy that did not take the folder's ACL is still tightened.
- Fail closed: the folder is restricted **before** the first copy is made; if `whoami` or `icacls` fails, `createBackup` throws and
  stores nothing, `backupConfig` returns `{ error }` (the message names the path, never the tools' output or any content).
- Never printed or logged: `backup list` shows ids, times, reasons and counts; `restore` names relative paths; manifests hold path,
  size, SHA-256 and mode only; no code path writes file content to stdout, stderr or a log.

## Effect

1. `createBackup`: restricts `<home>/backups` to the user, then copies each existing file to `<home>/backups/<id>/files/<n>` and writes `manifest.json`
   `{ version: 1, id, createdAt, reason, checksum, files: [{ path, existed, stored, size, sha256, mode }] }`. `id` is the UTC
   time `YYYYMMDDTHHMMSSmmmZ`, with `-2`, `-3` on a collision. Returns the manifest; `undefined` when none of the files
   exists or the newest snapshot holds the same content (no duplicate).
2. Only files inside the home are accepted; any other path, or the credential file name, throws.
3. Retention: the 20 newest are kept. Only id-named folders with a readable manifest are counted or removed.
4. `restoreBackup`: validates the id shape, the manifest, that every path stays inside the home and every stored copy matches
   its SHA-256; then snapshots the current state (`before restore <id>`, so a restore can be undone) and writes each file
   atomically (temp file in the same folder, then rename, mode kept). A file that did not exist when the snapshot was taken
   is left alone and reported. Any failed check restores nothing and takes no snapshot.
5. `qbit backup list`: `id  createdAt  reason  n files` per line, newest first, or `no backups`; `restore` prints what was
   restored, what was left alone and the id of the pre-restore snapshot; exit 1 for an unknown or damaged id. Neither command
   creates the home.

## Tests

`test/backup.test.mjs` B1 to B15 and `test/backup-private.test.mjs` P1 to P8 (P1, P2: POSIX modes, skipped on Windows; P3, P4: the Windows commands and failing closed, with injected `whoami`/`icacls`, run everywhere; P5: nothing is stored when the folder cannot be restricted; P3, P3b, P4 use an in-memory fake `icacls` (explicit extra entries removed, children verified, every step failing, a read-back that still shows another entry); P6: the real ACL on Windows, skipped elsewhere: one entry, the current user, no Everyone/Users/SYSTEM/Administrators; P6b: the real `icacls` on a folder given explicit Users and SYSTEM entries first, and on a file given an extra entry: exactly one entry after `makePrivate`; P7: a secret in `models.json` and `mcp.json` never appears in the output of list, list --json, restore or a refused restore; P8: restore keeps mode and content): manifest and ids, no backup when nothing exists, no duplicate, same-millisecond ids,
retention and foreign entries left alone, restore round trip and undo, absent-before files, a tampered copy refuses everything,
bad ids and a manifest path outside the home, credential file and outside paths refused, mode and atomic write, unreadable
manifests skipped, the sources never spell the credential file name, the covered set is the five files and never the credential file (B13), `backupConfig` returns `{ error }`, the backups folder is `0700` (POSIX;
skipped on Windows, runs in CI on the two POSIX systems). `test/setup-backup.test.mjs`: `qbit setup` keeps the previous record
and a restore brings it back; a failed snapshot is reported and does not stop setup. `test/commands.test.mjs`: list, JSON list,
restore, unknown id, usage, through the launcher.

CI: `e2e-update` takes a snapshot through `qbit update` and restores it; `e2e-uninstall` finds the snapshot still in `agent/backups`.

## Known limits

- The covered set is fixed. A file Pi or qbit-ai adds later is not protected until it is named here.
- Backups sit next to the files they protect: they do not survive deleting the home. They are an undo, not an archive.
- Mode bits are kept on POSIX; Windows ACLs of the source files are not recorded, and a restored file on Windows takes the ACL of its folder.
- A backup of a secret is still a second copy of it, protected only by the account's permissions: anyone with the user's account (or
  root, or an Administrator who takes ownership) can read it. Deleting the home deletes the copies.
- The `0700`/`0600` tests ran on Linux (WSL Ubuntu, Node 24.22.3) and pass; macOS has not run them yet (the first CI run decides). The
  real-ACL test ran on Windows 11 only.
