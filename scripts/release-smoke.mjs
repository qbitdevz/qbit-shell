#!/usr/bin/env node
// Release smoke: unpack a release archive on a clean machine and run it with nothing but the archive's own private Node.
// (docs/build/phase2/unit-a-release.md)
//
//   node scripts/release-smoke.mjs (--archive <file> | --dist <dir> --platform <os>-<arch>) --work <new or empty dir>
//   (--dist picks the one archive of that platform in the folder, ignoring the .sha256 side files.)
//
// Which Node runs what, stated plainly:
//   - THIS driver is run by whatever Node the runner has (in CI, the runner's preinstalled one). It only downloads, checks,
//     unpacks (with the system `tar`) and starts processes.
//   - The archive is run only by the private Node: the exact version named in the archive's own release.json, downloaded from
//     nodejs.org and verified against that release's SHASUMS256.txt. The child's PATH holds that Node's folder first and
//     every other folder except those that contain node, npm, npx or pi; so no Pi and no other Node is reachable. The
//     driver checks that by searching that PATH itself before it runs anything.
//   - HOME, USERPROFILE and QBIT_HOME are fresh folders; NODE_OPTIONS, npm_*, PI_* and QBIT_* from the environment are dropped.
// It then runs `qbit --version` and `qbit setup` from the unpacked archive and checks their output and exit codes.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fail = (message) => {
  throw new Error(`release-smoke: ${message}`);
};

/** The nodejs.org distribution file for a target: zip on Windows, tar.gz elsewhere. */
export function nodeDist(version, platform) {
  const m = /^(win32|darwin|linux)-(x64|arm64)$/.exec(platform);
  if (!m || (m[1] === "win32" && m[2] !== "x64")) fail(`unsupported platform ${platform}`);
  const stem = `node-v${version}-${m[1] === "win32" ? "win" : m[1]}-${m[2]}`;
  const base = `https://nodejs.org/dist/v${version}`;
  return { file: `${stem}.${m[1] === "win32" ? "zip" : "tar.gz"}`, dir: stem, url: `${base}/${stem}.${m[1] === "win32" ? "zip" : "tar.gz"}`, sums: `${base}/SHASUMS256.txt` };
}

const RUNTIMES = new Set(["node", "npm", "npx", "pi", "corepack"]);
const RUNTIME_EXT = /\.(exe|cmd|bat|ps1|com)$/i;

const holdsRuntime = (dir) => {
  try {
    return readdirSync(dir).some((n) => RUNTIMES.has(n.replace(RUNTIME_EXT, "").toLowerCase()));
  } catch {
    return false;
  }
};

/** `path` without any folder that holds node, npm, npx, corepack or pi (the git and tar folders stay). */
export function cleanPath(path) {
  return path
    .split(delimiter)
    .filter((dir) => dir && !holdsRuntime(dir))
    .join(delimiter);
}

/**
 * `cleanPath` drops a folder that holds node or npm, and with it a `git` that lives there (Homebrew puts them together).
 * When the runner has a git and the clean PATH would not, this writes a folder `<work>/gitbin` with only a `git` shim that
 * runs that git by its absolute path, and returns the folder (to pass to `smokeEnv` as `gitDir`); otherwise undefined.
 */
export function gitDirFor({ basePath, work }) {
  const real = which("git", basePath);
  if (!real || which("git", cleanPath(basePath))) return undefined;
  const dir = join(work, "gitbin");
  mkdirSync(dir, { recursive: true });
  if (process.platform === "win32") writeFileSync(join(dir, "git.cmd"), `@"${real}" %*\r\n`);
  else {
    writeFileSync(join(dir, "git"), `#!/bin/sh\nexec '${real.replaceAll("'", "'\\''")}' "$@"\n`);
    chmodSync(join(dir, "git"), 0o755);
  }
  return dir;
}

