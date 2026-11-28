// Unit (d): `qbit setup` snapshots the previous setup record before it rewrites it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listBackups, restoreBackup } from "../bin/backup.mjs";
import { runSetup } from "../bin/setup.mjs";

const args = (home, iso) => ({
  env: {}, home, version: "0.1.0", nodeVersion: "26.13.1", find: () => "/x", piVersion: () => "1.6.0",
  pi: { version: "1.6.0" }, qbitAi: { version: "0.1.0" }, now: () => new Date(iso), force: true,
});

test("the first setup has nothing to protect; the second keeps the first record, and it can be restored", () => {
  const home = join(mkdtempSync(join(tmpdir(), "qbit-setup-backup-")), "agent");
  runSetup(args(home, "2026-11-28T10:00:00.000Z"));
  assert.deepEqual(listBackups(home), []);
  const first = readFileSync(join(home, "qbit-setup.json"), "utf8");
  runSetup(args(home, "2026-11-28T11:00:00.000Z"));
  const list = listBackups(home);
  assert.equal(list.length, 1);
  assert.equal(list[0].reason, "qbit setup");
  assert.notEqual(readFileSync(join(home, "qbit-setup.json"), "utf8"), first);
  restoreBackup({ home, id: list[0].id, now: () => new Date("2026-11-28T12:00:00.000Z") });
  assert.equal(readFileSync(join(home, "qbit-setup.json"), "utf8"), first);
});

test("a failed snapshot is reported and does not stop setup", () => {
  const home = join(mkdtempSync(join(tmpdir(), "qbit-setup-backup-")), "agent");
  runSetup(args(home, "2026-11-28T10:00:00.000Z"));
  writeFileSync(join(home, "backups"), "in the way"); // a file where the backups folder must be
  const r = runSetup(args(home, "2026-11-28T11:00:00.000Z"));
  assert.ok(r.ok);
  assert.ok(r.lines.some((l) => /could not back up/.test(l)));
  assert.match(readFileSync(join(home, "qbit-setup.json"), "utf8"), /11:00:00/);
});
