# Unit f: `qbit uninstall`

Part of `00-plan.md`. Spec chain: product.md 5.7 ("Uninstall"); D49.8. Status: **specified, not built**. Files: `bin/uninstall.mjs`,
small change in `bin/commands.mjs`, `test/uninstall.test.mjs`. Choices: S3 points 7 and 14.

## Rule

`qbit uninstall` removes what the installer put on the machine and nothing else: the versions, the private Node, the launcher, the
ledger, and the PATH entry it added (the marked profile block, or the user `Path` entry on Windows). It leaves the agent folder (sessions,
memory, sign-in, backups) unless `--purge` is given and confirmed. It deletes only what the ledger lists; anything else it finds
under the root is left in place and named. Afterwards no qbit-shell file exists outside `<root>/agent` (outside `<root>` at all with `--purge`).

## Trigger

`qbit uninstall [--dry-run] [--purge] [--yes]` as the first argument; installed layouts only (a source checkout says there is nothing to
uninstall). Without `--yes` and without a TTY it refuses to proceed instead of guessing.

## Effect

1. Read `ledger.json`; show every path, the PATH entry, and what stays (`<root>/agent`), then ask `Remove these? Type yes`. `--dry-run`
   stops here and changes nothing. `--purge` adds a second, separate question naming sessions, memory and sign-in; `--yes` answers both.
2. Without `--purge`: snapshot the config (`backupConfig`, unit d) into `agent/backups`.
3. Remove the PATH entry: POSIX, only the block between the markers in each profile the ledger names (other lines byte for byte);
   Windows, only the entries the ledger names from the user `Path`. A profile that has changed so the markers are gone is reported, not edited.
4. Remove ledger entries in reverse order, files before folders, the launcher shim only if it still carries the generated marker, the
   ledger last. A path that is not in the ledger is never touched.
5. **Removing itself.** The running Node and the version it runs live inside `<root>`. The command copies the minimal cleanup script and a
   copy of the running Node to a new private temp folder, starts it detached with the list to remove, and exits; the helper waits for the
   parent to exit (bounded retries), removes the remaining entries, then its own temp folder. On POSIX a running file can be unlinked, so
   the helper only removes the temp folder. With `--purge` it ends by removing `<root>` itself.
6. Print what was removed, what was left, and where the config snapshot is.

## Tests

`test/uninstall.test.mjs`: a temp root built by the fake-release installer; the dry run changes nothing; without `--yes` and no TTY it
refuses; the tree after uninstall holds only `agent/**`; a foreign file under the root (not in the ledger) is left and named; a profile
block removed with every other byte unchanged (golden file, including CRLF) and a profile whose block was edited by hand reported; Windows
`Path` store loses exactly the ledger's entries and keeps the rest in order; a shim without the marker survives; `--purge` removes the
root, and without `--yes` asks twice; the config snapshot is in `agent/backups` and restorable after a fresh install; a ledger that is
missing or unreadable refuses (never falls back to guessing) and says how to remove by hand. The self-removal helper is tested by
running it against a temp root while the parent exits.

CI `e2e-uninstall` (3 systems): record the file tree of the runner's HOME and temp folder and the user PATH before install, run install,
update, uninstall; the difference must be empty apart from `<root>/agent`, and with `--purge` empty entirely. On Windows this includes the
helper's temp folder.

## Known limits

- The helper's own Node copy on Windows cannot delete itself while running; the plan is that it hands the final deletion to a short-lived
  `cmd.exe` call without a shell string. Whether any file remains in `%TEMP%` is decided by the first Windows CI run; if one does, S3
  point 7 is reopened (the exit criterion says no file outside the folder).
- Models, tools and settings of other products (`~/.pi`) are never part of this; the agent folder is the only user data kept.
- A user who deleted `ledger.json` or the root by hand has nothing for this command to read; the README lists the manual steps.