/** The environment the archive runs in. `base` is the runner's environment; `gitDir` comes from `gitDirFor`. */
export function smokeEnv({ base, nodeDir, home, gitDir }) {
  const env = {};
  for (const [key, value] of Object.entries(base)) {
    if (/^(path|node_options|node_path)$/i.test(key) || /^npm_/i.test(key) || /^(pi|qbit)_/i.test(key)) continue;
    env[key] = value;
  }
  const path = [nodeDir, ...cleanPath(base.PATH ?? base.Path ?? "").split(delimiter).filter(Boolean), ...(gitDir ? [gitDir] : [])].join(delimiter);
  env.PATH = path;
  if (process.platform === "win32") env.Path = path;
  env.HOME = home;
  env.USERPROFILE = home;
  env.QBIT_HOME = join(home, "qbit-home");
  return env;
}

/** First match of `name` on `path` (with the usual Windows extensions), or undefined. */
export function which(name, path) {
  const exts = process.platform === "win32" ? ["", ".exe", ".cmd", ".bat"] : [""];
  for (const dir of path.split(delimiter)) {
    for (const ext of exts) if (dir && existsSync(join(dir, name + ext))) return join(dir, name + ext);
  }
  return undefined;
}

const tarProgram = () => (process.platform === "win32" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar");

function unpack(archive, dest) {
  mkdirSync(dest, { recursive: true });
  const r = spawnSync(tarProgram(), ["-xf", archive, "-C", dest], { encoding: "utf8", shell: false });
  if (r.error || r.status !== 0) fail(`could not unpack ${basename(archive)}: ${r.error?.message ?? r.stderr}`);
}

/**
 * GET `url` with a timeout per attempt and a bounded number of attempts. A network error, a timeout, a 408/429 and a 5xx are
 * tried again after a growing pause; any other answer (a 404 for a wrong URL) fails at once. `fetchFn`, `attempts`,
 * `timeoutMs` and `delayMs` are test seams.
 */
export async function download(url, { fetchFn = fetch, attempts = 4, timeoutMs = 120_000, delayMs = 2_000 } = {}) {
  let last = "";
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (attempt > 1 && delayMs > 0) await new Promise((r) => setTimeout(r, delayMs * 2 ** (attempt - 2)));
    // A plain timer, not AbortSignal.timeout: that one does not keep the process alive, so a stalled fetch with
    // no open handle (Node 22) would let the event loop end before the timeout fires.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new DOMException("timed out", "TimeoutError")), timeoutMs);
    try {
      const res = await fetchFn(url, { signal: controller.signal });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
      last = `answered ${res.status}`;
      if (res.status !== 408 && res.status !== 429 && res.status < 500) break;
    } catch (error) {
      last = error?.name === "TimeoutError" || error?.name === "AbortError" ? `timed out after ${timeoutMs} ms` : `failed: ${error?.message ?? error}`;
    } finally {
      clearTimeout(timer);
    }
  }
  fail(`${url} ${last}`);
}

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function runChecked(label, command, args, options, expect) {
  const started = Date.now();
  const r = spawnSync(command, args, { encoding: "utf8", shell: false, timeout: 180_000, ...options });
  console.log(`$ ${label}  (exit ${r.status}, ${Date.now() - started} ms)`);
  if (r.stdout) console.log(r.stdout.trimEnd());
  if (r.stderr?.trim()) console.log(r.stderr.trimEnd());
  if (r.error) fail(`${label} did not start: ${r.error.message}`);
  if (r.status !== 0) fail(`${label} exited ${r.status}`);
  for (const needle of expect) if (!`${r.stdout}${r.stderr}`.includes(needle)) fail(`${label}: output lacks "${needle}"`);
  return r;
}

