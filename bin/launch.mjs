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

/**
 * `node <pi cli> -e <qbit-ai root> <user arguments>`. `piCli` and `qbitAiRoot` come from resolve.mjs (our own
 * dependencies); the command is the node that runs the launcher, so no `pi` is looked up and no shell is used.
 * `-e` loads a directory with a Pi manifest for this run only (docs/cli.md, docs/packages.md).
 */
export function buildLaunch({ env, argv, userHome, piCli, qbitAiRoot }) {
  const home = resolveHome(env, userHome);
  return {
    command: process.execPath,
    args: [piCli, "-e", qbitAiRoot, ...argv],
    env: piEnv(env, home),
    home,
  };
}
