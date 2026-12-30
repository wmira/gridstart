/** The page whose memory bench/memory.mjs weighs. ?grid=ag has AG Grid from globalThis.agGrid, &rows= how many rows, &group=1 two group levels with totals. */
import * as gridstart from '../src/index';

const query = new URLSearchParams(location.search);
const ROWS = Number(query.get('rows') ?? 100_000), COLS = 10;
const lib: any = query.get('grid') === 'gridstart' ? gridstart : (globalThis as any).agGrid;
const grouped = query.get('group') === '1';
const SECTORS = ['Energy', 'Metals', 'Banks', 'Tech', 'Health', 'Retail', 'Autos', 'Telecom'];
let seed = 7;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const row = (r: number) => ({ id: `S${r}`, name: `Name ${r}`, sector: SECTORS[r % 8], desk: `Desk ${r % 25}`, price: rnd() * 1000, size: rnd() * 1000, a: rnd(), b: rnd(), c: rnd(), d: rnd() });
const rows = Array.from({ length: ROWS }, (_, r) => row(r));
const host = document.getElementById('grid')!;
const frame = () => new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
const later = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
let api: any = null;

const make = async () => {
  api = lib.createGrid(host, {
    // a copy of the list, so that both grids find the page holding the same
    rowData: rows.slice(), getRowId: (p: any) => p.data.id, animateRows: false,
    columnDefs: Object.keys(rows[0]).slice(0, COLS).map((field) => ({
      field, filter: typeof (rows[0] as any)[field] === 'number' ? 'agNumberColumnFilter' : 'agTextColumnFilter',
      ...(grouped && (field === 'sector' || field === 'desk') ? { rowGroup: true, hide: true } : {}),
      ...(grouped && typeof (rows[0] as any)[field] === 'number' ? { aggFunc: 'sum' } : {}),
    })),
  });
  await frame(); await later(300);
};
const steps: Record<string, () => Promise<void>> = {
  make,
  async sort() {
    api.applyColumnState({ state: [{ colId: 'price', sort: 'desc' }] });
    await frame();
    api.setFilterModel({ size: { filterType: 'number', type: 'greaterThan', filter: 500 } });
    await frame(); await later(200);
  },
  async scroll() {
    const last = api.getDisplayedRowCount() - 1;
    for (let k = 0; k <= 100; k++) { api.ensureIndexVisible(Math.round((last * k) / 100)); await frame(); }
    api.ensureIndexVisible(0);
    await frame(); await later(200);
  },
  /** 200,000 rows replaced, 2,000 at a time. */
  async tick() {
    for (let k = 0; k < 100; k++) {
      const update = Array.from({ length: 2000 }, () => { const r = Math.floor(rnd() * ROWS); return (rows[r] = { ...rows[r], price: rnd() * 1000, size: rnd() * 1000 }); });
      api.applyTransactionAsync({ update });
      await frame();
    }
    await later(300);
  },
  async destroy() { api.destroy(); api = null; host.replaceChildren(); await later(300); },
  async again() { for (let k = 0; k < 5; k++) { await make(); await steps.destroy(); } },
};
Object.assign(globalThis, { weigh: { step: (name: string) => steps[name](), shown: () => api?.getDisplayedRowCount() ?? 0 } });
