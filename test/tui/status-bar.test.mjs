// Unit d1 tests D1-D7 (docs/build/phase6/unit-d-status.md): the status bar against the artboard's rows, its width and drop order, the
// context colors, depth none, Spanish, and the model short names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bindLanguage } from "../../extensions/i18n/t.ts";
import { effortShort, modelShort, statusRow } from "../../extensions/ui/status-bar.ts";
import { STATES, SESSION, TIERS, look, statusInput, goldenRows, diffRows, cellsOfLines } from "./chrome-fixtures.mjs";
import { strip } from "./helpers.mjs";

let lang = "en";
bindLanguage(() => lang);
const cells = (s) => [...s].length;
const FULL = { branch: "feat/update-notice", dirty: 4, mode: "normal", model: "claude-sonnet-5-5", effort: "medium", percent: 38, cost: 1.84 };

test("D1 the status row of the six states at 150, 80 and 44 equals the artboard's, by role grid", () => {
  for (const state of STATES) for (const [tier, width] of Object.entries(TIERS)) {
    const diff = diffRows(goldenRows(state, tier, -1), [statusRow(statusInput(state, tier), width, look)]);
    assert.equal(diff, "", `${state}-${tier}\n${diff}`);
  }
});

test("D2 every width from 20 to 200 gives a row of exactly that width, and a wider row never shows fewer segments", () => {
  const inputs = [FULL, { ...FULL, mode: "yolo", branch: "feature/a-very-long-branch-name-for-the-tests" }, { ...FULL, model: null, effort: null, percent: null, cost: null }, { ...FULL, percent: 100, cost: 1234.5 }];
  const level = (text) => [/feat\//, /sonnet|claude/, /claude-sonnet-5-5 · medium/, /ctx [━─]{8}/, /%/, /\$/, /±4/].filter((re) => re.test(text)).length;
  for (const input of inputs) {
    let last = -1;
    for (let w = 20; w <= 200; w++) {
      const row = strip(statusRow(input, w, look));
      assert.equal(cells(row), w, `width ${w}: |${row}|`);
      if (input === FULL) { assert.ok(level(row) >= last, `width ${w} shows fewer segments than ${w - 1}: |${row}|`); last = level(row); }
    }
  }
  // the order of dropping: gauge, then the long model name, then the model, then the branch's leading folder, then the branch's end
  const at = (w) => strip(statusRow(FULL, w, look));
  assert.match(at(150), /claude-sonnet-5-5 · medium {2}│ {2}ctx ━━━─{5} 38% {2}│ {2}\$1\.84 $/);
  assert.match(at(80), /sonnet-5-5 · med {2}│ {2}ctx 38% {2}│ {2}\$1\.84 $/);
  assert.match(at(60), /^ feat\/update-notice ±4 +ctx 38% {2}│ {2}\$1\.84 $/);
  assert.match(at(44), /^ update-notice ±4 +ctx 38% {2}│ {2}\$1\.84 $/);
  assert.match(at(30), /^ [^ ]*… ±4? *ctx 38% {2}│ {2}\$1\.84 $/);
});

test("D3 cost and context percent are in the row at every width from 24 up, with a long branch and the mode chip", () => {
  for (const input of [FULL, { ...FULL, mode: "auto", branch: "x".repeat(60) }]) for (let w = 24; w <= 200; w++) {
    const row = strip(statusRow(input, w, look));
    assert.ok(row.includes("38%") && row.includes("$1.84"), `width ${w}: |${row}|`);
  }
  assert.match(strip(statusRow({ ...FULL, mode: "yolo" }, 150, look)), /feat\/update-notice ±4 ! YOLO/);
  assert.doesNotMatch(strip(statusRow(FULL, 150, look)), /YOLO|Auto/);
});

test("D4 context 79, 80, 94 and 95 percent: the number changes role, and the ! appears from 80", () => {
  const roleOf = (percent) => {
    const row = cellsOfLines([statusRow({ ...FULL, percent }, 80, look)])[0];
    const at = row.findIndex((c, i) => c.ch === "%" && row[i - 1].ch !== " ") - 1;
    return { text: row.map((c) => c.ch).join("").match(/!?\d+%/)[0], fg: row[at].fg, bangFg: row[at - 2]?.ch === "!" ? row[at - 2].fg : null };
  };
  assert.deepEqual(roleOf(79), { text: "79%", fg: "text", bangFg: null });
  assert.deepEqual(roleOf(80), { text: "!80%", fg: "warn", bangFg: "warn" });
  assert.equal(roleOf(94).fg, "warn");
  assert.deepEqual(roleOf(95), { text: "!95%", fg: "err", bangFg: "err" });
  assert.match(strip(statusRow({ ...FULL, percent: 80 }, 150, look)), /ctx ━{6}─{2} !80%/);
});

test("D5 depth none: the glyphs and the words stay, there is no color escape", () => {
  for (const state of STATES) for (const [tier, width] of Object.entries(TIERS)) {
    const row = statusRow(statusInput(state, tier), width, { ...look, depth: "none" });
    assert.ok(!row.replace(/\x1b\[[01]m/g, "").includes("\x1b"), `${state}-${tier}: only bold and reset, no color`);
    assert.equal(strip(row), strip(statusRow(statusInput(state, tier), width, look)));
  }
  assert.match(statusRow(FULL, 150, { ...look, depth: "none" }), /ctx ━━━─{5} 38% {2}│/);
});

test("D6 Spanish: no overflow at any width, and the segments both languages share sit in the same cells", () => {
  for (const input of [FULL, { ...FULL, model: null, effort: null, percent: null, cost: null }]) {
    const en = [], es = [];
    for (let w = 20; w <= 200; w++) { lang = "en"; en.push(strip(statusRow(input, w, look))); lang = "es"; es.push(strip(statusRow(input, w, look))); }
    lang = "en";
    es.forEach((row, i) => assert.equal(cells(row), i + 20));
    if (input.model) assert.deepEqual(es, en, "no translatable word in a full row");
    else assert.ok(es.some((row) => row.includes("sin modelo")) && en.some((row) => row.includes("no model")));
  }
});

test("D7 model short names: vendor prefix and provider path removed, effort abbreviated, a long unknown id cut with …", () => {
  for (const [id, short] of [["claude-sonnet-5-5", "sonnet-5-5"], ["claude-opus-5-5", "opus-5-5"], ["anthropic/claude-haiku-5-5", "haiku-5-5"], ["gpt-5.1", "gpt-5.1"], ["llama3.1:8b", "llama3.1:8b"], ["ollama/qwen2.5-coder:7b", "qwen2.5-coder:7b"], ["x".repeat(40), `${"x".repeat(19)}…`]]) assert.equal(modelShort(id), short, id);
  assert.deepEqual(["minimal", "low", "medium", "high", "xhigh", "off"].map(effortShort), ["min", "low", "med", "high", "xhi", ""]);
  assert.match(strip(statusRow({ ...FULL, model: "x".repeat(60), effort: "high" }, 200, look)), new RegExp(`x{31}… · high`));
  assert.match(strip(statusRow({ ...FULL, effort: "off" }, 200, look)), /claude-sonnet-5-5 {2}│/);
  assert.equal(SESSION.idle.status.cost, null, "the idle artboard shows no cost and no context: nothing was spent yet");
});
