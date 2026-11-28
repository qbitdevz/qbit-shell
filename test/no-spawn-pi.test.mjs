// Phase 1 exit: no source under bin/ starts `pi` by name or through a shell.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./helpers/env.mjs";

/** Remove comments (line and block) so prose that names a bad pattern is not a finding. Strings are kept. */
export function stripComments(src) {
  let out = "";
  let i = 0;
  let quote = null;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (quote) {
      out += c;
      if (c === "\\") out += src[++i] ?? "";
      else if (c === quote) quote = null;
      i++;
    } else if (c === '"' || c === "'" || c === "`") {
      quote = c;
      out += c;
      i++;
    } else if (c === "/" && n === "/") {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (c === "/" && n === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i += 2;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

const SPAWNERS = "spawn|spawnSync|exec|execSync|execFile|execFileSync|fork";
/** Findings: `pi` (or `pi <flags>`) used as a command, any shell option, any command-string spawn. */
export function findings(src) {
  const code = stripComments(src);
  const out = [];
  const rules = [
    [new RegExp(String.raw`\b(?:${SPAWNERS})\(\s*["'\x60]pi(?:["'\x60]|\s)`), 'spawn of "pi"'],
    [/\bcommand\s*:\s*["'`]pi(?:["'`]|\s)/, 'command: "pi"'],
    [/\bfind\w*\(\s*["'`]pi["'`]/, 'lookup of "pi" on PATH'],
    [/(?<![\w-])shell\s*:\s*(?!false\b)\S/, "shell option"],
    [/import\s*\{[^}]*\bexec(?:Sync)?\b[^}]*\}\s*from\s*["'](?:node:)?child_process/, "import of the shell-based exec"],
  ];
  for (const [re, what] of rules) if (re.test(code)) out.push(what);
  return out;
}

const sources = readdirSync(join(root, "bin")).filter((f) => /\.(mjs|js|cjs|ts)$/.test(f));

test("bin/ holds sources to scan", () => {
  assert.ok(sources.includes("qbit.mjs") && sources.includes("launch.mjs") && sources.includes("setup.mjs"));
});

for (const file of sources) {
  test(`bin/${file} never spawns "pi" and never uses a shell`, () => {
    assert.deepEqual(findings(readFileSync(join(root, "bin", file), "utf8")), []);
  });
}

test("the scanner catches each way of starting pi by name (triangulation)", () => {
  for (const bad of [
    'spawn("pi", args)',
    "spawnSync('pi', ['--version'])",
    'spawnSync("pi --version", { shell: true })',
    'const x = { command: "pi", args: [] }',
    'execFileSync(`pi`, [])',
    'find("pi")',
    "spawn(cmd, { shell: true })",
    'import { execSync } from "node:child_process"',
  ]) {
    assert.notDeepEqual(findings(bad), [], bad);
  }
});

test("the scanner leaves alone comments and the allowed forms (triangulation)", () => {
  for (const ok of [
    '// spawn("pi") is forbidden',
    '/* command: "pi" */',
    "spawn(process.execPath, [piCli, ...args], { stdio: 'inherit' })",
    "spawnSync(process.execPath, [piCli, '--version'], { shell: false })",
    'const name = "pi-coding-agent"',
  ]) {
    assert.deepEqual(findings(ok), [], ok);
  }
});
