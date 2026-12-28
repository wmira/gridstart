/** Times whole pivot rebuilds in headless Chrome. node bench/rebuild.mjs [rows,rows] */
import { spawnSync } from 'node:child_process';
import { launch, serve } from '../scripts/chrome.mjs';

const root = new URL('..', import.meta.url);
const sizes = (process.argv[2] ?? '100000,1000000').split(',').map(Number);
const built = spawnSync('bun', ['build', './bench/rebuild.ts', '--target', 'browser', '--minify', '--outfile', './bench/dist/rebuild.js'], { cwd: root, encoding: 'utf8' });
if (built.status !== 0) throw new Error(built.stderr);
const server = await serve({ '/': ['text/html', () => '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><body><script src="/rebuild.js"></script>'], '/rebuild.js': ['text/javascript', new URL('bench/dist/rebuild.js', root)] });
const chrome = await launch();
try {
  const all = [];
  for (const rows of sizes) {
    const page = await chrome.open(`${server.origin}/`);
    await page.ready('rebuild');
    // the second run has warm code, like a page in use
    await page.evaluate(`rebuild(${Math.min(rows, 100000)})`);
    all.push(await page.evaluate(`rebuild(${rows})`));
    await page.close();
  }
  console.log(['ms blocked'.padEnd(26), ...sizes.map((n) => `${n.toLocaleString('en')} rows`.padStart(16))].join(''));
  for (const k of Object.keys(all[0])) console.log([k.padEnd(26), ...all.map((r) => r[k].toFixed(1).padStart(16))].join(''));
} finally {
  await chrome.close();
  server.close();
}
