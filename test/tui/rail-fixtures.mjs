// Shared by the unit b1 tests: the artboard's mock session (tasks and changes per state) as the live state the rail and the fold row read.
import { createBus } from "../../extensions/state/bus.ts";

export const look = { depth: "truecolor", theme: "dark", transparent: false };
export const CHANGES = {
  files: [
    { path: "src/update/check.js", status: "M", added: 18, removed: 3 },
    { path: "test/update-check.test.js", status: "A", added: 42, removed: 0 },
    { path: "package.json", status: "M", added: 1, removed: 1 },
    { path: "docs/update.md", status: "M", added: 6, removed: 0 },
  ],
  added: 67, removed: 4,
};
export const CLEAN = { files: [], added: 0, removed: 0 };
export const task = (state, title, id = title) => ({ id, state, title });
const done = (n) => Array.from({ length: n }, (_, i) => task("done", `done ${i + 1}`, `T${i + 1}`));
const WORKING = [...done(2), task("active", "Write a failing test for the backoff"), task("pending", "Implement the retry in check.js"), task("pending", "Run npm test")];

const run = (status) => ({ status });
/** The artboard's six states: phase, tasks, changes, and the worker and job records of unit b2 (only their status counts here: the fold row counts what runs). */
export const MOCK = {
  idle: { phase: "idle", tasks: [], changes: CLEAN },
  working: { phase: "working", tasks: WORKING, changes: CHANGES, workers: [run("running"), run("done")], jobs: [run("running")] },
  ok: { phase: "waiting", tasks: [...done(5), task("active", "Push the branch so CI runs")], changes: CHANGES, workers: [run("done"), run("done"), run("done")], jobs: [run("done")] },
  worker: { phase: "working", tasks: WORKING, changes: CHANGES, workers: [run("running"), run("done")], jobs: [run("running")] },
  error: { phase: "stopped", tasks: [...done(3), task("active", "Implement the retry"), task("pending", "Run npm test")], changes: CHANGES, workers: [run("done")] },
  nomodel: { phase: "nomodel", tasks: [], changes: CLEAN },
};
export const stateOf = (name, over = {}) => createBus({ language: "en", depth: "truecolor", ...MOCK[name], ...over }).get();
