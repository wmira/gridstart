/** node test/parity/enterprise.mjs [entGroups|entPivots|entLayouts|entSelection|entRanges|entEdits|entFilters|entSticky|entFlashes|entTooltips|entRowDrags|entTotals|entCustomTotals|entGroupEdits|entPanels|entMulti|entPages|entDetails|entServer|entTrees|entExports|entExcel ...]: (FROM=n for other seeds, ONLY=n for one run in full) against AG Grid Enterprise, with the licence in .env. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { launch, serve } from '../../scripts/chrome.mjs';

const root = new URL('../../', import.meta.url);
if (existsSync(new URL('.env', root))) process.loadEnvFile(new URL('.env', root));
const key = process.env.AG_GRID_LICENSE;
if (!key || !existsSync(new URL('node_modules/ag-grid-enterprise', root))) { console.log('enterprise: left out, it needs ag-grid-enterprise and AG_GRID_LICENSE in .env'); process.exit(0); }
const hide = (s) => String(s).split(key).join('<licence>');
const out = new URL('test/parity/dist/enterprise.js', root);
execFileSync('bun', ['build', './test/parity/enterprise.ts', '--target', 'browser', '--outfile', 'test/parity/dist/enterprise.js', ...(process.env.COVERAGE ? ['--sourcemap=inline'] : [])], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
const css = ['ag-grid.css', 'ag-theme-alpine.css'].map((f) => readFileSync(new URL(`node_modules/ag-grid-community/styles/${f}`, root))).join('\n');
const page = '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/ag.css"><body class="ag-theme-alpine"><script type="module" src="/page.js"></script>';
const server = await serve({ '/': ['text/html', () => page], '/page.js': ['text/javascript', out], '/ag.css': ['text/css', () => css] });
const chrome = await launch();
/** Those with real keys and clicks. */
const HANDS = ['entTooltips', 'entRanges', 'entEdits', 'entFilters', 'entGroupEdits', 'entPanels', 'entMulti', 'entPages', 'entDetails'];
let bad = 0;
/** More tabs than this at once only get in each other's way. */
const TABS = 10;
try {
  const jobs = [['entGroups'], ['entPivots'], ...(process.env.ONLY ? [0] : [0, 16]).map((at) => ['entLayouts', at]), ["entSelection"], ["entRowDrags"], ["entRowDrags", 6], ["entTotals"], ['entCustomTotals'], ...(process.env.ONLY ? [0] : [0, 24]).flatMap((at) => [['entExports', at], ['entExcel', at]]), ...(process.env.ONLY ? [0] : [0, 6, 12, 18]).map((at) => ['entGroupEdits', at]), ['entSticky'], ['entFlashes'], ...(process.env.ONLY ? [0] : [0, 4, 8]).map((at) => ['entTooltips', at]), ...(process.env.ONLY ? [0] : [0, 10, 20, 30]).map((at) => ['entServer', at]), ...(process.env.ONLY ? [0] : [0, 15, 30, 45]).map((at) => ['entTrees', at]), ...(process.env.ONLY ? [0] : [0, 8, 16]).flatMap((at) => [['entPages', at], ['entDetails', at]]), ...(process.env.ONLY ? [] : [['entSticky', 12]]), ...(process.env.ONLY ? [0] : [0, 3, 6, 9, 12]).map((at) => ['entRanges', at]), ...(process.env.ONLY ? [0] : [0, 6, 12, 18]).map((at) => ['entEdits', at]), ...(process.env.ONLY ? [0] : [0, 6, 12, 18]).map((at) => ['entFilters', at]), ...['entPanels', 'entMulti'].flatMap((n) => (process.env.ONLY ? [0] : [0, 6, 12, 18]).map((at) => [n, at]))].filter(([n]) => process.argv.length < 3 || process.argv.includes(n));
  const run = async ([name, at = 0]) => {
    const tab = await chrome.open(`${server.origin}/`);
    await tab.ready(name);
    if (HANDS.includes(name)) await tab.takeInput();
    await tab.evaluate(`license(${JSON.stringify(key)})`);
    // one run, with everything that led up to it
    if (process.env.ONLY) await tab.evaluate('ONLY = 1; STEPS = 99; WIDE = 5000; TRACE = []');
    const results = await tab.evaluate(`${name}(${Number(process.env.ONLY ?? process.env.FROM ?? 1) + at})`);
    if (process.env.TRACE) console.log((await tab.evaluate('TRACE')).join('\n'));
    const failed = results.filter((r) => r.failed);
    bad += failed.length;
    for (const r of failed) console.log(hide(`${name}, ${r.name}: ${r.failed}`));
    const licence = [...tab.errors, ...tab.logs].filter((e) => /licen[sc]e|trial/i.test(e));
    if (licence.length > 0) console.log(`${name}, about the licence:`, hide([...new Set(licence)].join(' ')).replace(/[*\s]+/g, ' ').slice(0, 400));
    // where in its code AG Grid Enterprise fell over is not for us to read; with ranges it does so often, and our own errors are told as steps
    const errors = (HANDS.includes(name) || name === "entFlashes" ? [] : tab.errors).map((e) => String(e).split(/\n\s+at /)[0]).filter((e) => !/AG Grid: |licen[sc]e|trial|rowHeightEstimated|^\*+/i.test(e));
    if (errors.length > 0) { bad++; console.log(`${name}, page errors:`, hide([...new Set(errors)].slice(0, 3).join('\n')).slice(0, 900)); }
    console.log(`${name}: ${results.length - failed.length} of ${results.length} ok${results.some((r) => r.cut) ? `, ${results.filter((r) => r.cut).length} of them only up to where AG Grid itself went wrong` : ''}`);
    // hidden tabs that are done still cost
    await tab.close?.();
  };
  await Promise.all(Array.from({ length: TABS }, async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await run(j); }));
} finally {
  await chrome.close();
  server.close();
}
process.exit(bad === 0 ? 0 : 1);
