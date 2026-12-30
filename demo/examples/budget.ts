import { createGrid, type ColDef, type GridOptions } from 'gridstart';
import type { Page } from './page';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LINES: [team: string, line: string, owner: string, perMonth: number][] = [
  ['Engineering', 'Salaries', 'Ines', 84000], ['Engineering', 'Cloud hosting', 'Tomas', 12400], ['Engineering', 'Software', 'Tomas', 3100], ['Engineering', 'Contractors', 'Ines', 9000],
  ['Marketing', 'Salaries', 'Amara', 31000], ['Marketing', 'Campaigns', 'Amara', 14500], ['Marketing', 'Events', 'Jonas', 4200],
  ['Office', 'Rent', 'Mei', 11800], ['Office', 'Electricity', 'Mei', 1450], ['Office', 'Cleaning', 'Mei', 900],
  ['Support', 'Salaries', 'Jonas', 26500], ['Support', 'Phone and chat', 'Jonas', 2300],
];
const money = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });

export function start(host: HTMLElement, page: Page) {
  const rowData = LINES.map(([team, line, owner, amount], id) => ({ id: String(id), team, line, owner, fixed: line === 'Rent' || line === 'Salaries', ...Object.fromEntries(MONTHS.map((m, i) => [m, Math.round((amount * (1 + 0.012 * i)) / 50) * 50])) }));
  const month = (field: string): ColDef => ({
    field, width: 92, type: 'rightAligned', aggFunc: 'sum', editable: true, cellDataType: 'number',
    valueFormatter: (p) => (p.value == null ? '' : money.format(p.value)),
    // a new total for a team is shared out among its lines in proportion
    groupRowEditable: true,
    groupRowValueSetter: { distribution: 'percentage', precision: 0 },
  });
  const options: GridOptions = {
    rowData,
    getRowId: (p) => p.data.id,
    rowHeight: 32,
    columnDefs: [
      { field: 'team', rowGroup: true, hide: true },
      { field: 'owner', width: 100, editable: true, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: ['Amara', 'Ines', 'Jonas', 'Mei', 'Tomas'] } },
      { field: 'fixed', width: 80, editable: true, cellDataType: 'boolean' },
      ...MONTHS.map(month),
      { colId: 'year', headerName: 'Year', width: 120, pinned: 'right', type: 'rightAligned', aggFunc: 'sum', valueGetter: (p) => MONTHS.reduce((sum, m) => sum + Number(p.data?.[m] ?? 0), 0), valueFormatter: (p) => money.format(p.value) },
    ],
    autoGroupColumnDef: { headerName: 'Budget', field: 'line', width: 210, pinned: 'left' },
    suppressAggFuncInHeader: true,
    groupDefaultExpanded: -1,
    grandTotalRow: 'pinnedBottom',
    cellSelection: { handle: { mode: 'fill' } },
    undoRedoCellEditing: true,
    statusBar: { statusPanels: [{ statusPanel: 'agAggregationComponent' }] },
  };
  const api = createGrid(host, options);
  page.button('Undo', () => api.undoCellEditing());
  page.button('Redo', () => api.redoCellEditing());
  page.button('Download for Excel', () => api.exportDataAsExcel({ fileName: 'budget.xlsx', sheetName: 'Budget' }));
  return api;
}
