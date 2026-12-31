/** All tests of gridnext, at the same time: node gridnext/test/all.mjs */
import { spawn } from 'node:child_process';

const root = new URL('../..', import.meta.url), bun = process.platform === 'win32' ? 'bun.exe' : 'bun';
const run = (cmd, args, env = {}) => new Promise((done) => {
  const p = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env } });
  let out = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; });
  p.on('close', (code) => { process.stdout.write(out); done(code); });
});
const codes = await Promise.all([...['core', 'features', 'paint', 'bits'].map((t) => run(bun, [`gridnext/test/${t}.ts`])), ...['page', 'parts', 'rows'].map((t) => run('node', [`gridnext/test/${t}.mjs`])), ...['page', 'parts'].map((t) => run('node', [`gridnext/test/${t}.mjs`], { BODY: 'canvas' }))]);
process.exit(codes.some((c) => c !== 0) ? 1 : 0);
