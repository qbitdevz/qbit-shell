// Direction 01: ledger rail. Transcript left, one tinted rail on the right at 140+ columns, a status bar always.
import { Screen, norm, len, sp, fit, lr, wrap, rule, padTo } from './lib.mjs';
import { TIERS, P, data, glyph, gauge, banner, card, approvalCard, errorCard, noModelCard, transcript, tail, workerThread, inputText, summaryShort, statusBar, changeRow, shortPath, chips } from './content.mjs';

export const paint = (scr, x, y, lines, maxW, maxRows = 999) => { lines.slice(0, maxRows).forEach((l, k) => scr.put(x, y + k, l, maxW)); return Math.min(lines.length, maxRows); };

const RW = 40;

function section(name, right, w) {
  return lr([['// ', 'ok'], [name, 'muted b']], right ? [[right, 'muted']] : [], w);
}

export function railLines(state, d, w) {
  const L = [];
  const gap = () => L.push([]);
  // tasks
  const done = d.tasks.filter((t) => t.s === 'done').length;
  L.push(section('tasks', d.tasks.length ? `${done}/${d.tasks.length}` : '', w));
  if (!d.tasks.length) L.push([['no tasks yet', 'muted']]);
  if (done) L.push([glyph('done'), [` ${done} done`, 'muted']]);
  d.tasks.filter((t) => t.s !== 'done').forEach((t) => {
    const g = glyph(t.s);
    const lines = wrap([[g[0] + ' ', g[1]], [t.t, t.s === 'todo' ? 'muted' : 'text']], w, 2);
    (t.s === 'run' || t.s === 'ask' ? lines : [fit(lines[0], w)]).forEach((l) => L.push(l));
  });
  // workers
  if (d.workers.length) {
    gap();
    const running = d.workers.filter((x) => x.s === 'run').length;
    L.push(section('workers', running ? `${running} running` : `${d.workers.length} done`, w));
    d.workers.forEach((x) => {
      const g = glyph(x.s);
      const mk = x.sel ? [['▸ ', 'accent b']] : [];
      const row = lr([...mk, [g[0] + ' ', g[1]], [x.n, 'text b']], [[x.time, x.s === 'run' ? 'accent' : 'muted']], w);
      L.push(row);
      if (x.s === 'run') { L.push([['  ', ''], [shortPath(x.t, w - 2), 'muted']]); L.push([['  ', ''], [x.meta, 'muted']]); }
      else L.push([['  ', ''], [x.meta, 'muted']]);
    });
  }
  if (d.jobs.length) {
    gap();
    L.push(section('jobs', String(d.jobs.length), w));
    d.jobs.forEach((j) => { const g = glyph(j.s); L.push(lr([[g[0] + ' ', g[1]], [j.n, 'text']], [[j.time, 'muted']], w)); });
  }
  gap();
  L.push(section('changes', d.changes.files.length ? d.changes.total : '', w));
  if (!d.changes.files.length) L.push([['clean', 'muted']]);
  d.changes.files.forEach((f) => L.push(changeRow(f, w)));
  gap();
  L.push(section('usage', '', w));
  if (!d.modelSet) L.push([['connect a model to see usage', 'muted']]);
  else {
    L.push(lr([['5h   ', 'muted'], ...gauge(d.win5), [` ${d.win5}%`, 'text']], [['resets ' + d.reset5, 'muted']], w));
    L.push([['7d   ', 'muted'], ...gauge(d.win7), [` ${d.win7}%`, 'text']]);
    L.push(lr([['turn', 'muted']], [[d.turnCost, 'text']], w));
    L.push(lr([['cache hit', 'muted']], [[d.cache, 'text']], w));
  }
  return L;
}

function recent(w, sel = true) {
  const rows = [['Add retry with backoff to the update check', 'yesterday 18:20', '$1.97'], ['Fix doctor output on Windows 8.3 paths', 'Tue 14:02', '$0.62']];
  const out = [[['recent sessions', 'muted b']]];
  rows.forEach((r, k) => {
    const meta = w >= 70 ? `${r[1]}  ${r[2]}` : r[1];
    const left = [[k === 0 && sel ? '▸ ' : '  ', 'accent b'], [r[0], k === 0 ? 'text' : 'muted']];
    out.push(lr(left, [[meta, 'muted']], w));
  });
  return out;
}

export function render(state, tier) {
  const { w: W, h: H } = TIERS[tier];
  const scr = new Screen(W, H);
  const d = data(state);
  const rail = tier === 'wide';
  const LW = rail ? W - RW : W;
  const pad = tier === 'phone' ? 1 : 2;
  const tw = LW - pad * 2;
  const bodyRows = H - 3;
  const live = state === 'working' || state === 'worker';

  // rail
  if (rail) {
    scr.fill(LW, 0, RW, H - 1, 'panel');
    paint(scr, LW + 1, 1, railLines(state, d, RW - 2), RW - 2, H - 3);
  }

  // main pane
  let lines = [];
  if (state === 'worker') {
    scr.put(pad, 0, lr([[' workers ', 'muted'], ['›', 'line'], [' worker', 'text b']], [[tier === 'phone' ? `${d.elapsed} · $0.21 ` : `running ${d.elapsed} · sonnet-5-5 · 14k tok · $0.21 `, 'muted']], LW - pad));
    scr.put(0, 1, rule(LW, '─'));
    lines = workerThread(tw);
    paint(scr, pad, 3, lines, tw, bodyRows - 3);
  } else {
    if (state === 'idle' || state === 'nomodel') {
      lines.push([]);
      banner(tw).forEach((l) => lines.push(l));
      lines.push([]);
      if (state === 'idle') { recent(tw).forEach((l) => lines.push(l)); lines.push([]); lines.push([['/', 'accent'], [' commands  ', 'muted'], ['alt+p', 'accent'], [' panel  ', 'muted'], ['alt+a', 'accent'], [' workers', 'muted']]); }
      else noModelCard(Math.min(tw, 72)).forEach((l) => lines.push(l));
    } else {
      lines = transcript(state, tw);
      lines.push([]);
      if (state === 'ok') approvalCard(Math.min(tw, 96), { sprite: tier !== 'phone' }).forEach((l) => lines.push(l));
      if (state === 'error') errorCard(Math.min(tw, 96)).forEach((l) => lines.push(l));
    }
    const shown = tail(lines, bodyRows - 1);
    paint(scr, pad, 1, shown, tw, bodyRows - 1);
  }

  // rule row (the one live accent: a gradient rule while the agent is working)
  const ry = H - 3;
  if (live) scr.put(0, ry, [['━'.repeat(W), 'grad']]); else scr.put(0, ry, rule(W, '─'));
  scr.put(1, ry, [[' ' + d.rule[0] + ' ', d.rule[1] + (state === 'ok' ? ' b' : '')]]);
  const right = state === 'worker' ? (tier === 'phone' ? 'esc back' : 's stop · m message · esc back')
    : rail ? '/ commands · alt+p panel · alt+a workers'
    : [summaryShort(d, tier), tier === 'phone' ? '' : 'alt+p panel'].filter(Boolean).join(' · ');
  const rl = right ? [[' ' + right + ' ', 'muted']] : [];
  scr.put(W - len(rl) - 1, ry, rl);

  // input
  scr.put(pad, H - 2, [['› ', state === 'ok' ? 'muted' : 'accent b'], [inputText(state, tier), 'muted']], W - pad * 2);

  // status bar
  scr.fill(0, H - 1, W, 1, 'raised');
  scr.put(0, H - 1, statusBar(d, tier, { rail }));
  return scr;
}
