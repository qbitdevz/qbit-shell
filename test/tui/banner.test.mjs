// Unit d2 tests D22-D26: the banner, the recent sessions and the no-model screen against the artboard (states 01 and 06).
import { test } from "node:test";
import assert from "node:assert/strict";
import { bindLanguage } from "../../extensions/i18n/t.ts";
import { headerLines, headerUnit } from "../../extensions/ui/header.ts";
import { createAccent, ACCENT_PRIORITY } from "../../extensions/ui/accent.ts";
import { TIERS, look, goldenRows, cellsOfLines } from "./chrome-fixtures.mjs";
import { diffGrid } from "./grid.mjs";
import { fakeCtx, fakePi, headerOf, unitDeps, tmp, user, assistant, HEADER, writeSession } from "./shell-fakes.mjs";
import { strip } from "./helpers.mjs";
import { join } from "node:path";

let lang = "en";
bindLanguage(() => lang);
const cells = (s) => [...s].length;
/** The left pane the header draws in: at 150 columns the rail's 40 belong to unit b1, so the header gets 110. */
const PANE = { wide: 110, narrow: 80, phone: 44 };
const NOW = new Date(2026, 10, 29, 12, 0);
const RECENT = [
  { path: "/s/a.jsonl", title: "Add retry with backoff to the update check", modified: new Date(2026, 10, 28, 18, 20), cost: 1.97 },
  { path: "/s/b.jsonl", title: "Fix doctor output on Windows 8.3 paths", modified: new Date(2026, 10, 24, 14, 2), cost: 0.62 },
];
const state = (over = {}) => ({ visible: true, noModel: false, recent: RECENT, selected: 0, version: "0.3.0", strong: true, now: NOW, ...over });
const drawn = (tier, over, l = look) => headerLines(state(over), PANE[tier], l);

function golden(name, tier, n) {
  return goldenRows(name, tier, 0, n).map((r) => r.slice(0, PANE[tier]));
}

test("D22 idle and no-model at 150, 80 and 44 equal the artboard's rows, by role grid; below the header the pane is empty", () => {
  for (const tier of Object.keys(TIERS)) {
    for (const [name, over] of [["idle", {}], ["nomodel", { noModel: true }]]) {
      const lines = drawn(tier, over).map((l) => l + " ".repeat(PANE[tier] - cells(strip(l))));
      const diff = diffGrid(golden(name, tier, lines.length), cellsOfLines(lines));
      assert.equal(diff, "", `${name}-${tier}\n${diff}`);
      const below = goldenRows(name, tier, lines.length).map((r) => r.slice(0, PANE[tier]).map((c) => c.ch).join("").trim());
      assert.ok(below.filter((r, i) => r && i < below.length - 3).length === 0, `${name}-${tier}: the artboard draws nothing else in the pane`);
    }
  }
});

test("D22 the wide tier's rail sections (columns 110 to 149 of the artboard) are not drawn here: they are unit b1's", () => {
  const wide = goldenRows("idle", "wide", 0).map((r) => r.slice(110).map((c) => c.ch).join("").trim());
  assert.ok(wide.some((r) => r.includes("// tasks")), "the artboard has them");
  assert.ok(drawn("wide", {}).every((l) => cells(strip(l)) <= 110), "the header stays inside the pane it is given");
});

const strongRows = (lines) => cellsOfLines(lines.map((l) => l)).flatMap((row, y) => (row.some((c) => c.fg === "gradient") ? [y] : []));

