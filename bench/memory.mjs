/**
 * What each grid keeps in memory next to the page's own rows, after a full garbage collection.
 *   node bench/memory.mjs [--only ag,gridstart,gridstart+group] [--rows 100000,1000000]
 */
import { spawnSync } from 'node:child_process';
import { launch, serve } from '../scripts/chrome.mjs';

const arg = (name, d) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? d : process.argv[i + 1]; };
const root = new URL('..', import.meta.url);
const file = (p) => new URL(p, root);
const built = spawnSync(process.platform === 'win32' ? 'bun.exe' : 'bun', ['build', './bench/memory.ts', '--target', 'browser', '--minify', '--outfile', './bench/dist/memory.js'], { cwd: root, encoding: 'utf8' });
if (built.status !== 0) throw new Error(built.stderr);
const page = '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><div id="grid" style="width:1200px;height:700px"></div>';
const server = await serve({
  '/': ['text/html', () => `${page}<script type="module" src="/memory.js"></script>`],
  '/ag': ['text/html', () => `${page}<script src="/ag-grid.js"></script><script type="module" src="/memory.js"></script>`],
  '/memory.js': ['text/javascript', file('bench/dist/memory.js')],
  '/ag-grid.js': ['text/javascript', process.env.AG_BUNDLE ?? file('node_modules/ag-grid-community/dist/ag-grid-community.min.js')],
});
const chrome = await launch();
const STEPS = ['make', 'sort', 'scroll', 'tick', 'destroy', 'again'];
try {
  for (const rows of arg('rows', '100000,1000000').split(',')) {
    console.log(`\n${Number(rows).toLocaleString('en')} rows, MB beyond the page's own`.padEnd(46), 'the rows', ...['made', 'sorted+filtered', 'scrolled', '200k ticks', 'destroyed', 'made+destroyed x5'].map((x) => x.padStart(10)));
    for (const name of arg('only', 'ag,gridstart').split(',')) {
      const [grid, group] = name.split('+');
      const tab = await chrome.open(`${server.origin}/${grid === 'ag' ? 'ag' : ''}?grid=${grid}&rows=${rows}&group=${group ? 1 : 0}`);
      await tab.ready('weigh');
      const weigh = async () => {
        for (let k = 0; k < 2; k++) await tab.send('HeapProfiler.collectGarbage');
        // typed arrays are not in the heap itself
        const { usedSize, backingStorageSize, embedderHeapUsedSize } = (await tab.send('Runtime.getHeapUsage')).result;
        return (usedSize + backingStorageSize + embedderHeapUsedSize) / 2 ** 20;
      };
      const base = await weigh();
      const out = [];
      for (const s of STEPS) { await tab.evaluate(`weigh.step('${s}')`); out.push((await weigh()) - base); }
      console.log(name.padEnd(46), base.toFixed(0).padStart(8), ...out.map((x, i) => x.toFixed(1).padStart(i === 1 ? 15 : i === 5 ? 17 : 10)));
      if (tab.errors.length) console.log([...new Set(tab.errors)].slice(0, 3).map((e) => e.slice(0, 300)).join('\n'));
      await tab.close();
    }
  }
} finally {
  await chrome.close();
  server.close();
}
