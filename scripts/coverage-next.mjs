/** The tests of gridnext that need no browser, under node, which can say what ran. Only for scripts/coverage.mjs. */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runCounted } from './coverage.mjs';

const tests = ['core', 'features', 'paint', 'bits'], out = 'gridnext/bench/dist/counted';
execFileSync('bun', ['build', ...tests.map((t) => `./gridnext/test/${t}.ts`), '--target', 'node', '--sourcemap=inline', '--outdir', `./${out}`, '--entry-naming', '[name].mjs'], { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: ['ignore', 'ignore', 'inherit'] });
const went = await Promise.all(tests.map((t) => runCounted(`${out}/${t}.mjs`, [], 'inherit')));
process.exit(went.every(Boolean) ? 0 : 1);
