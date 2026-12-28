/** node test/parity/run.mjs [seed|fixed|groups|pivots|selection|selectGroups]: (FROM=n for other seeds) random page code against both grids, in several tabs at once. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { launch, serve } from '../../scripts/chrome.mjs';

const root = new URL('../../', import.meta.url);
const out = new URL('test/parity/dist/page.js', root);
execFileSync('bun', ['build', './test/parity/page.ts', '--target', 'browser', '--outfile', 'test/parity/dist/page.js'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
const css = ['ag-grid.css', 'ag-theme-alpine.css'].map((f) => readFileSync(new URL(`node_modules/ag-grid-community/styles/${f}`, root))).join('\n');
const page = '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/ag.css"><body><script src="/page.js"></script>';
const server = await serve({ '/': ['text/html', () => page], '/page.js': ['text/javascript', out], '/ag.css': ['text/css', () => css] });
const chrome = await launch();
const one = process.argv[2];
const STEPS = Number(process.env.STEPS ?? 40);
const ALONE = ['fixed', 'groups', 'pivots', 'selection', 'selectGroups'].includes(one);
const TABS = one ? 1 : 4;
const PER_TAB = one ? 1 : 6;
let bad = 0;
try {
  const kinds = {};
  let steps = 0;
  const suite = async (name) => {
    if (one && one !== name) return;
    const tab = await chrome.open(`${server.origin}/`);
    await tab.ready(name);
    const results = await tab.evaluate(`${name}(${Number(process.env.FROM ?? 1)})`);
    const failed = results.filter((r) => r.failed);
    bad += failed.length;
    for (const r of failed) console.log(`${name}, ${r.name}: ${r.failed}`);
    const errors = tab.errors.filter((e) => !/AG Grid: |listener's own/.test(e));
    if (errors.length > 0) { bad++; console.log(`${name}, page errors:`, errors.slice(0, 3).join('\n').slice(0, 900)); }
    console.log(`${name}: ${results.length - failed.length} of ${results.length} ok${results.some((r) => r.cut) ? `, ${results.filter((r) => r.cut).length} of them only up to where AG Grid itself crashed` : ''}`);
  };
  const random = ALONE ? [] : Array.from({ length: TABS }, async (_, t) => {
    const tab = await chrome.open(`${server.origin}/`);
    await tab.ready('parity');
    const seeds = one ? [Number(one)] : Array.from({ length: PER_TAB }, (_, i) => t * PER_TAB + i + Number(process.env.FROM ?? 1));
    for (const r of await tab.evaluate(`parity(${JSON.stringify(seeds)}, ${STEPS})`)) {
      steps += r.steps;
      for (const k of r.kinds) kinds[k] = (kinds[k] ?? 0) + 1;
      if (r.failed) { bad++; console.log(`seed ${r.seed}: ${r.failed}`); }
    }
    const errors = tab.errors.filter((e) => !/AG Grid: (warning|error) #|No row|no row|gridstart: no row/i.test(e));
    if (errors.length > 0) { bad++; console.log('page errors:', [...new Set(errors)].slice(0, 5).map((e) => e.slice(0, 600)).join('\n')); }
  });
  await Promise.all([suite('fixed'), suite('groups'), suite('pivots'), suite('selection'), suite('selectGroups'), ...random]);
  if (!ALONE) console.log(`parity: ${bad === 0 ? 'all ok' : `${bad} failed`}, ${steps} steps`, JSON.stringify(kinds));
} finally {
  await chrome.close();
  server.close();
}
process.exit(bad === 0 ? 0 : 1);
