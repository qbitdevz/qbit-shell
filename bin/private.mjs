// Make a path readable by the current user only (docs/build/phase2/unit-d-backups.md, owner decision S4.3).
//
// POSIX: chmod 0700 for a folder, 0600 for a file.
// Windows: there are no mode bits, so the ACL is rewritten with the system's `icacls`: inheritance is removed and a single
// entry is granted, full control to the current user's SID (found with `whoami /user`), marked (OI)(CI) so that files and
// folders below take it by inheritance, those that exist already and those created later. That drops the entries for SYSTEM,
// Administrators and Users on that folder: the user can still read, change and delete it; other accounts, and a tool
// running as SYSTEM, cannot.
// `/inheritance:r` only drops the inherited entries; an entry the folder already carries explicitly (a runner profile can)
// stays. So the ACL is then listed and every entry that is not the current user's is removed, and the result is read back:
// it must be exactly one entry, the user's, with full control, or the call throws. A child of a restricted folder
// (`inherited: true`) is only read back (one `icacls` call); it is rewritten only if it is not already exactly that.
// (`/T` is not used: it would strip the inherited entries of files and then apply a folder-only entry to them, leaving
// files nobody can read.)
// Both tools run from %SystemRoot%\System32, never found through PATH.
//
// It fails closed: when it cannot restrict the path it throws, and the caller must not put a secret there. The message
// names the path only; the output of the tools is never copied into it.
import { spawnSync } from "node:child_process";
import * as nodeFs from "node:fs";
import { win32 } from "node:path";

const defaultRun = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: "utf8", shell: false, windowsHide: true, timeout: 60_000 });
  return { status: r.status, stdout: r.stdout ?? "" };
};

const fail = (path) => new Error(`qbit-shell: could not restrict ${path} to the current user; nothing was stored there`);

const system32 = (env) => win32.join(env.SystemRoot ?? env.windir ?? "C:\\Windows", "System32");

function whoami({ run, env }) {
  const r = run(win32.join(system32(env), "whoami.exe"), ["/user", "/fo", "csv", "/nh"]);
  return r.status === 0 ? (r.stdout ?? "") : undefined;
}

/** The current user's SID from `whoami /user /fo csv /nh` (`"DOMAIN\\user","S-1-5-21-..."`), or undefined. */
export function currentSid({ run = defaultRun, env = process.env } = {}) {
  return /S-1-\d+(?:-\d+)+/.exec(whoami({ run, env }) ?? "")?.[0];
}

const ACE = /^(.+?):((?:\([^)]+\))+)$/;

/** The entries of an `icacls <path>` listing: [{ who, rights }]. The path prefix of the first line is dropped. */
export function parseAcl(stdout, path) {
  const out = [];
  for (const raw of String(stdout ?? "").split(/\r?\n/)) {
    let line = raw.trim();
    if (path && line.toLowerCase().startsWith(`${path.toLowerCase()} `)) line = line.slice(path.length).trim();
    const m = ACE.exec(line);
    if (m && !/^Mandatory Label\\/i.test(m[1])) out.push({ who: m[1].trim(), rights: m[2] });
  }
  return out;
}

/**
 * Restrict `path` to the current user. `dir` says it is a folder; `inherited` says its parent already carries the
 * restricted ACL (Windows: it is only verified, and rewritten if it is not exactly the user's entry). `platform`, `run`,
 * `env` and `fs` are test seams.
 */
export function makePrivate(path, { dir = false, inherited = false, platform = process.platform, run = defaultRun, env = process.env, fs = nodeFs } = {}) {
  if (platform !== "win32") {
    fs.chmodSync(path, dir ? 0o700 : 0o600);
    return;
  }
  const who = whoami({ run, env });
  const sid = /S-1-\d+(?:-\d+)+/.exec(who ?? "")?.[0];
  const me = /^"([^"]+)"/.exec((who ?? "").trim())?.[1]?.toLowerCase();
  if (!sid || !me) throw fail(path);
  const icacls = win32.join(system32(env), "icacls.exe");
  const list = () => {
    const r = run(icacls, [path]);
    return r.status === 0 ? parseAcl(r.stdout, path) : undefined;
  };
  const exact = (aces) => aces?.length === 1 && aces[0].who.toLowerCase() === me && aces[0].rights.includes("(F)");
  if (inherited && exact(list())) return;

  if (run(icacls, [path, "/inheritance:r", "/Q"]).status !== 0) throw fail(path);
  const before = list();
  if (!before) throw fail(path);
  for (const ace of before) {
    if (ace.who.toLowerCase() === me) continue;
    const target = /^S-1-\d+(?:-\d+)+$/.test(ace.who) ? `*${ace.who}` : ace.who;
    if (run(icacls, [path, "/remove", target, "/Q"]).status !== 0) throw fail(path);
  }
  if (run(icacls, [path, "/grant:r", `*${sid}:${dir ? "(OI)(CI)F" : "F"}`, "/Q"]).status !== 0) throw fail(path);
  if (!exact(list())) throw fail(path);
}
