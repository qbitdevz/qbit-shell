// Direction 02: status band. One layout at every width. Three fixed rows under the transcript, a drawer for the worker.
import { Screen, len, sp, fit, lr, wrap, rule, padTo } from './lib.mjs';
import { TIERS, P, data, glyph, gauge, banner, approvalCard, errorCard, noModelCard, transcript, tail, workerThread, inputText, statusBar, changeRow } from './content.mjs';
import { paint } from './d1.mjs';

const lab = (name) => [['// ', 'ok'], [name + ' ', 'muted b']];
const dot = [' · ', 'muted'];

export function bandRows(state, d, tier, w) {
  const done = d.tasks.filter((t) => t.s === 'done').length;
  const n = d.tasks.length;
  const cur = d.tasks.find((t) => t.s === 'run' || t.s === 'ask' || t.s === 'fail');
  const taskBar = n ? [...gauge(Math.round(done / n * 100), 5), [` ${done}/${n} `, 'text']] : [];
  const curP = cur ? [[glyph(cur.s)[0] + ' ', glyph(cur.s)[1]], [cur.t, cur.s === 'fail' ? 'err' : 'text']] : [];
  const tasks = n ? [...lab('tasks'), ...taskBar, ...curP] : [...lab('tasks'), ['none yet', 'muted']];
  const wk = d.workers.map((x) => [[glyph(x.s)[0] + ' ', glyph(x.s)[1]], [x.n, 'text'], [' ' + x.time, 'muted']]);
  const join = (items) => items.flatMap((x, k) => (k ? [dot, ...x] : x));
  const jobs = d.jobs.map((j) => [[glyph(j.s)[0] + ' ', glyph(j.s)[1]], [j.n, 'text'], [' ' + j.time, 'muted']]);
  const workers = wk.length ? [...lab('workers'), ...join(wk)] : [...lab('workers'), ['none', 'muted']];
  const jobsP = jobs.length ? [...lab('jobs'), ...join(jobs)] : [...lab('jobs'), ['none', 'muted']];
  const names = d.changes.files.map((f) => f[1].split('/').pop());
  const changes = d.changes.files.length
    ? [...lab('changes'), [d.changes.total, 'text'], ['  ', ''], [names.join(' · '), 'muted']]
    : [...lab('changes'), ['clean', 'muted']];
  const usage = d.modelSet
    ? [...lab('usage'), ['5h ', 'muted'], ...gauge(d.win5), [` ${d.win5}%`, 'text'], dot, ['7d ', 'muted'], [`${d.win7}%`, 'text'], dot, ['turn ', 'muted'], [d.turnCost, 'text']]
    : [...lab('usage'), ['connect a model', 'muted']];
  if (tier === 'wide') {
    const A = 74; const B = w - A - 2;
    return [
      [...padTo(tasks, A), ...fit(jobsP, B)],
      [...padTo(workers, A), ...fit(usage, B)],
      [...padTo(changes, A), ...lr([], [['alt+p panel · alt+a workers', 'muted']], B)],
    ];
  }
  if (tier === 'narrow') {
    return [
      fit(tasks, w),
      fit([...workers.length ? workers : [], ...(d.jobs.length ? [dot, ...jobsP.slice(2)] : [])], w),
      fit([...changes.slice(0, 3), ...(d.changes.files.length ? [['  ', ''], ['5h ' + d.win5 + '%', 'muted']] : [])], w),
    ];
  }
  // phone
  const wrun = d.workers.filter((x) => x.s === 'run').length;
  const phoneR2 = [...lab('work'), ...(d.workers.length ? [[`${wrun ? wrun + ' running' : d.workers.length + ' done'}`, 'text']] : [['none', 'muted']]), ...(d.jobs.length ? [dot, [`${d.jobs.length} job`, 'text']] : [])];
  const phoneR3 = [...lab('files'), [d.changes.files.length ? d.changes.total : 'clean', d.changes.files.length ? 'text' : 'muted']];
  return [fit(tasks, w), fit(phoneR2, w), fit(phoneR3, w)];
}

