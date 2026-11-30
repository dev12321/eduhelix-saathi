// Drives the live app like a child typing, saves a screenshot after each reply,
// a frame sequence of the simulation, and Saathi's real voice clips from /api/tts.
import { chromium } from 'playwright';
import fs from 'node:fs';
const [, , outDir, lang, ...lines] = process.argv;
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--autoplay-policy=no-user-gesture-required', ...(process.env.HRR ? ['--host-resolver-rules=' + process.env.HRR] : [])] });
const ctx = await b.newContext({ viewport: { width: +(process.env.VW||440), height: +(process.env.VH||900) }, deviceScaleFactor: +(process.env.DSF||2) });
const p = await ctx.newPage();
const log = [];
let n = 0;
p.on('response', async (r) => {
  const u = r.url();
  try {
    if (u.endsWith('/api/tts') && r.status() === 200) {
      const req = JSON.parse(r.request().postData() || '{}');
      const i = ++n;
      fs.writeFileSync(`${outDir}/tts-${String(i).padStart(2, '0')}.mp3`, await r.body());
      log.push({ kind: 'tts', i, text: req.text, at: Date.now() });
    } else if (u.endsWith('/api/turn')) {
      const j = await r.json();
      log.push({ kind: 'turn', say: j.say, title: j.show?.title, visual: j.show?.visual, cards: j.show?.cards?.map((c) => c.label), at: Date.now() });
    }
  } catch {}
});
await p.goto('https://saathi.devbhushan.in/', { waitUntil: 'networkidle' });
if (lang) { await p.selectOption('select', lang); await p.waitForTimeout(800); }
await p.screenshot({ path: `${outDir}/00-home.png` });
await p.getByRole('button', { name: /Likh kar|type|लिख|எழுதி|ടൈപ്പ്/i }).first().click().catch(async () => { await p.locator('button.icon').last().click(); });
const busy = async () => { await p.waitForTimeout(1200); await p.waitForFunction(() => document.querySelector('.app')?.getAttribute('data-state') !== 'thinking' && document.querySelector('.app')?.getAttribute('data-state') !== 'speaking', null, { timeout: 120000 }).catch(() => {}); };
let k = 0;
for (const line of lines) {
  k++;
  if (line === '@card') {
    const cards = p.locator('button.choice');
    const labels = await cards.allTextContents();
    const i = labels.findIndex((l) => !/pata|example|samjhao|hint|aur /i.test(l));
    await cards.nth(Math.max(0, i)).hover();
    await p.screenshot({ path: `${outDir}/${String(k).padStart(2, '0')}a-typing.png` });
    log.push({ kind: 'tap', label: labels[Math.max(0, i)], at: Date.now() });
    await cards.nth(Math.max(0, i)).click();
  } else {
  const box = p.locator('#typed');
  if (!(await box.isVisible())) await p.locator('button[aria-pressed]').last().click().catch(() => {});
  await box.fill(line);
  await p.screenshot({ path: `${outDir}/${String(k).padStart(2, '0')}a-typing.png` });
  await box.press('Enter');
  }
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `${outDir}/${String(k).padStart(2, '0')}b-thinking.png` });
  await busy();
  await p.waitForTimeout(2500); // let a simulation load
  await p.screenshot({ path: `${outDir}/${String(k).padStart(2, '0')}c-reply.png` });
  if (await p.locator('iframe.visual-frame').count()) {
    const f = p.locator('iframe.visual-frame').first();
    await f.scrollIntoViewIfNeeded();
    await p.waitForTimeout(1500);
    const dir = `${outDir}/sim-${String(k).padStart(2, '0')}`;
    fs.mkdirSync(dir, { recursive: true });
    for (let i = 0; i < 45; i++) { await p.screenshot({ path: `${dir}/f${String(i).padStart(3, '0')}.png` }); await p.waitForTimeout(66); }
    await p.evaluate(() => window.scrollTo(0, 0));
  }
}
fs.writeFileSync(`${outDir}/log.json`, JSON.stringify(log, null, 1));
await b.close();
