/**
 * MB in use with rows of so many columns, sorted by one, in AG Grid Community, gridstart and gridnext, after a full garbage collection.
 *   node gridnext/bench/memory.mjs [rows:columns,...]
 * It is all that JavaScript and the page's elements hold, on the page and in the worker, but not what the browser needs to paint.
 */
import { spawnSync } from 'node:child_process';
import { launch, serve } from '../../scripts/chrome.mjs';

const root = new URL('../..', import.meta.url), out = 'gridnext/bench/dist/memory';
const built = spawnSync(process.platform === 'win32' ? 'bun.exe' : 'bun', ['build', './gridnext/bench/memory.ts', './gridnext/src/worker.ts', '--root', './gridnext', '--target', 'browser', '--minify', '--outdir', `./${out}`], { cwd: root, encoding: 'utf8' });
if (built.status !== 0) throw new Error(built.stderr);
const page = (more) => ['text/html', () => `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><div id="grid" style="width:1600px;height:900px"></div>${more}<script type="module" src="/memory.js"></script>`];
const server = await serve({
  '/': page(''), '/ag': page('<script src="/ag-grid.js"></script>'), '/ag-grid.js': ['text/javascript', new URL('node_modules/ag-grid-community/dist/ag-grid-community.min.js', root)],
  '/memory.js': ['text/javascript', new URL(`${out}/bench/memory.js`, root)], '/worker.js': ['text/javascript', new URL(`${out}/src/worker.js`, root)],
});
const chrome = await launch();
try {
  for (const [rows, cols] of (process.argv[2] ?? '100000:50,1000000:10').split(',').map((x) => x.split(':'))) {
    console.log(`\n${Number(rows).toLocaleString('en')} rows, ${cols} columns`);
    for (const grid of ['ag', 'gridstart', 'gridnext']) {
      const tab = await chrome.open(`${server.origin}/${grid === 'ag' ? 'ag' : ''}`);
      await tab.ready('ready');
      await tab.meetWorkers();
      const one = async (session) => {
        for (let i = 0; i < 2; i++) await tab.send('HeapProfiler.collectGarbage', {}, session);
        const u = (await tab.send('Runtime.getHeapUsage', {}, session)).result;
        // typed arrays are not in the heap itself
        return (u.usedSize + u.backingStorageSize + (u.embedderHeapUsedSize ?? 0)) / 2 ** 20;
      };
      const empty = await one(), step = (s) => tab.evaluate(`weigh.${s}(${rows}, ${cols})`);
      let data = 0;
      if (grid !== 'gridnext') { await step('rows'); data = (await one()) - empty; }
      await step(grid);
      const all = (await one()) - empty, shown = await tab.evaluate('weigh.shown()');
      let worker = 0;
      for (const w of tab.workers) worker += await one(w);
      console.log(`  ${grid.padEnd(10)} ${(all + worker).toFixed(0).padStart(5)} MB: ${grid === 'gridnext' ? `page ${all.toFixed(1)}, worker ${worker.toFixed(1)}` : `the page's rows ${data.toFixed(0)}, the grid ${(all - data).toFixed(1)}`} (${shown} rows on screen)`);
      if (tab.errors.length) console.log(tab.errors[0].slice(0, 300));
      await tab.close();
    }
  }
} finally {
  await chrome.close();
  server.close();
}
