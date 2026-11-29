// Unit a1 tests A15, A17 (A16 needs the chrome of units d and b and lands there).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAccent, ACCENT_PRIORITY as P } from "../../extensions/ui/accent.ts";

test("A15 two claims: the higher priority wins and the other draws plain", () => {
  const a = createAccent();
  assert.equal(a.claim("wordmark", P.wordmark), true);
  assert.equal(a.claim("liveRule", P.liveRule), true);
  assert.equal(a.isStrong("wordmark"), false);
  assert.equal(a.claim("cardEdge", P.cardEdge), true);
  assert.deepEqual(["wordmark", "liveRule", "cardEdge"].map((o) => a.isStrong(o)), [false, false, true]);
});

test("equal priority: the first claimant keeps it, also when it claims again", () => {
  const a = createAccent();
  a.claim("one", 20); a.claim("two", 20); a.claim("one", 20);
  assert.equal(a.holder(), "one");
  assert.equal(a.claim("two", 20), false);
});

test("A17 releasing hands the accent down, and to nobody when no one is left", () => {
  const a = createAccent();
  a.claim("wordmark", P.wordmark); a.claim("cardEdge", P.cardEdge);
  a.release("cardEdge");
  assert.equal(a.holder(), "wordmark");
  a.release("wordmark");
  assert.equal(a.holder(), undefined);
  a.release("never-claimed");
});

test("error state: a claim with priority 0 never holds the accent (red is a state, not the accent)", () => {
  const a = createAccent();
  assert.equal(a.claim("errorCard", 0), false);
  assert.equal(a.holder(), undefined);
  a.claim("wordmark", P.wordmark);
  assert.equal(a.claim("errorCard", 0), false);
  assert.equal(a.holder(), "wordmark");
});
