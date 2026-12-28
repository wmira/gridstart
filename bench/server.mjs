/** Builds the ticking page and serves it on localhost. Alone: node bench/server.mjs [port] */
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { serve } from '../scripts/chrome.mjs';

const root = new URL('..', import.meta.url);
const file = (p) => new URL(p, root);

export async function servePage(port) {
  const built = spawnSync(process.platform === 'win32' ? 'bun.exe' : 'bun', ['build', './bench/page.ts', '--target', 'browser', '--minify', '--outfile', './bench/dist/page.js'], { cwd: root, encoding: 'utf8' });
  if (built.status !== 0) throw new Error(built.stderr);
  return serve({
    '/': ['text/html', file('bench/index.html')],
    '/page.js': ['text/javascript', file('bench/dist/page.js')],
    '/ag-grid.js': ['text/javascript', file('node_modules/ag-grid-community/dist/ag-grid-community.min.js')],
  }, port);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { origin } = await servePage(Number(process.argv[2] ?? 4173));
  console.log(`live page: ${origin}/?grid=gridstart&group=1&rate=10000`);
}
