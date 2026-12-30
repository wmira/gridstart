import { createGrid, type GridOptions } from 'gridstart';
import { changes, contracts, EXPIRIES, type Contract } from '../market';
import type { Page } from './page';

const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });

export function start(host: HTMLElement, page: Page) {
  const options: GridOptions<Contract> = {
    rowData: contracts(),
    getRowId: (p) => p.data.id,
    rowHeight: 30,
    pivotMode: true,
    defaultColDef: { width: 120, sortable: true, enableRowGroup: true, enablePivot: true },
    columnDefs: [
      { field: 'desk', rowGroup: true },
      { field: 'sector', enablePivot: true },
      { field: 'type', pivot: true },
      { field: 'expiry', pivot: true, pivotComparator: (a, b) => EXPIRIES.indexOf(a) - EXPIRIES.indexOf(b) },
      { field: 'pnl', headerName: 'Profit', aggFunc: 'sum', enableValue: true, type: 'rightAligned', cellClassRules: { up: (p) => p.value > 0, down: (p) => p.value < 0 }, valueFormatter: (p) => (p.value == null ? '' : whole.format(p.value)) },
      { field: 'volume', aggFunc: 'sum', enableValue: true, type: 'rightAligned', valueFormatter: (p) => (p.value == null ? '' : whole.format(p.value)) },
    ],
    pivotDefaultExpanded: 1,
    suppressAggFuncInHeader: true,
    autoGroupColumnDef: { headerName: 'Desk', width: 170, pinned: 'left', sort: 'asc' },
    grandTotalRow: 'pinnedBottom',
    sideBar: page.wide ? 'columns' : false,
  };
  const api = createGrid(host, options);
  page.pace('Price changes per second', (n) => api.applyTransactionAsync({ update: changes(n) }));
  page.choice('Columns from', [['type,expiry', 'Type and expiry'], ['type', 'Type'], ['sector', 'Sector']], 'type,expiry', (value) => api.setPivotColumns(value.split(',')));
  return api;
}
