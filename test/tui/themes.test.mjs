// Unit a1 tests A18-A20: the Pi themes made from the tokens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { root } from "../helpers/env.mjs";
import { PALETTE, TOKENS } from "../../extensions/ui/palette.ts";
import { contrast } from "./helpers.mjs";

const pi = join(root, "node_modules/@earendil-works/pi-coding-agent");
const validatorUrl = pathToFileURL(join(pi, "dist/modes/interactive/theme/theme-schema.js")).href;
const schema = JSON.parse(readFileSync(join(pi, "schemas/theme.schema.json"), "utf8"));
const load = (n) => JSON.parse(readFileSync(join(root, "themes", `qbit-${n}.json`), "utf8"));
// Roles that carry text. Borders, scrollbars, rules, backgrounds and thinking-level borders are decoration (system.md, Contrast rules 1-2).
const textRoles = (c) => Object.keys(c).filter((k) => !/Bg$|^border|Border$|^mdHr$|^scrollbar|^thinking(?!Text)/.test(k));

test("A18 both themes pass Pi's own validator (pinned 1.6.0) and name themselves", async () => {
  const { validateThemeJson } = await import(validatorUrl);
  for (const n of ["dark", "light"]) {
    const t = load(n);
    assert.doesNotThrow(() => validateThemeJson(n, t));
    assert.equal(t.name, `qbit-${n}`);
    assert.equal(t.appearance, n);
  }
});

test("A18b the validator rejects a theme with a missing role (the check can fail)", async () => {
  const { validateThemeJson } = await import(validatorUrl);
  const t = load("dark"); delete t.colors.accent;
  assert.throws(() => validateThemeJson("x", t), /accent/);
});

test("vars are the palette tokens, and every color is a var, never a literal", () => {
  for (const n of ["dark", "light"]) {
    const t = load(n);
    assert.deepEqual(Object.keys(t.vars), [...TOKENS]);
    for (const k of TOKENS) assert.equal(t.vars[k], PALETTE[n][k].hex, `${n} ${k}`);
    for (const [role, v] of [...Object.entries(t.colors), ...Object.entries(t.export)]) assert.ok(v in t.vars, `${n} ${role} -> ${v}`);
  }
});

test("mapping of unit a: dim takes muted (never track), borders take line, status roles, panels behind tool boxes", () => {
  for (const n of ["dark", "light"]) {
    const c = load(n).colors;
    assert.deepEqual([c.dim, c.border, c.borderMuted, c.success, c.error, c.warning, c.selectedBg], ["muted", "line", "line", "ok", "err", "warn", "raised"]);
    assert.deepEqual([c.toolPendingBg, c.toolSuccessBg, c.toolErrorBg], ["panel", "panel", "panel"]);
    assert.ok(!textRoles(c).some((r) => ["line", "track"].includes(c[r])), `${n}: a text role uses line or track`);
  }
});

test("A19 every text role reaches 4.5:1 on every background of its theme", () => {
  for (const n of ["dark", "light"]) {
    const t = load(n);
    const roles = textRoles(t.colors);
    assert.ok(roles.length > 30);
    for (const role of roles) for (const bg of ["bg", "panel", "raised"]) {
      const c = contrast(t.vars[t.colors[role]], t.vars[bg]);
      assert.ok(c >= 4.5, `${n} ${role} (${t.colors[role]}) on ${bg}: ${c.toFixed(2)}`);
    }
  }
});

test("A20 no key outside Pi's schema, none missing", () => {
  for (const n of ["dark", "light"]) {
    const t = load(n);
    assert.deepEqual(Object.keys(t).filter((k) => !(k in schema.properties)), []);
    assert.deepEqual(Object.keys(t.colors).filter((k) => !(k in schema.properties.colors.properties)), []);
    assert.deepEqual(schema.properties.colors.required.filter((k) => !(k in t.colors)), []);
  }
});
