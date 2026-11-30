import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: process.env.CHROME });
const p = await b.newPage({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2 });
await p.goto('https://saathi.devbhushan.in/', { waitUntil: 'networkidle' });
await p.screenshot({ path: 'probe-home.png' });
const btns = await p.$$eval('button, a, input, select', (els) => els.map((e) => `${e.tagName} ${e.getAttribute('aria-label') || ''} | ${(e.textContent || '').trim().slice(0, 40)} | ${e.id}`));
console.log(btns.join('\n'));
await b.close();
