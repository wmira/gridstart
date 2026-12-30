import { createGrid, type GridOptions } from 'gridstart';
import type { Page } from './page';

interface Sale { id: number; region: string; country: string; product: string; channel: string; year: string; quarter: string; units: number; revenue: number }

const PLACES: Record<string, string[]> = { Africa: ['Ghana', 'Kenya', 'Morocco'], Americas: ['Brazil', 'Canada', 'Mexico'], Asia: ['India', 'Japan', 'Philippines'], Europe: ['France', 'Norway', 'Poland'] };
const REGIONS = Object.keys(PLACES), PRODUCTS = ['Backpacks', 'Boots', 'Lamps', 'Maps', 'Ropes', 'Stoves', 'Tents'], CHANNELS = ['Online', 'Partner', 'Shop'];
const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });

function sales(n: number): Sale[] {
  let seed = 11;
  const pick = (to: number) => Math.floor(((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * to);
  return Array.from({ length: n }, (_, id) => {
    const region = REGIONS[pick(4)], units = 1 + pick(40);
    return { id, region, country: PLACES[region][pick(3)], product: PRODUCTS[pick(7)], channel: CHANNELS[pick(3)], year: String(2022 + pick(5)), quarter: `Q${1 + pick(4)}`, units, revenue: units * (8 + pick(200)) };
  });
}

export function start(host: HTMLElement, page: Page) {
  // phones have less memory
  const rows = page.wide ? 1_000_000 : 200_000;
  const money = { aggFunc: 'sum', type: 'rightAligned', valueFormatter: (p: any) => (p.value == null ? '' : whole.format(p.value)) };
  const options: GridOptions<Sale> = {
    loading: true,
    getRowId: (p) => String(p.data.id),
    pivotMode: true,
    rowHeight: 30,
    defaultColDef: { width: 125, enableRowGroup: true, enablePivot: true },
    columnDefs: [
      { field: 'region', rowGroup: true, sort: 'asc' }, { field: 'country', rowGroup: true, sort: 'asc' },
      { field: 'product', sort: 'asc' }, { field: 'channel', sort: 'asc' }, { field: 'year', pivot: true }, { field: 'quarter' },
      { field: 'units', filter: 'agNumberColumnFilter' }, { field: 'revenue', ...money },
    ],
    autoGroupColumnDef: { headerName: 'Sales', width: 210, pinned: 'left' },
    groupDefaultExpanded: 1,
    pivotDefaultExpanded: -1,
    suppressAggFuncInHeader: true,
    grandTotalRow: 'pinnedBottom',
  };
  const api = createGrid(host, options);
  let over = false;

  /** Does something to all rows, and says how long it was until the result was painted. */
  function time(what: string, act: () => void): void {
    const began = performance.now();
    act();
    requestAnimationFrame(() => setTimeout(() => { if (!over) page.note(`${what}: ${whole.format(performance.now() - began)} ms for ${whole.format(rows)} rows, until it was on screen.`); }));
  }
  const lock = (on: boolean) => { for (const s of [by, across]) s.disabled = on; filter.disabled = on; };

  const by = page.choice('Rows by', [['region,country', 'Region, country'], ['product', 'Product'], ['product,country', 'Product, country'], ['channel,product,country', 'Channel, product, country']], 'region,country', (v) => time('New rows', () => api.setRowGroupColumns(v.split(','))));
  const across = page.choice('Columns by', [['year', 'Year'], ['year,quarter', 'Year, quarter'], ['channel', 'Channel'], ['product', 'Product']], 'year', (v) => time('New columns', () => api.setPivotColumns(v.split(','))));
  let large = false;
  const filter = page.button('Only large orders', () => {
    large = !large;
    filter.textContent = large ? 'All orders' : 'Only large orders';
    time(large ? 'Filter' : 'No filter', () => api.setFilterModel(large ? { units: { filterType: 'number', type: 'greaterThan', filter: 30 } } : null));
  });

  lock(true);
  page.note(`Making up ${whole.format(rows)} sales…`);
  // lets the page show that before it gets to work
  setTimeout(() => {
    if (over) return;
    const rowData = sales(rows);
    time('Loading and first pivot', () => api.updateGridOptions({ rowData, loading: false }));
    lock(false);
  }, 60);
  return { destroy() { over = true; api.destroy(); } };
}
