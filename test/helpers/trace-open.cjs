// Test-only preload (NODE_OPTIONS=--require). Appends to QBIT_OPEN_TRACE_FILE the path of every call that OPENS or READS
// a file whose name is in QBIT_WATCH_NAMES (comma separated, lower case). A stat is not an open and is not recorded.
// It records; it never blocks.
//
// `module.syncBuiltinESMExports()` matters: the launcher is an ES module and its `import { readFileSync } from "node:fs"`
// bindings would otherwise keep pointing at the unpatched functions, so the trace would miss exactly the calls we want.
const fs = require("node:fs");
const { syncBuiltinESMExports } = require("node:module");
const out = process.env.QBIT_OPEN_TRACE_FILE;
const watch = (process.env.QBIT_WATCH_NAMES || "").split(",").filter(Boolean);
if (out && watch.length) {
  const append = fs.appendFileSync.bind(fs);
  const note = (kind, p) => {
    try {
      const s = typeof p === "string" ? p : Buffer.isBuffer(p) ? p.toString() : p instanceof URL ? p.pathname : undefined;
      if (s && watch.some((n) => s.split(/[\\/]/).pop().toLowerCase() === n)) append(out, `${kind} ${s}\n`);
    } catch (e) {
      process.stderr.write(`trace-open: ${e.message}\n`);
    }
  };
  for (const n of ["openSync", "readFileSync", "createReadStream", "copyFileSync", "cpSync", "open", "readFile", "copyFile", "cp", "opendirSync"]) {
    const orig = fs[n];
    if (typeof orig === "function") {
      fs[n] = function (...a) {
        note(n, a[0]);
        return orig.apply(this, a);
      };
    }
  }
  for (const n of ["open", "readFile", "copyFile", "cp"]) {
    const orig = fs.promises[n];
    if (typeof orig === "function") {
      fs.promises[n] = function (...a) {
        note("promises." + n, a[0]);
        return orig.apply(this, a);
      };
    }
  }
  syncBuiltinESMExports();
}
