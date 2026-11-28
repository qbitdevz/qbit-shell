import { test } from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { buildLaunch, resolveHome } from "../bin/launch.mjs";

const userHome = resolve("/users/someone");
const base = { userHome, piCli: resolve("/pkg/pi/cli.js"), qbitAiRoot: resolve("/pkg/qbit-ai") };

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

test("launch runs the current node on the bundled Pi cli and loads qbit-ai with -e", () => {
  const l = buildLaunch({ ...base, env: {}, argv: ["--foo", "bar"] });
  assert.equal(l.command, process.execPath);
  assert.deepEqual(l.args, [base.piCli, "-e", base.qbitAiRoot, "--foo", "bar"]);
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
