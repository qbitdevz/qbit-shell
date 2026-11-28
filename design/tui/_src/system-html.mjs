// Builds design/system.html: the tokens and core components of design/system.md, rendered on the same cell grid.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Screen, toHtml, lr, rule, gradient } from './lib.mjs';
import { CSS, DARK, LIGHT } from './theme.mjs';
import { markLines, bit0, banner, card, chips, approvalCard, gauge, glyph } from './content.mjs';
import { paint } from './d1.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const grid = (w, h, fn, label) => { const s = new Screen(w, h); fn(s); return `<div class="scroll" tabindex="0" role="region" aria-label="${label}"><pre class="grid" style="--cols:${w}" role="img" aria-label="${label}">${toHtml(s)}</pre></div>`; };
const tokens = [
  ['bg', 'Canvas', 232, 255], ['panel', 'Rail, band, drawer', 234, 254], ['raised', 'Status bar, selected row, chips', 235, 231], ['line', 'Rules without meaning', 238, 252], ['track', 'Empty gauge', 240, 250],
  ['text', 'Primary text', 255, 233], ['muted', 'Labels, paths, metadata', 109, 60], ['accent', 'The one accent', 81, 26], ['info', 'Gradient start, info', 33, 26], ['ok', 'Done, // marker', 84, 22], ['warn', 'Warnings, non-default mode', 221, 94], ['err', 'Failures', 203, 124],
];
const sw = (theme, i) => tokens.map(([k, use, d, l]) => `<li><span class="chipc" style="background:${theme[k]}"></span><code>--${k}</code> <code>${theme[k]}</code> <small>256: ${i ? l : d} · ${use}</small></li>`).join('');
const extra = `
.sys h2{font:600 22px/1.2 "Outfit","Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;margin:40px 0 12px;letter-spacing:-.01em}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:24px}
ul.sw{list-style:none;margin:0;padding:0;display:grid;gap:6px}
ul.sw li{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center;font-size:14px}
ul.sw small{color:var(--muted);flex-basis:100%;margin-left:42px}
.chipc{width:32px;height:20px;border:1px solid var(--line);border-radius:4px;display:inline-block}
code{font-family:"JetBrains Mono","Cascadia Mono",Consolas,monospace;font-size:13px}
.panelbox{padding:16px;border:1px solid var(--line);border-radius:8px;background:var(--panel)}
.lightbox{--bg:${LIGHT.bg};--panel:${LIGHT.panel};--raised:${LIGHT.raised};--line:${LIGHT.line};--text:${LIGHT.text};--muted:${LIGHT.muted};background:${LIGHT.bg};color:${LIGHT.text}}
table{border-collapse:collapse;font-size:14px;width:100%}th,td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left}th{color:var(--muted);font-weight:500}
`;
const html = `<!doctype html>
<html lang="en" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>qbit-shell design system</title><style>${CSS}${extra}</style></head>
<body><div class="wrap sys">
<header class="top"><div class="eyebrow">// qbit-shell <span>· terminal design system · proposed</span></div><h1><em>Terminal tokens</em></h1>
<p class="lede">Derived from the qbitdev brand tokens. Colors, one glyph family and box characters on a cell grid: there are no sizes or radii in a terminal. Values and rules: <code>design/system.md</code>.</p></header>
<h2>Color</h2>
<div class="cols"><div class="panelbox"><h3>Dark (default)</h3><ul class="sw">${sw(DARK, 0)}</ul></div>
<div class="panelbox lightbox"><h3>Light (opt-in)</h3><ul class="sw">${sw(LIGHT, 1)}</ul></div></div>
<h2>Gradient and the one accent</h2>
${grid(100, 3, (s) => { s.put(2, 0, [['━'.repeat(96), 'grad']]); s.put(2, 1, [['blue #2D7FFF', 'info'], ['  →  ', 'muted'], ['cyan #35E0FF', 'accent'], ['  →  ', 'muted'], ['green #3DFF8B', 'ok'], ['   one strong element per screen; plain accent elsewhere', 'muted']]); }, 'Gradient rule across 96 cells')}
<h2>Glyphs</h2>
${grid(100, 6, (s) => {
  const row = (y, items) => { let x = 2; items.forEach(([g, st, name]) => { x = s.put(x, y, [[g + ' ', st], [name, 'muted'], ['    ', '']]); }); };
  row(0, [['✓', 'ok', 'done'], ['◐', 'accent', 'running'], ['○', 'muted', 'pending'], ['◆', 'accent', 'needs you'], ['✗', 'err', 'failed'], ['!', 'warn', 'warning']]);
  row(2, [['›', 'accent b', 'prompt'], ['▸', 'accent b', 'selected'], ['⬢', 'muted', 'brand mark'], ['M', 'warn b', 'modified'], ['A', 'ok b', 'added'], ['…', 'muted', 'cut']]);
  s.put(2, 4, [['gauge ', 'muted'], ...gauge(38), [' 38%', 'text'], ['     rule ', 'muted'], ['────────', 'line'], ['     track ', 'muted'], ['────────', 'track']]);
}, 'Glyph family')}
<h2>Banner and bit0</h2>
${grid(100, 8, (s) => { paint(s, 2, 1, banner(90), 90); paint(s, 2, 4, bit0(), 10); s.put(14, 5, [['bit0 appears only in the card that asks for your OK, once per screen', 'muted']]); }, 'Banner and the mascot sprite')}
<h2>Notice cards</h2>
${grid(100, 22, (s) => {
  const ch = (k, t, b, r) => card(k, [[t, 'b']], b, 48, { right: r, bold: k === 'ask' });
  paint(s, 2, 0, ch('info', 'update available', [[['0.4.0 is out. Run ', 'text'], ['qbit update', 'accent'], [' when you want it.', 'text']]], 'notice'), 48);
  paint(s, 2, 4, ch('ok', 'tests pass', [[['142 pass · 0 fail · 0.9s', 'text']]], 'job-1'), 48);
  paint(s, 52, 0, ch('warn', 'no model configured', [[['Run /login, then /model.', 'text']]], 'first run'), 48);
  paint(s, 52, 4, ch('err', 'login expired', [[['The provider answered 401.', 'text']]], 'provider'), 48);
  paint(s, 2, 8, approvalCard(96), 96);
}, 'Notice card kinds and the approval card')}
<h2>Chips</h2>
${grid(100, 3, (s) => { paint(s, 2, 1, chips([['y', 'allow once', true], ['s', 'allow this session'], ['n', 'deny'], ['tab', 'say what to change']], 96), 96); }, 'Key chips, one primary')}
<h2>Contrast</h2>
<table><thead><tr><th>Pair</th><th>Dark</th><th>Light</th><th>Minimum</th></tr></thead><tbody>
<tr><td><code>--text</code> on <code>--bg</code></td><td>17.8</td><td>17.2</td><td>4.5</td></tr>
<tr><td><code>--muted</code> on <code>--panel</code></td><td>7.2</td><td>5.5</td><td>4.5</td></tr>
<tr><td><code>--accent</code> on <code>--panel</code></td><td>11.9</td><td>4.9</td><td>4.5</td></tr>
<tr><td><code>--ok</code> on <code>--panel</code></td><td>14.2</td><td>4.7</td><td>4.5</td></tr>
<tr><td><code>--warn</code> on <code>--panel</code></td><td>12.2</td><td>5.2</td><td>4.5</td></tr>
<tr><td><code>--err</code> on <code>--panel</code></td><td>6.8</td><td>4.9</td><td>4.5</td></tr>
<tr><td><code>--line</code> / <code>--track</code> on <code>--bg</code></td><td>1.25 / 1.74</td><td>1.25 / 1.63</td><td>decoration only</td></tr></tbody></table>
<p class="foot">Static, no motion. Generated from design/tui/_src/system-html.mjs.</p>
</div></body></html>`;
fs.writeFileSync(path.join(OUT, 'system.html'), html);
console.log('built system.html');
