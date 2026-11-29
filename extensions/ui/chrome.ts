// The chrome unit (unit d1, docs/build/phase6/unit-d-status.md): three rows, always, from the bottom: the status bar (footer), the input row and the rule
// row (the editor), plus the terminal title. It reads Pi's events and publishes the derived state on the bus; every fact on screen has a named source and
// an absent one is not drawn: no dirty count until unit b1, no usage windows, no fold row until b1, no message count until unit j. Zero model-facing bytes.
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { tierOf, type Bus } from "../state/bus.ts";
import type { Unit } from "../qbit-shell.ts";
import { ACCENT_PRIORITY, type AccentArbiter } from "./accent.ts";
import { QbitEditor, type EditorView } from "./editor.ts";
import { defaultPanelKey, inputLayout, ruleRow } from "./rule-row.ts";
import { createMachine, createTitleWriter, titleOf, type Machine } from "./state-machine.ts";
import { statusRow, type Look } from "./status-bar.ts";
import type { ThemeName } from "./palette.ts";

/** The plain values the rows draw. Events fill them; later units fill the slots they own (`fold`, `rail`, `dirty`, `worker`). `null` means no source yet. */
export interface ChromeData {
  branch: string | null; model: string | null; effort: string | null; percent: number | null; cost: number | null; sessionName?: string | null;
  dirty: number | null; worker: boolean; rail: number; panelKey: string; fold?: (max: number, width: number) => string;
}
interface ChromeDeps { bus: Bus; accent: AccentArbiter; settings: { current: { theme: ThemeName; transparentChrome: boolean } } }

export function createChrome({ bus, accent, settings }: ChromeDeps, data: ChromeData, machine: Machine) {
  const builds = { rule: 0, status: 0 };
  const memo = new Map<string, { key: string; line: string }>();
  const look = (): Look => ({ depth: bus.get().depth, theme: settings.current.theme, transparent: settings.current.transparentChrome });
  const cached = (kind: "rule" | "status", width: number, key: unknown[], build: () => string): string => {
    const id = `${kind}${width}`, k = JSON.stringify(key), hit = memo.get(id);
    if (hit?.key === k) return hit.line;
    builds[kind]++;
    const line = build();
    memo.set(id, { key: k, line });
    return line;
  };
  // only working asks for the live accent; a card (priority 30) outranks it, and leaving working lets go at once
  const sync = (phase: string): void => { if (phase === "working") accent.claim("liveRule", ACCENT_PRIORITY.liveRule); else accent.release("liveRule"); };
  sync(bus.get().phase);
  bus.subscribe((s) => sync(s.phase));
  const rail = (width: number): number => (tierOf(width) === "wide" ? data.rail : 0);

  const ruleLine = (width: number): string => {
    const v = machine.view(), strong = accent.isStrong("liveRule");
    return cached("rule", width, [bus.revision(), v.phase, Math.floor(v.elapsedMs / 1000), v.frame, data.worker, data.panelKey, rail(width), strong, data.fold?.(width, width) ?? ""], () =>
      ruleRow({ phase: v.phase, elapsedMs: v.elapsedMs, frame: v.frame, worker: data.worker, fold: data.fold, panelKey: data.panelKey, rail: rail(width), strong }, width, look()));
  };
  const statusLine = (width: number): string => {
    const input = { branch: data.branch, dirty: rail(width) ? null : data.dirty, mode: bus.get().mode, model: data.model, effort: data.effort, percent: data.percent, cost: data.cost };
    return cached("status", width, [bus.revision(), input], () => statusRow(input, width, look()));
  };
  const view: EditorView = { rule: ruleLine, layout: (width) => inputLayout({ phase: machine.view().phase, worker: data.worker, rail: rail(width) }, width, look()) };
  return { ruleLine, statusLine, view, builds };
}

type Entry = { type?: string; message?: { role?: string; usage?: { cost?: { total?: number } } } };
/** The dollars an assistant message cost, or null when it carries no cost (subscription logins record 0, which is a number and is shown). */
const costOf = (m: Entry["message"]): number | null => (m?.role === "assistant" && typeof m.usage?.cost?.total === "number" ? m.usage.cost.total : null);

