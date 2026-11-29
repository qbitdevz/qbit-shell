// The panel (unit b1, docs/build/phase6/unit-b-rail.md): the rail's rows in one overlay, opened with the panel key where the rail is not drawn (and the permanent
// fallback when Pi's layout drifts). It draws exactly what the rail draws at its own width, adds a selection (`▸`, up and down) and, on a changed file, `enter`
// shows that file's diff in a second overlay: `git diff HEAD -- <path>`, read-only, capped at 200 KB and 4,000 lines. File text reaches the screen only
// after its control characters are removed. Part b2 adds the worker view; this file holds the two components and the diff read, the overlays are opened by rail-unit.ts.
import { matchesKey, type Component } from "@earendil-works/pi-tui";
import { t } from "../i18n/t.ts";
import type { Bus } from "../state/bus.ts";
import { runGit, type GitRun } from "../state/changes.ts";
import { plain } from "../state/tasks.ts";
import { paintRow, railIds, renderRail } from "./rail.ts";
import type { RailRow, Seg } from "./rail-sections.ts";
import type { Look } from "./status-bar.ts";

export interface Keys { matches(data: string, id: string): boolean }
type Live = Component & { handleInput(data: string): void; dispose(): void };

export function createPanel({ bus, look, width, height, panelKey, keys, done, openDiff, requestRender }: {
  bus: Bus; look: () => Look; width: number; height: () => number; panelKey: string; keys: Keys; done(): void; openDiff(path: string): void; requestRender(): void;
}): Live & { selected(): string | undefined } {
  let selected: string | undefined;
  const region = (): number => Math.max(1, height() - 1);
  const ids = (): string[] => railIds(bus.get(), region());
  const off = bus.subscribe(() => { if (selected && !ids().includes(selected)) selected = undefined; requestRender(); });
  const move = (by: number): void => {
    const list = ids(), at = selected ? list.indexOf(selected) : -1;
    if (list.length) selected = list[Math.max(0, Math.min(list.length - 1, at + by))];
    requestRender();
  };
  return {
    selected: () => selected,
    render(w) {
      const l = look(), rows = renderRail(bus.get(), { height: region(), look: l, width: w, selected });
      return [...rows, paintRow({ left: [{ text: t("panel.keys"), role: "muted" }] }, l, w)];
    },
    handleInput(data) {
      if (matchesKey(data, panelKey) || keys.matches(data, "tui.select.cancel")) return done();
      if (keys.matches(data, "tui.select.up")) return move(-1);
      if (keys.matches(data, "tui.select.down")) return move(1);
      if (keys.matches(data, "tui.select.confirm") && selected?.startsWith("file:")) openDiff(selected.slice("file:".length));
    },
    invalidate() {},
    dispose: off,
  };
}

export type DiffResult = { kind: "ok"; lines: string[] } | { kind: "large" } | { kind: "empty" } | { kind: "failed" };
export const DIFF_CAPS = { bytes: 200 * 1024, lines: 4000 } as const;

/** `git diff HEAD -- <path>` for one file, no color and no external diff program; "--" keeps a path that starts with "-" a path. */
export async function readDiff(cwd: string, path: string, run: GitRun = runGit): Promise<DiffResult> {
  const r = await run(cwd, ["diff", "--no-color", "--no-ext-diff", "HEAD", "--", path]);
  if (r.truncated || Buffer.byteLength(r.stdout) > DIFF_CAPS.bytes) return { kind: "large" };
  if (r.timedOut || r.unavailable || r.code !== 0) return { kind: "failed" };
  const lines = r.stdout.split("\n");
  if (lines.at(-1) === "") lines.pop();
  if (!lines.length) return { kind: "empty" };
  return lines.length > DIFF_CAPS.lines ? { kind: "large" } : { kind: "ok", lines: lines.map(plain) };
}

export function createDiffView({ title, result, height, look, keys, done, requestRender }: { title: string; result: DiffResult; height: () => number; look: () => Look; keys: Keys; done(): void; requestRender(): void }): Live {
  let top = 0;
  const body = (): RailRow[] => {
    if (result.kind === "ok") return result.lines.map((line) => ({ left: [{ text: line, role: (line.startsWith("+") && !line.startsWith("+++") ? "ok" : line.startsWith("-") && !line.startsWith("---") ? "err" : line.startsWith("@@") ? "muted" : "text") as Seg["role"] }] }));
    const words = result.kind === "large" ? t("panel.diff.large") : result.kind === "empty" ? t("panel.diff.empty") : t("panel.diff.failed");
    return [{ left: [{ text: words, role: "muted" }] }];
  };
  return {
    render(w) {
      const l = look(), rows = body(), room = Math.max(1, height() - 2);
      top = Math.max(0, Math.min(top, rows.length - room));
      const shown = rows.slice(top, top + room);
      const lines = [paintRow({ left: [{ text: title, role: "text", bold: true, cut: "start" }] }, l, w), ...shown.map((row) => paintRow(row, l, w))];
      while (lines.length < height() - 1) lines.push(paintRow(undefined, l, w));
      return [...lines, paintRow({ left: [{ text: t("panel.diff.keys"), role: "muted" }] }, l, w)];
    },
    handleInput(data) {
      if (keys.matches(data, "tui.select.cancel")) return done();
      if (keys.matches(data, "tui.select.up")) top = Math.max(0, top - 1);
      else if (keys.matches(data, "tui.select.down")) top++;
      else return;
      requestRender();
    },
    invalidate() {},
    dispose() {},
  };
}
