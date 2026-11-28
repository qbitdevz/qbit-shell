# Unit d: backups of the config, with restore

Part of `00-plan.md`. Spec chain: product.md 5.7 ("Backups"); D49.5 (the user's own files are theirs). Ports: gentle-shell
`bin/gentle-shell.mjs` (`snapshotFile`, `restoreFile`, `writeFileAtomically`), gentle-ai `internal/backup/retention.go`
(checksum, duplicate detection, prune), via the held `feat/p1-commands` `bin/backup.mjs`. Status: **built** (`bin/backup.mjs`,
`bin/commands.mjs`, one change in `bin/setup.mjs`; tests `test/backup.test.mjs`, `test/setup-backup.test.mjs`, `test/commands.test.mjs`).
Choices: `docs/decisions.md` S3 points 7 and 8.

## Rule

Before qbit-shell writes a config file it does not exclusively own, it takes a snapshot, and any snapshot can be put back
with `qbit backup restore <id>`. Backups cover exactly `settings.json`, `AGENTS.md` and `qbit-setup.json` of the home.
`models.json` and `mcp.json` are not covered (they can hold keys or tokens) and Pi's credential file is refused by name.
A backup lives only inside the home it protects, in `<home>/backups/`, private to the user on POSIX.

## Trigger

- `qbit setup` snapshots the previous `qbit-setup.json` before rewriting it (`reason: "qbit setup"`). A failed snapshot is
  printed and setup goes on.
- Unit e (`qbit update`) snapshots the three files before switching versions; unit f (`qbit uninstall`, without `--purge`)
  before removing anything. They call `backupConfig({ home, reason })`, which never throws.
- `qbit backup list [--json]`, `qbit backup restore <id>`. `qbit backup` alone or with another form prints the usage and exits 2.

## Effect

1. `createBackup`: copies each existing file to `<home>/backups/<id>/files/<n>` and writes `manifest.json`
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

`test/backup.test.mjs` B1 to B15: manifest and ids, no backup when nothing exists, no duplicate, same-millisecond ids,
retention and foreign entries left alone, restore round trip and undo, absent-before files, a tampered copy refuses everything,
bad ids and a manifest path outside the home, credential file and outside paths refused, mode and atomic write, unreadable
manifests skipped, the sources never spell the credential file name, the covered set excludes `models.json` and `mcp.json`
(a key written there is not found in any backup), `backupConfig` returns `{ error }`, the backups folder is `0700` (POSIX;
skipped on Windows, runs in CI on the two POSIX systems). `test/setup-backup.test.mjs`: `qbit setup` keeps the previous record
and a restore brings it back; a failed snapshot is reported and does not stop setup. `test/commands.test.mjs`: list, JSON list,
restore, unknown id, usage, through the launcher.

CI: `e2e-update` takes a snapshot through `qbit update` and restores it; `e2e-uninstall` finds the snapshot still in `agent/backups`.

## Known limits

- The covered set is fixed. A file Pi or qbit-ai adds later is not protected until it is named here.
- Backups sit next to the files they protect: they do not survive deleting the home. They are an undo, not an archive.
- Mode bits are kept on POSIX; Windows ACLs are not recorded.
- The `0700` check has not run on a POSIX system yet (written on Windows); the first CI run decides.
