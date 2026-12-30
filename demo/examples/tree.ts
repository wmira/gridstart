import { createGrid, type GridOptions } from 'gridstart';
import type { Page } from './page';

/** The files of this project, put into the page when it is built. */
interface File { path: string; lines: number; bytes: number }
declare const FILES: File[];

const whole = new Intl.NumberFormat('en');

export function start(host: HTMLElement, page: Page) {
  const options: GridOptions<File> = {
    rowData: FILES,
    treeData: true,
    getDataPath: (file) => file.path.split('/'),
    getRowId: (p) => p.data.path,
    rowHeight: 30,
    defaultColDef: { width: 130, filter: true, floatingFilter: true },
    columnDefs: [
      { colId: 'kind', headerName: 'Kind', filter: 'agSetColumnFilter', valueGetter: (p) => p.data?.path.match(/\.(\w+)$/)?.[1] ?? '' },
      { field: 'lines', type: 'rightAligned', aggFunc: 'sum', filter: 'agNumberColumnFilter', valueFormatter: (p) => whole.format(p.value) },
      { field: 'bytes', headerName: 'Size', type: 'rightAligned', aggFunc: 'sum', sort: 'desc', filter: 'agNumberColumnFilter', valueFormatter: (p) => `${(p.value / 1024).toFixed(1)} KB` },
    ],
    autoGroupColumnDef: { headerName: 'File', flex: 1, minWidth: 240, filter: 'agTextColumnFilter', cellRendererParams: { suppressCount: true } },
    suppressAggFuncInHeader: true,
    groupDefaultExpanded: 1,
    grandTotalRow: 'pinnedBottom',
    cellSelection: true,
  };
  const api = createGrid(host, options);
  page.button('Open all', () => api.expandAll());
  page.button('Close all', () => api.collapseAll());
  page.button('Download CSV', () => api.exportDataAsCsv({ fileName: 'files.csv' }));
  return api;
}
