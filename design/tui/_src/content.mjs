// Shared scenario and content builders. One session, six states. Text only; layout lives in d1/d2/d3.
import { norm, len, sp, fit, lr, wrap, indent, gradient, rule } from './lib.mjs';

export const STATES = [
  { id: 'idle', title: 'Idle', alt: 'Fresh session in a repository, no task yet' },
  { id: 'working', title: 'Agent working', alt: 'Agent is working, a worker writes a test, a job runs' },
  { id: 'ok', title: 'Waiting for your OK', alt: 'Agent asks permission to push the branch' },
  { id: 'worker', title: 'Worker running', alt: 'Live view of the worker thread' },
  { id: 'error', title: 'Error', alt: 'The login expired and the run stopped' },
  { id: 'nomodel', title: 'No model configured', alt: 'First run, no provider connected' },
];
export const TIERS = {
  wide: { w: 150, h: 36, label: 'Wide 150 × 36 (140+ columns)' },
  narrow: { w: 80, h: 26, label: 'Narrow 80 × 26 (under 100 columns)' },
  phone: { w: 44, h: 30, label: 'Phone 44 × 30 (390 px equivalent)' },
};

export const P = { branch: 'feat/update-notice', repo: '~/work/qbit-shell', model: 'claude-sonnet-5-5', effort: 'medium', version: '0.3.0' };

// Glyph family (geometric): one set, used everywhere.
export const G = {
  done: ['✓', 'ok'], run: ['◐', 'accent'], todo: ['○', 'muted'], fail: ['✗', 'err'], ask: ['◆', 'accent'], warn: ['!', 'warn'],
};
export const glyph = (k) => [G[k][0], G[k][1]];

export const gauge = (pct, n = 8, fillStyle = 'text') => {
  const f = Math.round((pct / 100) * n);
  return [['━'.repeat(f), fillStyle], ['─'.repeat(n - f), 'track']];
};

// ---------- per-state data ----------
export function data(state) {
  const base = {
    mode: 'Normal', ctx: 38, cost: '$1.84', turnCost: '$0.12', modelSet: true,
    win5: 41, win7: 12, reset5: '2h 10m', cache: '82%', tokens: '76k in · 9k out',
  };
  const files = [
    ['M', 'src/update/check.js', '+18', '−3'],
    ['A', 'test/update-check.test.js', '+42', ''],
    ['M', 'package.json', '+1', '−1'],
    ['M', 'docs/update.md', '+6', ''],
  ];
  const changes = { files, total: '4 files +67 −4' };
  const empty = { files: [], total: 'clean' };
  switch (state) {
    case 'idle': return { ...base, ctx: 0, cost: '$0.00', win5: 41, tasks: [], workers: [], jobs: [], changes: empty, rule: ['○ ready', 'muted'], elapsed: '', branchDirty: 0 };
    case 'nomodel': return { ...base, ctx: 0, cost: '$0.00', modelSet: false, tasks: [], workers: [], jobs: [], changes: empty, rule: ['○ no model', 'warn'], elapsed: '', branchDirty: 0 };
    case 'working': return {
      ...base, changes, branchDirty: 4, rule: ['◐ working 0:42', 'accent'], elapsed: '0:42',
      tasks: [{ s: 'done', t: 'Read the update-check flow' }, { s: 'done', t: 'Plan the retry: 1s, 2s, 4s' }, { s: 'run', t: 'Write a failing test for the backoff' }, { s: 'todo', t: 'Implement the retry in check.js' }, { s: 'todo', t: 'Run npm test' }],
      workers: [{ s: 'run', n: 'worker', t: 'test/update-check.test.js', time: '1:12', meta: '14k tok · $0.21' }, { s: 'done', n: 'explore', t: 'callers of check()', time: '0:38', meta: '9k tok · $0.04' }],
      jobs: [{ s: 'run', n: 'npm test', time: '0:41' }],
    };
    case 'worker': return {
      ...base, changes, branchDirty: 4, rule: ['◐ working 1:12', 'accent'], elapsed: '1:12',
      tasks: [{ s: 'done', t: 'Read the update-check flow' }, { s: 'done', t: 'Plan the retry: 1s, 2s, 4s' }, { s: 'run', t: 'Write a failing test for the backoff' }, { s: 'todo', t: 'Implement the retry in check.js' }, { s: 'todo', t: 'Run npm test' }],
      workers: [{ s: 'run', n: 'worker', t: 'test/update-check.test.js', time: '1:12', meta: '14k tok · $0.21', sel: true }, { s: 'done', n: 'explore', t: 'callers of check()', time: '0:38', meta: '9k tok · $0.04' }],
      jobs: [{ s: 'run', n: 'npm test', time: '0:41' }],
    };
    case 'ok': return {
      ...base, cost: '$2.31', ctx: 44, changes, branchDirty: 4, rule: ['◆ waiting for your OK', 'accent'], elapsed: '',
      tasks: [{ s: 'done', t: 'Read the update-check flow' }, { s: 'done', t: 'Plan the retry: 1s, 2s, 4s' }, { s: 'done', t: 'Write a failing test' }, { s: 'done', t: 'Implement the retry' }, { s: 'done', t: 'Run npm test' }, { s: 'ask', t: 'Push the branch so CI runs' }],
      workers: [{ s: 'done', n: 'worker', t: 'test/update-check.test.js', time: '1:48', meta: '16k tok · $0.26' }, { s: 'done', n: 'explore', t: 'callers of check()', time: '0:38', meta: '9k tok · $0.04' }, { s: 'done', n: 'verify', t: 'npm test, 142 pass', time: '0:58', meta: '6k tok · $0.03' }],
      jobs: [{ s: 'done', n: 'npm test', time: '0:58 · 142 pass' }],
    };
    case 'error': return {
      ...base, cost: '$1.97', changes, branchDirty: 4, rule: ['✗ stopped', 'err'], elapsed: '',
      tasks: [{ s: 'done', t: 'Read the update-check flow' }, { s: 'done', t: 'Plan the retry: 1s, 2s, 4s' }, { s: 'done', t: 'Write a failing test' }, { s: 'fail', t: 'Implement the retry (paused)' }, { s: 'todo', t: 'Run npm test' }],
      workers: [{ s: 'done', n: 'worker', t: 'test/update-check.test.js', time: '1:48', meta: '16k tok · $0.26' }],
      jobs: [],
    };
  }
}