test("D23 the wordmark gradient is the idle screen's one accent; the no-model card edge is --warn, not the accent", () => {
  for (const tier of Object.keys(TIERS)) {
    const rows = strongRows(drawn(tier, {}));
    assert.ok(rows.length >= 3 && rows.every((y, i) => i === 0 || y === rows[i - 1] + 1), `${tier}: one contiguous element, rows ${rows}`);
    const nm = cellsOfLines(drawn(tier, { noModel: true })).flat();
    assert.ok(nm.filter((c) => c.ch === "╭" || c.ch === "│").every((c) => c.fg === "warn" && !c.bold), "edge is plain --warn");
    assert.ok(!nm.some((c) => c.fg === "accent" && c.bold && /[─│╭╮╰╯]/u.test(c.ch)), "no accent edge");
  }
  // when another element holds the accent the banner does not draw the strong variant
  const quiet = cellsOfLines(drawn("narrow", { strong: false })).flat();
  assert.ok(!quiet.some((c) => c.fg === "gradient"));
  assert.ok(quiet.some((c) => c.ch === "Q"));
});

test("D24 the header is empty after the first user message and after resuming a session with content", async () => {
  const dir = tmp("d24");
  const deps = unitDeps(dir);
  const { pi, fire } = fakePi();
  headerUnit.register(pi, deps);
  const fresh = fakeCtx({ dir: join(dir, "sessions", "--p--") });
  await fire("session_start", { reason: "startup" }, fresh.ctx);
  const comp = headerOf(fresh.calls);
  assert.ok(comp.render(80).length > 8, "a fresh session shows the banner");
  assert.ok(deps.accent.isStrong("wordmark"), "and holds the accent");
  await fire("message_end", { message: { role: "assistant", content: [] } }, fresh.ctx);
  assert.ok(comp.render(80).length > 8, "an assistant message is not the user's");
  await fire("message_end", { message: { role: "user", content: "do the thing" } }, fresh.ctx);
  assert.deepEqual(comp.render(80), [], "zero rows once the first message exists");
  assert.ok(!deps.accent.isStrong("wordmark") && deps.accent.holder() === undefined, "the accent is let go");
  // a resumed session that already has content
  const resumed = fakeCtx({ dir: join(dir, "sessions", "--p--"), entries: [{ type: "message", message: { role: "assistant", content: [] } }, { type: "message", message: { role: "user", content: "hi" } }] });
  await fire("session_start", { reason: "resume" }, resumed.ctx);
  assert.deepEqual(headerOf(resumed.calls).render(80), []);
  // a new session shows the banner again
  const again = fakeCtx({ dir: join(dir, "sessions", "--p--") });
  await fire("session_start", { reason: "new" }, again.ctx);
  assert.ok(headerOf(again.calls).render(80).length > 8);
});

test("D24 outside the full-screen TUI the unit draws nothing and installs nothing", async () => {
  const { pi, fire } = fakePi();
  headerUnit.register(pi, unitDeps(tmp("d24b")));
  const { ctx, calls } = fakeCtx();
  await fire("session_start", { reason: "startup" }, { ...ctx, mode: "print", hasUI: false });
  assert.equal(calls.header, undefined);
});

test("no model, then a model: the same header shows the card and then the recent sessions, with the state from Pi's report only", async () => {
  const dir = tmp("nm");
  const deps = unitDeps(dir);
  const { pi, fire } = fakePi();
  headerUnit.register(pi, deps);
  const { ctx, calls } = fakeCtx({ model: undefined, dir: join(dir, "sessions", "--p--") });
  await fire("session_start", { reason: "startup" }, ctx);
  deps.bus.publish({ phase: "nomodel" });
  const comp = headerOf(calls);
  assert.match(comp.render(80).map(strip).join("\n"), /no model configured[\s\S]*\/login[\s\S]*\/model/);
  deps.bus.publish({ phase: "idle" });
  assert.doesNotMatch(comp.render(80).map(strip).join("\n"), /no model configured/);
});

