// Unit b1 tests B19-B24 (docs/build/phase6/unit-b-rail.md): the rail's tasks come from the open task file the session's qbit_declare call names, read-only, bounded.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as realFs from "node:fs";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBus } from "../../extensions/state/bus.ts";
import { createTasksSource, latestTaskFile, parseTasks, readTaskFile, safeTaskPath, TASK_CAP } from "../../extensions/state/tasks.ts";

const dir = () => mkdtempSync(join(tmpdir(), "qbit-shell-b1-tasks-"));
const withTasks = (cwd, text, name = "feature.md") => {
  mkdirSync(join(cwd, "odd/tasks"), { recursive: true });
  writeFileSync(join(cwd, "odd/tasks", name), text);
  return `odd/tasks/${name}`;
};
const declared = (taskFile) => ({ type: "message", message: { role: "toolResult", toolName: "qbit_declare", details: { declaration: { taskFile, level: "Tracked", rulesAtStake: [], interface: "none" } } } });

test("B19 the template of rules/task.md and the product-parity file style parse to state, id and title", () => {
  const file = [
    "# feature", "Objective: x", "## Specs", "S1 \"words\" [RN-01]",
    "## Tasks",
    "T1 S1 [RN-01] writer done RED seen, GREEN 4 tests, commit abc123",
    "T2 S1 [RN-02] writer active",
    "T3 S1 reviewer pending write the failing test first",
    "T4 S2 blocked - waiting for the owner's answer",
    "T5 S2 [RN-03] Routine dropped",
    "not a task line: pending",
    "## Assumptions", "A1 not defined: X pending",
  ].join("\n");
  assert.deepEqual(parseTasks(file), [
    { id: "T1", state: "done", title: "RED seen, GREEN 4 tests, commit abc123" },
    { id: "T2", state: "active", title: "writer" },
    { id: "T3", state: "pending", title: "write the failing test first" },
    { id: "T4", state: "blocked", title: "waiting for the owner's answer" },
    { id: "T5", state: "dropped", title: "Routine" },
  ]);
  const parity = ["## Tasks", "", "- P1 S3 S5 S7 delegated - pending - product core: one-command install, doctor", "- P2 S3 S5 S6 S7 delegated - done - TUI identity: banner", "- P3 delegated - pending", "## Log"].join("\n");
  assert.deepEqual(parseTasks(parity), [
    { id: "P1", state: "pending", title: "product core: one-command install, doctor" },
    { id: "P2", state: "done", title: "TUI identity: banner" },
    { id: "P3", state: "pending", title: "delegated" },
  ]);
  assert.deepEqual(parseTasks("no tasks section here\nT1 S1 pending x"), []);
  assert.equal(parseTasks("## Tasks\nT1 S1 done\n").at(0).title, "S1", "no route and no text: the spec reference stands in");
  assert.equal(parseTasks("## Tasks\nT1 pending \x1b[31mred\x07\n")[0].title, "red", "control characters never reach the screen");
});

test("B20 every state of the file is kept as read: hiding dropped tasks and folding done ones is the rail's job", () => {
  const states = parseTasks("## Tasks\nT1 pending a\nT2 active b\nT3 blocked c\nT4 done d\nT5 dropped e").map((t) => t.state);
  assert.deepEqual(states, ["pending", "active", "blocked", "done", "dropped"]);
});

