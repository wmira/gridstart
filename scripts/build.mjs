/** Builds both grids as packages: dist/gridstart and dist/gridnext, each ready to be installed or copied to a server. */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url), at = (p) => new URL(p, root);
const { version, license } = JSON.parse(readFileSync(at('package.json'), 'utf8'));
const REPO = 'https://github.com/wmira/gridstart';

function run(what, args) {
  // tsc may be a script, which Windows only starts through a shell; nothing in these arguments needs quotes
  const done = spawnSync([what, ...args].join(' '), { cwd: fileURLToPath(root), encoding: 'utf8', shell: true });
  if (done.status !== 0) { console.error(done.stdout, done.stderr || done.error); process.exit(1); }
}
function write(path, text) { mkdirSync(new URL('.', at(path)), { recursive: true }); writeFileSync(at(path), text); }

rmSync(at('dist/'), { recursive: true, force: true });
run('tsc', ['--declaration', '--emitDeclarationOnly', '--strict', '--skipLibCheck', '--target', 'es2022', '--module', 'esnext', '--moduleResolution', 'bundler', '--lib', 'es2023,dom,dom.iterable',
  '--rootDir', '.', '--outDir', 'dist/types', 'src/index.ts', 'gridnext/src/index.ts', 'gridnext/src/serve.ts']);

/** The type files that these entries need, and no others, with full file names in their imports, which Node's rules ask for. */
function types(name, from, entries) {
  const open = entries.map((e) => `${from}/${e}`), seen = new Set(open);
  // what comes from outside the package's own folder goes in one called shared
  const home = (p) => (p.startsWith(`${from}/`) ? p.slice(from.length + 1) : `shared/${posix.basename(p)}`);
  for (const p of open) {
    const text = readFileSync(at(`dist/types/${p}.d.ts`), 'utf8').replace(/((?:from |import\()['"])(\.{1,2}\/[^'"]+)(['"])/g, (_, a, to, b) => {
      const goal = posix.join(dirname(p), to);
      if (!seen.has(goal)) { seen.add(goal); open.push(goal); }
      const way = posix.relative(dirname(home(p)), home(goal));
      return `${a}${way.startsWith('.') ? way : `./${way}`}.js${b}`;
    });
    write(`dist/${name}/types/${home(p)}.d.ts`, text);
  }
}

function pack(name, { from, entries, description, keywords, readme }) {
  for (const e of entries) {
    run('bun', ['build', `./${from}/${e}.ts`, '--target', 'browser', '--outfile', `dist/${name}/${e}.js`]);
    run('bun', ['build', `./${from}/${e}.ts`, '--target', 'browser', '--minify', '--outfile', `dist/${name}/min/${e}.js`]);
  }
  const typed = entries.filter((e) => e !== 'worker');
  types(name, from, typed);
  const exports = Object.fromEntries(entries.flatMap((e) => {
    const t = typed.includes(e) ? { types: `./types/${e}.d.ts` } : {};
    return [[e === 'index' ? '.' : `./${e}`, { ...t, default: `./${e}.js` }], [e === 'index' ? './min' : `./min/${e}`, { ...t, default: `./min/${e}.js` }]];
  }));
  write(`dist/${name}/package.json`, `${JSON.stringify({
    name, version, description, keywords, license, homepage: 'https://wmira.github.io/gridstart/', repository: { type: 'git', url: `git+${REPO}.git` },
    type: 'module', main: './index.js', types: './types/index.d.ts', exports: { ...exports, './package.json': './package.json' },
  }, null, 2)}\n`);
  // links to other files of the project have to work outside it
  const base = posix.dirname(readme);
  write(`dist/${name}/README.md`, readFileSync(at(readme), 'utf8').replace(/\]\((?!https?:|#)([^)]+)\)/g, (_, to) => `](${REPO}/blob/main/${posix.join(base, to)})`));
  copyFileSync(at('LICENSE'), at(`dist/${name}/LICENSE`));
}

pack('gridstart', { from: 'src', entries: ['index'], readme: 'README.md', description: 'A data grid that takes AG Grid options, made for rows that keep changing.', keywords: ['grid', 'datagrid', 'table', 'pivot', 'spreadsheet'] });
// the default values of the theme are AG Grid Community's
copyFileSync(at('THIRD-PARTY.md'), at('dist/gridstart/THIRD-PARTY.md'));
pack('gridnext', { from: 'gridnext/src', entries: ['index', 'worker', 'serve'], readme: 'gridnext/README.md', description: 'A data grid that keeps rows in a worker and gets only what is on screen, so the page keeps most of its time for itself.', keywords: ['grid', 'datagrid', 'table', 'canvas', 'worker', 'pivot'] });
rmSync(at('dist/types/'), { recursive: true });
console.log(`built dist/gridstart and dist/gridnext ${version}`);
