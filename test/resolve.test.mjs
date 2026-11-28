import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { resolvePi, resolveQbitAi } from "../bin/resolve.mjs";
import { root } from "./helpers/env.mjs";

test("Pi resolves from this package's own dependency", () => {
  const pi = resolvePi();
  assert.ok(pi.cli.startsWith(join(root, "node_modules")), pi.cli);
  assert.ok(existsSync(pi.cli));
  assert.equal(pi.version, "1.6.0");
  assert.equal(JSON.parse(readFileSync(join(pi.root, "package.json"), "utf8")).name, "@earendil-works/pi-coding-agent");
});

test("qbit-ai resolves from this package's own dependency and has a Pi manifest", () => {
  const q = resolveQbitAi();
  assert.ok(q.root.startsWith(join(root, "node_modules")), q.root);
  assert.match(q.version, /^\d+\.\d+\.\d+/);
  assert.ok(q.manifest?.extensions?.length > 0);
});
