/** node test/parity/enterprise.mjs [entGroups|entPivots|entSelection]: (FROM=n for other seeds, ONLY=n for one run in full) against AG Grid Enterprise, with the licence in .env. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { launch, serve } from '../../scripts/chrome.mjs';

const root = new URL('../../', import.meta.url);
if (existsSync(new URL('.env', root))) process.loadEnvFile(new URL('.env', root));
const key = process.env.AG_GRID_LICENSE;
if (!key || !existsSync(new URL('node_modules/ag-grid-enterprise', root))) { console.log('enterprise: left out, it needs ag-grid-enterprise and AG_GRID_LICENSE in .env'); process.exit(0); }
const hide = (s) => String(s).split(key).join('<licence>');
const out = new URL('test/parity/dist/enterprise.js', root);
execFileSync('bun', ['build', './test/parity/enterprise.ts', '--target', 'browser', '--outfile', 'test/parity/dist/enterprise.js'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
const css = ['ag-grid.css', 'ag-theme-alpine.css'].map((f) => readFileSync(new URL(`node_modules/ag-grid-community/styles/${f}`, root))).join('\n');
const page = '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/ag.css"><body><script type="module" src="/page.js"></script>';
const server = await serve({ '/': ['text/html', () => page], '/page.js': ['text/javascript', out], '/ag.css': ['text/css', () => css] });
const chrome = await launch();
let bad = 0;
try {
  await Promise.all(['entGroups', 'entPivots', 'entSelection'].filter((n) => !process.argv[2] || process.argv[2] === n).map(async (name) => {
    const tab = await chrome.open(`${server.origin}/`);
    await tab.ready(name);
    await tab.evaluate(`license(${JSON.stringify(key)})`);
    // one run, with everything that led up to it
    if (process.env.ONLY) await tab.evaluate('ONLY = 1; STEPS = 99');
    const results = await tab.evaluate(`${name}(${Number(process.env.ONLY ?? process.env.FROM ?? 1)})`);
    const failed = results.filter((r) => r.failed);
    bad += failed.length;
    for (const r of failed) console.log(hide(`${name}, ${r.name}: ${r.failed}`));
    const licence = [...tab.errors, ...tab.logs].filter((e) => /licen[sc]e|trial/i.test(e));
    if (licence.length > 0) console.log(`${name}, about the licence:`, hide([...new Set(licence)].join(' ')).replace(/[*\s]+/g, ' ').slice(0, 400));
    const errors = tab.errors.filter((e) => !/AG Grid: |licen[sc]e|trial|^\*+/i.test(e));
    if (errors.length > 0) { bad++; console.log(`${name}, page errors:`, hide([...new Set(errors)].slice(0, 3).join('\n')).slice(0, 900)); }
    console.log(`${name}: ${results.length - failed.length} of ${results.length} ok`);
  }));
} finally {
  await chrome.close();
  server.close();
}
process.exit(bad === 0 ? 0 : 1);
