// First-run setup of the qbit-shell home. Checks prerequisites, records that it ran. There is no personal-rules import
// (D49 point 5). Probes are injected so unit tests never depend on the machine. Installs nothing; writes only in the home.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { CREDENTIAL_NAME, createBackup } from "./backup.mjs";
import { piEnv } from "./launch.mjs";

/** The Pi version qbit-shell is pinned to and tested with. Another bundled version only warns. */
export const TESTED_PI = ["1.6.0"];
/** Pi 1.7.0 declares node >=22.19.0 (npm registry, checked 2026-11-28); Pi 1.6.0 is run on the same floor. */
export const MIN_NODE = [22, 19, 0];
/** The record in the home that says setup ran. */
export const MARKER = "qbit-setup.json";

const isFileSync = (p) => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
};

/** First match of `name` on PATH (a path with a separator is checked as given); on win32 with PATHEXT. */
export function findOnPath(name, { env = process.env, platform = process.platform, isFile = isFileSync } = {}) {
  const win = platform === "win32";
  const exts = win ? ["", ...(env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";").filter(Boolean)] : [""];
  if (/[\\/]/.test(name)) return exts.map((e) => name + e).find((p) => isFile(p));
  const path = env.PATH ?? env.Path ?? "";
  for (const dir of path.split(win ? ";" : delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const file = join(dir, name + ext);
      if (isFile(file)) return file;
    }
  }
  return undefined;
}

export function parseVersion(text) {
  return typeof text === "string" ? /\d+\.\d+\.\d+/.exec(text)?.[0] : undefined;
}

/** True when `version` ("22.19.1") is at least `min` ([22, 19, 0]). */
export function nodeAtLeast(version, min = MIN_NODE) {
  const parts = String(version).split(".").map((n) => Number.parseInt(n, 10));
  for (let i = 0; i < min.length; i++) {
    const a = Number.isFinite(parts[i]) ? parts[i] : 0;
    if (a !== min[i]) return a > min[i];
  }
  return true;
}

/**
 * `node <bundled pi cli> --version`, with Pi pointed at the qbit-shell home and kept offline. The command is the
 * running node itself: no PATH lookup, no shell. Undefined when it cannot be read.
 */
export function probePiVersion({ env, home, piCli }) {
  try {
    const r = spawnSync(process.execPath, [piCli, "--version"], {
      env: { ...piEnv(env, home), PI_OFFLINE: "1" },
      encoding: "utf8",
      timeout: 20_000,
      shell: false,
    });
    return parseVersion(`${r.stdout ?? ""} ${r.stderr ?? ""}`);
  } catch {
    return undefined;
  }
}

/** True when the only argument is `setup` or `--setup`. */
export function isSetupCommand(argv) {
  return argv.length === 1 && (argv[0] === "setup" || argv[0] === "--setup");
}

/** True for `--version`, `-v` or `version` as the only argument. */
export function isVersionCommand(argv) {
  return argv.length === 1 && (argv[0] === "--version" || argv[0] === "-v" || argv[0] === "version");
}

/** A credential file this small is an empty object (`{}`, with or without whitespace), not a sign-in. */
const EMPTY_CREDENTIAL_BYTES = 4;

/**
 * Has a model been configured? A hint for one line of text, never a gate: Pi owns login and credentials. Decided without
 * opening any credential file (owner rule: qbit never reads, copies or prints them): the credential file counts when a stat
 * says it is a file larger than an empty object; `models.json` counts when it exists; or an `*_API_KEY` variable is set.
 * `stat` is injected for tests; it must be a stat, never an open.
 */
export function modelConfigured({ home, env, stat = statSync }) {
  const exists = (name, minBytes) => {
    try {
      const s = stat(join(home, name));
      return s.isFile() && s.size > minBytes;
    } catch {
      return false;
    }
  };
  if (exists(CREDENTIAL_NAME, EMPTY_CREDENTIAL_BYTES)) return true;
  if (exists("models.json", -1)) return true;
  return Object.entries(env).some(([k, v]) => /_API_KEY$/.test(k) && v);
}

/**
 * Check the prerequisites. `find(name)` returns a path or undefined; `piVersion()` the version the bundled Pi reports or
 * undefined; `pi` and `qbitAi` are what resolve.mjs found (or `{ error }` when it could not).
 * Items: { id, required, status: "ok" | "warn" | "missing", text }. `ok` is false only when a required item is missing.
 */
