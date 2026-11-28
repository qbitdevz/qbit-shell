// Look-before-reporting harness: opens each artboard with Playwright and writes PNGs to design/tui/screens/.
// Usage: node shoot.mjs [--crops] [--theme light]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('C:/Users/QuBit/AppData/Roaming/npm/node_modules/playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = fs.readdirSync(root).filter((f) => /^0\d-.*\.html$/.test(f));
const crops = process.argv.includes('--crops');
const states = ['idle', 'working', 'ok', 'worker', 'error', 'nomodel'];
const sys = pathToFileURL(path.join(root, '..', 'system.html')).href;
const browser = await chromium.launch({ executablePath: 'C:/Users/QuBit/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe' });
for (const f of files) {
  const slug = f.replace('.html', '');
  const url = pathToFileURL(path.join(root, f)).href;
  fs.mkdirSync(path.join(root, 'screens', slug), { recursive: true });
  for (const [vw, hash, out] of [[1440, '', `${slug}-1440.png`], [390, '', `${slug}-390.png`]]) {
    const page = await browser.newPage({ viewport: { width: vw, height: 900 } });
    await page.goto(url + hash);
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(root, 'screens', out), fullPage: true });
    const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    console.log(out, 'page overflow-x:', over);
    await page.close();
  }
  if (crops) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    for (const theme of (process.argv.includes('--light') ? ['light'] : ['dark'])) {
      for (const tier of ['wide', 'narrow', 'phone']) {
        await page.goto(url + `#tier=${tier}&theme=${theme}`);
        await page.evaluate(() => location.reload());
        await page.waitForTimeout(100);
        for (const s of states) {
          const el = await page.$(`#${s} figure[data-tier=${tier}] .grid`);
          await el.screenshot({ path: path.join(root, 'screens', slug, `${s}-${tier}${theme === 'light' ? '-light' : ''}.png`) });
        }
      }
    }
    await page.close();
  }
}
for (const vw of [1440, 390]) {
  const page = await browser.newPage({ viewport: { width: vw, height: 900 } });
  await page.goto(sys); await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(root, 'screens', `system-${vw}.png`), fullPage: true });
  console.log(`system-${vw}.png page overflow-x:`, await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1));
  await page.close();
}
await browser.close();
