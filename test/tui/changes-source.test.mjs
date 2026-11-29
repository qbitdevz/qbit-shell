// Unit b1 tests B25-B30 (docs/build/phase6/unit-b-rail.md): the rail's changes come from Git in the session folder, read-only, bounded, debounced.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBus } from "../../extensions/state/bus.ts";
import { countUntracked, createChangesSource, LIMITS, parseNumstat, parseStatus, readChanges, runGit } from "../../extensions/state/changes.ts";

const dir = (name = "git") => mkdtempSync(join(tmpdir(), `qbit-shell-b1-${name}-`));
const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.autocrlf=false", "-c", "commit.gpgsign=false", ...args], { cwd, stdio: "pipe" });
const lines = (n, tag = "line") => Array.from({ length: n }, (_, i) => `${tag} ${i}`).join("\n") + "\n";
const tick = () => new Promise((r) => setImmediate(r));
const settle = async () => { for (let i = 0; i < 8; i++) await tick(); };

function repo() {
  const cwd = dir();
  git(cwd, "init", "-q", "-b", "main");
  for (const [name, text] of [["mod.txt", lines(6)], ["del.txt", lines(4, "gone")], ["ren.txt", lines(12, "keep")], ["same.txt", lines(2)]]) writeFileSync(join(cwd, name), text);
  git(cwd, "add", "."); git(cwd, "commit", "-q", "-m", "base");
  return cwd;
}

test("B25 against a Git repository: modified, added staged, untracked text, untracked binary, deleted and renamed give the right letters and counts", async () => {
  const cwd = repo();
  writeFileSync(join(cwd, "mod.txt"), lines(6).replace("line 0\n", "") + "extra 1\nextra 2\nextra 3\n"); // +3 −1
  writeFileSync(join(cwd, "staged.txt"), lines(2, "new")); git(cwd, "add", "staged.txt"); // A +2
  writeFileSync(join(cwd, "loose.txt"), lines(3, "loose")); // untracked text +3
  writeFileSync(join(cwd, "blob.bin"), Buffer.from([1, 2, 0, 3, 4])); // untracked binary +0
  rmSync(join(cwd, "del.txt")); // D −4
  git(cwd, "mv", "ren.txt", "renamed.txt"); // R
  const got = await readChanges(cwd);
  const by = Object.fromEntries(got.files.map((f) => [f.path, f]));
  assert.deepEqual(by["mod.txt"], { path: "mod.txt", status: "M", added: 3, removed: 1 });
  assert.deepEqual(by["staged.txt"], { path: "staged.txt", status: "A", added: 2, removed: 0 });
  assert.deepEqual(by["loose.txt"], { path: "loose.txt", status: "A", added: 3, removed: 0 });
  assert.deepEqual(by["blob.bin"], { path: "blob.bin", status: "A", added: 0, removed: 0 });
  assert.deepEqual(by["del.txt"], { path: "del.txt", status: "D", added: 0, removed: 4 });
  assert.equal(by["renamed.txt"].status, "R");
  assert.equal(got.files.length, 6);
  assert.deepEqual([got.added, got.removed], [8, 5]);
  const clean = repo();
  assert.deepEqual(await readChanges(clean), { files: [], added: 0, removed: 0 });
  assert.equal(git(cwd, "status", "--porcelain").toString().includes("loose.txt"), true, "reading changed nothing: the file is still untracked");
});