// ---------- banner and bit0 ----------
export const MARK = [' ╱▔▔▔▔╲ ', '▕  Q   ▏', ' ╲▁▁▁▁╱ '];
export const markLines = () => [
  [[MARK[0], 'grad']],
  [['▕', 'gr6'], ['  ', ''], ['Q', 'text b'], ['   ', ''], ['▏', 'gr17']],
  [[MARK[2], 'grad']],
];
// bit0: the hexagon head with the visor eyes and the green antenna node. Name appears with it.
export const bit0 = () => [
  [['   ●    ', 'ok']],
  [[' ╱▔▔▔▔╲ ', 'accent']],
  [['▕', 'accent'], [' ', ''], ['•', 'accent b'], ['  ', ''], ['•', 'accent b'], [' ', ''], ['▏', 'accent']],
  [[' ╲▁▁▁▁╱ ', 'accent']],
];

export function banner(w, { full = true } = {}) {
  const m = markLines();
  const word = [['qbit', 'grad b'], ['-', 'muted'], ['shell', 'grad b']];
  // gradient across the whole wordmark: build per-char parts
  const txt = 'qbit-shell';
  const parts = [...txt].map((ch, k) => [ch, 'gr' + Math.round((k / (txt.length - 1)) * 23) + ' b']);
  if (w < 60) {
    return [
      [...m[0].map((p) => p)],
      [...m[1], [' ', ''], ...parts],
      [...m[2], [' ', ''], ['v' + P.version, 'muted']],
      [['  ', ''], ['software, agents, automation', 'muted']],
      [['  ', ''], ['built to fit, with your OK', 'muted']],
    ];
  }
  return [
    [...m[0]],
    [...m[1], ['   ', ''], ...parts, ['  ', ''], ['v' + P.version, 'muted']],
    [...m[2], ['   ', ''], ['software, agents and automation, with your OK', 'muted']],
  ];
}

