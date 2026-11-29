// The sections of the rail and the panel (unit b1, docs/build/phase6/unit-b-rail.md): each is a view over one slice of the live state, in the order tasks,
// workers, jobs, changes, usage. Part b1 draws tasks and changes; workers, jobs and usage (part b2) add their builders to SECTIONS. A section holds its rows as
// colored segments (role, bold) and knows how many it may show (`cap`), how few (`floor`) and what a "+N more" row says; rail.ts cuts, fits and paints them.
// Every word comes from the catalog, every fact from the bus; a source that is missing gives the empty row in words, never a made-up value.
import { plural, t } from "../i18n/t.ts";
import type { QbitState } from "../state/bus.ts";
import type { ChangedFile } from "../state/changes.ts";
import type { TaskItem } from "../state/tasks.ts";
import type { Token } from "./palette.ts";

export interface Seg { text: string; role: Token; bold?: boolean; /** When the row is too long, this segment loses its start (a path keeps its file name). */ cut?: "start" }
export interface RailRow { left: Seg[]; right?: Seg[]; /** Set for rows the panel can select. */ id?: string }
export interface Section {
  id: string; name: string; count?: string;
  items: RailRow[]; /** Rows shown before "+N more". */ cap: number; /** Rows that never go, from the top. */ floor: number;
  more(n: number): RailRow;
}

const muted = (text: string): Seg => ({ text, role: "muted" });
const moreRow = (n: number): RailRow => ({ left: [muted(t("rail.more", { n }))] });
const OPEN_ROWS = 6, FILE_ROWS = 8;

function taskRow(task: TaskItem, phase: QbitState["phase"]): RailRow {
  const id = `task:${task.id}`;
  switch (task.state) {
    case "active":
      if (phase === "waiting") return { id, left: [{ text: "◆ ", role: "accent" }, { text: task.title, role: "text" }] };
      if (phase === "stopped") return { id, left: [{ text: "✗ ", role: "err" }, { text: t("rail.task.paused", { title: task.title }), role: "text" }] };
      return { id, left: [{ text: "◐ ", role: "accent" }, { text: task.title, role: "text" }] };
    case "blocked": return { id, left: [{ text: "! ", role: "warn" }, { text: t("rail.task.blocked", { title: task.title }), role: "text" }] };
    default: return { id, left: [muted(`○ ${task.title}`)] };
  }
}

function tasksSection(s: Readonly<QbitState>): Section {
  const live = s.tasks.filter((x) => x.state !== "dropped"), done = live.filter((x) => x.state === "done").length;
  let open = live.filter((x) => x.state !== "done");
  const at = open.findIndex((x) => x.state === "active");
  if (at >= OPEN_ROWS) open = [open[at], ...open.filter((_, i) => i !== at)]; // the active task is never behind "+N more"
  const items: RailRow[] = [];
  if (done) items.push({ id: "task:done", left: [{ text: "✓", role: "ok" }, muted(` ${t("rail.done", { n: done })}`)] });
  items.push(...open.map((x) => taskRow(x, s.phase)));
  if (!live.length) items.push({ left: [muted(t("rail.tasks.empty"))] });
  const first = open.findIndex((x) => x.state === "active");
  return { id: "tasks", name: t("rail.tasks"), count: live.length ? `${done}/${live.length}` : undefined, items, cap: (done ? 1 : 0) + OPEN_ROWS, floor: first < 0 ? 0 : (done ? 1 : 0) + first + 1, more: moreRow };
}

const LETTER: Record<ChangedFile["status"], Token> = { M: "warn", A: "ok", D: "err", R: "muted", U: "muted" };
function fileRow(f: ChangedFile): RailRow {
  const right: Seg[] = [];
  if (f.added > 0 || f.removed === 0) right.push({ text: `+${f.added}`, role: "ok" });
  if (f.removed > 0) right.push({ text: `${f.added > 0 ? " " : ""}−${f.removed}`, role: "err" });
  return { id: `file:${f.path}`, left: [{ text: f.status, role: LETTER[f.status], bold: true }, { text: " ", role: "text" }, { text: f.path, role: "text", cut: "start" }], right };
}

/** Absent without a Git repository (the bus holds null). A clean one says `clean`. */
function changesSection(s: Readonly<QbitState>): Section | undefined {
  const c = s.changes;
  if (!c) return undefined;
  const filesWord = plural(c.files.length, { one: t("word.file.one"), other: t("word.file.other") });
  const count = c.files.length ? t("rail.changes.count", { n: c.files.length, filesWord, added: `+${c.added}`, removed: `−${c.removed}` }) : undefined;
  return { id: "changes", name: t("rail.changes"), count, items: c.files.length ? c.files.map(fileRow) : [{ left: [muted(t("rail.changes.empty"))] }], cap: FILE_ROWS, floor: 0, more: moreRow };
}

/** Part b2 adds `workers` and `jobs` between tasks and changes, and `usage` after changes. */
export const SECTIONS: ((s: Readonly<QbitState>) => Section | undefined)[] = [tasksSection, changesSection];
export const sectionsOf = (s: Readonly<QbitState>): Section[] => SECTIONS.flatMap((build) => build(s) ?? []);