test("B25 parsing: status codes map to the letters of the glyph table, renames carry their old name, numstat reads binary and renamed entries", () => {
  const status = ["?? new file.txt", " M a.js", "M  b.js", "MM c.js", "A  d.js", " D e.js", "D  f.js", "R  g2.js", "g.js", "UU h.js", "AA i.js", "!! ignored.js", "C  k2.js", "k.js", " T t.js"].join("\0") + "\0";
  assert.deepEqual(parseStatus(status).map((f) => [f.path, f.status, !!f.untracked]), [["new file.txt", "A", true], ["a.js", "M", false], ["b.js", "M", false], ["c.js", "M", false], ["d.js", "A", false], ["e.js", "D", false], ["f.js", "D", false], ["g2.js", "R", false], ["h.js", "U", false], ["i.js", "U", false], ["k2.js", "R", false], ["t.js", "M", false]]);
  const numstat = ["3\t1\ta.js", "-\t-\timg.png", "2\t0\t", "old.js", "new.js", "0\t0\tspace name.js"].join("\0") + "\0";
  assert.deepEqual([...parseNumstat(numstat)], [["a.js", [3, 1]], ["img.png", [0, 0]], ["new.js", [2, 0]], ["space name.js", [0, 0]]]);
});

test("B26 a folder that is not a Git repository, and a missing git program, give no changes at all (the section is absent)", async () => {
  assert.equal(await readChanges(dir("plain")), null);
  assert.equal(await readChanges(dir("plain"), async () => ({ code: 1, stdout: "", unavailable: true })), null);
  const bus = createBus(), source = createChangesSource({ bus, cwd: () => dir("plain"), schedule: (fn) => { fn(); return () => {}; }, now: () => 0 });
  source.request();
  await settle();
  assert.equal(bus.get().changes, null);
});

test("B27 the caps hold on a generated tree: 64 files, 1 MiB each, 8 MiB in all, and binary files count +0", async () => {
  const cwd = dir("caps");
  const names = [];
  for (let i = 0; i < 70; i++) { names.push(`f${i}.txt`); writeFileSync(join(cwd, `f${i}.txt`), "a\nb\n"); }
  let opened = 0;
  const fsp = await import("node:fs/promises");
  const io = { ...fsp, readFile: async (...a) => (opened++, fsp.readFile(...a)) };
  const counts = await countUntracked(cwd, names, io);
  assert.equal(opened, LIMITS.files);
  assert.equal(counts.get("f0.txt"), 2);
  assert.equal(counts.get("f63.txt"), 2);
  assert.equal(counts.get("f64.txt"), 0, "past 64 files the count is +0");
  const big = dir("big");
  const bigNames = [];
  const MiB = 1024 * 1024;
  for (let i = 0; i < 9; i++) { bigNames.push(`m${i}.txt`); writeFileSync(join(big, `m${i}.txt`), "x\n".repeat((MiB - 1024) / 2)); }
  writeFileSync(join(big, "over.txt"), "y".repeat(MiB + 1));
  writeFileSync(join(big, "bin.dat"), Buffer.concat([Buffer.from("text\n"), Buffer.from([0]), Buffer.from("more\n")]));
  let total = 0;
  const spy = { ...fsp, readFile: async (...a) => { const b = await fsp.readFile(...a); total += b.length; return b; } };
  const out = await countUntracked(big, ["bin.dat", ...bigNames, "over.txt"], spy);
  assert.equal(out.get("m0.txt"), (MiB - 1024) / 2);
  assert.equal(out.get("m7.txt"), (MiB - 1024) / 2);
  assert.equal(out.get("m8.txt"), 0, "the ninth megabyte is over the 8 MiB budget");
  assert.equal(out.get("over.txt"), 0, "a file over 1 MiB is not read");
  assert.equal(out.get("bin.dat"), 0, "a NUL byte in the first 8,000 makes it binary");
  assert.ok(total <= LIMITS.totalBytes + 16, `${total} bytes read`);
});

