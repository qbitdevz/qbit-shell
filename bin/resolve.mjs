// Finds the two packages qbit-shell runs, from its OWN dependencies: the pinned Pi and the pinned qbit-ai core.
// Nothing is looked up on PATH and nothing is read outside node_modules/ of this package.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PI_PACKAGE = "@earendil-works/pi-coding-agent";

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

/** Walk up from a file inside a package to the folder whose package.json carries `name`. */
function packageRootOf(file, name) {
  let dir = dirname(file);
  for (;;) {
    const manifest = join(dir, "package.json");
    if (existsSync(manifest) && readJson(manifest).name === name) return dir;
    const up = dirname(dir);
    if (up === dir) throw new Error(`qbit-shell: package.json of ${name} not found above ${file}`);
    dir = up;
  }
}

/**
 * The bundled Pi: `{ root, cli, version }`. Pi's `exports` allows only its entry point, so the entry is resolved
 * (import.meta.resolve) and the package folder found above it; `cli` is the file Pi's `bin.pi` points to.
 * Run it as `process.execPath <cli>`: no `.cmd` shim, no PATH, no shell.
 */
export function resolvePi() {
  let entry;
  try {
    entry = fileURLToPath(import.meta.resolve(PI_PACKAGE));
  } catch (error) {
    throw new Error(`qbit-shell: the bundled Pi (${PI_PACKAGE}) is not installed; run npm install in the qbit-shell folder (${error?.code ?? error})`);
  }
  const root = packageRootOf(entry, PI_PACKAGE);
  const manifest = readJson(join(root, "package.json"));
  const bin = typeof manifest.bin === "string" ? manifest.bin : manifest.bin?.pi;
  const cli = join(root, bin);
  if (!existsSync(cli)) throw new Error(`qbit-shell: the bundled Pi has no cli at ${cli}`);
  return { root, cli, version: manifest.version };
}

/** The pinned qbit-ai core: `{ root, version, manifest }`; `manifest` is its `pi` block (extensions, skills). */
export function resolveQbitAi() {
  let file;
  try {
    file = createRequire(import.meta.url).resolve("qbit-ai/package.json");
  } catch (error) {
    throw new Error(`qbit-shell: the qbit-ai core is not installed; run npm install in the qbit-shell folder (${error?.code ?? error})`);
  }
  const manifest = readJson(file);
  return { root: dirname(file), version: manifest.version, manifest: manifest.pi };
}

/** The root of this qbit-shell folder: the second Pi package the launcher loads (its package.json carries the `pi` manifest). */
export const resolveShellRoot = () => dirname(dirname(fileURLToPath(import.meta.url)));
