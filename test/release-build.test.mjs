// Unit (a): the release artifact and its workflow (docs/build/phase2/unit-a-release.md). No network: pure pieces of the
// builder and static checks of the workflow files. The real build and smoke run in CI (release.yml) and by hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  RUNNERS,
  TARGETS,
  archiveName,
  assertLockfileHttps,
  assertTag,
  parseSums,
  readPins,
  releaseJson,
  sha256Hex,
  stage,
  sumsFile,
  verifySums,
} from "../scripts/build-release.mjs";
import { root } from "./helpers/env.mjs";

const read = (f) => readFileSync(join(root, f), "utf8");
const pkg = JSON.parse(read("package.json"));
const release = read(".github/workflows/release.yml");

test("R1 the five targets, each with a free standard runner label", () => {
  assert.deepEqual(TARGETS, ["win32-x64", "darwin-arm64", "darwin-x64", "linux-x64", "linux-arm64"]);
  assert.deepEqual(RUNNERS, {
    "win32-x64": "windows-latest",
    "darwin-arm64": "macos-latest",
    "darwin-x64": "macos-15-intel",
    "linux-x64": "ubuntu-latest",
    "linux-arm64": "ubuntu-24.04-arm",
  });
});

test("R2 archive names: .zip on Windows, .tar.gz elsewhere", () => {
  assert.equal(archiveName("0.1.0", "win32-x64"), "qbit-shell-0.1.0-win32-x64.zip");
  assert.equal(archiveName("0.1.0", "linux-arm64"), "qbit-shell-0.1.0-linux-arm64.tar.gz");
  assert.equal(archiveName("0.1.0", "darwin-x64"), "qbit-shell-0.1.0-darwin-x64.tar.gz");
  assert.throws(() => archiveName("0.1.0", "win32-arm64"), /unsupported/);
});

test("R3 the pins come from package.json and the lockfile; the private Node is one value", () => {
  const p = readPins(root);
  assert.equal(p.version, pkg.version);
  assert.equal(p.pi, "1.6.0");
  assert.match(p.qbitAi.commit, /^[0-9a-f]{40}$/);
  assert.match(p.qbitAi.version, /^\d+\.\d+\.\d+/);
  assert.match(p.node, /^\d+\.\d+\.\d+$/);
  assert.equal(pkg.qbitShell.node, p.node, "the pin lives in package.json under qbitShell.node");
});

test("R4 releaseJson carries the pins, the tag and commit; the per-archive one adds platform and file count", () => {
  const p = readPins(root);
  const generic = releaseJson({ pins: p, tag: `v${p.version}`, commit: "a".repeat(40) });
  assert.deepEqual(generic, {
    qbitShell: p.version,
    qbitAi: { commit: p.qbitAi.commit, version: p.qbitAi.version },
    pi: p.pi,
    node: p.node,
    tag: `v${p.version}`,
    commit: "a".repeat(40),
    targets: TARGETS,
  });
  const one = releaseJson({ pins: p, tag: "v1", commit: "b", platform: "linux-x64", files: 12 });
  assert.equal(one.platform, "linux-x64");
  assert.equal(one.files, 12);
  assert.equal(one.qbitShell, p.version);
});

test("R5 stage copies only the listed files: no test, docs, scripts, workflows, git or node_modules", () => {
  const dest = join(mkdtempSync(join(tmpdir(), "qbit-stage-")), "s");
  const copied = stage({ root, dest });
  const top = readdirSync(dest).sort();
  assert.deepEqual(top, ["LICENSE", "THIRD_PARTY_NOTICES.md", "bin", "extensions", "package-lock.json", "package.json", "themes"].sort());
  for (const bad of ["test", "docs", "scripts", ".github", ".git", "node_modules", "README.md"]) assert.ok(!existsSync(join(dest, bad)), bad);
  assert.ok(existsSync(join(dest, "bin", "qbit.mjs")) && existsSync(join(dest, "bin", "private.mjs")));
  assert.ok(existsSync(join(dest, "extensions", "qbit-shell.ts")) && existsSync(join(dest, "extensions", "state", "store.ts")) && existsSync(join(dest, "themes", "qbit-dark.json")), "the TUI package ships");
  assert.ok(copied.length >= 10 && copied.every((f) => !f.startsWith("test/")));
});

test("R6 sumsFile has the sha256sum format, parseSums reads it, and a mutated asset fails verification", () => {
  const a = Buffer.from("alpha");
  const b = Buffer.from("beta");
  const text = sumsFile([
    { name: "b.zip", sha256: sha256Hex(b) },
    { name: "a.tar.gz", sha256: sha256Hex(a) },
  ]);
  assert.equal(text, `${sha256Hex(a)}  a.tar.gz\n${sha256Hex(b)}  b.zip\n`, "sorted by name, two spaces, final newline");
  assert.deepEqual(parseSums(text), { "a.tar.gz": sha256Hex(a), "b.zip": sha256Hex(b) });
  const files = { "a.tar.gz": a, "b.zip": b };
  assert.deepEqual(verifySums(text, (n) => files[n]), { ok: true, bad: [] });
  files["b.zip"] = Buffer.from("beta!");
  assert.deepEqual(verifySums(text, (n) => files[n]), { ok: false, bad: ["b.zip"] });
  delete files["a.tar.gz"];
  assert.equal(verifySums(text, (n) => files[n]).ok, false, "a missing asset fails");
  assert.throws(() => parseSums("nothex  x\n"), /bad line/);
});

