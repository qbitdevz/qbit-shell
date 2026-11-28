// Make a path readable by the current user only (docs/build/phase2/unit-d-backups.md, owner decision S4.3).
//
// POSIX: chmod 0700 for a folder, 0600 for a file.
// Windows: there are no mode bits, so the ACL is rewritten with the system's `icacls`: inheritance is removed and a single
// entry is granted, full control to the current user's SID (found with `whoami /user`), marked (OI)(CI) so that files and
// folders below take it by inheritance, those that exist already and those created later. That drops the entries for SYSTEM,
// Administrators and Users on that folder: the user can still read, change and delete it; other accounts, and a tool
// running as SYSTEM, cannot. So only the root of the tree needs the call (`inherited: true` skips it for a child).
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

/** The current user's SID from `whoami /user /fo csv /nh` (`"DOMAIN\\user","S-1-5-21-..."`), or undefined. */
export function currentSid({ run = defaultRun, env = process.env } = {}) {
  const system32 = win32.join(env.SystemRoot ?? env.windir ?? "C:\\Windows", "System32");
  const r = run(win32.join(system32, "whoami.exe"), ["/user", "/fo", "csv", "/nh"]);
  return r.status === 0 ? /S-1-\d+(?:-\d+)+/.exec(r.stdout ?? "")?.[0] : undefined;
}

/**
 * Restrict `path` to the current user. `dir` says it is a folder; `inherited` says its parent already carries the
 * restricted ACL (Windows only: nothing to do). `platform`, `run`, `env` and `fs` are test seams.
 */
export function makePrivate(path, { dir = false, inherited = false, platform = process.platform, run = defaultRun, env = process.env, fs = nodeFs } = {}) {
  if (platform !== "win32") {
    fs.chmodSync(path, dir ? 0o700 : 0o600);
    return;
  }
  if (inherited) return;
  const sid = currentSid({ run, env });
  if (!sid) throw fail(path);
  const icacls = win32.join(env.SystemRoot ?? env.windir ?? "C:\\Windows", "System32", "icacls.exe");
  const args = [path, "/inheritance:r", "/grant:r", `*${sid}:${dir ? "(OI)(CI)F" : "F"}`, "/Q"];
  if (run(icacls, args).status !== 0) throw fail(path);
}
