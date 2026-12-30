/** The engine's random cases under node, which can say what ran. Only for scripts/coverage.mjs. */
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { keep } from './coverage.mjs';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const made = 'test/parity/dist/engine.mjs';
execFileSync('bun', ['build', './test/engine.ts', '--target', 'node', '--sourcemap=inline', '--outfile', made], { cwd, stdio: ['ignore', 'ignore', 'inherit'] });
const text = readFileSync(join(cwd, made), 'utf8');
const cases = (readFileSync(join(cwd, 'test/engine.ts'), 'utf8').match(/^const cases: Case\[\] = \[[\s\S]*?^\];/m)?.[0].match(/\{ rows:/g) ?? []).length;
if (cases === 0) throw new Error('found no cases in test/engine.ts');
const left = Array.from({ length: cases }, (_, i) => i);
let bad = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let c = left.shift(); c !== undefined; c = left.shift()) {
    const dir = mkdtempSync(join(tmpdir(), 'gridstart-v8-'));
    const code = await new Promise((ok) => { spawn('node', [made, String(c)], { cwd, env: { ...process.env, NODE_V8_COVERAGE: dir }, stdio: ['ignore', 'ignore', 'inherit'] }).on('exit', ok); });
    if (code !== 0) { bad++; console.log(`engine case ${c} failed`); }
    for (const f of readdirSync(dir)) for (const s of JSON.parse(readFileSync(join(dir, f), 'utf8')).result) if (s.url.endsWith('/engine.mjs')) keep(process.env.COVERAGE, text, s.functions);
  }
}));
console.log(`engine: ${cases - bad} of ${cases} ok`);
process.exit(bad === 0 ? 0 : 1);
