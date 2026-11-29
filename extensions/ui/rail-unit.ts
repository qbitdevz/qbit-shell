// Unit b1 (docs/build/phase6/unit-b-rail.md): the rail, the fold row, the panel, and the sources of tasks and changes that feed them. It connects what the other
// files build: each source refreshes on its own events (a render never starts a read), the host runs on every render of a zero-height widget, the chrome gets
// the fold row, the rail width and the dirty count, and the panel key toggles the rail at wide or opens the panel. Nothing here writes a user file; the one
// setting it saves is `rail` in <home>/qbit-shell.json. Without a full-screen UI (print, JSON, RPC) it does nothing. Zero model-facing bytes.
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { Component } from "@earendil-works/pi-tui";
import * as nodeFs from "node:fs";
import { t } from "../i18n/t.ts";
import { tierOf } from "../state/bus.ts";
import { createChangesSource, type GitRun } from "../state/changes.ts";
import { createTasksSource } from "../state/tasks.ts";
import type { Unit } from "../qbit-shell.ts";
import { factsOf, foldRow } from "./fold.ts";
import { createDiffView, createPanel, readDiff, type Keys } from "./panel.ts";
import { createRailView, RAIL_WIDTH } from "./rail.ts";
import { createRailHost, RAIL_COLUMNS, type HostTui } from "./rail-host.ts";
import { defaultPanelKey } from "./rule-row.ts";
import type { Look } from "./status-bar.ts";

type Tool = { toolCallId?: string; toolName?: string; args?: { path?: unknown }; result?: { details?: { declaration?: { taskFile?: unknown } } } };
export interface RailUnitOptions { run?: GitRun; now?: () => number; schedule?: (fn: () => void, ms: number) => () => void; io?: typeof nodeFs }

