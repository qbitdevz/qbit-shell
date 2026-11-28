// Unit (a): the pure pieces of the release smoke driver (scripts/release-smoke.mjs). No network, no archive.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { cleanPath, nodeDist, smokeEnv } from "../scripts/release-smoke.mjs";

function tools(spec) {
  const base = mkdtempSync(join(tmpdir(), "qbit-smoke-"));
  const dirs = {};
  for (const [dir, names] of Object.entries(spec)) {
    dirs[dir] = join(base, dir);
    mkdirSync(dirs[dir]);
    for (const n of names) {
      writeFileSync(join(dirs[dir], n), "");
      chmodSync(join(dirs[dir], n), 0o755);
    }
  }
  return dirs;
}

test("S1 nodeDist names the nodejs.org file for each target: zip on Windows, tar.gz elsewhere", () => {
  assert.deepEqual(nodeDist("24.22.3", "win32-x64"), { file: "node-v24.22.3-win-x64.zip", dir: "node-v24.22.3-win-x64", url: "https://nodejs.org/dist/v24.22.3/node-v24.22.3-win-x64.zip", sums: "https://nodejs.org/dist/v24.22.3/SHASUMS256.txt" });
  assert.equal(nodeDist("24.22.3", "darwin-arm64").file, "node-v24.22.3-darwin-arm64.tar.gz");
  assert.equal(nodeDist("24.22.3", "darwin-x64").file, "node-v24.22.3-darwin-x64.tar.gz");
  assert.equal(nodeDist("24.22.3", "linux-x64").file, "node-v24.22.3-linux-x64.tar.gz");
  assert.equal(nodeDist("24.22.3", "linux-arm64").file, "node-v24.22.3-linux-arm64.tar.gz");
  assert.throws(() => nodeDist("24.22.3", "win32-arm64"), /unsupported/);
});

test("S2 cleanPath drops every folder that holds node, npm, npx or pi and keeps the others", () => {
  const d = tools({ withNode: ["node"], withNpm: ["npm"], withPi: ["pi"], withExe: ["node.exe"], plain: ["git", "tar"], empty: [] });
  const path = Object.values(d).join(delimiter);
  assert.deepEqual(cleanPath(path).split(delimiter), [d.plain, d.empty]);
  assert.equal(cleanPath(""), "");
});

test("S3 smokeEnv: the private Node folder first, no Node or Pi after it, a fresh HOME, no NODE_OPTIONS or npm variables", () => {
  const d = tools({ withNode: ["node"], plain: ["git"], priv: ["node"] });
  const env = smokeEnv({
    base: { PATH: [d.withNode, d.plain].join(delimiter), NODE_OPTIONS: "--x", npm_config_cache: "c", PI_CODING_AGENT_DIR: "/owner", QBIT_HOME: "/owner", KEEP: "1" },
    nodeDir: d.priv,
    home: "/tmp/h",
  });
  assert.deepEqual(env.PATH.split(delimiter), [d.priv, d.plain]);
  assert.equal(env.HOME, "/tmp/h");
  assert.equal(env.USERPROFILE, "/tmp/h");
  assert.equal(env.QBIT_HOME, join("/tmp/h", "qbit-home"));
  assert.equal(env.NODE_OPTIONS, undefined);
  assert.equal(env.npm_config_cache, undefined);
  assert.equal(env.PI_CODING_AGENT_DIR, undefined);
  assert.equal(env.KEEP, "1");
});