export async function smoke({ archive, work, platform = `${process.platform}-${process.arch}`, base = process.env }) {
  if (existsSync(work) && readdirSync(work).length > 0) fail(`${work} is not empty`);
  mkdirSync(work, { recursive: true });
  const side = `${archive}.sha256`;
  if (existsSync(side)) {
    const want = readFileSync(side, "utf8").split(/\s+/)[0];
    if (sha256(readFileSync(archive)) !== want) fail(`${basename(archive)} does not match its checksum file`);
    console.log(`checksum ok: ${basename(archive)}`);
  } else console.log("no .sha256 file next to the archive; checksum not checked here");

  const app = join(work, "qbit");
  unpack(archive, app);
  const info = JSON.parse(readFileSync(join(app, "release.json"), "utf8"));
  if (info.platform !== platform) fail(`release.json says ${info.platform}, this machine is ${platform}`);

  // The private Node: the archive's own pin, verified against nodejs.org's checksums.
  const dist = nodeDist(info.node, platform);
  const [sums, bytes] = [(await download(dist.sums)).toString("utf8"), await download(dist.url)];
  const want = sums.split("\n").map((l) => l.trim().split(/\s+/)).find((p) => p[1] === dist.file)?.[0];
  if (!want || sha256(bytes) !== want) fail(`${dist.file} does not match SHASUMS256.txt`);
  const zip = join(work, dist.file);
  writeFileSync(zip, bytes);
  unpack(zip, join(work, "node"));
  const nodeDir = process.platform === "win32" ? join(work, "node", dist.dir) : join(work, "node", dist.dir, "bin");
  const node = join(nodeDir, process.platform === "win32" ? "node.exe" : "node");
  console.log(`private Node ${info.node} verified and unpacked; the driver itself runs on ${process.version}`);

  const home = join(work, "home");
  mkdirSync(home, { recursive: true });
  const gitDir = gitDirFor({ basePath: base.PATH ?? base.Path ?? "", work });
  if (gitDir) console.log(`git shares a folder with node or npm on the runner's PATH; it is reached through ${gitDir}`);
  const env = smokeEnv({ base, nodeDir, home, gitDir });
  if (which("node", env.PATH) !== node) fail(`the node found on the clean PATH is ${which("node", env.PATH)}, not the private one`);
  if (which("pi", env.PATH)) fail(`pi is reachable on the clean PATH: ${which("pi", env.PATH)}`);
  // The private Node distribution carries its own npm; any other npm or npx on PATH is a leak.
  for (const other of ["npm", "npx"]) {
    const found = which(other, env.PATH);
    if (found && dirname(found) !== nodeDir) fail(`${other} is reachable on the clean PATH outside the private Node: ${found}`);
  }
  if (!which("git", env.PATH)) fail("git is not on the clean PATH; `qbit setup` needs it");

  runChecked("node --version", node, ["--version"], { env, cwd: work }, [`v${info.node}`]);
  const cli = join(app, "bin", "qbit.mjs");
  runChecked("qbit --version", node, [cli, "--version"], { env, cwd: work }, [`qbit-shell ${info.qbitShell}`, `qbit-ai ${info.qbitAi.version}`, `pi ${info.pi}`]);
  runChecked("qbit setup", node, [cli, "setup"], { env, cwd: work }, ["(bundled, tested)", "Setup done"]);
  console.log(`smoke ok: ${basename(archive)} on ${platform}`);
}

/** The single `qbit-shell-<version>-<platform>.zip|tar.gz` in `dist`. */
export function pickArchive(dist, platform) {
  const found = readdirSync(dist).filter((n) => new RegExp(`^qbit-shell-.+-${platform}\\.(zip|tar\\.gz)$`).test(n));
  if (found.length !== 1) fail(`expected one archive for ${platform} in ${dist}, found ${found.length}`);
  return join(dist, found[0]);
}

/** `--key value` pairs only. */
export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith("--") || argv[i + 1] === undefined) fail(`bad arguments near ${argv[i]}`);
    args[argv[i].slice(2)] = argv[i + 1];
  }
  return args;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const a = parseArgs(process.argv.slice(2));
    if (!a.work || !(a.archive || (a.dist && a.platform))) fail("--work <dir> and either --archive <file> or --dist <dir> --platform <p> are required");
    const archive = a.archive ?? pickArchive(resolve(a.dist), a.platform);
    await smoke({ archive: resolve(archive), work: resolve(a.work), platform: a.platform });
  } catch (error) {
    console.error(error?.message ?? error);
    process.exit(1);
  }
}
