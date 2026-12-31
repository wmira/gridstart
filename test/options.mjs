/** Small options, side by side with AG Grid Community: node test/options.mjs */
import { execFileSync } from 'node:child_process';
import { launch, serve, sleep } from '../scripts/chrome.mjs';

const root = new URL('../', import.meta.url), out = 'test/parity/dist/options.js';
execFileSync('bun', ['build', './test/options.ts', '--target', 'browser', '--outfile', out], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
const server = await serve({ '/': ['text/html', () => '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><body><script type="module" src="/page.js"></script>'], '/page.js': ['text/javascript', new URL(out, root)] });
const chrome = await launch();
let failed = false;
try {
  const tab = await chrome.open(`${server.origin}/`);
  await tab.ready('ready');
  await tab.evaluate('run()');
  for (const off of [false, true]) {
    const at = await tab.evaluate(`hover(${off})`);
    for (const [i, look] of [[0, 'theirs'], [1, 'look']]) {
      await tab.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at[i] });
      await sleep(150);
      await tab.evaluate(`see('a row under the mouse lights up ${i ? 'here' : 'in AG Grid'}, suppressed: ${off}', ${look}(), ${!off})`);
    }
  }
  const { bad, checks } = await tab.evaluate('result()');
  failed = bad.length + tab.errors.length > 0;
  console.log(failed ? `options FAILED:\n${[...new Set([...bad, ...tab.errors])].join('\n')}` : `options: ${checks} checks ok`);
} finally {
  await chrome.close();
  server.close();
}
process.exit(failed ? 1 : 0);
