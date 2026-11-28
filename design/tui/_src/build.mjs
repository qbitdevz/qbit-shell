// Builds the self-contained artboards in design/tui/ from the cell-grid renderers.
// Usage: node build.mjs            -> writes 01-*.html, 02-*.html, 03-*.html, design.json
//        node build.mjs --text d1 working wide   -> prints one screen as plain text
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toHtml } from './lib.mjs';
import { STATES, TIERS } from './content.mjs';
import * as d1 from './d1.mjs';
import * as d2 from './d2.mjs';
import * as d3 from './d3.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mods = { d1, d2, d3 };

if (process.argv[2] === '--text') {
  const [, , , m, s, t] = process.argv;
  console.log(mods[m].render(s, t).text());
  process.exit(0);
}

const DIRECTIONS = [
  {
    mod: 'd1', file: '01-ledger-rail.html', title: 'Ledger rail',
    tradeoff: 'Everything live stays on screen: a right rail at 140+ columns lists tasks, workers, jobs, changes and usage, and the same facts fold into one summary row below 100 columns. Strongest for watching parallel work; the rail costs 40 columns of transcript and the question for your OK is only one card among the transcript, so it is the weakest of the three at making the decision unmissable.',
    type: 'Terminal font is the user\'s own. Recommended and used in the brand: JetBrains Mono (400/500), which keeps the box characters and the ━ ─ gauges on the same cell width; Cascadia Mono and Consolas are acceptable fallbacks.',
    notes: {
      idle: 'Banner and recent sessions on the left; the rail already shows empty sections, so the layout never jumps when the first task starts. The wordmark gradient is the one accent.',
      working: 'The gradient rule above the input is the single live accent. Tasks, the running worker, the job and the changes sit in the rail; the summary row replaces it below 140 columns.',
      ok: 'The approval card sits in the flow, directly above the input, with bit0. The rule label says the agent is waiting; the rail shows every worker done, so nothing else competes.',
      worker: 'alt+a swaps the transcript pane for the worker thread. The rail stays, with the selected worker marked ▸. Esc returns.',
      error: 'A red card names what happened, what was kept and the one action to take. Tasks keep their state; the paused task is marked ✗.',
      nomodel: 'First run: two commands, in order. The rail shows empty states and says usage needs a model.',
    },
  },
  {
    mod: 'd2', file: '02-status-band.html', title: 'Status band',
    tradeoff: 'One layout at every width: no rail, no breakpoint. Three fixed rows under the transcript carry tasks, workers and jobs, changes and cost, and a drawer opens upward for the live worker. The transcript keeps a reading measure and stays centered on wide screens. Cheapest to build and to read on narrow terminals; it spends three rows all the time and shows less detail than a rail.',
    type: 'Terminal font is the user\'s own. Recommended: JetBrains Mono (brand mono, 400/500). Band labels are lowercase mono with the green // marker from the brand, no extra typeface.',
    notes: {
      idle: 'The band is already there but quiet: three rows of empty states. The transcript column is centered at a reading width of 100 columns.',
      working: 'The band top edge is a gradient hairline while work is live: the one accent. Row 1 tasks, row 2 workers and jobs, row 3 changes and spend.',
      ok: 'Same card as the others, but the band row 1 turns into the decision context (what is pending) so the user sees the question and the state of the work together.',
      worker: 'The band grows into a drawer upward with the worker thread; the transcript above keeps its place and shrinks.',
      error: 'The error card is in the flow; band row 1 shows the paused task and the band goes quiet (no accent).',
      nomodel: 'Setup steps in a card. Band rows show empty states and the status row says no model.',
    },
  },
  {
    mod: 'd3', file: '03-ok-focus.html', title: 'Focus on your OK',
    tradeoff: 'Built around one question: is the agent waiting for me? A single "now" line is always first; when the agent needs an OK the transcript recedes and a decision sheet with bit0 takes the center, with the three facts you need to decide (what runs, what changed, what it costs) next to it. Panels are summoned (alt+p), not persistent. Best for deciding fast and for narrow terminals; hides parallel work until you ask for it.',
    type: 'Terminal font is the user\'s own. Recommended: JetBrains Mono (brand mono, 400/500). The decision sheet uses bold and the accent color for hierarchy, never a bigger size.',
    notes: {
      idle: 'A centered stage: banner, recent sessions, one prompt. Nothing else is on screen.',
      working: 'The now line (gradient bar) says what is happening and for how long; the last exchange is the only transcript shown. Counters sit in a quiet ambient strip at the right (140+) or in the status row.',
      ok: 'The transcript recedes. The decision sheet holds the command, the reason, where it goes, the change summary and the cost so far; bit0 appears once, here.',
      worker: 'The worker thread takes the stage in place of the now line; the ambient strip keeps cost and context.',
      error: 'The sheet pattern is reused for the error: what happened, what was kept, one action.',
      nomodel: 'The stage shows only the two setup steps.',
    },
  },
];

