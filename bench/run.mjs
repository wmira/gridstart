/**
 * Runs the same page code on every grid in a private headless Chrome and prints one table.
 *   node bench/run.mjs [--only a,b] [--rates 1000,10000] [--reps 1] [--ms 1000]
 * One at a time on purpose: parallel browsers would disturb each other's frames.
 */
import { writeFileSync } from 'node:fs';
import { launch, sleep } from '../scripts/chrome.mjs';
import { servePage } from './server.mjs';

const arg = (name, d) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? d : process.argv[i + 1]; };
const contenders = arg('only', 'feed,ag,ag-tuned,gridstart,gridstart+group,gridstart+pivot').split(',');
const rates = arg('rates', '1000,10000,50000').split(',').map(Number);
const reps = Number(arg('reps', 1)), ms = Number(arg('ms', 1000));
const q = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : NaN; };

const server = await servePage();
const chrome = await launch();
const results = [];
try {
  for (let rep = 0; rep < reps; rep++)
    for (const name of rep % 2 ? [...contenders].reverse() : contenders) {
      const [grid, ...extra] = name.split('+');
      const group = extra.find((x) => x !== 'select');
      const page = await chrome.open(`${server.origin}/?grid=${grid}&group=${group === 'pivot' ? 'pivot' : group ? 1 : 0}&select=${Number(extra.includes('select'))}`);
      await page.ready('bench');
      const load = await page.evaluate('bench.loadMs');
      for (const rate of rates) {
        await page.evaluate(`bench.start(${rate})`);
        await sleep(400);
        await page.evaluate('bench.reset()');
        const a = await page.metrics();
        await sleep(ms);
        const b = await page.metrics();
        const { frames, waits, sent } = await page.evaluate('bench.read()');
        const wrong = await page.evaluate('bench.stop()');
        const wall = b.Timestamp - a.Timestamp;
        const share = (k) => ((b[k] - a[k]) / wall) * 100;
        results.push({
          name, rate, rep, wrong, load, sentRate: sent / wall,
          busy: share('TaskDuration'), script: share('ScriptDuration'), layout: share('LayoutDuration') + share('RecalcStyleDuration'),
          fps: frames.length / wall, frame95: q(frames, 0.95), frameMax: Math.max(...frames), wait50: q(waits, 0.5), wait95: q(waits, 0.95),
        });
      }
      if (page.errors.length) console.error(`${name}: ${page.errors.slice(0, 3).join(' | ')}`);
      await page.close();
    }
} finally {
  await chrome.close();
  server.close();
}
writeFileSync(new URL('results.json', import.meta.url), JSON.stringify(results, null, 1));

const f = (x, d = 0, w = 7) => (Number.isFinite(x) ? x.toFixed(d) : '-').padStart(w);
for (const rate of rates) {
  console.log(`\n${String(rate).padEnd(6)} ticks/s          busy%  script%  layout%    fps  frame p95  worst  wait p50  wait p95  sent/s  wrong  load ms`);
  for (const name of contenders)
    for (const r of results.filter((r) => r.name === name && r.rate === rate))
      console.log(`  ${name.padEnd(16)} ${r.rep}   ${f(r.busy, 1)} ${f(r.script, 1)}  ${f(r.layout, 1)} ${f(r.fps)}   ${f(r.frame95, 1)} ${f(r.frameMax)}  ${f(r.wait50, 0, 8)}  ${f(r.wait95, 0, 8)} ${f(r.sentRate)} ${f(r.wrong, 0, 6)}  ${f(r.load)}`);
}
