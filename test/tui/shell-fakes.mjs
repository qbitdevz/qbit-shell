// Shared by the unit d2 tests: a stand-in for Pi's ExtensionAPI and context, session files on disk, and the artboard's card specs.
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { t } from "../../extensions/i18n/t.ts";
import { createBus } from "../../extensions/state/bus.ts";
import { createAccent } from "../../extensions/ui/accent.ts";

export function fakePi() {
  const handlers = {}, commands = {}, sent = [];
  const pi = { on: (e, fn) => (handlers[e] ??= []).push(fn), registerCommand: (n, o) => (commands[n] = o), sendUserMessage: (...a) => sent.push(a), getSettings: () => ({}), getThinkingLevel: () => "off", getSessionName: () => undefined };
  const fire = async (event, payload, ctx) => { for (const fn of handlers[event] ?? []) await fn(payload, ctx); };
  return { pi, handlers, commands, sent, fire };
}
export function fakeCtx({ model = { id: "m" }, entries = [], dir, file } = {}) {
  const calls = { header: undefined, notify: [], switched: [] };
  const ctx = {
    hasUI: true, mode: "tui", model,
    sessionManager: { getEntries: () => entries, getSessionDir: () => dir, getSessionFile: () => file },
    switchSession: async (p) => (calls.switched.push(p), { cancelled: false }),
    ui: { setHeader: (f) => (calls.header = f), notify: (m, l) => calls.notify.push([m, l]) },
  };
  return { ctx, calls };
}
export const unitDeps = (home, over = {}) => ({ home, env: {}, bus: createBus({ depth: "truecolor", language: "en" }), accent: createAccent(), settings: { current: { theme: "dark", transparentChrome: false } }, editorHooks: [], ...over });
/** The header component the unit installed, rendered through the factory Pi would call. */
export const headerOf = (calls) => calls.header({ requestRender() {} }, {});

export const tmp = (name = "d2") => mkdtempSync(join(tmpdir(), `qbit-shell-${name}-`));
/** A session file: one JSON object per line (a string is written as is, for malformed lines). `at` sets the modification time. */
export function writeSession(dir, name, lines, at = new Date()) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, name);
  writeFileSync(file, lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n") + "\n");
  utimesSync(file, at, at);
  return file;
}
export const HEADER = { type: "session", version: 3, id: "s1", timestamp: "2026-11-27T18:00:00.000Z", cwd: "/p" };
export const user = (text) => ({ type: "message", id: "u", message: { role: "user", content: text } });
export const assistant = (cost) => ({ type: "message", id: "a", message: { role: "assistant", content: [{ type: "text", text: "ok" }], usage: cost === undefined ? undefined : { cost: { total: cost } } } });

/** The artboard's ask and error cards, in English from the catalog. */
export const askSpec = (phone) => ({
  kind: "ask", title: t("card.title.asks"), label: phone ? t("card.mode", { mode: t("mode.normal") }) : t("card.note.normal"), sprite: true,
  rows: [
    { verb: t("card.row.run"), text: "git push origin feat/update-notice", bold: true },
    { verb: t("card.row.why"), text: "Tests pass locally. CI runs on Linux, macOS and Windows." },
    { verb: t("card.row.goes"), text: "origin, github.com/qbitdev/qbit-shell" },
    { verb: t("card.row.size"), text: "3 commits · 4 files · +67 −4" },
  ],
  chips: [{ key: "y", label: t("card.key.y"), primary: true }, { key: "s", label: t("card.key.s") }, { key: "n", label: t("card.key.n") }, { key: "tab", label: t("card.key.tab") }],
});
export const errorSpec = () => ({
  kind: "err", title: t("card.error.title.login"), label: t("card.label.provider"),
  rows: [{ text: t("card.error.login", { model: "claude-sonnet-5-5", files: 4, done: 2, total: 5 }) }],
  chips: [{ key: "l", label: t("card.key.login"), primary: true }, { key: "r", label: t("card.key.retry") }, { key: "m", label: t("card.key.model") }],
});