import { CSS } from './theme.mjs';

const JS = `
(function(){
  var b=document.body, h=new URLSearchParams(location.hash.slice(1));
  function setTier(t){b.dataset.tier=t;document.querySelectorAll('[data-set-tier]').forEach(function(x){x.setAttribute('aria-pressed',String(x.dataset.setTier===t))})}
  function setTheme(t){document.documentElement.dataset.theme=t;document.querySelectorAll('[data-set-theme]').forEach(function(x){x.setAttribute('aria-pressed',String(x.dataset.setTheme===t))})}
  document.querySelectorAll('[data-set-tier]').forEach(function(x){x.addEventListener('click',function(){setTier(x.dataset.setTier)})});
  document.querySelectorAll('[data-set-theme]').forEach(function(x){x.addEventListener('click',function(){setTheme(x.dataset.setTheme)})});
  var w=window.innerWidth;
  setTier(h.get('tier')||(w>=1180?'wide':w>=700?'narrow':'phone'));
  setTheme(h.get('theme')||'dark');
})();
`;

function page(dir) {
  const m = mods[dir.mod];
  const sections = STATES.map((s, n) => {
    const figs = Object.entries(TIERS).map(([t, def]) => {
      const scr = m.render(s.id, t);
      return `<figure data-tier="${t}"><figcaption>${def.label}</figcaption><div class="scroll" tabindex="0" role="region" aria-label="${s.title}, ${def.label}"><pre class="grid" style="--cols:${def.w}" role="img" aria-label="Terminal mockup, ${s.alt}. ${def.w} columns.">${toHtml(scr)}</pre></div></figure>`;
    }).join('\n');
    return `<section class="state" id="${s.id}" aria-labelledby="h-${s.id}">
<h2 id="h-${s.id}"><span class="mono">${String(n + 1).padStart(2, '0')} /</span>${s.title}</h2>
<p class="note">${dir.notes[s.id]}</p>
${figs}
</section>`;
  }).join('\n');
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>qbit-shell TUI · ${dir.title}</title>
<style>${CSS}</style>
</head>
<body data-tier="wide">
<div class="wrap">
<header class="top">
<div class="eyebrow">// qbit-shell <span>· TUI direction ${dir.file.slice(0, 2)}</span></div>
<h1><em>${dir.title}</em></h1>
<p class="lede"><b>Tradeoff.</b> ${dir.tradeoff}</p>
<p class="lede"><b>Typeface.</b> ${dir.type}</p>
</header>
<div class="bar" role="toolbar" aria-label="View options">
<span><span class="lbl">width</span><span class="seg" role="group" aria-label="Terminal width"><button type="button" data-set-tier="wide" aria-pressed="true">Wide 150</button><button type="button" data-set-tier="narrow" aria-pressed="false">Narrow 80</button><button type="button" data-set-tier="phone" aria-pressed="false">Phone 44</button></span></span>
<span><span class="lbl">theme</span><span class="seg" role="group" aria-label="Theme"><button type="button" data-set-theme="dark" aria-pressed="true">Dark</button><button type="button" data-set-theme="light" aria-pressed="false">Light</button></span></span>
<nav class="states" aria-label="Screens">${STATES.map((s) => `<a href="#${s.id}">${s.title}</a>`).join('')}</nav>
</div>
<main>
${sections}
</main>
<p class="foot">Mockup of the qbit-shell terminal UI. Every glyph is one terminal cell; colors are the roles in design/system.md. Static: no motion, so reduced-motion needs nothing. Generated from design/tui/_src.</p>
</div>
<script>${JS}</script>
</body>
</html>
`;
}

const manifest = {
  title: 'qbit-shell TUI',
  brief: 'Terminal UI for qbit-shell with the qbitdev identity: banner, theme, status bar, changes and tasks, live worker view, usage and cost, background jobs, notice cards. Three compositions, each covering idle, working, waiting for your OK, worker running, error, no model, narrow and wide.',
  artboards: [],
};
for (const dir of DIRECTIONS) {
  fs.writeFileSync(path.join(OUT, dir.file), page(dir));
  manifest.artboards.push({ file: dir.file, title: dir.title, tradeoff: dir.tradeoff.split('. ')[0] + '.', width: 1440, height: 900 });
}
fs.writeFileSync(path.join(OUT, 'design.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('built', DIRECTIONS.map((d) => d.file).join(', '));
