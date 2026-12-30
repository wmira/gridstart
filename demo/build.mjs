/** Builds the demo page into demo/dist, and with --serve [port] shows it on localhost. */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from '../scripts/chrome.mjs';

const root = new URL('..', import.meta.url), at = (p) => new URL(p, root);

const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean).map((path) => {
  const bytes = readFileSync(at(path));
  return { path, bytes: bytes.length, lines: bytes.includes(0) ? 0 : bytes.toString('utf8').split('\n').length - 1 };
});
const sources = Object.fromEntries(['live', 'pivot', 'budget', 'tree', 'server', 'details'].map((id) => [id, readFileSync(at(`demo/examples/${id}.ts`), 'utf8')]));

mkdirSync(at('demo/dist/'), { recursive: true });
const built = spawnSync(process.platform === 'win32' ? 'bun.exe' : 'bun', ['build', './demo/main.ts', '--target', 'browser', '--minify', '--outfile', './demo/dist/demo.js', '--define', `FILES=${JSON.stringify(files)}`, '--define', `SOURCES=${JSON.stringify(sources)}`], { cwd: fileURLToPath(root), encoding: 'utf8' });
if (built.status !== 0) { console.error(built.stderr || built.error); process.exit(1); }
for (const f of ['index.html', 'demo.css']) copyFileSync(at(`demo/${f}`), at(`demo/dist/${f}`));
console.log('built demo/dist');

const i = process.argv.indexOf('--serve');
if (i > 0) {
  const { origin } = await serve({
    '/': ['text/html', at('demo/dist/index.html')],
    '/demo.css': ['text/css', at('demo/dist/demo.css')],
    '/demo.js': ['text/javascript', at('demo/dist/demo.js')],
  }, Number(process.argv[i + 1] ?? 4180));
  console.log(`demo: ${origin}`);
}
