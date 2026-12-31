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
const sources = Object.fromEntries(['examples', 'next'].flatMap((d) => readdirSync(at(`demo/${d}/`)).filter((f) => f !== 'page.ts').map((f) => [`${d}/${f.slice(0, -3)}`, readFileSync(at(`demo/${d}/${f}`), 'utf8')])));

mkdirSync(at('demo/dist/'), { recursive: true });
// what the page is told about the project goes in a file: a command line has no room for it
mkdirSync(at('demo/made/'), { recursive: true });
writeFileSync(at('demo/made/data.js'), `globalThis.FILES = ${JSON.stringify(files)};\nglobalThis.SOURCES = ${JSON.stringify(sources)};\n`);
for (const [page, main] of [['page', 'main'], ['next', 'next']]) writeFileSync(at(`demo/made/${page}.js`), `import './data.js';\nimport '../${main}.ts';\n`);
function bundle(from, to, ...more) {
  const built = spawnSync(process.platform === 'win32' ? 'bun.exe' : 'bun', ['build', from, '--target', 'browser', '--minify', '--outfile', to, ...more], { cwd: fileURLToPath(root), encoding: 'utf8' });
  if (built.status !== 0) { console.error(built.stderr || built.error); process.exit(1); }
}
bundle('./demo/made/page.js', './demo/dist/demo.js');
bundle('./demo/made/next.js', './demo/dist/next.js');
bundle('./demo/home.ts', './demo/dist/home.js');
bundle('./demo/huge.ts', './demo/dist/huge.js');
// gridnext's worker, and one with a function of the page's own
bundle('./gridnext/src/worker.ts', './demo/dist/worker.js');
bundle('./demo/next/year.ts', './demo/dist/year.js');
// a plain script: the frame it runs in is shut off, and may not load modules everywhere
bundle('./demo/frame.ts', './demo/dist/frame.js', '--format', 'iife');
for (const f of ['index.html', 'home.css', 'preview.png', 'gridstart.html', 'gridnext.html', 'next.html', 'demo.css', 'frame.html', 'coverage.css']) copyFileSync(at(`demo/${f}`), at(`demo/dist/${f}`));
const icon = readFileSync(at('demo/index.html'), 'utf8').match(/^<link rel="icon".*$/m)[0];
writeFileSync(at('demo/dist/huge.html'), readFileSync(at('demo/huge.html'), 'utf8').replace('%icon%', () => icon));
const coverage = JSON.parse(readFileSync(at('coverage.json'), 'utf8'));
writeFileSync(at('demo/dist/coverage.html'), coveragePage(coverage, icon));
// the first page says how much of each grid the tests run
writeFileSync(at('demo/dist/index.html'), readFileSync(at('demo/dist/index.html'), 'utf8').replace(/%(gridstart|gridnext)%/g, (_, grid) => `${((coverage[grid].total.linesRun / coverage[grid].total.lines) * 100).toFixed(1)}%`));
// what the race is against, as it was published, with its licence
const rival = 'node_modules/ag-grid-community/';
copyFileSync(at(`${rival}dist/ag-grid-community.min.js`), at('demo/dist/ag-grid-community.min.js'));
copyFileSync(at(`${rival}LICENSE.txt`), at('demo/dist/ag-grid-community.LICENSE.txt'));
// browsers keep files for a while: a file that changed gets another address, so that an old one never goes with a new page
for (const [page, ...used] of [['next.js', './worker.js', './year.js'], ['home.js', './worker.js'], ['huge.js', './worker.js'], ['huge.html', 'demo.css', 'huge.js'], ['index.html', 'home.css', 'home.js'], ['gridstart.html', 'demo.css', 'demo.js'], ['gridnext.html', 'demo.css', 'next.js'], ['coverage.html', 'demo.css', 'coverage.css'], ['frame.html', 'frame.js']]) {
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
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', txt: 'text/plain', png: 'image/png' };
  const pages = Object.fromEntries(readdirSync(at('demo/dist/')).map((f) => [`/${f}`, [types[f.split('.').pop()], at(`demo/dist/${f}`)]]));
  const { origin } = await serve({ '/': pages['/index.html'], ...pages }, Number(process.argv[i + 1] ?? 4180));
  console.log(`demo: ${origin}`);
}