// ---------- notice cards ----------
const KIND = { info: 'accent', ok: 'ok', warn: 'warn', err: 'err', ask: 'accent' };
// Returns lines exactly w wide. body: array of lines (already wrapped to w-4). foot: optional last line.
export function card(kind, title, body, w, { right = '', foot = null, bold = false } = {}) {
  const c = KIND[kind];
  const bs = c + (bold ? ' b' : '');
  const titleParts = [['╭─ ', bs], ...norm(title), [' ', bs]];
  const rightParts = right ? [[' ', bs], [right, 'muted'], [' ', bs]] : [];
  const fill = w - 1 - len(titleParts) - len(rightParts);
  const top = [...titleParts, [sp(0), ''], ['─'.repeat(Math.max(0, fill)), bs], ...rightParts, ['╮', bs]];
  const row = (l) => { const f = fit(l, w - 4); return [['│ ', bs], ...f, [sp(w - 4 - len(f)), ''], [' │', bs]]; };
  const out = [fit(top, w), ...body.map(row)];
  if (foot) { out.push(row([])); foot.forEach((l) => out.push(row(l))); }
  out.push([['╰' + '─'.repeat(w - 2) + '╯', bs]]);
  return out;
}

export const chip = (key, label, primary = false) => primary
  ? [[' ' + key + ' ', 'on:accent bg b'], [' ' + label, 'text b']]
  : [[' ' + key + ' ', 'on:raised accent'], [' ' + label, 'muted']];

// Row of chips, wrapped to w. Returns lines.
export function chips(list, w) {
  const lines = [[]]; let n = 0;
  for (const [k, l, p] of list) {
    const c = chip(k, l, p); const cl = len(c) + 2;
    if (n + cl > w && n > 0) { lines.push([]); n = 0; }
    lines[lines.length - 1].push(...c, ['  ', '']); n += cl;
  }
  return lines.map((l) => (l.length ? l.slice(0, -1) : l));
}

export function approvalCard(w, { sprite = true } = {}) {
  const inner = w - 4;
  const sw = sprite ? 10 : 0;
  const tw = inner - sw;
  const field = (k, v, vs = 'text') => wrap([[k.padEnd(6), 'muted'], [v, vs]], tw, 6);
  const text = [
    ...field('run', 'git push origin feat/update-notice', 'text b'),
    ...field('why', 'Tests pass locally. CI runs on Linux, macOS and Windows.'),
    ...field('goes', 'origin, github.com/qbitdev/qbit-shell'),
    ...field('size', '3 commits · 4 files · +67 −4'),
  ];
  const art = sprite ? bit0() : [];
  const body = text.map((l, k) => (sprite ? [...(art[k] ?? [[sp(8), '']]), [sp(2), ''], ...l] : l));
  const foot = chips([['y', 'allow once', true], ['s', 'allow this session'], ['n', 'deny'], ['tab', 'say what to change']], inner);
  return card('ask', [['bit0 asks', 'b']], body, w, { right: w < 60 ? 'Normal mode' : 'Normal mode asks before a push', foot, bold: true });
}

export function errorCard(w) {
  const inner = w - 4;
  const body = [
    ...wrap('claude-sonnet-5-5 answered 401: the login expired. Nothing was lost: 4 files changed, 2 of 5 tasks done.', inner),
  ];
  const foot = chips([['l', '/login', true], ['r', 'retry'], ['m', 'other model']], inner);
  return card('err', [['login expired', 'b']], body, w, { foot, right: 'provider', bold: false });
}

export function noModelCard(w) {
  const inner = w - 4;
  const step = (n, cmd, txt) => wrap([[n + '  ', 'muted'], [cmd, 'accent b'], ['  ' + txt, 'text']], inner, 5);
  const body = [
    ...wrap('qbit-shell needs a model before it can work. Two steps, once:', inner),
    ...step('1', '/login', 'connect a provider or a local model'),
    ...step('2', '/model', 'choose the model to use'),
  ];
  return card('warn', [['no model configured', 'b']], body, w, { right: 'first run' });
}

// ---------- transcript ----------
const userLine = (w) => wrap([['› ', 'accent'], ['Add retry with backoff to the update check: three tries, then stay quiet. Cover it with a test.', 'text b']], w, 2);
const tool = (g, verb, target, right, rs, w) => {
  const left = [[g[0] + ' ', g[1]], [verb.padEnd(8), 'muted'], [target, 'text']];
  return lr(left, right ? [[right, rs || 'muted']] : [], w);
};

