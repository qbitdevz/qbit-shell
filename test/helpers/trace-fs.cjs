// Test-only preload (NODE_OPTIONS=--require). Appends every path handed to a filesystem call to QBIT_TRACE_FILE.
// It is inherited by child processes, so the bundled Pi probe is traced too. It records; it never blocks.
const fs = require("node:fs");
const { syncBuiltinESMExports } = require("node:module");
const out = process.env.QBIT_TRACE_FILE;
if (out) {
  const append = fs.appendFileSync.bind(fs);
  const note = (p) => {
    try {
      const s = typeof p === "string" ? p : Buffer.isBuffer(p) ? p.toString() : p instanceof URL ? p.pathname : undefined;
      if (s) append(out, s + "\n");
    } catch {}
  };
  const names = ["openSync", "readFileSync", "statSync", "lstatSync", "existsSync", "readdirSync", "accessSync", "opendirSync", "createReadStream", "open", "readFile", "stat", "lstat", "readdir", "access", "exists"];
  for (const n of names) {
    const orig = fs[n];
    if (typeof orig === "function") fs[n] = function (...a) { note(a[0]); return orig.apply(this, a); };
  }
  for (const n of ["open", "readFile", "stat", "lstat", "readdir", "access"]) {
    const orig = fs.promises[n];
    if (typeof orig === "function") fs.promises[n] = function (...a) { note(a[0]); return orig.apply(this, a); };
  }
  syncBuiltinESMExports(); // the launcher is ESM: its named imports of node:fs must see the patched functions
}
