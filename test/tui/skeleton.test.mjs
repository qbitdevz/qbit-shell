// Unit a2 tests A25-A28 (the skeleton), plus the state bus and the theme choice it registers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import qbitShell, { createShell, registerUnits } from "../../extensions/qbit-shell.ts";
import { createBus, tierOf } from "../../extensions/state/bus.ts";
import { resolveTheme } from "../../extensions/ui/theme.ts";
import { SCHEMA, settingsPath } from "../../extensions/state/store.ts";
import { resolvePi, resolveQbitAi, resolveShellRoot } from "../../bin/resolve.mjs";
import { buildLaunch } from "../../bin/launch.mjs";
import { cli, root, sandbox } from "../helpers/env.mjs";
import { declareProvider, startScriptedProvider, text } from "../helpers/scripted-provider.mjs";

/** A stand-in for Pi's ExtensionAPI that records handlers and refuses every other method. */
function fakePi(settings = {}) {
  const handlers = {};
  const pi = new Proxy({ on: (event, fn) => (handlers[event] ??= []).push(fn), registerCommand() {}, registerShortcut() {}, getSettings: () => settings, getThinkingLevel: () => "off", getSessionName: () => undefined }, {
    get: (t, k) => (k in t ? t[k] : () => { throw new Error(`the shell called pi.${String(k)}`); }),
  });
  const fire = async (event, ctx) => { for (const fn of handlers[event] ?? []) assert.equal(await fn({ type: event, reason: "startup" }, ctx), undefined, `${event} returned something`); };
  return { pi, handlers, fire };
}
const tuiCtx = (calls = []) => ({
  hasUI: true, mode: "tui", model: { id: "m" }, getContextUsage: () => undefined, sessionManager: { getEntries: () => [] },
  ui: { notify: (m, l) => calls.push(["notify", m, l]), setTheme: (n) => (calls.push(["setTheme", n]), { success: true }), theme: { getColorMode: () => "truecolor" },
    getEditorComponent: () => undefined, setEditorComponent() {}, setFooter() {}, setWidget() {}, setWorkingVisible() {}, setTitle() {}, setHeader() {} },
});
const home = () => join(sandbox().base, "agent");

test("tier edges: 140 and up wide, 60 to 139 narrow, under 60 phone", () => {
  assert.deepEqual([200, 140, 139, 100, 99, 60, 59, 44, 20].map(tierOf), ["wide", "wide", "narrow", "narrow", "narrow", "narrow", "phone", "phone", "phone"]);
});

test("the bus: publish merges, bumps the revision only on a change, derives the tier, freezes the snapshot, survives a throwing listener", () => {
  const bus = createBus();
  const seen = [];
  bus.subscribe(() => { throw new Error("bad listener"); });
  bus.subscribe((s, rev) => seen.push([s.phase, s.tier, rev]));
  assert.equal(bus.get().phase, "idle");
  assert.equal(bus.revision(), 0);
  bus.publish({ phase: "working", width: 150 });
  bus.publish({ phase: "working" });
  bus.publish({ width: 44 });
  assert.deepEqual(seen, [["working", "wide", 1], ["working", "phone", 2]]);
  assert.equal(bus.revision(), 2);
  assert.throws(() => { bus.get().phase = "x"; }, TypeError);
  const off = bus.subscribe(() => seen.push("late"));
  off();
  bus.publish({ phase: "waiting" });
  assert.ok(!seen.includes("late"));
});

test("A25 a unit that throws does not stop the others; one warning per failure, only with a UI", async () => {
  const { pi, fire } = fakePi();
  const ran = [];
  const units = [{ name: "broken", register: () => { throw new Error("boom"); } }, { name: "fine", register: () => ran.push("fine") }, { name: "also-broken", register: () => { throw new Error("bang"); } }];
  const failed = registerUnits(pi, {}, units);
  assert.deepEqual([failed, ran], [["broken", "also-broken"], ["fine"]]);
  const calls = [];
  const ctx = tuiCtx(calls);
  await fire("session_start", ctx);
  await fire("session_start", ctx);
  assert.deepEqual(calls.map((c) => c[2]), ["warning", "warning"]);
  assert.match(calls[0][1], /broken.*boom/);
  assert.match(calls[1][1], /also-broken.*bang/);
});

test("A28 print and JSON modes touch no UI; RPC draws nothing (no theme, no custom component)", async () => {
  const dead = new Proxy({}, { get: () => { throw new Error("ui used without a UI"); } });
  const s = fakePi();
  createShell(s.pi, { home: home(), env: {} });
  await s.fire("session_start", { hasUI: false, mode: "print", ui: dead });
  await s.fire("session_start", { hasUI: false, mode: "json", ui: dead });
  const calls = [];
  const rpc = tuiCtx(calls);
  await s.fire("session_start", { ...rpc, mode: "rpc" });
  assert.deepEqual(calls, []);
});

test("the shell adds no model-facing byte: it listens to session, agent and prompt events only, and registers no tool or prompt hook (its one command, /qbit:resume, only switches session files)", async () => {
  const s = fakePi();
  createShell(s.pi, { home: home(), env: {} });
  assert.deepEqual(Object.keys(s.handlers).sort(), ["agent_end", "agent_settled", "agent_start", "message_end", "model_select", "session_shutdown", "session_start", "thinking_level_select", "tool_execution_end", "tool_execution_start", "ui_prompt_end", "ui_prompt_start"]);
  for (const hook of ["before_agent_start", "context", "before_provider_request", "tool_call", "tool_result", "input"]) assert.ok(!s.handlers[hook], `no ${hook} handler: it could change what the model sees`);
  await s.fire("session_start", tuiCtx());
});

