/**
 * gridnext next to gridstart in a private headless Chrome, one at a time.
 *   node gridnext/bench/run.mjs [gridstart|gridnext|canvas:rows:columns:normal|4k:columns that the page fills,...]
 * With `canvas` it is gridnext with its cells on one.
 */
import { spawnSync } from 'node:child_process';
import { launch, serve, sleep } from '../../scripts/chrome.mjs';

const root = new URL('../..', import.meta.url), out = 'gridnext/bench/dist';
const built = spawnSync(process.platform === 'win32' ? 'bun.exe' : 'bun', ['build', './gridnext/bench/page.ts', './gridnext/src/worker.ts', '--root', './gridnext', '--target', 'browser', '--minify', '--outdir', `./${out}`], { cwd: root, encoding: 'utf8' });
if (built.status !== 0) throw new Error(built.stderr);
const html = (w, h) => `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>body{margin:0}</style><div id="grid" style="width:${w}px;height:${h}px"></div><script type="module" src="/page.js"></script>`;
const sizes = { normal: [1600, 900, 120], '4k': [3840, 2000, 76] };
const server = await serve({
  ...Object.fromEntries(Object.entries(sizes).map(([name, [w, h]]) => [`/${name}`, ['text/html', () => html(w, h)]])),
  '/page.js': ['text/javascript', new URL(`${out}/bench/page.js`, root)], '/worker.js': ['text/javascript', new URL(`${out}/src/worker.js`, root)],
});
const p95 = (xs) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.95)] : NaN), f = (x, w = 5) => (Number.isFinite(x) ? x.toFixed(0) : '-').padStart(w);
const jobs = (process.argv[2] ?? 'gridstart:100000:50:normal,gridnext:100000:50:normal,canvas:100000:50:normal,gridstart:100000:50:4k,gridnext:100000:50:4k,canvas:100000:50:4k').split(',').map((j) => j.split(':'));
const chrome = await launch();
try {
  for (const [grid, rows, cols, size, own = '0'] of jobs) {
    const [w, h, width] = sizes[size], tab = await chrome.open(`${server.origin}/${size}?grid=${grid === 'gridstart' ? grid : 'gridnext'}&body=${grid}&rows=${rows}&cols=${cols}&w=${width}&html=${own}`);
    await tab.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    // a million rows take longer than `tab.ready` waits
    for (let i = 0; i < 600 && !(await tab.evaluate('!!globalThis.ready')); i++) await sleep(100);
    console.log(`\n${grid}, ${Number(rows).toLocaleString('en')} rows, ${cols} columns, ${own} of them filled by the page, ${size}: made and shown in ${f(await tab.evaluate('loaded'), 0)} ms`);
    await sleep(500);
    for (const [rate, mode] of [[50000, 'still'], [50000, 'down'], [50000, 'side'], [0, 'down']]) {
      if (mode === 'side' && cols * width <= w) continue;
      await tab.evaluate(`run.start(${rate}, '${mode}')`);
      await sleep(400);
      await tab.evaluate('run.reset()');
      const a = await tab.metrics();
      await sleep(2000);
      const b = await tab.metrics(), r = await tab.evaluate('run.read()');
      await tab.evaluate('run.stop()');
      await sleep(200);
      const wall = b.Timestamp - a.Timestamp, share = (k) => f(((b[k] - a[k]) / wall) * 100, 3);
      console.log(`  ${`${rate}/s ${mode}`.padEnd(12)} fps ${f(r.frames.length / wall, 3)}  frame p95 ${f(p95(r.frames), 3)} worst ${f(Math.max(...r.frames), 4)}  page busy ${share('TaskDuration')}% (script ${share('ScriptDuration')}%)${grid !== 'gridstart' ? ` worker ${f(r.worked / wall / 10, 3)}%` : ''}  shown after p95 ${f(p95(r.waits), 4)} ms  sent/s ${f(r.sent / wall)}  blank lines ${r.blank}  at ${f(r.top, 0)}`);
    }
    for (const what of ['sort', 'group']) { const [took, worst] = await tab.evaluate(`run.${what}()`); console.log(`  ${what.padEnd(12)} shown after ${f(took)} ms, page stood still for ${f(worst)} ms`); }
    if (tab.errors.length) console.log([...new Set(tab.errors)].slice(0, 3).map((e) => e.slice(0, 300)).join('\n'));
    await tab.close();
  }
} finally {
  await chrome.close();
  server.close();
}
