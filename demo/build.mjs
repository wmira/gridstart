/** Builds the demo page into demo/dist, and with --serve [port] shows it on localhost. */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from '../scripts/chrome.mjs';
import { coveragePage } from './coverage.mjs';

const root = new URL('..', import.meta.url), at = (p) => new URL(p, root);

const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean).map((path) => {
  const bytes = readFileSync(at(path));
  return { path, bytes: bytes.length, lines: bytes.includes(0) ? 0 : bytes.toString('utf8').split('\n').length - 1 };
});
const sources = Object.fromEntries(readdirSync(at('demo/examples/')).filter((f) => f !== 'page.ts').map((f) => [f.slice(0, -3), readFileSync(at(`demo/examples/${f}`), 'utf8')]));

mkdirSync(at('demo/dist/'), { recursive: true });
// what the page is told about the project goes in a file: a command line has no room for it
mkdirSync(at('demo/made/'), { recursive: true });
writeFileSync(at('demo/made/data.js'), `globalThis.FILES = ${JSON.stringify(files)};\nglobalThis.SOURCES = ${JSON.stringify(sources)};\n`);
writeFileSync(at('demo/made/page.js'), "import './data.js';\nimport '../main.ts';\n");
function bundle(from, to, ...more) {
  const built = spawnSync(process.platform === 'win32' ? 'bun.exe' : 'bun', ['build', from, '--target', 'browser', '--minify', '--outfile', to, ...more], { cwd: fileURLToPath(root), encoding: 'utf8' });
  if (built.status !== 0) { console.error(built.stderr || built.error); process.exit(1); }
}
bundle('./demo/made/page.js', './demo/dist/demo.js');
// a plain script: the frame it runs in is shut off, and may not load modules everywhere
bundle('./demo/frame.ts', './demo/dist/frame.js', '--format', 'iife');
for (const f of ['index.html', 'demo.css', 'frame.html', 'coverage.css']) copyFileSync(at(`demo/${f}`), at(`demo/dist/${f}`));
const icon = readFileSync(at('demo/index.html'), 'utf8').match(/^<link rel="icon".*$/m)[0];
writeFileSync(at('demo/dist/coverage.html'), coveragePage(JSON.parse(readFileSync(at('coverage.json'), 'utf8')), icon));
// what the race is against, as it was published, with its licence
const rival = 'node_modules/ag-grid-community/';
copyFileSync(at(`${rival}dist/ag-grid-community.min.js`), at('demo/dist/ag-grid-community.min.js'));
copyFileSync(at(`${rival}LICENSE.txt`), at('demo/dist/ag-grid-community.LICENSE.txt'));
// browsers keep files for a while: a file that changed gets another address, so that an old one never goes with a new page
for (const [page, ...used] of [['index.html', 'demo.css', 'demo.js'], ['coverage.html', 'demo.css', 'coverage.css'], ['frame.html', 'frame.js']]) {
  let html = readFileSync(at(`demo/dist/${page}`), 'utf8');
  for (const f of used) {
    if (!html.includes(`"${f}"`)) throw new Error(`${page} does not use ${f}`);
    html = html.replaceAll(`"${f}"`, `"${f}?${createHash('sha256').update(readFileSync(at(`demo/dist/${f}`))).digest('hex').slice(0, 10)}"`);
  }
  writeFileSync(at(`demo/dist/${page}`), html);
}
console.log('built demo/dist');

const i = process.argv.indexOf('--serve');
if (i > 0) {
  const { origin } = await serve({
    '/': ['text/html', at('demo/dist/index.html')],
    '/coverage.html': ['text/html', at('demo/dist/coverage.html')],
    '/coverage.css': ['text/css', at('demo/dist/coverage.css')],
    '/demo.css': ['text/css', at('demo/dist/demo.css')],
    '/frame.html': ['text/html', at('demo/dist/frame.html')],
    '/frame.js': ['text/javascript', at('demo/dist/frame.js')],
    '/demo.js': ['text/javascript', at('demo/dist/demo.js')],
    '/ag-grid-community.min.js': ['text/javascript', at('demo/dist/ag-grid-community.min.js')],
    '/ag-grid-community.LICENSE.txt': ['text/plain', at('demo/dist/ag-grid-community.LICENSE.txt')],
  }, Number(process.argv[i + 1] ?? 4180));
  console.log(`demo: ${origin}`);
}
