import { createGrid, type GridOptions } from 'gridstart';
import { follow, type Pair } from '../binance';
import type { Page } from './page';

const short = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1, minimumFractionDigits: 1 });
const amount = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 4 });

export function start(host: HTMLElement, page: Page) {
  const price = (p: any) => (p.value == null ? '' : p.value.toFixed(p.data?.digits ?? 2));
  const options: GridOptions<Pair> = {
    loading: true,
    getRowId: (p) => p.data.id,
    rowHeight: 30,
    defaultColDef: { width: 120, filter: 'agNumberColumnFilter', type: 'rightAligned' },
    columnDefs: [
      { field: 'name', headerName: 'Pair', width: 150, pinned: 'left', type: [], filter: 'agTextColumnFilter' },
      { field: 'last', enableCellChangeFlash: true, valueFormatter: price, cellClassRules: { up: (p) => (p.data?.tick ?? 0) > 0, down: (p) => (p.data?.tick ?? 0) < 0 } },
      { field: 'change', headerName: '24h change', aggFunc: 'avg', cellClassRules: { up: (p) => p.value > 0, down: (p) => p.value < 0 }, valueFormatter: (p) => (p.value == null ? '' : `${Number(p.value).toFixed(2)}%`) },
      { field: 'bid', enableCellChangeFlash: true, valueFormatter: price },
      { field: 'ask', enableCellChangeFlash: true, valueFormatter: price },
      { colId: 'spread', headerName: 'Spread', width: 100, valueGetter: ({ data: d }) => (d && d.ask > 0 ? ((d.ask - d.bid) / d.ask) * 100 : null), valueFormatter: (p) => (p.value == null ? '' : `${p.value.toFixed(3)}%`) },
      { field: 'size', headerName: 'Last amount', valueFormatter: (p) => (p.value == null ? '' : amount.format(p.value)) },
      { field: 'at', headerName: 'Last trade', filter: false, valueFormatter: (p) => (p.value != null ? new Date(p.value).toLocaleTimeString() : p.data ? 'earlier' : '') },
      { field: 'low', headerName: '24h low', valueFormatter: price },
      { field: 'high', headerName: '24h high', valueFormatter: price },
      { field: 'volume', headerName: '24h volume', width: 150, sort: 'desc', aggFunc: 'sum', valueFormatter: (p) => (p.value == null ? '' : `$${short.format(p.value)}`) },
      { field: 'quote', headerName: 'Quote', type: [], filter: 'agSetColumnFilter' },
    ],
    autoGroupColumnDef: { headerName: 'Pair', field: 'name', width: 190, pinned: 'left', type: [], filter: 'agTextColumnFilter' },
    suppressAggFuncInHeader: true,
    cellSelection: true,
    onGridPreDestroyed: () => feed.end(),
  };
  const api = createGrid(host, options);

  const feed = follow({
    all(pairs) { api.setGridOption('rowData', pairs); api.setGridOption('loading', false); },
    // the grid puts what comes within a moment together
    one: (pair) => api.applyTransactionAsync({ update: [pair] }),
    say: page.note,
  }, 'gridstart');

  page.choice('Group by', [['', 'Nothing'], ['quote', 'Quote currency']], '', (value) => {
    api.setRowGroupColumns(value ? [value] : []);
    api.setColumnsVisible(['name', 'quote'], value === '');
  });
  let held = false;
  const pause = page.button('Hold still', () => {
    feed.hold((held = !held));
    pause.textContent = held ? 'Go on' : 'Hold still';
  });
  return api;
}
