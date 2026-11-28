// The classifier behind the e2e "nothing of the owner's is read" check, with Windows-shaped paths, so it is proven on every OS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ownerReads, strayReads } from "./helpers/reads.mjs";

// Windows spelling (backslashes) of a path written with slashes
const win = (p) => p.split("/").join(String.fromCharCode(92));

const realHome = win("C:/Users/runneradmin");
const base = win("C:/Users/runneradmin/AppData/Local/Temp/qbit-shell-test-hcLzsP");
// as os.tmpdir() spells it on a runner (8.3 short name), next to the realpath the run actually uses
const short = win("C:/Users/RUNNER~1/AppData/Local/Temp/qbit-shell-test-hcLzsP");
const sandboxRoots = [short, base];
const stray = (paths) => strayReads(paths, { realHome, sandboxRoots });

test("a read inside the sandbox is not a stray, even though the sandbox is under the real home", () => {
  assert.deepEqual(stray([win(`${base}/project/.qbit/settings.json`)]), []);
});

test("sandbox match is case-insensitive and accepts either slash and either spelling of the root", () => {
  assert.deepEqual(stray(["c:/users/RunnerAdmin/appdata/local/temp/QBIT-SHELL-TEST-hclzsp/project/.qbit/settings.json"]), []);
  assert.deepEqual(stray([`${short}${win("/home/x")}`]), []);
});

test("a read elsewhere in the real home is a stray", () => {
  const p = win("C:/Users/runneradmin/Documents/notes.txt");
  assert.deepEqual(stray([p]), [p]);
});

test("a sibling folder that merely shares the sandbox name prefix is a stray", () => {
  const p = `${base}-other${win("/file")}`;
  assert.deepEqual(stray([p]), [p]);
});

test("a read of a path outside the real home is not this check's business", () => {
  assert.deepEqual(stray([win("C:/Windows/System32/x.dll")]), []);
});

test("~/.pi and the other owner folders are flagged, in any case; look-alike names are not", () => {
  const folders = [`${realHome}${win("/.pi")}`, `${realHome}${win("/.qbit-ai")}`, `${realHome}${win("/.qbit-shell")}`, `${base}${win("/home/.pi")}`];
  const piRead = win("C:/USERS/RunnerAdmin/.PI/agent/auth.json");
  assert.deepEqual(ownerReads([piRead], folders), [piRead]);
  assert.equal(ownerReads([`${realHome}${win("/.qbit-shell/agent/settings.json")}`], folders).length, 1);
  assert.equal(ownerReads([`${base}${win("/home/.pi/agent/AGENTS.md")}`], folders).length, 1);
  assert.deepEqual(ownerReads([`${realHome}${win("/.pinned/x")}`, `${base}${win("/project/a")}`], folders), []);
});

test("the sandbox exclusion never hides a ~/.pi read: it is an owner read and a stray", () => {
  const p = `${realHome}${win("/.pi/agent/settings.json")}`;
  assert.equal(ownerReads([p], [`${realHome}${win("/.pi")}`]).length, 1);
  assert.deepEqual(stray([p]), [p]);
});

test("with only the 8.3 spelling of the root the long-name read is flagged (why a runner failed and a long-named home passes)", () => {
  const onlyShort = strayReads([`${base}${win("/project/.qbit/settings.json")}`], { realHome, sandboxRoots: [short] });
  assert.equal(onlyShort.length, 1);
});
