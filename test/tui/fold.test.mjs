// Unit b1 tests B1-B5 (docs/build/phase6/unit-b-rail.md): the fold row, its tiers, plurals and fit, and the rule row of the artboard built with it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bindLanguage } from "../../extensions/i18n/t.ts";
import { factsOf, foldRow } from "../../extensions/ui/fold.ts";
import { ruleRow } from "../../extensions/ui/rule-row.ts";
import { TIERS, look, ruleInput, goldenRows, diffRows } from "./chrome-fixtures.mjs";
import { MOCK, stateOf } from "./rail-fixtures.mjs";
import { strip } from "./helpers.mjs";

let lang = "en";
bindLanguage(() => lang);
const F = (o = {}) => ({ done: 0, total: 0, workers: 0, jobs: 0, files: 0, added: 0, removed: 0, ...o });
const fold = (facts, max, width = 80) => foldRow(facts, { max, width, panelKey: "alt+p" });
const WORKING = F({ done: 2, total: 5, workers: 1, jobs: 1, files: 4, added: 67, removed: 4 });
const OK = F({ done: 5, total: 6, files: 4, added: 67, removed: 4 });
const ERROR = F({ done: 3, total: 5, files: 4, added: 67, removed: 4 });
const cells = (s) => [...s].length;

test("B1 the artboard's fold strings at 80 columns, without the hint when it does not fit, at 44, and the idle case", () => {
  assert.equal(fold(WORKING, 59), "2/5 tasks · 1 worker · 1 job · 4 files +67 −4 · alt+p panel");
  assert.equal(fold(OK, 59), "5/6 tasks · 4 files +67 −4 · alt+p panel");
  assert.equal(fold(ERROR, 59), "3/5 tasks · 4 files +67 −4 · alt+p panel");
  assert.equal(fold(ERROR, 39), "3/5 tasks · 4 files +67 −4");
  assert.equal(fold(WORKING, 23, 44), "2/5 · 1w · 1j · 4f");
  assert.equal(fold(OK, 23, 44), "5/6 · 4f");
  assert.equal(fold(ERROR, 23, 44), "3/5 · 4f");
  assert.equal(fold(F(), 59), "", "nothing to count: the rule row adds its own hint");
});

test("B2 a part with nothing to count is omitted; running workers and jobs are the only ones counted", () => {
  assert.equal(fold(F({ done: 1, total: 3 }), 59), "1/3 tasks · alt+p panel");
  assert.equal(fold(F({ workers: 2 }), 59), "2 workers · alt+p panel");
  assert.equal(fold(F({ jobs: 1, files: 1, added: 3 }), 59), "1 job · 1 file +3 −0 · alt+p panel");
  const state = stateOf("working", { workers: [{ status: "running" }, { status: "done" }], jobs: [{ status: "done" }] });
  assert.deepEqual(factsOf(state), F({ done: 2, total: 5, workers: 1, files: 4, added: 67, removed: 4 }));
  assert.deepEqual(factsOf(stateOf("idle", { changes: null })), F(), "a folder without Git has no files part");
  assert.equal(factsOf(stateOf("working", { tasks: [...MOCK.working.tasks, { id: "x", state: "dropped", title: "x" }] })).total, 5, "dropped tasks are not counted");
});

test("B3 the tier of the width picks the form: phone below 60, the full text from 60, also at 139 and 140 without a rail", () => {
  for (const [width, text] of [[59, "2/5 · 1w · 1j · 4f"], [60, "2/5 tasks · 1 worker · 1 job · 4 files +67 −4 · alt+p panel"], [99, "2/5 tasks · 1 worker · 1 job · 4 files +67 −4 · alt+p panel"], [100, "2/5 tasks · 1 worker · 1 job · 4 files +67 −4 · alt+p panel"], [139, "2/5 tasks · 1 worker · 1 job · 4 files +67 −4 · alt+p panel"], [140, "2/5 tasks · 1 worker · 1 job · 4 files +67 −4 · alt+p panel"]]) {
    assert.equal(fold(WORKING, 100, width), text, `width ${width}`);
  }
  assert.equal(fold(WORKING, 17, 80), "", "nothing fits: the rule fills");
});

test("B4 Spanish: plural words and the short forms; the three forms keep their structure", () => {
  lang = "es";
  try {
    assert.equal(fold(WORKING, 100), "2/5 tareas · 1 worker · 1 trabajo · 4 archivos +67 −4 · alt+p panel");
    assert.equal(fold(F({ workers: 2, jobs: 3, files: 1, added: 1 }), 100), "2 workers · 3 trabajos · 1 archivo +1 −0 · alt+p panel");
    assert.equal(fold(WORKING, 40), "2/5 · 1w · 1t · 4a +67 −4 · alt+p panel");
    assert.equal(fold(WORKING, 23, 44), "2/5 · 1w · 1t · 4a");
  } finally { lang = "en"; }
});

test("B5 the result always fits the slot it is given, and the rule row is exactly the width at every width from 20 to 139, in both languages", () => {
  for (const l of ["en", "es"]) {
    lang = l;
    for (const facts of [WORKING, OK, F({ files: 12345, added: 99999, removed: 88888 }), F()]) for (let max = 0; max <= 100; max++) for (const width of [30, 59, 60, 139]) {
      assert.ok(cells(fold(facts, max, width)) <= max, `${l} max ${max} width ${width}`);
    }
    for (const state of Object.keys(MOCK)) for (let w = 20; w <= 139; w++) {
      const facts = factsOf(stateOf(state));
      const row = strip(ruleRow({ ...ruleInput(state, "narrow"), fold: (max, width) => foldRow(facts, { max, width, panelKey: "alt+p" }), rail: 0 }, w, look));
      assert.equal(cells(row), w, `${l} ${state} width ${w}: |${row}|`);
    }
  }
  lang = "en";
});

test("B1 (golden) the rule rows of the six states at 80 and 44 columns, built with the real fold row, equal the artboard's", () => {
  for (const state of Object.keys(MOCK)) for (const tier of ["narrow", "phone"]) {
    const facts = factsOf(stateOf(state));
    const row = ruleRow({ ...ruleInput(state, tier), fold: (max, width) => foldRow(facts, { max, width, panelKey: "alt+p" }) }, TIERS[tier], look);
    const diff = diffRows([goldenRows(state, tier)[0]], [row]);
    assert.equal(diff, "", `${state}-${tier}\n${diff}`);
  }
});

test("without a rail at 150 columns (rail off, Pi in regular mode, the host failed) the rule row folds instead of printing the wide hint", () => {
  const facts = factsOf(stateOf("working"));
  const input = { ...ruleInput("working", "narrow"), fold: (max, width) => foldRow(facts, { max, width, panelKey: "alt+p" }), rail: 0 };
  assert.match(strip(ruleRow(input, 150, look)), /2\/5 tasks · 1 worker · 1 job · 4 files \+67 −4 · alt\+p panel [━─]$/);
  assert.match(strip(ruleRow({ ...input, rail: 40 }, 150, look)), /alt\+a workers/, "with the rail the rule row keeps the wide hint and carries no summary");
  assert.match(strip(ruleRow({ ...input, phase: "idle", strong: false, fold: () => "" }, 150, look)), /alt\+p panel ─$/, "idle without a rail: the panel hint");
});
