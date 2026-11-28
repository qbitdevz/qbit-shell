// Cell-grid toolkit for the qbit-shell artboards. Every character is one cell.
// Styles: fg role (text muted accent info ok warn err line bg gr0..gr23), on:<surface>, b, i, u.

export const GR = 24; // gradient buckets

export const parseStyle = (s = '') => {
  const st = {};
  for (const t of s.split(/\s+/).filter(Boolean)) {
    if (t === 'b') st.b = 1;
    else if (t === 'i') st.i = 1;
    else if (t === 'u') st.u = 1;
    else if (t.startsWith('on:')) st.bg = t.slice(3);
    else st.fg = t;
  }
  return st;
};

// A line is an array of [text, style] parts. A bare string is a part with the default style.
export const norm = (line) => (Array.isArray(line) ? line : [line]).map((p) => (typeof p === 'string' ? [p, ''] : p));
export const len = (line) => norm(line).reduce((n, [t]) => n + [...t].length, 0);
export const sp = (n) => ' '.repeat(Math.max(0, n));

export function clip(line, w) {
  const out = [];
  let n = 0;
  for (const [t, s] of norm(line)) {
    const chars = [...t];
    if (n + chars.length <= w) { out.push([t, s]); n += chars.length; continue; }
    out.push([chars.slice(0, Math.max(0, w - n)).join(''), s]);
    break;
  }
  return out;
}

// Fit to w cells; add an ellipsis when something was cut.
export function fit(line, w) {
  if (len(line) <= w) return norm(line);
  const c = clip(line, Math.max(0, w - 1));
  const last = c.length ? c[c.length - 1][1] : '';
  return [...c, ['…', last]];
}

// Left part gives way first; right part is kept whole when it fits.
export function lr(left, right, w, gap = 1) {
  const r = norm(right);
  const lw = w - len(r) - gap;
  if (lw < 1) return fit(r, w);
  const l = fit(left, lw);
  return [...l, [sp(w - len(l) - len(r)), ''], ...r];
}

export function padTo(line, w, style = '') {
  const l = fit(line, w);
  return [...l, [sp(w - len(l)), style]];
}

export function center(line, w) {
  const l = fit(line, w);
  const left = Math.floor((w - len(l)) / 2);
  return [[sp(left), ''], ...l];
}

// Greedy word wrap. `hang` indents continuation lines.
export function wrap(line, w, hang = 0) {
  const tokens = [];
  for (const [t, s] of norm(line)) for (const x of t.split(/(\s+)/)) if (x) tokens.push([x, s]);
  const lines = [[]];
  let n = 0;
  for (const [t, s] of tokens) {
    const space = /^\s+$/.test(t);
    const cur = lines[lines.length - 1];
    if (space) { if (n > 0 || lines.length === 1) { cur.push([t, s]); n += [...t].length; } continue; }
    const tl = [...t].length;
    if (n + tl > w && n > (lines.length > 1 ? hang : 0)) {
      while (cur.length && /^\s+$/.test(cur[cur.length - 1][0])) cur.pop();
      lines.push([[sp(hang), '']]);
      n = hang;
    }
    lines[lines.length - 1].push([t, s]);
    n += tl;
  }
  return lines.map((l) => { while (l.length && /^\s+$/.test(l[l.length - 1][0])) l.pop(); return l; });
}

export const indent = (line, n) => [[sp(n), ''], ...norm(line)];
export const gradient = (text, extra = '') => [[text, ('grad ' + extra).trim()]];
export const rule = (n, ch = '─', style = 'line') => [[ch.repeat(Math.max(0, n)), style]];

export class Screen {
  constructor(w, h, bg = 'bg') {
    this.w = w; this.h = h; this.bg = bg;
    this.rows = Array.from({ length: h }, () => Array.from({ length: w }, () => ({ c: ' ', fg: 'text', bg })));
  }
  fill(x, y, w, h, bg) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (this.rows[j]?.[i]) { this.rows[j][i].bg = bg; this.rows[j][i].c = ' '; this.rows[j][i].fg = 'text'; this.rows[j][i].b = this.rows[j][i].i = this.rows[j][i].u = 0; }
  }
  // Paint a line at x,y, clipped to maxW cells. Returns the cell after the last one painted.
  put(x, y, line, maxW = this.w - x) {
    if (y < 0 || y >= this.h) return x;
    let cx = x;
    const limit = Math.min(this.w, x + maxW);
    for (const [t, s] of norm(line)) {
      const st = parseStyle(s);
      const chars = [...t];
      chars.forEach((ch, k) => {
        if (cx >= limit) return;
        const cell = this.rows[y][cx];
        let fg = st.fg ?? 'text';
        if (fg === 'grad') fg = 'gr' + Math.round((chars.length > 1 ? k / (chars.length - 1) : 0) * (GR - 1));
        cell.c = ch; cell.fg = fg; cell.b = st.b; cell.i = st.i; cell.u = st.u;
        if (st.bg) cell.bg = st.bg;
        cx++;
      });
    }
    return cx;
  }
  text() { return this.rows.map((r) => r.map((c) => c.c).join('').replace(/\s+$/, '')).join('\n'); }
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const wrapGlyphs = (s) => esc(s).replace(/[^\x00-\x7f]/gu, (m) => `<g-c>${m}</g-c>`);

// Serialize a screen to a <pre>. Runs of equal style share one span; non-ASCII glyphs get a one-cell box so
// fallback fonts cannot shift the grid.
export function toHtml(scr) {
  const key = (c) => `${c.fg}|${c.bg === scr.bg ? '' : c.bg}|${c.b ? 1 : 0}${c.i ? 1 : 0}${c.u ? 1 : 0}`;
  const lines = scr.rows.map((row) => {
    let out = '';
    let i = 0;
    while (i < row.length) {
      let j = i;
      const k = key(row[i]);
      let text = '';
      while (j < row.length && key(row[j]) === k) { text += row[j].c; j++; }
      const c = row[i];
      const cls = [`f-${c.fg}`, c.bg !== scr.bg ? `b-${c.bg}` : '', c.b ? 'B' : '', c.i ? 'I' : '', c.u ? 'U' : ''].filter(Boolean).join(' ');
      out += /^ +$/.test(text) && !(c.bg !== scr.bg) && !c.u ? text : `<span class="${cls}">${wrapGlyphs(text)}</span>`;
      i = j;
    }
    return out;
  });
  return lines.join('\n');
}
