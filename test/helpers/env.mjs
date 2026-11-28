// Shared test helpers: repository paths and a sandbox (empty HOME, empty QBIT_HOME, PATH without any `pi`).
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const cli = join(root, "bin", "qbit.mjs");
export const realHome = homedir();
const norm = (p) => p.replace(/\\/g, "/").toLowerCase();
const ownerFolders = [".pi", ".qbit-ai", ".qbit-shell"].map((d) => norm(join(realHome, d)));

/** PATH with every folder that holds an executable named `pi` removed, and every folder inside the owner's tool homes. */
export function pathWithoutPi(path = process.env.PATH ?? process.env.Path ?? "") {
  const names = ["pi", "pi.cmd", "pi.exe", "pi.bat", "pi.ps1"];
  return path
    .split(delimiter)
    .filter((dir) => dir && !names.some((n) => existsSync(join(dir, n))) && !ownerFolders.some((f) => norm(dir).startsWith(f)))
    .join(delimiter);
}

/** An empty HOME and QBIT_HOME in the system temp folder, with canary files where the owner's files would be. */
export function sandbox() {
  const base = mkdtempSync(join(tmpdir(), "qbit-shell-test-"));
  const home = join(base, "home");
  const qbitHome = join(base, "qbit-home");
  mkdirSync(home, { recursive: true });
  mkdirSync(join(home, ".pi", "agent"), { recursive: true });
  mkdirSync(join(home, ".qbit-ai", "agent"), { recursive: true });
  writeFileSync(join(home, ".pi", "agent", "AGENTS.md"), "CANARY-PI\n");
  writeFileSync(join(home, ".qbit-ai", "agent", "AGENTS.md"), "CANARY-QBIT-AI\n");
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    QBIT_HOME: qbitHome,
    PATH: pathWithoutPi(),
    Path: pathWithoutPi(),
  };
  delete env.PI_CODING_AGENT_DIR;
  delete env.QBIT_PERSONAL_SOURCE;
  return { base, home, qbitHome, env };
}
