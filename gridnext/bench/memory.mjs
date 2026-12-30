/** MB in use with rows of so many columns, sorted by one: node gridnext/bench/memory.mjs [rows:columns,...] */
import { spawnSync } from 'node:child_process';
import { launch, serve } from '../../scripts/chrome.mjs';

const root = new URL('../..', import.meta.url);
const built = spawnSync(process.platform === 'win32' ? 'bun.exe' : 'bun', ['build', './gridnext/bench/memory.ts', '--target', 'browser', '--minify', '--outfile', './gridnext/bench/dist/memory.js'], { cwd: root, encoding: 'utf8' });
if (built.status !== 0) throw new Error(built.stderr);
const server = await serve({ '/': ['text/html', () => '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><div id="grid" style="width:1600px;height:900px"></div><script type="module" src="/memory.js"></script>'], '/memory.js': ['text/javascript', new URL('gridnext/bench/dist/memory.js', root)] });
const chrome = await launch();
try {
  for (const [rows, cols] of (process.argv[2] ?? '100000:50,1000000:10').split(',').map((x) => x.split(':'))) {
    const run = async (...steps) => {
      const tab = await chrome.open(`${server.origin}/`), out = [];
      await tab.ready('ready');
      const weigh = async () => {
        for (let i = 0; i < 2; i++) await tab.send('HeapProfiler.collectGarbage');
        const u = (await tab.send('Runtime.getHeapUsage')).result;
        return (u.usedSize + u.backingStorageSize + u.embedderHeapUsedSize) / 2 ** 20;
      };
      const empty = await weigh();
      for (const s of steps) { await tab.evaluate(`weigh.${s}(${rows}, ${cols})`); out.push((await weigh()) - empty); }
      if (tab.errors.length) console.log(tab.errors[0]);
      await tab.close();
      return out;
    };
    const [data, all] = await run('rows', 'gridstart'), [next] = await run('gridnext');
    console.log(`${Number(rows).toLocaleString('en')} rows, ${cols} columns: gridstart ${all.toFixed(0)} MB (the page's rows ${data.toFixed(0)}, the grid ${(all - data).toFixed(0)}), gridnext ${next.toFixed(0)} MB`);
  }
} finally {
  await chrome.close();
  server.close();
}
