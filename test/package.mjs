/**
 * Uses the packages in dist/ as another project would: packed, installed in an empty folder, compiled against,
 * bundled, and run in Chrome on pages whose security policy allows next to nothing.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../scripts/chrome.mjs';

const dist = fileURLToPath(new URL('../dist/', import.meta.url)), home = mkdtempSync(join(tmpdir(), 'gridstart-package-'));
let failed = 0;
const check = (what, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok    ' : 'FAILED'} ${what}${ok ? '' : ` ${more}`}`); };
const run = (line, cwd = home) => { const r = spawnSync(line, { cwd, encoding: 'utf8', shell: true }); return { ok: r.status === 0, text: `${r.stdout}${r.stderr}` }; };

const USE = `
import { createGrid as start, themeQuartz, type ColDef, type GridApi } from 'gridstart';
import { createGrid as next, remote, DARK, type Column } from 'gridnext';

interface Row { id: string; kind: string; n: number }
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const data: Row[] = Array.from({ length: 200 }, (_, i) => ({ id: 'R' + i, kind: 'K' + (i % 4), n: i }));
const bad: string[] = [];
document.addEventListener('securitypolicyviolation', (e) => bad.push(e.effectiveDirective + ' ' + e.blockedURI.slice(0, 40)));
const host = document.getElementById('grid')!;
const columns: Record<string, Column> = { id: { type: 'text' }, kind: { type: 'text' }, n: { type: 'number', total: 'sum' } };

export async function gridstart(): Promise<unknown> {
  const columnDefs: ColDef<Row>[] = [{ field: 'id' }, { field: 'kind', rowGroup: true }, { field: 'n', aggFunc: 'sum' }];
  const api: GridApi<Row> = start<Row>(host, { columnDefs, rowData: data, getRowId: (p) => p.data.id, sideBar: true, theme: themeQuartz, styleNonce: 'abc123' });
  await wait(700);
  api.applyTransaction({ update: [{ id: 'R0', kind: 'K0', n: 1000 }] });
  await wait(300);
  const row = document.querySelector<HTMLElement>('.ag-row');
  return { bad, rows: api.getDisplayedRowCount(), total: api.getDisplayedRowAtIndex(0)?.aggData?.n, placed: row !== null && getComputedStyle(row).position };
}
export async function gridnext(worker?: string): Promise<unknown> {
  const own: Record<string, Column> = worker ? { ...columns, twice: { type: 'number', compute: 'twice' } } : columns;
  const grid = next(host, { key: 'id', columns: own, data, sort: '-n', menu: true, side: true, bar: true, filterRow: true, theme: DARK, worker });
  await Promise.race([grid.settled(), wait(3000)]);
  grid.update([{ id: 'R0', n: 1000 }]);
  await Promise.race([grid.settled(), wait(3000)]);
  const top = await Promise.race([grid.lines(0, 0), wait(3000)]);
  return { bad, rows: grid.element.getAttribute('aria-rowcount'), top: JSON.stringify(top), placed: getComputedStyle(grid.element).display, remote: typeof remote };
}
Object.assign(globalThis, { gridstart, gridnext, ready: true });
`;
const WORKER = `import { serve } from 'gridnext/serve';\nserve({ compute: { twice: (get) => get('n') * 2 } });\n`;

try {
  // ── installed ──
  writeFileSync(join(home, 'package.json'), '{ "name": "try", "private": true, "type": "module" }');
  for (const name of ['gridstart', 'gridnext']) check(`${name} can be packed`, run(`npm pack --silent --pack-destination "${home}"`, join(dist, name)).ok);
  const packed = readdirSync(home).filter((f) => f.endsWith('.tgz'));
  const got = run(`npm install --offline --no-audit --no-fund --silent ${packed.map((f) => `./${f}`).join(' ')}`);
  check('both install from the files', got.ok, got.text);
  check('nothing else comes with them', readdirSync(join(home, 'node_modules')).filter((f) => !f.startsWith('.')).sort().join() === 'gridnext,gridstart');

  // ── compiled against, with the types of the packages checked too ──
  writeFileSync(join(home, 'use.ts'), USE);
  writeFileSync(join(home, 'own.ts'), WORKER);
  for (const how of ['bundler', 'nodenext']) {
    const r = run(`tsc --noEmit --strict --target es2022 --module ${how === 'bundler' ? 'esnext' : 'nodenext'} --moduleResolution ${how} --lib es2023,dom,dom.iterable use.ts own.ts`);
    check(`the types compile with moduleResolution ${how}`, r.ok, r.text.slice(0, 1500));
  }

  // ── run, as files on a server and out of a bundler ──
  const out = join(home, 'out');
  mkdirSync(out);
  for (const kind of ['', 'min/']) {
    const folder = join(out, kind || 'full');
    mkdirSync(folder);
    let js = run(`bun build ./use.ts --target browser --external "*" --outfile raw.js`);
    if (!js.ok) check('the page builds', false, js.text);
    const text = readFileSync(join(home, 'raw.js'), 'utf8').replace(/from "(gridstart|gridnext)"/g, (_, n) => `from "/node_modules/${n}/${kind}index.js"`);
    writeFileSync(join(folder, 'use.js'), text);
    writeFileSync(join(folder, 'own.js'), `import { serve } from '/node_modules/gridnext/${kind}serve.js';\nserve({ compute: { twice: (get) => get('n') * 2 } });\n`);
  }
  const bundled = join(out, 'bundled');
  check('a bundler takes them', run('bun build ./use.ts ./own.ts --target browser --minify --outdir out/bundled').ok);
  copyFileSync(join(home, 'node_modules/gridnext/min/worker.js'), join(bundled, 'worker.js'));

  const POLICY = "default-src 'none'; script-src 'self'; worker-src 'self'; connect-src 'self'; style-src 'self' 'nonce-abc123'; img-src data:";
  const server = createServer((q, s) => {
    const path = new URL(q.url, 'http://x').pathname;
    s.setHeader('content-security-policy', path.startsWith('/page/next') ? POLICY.replace(" 'nonce-abc123'", '').replace('data:', "'none'") : POLICY);
    if (path.startsWith('/page/')) { s.setHeader('content-type', 'text/html'); s.end(`<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/page.css"><div id="grid"></div><script type="module" src="/out/${path.split('/')[3]}/use.js"></script>`); return; }
    if (path === '/page.css') { s.setHeader('content-type', 'text/css'); s.end('#grid { width: 1000px; height: 500px }'); return; }
    try { const body = readFileSync(join(home, path)); s.setHeader('content-type', 'text/javascript'); s.end(body); } catch { s.statusCode = 404; s.end(); }
  }).listen(0, '127.0.0.1');
  await new Promise((ok) => server.once('listening', ok));
  const chrome = await launch();
  try {
    const page = async (grid, kind, call) => {
      const tab = await chrome.open(`http://127.0.0.1:${server.address().port}/page/${grid}/${kind}`);
      await tab.ready('ready');
      return { ...await tab.evaluate(call), errors: tab.errors };
    };
    await Promise.all(['full', 'min', 'bundled'].flatMap((kind) => [
      page('start', kind, 'gridstart()').then((r) => check(`gridstart runs, ${kind}`, r.bad.length === 0 && r.errors.length === 0 && r.rows === 4 && r.total === 4900 + 1000 && r.placed === 'absolute', JSON.stringify(r))),
      page('next', kind, 'gridnext()').then((r) => check(`gridnext runs, ${kind}`, r.bad.length === 0 && r.errors.length === 0 && r.top.includes('1000') && r.placed === 'flex', JSON.stringify(r))),
      page('next', kind, `gridnext('/out/${kind}/own.js')`).then((r) => check(`gridnext runs with a worker of the page's own, ${kind}`, r.bad.length === 0 && r.errors.length === 0 && r.top.includes('2000'), JSON.stringify(r))),
    ]));
  } finally { await chrome.close(); server.close(); }
} finally { rmSync(home, { recursive: true, force: true }); }
if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log('packages ok');
