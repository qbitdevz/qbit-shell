// `qbit doctor`: a read-only health report. Every check has an id, a status and a detail, and a warning or failure names
// its remedy. It writes nothing, starts only the bundled Pi's `--version` (through the injected probe) and never opens
// Pi's credential file, not even to look at it. Every probe is injected so tests never depend on the machine.
//
// Structure ported from gentle-ai v5.1.0 (MIT License, Copyright (c) 2025 Gentleman Programming), logic only:
//   internal/doctor/doctor.go (a check result with a stable id, a pass/warn/fail status and a remedy; a fixed order; a
//   failing check never stops the others).
// The full notice is in THIRD_PARTY_NOTICES.md. Changed for qbit-shell: the checks themselves (bundled Pi, pinned qbit-ai,
// install layout), an `info` status for what is optional or not known, and remedies that are plain sentences (nothing
// here is executed).
import * as nodeFs from "node:fs";
import { basename, dirname, join, relative, isAbsolute } from "node:path";
import { listBackups } from "./backup.mjs";
import { MIN_NODE, TESTED_PI, nodeAtLeast } from "./setup.mjs";

const check = (id, required, status, detail, remedy) => ({ id, required, status, detail, ...(remedy ? { remedy } : {}) });

/** Optional memory tools, in order of preference. The interim one goes away when qbit-jay replaces it (D48). */
const MEMORY_TOOLS = ["qbit-jay", "engram"];

function readJson(fs, file) {
  try {
    return { value: JSON.parse(fs.readFileSync(file, "utf8")) };
  } catch (error) {
    if (error.code === "ENOENT") return { missing: true };
    return { error: error?.message ?? String(error) };
  }
}

const inside = (parent, file) => {
  const rel = relative(parent, file);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
};

/** The install root when `packageRoot` is `<root>/versions/<version>`; undefined for a source checkout or any other folder. */
export function installRoot(packageRoot) {
  const versions = dirname(packageRoot);
  return basename(versions) === "versions" ? dirname(versions) : undefined;
}

function installChecks({ fs, packageRoot, execPath }) {
  const root = installRoot(packageRoot);
  if (!root) return [check("install", false, "info", "running from a source checkout or an unpacked folder; there is no install layout to check")];
  const out = [];
  const current = (() => {
    try {
      return fs.readFileSync(join(root, "current"), "utf8").trim();
    } catch {
      return undefined;
    }
  })();
  const here = basename(packageRoot);
  const problems = [];
  if (current === undefined) problems.push("the `current` pointer is missing");
  else if (current !== here) problems.push(`\`current\` points to ${current}, this is ${here}`);
  if (!fs.existsSync(join(root, "ledger.json"))) problems.push("the install ledger is missing");
  out.push(
    problems.length
      ? check("install", false, "warn", `${root}: ${problems.join("; ")}`, "run the installer again, or `qbit update --rollback` if an update went wrong")
      : check("install", false, "pass", `${root}, version ${here} is current`),
  );
  out.push(
    inside(join(root, "runtime"), execPath)
      ? check("runtime", false, "pass", "running on qbit-shell's own Node")
      : check("runtime", false, "warn", `running on ${execPath}, not on the private Node under ${join(root, "runtime")}`, "start qbit through the launcher the installer put on your PATH"),
  );
  return out;
}

function piCheck({ pi, piVersion }) {
  if (pi.error) return check("pi", true, "fail", pi.error, "reinstall qbit-shell: run the installer again");
  const v = piVersion();
  if (!v) return check("pi", true, "fail", `pi ${pi.version} (bundled) did not start`, "reinstall qbit-shell: run the installer again");
  if (!TESTED_PI.includes(v)) return check("pi", true, "warn", `pi ${v} (bundled) is not one of the tested versions (${TESTED_PI.join(", ")})`, "run `qbit update` to get the tested one");
  return check("pi", true, "pass", `pi ${v} (bundled, tested)`);
}

function qbitAiChecks({ fs, qbitAi }) {
  if (qbitAi.error) return [check("qbit-ai", true, "fail", qbitAi.error, "reinstall qbit-shell: run the installer again")];
  const out = [check("qbit-ai", true, "pass", `qbit-ai ${qbitAi.version} (pinned core)`)];
  const list = qbitAi.manifest?.extensions;
  if (!Array.isArray(list)) return [...out, check("extensions", true, "fail", "the qbit-ai core lists no Pi extensions", "reinstall qbit-shell: run the installer again")];
  for (const entry of list) {
    const name = basename(String(entry));
    out.push(
      fs.existsSync(join(qbitAi.root, String(entry)))
        ? check(`extension:${name}`, true, "pass", `${entry} present`)
        : check(`extension:${name}`, true, "fail", `${entry} is missing from ${qbitAi.root}`, "reinstall qbit-shell: run the installer again"),
    );
  }
  return out;
}

function homeCheck(fs, home) {
  let info;
  try {
    info = fs.statSync(home);
  } catch (error) {
    if (error.code === "ENOENT") return check("home", true, "info", `${home} does not exist yet (the first start creates it)`);
    return check("home", true, "fail", `${home}: ${error.message}`, `check the permissions of ${home}`);
  }
  if (!info.isDirectory()) return check("home", true, "fail", `${home} is a file, not a directory`, "move it away or set QBIT_HOME to another folder");
  try {
    fs.accessSync(home, fs.constants.W_OK);
  } catch {
    return check("home", true, "fail", `${home} is not writable`, `give your user write access to ${home}`);
  }
  return check("home", true, "pass", `${home} is writable`);
}

