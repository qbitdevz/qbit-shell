import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cli, root, sandbox } from "./helpers/env.mjs";

const own = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;

for (const flag of ["--version", "-v", "version"]) {
  test(`qbit ${flag} prints the qbit-shell, qbit-ai and Pi versions`, () => {
    const s = sandbox();
    const r = spawnSync(process.execPath, [cli, flag], { env: s.env, encoding: "utf8", timeout: 60_000, cwd: s.base });
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.trim().split(/\r?\n/);
    assert.equal(lines[0], `qbit-shell ${own}`);
    assert.match(lines[1], /^qbit-ai \d+\.\d+\.\d+/);
    assert.equal(lines[2], "pi 1.6.0");
    assert.equal(lines.length, 3);
  });
}
