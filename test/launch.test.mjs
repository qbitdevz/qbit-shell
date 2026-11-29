import { test } from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { buildLaunch, resolveHome } from "../bin/launch.mjs";

const userHome = resolve("/users/someone");
const base = { userHome, piCli: resolve("/pkg/pi/cli.js"), qbitAiRoot: resolve("/pkg/qbit-ai"), shellRoot: resolve("/pkg/shell") };

test("home is ~/.qbit-shell/agent by default", () => {
  assert.equal(resolveHome({}, userHome), join(userHome, ".qbit-shell", "agent"));
});

test("QBIT_HOME overrides the home", () => {
  assert.equal(resolveHome({ QBIT_HOME: resolve("/data/q") }, userHome), resolve("/data/q"));
});

test("home inside ~/.pi is refused, also the folder itself", () => {
  assert.throws(() => resolveHome({ QBIT_HOME: join(userHome, ".pi", "agent") }, userHome), /\.pi/);
  assert.throws(() => resolveHome({ QBIT_HOME: join(userHome, ".pi") }, userHome), /\.pi/);
  assert.doesNotThrow(() => resolveHome({ QBIT_HOME: join(userHome, ".pi-other") }, userHome));
});

test("launch runs the current node on the bundled Pi cli and loads qbit-ai, then the shell package, with -e", () => {
  const l = buildLaunch({ ...base, env: {}, argv: ["--foo", "bar"] });
  assert.equal(l.command, process.execPath);
  assert.deepEqual(l.args, [base.piCli, "-e", base.qbitAiRoot, "-e", base.shellRoot, "--foo", "bar"]);
  assert.equal(l.env.PI_CODING_AGENT_DIR, join(userHome, ".qbit-shell", "agent"));
  assert.equal(l.home, l.env.PI_CODING_AGENT_DIR);
});

test("Pi install telemetry and its version check are off by default (PI_TELEMETRY, PI_SKIP_VERSION_CHECK)", () => {
  const l = buildLaunch({ ...base, env: {}, argv: [] });
  assert.equal(l.env.PI_TELEMETRY, "0");
  assert.equal(l.env.PI_SKIP_VERSION_CHECK, "1");
});

test("a value the user set explicitly is kept", () => {
  const l = buildLaunch({ ...base, env: { PI_TELEMETRY: "1" }, argv: [] });
  assert.equal(l.env.PI_TELEMETRY, "1");
});

test("a PI_CODING_AGENT_DIR from outside never wins over the qbit-shell home", () => {
  const l = buildLaunch({ ...base, env: { PI_CODING_AGENT_DIR: join(userHome, ".pi", "agent") }, argv: [] });
  assert.equal(l.env.PI_CODING_AGENT_DIR, join(userHome, ".qbit-shell", "agent"));
});

test("the Pi child gets QBIT_PI_COMMAND: [node, bundled Pi cli] as a JSON array, so workers start the bundled Pi", () => {
  const l = buildLaunch({ ...base, env: {}, argv: [] });
  assert.deepEqual(JSON.parse(l.env.QBIT_PI_COMMAND), [process.execPath, base.piCli]);
  assert.deepEqual(l.notes, []);
});

test("a valid QBIT_PI_COMMAND the user set is kept", () => {
  const mine = JSON.stringify(["/opt/node", "/opt/pi/cli.js"]);
  const l = buildLaunch({ ...base, env: { QBIT_PI_COMMAND: mine }, argv: [] });
  assert.equal(l.env.QBIT_PI_COMMAND, mine);
  assert.deepEqual(l.notes, []);
});

test("an invalid QBIT_PI_COMMAND is replaced and one line says so (triangulation)", () => {
  for (const bad of ["pi", "not json", "{}", "[]", '["node", ""]', "[1]", '["a\\nb"]', "null"]) {
    const l = buildLaunch({ ...base, env: { QBIT_PI_COMMAND: bad }, argv: [] });
    assert.deepEqual(JSON.parse(l.env.QBIT_PI_COMMAND), [process.execPath, base.piCli], bad);
    assert.equal(l.notes.length, 1, bad);
    assert.match(l.notes[0], /QBIT_PI_COMMAND/);
    assert.ok(!l.notes[0].includes("\n"));
  }
});

test("an empty QBIT_PI_COMMAND counts as unset: replaced, no note", () => {
  const l = buildLaunch({ ...base, env: { QBIT_PI_COMMAND: "" }, argv: [] });
  assert.deepEqual(JSON.parse(l.env.QBIT_PI_COMMAND), [process.execPath, base.piCli]);
  assert.deepEqual(l.notes, []);
});
