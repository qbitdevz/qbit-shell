// Palette math for design/system.md: WCAG contrast and nearest xterm-256 index.
const hex = h => [1,3,5].map(i => parseInt(h.slice(i, i+2), 16));
const lin = v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const L = h => { const [r,g,b] = hex(h).map(lin); return 0.2126*r + 0.7152*g + 0.0722*b; };
export const contrast = (a, b) => { const x = L(a), y = L(b); return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05); };
const steps = [0,95,135,175,215,255];
const pal = [];
for (let i = 16; i < 232; i++) { const n = i-16; pal.push([i, [steps[Math.floor(n/36)], steps[Math.floor(n/6)%6], steps[n%6]]]); }
for (let i = 232; i < 256; i++) { const v = 8 + (i-232)*10; pal.push([i, [v,v,v]]); }
export const nearest = h => { const c = hex(h); let best, bd = 1e9; for (const [i,p] of pal) { const d = p.reduce((s,v,k) => s + (v-c[k])**2, 0); if (d < bd) { bd = d; best = i; } } return best; };
export const x256hex = i => '#' + pal.find(p => p[0]===i)[1].map(v => v.toString(16).padStart(2,'0')).join('');
if (process.argv[1]?.endsWith('palette.mjs')) {
  const dark = { bg:'#04070D', panel:'#0B121B', raised:'#101B28', line:'#16222F', text:'#E8F2FF', muted:'#8DA2B8', blue:'#2D7FFF', cyan:'#35E0FF', green:'#3DFF8B', warn:'#FFC857', err:'#FF6B6B' };
  const light = { bg:'#F4F8FC', panel:'#E9F0F7', raised:'#FFFFFF', line:'#D6E0EA', text:'#0B1521', muted:'#4F6275', blue:'#1F6FEB', cyan:'#0FA6C7', green:'#17B36A', warn:'#8A5A00', err:'#C62828', greenText:'#0B7A45', cyanText:'#0A6F8A' };
  for (const [n,p] of [['dark',dark],['light',light]]) {
    console.log('==', n);
    for (const [k,v] of Object.entries(p)) { const i = nearest(v); console.log(k.padEnd(10), v, '256:', i, x256hex(i), ...['bg','panel','raised'].map(s => `${s}:${contrast(v,p[s]).toFixed(2)}`)); }
  }
}
