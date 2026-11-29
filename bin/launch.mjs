// Pure construction of the qbit-shell launch: home, environment and arguments. Starts nothing.
import { isAbsolute, join, relative, resolve } from "node:path";

/** qbit-shell's own Pi home: `QBIT_HOME`, else `~/.qbit-shell/agent`. Never Pi's `~/.pi`. */
export function resolveHome(env, userHome) {
  const home = env.QBIT_HOME ? resolve(env.QBIT_HOME) : join(userHome, ".qbit-shell", "agent");
  const rel = relative(join(userHome, ".pi"), home);
  if (rel === "" || (!rel.startsWith("..") && !isAbsolute(rel))) {
    throw new Error(`qbit-shell: QBIT_HOME must not be inside ${join(userHome, ".pi")} (Pi's own directory)`);
  }
  return home;
}

/**
 * The environment Pi runs in: its config folder is qbit-shell's home, whatever the caller had set.
 * PI_TELEMETRY=0 switches off Pi's anonymous install/update reporting (docs/environment-variables.md; setting
 * `enableInstallTelemetry` in docs/settings.md) and PI_SKIP_VERSION_CHECK=1 its request to pi.dev: Pi is pinned, it
 * moves with qbit-shell releases. A value the user set explicitly is kept.
 */
export function piEnv(env, home) {
  return { PI_TELEMETRY: "0", PI_SKIP_VERSION_CHECK: "1", ...env, PI_CODING_AGENT_DIR: home };
}

/** True when `raw` is what qbit-ai's runner accepts: a JSON array of non-empty strings without CR, LF or NUL. */
export function validPiCommand(raw) {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) && v.length > 0 && v.every((s) => typeof s === "string" && s !== "" && !/\p{Cc}/u.test(s));
  } catch {
    return false;
  }
}

/**
 * `QBIT_PI_COMMAND` (qbit-ai's host contract, docs/build/delegation/01-runner.md section 3): the Pi command delegated
 * workers start, so they run the bundled Pi and never look `pi` up on PATH. A value the user set is kept only when valid;
 * otherwise it is replaced and one line (in `notes`) says so. Empty counts as unset.
 */
function piCommand(env, piCli) {
  const own = env.QBIT_PI_COMMAND;
  if (own === undefined || own === "") return { value: JSON.stringify([process.execPath, piCli]), notes: [] };
  if (validPiCommand(own)) return { value: own, notes: [] };
  return {
    value: JSON.stringify([process.execPath, piCli]),
    notes: ["qbit-shell: QBIT_PI_COMMAND in the environment is not a JSON array of non-empty strings; using the bundled Pi instead."],
  };
}

/**
 * `node <pi cli> -e <qbit-ai root> -e <qbit-shell root> <user arguments>`. `piCli`, `qbitAiRoot` and `shellRoot` come from
 * resolve.mjs (our own dependencies and folder); the command is the node that runs the launcher, so no `pi` is looked up and no
 * shell is used. `-e` loads a directory with a Pi manifest for this run only (docs/cli.md, docs/packages.md). The core goes
 * first so its guards register first and the TUI package's handlers run after them.
 */
export function buildLaunch({ env, argv, userHome, piCli, qbitAiRoot, shellRoot }) {
  if (!shellRoot) throw new Error("qbit-shell: the shell package root is missing (resolveShellRoot)");
  const home = resolveHome(env, userHome);
  const pi = piCommand(env, piCli);
  return {
    command: process.execPath,
    args: [piCli, "-e", qbitAiRoot, "-e", shellRoot, ...argv],
    env: { ...piEnv(env, home), QBIT_PI_COMMAND: pi.value },
    home,
    notes: pi.notes,
  };
}