export function transcript(state, w, history = true) {
  const out = [];
  const gap = () => out.push([]);
  const para = (t, st = '') => wrap([[t, st]], w).forEach((l) => out.push(l));
  const t = (g, verb, target, right, rs) => out.push(tool(g, verb, target, right, rs, w));
  if (state === 'idle' || state === 'nomodel') return out;
  if (state !== 'worker' && history) {
    wrap([['› ', 'accent'], ['How does the update check decide when to show the notice?', 'text b']], w, 2).forEach((l) => out.push(l));
    gap();
    t(glyph('done'), 'read', 'docs/update.md', '0.1s');
    t(glyph('done'), 'read', 'src/update/notify.js', '0.1s');
    gap();
    para('check() runs once a day, compares the latest release tag with the installed version and calls notify() when it is newer. A failed request throws, so the notice never shows and nothing is retried.');
    gap();
  }
  userLine(w).forEach((l) => out.push(l));
  gap();
  if (state === 'working') {
    para("I'll start with a failing test, then change the check. A worker writes the test while I read the callers.");
    gap();
    t(glyph('done'), 'read', 'src/update/check.js', '0.1s');
    t(glyph('done'), 'read', 'src/update/notify.js', '0.1s');
    t(glyph('run'), 'worker', 'write test/update-check.test.js', '1:12', 'accent');
    t(glyph('done'), 'edit', 'src/update/check.js', '+18 −3');
    gap();
    para('The check now retries after 1s, 2s and 4s and gives up on the third failure. The notice stays quiet when every try fails. I am waiting for the worker test before I run anything.');
  } else if (state === 'ok') {
    t(glyph('done'), 'edit', 'src/update/check.js', '+18 −3');
    t(glyph('done'), 'edit', 'package.json', '+1 −1');
    t(glyph('done'), 'bash', 'npm test', '142 pass · 0.9s', 'ok');
    gap();
    para('Tests pass: 142, none failing. The retry waits 1s, 2s and 4s and the notice stays quiet when all three tries fail. I want to push the branch so CI runs on the three systems.');
  } else if (state === 'error') {
    para("I'll start with a failing test, then change the check.");
    gap();
    t(glyph('done'), 'read', 'src/update/check.js', '0.1s');
    t(glyph('done'), 'worker', 'write test/update-check.test.js', '1:48', 'ok');
    t(glyph('done'), 'edit', 'src/update/check.js', '+18 −3');
    t(glyph('fail'), 'model', 'request failed', '401', 'err');
  }
  return out;
}

// Pin the tail of lines to `rows` (the transcript scrolls to the bottom).
export const tail = (lines, rows) => (lines.length > rows ? lines.slice(lines.length - rows) : lines);

// ---------- worker thread ----------
export function workerThread(w, compact = false) {
  const out = [];
  const stamp = (t, g, verb, target, right, rs) => out.push(lr([[t + '  ', 'muted'], [g[0] + ' ', g[1]], [verb.padEnd(6), 'muted'], [target, 'text']], right ? [[right, rs || 'muted']] : [], w));
  wrap([['brief  ', 'muted'], ['Write a failing test for retry with backoff in test/update-check.test.js. Do not touch src/.', 'text']], w, 7).forEach((l) => out.push(l));
  out.push([]);
  stamp('0:03', glyph('done'), 'read', 'src/update/check.js', '0.1s');
  stamp('0:09', glyph('done'), 'read', 'test/ (no update test yet)', '0.1s');
  stamp('0:21', glyph('done'), 'write', 'test/update-check.test.js', '+42', 'ok');
  stamp('0:48', glyph('run'), 'bash', 'node --test test/update-check.test.js', '0:24', 'accent');
  wrap([[sp(6), ''], ['✗ ', 'err'], [compact ? '3 tests fail, as expected' : '3 tests fail: retry is not implemented yet. This is the failure I want.', 'text']], w, 8).forEach((l) => out.push(l));
  if (compact) return out;
  out.push([]);
  wrap([['returns  ', 'muted'], ['the test file and the failing output, to the orchestrator', 'text']], w, 9).forEach((l) => out.push(l));
  return out;
}

