// Unit d1 test D21 (guard G4, docs/build/phase6/00-plan.md section 4): against the installed Pi, Editor.render puts its borders first and last,
// through the two border hooks the shell overrides. A Pi bump that changes this fails here, and at run time the shell falls back to the widget.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CustomEditor } from "@earendil-works/pi-coding-agent";
import { fakeKeys, fakeTheme, fakeTui } from "./chrome-fixtures.mjs";

const BORDER = /^(─+|─* ?[↑↓] \d+ more ?─*)$/u;

test("D21 the installed Pi renders borders first and last, through renderTopBorder and renderBottomBorder, for an empty and a multi-line editor", () => {
  for (const text of ["", "one", "one\ntwo\nthree"]) {
    const editor = new CustomEditor(fakeTui(), fakeTheme, fakeKeys);
    const calls = [];
    for (const name of ["renderTopBorder", "renderBottomBorder"]) {
      const real = editor[name].bind(editor);
      editor[name] = (...a) => (calls.push(name), real(...a));
    }
    editor.setText(text);
    const lines = editor.render(40);
    assert.deepEqual(calls, ["renderTopBorder", "renderBottomBorder"], "each hook exactly once, top first");
    assert.match(lines[0], BORDER, JSON.stringify(text));
    assert.match(lines.at(-1), BORDER, JSON.stringify(text));
    assert.equal(lines.length, 2 + Math.max(1, text.split("\n").length));
  }
});
