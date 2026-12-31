import { createGrid, type GridOptions } from 'gridstart';
import { changes, contracts, HOT, type Contract } from '../market';
import type { Page } from './page';

const whole = new Intl.NumberFormat('en');
const upOrDown = { up: (p: any) => p.value > 0, down: (p: any) => p.value < 0 };

export function start(host: HTMLElement, page: Page) {
  const options: GridOptions<Contract> = {
    rowData: contracts(),
    getRowId: (p) => p.data.id,
    rowHeight: 30,
    defaultColDef: { width: 110, filter: true, enableRowGroup: true },
    columnDefs: [
      { field: 'id', headerName: 'Contract', width: 200, pinned: 'left' },
      { field: 'sector', filter: 'agSetColumnFilter' },
      { field: 'desk', filter: 'agSetColumnFilter' },
      { field: 'last', type: 'rightAligned', filter: 'agNumberColumnFilter', valueFormatter: (p) => p.value?.toFixed(2) ?? '' },
      { field: 'change', headerName: 'Change', type: 'rightAligned', filter: 'agNumberColumnFilter', aggFunc: 'avg', cellClassRules: upOrDown, valueFormatter: (p) => (p.value == null ? '' : `${Number(p.value).toFixed(2)}%`) },
      { field: 'pnl', headerName: 'Profit', width: 140, sort: 'desc', type: 'rightAligned', filter: 'agNumberColumnFilter', aggFunc: 'sum', cellClassRules: upOrDown, valueFormatter: (p) => whole.format(p.value) },
      { field: 'position', type: 'rightAligned', filter: 'agNumberColumnFilter', aggFunc: 'sum', valueFormatter: (p) => whole.format(p.value) },
      { field: 'volume', width: 130, type: 'rightAligned', filter: 'agNumberColumnFilter', aggFunc: 'sum', valueFormatter: (p) => whole.format(p.value) },
      { field: 'type', filter: 'agSetColumnFilter' },
      { field: 'expiry', filter: 'agSetColumnFilter' },
      { field: 'strike', type: 'rightAligned', filter: 'agNumberColumnFilter' },
    ],
    autoGroupColumnDef: { headerName: 'Contract', field: 'id', width: 250, pinned: 'left' },
    suppressAggFuncInHeader: true,
    rowSelection: { mode: 'multiRow', groupSelects: 'descendants' },
    cellSelection: true,
    sideBar: page.wide ? { toolPanels: ['columns', 'filters'] } : false,
    statusBar: { statusPanels: [{ statusPanel: 'agTotalAndFilteredRowCountComponent', align: 'left' }, { statusPanel: 'agSelectedRowCountComponent', align: 'left' }, { statusPanel: 'agAggregationComponent' }] },
  };
  const api = createGrid(host, options);

  // half of the changes are to be seen wherever you scroll: there are too many contracts for that otherwise
  let near: string[] = [], looked = 0;
  const around = () => {
    if (performance.now() - looked < 200) return near;
    looked = performance.now();
    const first = Math.max(0, Math.round((api.getFirstDisplayedRowIndex() + api.getLastDisplayedRowIndex() - HOT) / 2));
    return (near = Array.from({ length: HOT }, (_, i) => api.getDisplayedRowAtIndex(first + i)?.data?.id).filter((id) => id !== undefined));
  };
  // every batch of changes goes in here, up to a hundred times a second
  page.pace('Price changes per second', (n) => api.applyTransactionAsync({ update: changes(n, around()) }));

  page.choice('Group by', [['', 'Nothing'], ['sector', 'Sector'], ['sector,desk', 'Sector, then desk']], '', (value) => {
    const columns = value.split(',').filter(Boolean);
    api.setRowGroupColumns(columns);
    api.setColumnsVisible(['id', 'sector', 'desk'], true);
    // the group column has the contracts too
    if (columns.length > 0) api.setColumnsVisible(['id', ...columns], false);
  });
  return api;
}
