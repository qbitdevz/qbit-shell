// The idle screen (unit d2, docs/build/phase6/unit-d-status.md): the banner, this project's recent sessions and the hint row, or the no-model card in place of the
// sessions, installed as Pi's header. It is zero rows once the session has a user message (design/system.md: never shown once a session has content; the first `message_end` of a user message ends it). The state
// "no model" is what the shell's state machine derived from Pi's own report (`ctx.model`, the `model_select` event); this unit never looks for a credential file.
// `tab` and `shift+tab` move the `▸` selection and `enter` on an empty draft resumes it, through the shell's own `/qbit:resume`, which accepts only a session file
// of this home (S7.19). Zero model-facing bytes.
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { matchesKey } from "@earendil-works/pi-tui";
import fs from "node:fs";
import { isAbsolute, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { t, when } from "../i18n/t.ts";
import type { Unit } from "../qbit-shell.ts";
import { ACCENT_PRIORITY } from "./accent.ts";
import { bannerLines } from "./banner.ts";
import { renderCard, type CardSpec } from "./card.ts";
import { listRecent, type Recent } from "./recent.ts";
import { cut, type Look } from "./status-bar.ts";
import { style } from "./style.ts";

export interface HeaderState {
  visible: boolean; noModel: boolean; recent: readonly Recent[]; selected: number;
  /** The shell's own version, or null when its package.json could not be read (then none is shown). */
  version: string | null;
  /** True while the wordmark owns the screen's one accent. */
  strong: boolean; now: Date; panelKey?: string;
}

/** The first-run card of the artboard (state 06): `--warn` edge, two ordered steps, 72 cells at most. */
export function noModelSpec(): CardSpec {
  const step = (n: string, text: string) => { const [cmd, ...rest] = text.split(" "); return { n, cmd, text: rest.join(" ") }; };
  return { kind: "warn", title: t("nomodel.title"), label: t("nomodel.label"), max: 72, rows: [{ text: t("nomodel.body") }, step("1", t("nomodel.step1")), step("2", t("nomodel.step2"))] };
}

const KEY = /^(\/|(?:alt|ctrl|shift)\+\S+)$/;
/** The key words of a hint in --accent, the rest in --muted. */
function hint(text: string, look: Look): string {
  const out: string[] = [];
  let run = "";
  const flush = (): void => { if (run) out.push(style("muted", run, look)); run = ""; };
  for (const part of text.split(/(\s+)/)) { if (KEY.test(part)) { flush(); out.push(style("accent", part, look)); } else run += part; }
  flush();
  return out.join("");
}

function recentRow(r: Recent, selected: boolean, room: number, now: Date, look: Look): string {
  const meta = `${when(r.modified, { now })}${room >= 70 && r.cost !== null ? `  $${r.cost.toFixed(2)}` : ""}`, size = [...meta].length, left = room - size - 1;
  if (left < 3) return style("muted", cut(meta, room), look);
  const title = cut(r.title, left - 2);
  return `${selected ? style("accent", "▸ ", { ...look, bold: true }) : "  "}${style(selected ? "text" : "muted", title, look)}${" ".repeat(room - 2 - [...title].length - size)}${style("muted", meta, look)}`;
}

/** The rows of the header for a screen `width` wide: the banner, then the sessions and the hint, or the no-model card. */
export function headerLines(s: HeaderState, width: number, look: Look): string[] {
  if (!s.visible || width < 34) return []; // under 34 columns the mark and its tagline do not fit; nothing is better than a row Pi would reject
  const pad = width < 60 ? 1 : 2, room = width - 2 * pad, ind = (l: string): string => " ".repeat(pad) + l;
  const lines = ["", "", ...bannerLines(room, s.version, look, s.strong).map(ind), ""];
  if (s.noModel) return [...lines, ...renderCard(noModelSpec(), room, look).map(ind)];
  if (s.recent.length) lines.push(ind(style("muted", t("recent"), { ...look, bold: true })), ...s.recent.map((r, k) => ind(recentRow(r, k === s.selected, room, s.now, look))));
  else lines.push(ind(style("muted", cut(t("recent.none"), room), look)));
  return [...lines, "", ind(hint(cut(t("hint.idle", { panelKey: s.panelKey ?? "alt+p" }), room), look))];
}

function shellVersion(): string | null {
  try { const v = JSON.parse(fs.readFileSync(fileURLToPath(new URL("../../package.json", import.meta.url)), "utf8")).version; return typeof v === "string" ? v : null; } catch { return null; }
}
/** The path as a session file inside `root` (the real path, so a link out is refused), or undefined. */
function sessionFile(root: string, path: string): string | undefined {
  if (!path.endsWith(".jsonl")) return undefined;
  try {
    const real = fs.realpathSync(path), rel = relative(fs.realpathSync(root), real);
    return rel && !rel.startsWith("..") && !isAbsolute(rel) && fs.statSync(real).isFile() ? real : undefined;
  } catch { return undefined; }
}

export const headerUnit: Unit = {
  name: "banner",
  register(pi, deps) {
    const s = { visible: false, recent: [] as Recent[], selected: 0 }, version = shellVersion(), sessions = join(deps.home, "sessions");
    let redraw = (): void => {};
    const noModel = (): boolean => deps.bus.get().phase === "nomodel";
    const hide = (): void => { if (!s.visible) return; Object.assign(s, { visible: false, recent: [], selected: 0 }); deps.accent.release("wordmark"); redraw(); };
    deps.bus.subscribe(() => redraw());

    // enter, tab and shift+tab belong to the idle screen only while it shows sessions and the draft is empty; Pi's arrow keys keep prompt recall
    deps.editorHooks.push({
      onKey(data, editor) {
        if (!s.visible || noModel() || !s.recent.length || editor.getText() !== "") return false;
        if (matchesKey(data, "enter")) { pi.sendUserMessage(`/qbit:resume ${s.recent[s.selected].path}`, { expandPromptTemplates: true }); return true; }
        const step = matchesKey(data, "tab") ? 1 : matchesKey(data, "shift+tab") ? -1 : 0;
        if (!step) return false;
        s.selected = (s.selected + step + s.recent.length) % s.recent.length;
        redraw();
        return true;
      },
    });

    pi.registerCommand("qbit:resume", {
      description: t("resume.desc"),
      handler: async (args: string, ctx: { ui: ExtensionContext["ui"]; switchSession(path: string): Promise<unknown> }) => {
        const path = args.trim();
        if (!sessionFile(sessions, path)) { ctx.ui.notify(t("resume.refused"), "warning"); return; }
        await ctx.switchSession(path);
      },
    });

    pi.on("session_start", (_event: unknown, ctx: ExtensionContext) => {
      if (ctx.mode !== "tui") return;
      const used = (ctx.sessionManager.getEntries() as { type?: string; message?: { role?: string } }[]).some((e) => e.type === "message" && e.message?.role === "user");
      Object.assign(s, { visible: !used, selected: 0, recent: [] });
      if (s.visible) {
        try { s.recent = listRecent(ctx.sessionManager.getSessionDir(), ctx.sessionManager.getSessionFile()); } catch { /* no list: the hint only */ }
        deps.accent.claim("wordmark", ACCENT_PRIORITY.wordmark);
      } else deps.accent.release("wordmark");
      ctx.ui.setHeader((tui) => {
        const mine = (): void => tui.requestRender();
        redraw = mine;
        const look = (): Look => ({ depth: deps.bus.get().depth, theme: deps.settings.current.theme, transparent: deps.settings.current.transparentChrome });
        return {
          render: (width: number) => headerLines({ ...s, noModel: noModel(), version, strong: deps.accent.isStrong("wordmark"), now: new Date(), panelKey: deps.chrome?.panelKey }, width, look()),
          invalidate() {},
          dispose() { if (redraw === mine) redraw = () => {}; },
        };
      });
    });
    // the first user message ends the idle screen. `message_end` and not `input`: the shell registers no input handler (a2's guard: nothing that could change what the model sees)
    pi.on("message_end", (event: { message?: { role?: string } }) => { if (event.message?.role === "user") hide(); });
    pi.on("session_shutdown", () => { redraw = () => {}; });
  },
};