export function render(state, tier) {
  const { w: W, h: H } = TIERS[tier];
  const scr = new Screen(W, H);
  const d = data(state);
  const live = state === 'working' || state === 'worker';
  const cw = Math.min(W - 2, 100);
  const x0 = Math.floor((W - cw) / 2);
  const pad = tier === 'phone' ? 1 : 2;
  const tw = cw - pad * 2;
  const drawerH = state === 'worker' ? (tier === 'wide' ? 13 : tier === 'narrow' ? 13 : 15) : 0;
  const bandTop = H - 5 - 1 - drawerH; // hairline row
  const rows = bandTop; // transcript rows above the hairline

  // transcript (centered column)
  let lines = [];
  if (state === 'idle' || state === 'nomodel') {
    lines.push([]);
    banner(tw).forEach((l) => lines.push(l));
    lines.push([]);
    if (state === 'idle') {
      lines.push([['recent sessions', 'muted b']]);
      [['Add retry with backoff to the update check', 'yesterday 18:20'], ['Fix doctor output on Windows 8.3 paths', 'Tue 14:02']].forEach((r, k) => lines.push(lr([[k === 0 ? '▸ ' : '  ', 'accent b'], [r[0], k === 0 ? 'text' : 'muted']], [[r[1], 'muted']], tw)));
      lines.push([]);
      lines.push([['/', 'accent'], [' commands  ', 'muted'], ['alt+p', 'accent'], [' panel  ', 'muted'], ['alt+a', 'accent'], [' workers', 'muted']]);
    } else noModelCard(Math.min(tw, 72)).forEach((l) => lines.push(l));
  } else {
    lines = transcript(state === 'worker' ? 'working' : state, tw);
    lines.push([]);
    if (state === 'ok') approvalCard(tw, { sprite: tier !== 'phone' }).forEach((l) => lines.push(l));
    if (state === 'error') errorCard(tw).forEach((l) => lines.push(l));
  }
  paint(scr, x0 + pad, 1, tail(lines, rows - 1), tw, rows - 1);

  // band surface
  const bandY = bandTop + 1;
  scr.fill(0, bandY, W, 5 + drawerH - 0, 'panel');
  // hairline: the one accent while live
  if (live) scr.put(0, bandTop, [['━'.repeat(W), 'grad']]); else scr.put(0, bandTop, rule(W, '─'));

  // drawer
  if (state === 'worker') {
    const dw = W - pad * 2;
    scr.put(pad, bandY, lr([...lab('worker'), ['◐ ', 'accent'], ['running ' + d.elapsed, 'accent'], tier === 'phone' ? ['', ''] : [' · sonnet-5-5 · 14k tok · $0.21', 'muted']], [['esc back', 'muted']], dw));
    scr.put(pad, bandY + 1, rule(dw, '─'));
    paint(scr, pad, bandY + 2, workerThread(dw, tier !== 'wide'), dw, drawerH - 4);
    scr.put(pad, bandY + drawerH - 1, rule(W - pad * 2, '─'));
    scr.put(pad, bandY + drawerH - 2, lr([['s', 'accent'], [' stop  ', 'muted'], ['m', 'accent'], [' message  ', 'muted'], ['↑↓', 'accent'], [' other worker', 'muted']], [], dw));
  }
  // band rows
  const by = bandY + drawerH;
  const bandRowsL = state === 'worker' ? bandRows(state, d, tier, W - pad * 2).slice(0, 3) : bandRows(state, d, tier, W - pad * 2);
  bandRowsL.forEach((l, k) => scr.put(pad, by + k, l, W - pad * 2));
  // an ok state turns the first band row into the pending question
  if (state === 'ok') scr.put(pad, by, fit([...lab('tasks'), ...gauge(83, 5), [' 5/6 ', 'text'], ['◆ ', 'accent'], ['Push the branch so CI runs', 'text']], W - pad * 2));

  // input and status
  scr.put(pad, H - 2, [['› ', state === 'ok' ? 'muted' : 'accent b'], [inputText(state, tier), 'muted']], W - pad * 2);
  scr.fill(0, H - 1, W, 1, 'raised');
  scr.put(0, H - 1, statusBar(d, tier, { rail: true, label: [[tier === 'phone' ? d.rule[0].replace('your ', '') : d.rule[0], d.rule[1] + (state === 'ok' ? ' b' : '')]] }));
  return scr;
}
