/** Whether pinned cells stay where they are in every frame, however the rows scroll: node test/pinned.mjs */
import { execFileSync } from 'node:child_process';
import { launch, serve } from '../scripts/chrome.mjs';

const root = new URL('../', import.meta.url), out = 'test/parity/dist/pinned.js';
execFileSync('bun', ['build', './test/pinned.ts', '--target', 'browser', '--outfile', out], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
const server = await serve({ '/': ['text/html', () => '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><div id="grid" style="width:900px;height:500px"></div><script type="module" src="/page.js"></script>'], '/page.js': ['text/javascript', new URL(out, root)] });
const chrome = await launch();
let failed = false;
try {
  const tab = await chrome.open(`${server.origin}/`);
  await tab.ready('ready');
  const { bad, checks } = await tab.evaluate('run()');
  failed = bad.length + tab.errors.length > 0;
  console.log(failed ? `pinned cells FAILED:\n${[...new Set([...bad, ...tab.errors])].join('\n')}` : `pinned cells: ${checks} checks ok`);
} finally {
  await chrome.close();
  server.close();
}
process.exit(failed ? 1 : 0);
