// The repository skeleton (Phase 0b): manifest pins, licence, notices, CI shape.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./helpers/env.mjs";

const read = (f) => readFileSync(join(root, f), "utf8");
const pkg = JSON.parse(read("package.json"));
const SHA = "96fd791942c8dbea6c7259cb22f10cca31d8bd94";

test("manifest: name, bin, engines, test script", () => {
  assert.equal(pkg.name, "qbit-shell");
  assert.deepEqual(pkg.bin, { qbit: "bin/qbit.mjs" });
  assert.equal(pkg.engines.node, ">=22.19");
  assert.equal(pkg.scripts.test, "node --test");
  assert.equal(pkg.license, "MIT");
});

test("Pi is a real, exactly pinned dependency: not a peer, not optional", () => {
  assert.equal(pkg.dependencies["@earendil-works/pi-coding-agent"], "1.6.0");
  assert.equal(pkg.peerDependencies, undefined);
  assert.equal(pkg.optionalDependencies, undefined);
  assert.equal(pkg.peerDependenciesMeta, undefined);
});

test("qbit-ai is pinned to a full commit, over https", () => {
  assert.equal(pkg.dependencies["qbit-ai"], `git+https://github.com/qbitdevz/qbit-ai.git#${SHA}`);
});

test("the lockfile pins the same, with no ssh address (a CI runner has no ssh key)", () => {
  const lock = read("package-lock.json");
  assert.ok(lock.includes(`git+https://github.com/qbitdevz/qbit-ai.git#${SHA}`));
  assert.ok(!/git\+ssh:|ssh:\/\//.test(lock));
  assert.equal(JSON.parse(lock).packages["node_modules/@earendil-works/pi-coding-agent"].version, "1.6.0");
});

test("LICENSE is MIT with the owner's copyright; notices name both sources", () => {
  const l = read("LICENSE");
  assert.match(l, /^MIT License/);
  assert.match(l, /Copyright \(c\) 2026 qbitdev \/ Leandro M\. Alvarez/);
  const n = read("THIRD_PARTY_NOTICES.md");
  assert.match(n, /gentle-shell/);
  assert.match(n, /Mario Zechner/);
  assert.match(n, /gentle-ai/);
  assert.match(n, /Gentleman Programming/);
});

test("README says what it is and that it is pre-release", () => {
  const r = read("README.md");
  assert.match(r, /^# qbit-shell/);
  assert.match(r, /pre-release/i);
});

test(".gitattributes keeps LF and CRLF for Windows scripts", () => {
  const g = read(".gitattributes");
  assert.match(g, /\* text=auto eol=lf/);
  assert.match(g, /\*\.ps1 text eol=crlf/);
});

test("CI: three systems, read-only token, every action pinned by SHA, no secrets", () => {
  const y = read(".github/workflows/ci.yml");
  assert.match(y, /ubuntu-latest, macos-latest, windows-latest/);
  assert.match(y, /permissions:\s*\n\s+contents: read/);
  for (const m of y.matchAll(/uses:\s*(\S+)/g)) assert.match(m[1], /@[0-9a-f]{40}$/, m[1]);
  assert.ok(!/secrets\./.test(y));
  assert.match(y, /npm ci/);
  assert.match(y, /npm test/);
});

test("no Gentle or Engram branding in the README, manifest or sources", () => {
  for (const f of ["README.md", "package.json", "bin/qbit.mjs", "bin/launch.mjs", "bin/setup.mjs", "bin/resolve.mjs"]) {
    if (!existsSync(join(root, f))) continue;
    assert.ok(!/gentle|engram/i.test(read(f)), f);
  }
});
