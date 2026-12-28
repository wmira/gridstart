/** Builds the benchmark page and serves it on localhost. Alone: node bench/server.mjs [port] */
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const root = new URL('..', import.meta.url);
const files = {
  '/': ['text/html', 'bench/index.html'],
  '/main.js': ['text/javascript', 'bench/dist/main.js'],
  '/gridcore.wasm': ['application/wasm', 'engine/gridcore.wasm'],
  '/ag-grid.js': ['text/javascript', '../../node_modules/ag-grid-community/dist/ag-grid-community.min.js'],
};

export async function serve(port = 0) {
  const built = spawnSync(process.platform === 'win32' ? 'bun.exe' : 'bun', ['build', './bench/src/main.ts', '--target', 'browser', '--minify', '--outfile', './bench/dist/main.js'], { cwd: root, encoding: 'utf8' });
  if (built.status !== 0) throw new Error(built.stderr);
  const server = createServer((q, s) => {
    const hit = files[q.url.split('?')[0]];
    if (!hit) { s.writeHead(404); s.end(); return; }
    s.writeHead(200, { 'content-type': hit[0], 'cache-control': 'no-store' });
    s.end(readFileSync(new URL(hit[1], root)));
  }).listen(port, '127.0.0.1');
  await new Promise((ok, no) => { server.once('listening', ok); server.once('error', no); });
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { origin } = await serve(Number(process.argv[2] ?? 4173));
  console.log(`live page: ${origin}/?engine=ts-grouped&rate=10000`);
}
