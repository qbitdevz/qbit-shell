// The rail's changes (unit b1, docs/build/phase6/unit-b-rail.md "Data it needs"): Git in the session folder, read-only. `git status --porcelain=v1 -z`, `git diff
// --numstat -z HEAD`, and a bounded line count for untracked text files, each Git command run with execFile (argument array, no shell) and a 2 s limit. The
// technique is adapted from two gentle-shell files (MIT, see THIRD_PARTY_NOTICES.md): lib/shell-git-worker.ts (execFile with no shell, a deadline, a buffer cap; a
// failed spawn means Git is unavailable) and lib/shell-untracked-lines.ts (lstat, then a bounded read; a NUL in the first 8,000 bytes is binary; a byte budget per
// scan). The code is written new for qbit-shell's contracts and nothing is pasted; lib/shell-changes.ts, which the plan also lists, was not read. A folder that is
// not a repository, or no git program, is `null`: the section is absent, never a zero.
import { execFile } from "node:child_process";
import * as fsp from "node:fs/promises";
import { join } from "node:path";
import type { Bus } from "./bus.ts";
import { plain } from "./tasks.ts";

export type Letter = "M" | "A" | "D" | "R" | "U";
export interface ChangedFile { path: string; status: Letter; added: number; removed: number }
export interface Changes { files: ChangedFile[]; added: number; removed: number }
export interface GitResult { code: number; stdout: string; timedOut?: boolean; unavailable?: boolean; truncated?: boolean }
export type GitRun = (cwd: string, args: string[]) => Promise<GitResult>;

const MiB = 1024 * 1024;
export const LIMITS = { files: 64, fileBytes: MiB, totalBytes: 8 * MiB, timeoutMs: 2000, outputBytes: 8 * MiB, binaryProbe: 8000 } as const;

/** Run one Git command: fixed program, arguments as data, no shell, no optional index lock, killed at the limit. Never rejects. */
export function runGit(cwd: string, args: string[], o: { command?: string; timeoutMs?: number } = {}): Promise<GitResult> {
  return new Promise((done) => {
    try {
      execFile(o.command ?? "git", args, { cwd, shell: false, windowsHide: true, encoding: "utf8", timeout: o.timeoutMs ?? LIMITS.timeoutMs, maxBuffer: LIMITS.outputBytes, env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" } }, (error, stdout) => {
        const e = error as (NodeJS.ErrnoException & { killed?: boolean }) | null;
        if (!e) return done({ code: 0, stdout });
        if (e.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return done({ code: 1, stdout, truncated: true });
        if (e.killed) return done({ code: 1, stdout, timedOut: true });
        done(typeof e.code === "string" ? { code: 1, stdout: "", unavailable: true } : { code: typeof e.code === "number" ? e.code : 1, stdout });
      });
    } catch {
      done({ code: 1, stdout: "", unavailable: true });
    }
  });
}

export interface StatusEntry { path: string; status: Letter; untracked?: boolean }
const UNMERGED = new Set(["DD", "AU", "UD", "UA", "DU", "AA", "UU"]);
/** `XY path\0` entries; a rename or copy carries its old name as one more entry. Ignored files are left out. */
export function parseStatus(out: string): StatusEntry[] {
  const parts = out.split("\0"), files: StatusEntry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i];
    if (entry.length < 4) continue;
    const xy = entry.slice(0, 2), path = entry.slice(3);
    if (xy === "!!") continue;
    if (/[RC]/.test(xy)) i++; // the old name follows
    const status: Letter = xy === "??" ? "A" : UNMERGED.has(xy) ? "U" : /[RC]/.test(xy) ? "R" : xy.includes("D") ? "D" : xy.includes("A") ? "A" : "M";
    files.push(xy === "??" ? { path, status, untracked: true } : { path, status });
  }
  return files;
}

/** `added\tremoved\tpath\0`; a rename is `added\tremoved\t\0old\0new\0`; a binary file is `-\t-`. Keyed by the current path. */
export function parseNumstat(out: string): Map<string, [number, number]> {
  const parts = out.split("\0"), map = new Map<string, [number, number]>();
  for (let i = 0; i < parts.length; i++) {
    const m = /^(\d+|-)\t(\d+|-)\t(.*)$/s.exec(parts[i]);
    if (!m) continue;
    const counts: [number, number] = [m[1] === "-" ? 0 : Number(m[1]), m[2] === "-" ? 0 : Number(m[2])];
    if (m[3] === "") { map.set(parts[i + 2] ?? "", counts); i += 2; } else map.set(m[3], counts);
  }
  return map;
}

