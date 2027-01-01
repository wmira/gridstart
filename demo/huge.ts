import { createGrid as createNext } from 'gridnext';
import { createGrid as createStart, type ColDef } from 'gridstart';
import { history, type Bars } from './history';
import { roboto } from './next/look';

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const [host, note, load, test, which, many] = [$('grid'), $('note'), $<HTMLButtonElement>('load'), $<HTMLButtonElement>('test'), $<HTMLSelectElement>('which'), $<HTMLSelectElement>('rows')];
const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 }), digits = new Intl.NumberFormat('en', { maximumSignificantDigits: 8 }), short = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1, minimumFractionDigits: 1 });

// ── what both grids have to do ───────────────────────────────────────────────────────────────

type Step = 'sort' | 'filter' | 'group' | 'pivot' | 'plain';
interface Runner { add(bars: Bars): void; do(step: Step): void; /** Fulfilled when it is on screen. */ shown(): Promise<unknown>; /** What scrolls. */ scroller: HTMLElement }

const price = (v: any) => (v == null ? '' : digits.format(v)), percent = (v: any) => (v == null ? '' : `${v.toFixed(2).replace('-0.00', '0.00')}%`), dollar = (v: any) => (v == null ? '' : `$${short.format(v)}`), count = (v: any) => (v == null ? '' : whole.format(v));
const minute = (v: any) => (v == null ? '' : new Date(v).toISOString().slice(0, 16).replace('T', ' '));
const upOrDown = (v: number) => (v > 0 ? '#1f7a4d' : v < 0 ? '#bb1f25' : undefined);

function gridnext(): Runner {
  const number = { type: 'number' as const, format: price };
  const grid = createNext(host, {
    key: 'id',
    theme: roboto(),
    columns: {
      id: { hidden: true }, pair: { title: 'Pair', pin: 'left', width: 140 }, quote: { title: 'Quote', width: 90 }, time: { type: 'date', title: 'Minute (UTC)', width: 150, format: minute }, hour: { title: 'Hour', width: 80 },
      open: { ...number, title: 'Open' }, high: { ...number, title: 'High' }, low: { ...number, title: 'Low' }, close: { ...number, title: 'Close' },
      change: { type: 'number', title: 'Change', width: 100, format: percent, color: upOrDown },
      trades: { type: 'number', title: 'Trades', width: 110, total: 'sum', format: count }, traded: { type: 'number', title: 'Traded', width: 120, total: 'sum', format: dollar },
    },
    groups: { title: 'Pair', pin: 'left' }, filterRow: true, menu: true, status: true, empty: 'No rows yet',
  });
  return {
    add: (bars) => grid.update(bars as unknown as Record<string, any[]>),
    do(step) {
      if (step === 'sort') grid.set({ sort: '-traded' });
      if (step === 'filter') grid.set({ filter: { change: { over: 1 } } });
      if (step === 'group') grid.set({ filter: {}, group: ['quote', 'pair'] });
      if (step === 'pivot') grid.set({ pivot: ['hour'], totals: { traded: 'sum' } });
      if (step === 'plain') grid.set({ pivot: [], group: [], filter: {}, sort: [], totals: { trades: 'sum', traded: 'sum' } });
    },
    shown: () => grid.settled().then(painted),
    scroller: host.querySelector<HTMLElement>('.gn-scroll')!,
  };
}
function gridstart(): Runner {
  const number = (field: keyof Bars, headerName: string, format: (v: any) => string, more: ColDef = {}): ColDef => ({ field, headerName, type: 'rightAligned', filter: 'agNumberColumnFilter', valueFormatter: (p) => format(p.value), ...more });
  const api = createStart<any>(host, {
    rowData: [], getRowId: (p) => p.data.id, rowHeight: 28, defaultColDef: { width: 120, filter: true },
    columnDefs: [
      { field: 'pair', headerName: 'Pair', pinned: 'left', width: 140 }, { field: 'quote', headerName: 'Quote', width: 90 }, number('time', 'Minute (UTC)', minute, { width: 150 }), { field: 'hour', headerName: 'Hour', width: 80 },
      number('open', 'Open', price), number('high', 'High', price), number('low', 'Low', price), number('close', 'Close', price),
      number('change', 'Change', percent, { width: 100, cellClassRules: { up: (p) => p.value > 0, down: (p) => p.value < 0 } }),
      number('trades', 'Trades', count, { width: 110, aggFunc: 'sum' }), number('traded', 'Traded', dollar, { aggFunc: 'sum' }),
    ],
    autoGroupColumnDef: { headerName: 'Pair', pinned: 'left', width: 220 }, suppressAggFuncInHeader: true,
    statusBar: { statusPanels: [{ statusPanel: 'agTotalAndFilteredRowCountComponent', align: 'left' }] },
  });
  return {
    add(bars) {
      const names = Object.keys(bars) as (keyof Bars)[];
      api.applyTransaction({ add: Array.from(bars.id, (_, i) => Object.fromEntries(names.map((name) => [name, bars[name][i]]))) });
    },
    do(step) {
      if (step === 'sort') api.applyColumnState({ state: [{ colId: 'traded', sort: 'desc' }] });
      if (step === 'filter') api.setFilterModel({ change: { filterType: 'number', type: 'greaterThan', filter: 1 } });
      if (step === 'group') { api.setFilterModel(null); api.setRowGroupColumns(['quote', 'pair']); }
      if (step === 'pivot') { api.setGridOption('pivotMode', true); api.setPivotColumns(['hour']); api.setValueColumns(['traded']); }
      if (step === 'plain') { api.setGridOption('pivotMode', false); api.setPivotColumns([]); api.setRowGroupColumns([]); api.setValueColumns(['trades', 'traded']); api.setFilterModel(null); api.applyColumnState({ defaultState: { sort: null } }); }
    },
    shown: painted,
    scroller: host.querySelector<HTMLElement>('.ag-body-viewport')!,
  };
}

