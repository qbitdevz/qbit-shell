// Turns the <pre class="grid"> figures of design/tui/01-ledger-rail.html into golden files, test/tui/golden/<state>-<tier>.json
// (docs/build/phase6/00-plan.md section 5.2). Read-only on design/; no browser. A cell is { ch, fg, bg, bold }: fg and bg are the
// token names of the artboard's own classes (f-accent, b-panel); the gradient steps f-gr0..f-gr23 collapse to "gradient".
// A golden stores each row as its text plus runs [length, fg, bg, bold], so the file stays small; grid.mjs expands it to cells.
//   node scripts/extract-artboard.mjs           write the goldens
//   node scripts/extract-artboard.mjs --check   exit 1 when the committed goldens differ from the HTML
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TOKENS = new Set(["bg", "panel", "raised", "line", "track", "text", "muted", "accent", "info", "ok", "warn", "err"]);
const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const unescape = (s) => s.replace(/&(?:amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m]);
const fail = (m) => { throw new Error(`extract-artboard: ${m}`); };

function roles(classes) {
  const cell = { fg: "text", bg: "bg", bold: false };
  for (const c of classes.split(/\s+/).filter(Boolean)) {
    const name = c.slice(2);
    if (c === "B") cell.bold = true;
    else if (/^f-gr\d+$/.test(c)) cell.fg = "gradient";
    else if (/^[fb]-/.test(c) && TOKENS.has(name)) cell[c[0] === "f" ? "fg" : "bg"] = name;
    else fail(`unknown class "${c}"`);
  }
  return cell;
}

/** One row of the <pre>: spans, <g-c> one-cell glyph boxes and bare text. Every character is one cell. */
function parseRow(row) {
  const cells = [];
  const re = /<span class="([^"]*)">([\s\S]*?)<\/span>|([^<]+)/gu;
  let used = 0;
  for (const m of row.matchAll(re)) {
    used += m[0].length;
    const style = m[3] === undefined ? roles(m[1]) : roles("");
    const text = unescape((m[3] ?? m[2]).replace(/<\/?g-c>/g, ""));
    for (const ch of text) cells.push({ ch, ...style });
  }
  if (used !== row.length) fail(`unparsed markup in row "${row.slice(0, 60)}"`);
  return cells;
}

const runsOf = (cells) => {
  const runs = [];
  for (const c of cells) {
    const last = runs.at(-1);
    if (last && last[1] === c.fg && last[2] === c.bg && last[3] === +c.bold) last[0]++;
    else runs.push([1, c.fg, c.bg, +c.bold]);
  }
  return runs;
};

/** Every grid of the artboard, in document order: [{ state, tier, cols, rows: [{ text, runs }] }]. */
export function extractArtboard(html) {
  const out = [];
  let state;
  let tier;
  const re = /<h2 id="h-(\w+)"|<figure data-tier="(\w+)"|<pre class="grid" style="--cols:(\d+)"[^>]*>([\s\S]*?)<\/pre>/g;
  for (const m of html.matchAll(re)) {
    if (m[1]) state = m[1];
    else if (m[2]) tier = m[2];
    else {
      const cols = Number(m[3]);
      const rows = m[4].split("\n").map((r) => {
        const cells = parseRow(r);
        if (cells.length !== cols) fail(`${state}-${tier}: a row has ${cells.length} cells, expected ${cols}`);
        return { text: cells.map((c) => c.ch).join(""), runs: runsOf(cells) };
      });
      out.push({ state, tier, cols, rows });
    }
  }
  return out;
}

export const goldenFile = (g) => `${g.state}-${g.tier}.json`;

/** One row per line, so a redesign shows up as a readable diff. */
export const serialize = (g) =>
  `{"state":${JSON.stringify(g.state)},"tier":${JSON.stringify(g.tier)},"cols":${g.cols},"rows":[\n${g.rows.map((r) => JSON.stringify(r)).join(",\n")}\n]}\n`;

const here = dirname(fileURLToPath(import.meta.url));
export const ARTBOARD = resolve(here, "..", "design", "tui", "01-ledger-rail.html");
export const GOLDEN_DIR = resolve(here, "..", "test", "tui", "golden");

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const goldens = extractArtboard(readFileSync(ARTBOARD, "utf8"));
  if (process.argv.includes("--check")) {
    const stale = goldens.filter((g) => !existsSync(join(GOLDEN_DIR, goldenFile(g))) || readFileSync(join(GOLDEN_DIR, goldenFile(g)), "utf8") !== serialize(g));
    if (stale.length) { console.error(`stale goldens: ${stale.map(goldenFile).join(", ")}`); process.exit(1); }
    console.log(`${goldens.length} goldens match the artboard`);
  } else {
    mkdirSync(GOLDEN_DIR, { recursive: true });
    for (const f of readdirSync(GOLDEN_DIR)) if (!goldens.some((g) => goldenFile(g) === f) && f.endsWith(".json")) fail(`${f} is not an artboard state; remove it by hand`);
    for (const g of goldens) writeFileSync(join(GOLDEN_DIR, goldenFile(g)), serialize(g));
    console.log(`${goldens.length} goldens written to test/tui/golden`);
  }
}