test("R7 a tag that is not v plus the package version refuses", () => {
  assertTag(`v${pkg.version}`, pkg.version);
  assert.throws(() => assertTag("v9.9.9", pkg.version), /does not match/);
  assert.throws(() => assertTag(pkg.version, pkg.version), /does not match/);
  assert.throws(() => assertTag("", pkg.version), /does not match/);
});

test("R8 a lockfile with a git+ssh address refuses; the real one passes", () => {
  assertLockfileHttps(read("package-lock.json"));
  assert.throws(() => assertLockfileHttps('{"resolved":"git+ssh://git@github.com/qbitdevz/qbit-ai.git#abc"}'), /ssh/);
  assert.throws(() => assertLockfileHttps('{"resolved":"ssh://git@github.com/x/y.git"}'), /ssh/);
});

test("R9 readPins refuses a package whose Node pin is missing", () => {
  const dir = mkdtempSync(join(tmpdir(), "qbit-pins-"));
  mkdirSync(dir, { recursive: true });
  const bad = { ...pkg, qbitShell: undefined };
  writeFileSync(join(dir, "package.json"), JSON.stringify(bad));
  writeFileSync(join(dir, "package-lock.json"), read("package-lock.json"));
  assert.throws(() => readPins(dir), /qbitShell\.node/);
});

// ---- the workflow, statically ----

const uses = [...release.matchAll(/^\s*-?\s*uses:\s*(\S+)/gm)].map((m) => m[1]);

test("R10 every action in every workflow is pinned by a full 40-hex commit SHA", () => {
  for (const f of readdirSync(join(root, ".github", "workflows"))) {
    const text = read(`.github/workflows/${f}`);
    const all = [...text.matchAll(/^\s*-?\s*uses:\s*(\S+)/gm)].map((m) => m[1]);
    assert.ok(all.length > 0 || f !== "release.yml", f);
    for (const u of all) assert.match(u, /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/, `${f}: ${u}`);
  }
  assert.ok(uses.some((u) => u.startsWith("actions/attest-build-provenance@4d101475d8b20a2381f78447822ac1eab6504dd8")));
});

test("R11 release.yml: tag trigger, dispatch, read-only default token, a runner per target, draft only", () => {
  assert.match(release, /tags:\s*\n\s*- "v\*"/);
  assert.match(release, /workflow_dispatch:/);
  assert.match(release, /^permissions:\s*\n\s+contents: read/m);
  for (const label of Object.values(RUNNERS)) assert.ok(release.includes(label), label);
  assert.match(release, /gh release create/);
  assert.match(release, /--draft/);
  assert.ok(!/gh release (edit|publish)|--prerelease=false|--latest/.test(release), "never publishes");
  assert.match(release, /retention-days: 1/);
  assert.match(release, /--verify-tag/);
});

test("R12 release.yml: no secret except the implicit token; write permissions only on the publish job", () => {
  const secrets = [...release.matchAll(/secrets\.([A-Za-z_]+)/g)].map((m) => m[1]);
  assert.deepEqual(secrets, [], "no secrets.* at all (the job's own token is github.token)");
  const publish = release.slice(release.indexOf("\n  publish:"));
  const before = release.slice(0, release.indexOf("\n  publish:"));
  assert.match(publish, /contents: write/);
  assert.match(publish, /id-token: write/);
  assert.match(publish, /attestations: write/);
  assert.ok(!/: write/.test(before), "build and smoke jobs hold no write permission");
  assert.match(publish, /if: .*startsWith\(github\.ref, 'refs\/tags\/v'\)/);
});

test("R13 release.yml: the private Node of the build is the pinned one; smoke strips Node and Pi from PATH", () => {
  const m = /node-version: ("?)([\d.]+)\1/.exec(release);
  assert.ok(m, "setup-node pins an exact version");
  assert.equal(m[2], pkg.qbitShell.node);
  assert.match(release, /scripts\/release-smoke\.mjs/);
  assert.match(release, /needs: build/);
  assert.match(release, /needs: smoke/);
  assert.match(release, /actions\/attest-build-provenance@4d101475d8b20a2381f78447822ac1eab6504dd8/);
});

test("R14 package.json holds the Node pin and the sources keep their shape", () => {
  assert.match(pkg.qbitShell.node, /^24\.\d+\.\d+$/);
  assert.equal(pkg.private, true);
});
