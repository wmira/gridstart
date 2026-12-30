import { createGrid, type GridOptions } from 'gridstart';
import { CARRIERS, query, STATES } from '../warehouse';
import type { Page } from './page';

const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });

export function start(host: HTMLElement, page: Page) {
  let asked = 0, sent = 0;
  const options: GridOptions = {
    rowModelType: 'serverSide',
    serverSideDatasource: {
      getRows({ request, success }) {
        const { rows, count } = query(request);
        setTimeout(() => {
          asked++;
          sent += rows.length;
          const place = request.groupKeys.length > 0 ? ` in ${request.groupKeys.join(', ')}` : '';
          page.note(`Last answer: ${rows.length} of ${whole.format(count)} rows${place}. So far ${asked} ${asked === 1 ? 'request' : 'requests'} brought ${whole.format(sent)} rows.`);
          success({ rowData: rows, rowCount: count });
        }, 350);
      },
    },
    getRowId: (p) => [...(p.parentKeys ?? []), p.data.id ?? p.data.carrier ?? p.data.state].join('/'),
    getChildCount: (d) => d.parcels,
    cacheBlockSize: 100,
    rowHeight: 30,
    defaultColDef: { width: 140 },
    columnDefs: [
      { field: 'carrier', rowGroup: true, hide: true, filter: 'agSetColumnFilter', filterParams: { values: CARRIERS } },
      { field: 'id', headerName: 'Parcel', filter: 'agTextColumnFilter', floatingFilter: true },
      { field: 'city', headerName: 'To', filter: 'agTextColumnFilter', floatingFilter: true },
      { field: 'state', filter: 'agSetColumnFilter', filterParams: { values: STATES }, floatingFilter: true },
      { field: 'kilos', headerName: 'Weight', type: 'rightAligned', aggFunc: 'sum', valueFormatter: (p) => (p.value == null ? '' : `${p.value.toLocaleString('en', { maximumFractionDigits: 1 })} kg`) },
      { field: 'cost', type: 'rightAligned', aggFunc: 'sum', valueFormatter: (p) => (p.value == null ? '' : p.value.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })) },
    ],
    autoGroupColumnDef: { headerName: 'Carrier', width: 220 },
    suppressAggFuncInHeader: true,
    rowSelection: { mode: 'multiRow', groupSelects: 'descendants' },
  };
  const api = createGrid(host, options);
  page.choice('Group by', [['carrier', 'Carrier'], ['', 'Nothing']], 'carrier', (value) => api.setRowGroupColumns(value ? [value] : []));
  page.button('Reload', () => api.refreshServerSide({ purge: true }));
  return api;
}
