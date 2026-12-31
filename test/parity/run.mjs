/** node test/parity/run.mjs [seed|fixed|groups|pivots|selection|selectGroups|layout|sizes|keys|edits|filters|heights|pages|exports|themes|flashes|tooltips|rowDrags]: (FROM=n for other seeds) random page code against both grids, in several tabs at once. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { launch, serve } from '../../scripts/chrome.mjs';

const root = new URL('../../', import.meta.url);
const out = new URL('test/parity/dist/page.js', root);
execFileSync('bun', ['build', './test/parity/page.ts', '--target', 'browser', '--outfile', 'test/parity/dist/page.js', ...(process.env.COVERAGE ? ['--sourcemap=inline'] : [])], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
const css = ['ag-grid.css', 'ag-theme-alpine.css'].map((f) => readFileSync(new URL(`node_modules/ag-grid-community/styles/${f}`, root))).join('\n');
const page = '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/ag.css"><body class="ag-theme-alpine"><script type="module" src="/page.js"></script>';
const server = await serve({ '/': ['text/html', () => page], '/plain': ['text/html', () => page.replace('<link rel="stylesheet" href="/ag.css">', '').replace(' class="ag-theme-alpine"', '')], '/page.js': ['text/javascript', out], '/ag.css': ['text/css', () => css] });
const chrome = await launch();
const one = process.argv[2];
const STEPS = Number(process.env.STEPS ?? 40);
const ALONE = ['fixed', 'groups', 'pivots', 'selection', 'selectGroups', 'layout', 'sizes', 'keys', 'edits', 'filters', 'heights', 'pages', 'exports', 'themes', 'flashes', 'tooltips', 'rowDrags'].includes(one);
const TABS = one ? 1 : 4;
const PER_TAB = one ? 1 : 6;
let bad = 0;
/** Many suites look at what is there after some time, for which AG Grid must be done as well, so only a few run at once. */
let free = 6;
const waiting = [];
/** These go by the clock: how long a tooltip takes, or how fast someone types. A slow computer can upset them, so a run that failed is played again by itself; it is the same one, and a real difference fails again. */
const TIMED = ['keys', 'filters', 'tooltips'];
const again = [];
const inTurn = async (work) => {
  if (free > 0) free--; else await new Promise((ok) => waiting.push(ok));
  try { return await work(); } finally { const next = waiting.shift(); if (next) next(); else free++; }
};
try {
  const kinds = {};
  let steps = 0;
  const suite = (name, at = 0) => one && one !== name ? undefined : inTurn(async () => {
    // the old stylesheets and the new themes do not go together
    const tab = await chrome.open(`${server.origin}/${name === 'themes' ? 'plain' : ''}`);
    await tab.ready(name);
    // SLOW=<n>: as on a computer that many times slower
    if (process.env.SLOW) await tab.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) });
    if (['keys', 'edits', 'filters', 'pages', 'tooltips'].includes(name)) await tab.takeInput();
    // one run, with everything that led up to it
    if (process.env.ONLY) await tab.evaluate('STEPS = 99; WIDE = 6000; TRACE = []');
    const from = Number(process.env.ONLY ?? process.env.FROM ?? 1) + at;
    const results = await tab.evaluate(`${name}(${from}${process.env.ONLY ? ', 1' : ''})`);
    if (process.env.TRACE) console.log((await tab.evaluate('TRACE')).slice(-Number(process.env.TRACE)).join('\n'));
    const failed = results.filter((r) => r.failed);
    if (TIMED.includes(name) && !process.env.ONLY) again.push(...failed.map((r) => ({ name, run: r.name, seed: Number(r.name.match(/\d+$/)[0]) })));
    else bad += failed.length;
    for (const r of failed) console.log(`${name}, ${r.name}: ${r.failed}`);
    const errors = tab.errors.filter((e) => !/AG Grid: |listener's own/.test(e));
    if (errors.length > 0) { bad++; console.log(`${name}, page errors:`, errors.slice(0, 3).join('\n').slice(0, 900)); }
    console.log(`${name}: ${results.length - failed.length} of ${results.length} ok${results.some((r) => r.cut) ? `, ${results.filter((r) => r.cut).length} of them only up to where AG Grid itself went wrong` : ''}`);
  });
  const random = ALONE ? [] : Array.from({ length: TABS }, (_, t) => inTurn(async () => {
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
  }));
  await Promise.all([suite('fixed'), suite('groups'), suite('pivots'), suite('selection'), suite('selectGroups'), suite('layout'), suite('sizes'), suite('keys'), suite('edits'), suite('filters'), suite('heights'), suite('pages'), suite('exports'), suite('themes'), suite('flashes'), suite('tooltips'), suite('rowDrags'), suite('rowDrags', 6), suite('tooltips', 4), suite('tooltips', 8), suite('themes', 12), ...(process.env.ONLY ? [] : [suite('layout', 9), suite('layout', 18), suite('keys', 8), suite('keys', 16), suite('edits', 8), suite('edits', 16), suite('filters', 6), suite('filters', 12), suite('pages', 8), suite('pages', 16)]), ...random]);
  for (const { name, run, seed } of again) {
    const tab = await chrome.open(`${server.origin}/`);
    await tab.ready(name);
    await tab.takeInput();
    if (process.env.SLOW) await tab.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) });
    const [r] = await tab.evaluate(`${name}(${seed}, 1)`);
    if (r.failed) bad++;
    console.log(r.failed ? `${name}, ${run}, failed again: ${r.failed}` : `${name}, ${run}: ok the second time, by itself`);
    await tab.close();
  }
  if (!ALONE) console.log(`parity: ${bad === 0 ? 'all ok' : `${bad} failed`}, ${steps} steps`, JSON.stringify(kinds));
} finally {
  await chrome.close();
  server.close();
}
process.exit(bad === 0 ? 0 : 1);