test("B21 the task file is the one the latest qbit_declare names; no declaration, or one without a file, is the empty state", () => {
  assert.equal(latestTaskFile([]), undefined);
  assert.equal(latestTaskFile([{ type: "message", message: { role: "user", content: "hi" } }, { type: "message", message: { role: "toolResult", toolName: "read", details: { declaration: { taskFile: "odd/tasks/x.md" } } } }]), undefined);
  assert.equal(latestTaskFile([declared("odd/tasks/old.md"), { type: "custom" }, declared("odd/tasks/new.md")]), "odd/tasks/new.md");
  assert.equal(latestTaskFile([declared("odd/tasks/old.md"), declared(undefined)]), "odd/tasks/old.md", "a Routine declaration names no file and keeps the last one");
  const cwd = dir(), bus = createBus();
  const source = createTasksSource({ bus, cwd: () => cwd });
  source.reset([]);
  source.refresh();
  assert.deepEqual(bus.get().tasks, []);
  const file = withTasks(cwd, "## Tasks\nT1 S1 active build it\n");
  source.reset([declared(file)]);
  source.refresh();
  assert.deepEqual(bus.get().tasks, [{ id: "T1", state: "active", title: "build it" }]);
  const rev = bus.revision();
  source.refresh();
  assert.equal(bus.revision(), rev, "a read that finds the same tasks publishes nothing");
  writeFileSync(join(cwd, file), "## Tasks\nT1 S1 done build it\n");
  source.refresh();
  assert.equal(bus.get().tasks[0].state, "done");
  source.declare("odd/tasks/missing.md");
  source.refresh();
  assert.deepEqual(bus.get().tasks, [], "a file that is gone is the empty state, not an error");
  assert.equal(source.owns(join(cwd, file)) || source.owns(file), false, "owns() follows the current file");
  source.declare(file);
  assert.ok(source.owns(file) && source.owns(join(cwd, file)) && !source.owns("odd/tasks/other.md"));
});

test("B22 a task file path that is absolute, climbs out of the project or is not a markdown file is refused", () => {
  const cwd = dir();
  assert.equal(safeTaskPath(cwd, "odd/tasks/a.md"), join(cwd, "odd", "tasks", "a.md"));
  for (const bad of ["../a.md", "odd/../../a.md", "/etc/passwd.md", "C:/x/a.md", "C:\\x\\a.md", "odd\\..\\..\\a.md", "odd/tasks/a.txt", "", "odd/tasks/a\0.md", "\\\\host\\share\\a.md", 7, undefined]) {
    assert.equal(safeTaskPath(cwd, bad), undefined, JSON.stringify(bad));
  }
  assert.equal(readTaskFile(cwd, "../a.md"), undefined);
  assert.equal(readTaskFile(cwd, "odd/tasks/nope.md"), undefined);
});

test("B23 a file larger than 64 KiB is read to the cap and the parse is the part read", () => {
  const cwd = dir();
  const lines = Array.from({ length: 6000 }, (_, i) => `T${i + 1} S1 pending item number ${i + 1}`);
  const file = withTasks(cwd, `## Tasks\n${lines.join("\n")}\n`);
  let bytes = 0;
  const io = { ...realFs, readSync: (fd, buf, off, len, pos) => { const n = realFs.readSync(fd, buf, off, len, pos); bytes += n; return n; } };
  const tasks = readTaskFile(cwd, file, io);
  assert.ok(bytes <= TASK_CAP, `${bytes} bytes read`);
  assert.ok(tasks.length > 1000 && tasks.length < 6000, `${tasks.length} tasks`);
  assert.equal(TASK_CAP, 64 * 1024);
  assert.equal(tasks.at(-1).title, `item number ${tasks.length}`, "a line cut in the middle is dropped, not shown half");
  assert.equal(tasks.at(-1).id, `T${tasks.length}`);
});

test("B24 the task file is only ever opened for reading", () => {
  const cwd = dir(), flags = [], writes = [];
  const file = withTasks(cwd, "## Tasks\nT1 S1 pending x\n");
  const spy = new Proxy(realFs, { get: (target, name) => (typeof target[name] !== "function" ? target[name] : (...a) => {
    if (name === "openSync") flags.push(a[1] ?? "r");
    if (/write|append|rename|unlink|rm|truncate|mkdir|copyFile|chmod/i.test(String(name))) writes.push(name);
    return target[name](...a);
  }) });
  const bus = createBus();
  const source = createTasksSource({ bus, cwd: () => cwd, io: spy });
  source.reset([declared(file)]);
  source.refresh();
  assert.equal(bus.get().tasks.length, 1);
  assert.deepEqual([...new Set(flags)], ["r"]);
  assert.deepEqual(writes, []);
  assert.ok(flags.length > 0, "the spy saw the read");
});
