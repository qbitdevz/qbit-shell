import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkPrerequisites, isSetupCommand, isVersionCommand, modelConfigured, nodeAtLeast } from "../bin/setup.mjs";

const pi = { version: "1.6.0" };
const qbitAi = { version: "0.1.0" };
const base = { nodeVersion: "22.19.0", find: () => "/x", piVersion: () => "1.6.0", pi, qbitAi, modelReady: true };

test("nodeAtLeast compares 22.19.0 properly", () => {
  assert.ok(nodeAtLeast("22.19.0"));
  assert.ok(nodeAtLeast("22.20.1"));
  assert.ok(nodeAtLeast("26.1.0"));
  assert.ok(!nodeAtLeast("22.18.9"));
  assert.ok(!nodeAtLeast("20.19.0"));
});

test("all present: ok, Pi marked bundled and tested", () => {
  const r = checkPrerequisites(base);
  assert.ok(r.ok);
  assert.equal(r.items.find((i) => i.id === "pi").text, "pi 1.6.0 (bundled, tested)");
});

test("an untested bundled Pi only warns; a Pi that does not start is missing and fails setup", () => {
  assert.ok(checkPrerequisites({ ...base, piVersion: () => "1.7.0" }).ok);
  assert.equal(checkPrerequisites({ ...base, piVersion: () => "1.7.0" }).items[0].status, "warn");
  const dead = checkPrerequisites({ ...base, piVersion: () => undefined });
  assert.ok(!dead.ok);
  assert.equal(dead.items[0].status, "missing");
});

test("a missing Pi or qbit-ai package fails; missing git fails; missing qbit-vault or model does not", () => {
  assert.ok(!checkPrerequisites({ ...base, pi: { error: "no pi" } }).ok);
  assert.ok(!checkPrerequisites({ ...base, qbitAi: { error: "no core" } }).ok);
  assert.ok(!checkPrerequisites({ ...base, find: (n) => (n === "git" ? undefined : "/x") }).ok);
  assert.ok(checkPrerequisites({ ...base, find: (n) => (n === "qbit-vault" ? undefined : "/x"), modelReady: false }).ok);
});

test("an old node warns", () => {
  const r = checkPrerequisites({ ...base, nodeVersion: "20.0.0" });
  assert.equal(r.items.find((i) => i.id === "node").status, "warn");
});

test("modelConfigured reads only the home and the environment", () => {
  const home = mkdtempSync(join(tmpdir(), "qbit-shell-model-"));
  assert.ok(!modelConfigured({ home, env: {} }));
  assert.ok(modelConfigured({ home, env: { OPENAI_API_KEY: "x" } }));
  assert.ok(!modelConfigured({ home, env: { OPENAI_API_KEY: "" } }));
  writeFileSync(join(home, "auth.json"), "{}");
  assert.ok(!modelConfigured({ home, env: {} }));
  writeFileSync(join(home, "auth.json"), JSON.stringify({ anthropic: { type: "oauth" } }));
  assert.ok(modelConfigured({ home, env: {} }));
});

test("command words", () => {
  assert.ok(isSetupCommand(["setup"]) && isSetupCommand(["--setup"]) && !isSetupCommand(["setup", "x"]));
  assert.ok(isVersionCommand(["--version"]) && isVersionCommand(["-v"]) && isVersionCommand(["version"]) && !isVersionCommand([]));
});
