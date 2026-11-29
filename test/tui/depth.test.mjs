import { test } from "node:test";
import assert from "node:assert/strict";
import { detectDepth } from "../../extensions/ui/depth.ts";

test("A6 NO_COLOR wins over QBIT_COLOR; an empty NO_COLOR does not count", () => {
  assert.equal(detectDepth({ NO_COLOR: "1", QBIT_COLOR: "truecolor" }, "truecolor"), "none");
  assert.equal(detectDepth({ NO_COLOR: "", QBIT_COLOR: "256" }, "truecolor"), "256");
});
test("A7 each QBIT_COLOR override wins over detection; junk is ignored", () => {
  for (const v of ["truecolor", "256", "16", "none"]) assert.equal(detectDepth({ QBIT_COLOR: v }, "256color"), v);
  assert.equal(detectDepth({ QBIT_COLOR: "TrueColor" }, "256color"), "truecolor");
  assert.equal(detectDepth({ QBIT_COLOR: "banana" }, "256color"), "256");
});
test("A8 TERM=linux (also vt100, xterm, screen) without COLORTERM gives 16; 256color in TERM or a COLORTERM does not", () => {
  for (const TERM of ["linux", "vt100", "xterm", "screen"]) assert.equal(detectDepth({ TERM }, "256color"), "16", TERM);
  assert.equal(detectDepth({ TERM: "xterm-256color" }, "256color"), "256");
  assert.equal(detectDepth({ TERM: "screen-256color" }, "256color"), "256");
  assert.equal(detectDepth({ TERM: "linux", COLORTERM: "yes" }, "256color"), "256");
  assert.equal(detectDepth({ TERM: "alacritty" }, "256color"), "256");
});
test("A9 Pi's truecolor passes through, whatever TERM says", () => {
  assert.equal(detectDepth({ TERM: "linux" }, "truecolor"), "truecolor");
  assert.equal(detectDepth({}, "truecolor"), "truecolor");
  assert.equal(detectDepth({}, undefined), "256");
});
