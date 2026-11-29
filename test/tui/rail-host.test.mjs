// Unit b1 tests B12-B18 (docs/build/phase6/unit-b-rail.md, guard G1 of 00-plan.md section 4): the layout host that re-hosts Pi's fullscreen root with the rail
// beside the transcript, its fallbacks, and the pin test against the installed Pi.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { HStack, ScrollView, TuiAltScreen, VStack, visibleWidth } from "@earendil-works/pi-tui";
import { renderLayoutFrame } from "@earendil-works/pi-tui/dist/layout.js";
import { LAYOUT_NODE as PI_LAYOUT_NODE } from "@earendil-works/pi-tui/dist/layout-node.js";
import { VERSION } from "@earendil-works/pi-coding-agent";
import { LAYOUT_NODE, PINNED_PI, createRailHost } from "../../extensions/ui/rail-host.ts";

const NODE = Symbol.for("@earendil-works/pi-tui/layout-node");
const widths = { transcript: [], dock: [], rail: [] };
const lines = (tag, n, w, sink) => { sink?.push(w); return Array.from({ length: n }, (_, i) => `${tag}${i}`.padEnd(w, ".").slice(0, w)); };
const doc = { render: (w) => lines("t", 60, w, widths.transcript), invalidate() {} };
const dockBody = { render: (w) => lines("d", 3, w, widths.dock), invalidate() {} };
const railView = { render: (w) => lines("r", 40, w, widths.rail), invalidate() {} };

/** Pi's fullscreen root of the pinned shape, built from the public classes: VStack[ ScrollView, VStack[dock] ]. */
function piRoot() {
  const transcript = new ScrollView(doc, { follow: "end", primary: true });
  const dock = new VStack([{ component: dockBody, shrink: 1, minSize: 0 }]);
  const root = new VStack([{ component: transcript, basis: 0, grow: 1, shrink: 1, minSize: 1 }, { component: dock, basis: "auto", grow: 0, shrink: 1, minSize: 1 }]);
  return { root, transcript, dock };
}
function fakeTui({ columns = 150, rows = 36, mode = "fullscreen", root } = {}) {
  const calls = [];
  const tui = { mode, terminal: { columns, rows }, layoutRoot: root, renders: 0, requestRender() { this.renders++; }, setLayoutRoot(component) { calls.push(component); this.layoutRoot = component; } };
  return { tui, calls };
}
const nodeOf = (component) => component[NODE]();

test("B12 mounting builds VStack[ HStack[ transcript, rail ], dock ] from the root of the pinned shape and installs it with setLayoutRoot", () => {
  const { root, transcript, dock } = piRoot();
  const { tui, calls } = fakeTui({ root });
  const changes = [];
  const host = createRailHost({ rail: railView, onChange: (m) => changes.push(m) });
  host.sync(tui, true);
  assert.equal(calls.length, 1);
  assert.notEqual(tui.layoutRoot, root);
  assert.equal(tui.layoutRoot, host.ours());
  const top = nodeOf(tui.layoutRoot);
  assert.equal(top.type, "vstack");
  assert.equal(top.entries.length, 2);
  const row = nodeOf(top.entries[0].component);
  assert.equal(row.type, "hstack");
  assert.equal(row.entries[0].component, transcript, "Pi's own transcript, not a copy");
  assert.deepEqual([row.entries[0].basis, row.entries[0].grow, row.entries[0].shrink], [0, 1, 1]);
  assert.equal(row.entries[1].component, railView);
  assert.deepEqual([row.entries[1].basis, row.entries[1].grow, row.entries[1].shrink, row.entries[1].minSize], [40, 0, 0, 40]);
  assert.deepEqual([top.entries[0].basis, top.entries[0].grow, top.entries[0].shrink], [0, 1, 1], "the region keeps the original entry's sizing");
  assert.equal(top.entries[1].component, dock);
  assert.equal(top.entries[1].basis, "auto");
  assert.deepEqual(host.status(), { state: "on" });
  assert.deepEqual(changes, [true]);
  host.sync(tui, true);
  host.sync(tui, true);
  assert.equal(calls.length, 1, "every render checks; nothing is rebuilt while the root is ours");
  assert.equal(root[NODE]().entries.length, 2, "Pi's root is left as it was");
});

test("B13 at 139 columns there is no rail and Pi's own root is back; at 140 the rail returns; off in the settings means off at any width", () => {
  const { root } = piRoot();
  const { tui } = fakeTui({ root });
  const changes = [];
  const host = createRailHost({ rail: railView, onChange: (m) => changes.push(m) });
  host.sync(tui, true);
  assert.equal(tui.layoutRoot, host.ours());
  tui.terminal.columns = 139;
  host.sync(tui, true);
  assert.equal(tui.layoutRoot, root);
  assert.deepEqual(host.status(), { state: "off", reason: "columns" });
  tui.terminal.columns = 140;
  host.sync(tui, true);
  assert.equal(tui.layoutRoot, host.ours());
  host.sync(tui, false);
  assert.equal(tui.layoutRoot, root);
  assert.equal(host.status().state, "off");
  assert.deepEqual(changes, [true, false, true, false]);
  for (const columns of [59, 60, 99, 100, 139]) { tui.terminal.columns = columns; host.sync(tui, true); assert.equal(tui.layoutRoot, root, String(columns)); }
});