// ---------- shared rows ----------
export function inputText(state, tier) {
  const short = tier === 'phone';
  return {
    idle: short ? 'describe the task, or / for commands' : 'describe what you want, or / for commands',
    working: short ? 'type to queue a message' : 'type to queue a message; it is read after this step',
    ok: short ? 'answer above, or type a change' : 'answer above with y, s or n, or type what to change',
    worker: short ? 'message the orchestrator' : 'message the orchestrator; esc returns to the session',
    error: short ? '/login, then enter to continue' : '/login, then press enter to continue the task',
    nomodel: short ? '/login to connect a model' : '/login to connect a model, then /model',
  }[state];
}

export function summaryShort(d, tier) {
  const done = d.tasks.filter((t) => t.s === 'done').length;
  const wr = d.workers.filter((x) => x.s === 'run').length;
  const parts = [];
  if (d.tasks.length) parts.push(tier === 'phone' ? `${done}/${d.tasks.length}` : `${done}/${d.tasks.length} tasks`);
  if (wr) parts.push(tier === 'phone' ? `${wr}w` : `${wr} worker`);
  const jr = d.jobs.filter((x) => x.s === 'run').length;
  if (jr) parts.push(tier === 'phone' ? `${jr}j` : `${jr} job`);
  if (d.changes.files.length) parts.push(tier === 'phone' ? `${d.changes.files.length}f` : d.changes.total);
  return parts.join(' · ');
}

export function statusBar(d, tier, { rail = false, dirty = true, label = null, bare = false } = {}) {
  const dirt = d.branchDirty && !rail && dirty ? [[' ±' + d.branchDirty, 'warn']] : [];
  const mode = d.mode === 'Normal' ? [] : [[d.mode, 'warn b']];
  const model = d.modelSet
    ? [[tier === 'wide' ? `${P.model} · ${P.effort}` : tier === 'narrow' ? 'sonnet-5-5 · med' : 'sonnet-5-5', 'text']]
    : [['no model', 'warn b']];
  const ctx = d.modelSet && d.ctx > 0 ? (tier === 'wide' ? [['ctx ', 'muted'], ...gauge(d.ctx), [` ${d.ctx}%`, 'text']] : [['ctx ', 'muted'], [`${d.ctx}%`, 'text']]) : [];
  const cost = d.modelSet && d.ctx > 0 ? [[d.cost, 'text']] : [];
  const sep = ['  │  ', 'line'];
  const lab = label ? [...label, tier === 'phone' ? ['  ', ''] : sep] : [];
  const left = bare ? [[' ', ''], ...(label || [])] : tier === 'phone'
    ? [[' ', ''], ...lab, ...(label ? [] : [[P.branch.replace('feat/', ''), 'text']]), ...dirt]
    : [[' ', ''], ...lab, [P.branch, 'text'], ...dirt, ...(mode.length ? [sep, ...mode] : [])];
  const rightParts = tier === 'phone' ? [ctx, cost] : [model, ctx, cost];
  const right = rightParts.filter((x) => x.length).flatMap((x, k) => (k ? [sep, ...x] : x)).concat([[' ', '']]);
  return lr(left, right, tier === 'wide' ? 150 : tier === 'narrow' ? 80 : 44, 1);
}

export const shortPath = (p, w) => {
  if ([...p].length <= w) return p;
  const parts = p.split('/'); const file = parts.pop();
  let s = file;
  while (parts.length && [...('…/' + parts[parts.length - 1] + '/' + s)].length <= w) s = parts.pop() + '/' + s;
  return [...('…/' + s)].length <= w ? '…/' + s : '…' + [...file].slice(-(w - 1)).join('');
};

export function changeRow(f, w) {
  const [k, p, add, del] = f;
  const stat = [add ? [add, 'ok'] : ['', ''], del ? [' ' + del, 'err'] : ['', '']];
  const sw = len(stat);
  const kind = k === 'A' ? ['A', 'ok b'] : ['M', 'warn b'];
  return lr([kind, [' ', ''], [shortPath(p, w - sw - 4), 'text']], stat, w);
}

export { norm, len, sp, fit, lr, wrap, indent, gradient, rule };
