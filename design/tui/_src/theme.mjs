// ---- theme CSS ----
import { GR } from './lib.mjs';
const lerp = (a, b, t) => Math.round(a + (b - a) * t);
export const hx = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const grad = (stops) => Array.from({ length: GR }, (_, k) => {
  const t = k / (GR - 1) * (stops.length - 1); const i = Math.min(stops.length - 2, Math.floor(t)); const f = t - i;
  const [a, b] = [hx(stops[i]), hx(stops[i + 1])];
  return '#' + [0, 1, 2].map((c) => lerp(a[c], b[c], f).toString(16).padStart(2, '0')).join('');
});
export const DARK = { bg: '#04070D', panel: '#0B121B', raised: '#101B28', line: '#16222F', track: '#2A3A4D', text: '#E8F2FF', muted: '#8DA2B8', accent: '#35E0FF', info: '#2D7FFF', ok: '#3DFF8B', warn: '#FFC857', err: '#FF6B6B' };
export const LIGHT = { bg: '#F4F8FC', panel: '#E9F0F7', raised: '#FFFFFF', line: '#D6E0EA', track: '#B8C6D4', text: '#0B1521', muted: '#4F6275', accent: '#1A62D1', info: '#1A62D1', ok: '#0B7A45', warn: '#8A5A00', err: '#C62828' };
const vars = (p, g) => Object.entries(p).map(([k, v]) => `--${k}:${v}`).join(';') + ';' + g.map((c, k) => `--gr${k}:${c}`).join(';');
export const gDark = grad(['#2D7FFF', '#35E0FF', '#3DFF8B']);
export const gLight = grad(['#1A62D1', '#0A6F8A', '#0B7A45']);
export const roles = ['bg', 'panel', 'raised', 'line', 'track', 'text', 'muted', 'accent', 'info', 'ok', 'warn', 'err'];
export const CSS = `
:root,[data-theme=dark]{${vars(DARK, gDark)};color-scheme:dark}
[data-theme=light]{${vars(LIGHT, gLight)};color-scheme:light}
*{box-sizing:border-box}
html{background:var(--bg)}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 "Inter","Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,sans-serif}
.mono,.grid{font-family:"JetBrains Mono","Cascadia Mono","SF Mono",ui-monospace,Consolas,"DejaVu Sans Mono",monospace}
a{color:var(--accent)}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:2px}
.wrap{max-width:1240px;margin:0 auto;padding:24px 24px 64px}
header.top{display:grid;gap:12px;margin-bottom:20px}
.eyebrow{font-family:"JetBrains Mono","Cascadia Mono",Consolas,monospace;font-size:13px;color:var(--ok)}
.eyebrow span{color:var(--muted)}
h1{font:600 clamp(26px,4vw,38px)/1.1 "Outfit","Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;letter-spacing:-.02em;margin:0}
h1 em{font-style:normal;background:linear-gradient(90deg,var(--gr0),var(--gr12),var(--gr23));-webkit-background-clip:text;background-clip:text;color:transparent}
[data-theme=light] h1 em{background:none;color:var(--accent)}
.lede{max-width:80ch;margin:0;color:var(--muted)}
.lede b{color:var(--text);font-weight:600}
.bar{display:flex;flex-wrap:wrap;gap:12px 24px;align-items:center;padding:12px 0;border-block:1px solid var(--line);position:sticky;top:0;background:var(--bg);z-index:5}
.seg{display:inline-flex;border:1px solid var(--line);border-radius:6px;overflow:hidden}
.seg button{font:inherit;font-size:14px;color:var(--muted);background:transparent;border:0;padding:6px 12px;cursor:pointer;min-height:36px}
.seg button[aria-pressed=true]{background:var(--raised);color:var(--text);box-shadow:inset 0 -2px 0 var(--accent)}
.seg button:hover{color:var(--text)}
.lbl{font-size:13px;color:var(--muted);margin-right:6px}
nav.states{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:14px}
nav.states a{color:var(--muted);text-decoration:none;padding:6px 0;min-height:36px;display:inline-flex;align-items:center}
nav.states a:hover{color:var(--accent)}
section.state{margin-top:36px;scroll-margin-top:96px}
section.state h2{font:600 22px/1.2 "Outfit","Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;margin:0 0 6px;letter-spacing:-.01em}
section.state h2 .mono{font-size:13px;color:var(--ok);font-weight:400;margin-right:8px}
section.state p.note{margin:0 0 14px;color:var(--muted);max-width:90ch;font-size:15px}
figure{margin:0 0 20px}
figcaption{font-size:13px;color:var(--muted);margin-bottom:6px;font-family:"JetBrains Mono","Cascadia Mono",Consolas,monospace}
.scroll{overflow-x:auto;border:1px solid var(--line);border-radius:8px;background:var(--bg);width:fit-content;max-width:100%}
.grid{margin:0;font-size:13px;line-height:17px;font-variant-ligatures:none;white-space:pre;width:calc(var(--cols)*1ch);color:var(--text);background:var(--bg);font-kerning:none}
/* every run is an inline-block as tall as the row, so backgrounds leave no stripes between rows */
.grid span{display:inline-block;height:17px;line-height:17px;vertical-align:top}
g-c{display:inline-block;width:1ch;text-align:center;overflow:visible;line-height:17px;vertical-align:top;height:17px}
.B{font-weight:700}.I{font-style:italic}.U{text-decoration:underline}
${roles.map((r) => `.f-${r}{color:var(--${r})}.b-${r}{background:var(--${r})}`).join('')}
.b-accent.f-bg{color:var(--bg)}
${Array.from({ length: GR }, (_, k) => `.f-gr${k}{color:var(--gr${k})}`).join('')}
body[data-tier=wide] figure:not([data-tier=wide]),body[data-tier=narrow] figure:not([data-tier=narrow]),body[data-tier=phone] figure:not([data-tier=phone]){display:none}
.foot{margin-top:48px;color:var(--muted);font-size:14px;border-top:1px solid var(--line);padding-top:16px}
@media (max-width:700px){.wrap{padding:16px 12px 48px}.bar{gap:8px 16px}.scroll{width:100%}}
@media (prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important;animation:none!important}}
`;