export function checkPrerequisites({ nodeVersion, find, piVersion, pi, qbitAi, modelReady }) {
  const items = [];
  if (pi.error) {
    items.push({ id: "pi", required: true, status: "missing", text: pi.error });
  } else {
    const v = piVersion();
    if (!v) items.push({ id: "pi", required: true, status: "missing", text: `pi ${pi.version} (bundled) did not start; reinstall qbit-shell` });
    else if (!TESTED_PI.includes(v)) items.push({ id: "pi", required: true, status: "warn", version: v, text: `pi ${v} (bundled) is not one of the tested versions (${TESTED_PI.join(", ")}); going on` });
    else items.push({ id: "pi", required: true, status: "ok", version: v, text: `pi ${v} (bundled, tested)` });
  }
  items.push(
    qbitAi.error
      ? { id: "qbit-ai", required: true, status: "missing", text: qbitAi.error }
      : { id: "qbit-ai", required: true, status: "ok", version: qbitAi.version, text: `qbit-ai ${qbitAi.version} (pinned core)` },
  );
  items.push(
    nodeAtLeast(nodeVersion)
      ? { id: "node", required: true, status: "ok", text: `node ${nodeVersion}` }
      : { id: "node", required: true, status: "warn", text: `node ${nodeVersion}; qbit-shell expects ${MIN_NODE.join(".")} or newer` },
  );
  items.push(
    find("git")
      ? { id: "git", required: true, status: "ok", text: "git" }
      : { id: "git", required: true, status: "missing", text: "git not found on PATH; the project workflow needs it" },
  );
  items.push(
    find("qbit-vault")
      ? { id: "qbit-vault", required: false, status: "ok", text: "qbit-vault: the credential guard points to it" }
      : { id: "qbit-vault", required: false, status: "missing", text: "qbit-vault: not found; without it the credential guard only blocks" },
  );
  items.push(
    modelReady
      ? { id: "model", required: false, status: "ok", text: "model: configured" }
      : { id: "model", required: false, status: "missing", text: "model: none yet; start `qbit` and run /login" },
  );
  return { items, ok: items.every((i) => !(i.required && i.status === "missing")) };
}

function readMarker(home) {
  try {
    const m = JSON.parse(readFileSync(join(home, MARKER), "utf8"));
    return m && typeof m === "object" && typeof m.version === "string" ? m : undefined;
  } catch {
    return undefined;
  }
}

const TAG = { ok: "ok     ", warn: "warn   ", missing: "missing" };

/**
 * First-run setup, or the explicit one with `force`. Creates the home, reports the checks and records the run. Without a
 * record and without `force` it does nothing and returns `{ ran: false, lines: [] }`.
 */
export function runSetup({ env, home, version, nodeVersion, find, piVersion, pi, qbitAi, now = () => new Date(), force = false }) {
  mkdirSync(home, { recursive: true });
  if (!force && readMarker(home)) return { ran: false, ok: true, lines: [], items: [] };

  const { items, ok } = checkPrerequisites({ nodeVersion, find, piVersion, pi, qbitAi, modelReady: modelConfigured({ home, env }) });
  const lines = [`qbit-shell ${version} setup, home ${home}`];
  for (const i of items) lines.push(`  ${TAG[i.status]} ${i.text}`);
  const piItem = items.find((i) => i.id === "pi");
  if (piItem.status !== "missing") {
    try {
      // The record is rewritten by every explicit run: keep the previous one first. A failed snapshot is said, never fatal.
      try {
        createBackup({ home, paths: [join(home, MARKER)], reason: "qbit setup", now });
      } catch (error) {
        lines.push(`  qbit-shell: could not back up the previous setup record (${error?.message ?? error})`);
      }
      writeFileSync(
        join(home, MARKER),
        JSON.stringify({ version, node: nodeVersion, pi: piItem.version ?? null, qbitAi: qbitAi.version ?? null, at: now().toISOString() }, null, 2) + "\n",
      );
    } catch (error) {
      lines.push(`  qbit-shell: could not record setup (${error?.message ?? error}); it will run again next time`);
    }
  }
  lines.push(ok ? "Setup done. Start `qbit` and run /login to sign in to a model. Re-run the checks with `qbit setup`." : "Setup found missing requirements (above); fix them and run `qbit setup`.");
  return { ran: true, ok, lines, items };
}
