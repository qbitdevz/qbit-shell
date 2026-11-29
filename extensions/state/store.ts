// The shell's own settings, <home>/qbit-shell.json (unit a2, decisions S7.10). Pi's settings.json is never read for these and never written.
// The schema marker and the write-temp-then-rename-with-0600 pattern are adapted from gentle-shell's lib/permission-mode-policy.ts
// (MIT, see THIRD_PARTY_NOTICES.md); nothing is pasted. Reads never throw: a bad file gives defaults plus one warning, and is
// left alone until the user changes a setting (the old bytes are snapshotted first with bin/backup.mjs).
import { randomUUID } from "node:crypto";
import * as nodeFs from "node:fs";
import { join } from "node:path";
import { createBackup } from "../../bin/backup.mjs";
import { tk, type Msg } from "../i18n/t.ts";

export const SCHEMA = "qbit-shell.settings/v1";
export interface Settings {
  language: "es" | "en"; theme: "dark" | "light"; transparentChrome: boolean; rail: "auto" | "off";
  /** YOLO lasts one session and is never saved (S7.9), so it is not a stored value. */
  permissionMode: "normal" | "auto"; vim: boolean; history: boolean;
}
export const DEFAULTS: Readonly<Settings> = Object.freeze({ language: "es", theme: "dark", transparentChrome: false, rail: "auto", permissionMode: "normal", vim: false, history: true });

const ALLOWED: { [K in keyof Settings]: readonly Settings[K][] } = {
  language: ["es", "en"], theme: ["dark", "light"], transparentChrome: [true, false], rail: ["auto", "off"], permissionMode: ["normal", "auto"], vim: [true, false], history: [true, false],
};
const KEYS = Object.keys(ALLOWED) as (keyof Settings)[];
const valid = (key: string, value: unknown): boolean => (ALLOWED as Record<string, readonly unknown[]>)[key]?.includes(value) ?? false;

export const settingsPath = (home: string): string => join(home, "qbit-shell.json");

/** `warn` is a catalog message (key and params), shown with tm() in the active language. */
export function loadSettings(home: string, fs: typeof nodeFs = nodeFs): { settings: Settings; warn?: Msg } {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(settingsPath(home), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { settings: { ...DEFAULTS } };
    return { settings: { ...DEFAULTS }, warn: error instanceof SyntaxError ? { key: tk("settings.warn.notJson") } : { key: tk("settings.warn.unreadable"), params: { why: (error as Error).message } } };
  }
  const file = raw as Record<string, unknown> | null;
  if (typeof file !== "object" || file === null || Array.isArray(file) || file.schema !== SCHEMA) {
    return { settings: { ...DEFAULTS }, warn: { key: tk("settings.warn.schema"), params: { schema: SCHEMA } } };
  }
  const settings: Record<string, unknown> = { ...DEFAULTS };
  const ignored: string[] = [];
  for (const key of KEYS) {
    if (!(key in file)) continue;
    if (valid(key, file[key])) settings[key] = file[key];
    else ignored.push(key);
  }
  return { settings: settings as unknown as Settings, ...(ignored.length ? { warn: { key: tk("settings.warn.ignored"), params: { keys: ignored.join(", ") } } } : {}) };
}

export interface SaveOptions {
  fs?: typeof nodeFs;
  /** Snapshot `file` before it is replaced; returns { error } when it could not. Default: bin/backup.mjs. */
  backup?: (home: string, file: string) => { error?: string };
}

const snapshot = (home: string, file: string): { error?: string } => {
  try {
    createBackup({ home, paths: [file], reason: "before qbit-shell.json change" });
    return {};
  } catch (error) {
    return { error: (error as Error).message };
  }
};

/** Validate `patch`, snapshot the current file, then replace it atomically. Never throws. */
export function saveSettings(home: string, patch: Record<string, unknown>, { fs = nodeFs, backup = snapshot }: SaveOptions = {}): { ok: true; settings: Settings } | { ok: false; error: string } {
  for (const [key, value] of Object.entries(patch)) {
    if (!(KEYS as string[]).includes(key)) return { ok: false, error: `unknown setting "${key}"` };
    if (!valid(key, value)) return { ok: false, error: `setting "${key}" cannot be ${JSON.stringify(value)}; allowed: ${ALLOWED[key as keyof Settings].join(", ")}` };
  }
  const settings = { ...loadSettings(home, fs).settings, ...patch } as Settings;
  const file = settingsPath(home);
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    const snap = backup(home, file);
    if (snap.error) return { ok: false, error: `no snapshot, nothing written: ${snap.error}` };
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(temp, `${JSON.stringify({ schema: SCHEMA, ...settings }, null, 2)}\n`, { flag: "wx", mode: 0o600 });
    fs.renameSync(temp, file);
    return { ok: true, settings };
  } catch (error) {
    try { fs.rmSync(temp, { force: true }); } catch { /* the temp name is unique; a leftover is harmless */ }
    return { ok: false, error: (error as Error).message };
  }
}
