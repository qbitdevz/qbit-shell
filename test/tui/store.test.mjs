// Unit a2 tests A21-A24: the settings store, <home>/qbit-shell.json.
import { tm } from "../../extensions/i18n/t.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as nodeFs from "node:fs";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULTS, SCHEMA, loadSettings, saveSettings, settingsPath } from "../../extensions/state/store.ts";
import { configFiles, listBackups } from "../../bin/backup.mjs";

const home = () => {
  const h = join(mkdtempSync(join(tmpdir(), "qbit-store-")), "agent");
  mkdirSync(h);
  return h;
};
const noBackup = { backup: () => ({}) };

test("A21 a missing file gives the defaults: Spanish, dark, history on, no warning, and nothing is created", () => {
  const h = home();
  const r = loadSettings(h);
  assert.deepEqual(r.settings, DEFAULTS);
  assert.equal(r.warn, undefined);
  assert.deepEqual([DEFAULTS.language, DEFAULTS.theme, DEFAULTS.history, DEFAULTS.vim, DEFAULTS.permissionMode], ["es", "dark", true, false, "normal"]);
  assert.deepEqual(readdirSync(h), []);
});

test("A22 a malformed file gives the defaults and one warning, and the file is not rewritten", () => {
  for (const bad of ["{nope", "[]", "null", JSON.stringify({ schema: "other/v9", theme: "light" }), "\u0000\u0001"]) {
    const h = home();
    writeFileSync(settingsPath(h), bad);
    const r = loadSettings(h);
    assert.deepEqual(r.settings, DEFAULTS, bad);
    assert.match(tm(r.warn, "en"), /qbit-shell\.json/, bad);
    assert.equal(readFileSync(settingsPath(h), "utf8"), bad);
  }
});

test("a bad value falls back for that field only; unknown keys are dropped", () => {
  const h = home();
  writeFileSync(settingsPath(h), JSON.stringify({ schema: SCHEMA, theme: "light", language: "fr", vim: "yes", extra: 1 }));
  const r = loadSettings(h);
  assert.deepEqual(r.settings, { ...DEFAULTS, theme: "light" });
  assert.match(tm(r.warn, "en"), /language.*vim|vim.*language/);
});

test("A23 a change snapshots the old file first, writes the schema marker, and never touches Pi's settings.json", () => {
  const h = home();
  writeFileSync(join(h, "settings.json"), '{"theme":"mine"}');
  writeFileSync(settingsPath(h), JSON.stringify({ schema: SCHEMA, theme: "dark" }));
  const r = saveSettings(h, { theme: "light", vim: true });
  assert.equal(r.ok, true);
  const disk = JSON.parse(readFileSync(settingsPath(h), "utf8"));
  assert.deepEqual(disk, { schema: SCHEMA, ...DEFAULTS, theme: "light", vim: true });
  assert.equal(disk.schema, SCHEMA);
  const [snap] = listBackups(h);
  assert.deepEqual(snap.files.filter((f) => f.existed).map((f) => f.path), ["qbit-shell.json"]);
  assert.equal(readFileSync(join(h, "backups", snap.id, "files", "0"), "utf8"), JSON.stringify({ schema: SCHEMA, theme: "dark" }));
  assert.equal(readFileSync(join(h, "settings.json"), "utf8"), '{"theme":"mine"}');
  assert.ok(statSync(settingsPath(h)).size < 4096);
  if (process.platform !== "win32") assert.equal(statSync(settingsPath(h)).mode & 0o777, 0o600);
});

test("a malformed file is snapshotted and then replaced by the first change", () => {
  const h = home();
  writeFileSync(settingsPath(h), "{broken");
  assert.equal(saveSettings(h, { rail: "off" }).ok, true);
  assert.equal(JSON.parse(readFileSync(settingsPath(h), "utf8")).rail, "off");
  assert.equal(readFileSync(join(h, "backups", listBackups(h)[0].id, "files", "0"), "utf8"), "{broken");
});

test("A23 the write is atomic: a failed rename leaves the old file and no temp file behind", () => {
  const h = home();
  writeFileSync(settingsPath(h), JSON.stringify({ schema: SCHEMA, theme: "dark" }));
  const fs = { ...nodeFs, renameSync: () => { throw new Error("disk gone"); } };
  const r = saveSettings(h, { theme: "light" }, { fs, ...noBackup });
  assert.equal(r.ok, false);
  assert.match(r.error, /disk gone/);
  assert.equal(JSON.parse(readFileSync(settingsPath(h), "utf8")).theme, "dark");
  assert.deepEqual(readdirSync(h), ["qbit-shell.json"]);
});

test("a snapshot that fails stops the write; an invalid value is refused before anything happens", () => {
  const h = home();
  writeFileSync(settingsPath(h), JSON.stringify({ schema: SCHEMA, theme: "dark" }));
  const before = readFileSync(settingsPath(h), "utf8");
  assert.match(saveSettings(h, { theme: "light" }, { backup: () => ({ error: "no space" }) }).error, /no space/);
  assert.match(saveSettings(h, { theme: "purple" }, noBackup).error, /theme/);
  assert.match(saveSettings(h, { nope: 1 }, noBackup).error, /nope/);
  assert.equal(readFileSync(settingsPath(h), "utf8"), before);
});

test("A24 the file is in the backup list", () => {
  const h = home();
  assert.ok(configFiles(h).includes(settingsPath(h)));
});