test("B28 a Git command that exceeds its time is killed and the section keeps the last good value, with no error", async () => {
  const started = Date.now();
  const slow = await runGit(dir("slow"), ["-e", "setTimeout(() => {}, 20000)"], { command: process.execPath, timeoutMs: 150 });
  assert.equal(slow.timedOut, true);
  assert.ok(Date.now() - started < 5000, "the child was killed, not waited for");
  assert.equal(LIMITS.timeoutMs, 2000);
  let mode = "ok";
  const run = async (_cwd, args) => (mode === "slow" ? { code: 1, stdout: "", timedOut: true } : args[0] === "status" ? { code: 0, stdout: " M a.js\0" } : { code: 0, stdout: "5\t2\ta.js\0" });
  assert.deepEqual(await readChanges("/x", run), { files: [{ path: "a.js", status: "M", added: 5, removed: 2 }], added: 5, removed: 2 });
  mode = "slow";
  assert.equal(await readChanges("/x", run), undefined, "no news is not an answer");
  const bus = createBus(), time = clock();
  mode = "ok";
  const source = createChangesSource({ bus, cwd: () => "/x", run, ...time.api });
  source.request(); await time.advance(600); await settle();
  assert.equal(bus.get().changes.files.length, 1);
  mode = "slow";
  source.request(); await time.advance(600); await settle();
  assert.equal(bus.get().changes.files.length, 1, "the last good value stays");
});

function clock() {
  let now = 1000;
  const timers = [];
  const api = { now: () => now, schedule(fn, ms) { const t = { at: now + ms, fn }; timers.push(t); return () => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); }; } };
  return { api, now: () => now, pending: () => timers.length, async advance(ms) {
    const end = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers[0];
      if (!next || next.at > end) break;
      timers.shift(); now = next.at; next.fn(); await settle();
    }
    now = end;
  } };
}
const okRun = (counter) => async (_cwd, args) => { if (args[0] === "status") counter.n++; return args[0] === "status" ? { code: 0, stdout: " M a.js\0" } : { code: 0, stdout: "1\t1\ta.js\0" }; };

test("B29 ten tool events in 100 ms start one Git run; none while the user types; a run in flight is never doubled", async () => {
  const time = clock(), counter = { n: 0 }, bus = createBus();
  const source = createChangesSource({ bus, cwd: () => "/x", run: okRun(counter), ...time.api });
  for (let i = 0; i < 10; i++) { source.request(); await time.advance(10); }
  await time.advance(400);
  assert.equal(counter.n, 0, "the trailing debounce has not fired yet: 500 ms after the last event");
  await time.advance(200); await settle();
  assert.equal(counter.n, 1);
  // typing: a key 50 ms before the timer fires pushes the run past the 250 ms quiet window
  source.request(); await time.advance(450); source.noteKey(); await time.advance(60);
  assert.equal(counter.n, 1, "typing holds the run back");
  await time.advance(250); await settle();
  assert.equal(counter.n, 2);
  // in flight: the second request waits for the first run and then runs once
  let release;
  const gate = new Promise((r) => (release = r));
  let runs = 0;
  const slow = async (_c, args) => { if (args[0] === "status") { runs++; await gate; } return { code: 0, stdout: "" }; };
  const s2 = createChangesSource({ bus: createBus(), cwd: () => "/x", run: slow, ...time.api });
  s2.request(); await time.advance(600);
  assert.equal(runs, 1);
  s2.request(); s2.request(); await time.advance(600);
  assert.equal(runs, 1, "no second run while one is in flight");
  release(); await settle(); await time.advance(600); await settle();
  assert.equal(runs, 2, "one follow-up run, however many requests came in");
});

test("B30 nothing runs on its own: five seconds after the first read with no event there is no Git command", async () => {
  const time = clock(), counter = { n: 0 }, bus = createBus();
  const source = createChangesSource({ bus, cwd: () => "/x", run: okRun(counter), ...time.api });
  source.request(); await time.advance(600); await settle();
  assert.equal(counter.n, 1);
  await time.advance(5000); await settle();
  assert.equal(counter.n, 1);
  assert.equal(time.pending(), 0, "no timer is left running");
  const rev = bus.revision();
  source.request(); await time.advance(600); await settle();
  assert.equal(bus.revision(), rev, "the same answer publishes nothing");
});