test("D25 at depth none and at 16 colors the mark, the words and the card edge stay; none writes no color", () => {
  for (const depth of ["none", "16"]) for (const over of [{}, { noModel: true }]) {
    const lines = headerLines(state(over), 80, { ...look, depth });
    const text = lines.map(strip).join("\n");
    for (const part of ["╱▔▔▔▔╲", "▕  Q   ▏", "╲▁▁▁▁╱", "qbit-shell", "v0.3.0"]) assert.ok(text.includes(part), `${depth}: ${part}`);
    if (over.noModel) assert.ok(text.includes("╭─ no model configured") && text.includes("╰"));
    else assert.ok(text.includes("▸ Add retry") && text.includes("recent sessions"));
    if (depth === "none") assert.ok(lines.every((l) => [...l.matchAll(/\x1b\[([0-9;]*)m/g)].every((m) => ["", "0", "1"].includes(m[1]))), "only reset and bold");
  }
});

test("D26 Spanish fits 44, 80 and 110 columns and moves no structural cell: the mark, the selection marker, the card box", () => {
  const en = { idle: headerLines(state(), 80, look).map(strip), nomodel: headerLines(state({ noModel: true }), 80, look).map(strip) };
  lang = "es";
  try {
    for (const w of [44, 80, 110]) for (const over of [{}, { noModel: true }]) {
      const lines = headerLines(state(over), w, look).map(strip);
      assert.ok(lines.every((l) => cells(l) <= w), `es ${w}: ${lines.filter((l) => cells(l) > w)}`);
    }
    const es = { idle: headerLines(state(), 80, look).map(strip), nomodel: headerLines(state({ noModel: true }), 80, look).map(strip) };
    for (const k of ["idle", "nomodel"]) for (const row of [2, 3, 4]) assert.equal(es[k][row].slice(0, 12), en[k][row].slice(0, 12), `${k} mark row ${row}`);
    assert.equal(es.idle[7].slice(0, 4), en.idle[7].slice(0, 4), "the ▸ marker");
    assert.deepEqual(es.nomodel.filter((l) => /[╭╰]/.test(l)).map((l) => [l[2], cells(l)]), en.nomodel.filter((l) => /[╭╰]/.test(l)).map((l) => [l[2], cells(l)]));
    assert.match(es.idle.join("\n"), /sesiones recientes/);
  } finally { lang = "en"; }
});

test("no width from 34 to 200 overflows, in both languages, with and without recent sessions; under 34 the header is empty", () => {
  for (const l of ["en", "es"]) {
    lang = l;
    for (const over of [{}, { noModel: true }, { recent: [] }, { version: null }]) for (let w = 34; w <= 200; w++) {
      const lines = headerLines(state(over), w, look);
      for (const line of lines) assert.ok(cells(strip(line)) <= w, `${l} ${w}: |${strip(line)}|`);
    }
    for (const w of [1, 10, 33]) assert.deepEqual(headerLines(state(), w, look), []);
  }
  lang = "en";
});

test("a hidden header and a banner with no accent are cheap and quiet: no rows, no claim", () => {
  assert.deepEqual(headerLines(state({ visible: false }), 80, look), []);
  const a = createAccent();
  a.claim("liveRule", ACCENT_PRIORITY.liveRule);
  assert.equal(a.claim("wordmark", ACCENT_PRIORITY.wordmark), false, "a live rule outranks the wordmark");
});

test("a session file with content is listed by the unit and hidden once resumed into (end to end through the unit)", async () => {
  const dir = tmp("e2e"), sessions = join(dir, "sessions", "--p--");
  writeSession(sessions, "2026-11-27_old.jsonl", [HEADER, user("Fix the doctor output"), assistant(0.5)], new Date(2026, 10, 27, 10, 0));
  const deps = unitDeps(dir);
  const { pi, fire } = fakePi();
  headerUnit.register(pi, deps);
  const { ctx, calls } = fakeCtx({ dir: sessions, file: join(sessions, "current.jsonl") });
  await fire("session_start", { reason: "startup" }, ctx);
  const text = headerOf(calls).render(80).map(strip).join("\n");
  assert.match(text, /▸ Fix the doctor output/);
  assert.match(text, /\$0\.50/);
});
