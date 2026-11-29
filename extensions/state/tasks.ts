// The rail's tasks (unit b1, docs/build/phase6/unit-b-rail.md "Data it needs"): the open task file the session's latest `qbit_declare` result names
// (details.declaration.taskFile, the qbit-ai entry that guards/task-state.ts `rebuild` reads), its `## Tasks` lines parsed by their state word. The file is
// the only record (qbit-ai rule R16): this source opens it for reading only, caps the read at 64 KiB, and refuses a path that leaves the project.
// No todo tool exists and none is added: that would put bytes in every model request. Routine work has no declaration, so there are no tasks.
import * as nodeFs from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import type { Bus } from "./bus.ts";

export type TaskState = "pending" | "active" | "blocked" | "done" | "dropped";
export interface TaskItem { id: string; state: TaskState; title: string }
export const TASK_CAP = 64 * 1024;

const STATES = /\b(pending|active|blocked|done|dropped)\b/i;
const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
/** Text from a file reaches the terminal only after its control characters are gone. */
export const plain = (s: string): string => s.replace(ANSI, "").replace(/[\x00-\x1f\x7f-\x9f]/g, "");

/** The tasks of a task file's `## Tasks` section: `T1 S1 [RN-01] <route> <state> <text>` and the `- P1 ... - pending - <title>` style. */
export function parseTasks(text: string): TaskItem[] {
  const section = /^## Tasks[ \t]*\r?\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text);
  if (!section) return [];
  const items: TaskItem[] = [];
  for (const line of section[1].split(/\r?\n/)) {
    const head = /^\s*(?:[-*]\s+)?([A-Za-z]{1,3}\d+)\b(.*)$/.exec(line);
    const state = head && STATES.exec(head[2]);
    if (!head || !state) continue;
    const before = head[2].slice(0, state.index).trim(), after = plain(head[2].slice(state.index + state[0].length)).replace(/^[\s\-–—:]+/, "").trim();
    const route = before.split(/\s+/).filter((w) => w && !/^(S\d+|\[[^\]]*\]|RN-\d+|[-–—:]+)$/.test(w)).join(" ");
    items.push({ id: head[1], state: state[1].toLowerCase() as TaskState, title: plain(after || route || before || head[1]) });
  }
  return items;
}

type Entry = { type?: string; message?: { role?: string; toolName?: string; details?: unknown } };
/** The task file of the newest `qbit_declare` result that names one (a Routine declaration names none and keeps the last). */
export function latestTaskFile(entries: readonly unknown[]): string | undefined {
  let file: string | undefined;
  for (const raw of entries) {
    const e = raw as Entry;
    if (e?.type !== "message" || e.message?.role !== "toolResult" || e.message.toolName !== "qbit_declare") continue;
    const named = (e.message.details as { declaration?: { taskFile?: unknown } } | undefined)?.declaration?.taskFile;
    if (typeof named === "string" && named) file = named;
  }
  return file;
}

/** The absolute path of `file` when it is a relative markdown path that stays inside `cwd`; otherwise undefined. */
export function safeTaskPath(cwd: string, file: unknown): string | undefined {
  if (typeof file !== "string" || !file || file.includes("\0") || !/\.md$/i.test(file)) return undefined;
  if (isAbsolute(file) || /^[A-Za-z]:|^[\\/]/.test(file) || file.split(/[\\/]/).includes("..")) return undefined;
  const full = resolve(cwd, file), rel = relative(resolve(cwd), full);
  return rel && !rel.startsWith("..") && !isAbsolute(rel) ? join(cwd, ...file.split(/[\\/]/).filter((p) => p && p !== ".")) : undefined;
}

/** Read at most TASK_CAP bytes of the task file, read-only. A line the cap cut in half is dropped. Missing or refused: undefined. */
export function readTaskFile(cwd: string, file: unknown, io: typeof nodeFs = nodeFs): TaskItem[] | undefined {
  const path = safeTaskPath(cwd, file);
  if (!path) return undefined;
  let fd: number | undefined;
  try {
    fd = io.openSync(path, "r");
    const buf = Buffer.alloc(TASK_CAP);
    let n = 0, got = 1;
    while (n < TASK_CAP && got > 0) { got = io.readSync(fd, buf, n, TASK_CAP - n, n); n += got; }
    let text = buf.subarray(0, n).toString("utf8");
    if (n === TASK_CAP) text = text.slice(0, text.lastIndexOf("\n") + 1);
    return parseTasks(text);
  } catch {
    return undefined;
  } finally {
    if (fd !== undefined) try { io.closeSync(fd); } catch { /* nothing left to release */ }
  }
}

export interface TasksSource {
  /** A new session or a resumed one: the file is the newest declaration in these entries. */
  reset(entries: readonly unknown[]): void;
  /** A `qbit_declare` result named this file. */
  declare(file: string | undefined): void;
  /** Read the file again; publishes only when the tasks changed. */
  refresh(): void;
  /** Is `path` (absolute or relative to the project) the current task file? */
  owns(path: unknown): boolean;
}

export function createTasksSource({ bus, cwd, io = nodeFs }: { bus: Bus; cwd: () => string; io?: typeof nodeFs }): TasksSource {
  let file: string | undefined, last = "[]";
  return {
    reset(entries) { file = latestTaskFile(entries); },
    declare(next) { if (typeof next === "string" && next) file = next; },
    refresh() {
      const tasks = (file ? readTaskFile(cwd(), file, io) : undefined) ?? [];
      const key = JSON.stringify(tasks);
      if (key === last) return;
      last = key;
      bus.publish({ tasks });
    },
    owns(path) {
      const mine = file ? safeTaskPath(cwd(), file) : undefined;
      if (!mine || typeof path !== "string" || !path) return false;
      const same = (a: string, b: string): boolean => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);
      return same(resolve(mine), resolve(cwd(), path));
    },
  };
}
