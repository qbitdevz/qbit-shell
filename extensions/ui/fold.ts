// The fold row (unit b1, docs/build/phase6/unit-b-rail.md): the one summary the rule row carries when the rail is not drawn (below 140 columns, rail off, or
// the host unavailable). Parts, each left out when there is nothing to count: tasks done/total, running workers, running jobs, changed files with +/−, then the
// panel key. It is composed from the catalog's fold.full, fold.short and fold.phone: each form is split at its " · " separators and a part is kept only when
// its counter is above zero, so no word of it lives here. Longest form that fits first; below 60 columns only the phone form; when nothing fits, nothing.
import { plural, t } from "../i18n/t.ts";
import { tierOf, type QbitState } from "../state/bus.ts";

export interface FoldFacts { done: number; total: number; workers: number; jobs: number; files: number; added: number; removed: number }
const running = (list: readonly unknown[]): number => list.filter((r) => (r as { status?: unknown } | null)?.status === "running").length;

/** The counts the row shows, from the live state. Dropped tasks are not counted; workers and jobs only while running; no Git means no files. */
export function factsOf(s: Readonly<QbitState>): FoldFacts {
  const open = s.tasks.filter((x) => x.state !== "dropped");
  return { done: open.filter((x) => x.state === "done").length, total: open.length, workers: running(s.workers), jobs: running(s.jobs), files: s.changes?.files.length ?? 0, added: s.changes?.added ?? 0, removed: s.changes?.removed ?? 0 };
}

type Kind = "tasks" | "workers" | "jobs" | "files" | "hint";
type Form = "full" | "short" | "phone";
interface Values { done: string | number; total: string | number; w: string | number; j: string | number; files: string | number; added: string; removed: string; panelKey: string; workersWord: string; jobsWord: string; filesWord: string }
const KIND: Record<string, Kind> = { "§T": "tasks", "§W": "workers", "§J": "jobs", "§F": "files", "§P": "hint" };
const SEP = " · ";
/** A marker for every value, so the same form filled with them says which counter each segment belongs to. */
const MARKERS: Values = { done: "§T", total: "§T", w: "§W", j: "§J", files: "§F", added: "§F", removed: "§F", panelKey: "§P", workersWord: "§W", jobsWord: "§J", filesWord: "§F" };

function render(form: Form, v: Values): string {
  const { done, total, w, j, files, added, removed, panelKey, workersWord, jobsWord, filesWord } = v;
  if (form === "full") return t("fold.full", { done, total, w, j, files, added, removed, panelKey, workersWord, jobsWord, filesWord });
  if (form === "short") return t("fold.short", { done, total, w, j, files, added, removed, panelKey });
  return t("fold.phone", { done, total, w, j, files });
}

/** The segments of one catalog form: its text with the real numbers, and what each segment counts. */
function segments(form: Form, f: FoldFacts, panelKey: string): { text: string; kind: Kind }[] {
  const real: Values = {
    done: f.done, total: f.total, w: f.workers, j: f.jobs, files: f.files, added: `+${f.added}`, removed: `−${f.removed}`, panelKey,
    workersWord: plural(f.workers, { one: t("word.worker.one"), other: t("word.worker.other") }),
    jobsWord: plural(f.jobs, { one: t("word.job.one"), other: t("word.job.other") }),
    filesWord: plural(f.files, { one: t("word.file.one"), other: t("word.file.other") }),
  };
  const text = render(form, real).split(SEP), kinds = render(form, MARKERS).split(SEP);
  return text.map((s, i) => ({ text: s, kind: KIND[/§[TWJFP]/.exec(kinds[i] ?? "")?.[0] ?? ""] ?? "hint" }));
}

const counted = (f: FoldFacts): Record<Kind, boolean> => ({ tasks: f.total > 0, workers: f.workers > 0, jobs: f.jobs > 0, files: f.files > 0, hint: true });
const cells = (s: string): number => [...s].length;

/** The summary for a rule row slot of `max` cells on a terminal `width` columns wide; "" when there is nothing to count or nothing fits. */
export function foldRow(f: FoldFacts, { max, width, panelKey }: { max: number; width: number; panelKey: string }): string {
  const on = counted(f);
  if (!(on.tasks || on.workers || on.jobs || on.files)) return "";
  const build = (form: Form, hint: boolean): string => segments(form, f, panelKey).filter((s) => on[s.kind] && (hint || s.kind !== "hint")).map((s) => s.text).join(SEP);
  const forms: [Form, boolean][] = tierOf(width) === "phone" ? [["phone", false]] : [["full", true], ["full", false], ["short", true], ["short", false], ["phone", false]];
  for (const [form, hint] of forms) {
    const text = build(form, hint);
    if (cells(text) <= max) return text;
  }
  return "";
}
