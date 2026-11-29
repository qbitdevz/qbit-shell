// Unit d2 tests D27-D30: the recent sessions of this project, read from the session files with bounded reads.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { join } from "node:path";
import { bindLanguage } from "../../extensions/i18n/t.ts";
import { listRecent } from "../../extensions/ui/recent.ts";
import { headerLines } from "../../extensions/ui/header.ts";
import { look } from "./chrome-fixtures.mjs";
import { assistant, HEADER, tmp, user, writeSession } from "./shell-fakes.mjs";
import { strip } from "./helpers.mjs";

bindLanguage(() => "en");
const day = (n) => new Date(2026, 10, 1 + n, 12, 0);
const cells = (s) => [...s].length;

test("D27 title and cost: named, unnamed, content blocks, over 1 MiB, empty, malformed first line", () => {
  const dir = tmp("d27");
  writeSession(dir, "named.jsonl", [HEADER, user("first words"), { type: "session_info", name: "Old name" }, assistant(0.25), { type: "session_info", name: "  The latest name  " }, assistant(0.5)], day(5));
  writeSession(dir, "unnamed.jsonl", [HEADER, { type: "message", message: { role: "user", content: [{ type: "text", text: "Add retry with\nbackoff" }, { type: "image" }] } }, assistant(1.97)], day(4));
  writeSession(dir, "long.jsonl", [HEADER, user("x".repeat(100))], day(3));
  writeSession(dir, "empty.jsonl", [HEADER], day(2));
  writeSession(dir, "broken.jsonl", ["{not json", user("never read as a title")], day(1));
  writeSession(dir, "nocost.jsonl", [HEADER, user("a local model"), assistant(undefined)], day(0));
  writeSession(dir, "readme.txt", ["not a session"], day(6));
  const got = listRecent(dir);
  assert.deepEqual(got.map((r) => [r.title, r.cost]), [
    ["The latest name", 0.75],
    ["Add retry with backoff", 1.97],
    ["x".repeat(59) + "…", null],
    ["a local model", null],
  ]);
  assert.equal(got[0].path, join(dir, "named.jsonl"));
  assert.deepEqual(got[0].modified, day(5));
  assert.equal(cells(got[2].title), 60, "cut at 60 cells");
});

test("D27 a subscription login that records $0 shows $0.00 (a number), a file over 1 MiB shows its title and no cost, control characters are not kept", () => {
  const dir = tmp("d27b");
  writeSession(dir, "sub.jsonl", [HEADER, user("hello"), assistant(0)], day(2));
  const filler = { type: "message", message: { role: "assistant", content: [{ type: "text", text: "y".repeat(20_000) }], usage: { cost: { total: 9 } } } };
  writeSession(dir, "big.jsonl", [HEADER, user("big session"), ...Array.from({ length: 60 }, () => filler)], day(1));
  writeSession(dir, "esc.jsonl", [HEADER, user("red \u001b[31mtext\u0007 here\u0000")], day(0));
  assert.ok(fs.statSync(join(dir, "big.jsonl")).size > 1024 * 1024);
  assert.deepEqual(listRecent(dir).map((r) => [r.title, r.cost]), [["hello", 0], ["big session", null], ["red [31mtext here", null]]);
});

test("D28 at most five, the current session left out, newest first; only the newest eight files are looked at", () => {
  const dir = tmp("d28");
  for (let i = 0; i < 12; i++) writeSession(dir, `s${String(i).padStart(2, "0")}.jsonl`, [HEADER, user(`session ${i}`)], day(i));
  const current = join(dir, "s11.jsonl");
  const got = listRecent(dir, current);
  assert.deepEqual(got.map((r) => r.title), ["session 10", "session 9", "session 8", "session 7", "session 6"]);
  assert.deepEqual(listRecent(dir).map((r) => r.title)[0], "session 11", "without a current session the newest is first");
  // empty sessions among the eight shrink the list; they are not replaced by older ones
  for (const i of [11, 10, 9, 8]) writeSession(dir, `s${String(i).padStart(2, "0")}.jsonl`, [HEADER], day(i));
  assert.deepEqual(listRecent(dir, join(dir, "s07.jsonl")).map((r) => r.title), ["session 6", "session 5", "session 4"]);
});

test("D29 a title costs at most 64 KiB of one file, a cost at most 1 MiB, and nothing is written or opened for writing", () => {
  const dir = tmp("d29");
  const filler = { type: "message", message: { role: "assistant", content: [{ type: "text", text: "z".repeat(30_000) }] } };
  writeSession(dir, "huge.jsonl", [HEADER, user("a huge session"), ...Array.from({ length: 120 }, () => filler)], day(1)); // about 3.6 MiB
  writeSession(dir, "small.jsonl", [HEADER, user("a small one"), assistant(0.1)], day(0));
  const read = [], opened = [], real = { readSync: fs.readSync, openSync: fs.openSync, readFileSync: fs.readFileSync };
  fs.readSync = (fd, buf, ...rest) => { const n = real.readSync(fd, buf, ...rest); read.push(n); return n; };
  fs.openSync = (p, flags = "r", ...rest) => { opened.push([String(p), flags]); return real.openSync(p, flags, ...rest); };
  fs.readFileSync = (p, ...rest) => { const out = real.readFileSync(p, ...rest); read.push(String(p).endsWith("huge.jsonl") ? out.length : 0); return out; };
  try {
    const got = listRecent(dir);
    assert.deepEqual(got.map((r) => r.title), ["a huge session", "a small one"]);
    assert.deepEqual(got.map((r) => r.cost), [null, 0.1]);
  } finally { Object.assign(fs, real); }
  assert.ok(read.reduce((a, b) => a + b, 0) <= 128 * 1024, `bytes read: ${read.join(",")}`);
  assert.ok(Math.max(...read) <= 64 * 1024, "no single read passes 64 KiB, so the huge file costs one head only");
  assert.ok(opened.every(([, flags]) => flags === "r"), `opened only for reading: ${JSON.stringify(opened)}`);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["huge.jsonl", "small.jsonl"], "nothing was created");
});

test("D30 a project with no sessions, a missing folder and an unreadable one give no list; the header says so and shows the hint only", () => {
  const dir = tmp("d30");
  assert.deepEqual(listRecent(dir), []);
  assert.deepEqual(listRecent(join(dir, "nope")), []);
  assert.deepEqual(listRecent(undefined), []);
  const lines = headerLines({ visible: true, noModel: false, recent: [], selected: 0, version: "0.3.0", strong: true, now: new Date() }, 80, look).map(strip);
  assert.ok(lines.some((l) => l.includes("no recent sessions")));
  assert.ok(!lines.some((l) => l.includes("recent sessions") && !l.includes("no recent")), "no heading over an empty list");
  assert.ok(lines.some((l) => l.includes("/ commands")));
});