test("theme: dark by default, light when stored, never over a theme the user's Pi settings already name", () => {
  const dark = { theme: "dark" }, light = { theme: "light" };
  assert.deepEqual(resolveTheme(dark, {}), { name: "qbit-dark", apply: true, why: "default (dark)" });
  assert.deepEqual(resolveTheme(light, {}), { name: "qbit-light", apply: true, why: "chosen in qbit-shell.json (light)" });
  const mine = resolveTheme(light, { theme: "solarized" });
  assert.equal(mine.apply, false);
  assert.match(mine.why, /solarized/);
});

test("session_start in the TUI selects the theme; a stored light theme and a Pi theme of the user's are respected", async () => {
  const h = home();
  const run = async (settings) => { const calls = []; const s = fakePi(settings); createShell(s.pi, { home: h, env: {} }); await s.fire("session_start", tuiCtx(calls)); return calls; };
  assert.deepEqual(await run({}), [["setTheme", "qbit-dark"]]);
  assert.deepEqual(await run({ theme: "mine" }), []);
  mkdirSync(h, { recursive: true });
  writeFileSync(settingsPath(h), JSON.stringify({ schema: SCHEMA, theme: "light" }));
  assert.deepEqual(await run({}), [["setTheme", "qbit-light"]]);
});

test("a malformed qbit-shell.json is reported once as a warning and the defaults apply", async () => {
  const h = home();
  mkdirSync(h, { recursive: true });
  writeFileSync(settingsPath(h), "{nope");
  const s = fakePi();
  const deps = createShell(s.pi, { home: h, env: {} });
  const calls = [];
  await s.fire("session_start", tuiCtx(calls));
  assert.ok(calls.some((c) => c[0] === "notify" && c[2] === "warning" && /qbit-shell\.json/.test(c[1])));
  assert.equal(deps.bus.get().language, "es");
  assert.equal(readFileSync(settingsPath(h), "utf8"), "{nope");
});

test("the package manifest lists the entry and the themes, and they exist; the default export is a function", () => {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  assert.deepEqual(pkg.pi, { extensions: ["./extensions/qbit-shell.ts"], themes: ["./themes/*.json"] });
  assert.ok(existsSync(join(root, "extensions/qbit-shell.ts")) && existsSync(join(root, "themes/qbit-dark.json")));
  assert.equal(typeof qbitShell, "function");
  assert.equal(resolveShellRoot(), root);
});

test("A26 launch passes both packages as -e, qbit-ai first so its guards register first", () => {
  const l = buildLaunch({ env: {}, argv: ["--x"], userHome: "/u", piCli: "/p/cli.js", qbitAiRoot: "/q", shellRoot: "/s" });
  assert.deepEqual(l.args.slice(1, 6), ["-e", "/q", "-e", "/s", "--x"]);
  assert.throws(() => buildLaunch({ env: {}, argv: [], userHome: "/u", piCli: "/p", qbitAiRoot: "/q" }), /shell/);
});

// --- A27: the differential run: the first request to the model is the same with and without the shell ---
async function firstRequest(args, env, cwd) {
  const provider = await startScriptedProvider(() => text("ok"));
  try {
    const model = declareProvider(env.QBIT_HOME, provider.baseUrl);
    const child = spawn(process.execPath, args(model), { env, cwd, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stderr.on("data", (d) => (err += d));
    child.stdout.on("data", (d) => { out += d; if (out.includes('"agent_end"')) child.stdin.end(); });
    const done = new Promise((ok) => child.on("close", ok));
    child.stdin.write(JSON.stringify({ type: "prompt", message: "say ok" }) + "\n");
    const timer = setTimeout(() => child.kill(), 50_000);
    const code = await done;
    clearTimeout(timer);
    assert.equal(code, 0, err.slice(-1500) + out.slice(-800));
    return { body: provider.requests[0].body, out };
  } finally {
    await provider.close();
  }
}

test("A27 the first request to the model is byte-identical with and without the shell package (scripted provider)", { timeout: 120_000 }, async () => {
  const s = sandbox();
  const project = join(s.base, "project");
  mkdirSync(project, { recursive: true });
  spawnSync("git", ["init", "-q"], { cwd: project, env: s.env });
  mkdirSync(s.qbitHome, { recursive: true });
  writeFileSync(settingsPath(s.qbitHome), "{nope"); // makes the shell visible: it answers a bad settings file with one warning, which RPC mode prints
  const env = { ...s.env, PI_OFFLINE: "1", QBIT_MEMORY: "off", PI_CODING_AGENT_DIR: s.qbitHome };
  delete env.QBIT_PI_COMMAND;
  const base = ["--mode", "rpc", "--no-skills", "--model"];
  const pi = resolvePi(), core = resolveQbitAi();
  const withShell = await firstRequest((model) => [cli, ...base, model], env, project);
  const without = await firstRequest((model) => [pi.cli, "-e", core.root, ...base, model], env, project);
  assert.ok(withShell.out.includes("qbit-shell.json"), "the shell package did not load in the run with it");
  assert.ok(!without.out.includes("qbit-shell.json"), "the shell package loaded in the run without it");
  assert.equal(JSON.stringify(withShell.body), JSON.stringify(without.body));
  assert.ok(JSON.stringify(withShell.body).includes("R01 Read-only by default."), "qbit-ai's rules are in both, so the comparison is not vacuous");
});
