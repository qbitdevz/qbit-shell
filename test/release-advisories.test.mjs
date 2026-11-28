// Release advisories (docs/build/phase2/unit-a-release.md, "Hardening"): finalize(), the smoke driver's download and git
// handling, pickArchive, the argument parsers and the re-runnable publish job. No network, no real build.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { spawnSync } from "node:child_process";
import { TARGETS, archiveName, finalize, parseArgs as parseBuildArgs, readPins, sha256Hex } from "../scripts/build-release.mjs";
import { cleanPath, download, gitDirFor, parseArgs as parseSmokeArgs, pickArchive, smokeEnv, which } from "../scripts/release-smoke.mjs";
import { root } from "./helpers/env.mjs";

const pins = readPins(root);
const tag = `v${pins.version}`;
const quiet = () => {};
const tmp = (p = "qbit-adv-") => mkdtempSync(join(tmpdir(), p));

/** A folder with the five archives and their `.sha256` side files, as the build jobs leave them. */
function dist(over = {}) {
  const dir = tmp();
  for (const platform of TARGETS) {
    const name = archiveName(pins.version, platform);
    const bytes = Buffer.from(`archive ${platform}`);
    writeFileSync(join(dir, name), bytes);
    writeFileSync(join(dir, `${name}.sha256`), `${over[platform] ?? sha256Hex(bytes)}  ${name}\n`);
  }
  return dir;
}
const names = (dir) => readdirSync(dir).sort();

test("A1 finalize: a good folder gives the assets and SHA256SUMS, and only then are the side files removed", () => {
  const dir = dist();
  const out = finalize({ root, dir, tag, commit: "a".repeat(40), log: quiet });
  assert.ok(out.includes("SHA256SUMS") && out.includes("release.json"));
  assert.ok(!names(dir).some((n) => n.endsWith(".sha256")), "side files gone");
  assert.ok(!readFileSync(join(dir, "SHA256SUMS"), "utf8").includes(".sha256"), "side files are not release assets");
  for (const platform of TARGETS) assert.ok(readFileSync(join(dir, "SHA256SUMS"), "utf8").includes(archiveName(pins.version, platform)));
});

test("A2 finalize: a missing archive is named, and nothing is deleted or written", () => {
  const dir = dist();
  const gone = archiveName(pins.version, "linux-arm64");
  const partial = tmp();
  for (const n of names(dir).filter((n) => n !== gone)) writeFileSync(join(partial, n), readFileSync(join(dir, n)));
  const before = names(partial);
  assert.throws(() => finalize({ root, dir: partial, tag, commit: "a", log: quiet }), (e) => e.message.includes(gone) && /missing/.test(e.message));
  assert.deepEqual(names(partial), before);
});

test("A3 finalize: a checksum mismatch is named and the side files stay", () => {
  const bad = archiveName(pins.version, "darwin-x64");
  const dir = dist({ "darwin-x64": "0".repeat(64) });
  const before = names(dir);
  assert.throws(() => finalize({ root, dir, tag, commit: "a", log: quiet }), (e) => e.message.includes(bad) && /checksum/.test(e.message));
  assert.deepEqual(names(dir), before, "no side file deleted, no release.json or SHA256SUMS written");
});

test("A4 finalize: a missing side file gives a clear message, not a raw ENOENT, and the earlier side files stay", () => {
  const dir = dist();
  const name = archiveName(pins.version, "linux-x64");
  const copy = tmp();
  for (const n of names(dir).filter((n) => n !== `${name}.sha256`)) writeFileSync(join(copy, n), readFileSync(join(dir, n)));
  const before = names(copy);
  assert.throws(
    () => finalize({ root, dir: copy, tag, commit: "a", log: quiet }),
    (e) => e.message.includes(`${name}.sha256`) && /checksum file/.test(e.message) && !/ENOENT/.test(e.message),
  );
  assert.deepEqual(names(copy), before);
});

test("A5 finalize: a wrong tag fails before anything is touched", () => {
  const dir = dist();
  const before = names(dir);
  assert.throws(() => finalize({ root, dir, tag: "v9.9.9", commit: "a", log: quiet }), /does not match/);
  assert.deepEqual(names(dir), before);
});

// ---- download ----