// ── measuring ────────────────────────────────────────────────────────────────────────────────

function painted(): Promise<unknown> { return new Promise((ok) => requestAnimationFrame(() => setTimeout(ok))); }
// comes back as often as the page has time, so the longest gap is how long it had none
let last = 0, gap = 0, watching = false;
const turn = new MessageChannel();
turn.port1.onmessage = () => { if (!watching) return; const now = performance.now(); gap = Math.max(gap, now - last); last = now; turn.port2.postMessage(0); };
function watch(): void { gap = 0; last = performance.now(); watching = true; turn.port2.postMessage(0); }

const STEPS: [name: string, step: Step][] = [['Sort', 'sort'], ['Filter', 'filter'], ['Group', 'group'], ['Pivot', 'pivot'], ['Back to rows', 'plain']];
const table = document.querySelector('.steps')!, [first, second] = [...table.querySelectorAll('tbody tr')];
for (const [name] of [...STEPS, ['Scroll']]) {
  table.querySelector('thead tr')!.insertAdjacentHTML('beforeend', `<th>${name}</th>`);
  for (const tr of [first, second]) tr.insertAdjacentHTML('beforeend', '<td class="num">–</td>');
}
const cells = [...first.querySelectorAll('td')].map((td, i) => [td, second.querySelectorAll('td')[i]]);

const asked = new URLSearchParams(location.search), name = asked.get('grid') === 'gridstart' ? 'gridstart' : 'gridnext';
which.value = name;
if ([...many.options].some((o) => o.value === asked.get('rows'))) many.value = asked.get('rows')!;
const runner = name === 'gridnext' ? gridnext() : gridstart();
let loading: AbortController | null = null, loaded = 0;

/** Another grid or other rows start over with a new page, so that nothing of the last ones is still in memory. */
const over = () => { location.search = String(new URLSearchParams({ grid: which.value, rows: many.value })); };
which.onchange = over;
function hint(): void {
  const million = Number(many.value) / 1e6;
  $('hint').textContent = `Loads ${million} million minutes of trading, about ${Math.round(million * 45)} MB, straight from Binance to your browser. Binance limits how many API requests you can make per minute, so loading takes at least ${Math.round(million * 30)} seconds.`;
}
many.onchange = () => { if (loaded > 0) over(); else hint(); };
hint();