export function createRailUnit(o: RailUnitOptions = {}): Unit {
  return {
    name: "rail",
    register(pi, deps) {
      const data = deps.chrome, panelKey = data?.panelKey ?? defaultPanelKey(deps.env, process.platform);
      let cwd = process.cwd(), tui: HostTui | undefined, live = false;
      const paths = new Map<string, unknown>(); // the path a write or edit was started with, by call id: the end event does not carry the arguments
      const rows = (): number => tui?.terminal.rows ?? 36;
      const look = (): Look => ({ depth: deps.bus.get().depth, theme: deps.settings.current.theme, transparent: deps.settings.current.transparentChrome });
      const tasks = createTasksSource({ bus: deps.bus, cwd: () => cwd, io: o.io });
      const changes = createChangesSource({ bus: deps.bus, cwd: () => cwd, run: o.run, now: o.now, schedule: o.schedule });
      // the rail covers the transcript region: the terminal rows less the three chrome rows (rule, input, status)
      const view = createRailView({ bus: deps.bus, look, height: () => Math.max(1, rows() - 3), rows });
      const rail: Component = { render: (width) => view.render(width), invalidate() {} };
      const host = createRailHost({ rail, onChange: (mounted) => { if (data) data.rail = mounted ? RAIL_WIDTH : 0; tui?.requestRender?.(); } });
      deps.rail = { status: host.status };

      const folds = new Map<string, string>(); // the rule row asks at every frame; the answer only changes with the state
      let foldRevision = -1;
      if (data) data.fold = (max, width) => {
        if (foldRevision !== deps.bus.revision()) { folds.clear(); foldRevision = deps.bus.revision(); }
        const key = `${max}|${width}`;
        let text = folds.get(key);
        if (text === undefined) { text = foldRow(factsOf(deps.bus.get()), { max, width, panelKey }); if (folds.size > 64) folds.clear(); folds.set(key, text); }
        return text;
      };
      deps.bus.subscribe((s) => { if (data) data.dirty = s.changes ? s.changes.files.length : null; });
      deps.editorHooks.push({ onKey() { changes.noteKey(); return false; } }); // a refresh waits while the user types

      pi.on("session_start", (_event: unknown, ctx: ExtensionContext) => {
        if (ctx.mode !== "tui") return;
        live = true; cwd = ctx.cwd ?? process.cwd();
        tasks.reset(ctx.sessionManager.getEntries()); tasks.refresh(); changes.request();
        ctx.ui.setWidget("qbit-rail-host", (t0) => { tui = t0 as unknown as HostTui; return { render: () => { host.sync(t0 as unknown as HostTui, deps.settings.current.rail !== "off"); return []; }, invalidate() {} }; }, { placement: "belowEditor" });
      });
      // Observe-only events: a tool_result handler can rewrite what the model sees (the shell registers none, see skeleton.test.mjs), so the end of each tool run is the trigger.
      pi.on("tool_execution_start", (event: Tool) => {
        if (!live || (event.toolName !== "write" && event.toolName !== "edit") || !event.toolCallId) return;
        if (paths.size >= 64) paths.clear();
        paths.set(event.toolCallId, event.args?.path);
      });
      pi.on("tool_execution_end", (event: Tool) => {
        if (!live) return;
        const path = event.toolCallId ? paths.get(event.toolCallId) : undefined;
        if (event.toolCallId) paths.delete(event.toolCallId);
        if (event.toolName === "qbit_declare") { tasks.declare(event.result?.details?.declaration?.taskFile as string | undefined); tasks.refresh(); }
        else if ((event.toolName === "write" || event.toolName === "edit") && tasks.owns(path)) tasks.refresh();
        if (event.toolName === "write" || event.toolName === "edit" || event.toolName === "bash") changes.request();
      });
      pi.on("agent_end", () => { if (live) tasks.refresh(); });
      pi.on("agent_settled", () => { if (live) changes.request(); });
      pi.on("session_shutdown", () => { live = false; changes.close(); if (tui) host.sync(tui, false); });

      const overlay = (ctx: ExtensionContext, make: Parameters<ExtensionContext["ui"]["custom"]>[0], width: number | `${number}%`, anchor: "top-right" | "top-left") =>
        ctx.ui.custom<void>(make, { overlay: true, overlayOptions: () => ({ width, anchor, maxHeight: rows() - 3, margin: { bottom: 3 } }) });
      async function showDiff(ctx: ExtensionContext, path: string): Promise<void> {
        const result = await readDiff(cwd, path, o.run);
        await overlay(ctx, (t0, _theme, keys, done) => createDiffView({ title: path, result, height: () => rows() - 3, look, keys: keys as Keys, done: () => done(), requestRender: () => t0.requestRender() }), "100%", "top-left");
      }
      async function openPanel(ctx: ExtensionContext, columns: number): Promise<void> {
        const phone = tierOf(columns) === "phone", width = phone ? columns : RAIL_WIDTH;
        await overlay(ctx, (t0, _theme, keys, done) => createPanel({
          bus: deps.bus, look, width, height: () => rows() - 3, panelKey, keys: keys as Keys, done: () => done(),
          openDiff: (path) => { showDiff(ctx, path).catch((error) => ctx.ui.notify(t("shell.unitFailed", { unit: "panel", why: (error as Error).message }), "warning")); },
          requestRender: () => t0.requestRender(),
        }), phone ? "100%" : RAIL_WIDTH, "top-right");
      }
      pi.registerShortcut(panelKey as never, {
        description: t("panel.desc"),
        handler: async (ctx: ExtensionContext) => {
          if (ctx.mode !== "tui") return;
          const columns = tui?.terminal.columns ?? process.stdout.columns ?? 80;
          if (tui && tui.mode === "fullscreen" && columns >= RAIL_COLUMNS && host.status().state !== "unavailable") { // the rail is a toggle where it fits
            const saved = deps.settings.save({ rail: deps.settings.current.rail === "off" ? "auto" : "off" });
            if (!saved.ok) ctx.ui.notify(t("shell.unitFailed", { unit: "rail", why: saved.error }), "warning");
            tui.requestRender?.();
            return;
          }
          await openPanel(ctx, columns);
        },
      });
    },
  };
}

export const railUnit: Unit = createRailUnit();
