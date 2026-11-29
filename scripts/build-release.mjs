#!/usr/bin/env node
// Builds one qbit-shell release archive for the machine it runs on, and finalizes a release folder
// (docs/build/phase2/unit-a-release.md). Run by .github/workflows/release.yml on the matching runner of each target; also
// runnable by hand:
//
//   node scripts/build-release.mjs --out <dir> [--platform <os>-<arch>] [--tag vX.Y.Z] [--commit <sha>]
//   node scripts/build-release.mjs --finalize --dir <dir> --tag vX.Y.Z --commit <sha> [--notes <file>]
//
// The archive holds bin/, extensions/, themes/ (the TUI package), package.json, package-lock.json, LICENSE, THIRD_PARTY_NOTICES.md, release.json and node_modules
// made by `npm ci --omit=dev --ignore-scripts` from the lockfile: the exact Pi and the exact qbit-ai commit. No Node is in
// it (the installer fetches the pinned one). Nothing is signed, published or tagged here.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The five systems of the first release (owner decision S4.2). */
export const TARGETS = ["win32-x64", "darwin-arm64", "darwin-x64", "linux-x64", "linux-arm64"];
/** The free standard GitHub-hosted runner label that builds and tests each target (public repositories, docs.github.com). */
export const RUNNERS = {
  "win32-x64": "windows-latest",
  "darwin-arm64": "macos-latest",
  "darwin-x64": "macos-15-intel",
  "linux-x64": "ubuntu-latest",
  "linux-arm64": "ubuntu-24.04-arm",
};
/** What goes into an archive from the repository, besides node_modules and release.json. */
export const STAGE_ENTRIES = ["bin", "extensions", "themes", "package.json", "package-lock.json", "LICENSE", "THIRD_PARTY_NOTICES.md"];

const fail = (message) => {
  throw new Error(`build-release: ${message}`);
};

export const sha256Hex = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function archiveName(version, platform) {
  if (!TARGETS.includes(platform)) fail(`unsupported platform ${platform}`);
  return `qbit-shell-${version}-${platform}.${platform.startsWith("win32") ? "zip" : "tar.gz"}`;
}

/** Everything the release needs from package.json and the lockfile. */
export function readPins(dir) {
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const lock = JSON.parse(readFileSync(join(dir, "package-lock.json"), "utf8"));
  const node = pkg.qbitShell?.node;
  if (typeof node !== "string" || !/^\d+\.\d+\.\d+$/.test(node)) fail("package.json has no qbitShell.node (the private Node pin, x.y.z)");
  const pi = lock.packages?.["node_modules/@earendil-works/pi-coding-agent"]?.version;
  const core = lock.packages?.["node_modules/qbit-ai"];
  const commit = /#([0-9a-f]{40})$/.exec(core?.resolved ?? "")?.[1];
  if (!pi || !core || !commit) fail("the lockfile does not pin Pi and qbit-ai by version and commit");
  return { version: pkg.version, node, pi, qbitAi: { commit, version: core.version } };
}

/** The tag must be `v` plus the package version. */
export function assertTag(tag, version) {
  if (tag !== `v${version}`) fail(`tag "${tag}" does not match v${version} (package.json)`);
}

/** A runner has no ssh key: an ssh address in the lockfile cannot be fetched. */
export function assertLockfileHttps(lockText) {
  if (/git\+ssh:|ssh:\/\//.test(lockText)) fail("the lockfile holds an ssh address; edit it to git+https (docs/decisions.md S2.1)");
}

/** release.json. The release asset has `targets`; the copy inside an archive adds `platform` and the file count. */
export function releaseJson({ pins, tag, commit, platform, files }) {
  const out = {
    qbitShell: pins.version,
    qbitAi: { commit: pins.qbitAi.commit, version: pins.qbitAi.version },
    pi: pins.pi,
    node: pins.node,
    tag,
    commit,
  };
  if (platform === undefined) return { ...out, targets: TARGETS };
  return { ...out, platform, files };
}

/** `sha256sum` format: `<hex>  <name>` per line, sorted by name. */
export function sumsFile(entries) {
  return [...entries].sort((a, b) => (a.name < b.name ? -1 : 1)).map((e) => `${e.sha256}  ${e.name}\n`).join("");
}

export function parseSums(text) {
  const out = {};
  for (const line of text.split("\n")) {
    if (!line) continue;
    const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(line);
    if (!m) fail(`bad line in a sums file: "${line.slice(0, 80)}"`);
    out[m[2]] = m[1];
  }
  return out;
}

/** Check every listed file against its line. `readBytes(name)` returns a Buffer or undefined (missing). */
export function verifySums(text, readBytes) {
  const bad = [];
  for (const [name, sum] of Object.entries(parseSums(text))) {
    const bytes = readBytes(name);
    if (!bytes || sha256Hex(bytes) !== sum) bad.push(name);
  }
  return { ok: bad.length === 0, bad };
}

const walk = (dir, base = dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name), base) : [relative(base, join(dir, e.name)).split("\\").join("/")]));

