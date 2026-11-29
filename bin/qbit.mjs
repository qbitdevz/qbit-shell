#!/usr/bin/env node
// qbit-shell launcher: runs its own pinned Pi (node + the bundled cli, no PATH, no shell) with the pinned qbit-ai core,
// in qbit-shell's own home.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseCommand, runCommand } from "./commands.mjs";
import { buildLaunch } from "./launch.mjs";
import { resolvePi, resolveQbitAi, resolveShellRoot } from "./resolve.mjs";
import { findOnPath, isSetupCommand, isVersionCommand, modelConfigured, probePiVersion, runSetup } from "./setup.mjs";

const fail = (message) => {
  console.error(message);
  process.exit(1);
};
const attempt = (fn) => {
  try {
    return { value: fn() };
  } catch (error) {
    return { error: error?.message ?? String(error) };
  }
};

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const version = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8")).version;
const argv = process.argv.slice(2);
const pi = attempt(resolvePi);
const qbitAi = attempt(resolveQbitAi);

if (isVersionCommand(argv)) {
  console.log(`qbit-shell ${version}`);
  console.log(`qbit-ai ${qbitAi.value?.version ?? "not installed"}`);
  console.log(`pi ${pi.value?.version ?? "not installed"}`);
  process.exit(pi.error || qbitAi.error ? 1 : 0);
}

const explicit = isSetupCommand(argv);
const command = parseCommand(argv);
if (!explicit && !command && (pi.error || qbitAi.error)) fail(pi.error ?? qbitAi.error);

const launchResult = attempt(() => buildLaunch({ env: process.env, argv, userHome: homedir(), piCli: pi.value?.cli, qbitAiRoot: qbitAi.value?.root, shellRoot: resolveShellRoot() }));
if (launchResult.error) fail(launchResult.error);
const launch = launchResult.value;

// `doctor` and `backup`: they start no model and create nothing (the report must also work when Pi or the core is broken).
if (command) {
  process.exit(
    runCommand(command, {
      env: process.env,
      home: launch.home,
      packageRoot,
      version,
      pi: pi.error ? { error: pi.error } : pi.value,
      qbitAi: qbitAi.error ? { error: qbitAi.error } : qbitAi.value,
      find: (name) => findOnPath(name, { env: process.env }),
      piVersion: () => (pi.value ? probePiVersion({ env: process.env, home: launch.home, piCli: pi.value.cli }) : undefined),
      out: (line) => console.log(line),
      err: (line) => console.error(line),
    }),
  );
}

mkdirSync(launch.home, { recursive: true });
for (const line of launch.notes) console.error(line);

// First run (or `qbit setup`): checks, record, summary. Later runs print nothing from setup.
const setup = runSetup({
  env: process.env,
  home: launch.home,
  version,
  nodeVersion: process.versions.node,
  find: (name) => findOnPath(name, { env: process.env }),
  piVersion: () => (pi.value ? probePiVersion({ env: process.env, home: launch.home, piCli: pi.value.cli }) : undefined),
  pi: pi.error ? { error: pi.error } : pi.value,
  qbitAi: qbitAi.error ? { error: qbitAi.error } : qbitAi.value,
  force: explicit,
});
if (explicit) {
  // The explicit command only reports; it starts no model.
  console.log(setup.lines.join("\n"));
  process.exit(setup.ok ? 0 : 1);
}
for (const line of setup.lines) console.error(line);
if (!modelConfigured({ home: launch.home, env: process.env })) {
  console.error("qbit-shell: no model is configured yet. Once qbit opens, run /login to sign in (or set a provider API key in the environment).");
}

const child = spawn(launch.command, launch.args, { env: launch.env, stdio: "inherit", shell: false });
child.on("error", (error) => fail(`qbit-shell: could not start the bundled Pi: ${error.message}`));
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
