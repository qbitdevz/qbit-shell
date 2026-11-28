// Direction 03: focus on your OK. A centered stage; the question for the user takes the center when it exists.
import { Screen, len, sp, fit, lr, wrap, rule, center } from './lib.mjs';
import { TIERS, P, data, glyph, gauge, banner, card, chips, bit0, noModelCard, transcript, tail, workerThread, inputText, statusBar, G } from './content.mjs';
import { paint } from './d1.mjs';

const field = (k, v, tw, vs = 'text') => wrap([[k.padEnd(8), 'muted'], [v, vs]], tw, 8);

function decisionSheet(w, tier) {
  const inner = w - 4;
  const sprite = tier !== 'phone';
  const tw = inner - (sprite ? 10 : 0);
  const text = [
    ...field('run', 'git push origin feat/update-notice', tw, 'text b'),
    ...field('why', 'Tests pass locally. CI runs on Linux, macOS and Windows.', tw),
    ...field('goes', 'origin, github.com/qbitdev/qbit-shell', tw),
    [],
    ...field('changed', '4 files +67 −4, 3 commits ahead of origin', tw),
    ...field('checked', 'npm test: 142 pass, 0 fail', tw),
    ...field('spent', '$2.31 · context 44% · 5h window 41%', tw),
  ];
  const art = sprite ? bit0() : [];
  const body = text.map((l, k) => (sprite ? [...(art[k] ?? [[sp(8), '']]), [sp(2), ''], ...l] : l));
  const foot = chips([['y', 'allow once', true], ['s', 'allow this session'], ['n', 'deny'], ['tab', 'say what to change']], inner);
  return card('ask', [['bit0 asks', 'b']], body, w, { right: tier === 'phone' ? 'Normal mode' : 'Normal mode asks before a push', foot, bold: true });
}

function errorSheet(w) {
  const inner = w - 4;
  const body = [
    ...wrap('claude-sonnet-5-5 answered 401: the login expired.', inner),
    [],
    ...field('kept', '4 files changed (+67 −4), 2 of 5 tasks done, $1.97 spent', inner),
    ...field('paused', 'Implement the retry in check.js', inner),
  ];
  const foot = chips([['l', '/login', true], ['r', 'retry'], ['m', 'other model']], inner);
  return card('err', [['login expired', 'b']], body, w, { foot });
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

  // header row: identity left, place right. Plain: the accent is kept for the stage.
  if (state !== 'idle' && state !== 'nomodel') scr.put(x0 + 1, 0, [['⬢ ', 'muted'], ['qbit-shell', 'text b']]);
  const place = [[tier === 'phone' ? P.branch.replace('feat/', '') : P.branch, 'muted']];
  scr.put(x0 + cw - len(place) - 1, 0, place);
  scr.put(x0, 1, rule(cw, '─'));

  const top = 2;
  const bottom = H - 3; // last stage row
  const rows = bottom - top + 1;
  let stage = [];

  if (state === 'idle' || state === 'nomodel') {
    banner(tw).forEach((l) => stage.push(l));
    stage.push([]);
    if (state === 'idle') {
      stage.push([['recent sessions', 'muted b']]);
      [['Add retry with backoff to the update check', 'yesterday 18:20'], ['Fix doctor output on Windows 8.3 paths', 'Tue 14:02']].forEach((r, k) => stage.push(lr([[k === 0 ? '▸ ' : '  ', 'accent b'], [r[0], k === 0 ? 'text' : 'muted']], [[r[1], 'muted']], tw)));
      stage.push([]);
      stage.push([['/', 'accent'], [' commands  ', 'muted'], ['alt+p', 'accent'], [' panel  ', 'muted'], ['alt+a', 'accent'], [' workers', 'muted']]);
    } else noModelCard(Math.min(tw, 72)).forEach((l) => stage.push(l));
    const y = top + Math.max(1, Math.floor((rows - stage.length) / 2) - 1);
    paint(scr, x0 + pad, y, stage, tw, rows);
  } else if (state === 'working') {
    const done = d.tasks.filter((t) => t.s === 'done').length;
    const n = d.tasks.length;
    const lastTx = tail(transcript('working', tw, false), rows - 6);
    // now block: what is happening, how long, one gradient bar for the share of tasks done
    scr.put(x0 + pad, top + 1, lr([['◐ ', 'accent'], [tier === 'phone' ? 'worker writes the test' : 'worker is writing test/update-check.test.js', 'text b']], [[d.elapsed, 'accent']], tw));
    const barW = tw;
    const filled = Math.round(barW * done / n);
    scr.put(x0 + pad, top + 2, [['━'.repeat(filled), 'grad'], ['─'.repeat(barW - filled), 'track']]);
    scr.put(x0 + pad, top + 3, [[`${done} of ${n} tasks`, 'text'], [' · ', 'muted'], ['1 worker', 'text'], [' · ', 'muted'], ['1 job', 'text'], [' · ', 'muted'], ['4 files +67 −4', 'text']].slice(0, tier === 'phone' ? 5 : 99));
    paint(scr, x0 + pad, top + 5, lastTx, tw, rows - 5);
  } else if (state === 'ok') {
    const ctx = tail(transcript('ok', tw, false), 3).map((l) => l.map(([t]) => [t, 'muted']));
    const sheet = decisionSheet(cw - (tier === 'phone' ? 0 : 4), tier);
    const h = sheet.length + 5;
    const y = top + Math.max(0, Math.floor((rows - h) / 2));
    paint(scr, x0 + pad, y, ctx, tw, 4);
    const sx = x0 + (tier === 'phone' ? 0 : 2);
    paint(scr, sx, y + 5, sheet, cw, rows);
  } else if (state === 'error') {
    const ctx = tail(transcript('error', tw, false), 3);
    const sheet = errorSheet(cw - (tier === 'phone' ? 0 : 4));
    const h = sheet.length + 4;
    const y = top + Math.max(0, Math.floor((rows - h) / 2));
    paint(scr, x0 + pad, y, ctx, tw, 3);
    paint(scr, x0 + (tier === 'phone' ? 0 : 2), y + 4, sheet, cw, rows);
  } else if (state === 'worker') {
    scr.put(x0 + pad, top, [['‹ session  ', 'muted'], ['esc', 'accent']]);
    scr.put(x0 + pad, top + 2, lr([['◐ ', 'accent'], ['worker', 'text b'], [tier === 'phone' ? '' : ' · sonnet-5-5 · 14k tok · $0.21', 'muted']], [['running ' + d.elapsed, 'accent']], tw));
    scr.put(x0 + pad, top + 3, [['━'.repeat(tw), 'grad']]);
    paint(scr, x0 + pad, top + 5, workerThread(tw, tier !== 'wide'), tw, rows - 7);
    scr.put(x0 + pad, bottom, [['s', 'accent'], [' stop  ', 'muted'], ['m', 'accent'], [' message  ', 'muted'], ['↑↓', 'accent'], [' other worker', 'muted']]);
  }

  // input and status
  scr.put(x0 + pad, H - 2, [['› ', state === 'ok' ? 'muted' : 'accent b'], [inputText(state, tier), 'muted']], tw);
  scr.fill(0, H - 1, W, 1, 'raised');
  scr.put(0, H - 1, statusBar(d, tier, { bare: true, label: [[tier === 'phone' ? d.rule[0].replace('your ', '') : d.rule[0], d.rule[1] + (state === 'ok' ? ' b' : '')]] }));
  return scr;
}
