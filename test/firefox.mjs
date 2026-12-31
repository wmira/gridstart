/**
 * The tests of both grids that say what is right by themselves, in Firefox: node test/firefox.mjs.
 * The comparison with AG Grid is for Chrome. In Firefox its suites for keys, sizes and filters differ in places, as both grids measure text and get the focus a little differently there than in Chrome.
 */
import { spawn } from 'node:child_process';

const root = new URL('../', import.meta.url);
const run = (file, env = {}) => new Promise((done) => {
  const p = spawn('node', [file], { cwd: root, env: { ...process.env, BROWSER: 'firefox', ...env } });
  let out = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; });
  p.on('close', (code) => { process.stdout.write(out); done(code); });
});
const codes = [];
for (const some of [[['test/options.mjs'], ['test/pinned.mjs'], ['test/tall.mjs'], ['gridnext/test/rows.mjs']], [['gridnext/test/page.mjs'], ['gridnext/test/page.mjs', { BODY: 'canvas' }]], [['gridnext/test/parts.mjs'], ['gridnext/test/parts.mjs', { BODY: 'canvas' }]]]) codes.push(...(await Promise.all(some.map((x) => run(...x)))));
console.log(codes.every((c) => c === 0) ? 'firefox: all ok' : 'firefox: FAILED');
process.exit(codes.every((c) => c === 0) ? 0 : 1);