const ok = (text) => ({ ok: true, status: 200, arrayBuffer: async () => Buffer.from(text) });
const status = (code) => ({ ok: false, status: code, arrayBuffer: async () => Buffer.alloc(0) });

test("A6 download passes a timeout signal to every fetch", async () => {
  const seen = [];
  const fetchFn = async (url, init) => (seen.push(init?.signal), ok("hello"));
  assert.equal((await download("https://x/y", { fetchFn, delayMs: 0 })).toString(), "hello");
  assert.ok(seen[0] instanceof AbortSignal, "an AbortSignal (timeout) is passed");
});

test("A7 download retries a network error, a timeout and a 5xx, up to a bound, then fails with the last reason", async () => {
  let calls = 0;
  const flaky = async () => {
    calls++;
    if (calls === 1) throw new Error("socket hang up");
    if (calls === 2) return status(503);
    return ok("fine");
  };
  assert.equal((await download("https://x/y", { fetchFn: flaky, attempts: 3, delayMs: 0 })).toString(), "fine");
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(download("https://x/y", { fetchFn: async () => (calls++, status(502)), attempts: 3, delayMs: 0 }), /502/);
  assert.equal(calls, 3, "bounded");
  calls = 0;
  await assert.rejects(download("https://x/y", { fetchFn: async () => (calls++, Promise.reject(new Error("boom"))), attempts: 2, delayMs: 0 }), /boom/);
  assert.equal(calls, 2);
});

test("A8 download does not retry a 404 (a wrong URL stays wrong)", async () => {
  let calls = 0;
  await assert.rejects(download("https://x/y", { fetchFn: async () => (calls++, status(404)), attempts: 3, delayMs: 0 }), /404/);
  assert.equal(calls, 1);
});

test("A9 download really aborts a fetch that never answers", async () => {
  const hang = (url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason)));
  const t = Date.now();
  await assert.rejects(download("https://x/y", { fetchFn: hang, attempts: 2, timeoutMs: 20, delayMs: 0 }));
  assert.ok(Date.now() - t < 5000);
});

// ---- git next to node ----

function tools(spec) {
  const base = tmp("qbit-adv-tools-");
  const dirs = {};
  for (const [dir, list] of Object.entries(spec)) {
    dirs[dir] = join(base, dir);
    mkdirSync(dirs[dir]);
    for (const n of list) {
      writeFileSync(join(dirs[dir], n), "");
      chmodSync(join(dirs[dir], n), 0o755);
    }
  }
  return { dirs, base };
}
const gitName = process.platform === "win32" ? "git.exe" : "git";

test("A10 cleanPath alone drops a folder that holds both node and git (Homebrew)", () => {
  const { dirs } = tools({ brew: ["node", "npm", gitName], plain: ["tar"] });
  assert.equal(which("git", cleanPath(Object.values(dirs).join(delimiter))), undefined, "the problem this test documents");
});

test("A11 git that shares a folder with node is kept: a folder holding only a git shim is added to the clean PATH, node is not", () => {
  const { dirs, base } = tools({ brew: ["node", "npm", gitName], plain: ["tar"], nodeDir: ["node"] });
  const basePath = [dirs.brew, dirs.plain].join(delimiter);
  const gitDir = gitDirFor({ basePath, work: join(base, "work") });
  assert.ok(gitDir, "a shim folder was made");
  assert.deepEqual(readdirSync(gitDir).map((n) => n.replace(/\.(cmd|bat|exe)$/i, "")), ["git"], "only git is in it");
  const env = smokeEnv({ base: { PATH: basePath }, nodeDir: dirs.nodeDir, home: join(base, "h"), gitDir });
  assert.ok(env.PATH.split(delimiter)[0] === dirs.nodeDir, "the private Node folder is first");
  assert.ok(!env.PATH.split(delimiter).includes(dirs.brew), "the folder with node and npm stays out");
  assert.ok(which("git", env.PATH)?.startsWith(gitDir), "git resolves to the shim");
  assert.equal(which("npm", env.PATH), undefined);
});

test("A12 gitDirFor needs no shim when git is already reachable on the clean PATH, and none when there is no git", () => {
  const { dirs, base } = tools({ plain: [gitName, "tar"], empty: [] });
  assert.equal(gitDirFor({ basePath: dirs.plain, work: join(base, "w") }), undefined);
  assert.equal(gitDirFor({ basePath: dirs.empty, work: join(base, "w") }), undefined);
});

