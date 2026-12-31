/** Rows of elements in a private headless Chrome, see rows.ts: node gridnext/test/rows.mjs [seed] */
import { spawnSync } from 'node:child_process';
import { launch, serve } from '../../scripts/chrome.mjs';

const root = new URL('../..', import.meta.url), out = 'gridnext/bench/dist/rows';
const built = spawnSync(process.platform === 'win32' ? 'bun.exe' : 'bun', ['build', './gridnext/test/rows.ts', '--target', 'browser', '--outdir', `./${out}`, ...(process.env.COVERAGE ? ['--sourcemap=inline'] : [])], { cwd: root, encoding: 'utf8' });
if (built.status !== 0) throw new Error(built.stderr);
const server = await serve({
  '/': ['text/html', () => '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>body{margin:0}</style><script type="module" src="/page.js"></script>'],
  '/page.js': ['text/javascript', new URL(`${out}/rows.js`, root)],
});
const chrome = await launch();
let bad = false;
try {
  const tab = await chrome.open(`${server.origin}/`);
  await tab.ready('ready');
  const { failed, steps, share, made } = await tab.evaluate(`check(${Number(process.argv[2] ?? 1)}, 25)`);
  bad = !!failed || tab.errors.length > 0;
  console.log(bad ? `gridnext rows: FAILED ${failed ?? tab.errors[0]}` : `gridnext rows: ${steps} drawings ok, with ${Math.round(share * 100)}% of the cells touched and ${made} elements for rows at most`);
} finally {
  await chrome.close();
  server.close();
}
process.exit(bad ? 1 : 0);
