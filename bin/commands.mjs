// qbit-shell's own command words that start no model: `doctor` and `backup`. A word is a command only as the FIRST
// argument and only with its own flags; everything else goes to Pi unchanged. (`setup` and `--version` stay in setup.mjs.)
import { listBackups, restoreBackup } from "./backup.mjs";
import { formatDoctor, runDoctor } from "./doctor.mjs";

const USAGE = "usage: qbit backup list [--json] | qbit backup restore <id>";

/** The command named by `argv`, or undefined when the arguments belong to Pi. */
export function parseCommand(argv) {
  const [word, ...rest] = argv;
  if (word === "doctor") {
    if (rest.length === 0) return { name: "doctor", json: false };
    if (rest.length === 1 && rest[0] === "--json") return { name: "doctor", json: true };
    return undefined;
  }
  if (word === "backup") {
    const usage = { name: "backup", action: "usage" };
    if (rest[0] === "list") {
      if (rest.length === 1) return { name: "backup", action: "list", json: false };
      return rest.length === 2 && rest[1] === "--json" ? { name: "backup", action: "list", json: true } : usage;
    }
    if (rest[0] === "restore") return rest.length === 2 && !rest[1].startsWith("-") ? { name: "backup", action: "restore", id: rest[1] } : usage;
    return usage;
  }
  return undefined;
}

/**
 * Run a parsed command and return its exit code. `ctx` carries what the launcher already resolved: `home`, `packageRoot`,
 * `version`, `pi`, `qbitAi`, `env`, `find(name)`, `piVersion()`, `out(line)`, `err(line)`. Neither command creates the home.
 */
export function runCommand(c, ctx) {
  const { home, out, err } = ctx;
  if (c.name === "doctor") {
    const report = runDoctor({
      env: ctx.env,
      home,
      packageRoot: ctx.packageRoot,
      version: ctx.version,
      nodeVersion: process.versions.node,
      find: ctx.find,
      piVersion: ctx.piVersion,
      pi: ctx.pi,
      qbitAi: ctx.qbitAi,
    });
    if (c.json) out(JSON.stringify({ ok: report.ok, version: report.version, home: report.home, counts: report.counts, checks: report.checks }, null, 2));
    else for (const line of formatDoctor(report)) out(line);
    return report.ok ? 0 : 1;
  }
  if (c.action === "usage") {
    err(USAGE);
    return 2;
  }
  if (c.action === "list") {
    const list = listBackups(home);
    if (c.json) out(JSON.stringify(list, null, 2));
    else if (list.length === 0) out("no backups");
    else for (const m of list) out(`${m.id}  ${m.createdAt}  ${m.reason}  ${m.files.filter((f) => f.existed).length} files`);
    return 0;
  }
  try {
    const r = restoreBackup({ home, id: c.id });
    out(`restored ${r.restored.length ? r.restored.join(", ") : "nothing"} from ${r.id}`);
    if (r.skipped.length) out(`left alone (absent when the backup was taken): ${r.skipped.join(", ")}`);
    if (r.before) out(`the state before the restore is saved as ${r.before}`);
    return 0;
  } catch (error) {
    err(error.message);
    return 1;
  }
}