/** Copy the listed repository files into `dest`. Returns the relative paths copied. */
export function stage({ root, dest }) {
  mkdirSync(dest, { recursive: true });
  for (const name of STAGE_ENTRIES) {
    const from = join(root, name);
    if (!existsSync(from)) fail(`${name} is missing from the repository`);
    cpSync(from, join(dest, name), { recursive: true });
  }
  return walk(dest);
}

// ---- the parts that run programs ----

function npmCli() {
  const fromEnv = process.env.npm_execpath;
  if (fromEnv && /npm-cli\.js$/.test(fromEnv)) return fromEnv;
  const bin = dirname(process.execPath);
  const found = [join(bin, "node_modules", "npm", "bin", "npm-cli.js"), join(bin, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js")].find(existsSync);
  if (!found) fail("cannot find npm-cli.js next to this Node");
  return found;
}

/** bsdtar writes the .zip; on Windows that is System32\tar.exe (Git's GNU tar on PATH cannot). */
const tarProgram = () => (process.platform === "win32" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar");

function run(program, args, options = {}) {
  const r = spawnSync(program, args, { encoding: "utf8", shell: false, maxBuffer: 256 * 1024 * 1024, ...options });
  if (r.error) fail(`${basename(program)} did not start: ${r.error.message}`);
  if (r.status !== 0) fail(`${basename(program)} ${args.slice(0, 2).join(" ")} failed (exit ${r.status})\n${r.stderr ?? ""}`);
  return r;
}

const dirSize = (dir) => walk(dir).reduce((n, f) => n + statSync(join(dir, f)).size, 0);
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;

/** Build the archive for this machine into `out`. Returns { archive, sidecar, files, bytes }. */
export function build({ root, out, platform = `${process.platform}-${process.arch}`, tag, commit, log = console.log }) {
  if (platform !== `${process.platform}-${process.arch}`) fail(`${platform} must be built on its own system (this is ${process.platform}-${process.arch}); the production dependencies are installed for the host`);
  const pins = readPins(root);
  assertLockfileHttps(readFileSync(join(root, "package-lock.json"), "utf8"));
  if (tag) assertTag(tag, pins.version);
  const name = archiveName(pins.version, platform);
  mkdirSync(out, { recursive: true });
  const work = mkdtempSync(join(tmpdir(), "qbit-release-"));
  const dest = join(work, "stage");
  try {
    stage({ root, dest });
    log(`npm ci --omit=dev --ignore-scripts (Pi ${pins.pi}, qbit-ai ${pins.qbitAi.commit.slice(0, 7)})`);
    run(process.execPath, [npmCli(), "ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: dest, stdio: ["ignore", "inherit", "inherit"] });
    // The unpacked tree must run with no install script having run.
    const probeHome = join(work, "home");
    const probe = run(process.execPath, [join(dest, "bin", "qbit.mjs"), "--version"], {
      cwd: work,
      env: { ...process.env, HOME: probeHome, USERPROFILE: probeHome, QBIT_HOME: join(probeHome, "agent") },
    });
    for (const needle of [`qbit-shell ${pins.version}`, `pi ${pins.pi}`, `qbit-ai ${pins.qbitAi.version}`]) {
      if (!probe.stdout.includes(needle)) fail(`the staged tree printed "${probe.stdout.trim()}", expected "${needle}"`);
    }
    const files = walk(dest).length;
    writeFileSync(join(dest, "release.json"), JSON.stringify(releaseJson({ pins, tag: tag ?? null, commit: commit ?? null, platform, files }), null, 2) + "\n");

    const archive = join(out, name);
    rmSync(archive, { force: true });
    const packStart = Date.now();
    const tarArgs = platform.startsWith("win32") ? ["-a", "-cf", archive, "-C", dest, "."] : ["-czf", archive, "-C", dest, "."];
    run(tarProgram(), tarArgs);
    const listed = run(tarProgram(), ["-tf", archive]).stdout.split(/\r?\n/).filter((l) => l && !l.endsWith("/"));
    if (listed.length !== files + 1) fail(`the archive lists ${listed.length} files but release.json counts ${files} plus itself`);

    log(`packed and listed in ${Date.now() - packStart} ms`);
    const bytes = readFileSync(archive);
    const sidecar = `${archive}.sha256`;
    writeFileSync(sidecar, `${sha256Hex(bytes)}  ${name}\n`);
    log(`${name}  ${mb(bytes.length)}  sha256 ${sha256Hex(bytes)}`);
    log(`  ${files + 1} files; node_modules ${mb(dirSize(join(dest, "node_modules")))} unpacked; Node pin ${pins.node} (not in the archive)`);
    return { archive, sidecar, files: files + 1, bytes: bytes.length };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/**
 * Turn a folder of per-target archives (and their `.sha256` side files) into the release folder: checks that all five
 * archives are there and match, writes release.json, copies the lockfile and the install scripts that exist, writes SHA256SUMS
 * over every asset, removes the side files. Returns the asset names.
 * Every check runs before anything is written, and the side files are removed last, only after SHA256SUMS verified: a
 * failure leaves the folder as it was found (plus, at worst, files a re-run overwrites).
 */
export function finalize({ root, dir, tag, commit, log = console.log }) {
  const pins = readPins(root);
  assertTag(tag, pins.version);
  const sidecars = [];
  for (const platform of TARGETS) {
    const name = archiveName(pins.version, platform);
    const file = join(dir, name);
    if (!existsSync(file)) fail(`${name} is missing from ${dir}`);
    const sidecar = `${file}.sha256`;
    if (!existsSync(sidecar)) fail(`${name}.sha256, the checksum file from the build job, is missing from ${dir}`);
    const side = parseSums(readFileSync(sidecar, "utf8"));
    if (side[name] !== sha256Hex(readFileSync(file))) fail(`${name} does not match its checksum from the build job`);
    sidecars.push(sidecar);
  }
  writeFileSync(join(dir, "release.json"), JSON.stringify(releaseJson({ pins, tag, commit }), null, 2) + "\n");
  copyFileSync(join(root, "package-lock.json"), join(dir, "package-lock.json"));
  for (const script of ["install.sh", "install.ps1"]) {
    if (existsSync(join(root, "scripts", script))) copyFileSync(join(root, "scripts", script), join(dir, script));
    else log(`note: scripts/${script} does not exist yet (unit b); it is not in this release`);
  }
  const assets = readdirSync(dir).filter((n) => n !== "SHA256SUMS" && !n.endsWith(".sha256")).sort();
  writeFileSync(join(dir, "SHA256SUMS"), sumsFile(assets.map((n) => ({ name: n, sha256: sha256Hex(readFileSync(join(dir, n))) }))));
  const check = verifySums(readFileSync(join(dir, "SHA256SUMS"), "utf8"), (n) => readFileSync(join(dir, n)));
  if (!check.ok) fail(`SHA256SUMS does not match: ${check.bad.join(", ")}`);
  for (const sidecar of sidecars) rmSync(sidecar);
  log(`release folder: ${assets.length} assets + SHA256SUMS`);
  return [...assets, "SHA256SUMS"];
}

/** The text of the draft release note. Plain, with the verification commands and the owner's checklist. */
export function releaseNotes({ pins, tag }) {
  return [
    `# qbit-shell ${pins.version}`,
    "",
    `Draft made by CI from tag ${tag}. Pi ${pins.pi}, qbit-ai ${pins.qbitAi.version} (commit ${pins.qbitAi.commit.slice(0, 7)}), private Node ${pins.node}.`,
    `Systems: ${TARGETS.join(", ")}.`,
    "",
    "## Verify",
    "",
    "- Checksums: `sha256sum -c SHA256SUMS --ignore-missing` (macOS: `shasum -a 256 -c SHA256SUMS --ignore-missing`).",
    "- Provenance (free, public repository): `gh attestation verify <file> --repo qbitdevz/qbit-shell`.",
    "",
    "## Before publishing (owner)",
    "",
    "- [ ] CI green on this tag, release-smoke green on the five systems.",
    "- [ ] Manual run on one clean machine per system, results written here.",
    "",
  ].join("\n");
}

/** `--key value` pairs; `--finalize` is a flag. */
export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) fail(`unexpected argument ${argv[i]}`);
    const key = argv[i].slice(2);
    args[key] = key === "finalize" ? true : argv[++i];
    if (args[key] === undefined) fail(`--${key} needs a value`);
  }
  return args;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
    const a = parseArgs(process.argv.slice(2));
    const tag = a.tag || undefined;
    const commit = a.commit || undefined;
    if (a.finalize) {
      if (!a.dir || !tag || !commit) fail("--finalize needs --dir, --tag and --commit");
      finalize({ root, dir: resolve(a.dir), tag, commit });
      if (a.notes) writeFileSync(resolve(a.notes), releaseNotes({ pins: readPins(root), tag }));
    } else {
      if (!a.out) fail("--out <dir> is required");
      build({ root, out: resolve(a.out), platform: a.platform, tag, commit });
    }
  } catch (error) {
    console.error(error?.message ?? error);
    process.exit(1);
  }
}
