import { createGrid, type GridOptions } from 'gridstart';
import type { Page } from './page';

interface Item { part: string; fits: string; count: number; price: number }
interface Order { id: string; workshop: string; city: string; ordered: string; items: Item[] }

const PARTS: [string, string, number][] = [['Brake pads', 'Disc', 18.5], ['Chain, 12 speed', 'Road', 42], ['Bottom bracket', 'Gravel', 36.9], ['Tubeless valve', 'All', 6.4], ['Bar tape', 'Road', 21], ['Derailleur hanger', 'Mountain', 14.2], ['Spoke, 292 mm', 'All', 0.9], ['Cassette 11–34', 'Road', 88]];
const SHOPS = [['Spindle & Son', 'Utrecht'], ['Halvorsen Sykkel', 'Bergen'], ['Cadence Works', 'Leeds'], ['Officina Neri', 'Turin'], ['Second Gear', 'Portland'], ['Tatami Cycles', 'Osaka']];

const orders: Order[] = Array.from({ length: 240 }, (_, i) => ({
  id: `No. ${4100 + i}`, workshop: SHOPS[(i * 5) % 6][0], city: SHOPS[(i * 5) % 6][1], ordered: new Date(Date.UTC(2026, 11, 28 - (i % 90))).toISOString().slice(0, 10),
  items: Array.from({ length: 2 + (i * 7) % 5 }, (_, k) => { const [part, fits, price] = PARTS[(i + k * 3) % 8]; return { part, fits, price, count: 1 + ((i + k) * 11) % 24 }; }),
}));
const total = (items: Item[]) => items.reduce((sum, x) => sum + x.count * x.price, 0);
const money = (p: { value: any }) => (p.value == null ? '' : p.value.toLocaleString('en', { style: 'currency', currency: 'EUR' }));

export function start(host: HTMLElement, page: Page) {
  const options: GridOptions<Order> = {
    rowData: orders,
    getRowId: (p) => p.data.id,
    rowHeight: 34,
    masterDetail: true,
    detailRowAutoHeight: true,
    detailCellRendererParams: {
      detailGridOptions: {
        rowHeight: 30,
        defaultColDef: { flex: 1, minWidth: 90 },
        columnDefs: [{ field: 'part' }, { field: 'fits' }, { field: 'count', type: 'rightAligned' }, { field: 'price', type: 'rightAligned', valueFormatter: money }],
      },
      getDetailRowData: (p: any) => p.successCallback(p.data.items),
    },
    defaultColDef: { flex: 1, minWidth: 110, filter: true },
    columnDefs: [
      { field: 'id', headerName: 'Order', cellRenderer: 'agGroupCellRenderer', minWidth: 140 },
      { field: 'workshop', minWidth: 160 },
      { field: 'city' },
      { field: 'ordered', cellDataType: 'dateString', sort: 'desc' },
      { colId: 'total', headerName: 'Total', type: 'rightAligned', valueGetter: (p) => total(p.data!.items), valueFormatter: money },
    ],
    pagination: true,
    paginationPageSize: 50,
    onFirstDataRendered: ({ api }) => api.getDisplayedRowAtIndex(0)?.setExpanded(true),
  };
  const api = createGrid(host, options);
  page.button('Download for Excel', () => api.exportDataAsExcel({ fileName: 'orders.xlsx', sheetName: 'Orders' }));
  return api;
}