/** How far the loading is, in `rows`, and how long the rest takes if it goes on like this. */
function far(rows: number, began: number): void {
  const left = ((performance.now() - began) * (rows - loaded)) / loaded / 1000;
  $<HTMLProgressElement>('bar').value = loaded / rows;
  $('far').textContent = `${whole.format(loaded)} of ${whole.format(rows)} rows${loaded >= rows / 20 && loaded < rows ? `, about ${whole.format(Math.ceil(left))} seconds left` : ''}.`;
}
load.onclick = async () => {
  if (loading) { loading.abort(); return; }
  if (loaded > 0) { over(); return; }
  const stop = (loading = new AbortController()), began = performance.now(), rows = Number(many.value);
  far(rows, began);
  $('wait').hidden = false;
  load.textContent = 'Stop';
  which.disabled = many.disabled = true;
  watch();
  let problem = '';
  const said = (more = '') => { note.textContent = `${whole.format(loaded)} rows in ${name} after ${whole.format((performance.now() - began) / 1000)} seconds. The page stood still for ${whole.format(gap)} ms at most.${more}`; };
  try {
    await history(rows, stop.signal, (bars) => { runner.add(bars); loaded += bars.id.length; said(); far(rows, began); }, (text) => { $('far').textContent = text; });
    await runner.shown();
  } catch (e) { stop.abort(); problem = ' Binance does not answer. Some countries and networks block it.'; }
  watching = false;
  loading = null;
  $('wait').hidden = true;
  load.textContent = loaded > 0 ? 'Start over' : 'Load the rows';
  which.disabled = many.disabled = false;
  test.disabled = loaded === 0;
  if (!test.disabled) { load.classList.remove('main'); test.classList.add('main'); }
  if (loaded > 0) said(problem); else note.textContent = problem.trim();
};

/** Goes through the rows for two seconds, and counts the pictures. */
async function scroll(): Promise<{ fps: number; worst: number }> {
  const { scroller } = runner, far = scroller.scrollHeight - scroller.clientHeight, began = performance.now();
  let frames = 0, worst = 0, was = began;
  for (;;) {
    const now = await new Promise<number>(requestAnimationFrame);
    if (frames > 0) worst = Math.max(worst, now - was);
    was = now;
    if (now - began >= 2000) break;
    frames++;
    scroller.scrollTop = (far * (now - began)) / 2000;
  }
  scroller.scrollTop = 0;
  return { fps: Math.round((frames * 1000) / (was - began)), worst };
}
test.onclick = async () => {
  test.disabled = load.disabled = which.disabled = many.disabled = true;
  for (const cell of cells.flat()) cell.textContent = '–';
  runner.do('plain');
  await runner.shown();
  for (const [i, [title, step]] of STEPS.entries()) {
    note.textContent = `${title}…`;
    await new Promise((ok) => setTimeout(ok, 500));
    const began = performance.now();
    watch();
    runner.do(step);
    await runner.shown();
    const took = performance.now() - began;
    // what the step put off counts too
    await new Promise((ok) => setTimeout(ok, 100));
    watching = false;
    cells[i][0].textContent = `${whole.format(took)} ms`;
    cells[i][1].textContent = `${whole.format(gap)} ms`;
  }
  const { fps, worst } = await scroll();
  cells.at(-1)![0].textContent = `${fps} fps`;
  cells.at(-1)![1].textContent = `${whole.format(worst)} ms`;
  note.textContent = `${whole.format(loaded)} rows in ${name}, each step once: sorted by what was traded, only minutes that went up more than 1%, by currency and pair, with a column for each hour, and from the first row to the last in two seconds.`;
  test.disabled = load.disabled = which.disabled = many.disabled = false;
};
