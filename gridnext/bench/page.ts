/** The same data and the same feed for gridstart (?grid=gridstart) and gridnext, each through its own API. &cols= &rows= &w= the width of a column. &body=canvas draws gridnext's cells on one. */
import * as gridstart from '../../src/index';
import { createGrid, type Column, type Grid } from '../src/index';

const HTML = Number(new URLSearchParams(location.search).get('html') ?? 0);
const badge = (el: HTMLElement, v: number) => { const b = (el.firstChild as HTMLElement | null) ?? el.appendChild(document.createElement('b')); b.textContent = money(v); b.style.color = v > 500 ? 'green' : 'crimson'; };
const q = new URLSearchParams(location.search), COLS = Number(q.get('cols')), ROWS = Number(q.get('rows')), W = Number(q.get('w')), next = q.get('grid') === 'gridnext';
let seed = 7;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const names = Array.from({ length: COLS - 2 }, (_, i) => `n${i}`), TOTALS = 5;
const host = document.getElementById('grid')!;
const frame = () => new Promise((ok) => requestAnimationFrame(ok)), money = (v: number) => v.toFixed(2);
let rows: any[] = [], api: any = null, grid: Grid | null = null, blank = 0, first = 0, worked = 0, lastTook = 0;

const t0 = performance.now();
if (next) {
  const data: Record<string, any> = { id: Array.from({ length: ROWS }, (_, r) => `S${r}`), sector: Array.from({ length: ROWS }, (_, r) => `Sector ${r % 11}`) };
  for (const n of names) data[n] = Float64Array.from({ length: ROWS }, () => rnd() * 1000);
  const columns: Record<string, Column> = { id: { type: 'text', width: W, pin: 'left' }, sector: { type: 'text', width: W } };
  names.forEach((n, i) => { columns[n] = { type: 'number', width: W, format: money, edit: true, ...(i < HTML ? { cell: badge } : {}), ...(i < TOTALS ? { total: 'sum' } : {}) }; });
  grid = createGrid(host, { key: 'id', columns, data, sort: '-n0', worker: '/worker.js', body: q.get('body') === 'canvas' ? 'canvas' : 'html', drawn: (d) => { blank += d.blank; first = d.first; if (d.took !== lastTook) worked += lastTook = d.took; } });
  void grid.settled().then(ready);
} else {
  rows = Array.from({ length: ROWS }, (_, r) => { const o: any = { id: `S${r}`, sector: `Sector ${r % 11}` }; for (const n of names) o[n] = rnd() * 1000; return o; });
  api = gridstart.createGrid(host, {
    rowData: rows, getRowId: (p: any) => p.data.id, rowHeight: 28, headerHeight: 34, defaultColDef: { width: W, sortable: true },
    columnDefs: [{ field: 'id', pinned: 'left' }, { field: 'sector' }, ...names.map((field, i) => ({ field, valueFormatter: (p: any) => (p.value == null ? '' : money(p.value)), ...(i < HTML ? { cellRenderer: (p: any) => { const el = document.createElement('span'); if (p.value != null) badge(el, p.value); return el; } } : {}), ...(i === 0 ? { sort: 'desc' } : {}), ...(i < TOTALS ? { aggFunc: 'sum' } : {}) }))] as any,
  });
  void frame().then(frame).then(ready);
}
function ready(): void { Object.assign(globalThis, { ready: true, loaded: performance.now() - t0 }); }

let rate = 0, mode = '', on = false, owed = 0, then = 0, last = 0, k = 0, sent = 0, frames: number[] = [], waits: number[] = [];
/** Whatever moves the furthest when told to is what scrolls. */
const found: Record<string, any> = {};
function mover(prop: 'scrollTop' | 'scrollLeft'): any {
  if (found[prop]?.isConnected) return found[prop];
  let best: any = null, far = 0;
  for (const e of host.querySelectorAll('*') as any) { const was = e[prop]; e[prop] = 1e8; if (e[prop] > far) { far = e[prop]; best = e; } e[prop] = was; }
  return (found[prop] = best);
}
function feed(): void {
  if (!on) return;
  const now = performance.now();
  owed += (rate * (now - then)) / 1000;
  then = now;
  const n = Math.min(Math.floor(owed), 5000), update: any[] = [];
  owed -= n;
  // each update changes three numbers of one row
  for (let i = 0; i < n; i++) {
    const r = Math.floor(rnd() * ROWS), o = next ? { id: `S${r}` } as any : { ...rows[r] };
    for (let j = 0; j < 3; j++) o[names[Math.floor(rnd() * names.length)]] = rnd() * 1000;
    if (!next) rows[r] = o;
    update.push(o);
  }
  sent += n;
  if (n > 0) {
    if (grid) { grid.update(update); void grid.settled().then(() => waits.push(performance.now() - now)); }
    else api.applyTransactionAsync({ update }, () => requestAnimationFrame(() => waits.push(performance.now() - now)));
  }
  setTimeout(feed, 10);
}
function tick(now: number): void {
  if (!on) return;
  frames.push(now - last);
  last = now;
  k++;
  if (mode === 'down') mover('scrollTop').scrollTop = 200 + k * 400;
  if (mode === 'side') mover('scrollLeft').scrollLeft = Math.abs(((k * 60) % 8000) - 4000);
  requestAnimationFrame(tick);
}
/** Does something, and says how long it took to show and how long the page stood still for at most. */
async function stall(what: () => void | Promise<void>): Promise<[number, number]> {
  let going = true, worst = 0, at = performance.now();
  const beat = () => { const now = performance.now(); worst = Math.max(worst, now - at); at = now; if (going) setTimeout(beat, 0); };
  await frame();
  at = performance.now();
  setTimeout(beat, 0);
  const t = performance.now();
  await what();
  if (grid) await grid.settled(); else { await frame(); await frame(); }
  const took = performance.now() - t;
  await new Promise((ok) => setTimeout(ok, 20));
  going = false;
  return [took, worst];
}
Object.assign(globalThis, { run: {
  start(r: number, m: string) { rate = r; mode = m; k = 0; on = true; owed = 0; then = performance.now(); feed(); requestAnimationFrame((n) => { last = n; requestAnimationFrame(tick); }); },
  reset() { frames = []; waits = []; sent = blank = worked = 0; },
  stop() { on = false; mover('scrollTop').scrollTop = 0; },
  read: () => ({ frames, waits, sent, blank, first, worked, top: found.scrollTop?.scrollTop ?? 0 }),
  sort: () => stall(() => { grid ? grid.set({ sort: '-n1' }) : api.applyColumnState({ state: [{ colId: 'n1', sort: 'desc' }], defaultState: { sort: null } }); }),
  group: () => stall(() => { grid ? grid.set({ group: ['sector'] }) : api.setRowGroupColumns(['sector']); }),
} });