function settingsCheck(fs, home) {
  const r = readJson(fs, join(home, "settings.json"));
  if (r.missing) return check("settings", true, "info", "settings.json: none yet (Pi writes it when you change a setting)");
  if (r.error || r.value === null || typeof r.value !== "object" || Array.isArray(r.value)) {
    return check("settings", true, "fail", `settings.json is not a JSON object${r.error ? ` (${r.error})` : ""}`, "fix the file by hand, or run `qbit backup list` and `qbit backup restore <id>` to go back to a saved copy");
  }
  return check("settings", true, "pass", "settings.json parses");
}

/**
 * Run every check in a fixed order. Inputs: `pi` and `qbitAi` are what resolve.mjs found (or `{ error }`); `find(name)`
 * returns a path or undefined; `piVersion()` the version the bundled Pi reports or undefined; `packageRoot` and `execPath`
 * say where qbit-shell and its Node run from. Returns `{ ok, version, home, counts, checks }`; `ok` is false only when a
 * check with status `fail` exists. Optional things that are absent are `info`, never `warn`: a clean install has no warning.
 */
export function runDoctor({ env, home, packageRoot, execPath = process.execPath, version, nodeVersion, find, piVersion, pi, qbitAi, fs = nodeFs }) {
  void env; // kept in the signature: the report never reads a variable's value, so nothing secret can reach the output
  const checks = [];
  const guard = (id, fn) => {
    try {
      const out = fn();
      checks.push(...(Array.isArray(out) ? out : [out]));
    } catch (error) {
      checks.push(check(id, true, "fail", `check failed unexpectedly: ${error?.message ?? error}`));
    }
  };
  guard("install", () => installChecks({ fs, packageRoot, execPath }));
  guard("pi", () => piCheck({ pi, piVersion }));
  guard("qbit-ai", () => qbitAiChecks({ fs, qbitAi }));
  guard("node", () =>
    nodeAtLeast(nodeVersion)
      ? check("node", true, "pass", `node ${nodeVersion}`)
      : check("node", true, "warn", `node ${nodeVersion}; qbit-shell expects ${MIN_NODE.join(".")} or newer`, "run the installer again to get qbit-shell's own Node"),
  );
  guard("git", () =>
    find("git")
      ? check("git", true, "pass", "git found")
      : check("git", true, "fail", "git not found on PATH; the project workflow needs it", "install git for your system and put it on PATH"),
  );
  guard("home", () => homeCheck(fs, home));
  guard("settings", () => settingsCheck(fs, home));
  guard("rules", () =>
    fs.existsSync(join(home, "AGENTS.md"))
      ? check("rules", false, "info", "AGENTS.md: present in the home (yours)")
      : check("rules", false, "info", `AGENTS.md: none; optional, write your own rules in ${join(home, "AGENTS.md")}`),
  );
  guard("qbit-vault", () =>
    find("qbit-vault")
      ? check("qbit-vault", false, "pass", "qbit-vault found (optional): the credential guard points to it")
      : check("qbit-vault", false, "info", "qbit-vault: not installed (optional); without it the credential guard only blocks"),
  );
  guard("memory", () => {
    const name = MEMORY_TOOLS.find((n) => find(n));
    return name
      ? check("memory", false, "pass", `memory: ${name} found (optional)`)
      : check("memory", false, "info", `memory: not installed (optional); looked for ${MEMORY_TOOLS.join(" or ")} on PATH`);
  });
  // Pi does not say whether a provider is signed in without reading its credential file, which qbit-shell never reads.
  checks.push(check("login", false, "info", "model sign-in is not checked here; run /login if Pi asks"));
  guard("backups", () => {
    const list = listBackups(home, { fs });
    return check("backups", false, "info", `${list.length} snapshot${list.length === 1 ? "" : "s"}${list[0] ? `, newest ${list[0].id}` : ""}`);
  });
  const counts = { pass: 0, info: 0, warn: 0, fail: 0 };
  for (const c of checks) counts[c.status]++;
  return { ok: counts.fail === 0, version, home, counts, checks };
}

const TAG = { pass: "pass", info: "info", warn: "warn", fail: "FAIL" };

/** The text report: a header, one line per check, a `fix:` line under each warning or failure, and a summary. */
export function formatDoctor(report) {
  const lines = [`qbit-shell ${report.version} doctor, home ${report.home}`];
  for (const c of report.checks) {
    lines.push(`${TAG[c.status].padEnd(5)} ${c.id.padEnd(22)} ${c.detail}`);
    if ((c.status === "warn" || c.status === "fail") && c.remedy) lines.push(`      fix: ${c.remedy}`);
  }
  const { pass, info, warn, fail } = report.counts;
  lines.push(`${pass} pass, ${info} info, ${warn} warn, ${fail} fail: ${report.ok ? "healthy enough to run" : "fix the FAIL lines above"}`);
  return lines;
}