test("B14 a root that is not of the pinned shape, a regular-mode screen, another Pi version or a missing setLayoutRoot leave Pi alone and say why", () => {
  const plain = { render: () => [], invalidate() {} };
  const three = new VStack([{ component: doc }, { component: dockBody }, { component: railView }]);
  const noScroll = new VStack([{ component: new VStack([{ component: doc }]) }, { component: new VStack([{ component: dockBody }]) }]);
  const dockNotStack = new VStack([{ component: new ScrollView(doc) }, { component: dockBody }]);
  for (const [name, root, reason] of [["no layout node", plain, /layout node/], ["three entries", three, /two entries/], ["no scroll view first", noScroll, /scroll view/], ["dock is not a stack", dockNotStack, /dock/]]) {
    const { tui, calls } = fakeTui({ root });
    const host = createRailHost({ rail: railView });
    host.sync(tui, true);
    assert.equal(tui.layoutRoot, root, name);
    assert.equal(calls.length, 0, name);
    assert.equal(host.status().state, "unavailable", name);
    assert.match(host.status().reason, reason, name);
    host.sync(tui, true);
    assert.equal(calls.length, 0, `${name}: failed for the session, not retried at every render`);
  }
  const regular = fakeTui({ mode: "regular", root: undefined });
  const hostR = createRailHost({ rail: railView });
  hostR.sync(regular.tui, true);
  assert.deepEqual(hostR.status(), { state: "off", reason: "mode" }, "regular mode is not a failure: it has no layout root");
  assert.equal(regular.calls.length, 0);
  const { root } = piRoot();
  const old = fakeTui({ root });
  const hostV = createRailHost({ rail: railView, piVersion: "1.7.0" });
  hostV.sync(old.tui, true);
  assert.equal(old.tui.layoutRoot, root);
  assert.match(hostV.status().reason, new RegExp(`1\\.7\\.0.*${PINNED_PI.replaceAll(".", "\\.")}`));
  const bare = fakeTui({ root });
  delete bare.tui.setLayoutRoot;
  const hostB = createRailHost({ rail: railView });
  hostB.sync(bare.tui, true);
  assert.match(hostB.status().reason, /setLayoutRoot/);
});

test("B15 an exception while mounting restores the original root and marks the host failed for the session", () => {
  const { root } = piRoot();
  const { tui, calls } = fakeTui({ root });
  const real = tui.setLayoutRoot;
  let boom = true;
  tui.setLayoutRoot = function (component) { calls.push(component); if (boom && component !== root) throw new Error("layout exploded"); return real.call(this, component); };
  const changes = [];
  const host = createRailHost({ rail: railView, onChange: (m) => changes.push(m) });
  assert.doesNotThrow(() => host.sync(tui, true));
  assert.equal(tui.layoutRoot, root);
  assert.equal(calls.at(-1), root, "the original was put back");
  assert.deepEqual(host.status(), { state: "unavailable", reason: "layout exploded" });
  boom = false;
  const before = calls.length;
  host.sync(tui, true);
  assert.equal(calls.length, before, "no second attempt");
  assert.ok(!changes.includes(true), "the rail was never reported as drawn");
  // a render that throws inside the rail is not the host's business, but a throwing restore never escapes either
  const { root: r2 } = piRoot();
  const t2 = fakeTui({ root: r2 }).tui;
  t2.setLayoutRoot = () => { throw new Error("always"); };
  const h2 = createRailHost({ rail: railView });
  assert.doesNotThrow(() => h2.sync(t2, true));
  assert.equal(h2.status().state, "unavailable");
});

test("B16 when Pi re-mounts its own root (a switch between regular and fullscreen) the next render installs ours again", () => {
  const first = piRoot();
  const { tui, calls } = fakeTui({ root: first.root });
  const host = createRailHost({ rail: railView });
  host.sync(tui, true);
  const ours = tui.layoutRoot;
  // Pi's own root comes back (same object), as in mountInteractiveTui
  tui.layoutRoot = first.root;
  host.sync(tui, true);
  assert.notEqual(tui.layoutRoot, first.root);
  assert.equal(nodeOf(nodeOf(tui.layoutRoot).entries[0].component).entries[0].component, first.transcript);
  // to regular mode and back, with a new root object
  tui.mode = "regular"; tui.layoutRoot = undefined;
  host.sync(tui, true);
  assert.equal(host.mounted(), false);
  assert.equal(tui.layoutRoot, undefined);
  const second = piRoot();
  tui.mode = "fullscreen"; tui.layoutRoot = second.root;
  host.sync(tui, true);
  assert.equal(host.mounted(), true);
  assert.equal(nodeOf(nodeOf(tui.layoutRoot).entries[0].component).entries[0].component, second.transcript, "built from the root Pi has now, not the old one");
  assert.ok(calls.length >= 3 && ours !== tui.layoutRoot);
  // the other way: ours is still installed after a switch that Pi did not complete
  const again = tui.layoutRoot;
  host.sync(tui, true);
  assert.equal(tui.layoutRoot, again);
});

