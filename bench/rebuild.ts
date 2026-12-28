/** How long the page is blocked when a pivot over many rows is made, changed and updated. */
import { createGrid } from '../src/index';

const KEYS = { region: 6, desk: 40, trader: 400, year: 10, side: 2 };
interface Row { id: number; region: string; desk: string; trader: string; year: string; side: string; qty: number; price: number; pnl: number }

async function rebuild(rows: number): Promise<Record<string, number>> {
  let seed = 7;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const names = Object.fromEntries(Object.entries(KEYS).map(([k, n]) => [k, Array.from({ length: n }, (_, i) => `${k} ${i}`)]));
  const pick = (k: string) => names[k][Math.floor(rnd() * names[k].length)];
  const make = (id: number): Row => ({ id, region: pick('region'), desk: pick('desk'), trader: pick('trader'), year: pick('year'), side: pick('side'), qty: Math.floor(rnd() * 1000), price: rnd() * 100, pnl: rnd() - 0.5 });
  const data = Array.from({ length: rows }, (_, i) => make(i));
  const host = document.createElement('div');
  host.style.cssText = 'width:1400px;height:700px';
  document.body.append(host);
  const out: Record<string, number> = {};
  const frame = () => new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
  /** From the call until the api has the answer, and the page has drawn it. */
  const time = async (what: string, run: () => void, times = 1) => {
    const all: number[] = [];
    for (let i = 0; i < times; i++) {
      await frame();
      const t = performance.now();
      run();
      api.getDisplayedRowCount();
      api.getAllDisplayedColumns();
      host.offsetHeight;
      all.push(performance.now() - t);
    }
    out[what] = all.sort((a, b) => a - b)[times >> 1];
  };
  const api = createGrid<Row>(host, {
    columnDefs: [...Object.keys(KEYS).map((field) => ({ field })), { field: 'qty', aggFunc: 'sum', filter: 'agNumberColumnFilter' }, { field: 'price', aggFunc: 'avg' }, { field: 'pnl', aggFunc: 'sum' }] as any,
    rowData: data, getRowId: (p) => String(p.data.id),
  });
  await frame();
  api.setRowGroupColumns(['region', 'desk']);
  api.setPivotColumns(['year', 'side']);
  await time('first pivot', () => api.setGridOption('pivotMode', true));
  await time('other pivot column', () => api.setPivotColumns(['side']));
  await time('and back', () => api.setPivotColumns(['year', 'side']));
  await time('many groups', () => api.setRowGroupColumns(['region', 'trader']));
  await time('filter', () => api.setFilterModel({ qty: { filterType: 'number', type: 'greaterThan', filter: 100 } }));
  const some = (n: number) => Array.from({ length: n }, () => { const id = Math.floor(rnd() * rows); return { ...data[id], qty: Math.floor(rnd() * 1000), price: rnd() * 100 }; });
  for (const n of [100, 1000, 10_000]) {
    const updates = Array.from({ length: 7 }, () => some(n));
    await time(`${n} row updates`, () => api.applyTransaction({ update: updates.pop()! }), 7);
  }
  await time('sort by a result column', () => api.applyColumnState({ state: [{ colId: api.getPivotResultColumns()![0].getColId(), sort: 'desc' }] }));
  api.destroy();
  host.remove();
  return out;
}
Object.assign(globalThis, { rebuild });