export const chromeUnit: Unit = {
  name: "chrome",
  register(pi, deps) {
    const data: ChromeData = { branch: null, model: null, effort: null, percent: null, cost: null, dirty: null, worker: false, rail: 0, panelKey: defaultPanelKey(deps.env, process.platform) };
    deps.chrome = data;
    let redraw = (): void => {}, setTitle: ((title: string) => void) | undefined;
    const machine = createMachine({ bus: deps.bus, env: deps.env, onTick: () => redraw() });
    const chrome = createChrome(deps, data, machine);
    const title = createTitleWriter({ set: (s) => setTitle?.(s) });
    deps.bus.subscribe((s) => { title.update(titleOf(s.phase, data.sessionName)); redraw(); });

    const refresh = (ctx: ExtensionContext): void => {
      if (ctx.mode !== "tui") return;
      const usage = ctx.getContextUsage();
      Object.assign(data, { model: ctx.model?.id ?? null, effort: pi.getThinkingLevel(), percent: typeof usage?.percent === "number" ? usage.percent : null, sessionName: pi.getSessionName() ?? null });
      redraw();
    };
    pi.on("session_start", (_event: unknown, ctx: ExtensionContext) => {
      if (ctx.mode !== "tui") return;
      machine.sessionStart({ hasModel: !!ctx.model });
      let sum: number | null = null;
      for (const entry of ctx.sessionManager.getEntries() as Entry[]) { const c = entry.type === "message" ? costOf(entry.message) : null; if (c !== null) sum = (sum ?? 0) + c; }
      data.cost = sum;
      refresh(ctx);
      setTitle = (s) => ctx.ui.setTitle(s);
      title.update(titleOf(machine.view().phase, data.sessionName));
      ctx.ui.setWorkingVisible(false); // the rule row says it; Pi's own working row would say it twice
      ctx.ui.setFooter((tui, _theme, footerData) => {
        data.branch = footerData.getGitBranch();
        const off = footerData.onBranchChange(() => { data.branch = footerData.getGitBranch(); tui.requestRender(); });
        redraw = () => tui.requestRender();
        return { render: (width: number) => [chrome.statusLine(width)], invalidate() {}, dispose: () => { off(); redraw = () => {}; } };
      });
      // the rule row lives in the editor; with another extension's editor installed, or Pi's editor drifting (G4), it is a widget above it
      let widgetUp = false;
      const asWidget = (): void => {
        if (widgetUp) return;
        widgetUp = true;
        ctx.ui.setWidget("qbit-rule", () => ({ render: (width: number) => [chrome.ruleLine(width)], invalidate() {} }), { placement: "aboveEditor" });
      };
      if (ctx.ui.getEditorComponent()) asWidget();
      else ctx.ui.setEditorComponent((tui, theme, keybindings) => {
        const editor = new QbitEditor(tui, theme, keybindings, chrome.view, asWidget);
        for (const hook of deps.editorHooks) editor.addHook(hook); // history, Vim and the idle screen's resume keys
        return editor;
      });
    });
    pi.on("agent_start", () => { machine.agentStart(); });
    pi.on("agent_end", (_event: unknown, ctx: ExtensionContext) => { machine.agentEnd(); refresh(ctx); });
    pi.on("agent_settled", (event: { aborted: boolean }) => { machine.agentSettled(!!event.aborted); });
    pi.on("message_end", (event: { message: Entry["message"] & { stopReason?: string } }, ctx: ExtensionContext) => {
      machine.messageEnd(event.message ?? {});
      const c = costOf(event.message);
      if (c !== null) data.cost = (data.cost ?? 0) + c;
      refresh(ctx);
    });
    pi.on("ui_prompt_start", (event: { kind: string }) => { machine.promptStart(event.kind); });
    pi.on("ui_prompt_end", (event: { kind: string }) => { machine.promptEnd(event.kind); });
    pi.on("model_select", (event: { model?: unknown }, ctx: ExtensionContext) => { machine.modelChanged(!!event.model); refresh(ctx); });
    pi.on("thinking_level_select", (_event: unknown, ctx: ExtensionContext) => { refresh(ctx); });
    pi.on("session_shutdown", () => { machine.dispose(); title.dispose(); redraw = () => {}; });
  },
};
