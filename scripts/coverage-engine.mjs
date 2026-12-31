/** The engine's random cases under node, which can say what ran. Only for scripts/coverage.mjs. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCounted } from './coverage.mjs';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const made = 'test/parity/dist/engine.mjs';
execFileSync('bun', ['build', './test/engine.ts', '--target', 'node', '--sourcemap=inline', '--outfile', made], { cwd, stdio: ['ignore', 'ignore', 'inherit'] });
const cases = (readFileSync(join(cwd, 'test/engine.ts'), 'utf8').match(/^const cases: Case\[\] = \[[\s\S]*?^\];/m)?.[0].match(/\{ rows:/g) ?? []).length;
if (cases === 0) throw new Error('found no cases in test/engine.ts');
const left = Array.from({ length: cases }, (_, i) => i);
let bad = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let c = left.shift(); c !== undefined; c = left.shift()) {
    if (!(await runCounted(made, [String(c)]))) { bad++; console.log(`engine case ${c} failed`); }
  }
}));
console.log(`engine: ${cases - bad} of ${cases} ok`);
process.exit(bad === 0 ? 0 : 1);