test("B17 through Pi's own layout engine at 150 x 36: the transcript is 110 cells wide beside the 40-cell rail, the dock keeps all 150, and at 139 the transcript takes everything", () => {
  const { root } = piRoot();
  const { tui } = fakeTui({ root });
  const host = createRailHost({ rail: railView });
  host.sync(tui, true);
  widths.transcript.length = widths.dock.length = widths.rail.length = 0;
  const frame = renderLayoutFrame(tui.layoutRoot, 150, 36, () => {});
  assert.equal(frame.lines.length, 36);
  for (const [y, line] of frame.lines.entries()) assert.equal(visibleWidth(line), 150, `row ${y + 1}`);
  assert.ok(widths.transcript.includes(110) && !widths.transcript.includes(150), `transcript widths ${widths.transcript}`);
  assert.ok(widths.dock.every((w) => w === 150), `dock widths ${widths.dock}`);
  assert.ok(widths.rail.every((w) => w === 40));
  const bare = (s) => s.replace(/\x1b\[[0-9;]*m|\x1b\]8;;[^\x07]*\x07/g, "");
  assert.match(bare(frame.lines[0]), /^t\d+\.+r0\.+$/, "transcript, then the rail");
  assert.equal(bare(frame.lines[0]).indexOf("r0"), 110);
  assert.match(bare(frame.lines[33]), /^d0\.+$/, "the dock rows are full width, under both");
  widths.transcript.length = 0;
  tui.terminal.columns = 139;
  host.sync(tui, true);
  renderLayoutFrame(tui.layoutRoot, 139, 36, () => {});
  assert.ok(widths.transcript.every((w) => w === 139), `at 139 the transcript is whole: ${widths.transcript}`);
});

test("B18 pin test, guard G1: the installed Pi still has the private layout root field, the public setLayoutRoot, the layout-node symbol and the root shape the host re-hosts", async () => {
  assert.equal(VERSION, PINNED_PI, "Pi was bumped: re-prove this surface, then change PINNED_PI");
  assert.equal(LAYOUT_NODE, PI_LAYOUT_NODE, "the layout-node symbol is the global Symbol.for key");
  const pkg = dirname(fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent")));
  const { createChatViewport } = await import(pathToFileURL(join(pkg, "modes/interactive/chat-viewport.js")).href);
  const part = (name) => ({ render: () => [name], invalidate() {} });
  const viewport = createChatViewport({ document: part("doc"), pendingMessages: part("p"), status: part("s"), widgetsAbove: part("wa"), editor: part("e"), widgetsBelow: part("wb"), footer: part("f") });
  assert.ok(viewport.transcript instanceof ScrollView && viewport.root instanceof VStack, "createChatViewport returns { transcript, root }");
  const top = viewport.root[PI_LAYOUT_NODE]();
  assert.deepEqual([top.type, top.entries.length, top.entries[0].component[NODE]().type, top.entries[1].component[NODE]().type], ["vstack", 2, "scroll", "vstack"]);
  assert.equal(top.entries[0].component, viewport.transcript);
  const terminal = { columns: 150, rows: 36, start() {}, stop() {}, write() {}, hideCursor() {}, showCursor() {}, setTitle() {}, onResize() {}, kittyProtocolActive: false };
  const tui = new TuiAltScreen(terminal);
  assert.equal(tui.mode, "fullscreen");
  assert.ok("layoutRoot" in tui || (tui.setLayoutRoot(viewport.root), "layoutRoot" in tui), "the private field is named layoutRoot");
  assert.equal(typeof tui.setLayoutRoot, "function");
  tui.setLayoutRoot(viewport.root);
  assert.equal(tui.layoutRoot, viewport.root, "setLayoutRoot stores the root in the field the host reads");
  const host = createRailHost({ rail: railView });
  host.sync(tui, true);
  assert.deepEqual(host.status(), { state: "on" }, "the host accepts Pi's real root");
  assert.notEqual(tui.layoutRoot, viewport.root);
  const frame = renderLayoutFrame(tui.layoutRoot, 150, 36, () => {});
  assert.equal(frame.lines.length, 36);
  assert.equal(frame.primaryScrollView, viewport.transcript[PI_LAYOUT_NODE]().state, "the transcript is still Pi's primary scroll view");
  tui.terminal.columns = 100;
  host.sync(tui, true);
  assert.equal(tui.layoutRoot, viewport.root, "unmounting puts Pi's root back");
});