/** Lines of untracked text files: at most 64 files, 1 MiB each, 8 MiB in all; a NUL in the first 8,000 bytes makes a file binary. Everything else is 0. */
export async function countUntracked(cwd: string, paths: readonly string[], io: Pick<typeof fsp, "lstat" | "readFile"> = fsp): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  let budget = LIMITS.totalBytes;
  for (const [index, path] of paths.entries()) {
    counts.set(path, 0);
    if (index >= LIMITS.files) continue;
    try {
      const full = join(cwd, path), info = await io.lstat(full);
      if (!info.isFile() || info.size > LIMITS.fileBytes || info.size > budget) continue;
      budget -= info.size;
      const bytes = await io.readFile(full);
      if (bytes.subarray(0, LIMITS.binaryProbe).includes(0)) continue;
      let lines = 0;
      for (const byte of bytes) if (byte === 10) lines++;
      counts.set(path, lines + (bytes.length > 0 && bytes[bytes.length - 1] !== 10 ? 1 : 0));
    } catch { /* gone or unreadable: no count */ }
  }
  return counts;
}

/** The changes against HEAD in `cwd`: `null` when this is no repository (or Git is missing), `undefined` when Git gave no answer in time, else the files. */
export async function readChanges(cwd: string, run: GitRun = runGit): Promise<Changes | null | undefined> {
  const status = await run(cwd, ["status", "--porcelain=v1", "-z", "--untracked-files=all"]);
  if (status.unavailable || (status.code === 128 && !status.timedOut)) return null;
  if (status.timedOut || status.truncated || status.code !== 0) return undefined;
  const entries = parseStatus(status.stdout);
  const diff = await run(cwd, ["diff", "--numstat", "-z", "HEAD"]);
  if (diff.timedOut) return undefined;
  const numstat = diff.code === 0 ? parseNumstat(diff.stdout) : new Map<string, [number, number]>(); // no HEAD yet: the counts we have are the untracked ones
  const counted = await countUntracked(cwd, entries.filter((e) => e.untracked).map((e) => e.path));
  const files = entries.map((e): ChangedFile => {
    const [added, removed] = e.untracked ? [counted.get(e.path) ?? 0, 0] : numstat.get(e.path) ?? [0, 0];
    return { path: plain(e.path), status: e.status, added, removed };
  });
  return { files, added: files.reduce((n, f) => n + f.added, 0), removed: files.reduce((n, f) => n + f.removed, 0) };
}

type Timer = (fn: () => void, ms: number) => () => void;
const defaultSchedule: Timer = (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); return () => clearTimeout(t); };
export interface ChangesSource {
  /** Something may have changed: read after a quiet half second. */
  request(): void;
  /** The editor changed: a read waits until the user has paused. */
  noteKey(): void;
  /** The session ended: drop the timer and ignore a read still in flight. A later session starts again with request(). */
  close(): void;
}

/** Event-driven only: a trailing debounce of 500 ms, held back while the user types (a key in the last 250 ms), one run in flight at a time. */
export function createChangesSource({ bus, cwd, run = runGit, now = Date.now, schedule = defaultSchedule }: { bus: Bus; cwd: () => string; run?: GitRun; now?: () => number; schedule?: Timer }): ChangesSource {
  let cancel: (() => void) | undefined, flying = false, again = false, generation = 0, typedAt = -Infinity, last = JSON.stringify(null);
  const arm = (ms: number): void => { cancel?.(); cancel = schedule(fire, ms); };
  function fire(): void {
    cancel = undefined;
    const quiet = 250 - (now() - typedAt);
    if (quiet > 0) return arm(quiet);
    if (flying) { again = true; return; }
    flying = true;
    const mine = generation;
    readChanges(cwd(), run).then((changes) => {
      if (mine !== generation || changes === undefined) return; // a read of a closed session, or no news: the last good value stays
      const key = JSON.stringify(changes);
      if (key !== last) { last = key; bus.publish({ changes }); }
    }, () => {}).finally(() => { if (mine !== generation) return; flying = false; if (again) { again = false; arm(500); } });
  }
  return { request: () => arm(500), noteKey: () => { typedAt = now(); }, close() { generation++; cancel?.(); cancel = undefined; flying = false; again = false; } };
}