test("A13 the git shim runs the real git with its arguments", { skip: process.platform === "win32" }, () => {
  const { dirs, base } = tools({ brew: ["node"] });
  writeFileSync(join(dirs.brew, "git"), '#!/bin/sh\necho "real git $@"\n');
  chmodSync(join(dirs.brew, "git"), 0o755);
  const gitDir = gitDirFor({ basePath: dirs.brew, work: join(base, "work") });
  const r = spawnSync(join(gitDir, "git"), ["status", "a b"], { encoding: "utf8" });
  assert.equal(r.stdout.trim(), "real git status a b");
});

// ---- pickArchive and the parsers ----

test("A14 pickArchive picks the one archive of the platform and ignores side files and other platforms", () => {
  const dir = tmp();
  for (const n of ["qbit-shell-0.1.0-linux-x64.tar.gz", "qbit-shell-0.1.0-linux-x64.tar.gz.sha256", "qbit-shell-0.1.0-linux-arm64.tar.gz", "qbit-shell-0.1.0-win32-x64.zip", "SHA256SUMS", "release.json"]) writeFileSync(join(dir, n), "");
  assert.equal(pickArchive(dir, "linux-x64"), join(dir, "qbit-shell-0.1.0-linux-x64.tar.gz"));
  assert.equal(pickArchive(dir, "win32-x64"), join(dir, "qbit-shell-0.1.0-win32-x64.zip"));
  assert.throws(() => pickArchive(dir, "darwin-arm64"), /found 0/);
  writeFileSync(join(dir, "qbit-shell-0.2.0-linux-x64.tar.gz"), "");
  assert.throws(() => pickArchive(dir, "linux-x64"), /found 2/);
});

test("A15 the smoke argument parser: pairs, and clear errors for a stray word or a missing value", () => {
  assert.deepEqual(parseSmokeArgs(["--dist", "d", "--platform", "linux-x64", "--work", "w"]), { dist: "d", platform: "linux-x64", work: "w" });
  assert.deepEqual(parseSmokeArgs([]), {});
  assert.throws(() => parseSmokeArgs(["dist", "d"]), /bad arguments near dist/);
  assert.throws(() => parseSmokeArgs(["--work"]), /bad arguments near --work/);
});

test("A16 the build argument parser: values, the --finalize flag, and clear errors", () => {
  assert.deepEqual(parseBuildArgs(["--out", "dist", "--tag", "v1", "--commit", "abc"]), { out: "dist", tag: "v1", commit: "abc" });
  assert.deepEqual(parseBuildArgs(["--finalize", "--dir", "d", "--tag", "v1"]), { finalize: true, dir: "d", tag: "v1" });
  assert.deepEqual(parseBuildArgs(["--tag", ""]), { tag: "" }, "an empty value (a branch build has no tag) is accepted");
  assert.throws(() => parseBuildArgs(["stray"]), /unexpected argument stray/);
  assert.throws(() => parseBuildArgs(["--out"]), /--out needs a value/);
});

// ---- the publish job ----

const workflow = readFileSync(join(root, ".github", "workflows", "release.yml"), "utf8");
const publish = workflow.slice(workflow.indexOf("\n  publish:"));

test("A17 the publish job can be re-run: it deletes a leftover DRAFT for the tag and refuses to touch a published release", () => {
  assert.match(publish, /gh release list[^\n]*--json tagName,isDraft/);
  assert.match(publish, /gh release delete "\$TAG" --yes/);
  assert.ok(publish.indexOf("gh release delete") < publish.indexOf("gh release create"), "delete (of a draft) comes before create");
  // the delete is reachable only on the draft branch
  const del = publish.slice(publish.indexOf("case"), publish.indexOf("gh release create"));
  assert.match(del, /true\)[\s\S]*gh release delete[\s\S]*;;/, "the draft branch deletes");
  assert.match(del, /false\)[\s\S]*exit 1/, "the published branch stops");
  assert.ok(!/--cleanup-tag/.test(publish), "the tag is never deleted");
  assert.ok(!/gh release (edit|publish)/.test(workflow));
});
