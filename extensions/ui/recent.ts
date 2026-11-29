// The recent sessions of this project (unit d2, docs/build/phase6/unit-d-status.md, gap 17): the newest eight session files of Pi's folder for this project by
// modification time, the current one left out, at most five with something in them. Pi's own `SessionManager.list` is documented for extensions but streams
// every line of every file and returns no cost, so the shell reads its own bounded way: the first 64 KiB of a file for its title, and the whole file only
// when it is 1 MiB or less, for its cost. Nothing is written. A cost is a sum that was fully read or it is absent (null), never a partial number.
import fs from "node:fs";
import { join, resolve } from "node:path";
import { cut } from "./status-bar.ts";

export interface Recent { path: string; title: string; modified: Date; cost: number | null }
const HEAD = 64 * 1024, WHOLE = 1024 * 1024, LOOKED_AT = 8, SHOWN = 5, TITLE_CELLS = 60;

type Entry = { type?: string; name?: string; message?: { role?: string; content?: unknown; usage?: { cost?: { total?: number } } } };
const parse = (line: string): Entry | undefined => { try { const v = JSON.parse(line); return v && typeof v === "object" ? v : undefined; } catch { return undefined; } };

/** Untrusted text on one row: controls and escapes become spaces, runs of spaces collapse, the rest is cut to the title width. */
const clean = (s: string): string => cut(s.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim(), TITLE_CELLS);
const textOf = (content: unknown): string => (typeof content === "string" ? content : Array.isArray(content) ? content.map((b) => (b && (b as { type?: string }).type === "text" ? String((b as { text?: unknown }).text ?? "") : "")).join(" ") : "");

function head(path: string, size: number): string {
  const fd = fs.openSync(path, "r");
  try {
    const buf = Buffer.alloc(Math.min(size, HEAD));
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    const text = buf.toString("utf8", 0, n);
    return size > HEAD ? text.slice(0, text.lastIndexOf("\n") + 1) : text; // a cut file ends mid-line: drop the partial one
  } finally { fs.closeSync(fd); }
}

function read(path: string, size: number, modified: Date): Recent | undefined {
  let text = head(path, size);
  const lines = text.split("\n").filter(Boolean), first = lines.length ? parse(lines[0]) : undefined;
  if (first?.type !== "session") return undefined;
  const whole = size <= WHOLE;
  if (whole && size > HEAD) { text = fs.readFileSync(path, "utf8"); lines.splice(0, lines.length, ...text.split("\n").filter(Boolean)); }
  let name: string | undefined, firstUser: string | undefined, cost: number | null = null;
  for (const line of lines.slice(1)) {
    const e = parse(line);
    if (e?.type === "session_info") name = e.name?.trim() || undefined;
    if (e?.type !== "message") continue;
    if (e.message?.role === "user" && firstUser === undefined) { const s = clean(textOf(e.message.content)); if (s) firstUser = s; }
    const c = e.message?.role === "assistant" ? e.message.usage?.cost?.total : undefined;
    if (typeof c === "number") cost = (cost ?? 0) + c;
  }
  const title = name ? clean(name) : firstUser;
  return title ? { path, title, modified, cost: whole ? cost : null } : undefined;
}

/** `dir` is the project's session folder as Pi's session manager names it; `current` is the open session's file, left out. Any failure gives fewer rows, never an error. */
export function listRecent(dir: string | undefined, current?: string): Recent[] {
  if (!dir) return [];
  let files: { path: string; size: number; at: Date }[];
  try {
    files = fs.readdirSync(dir).filter((n) => n.endsWith(".jsonl")).flatMap((n) => {
      try { const s = fs.statSync(join(dir, n)); return s.isFile() ? [{ path: join(dir, n), size: s.size, at: s.mtime }] : []; } catch { return []; }
    });
  } catch { return []; }
  const skip = current ? resolve(current) : undefined, out: Recent[] = [];
  for (const f of files.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, LOOKED_AT)) {
    if (f.path === skip || resolve(f.path) === skip) continue;
    try { const r = read(f.path, f.size, f.at); if (r) out.push(r); } catch { /* an unreadable file is not a row */ }
  }
  return out.slice(0, SHOWN);
}
