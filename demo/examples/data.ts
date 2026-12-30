import { createGrid, type ColDef, type GridApi } from 'gridstart';
import { kindOf, parse, valueOf } from '../csv';
import type { Page } from './page';

const whole = new Intl.NumberFormat('en');

/** Something to begin with, as a file would have it. */
function sample(): string {
  const beans: [string, string, number][] = [['Sidamo', 'Ethiopia', 17.5], ['Huila', 'Colombia', 14.9], ['Antigua', 'Guatemala', 15.8], ['Mandheling', 'Indonesia', 13.6], ['Kirinyaga', 'Kenya', 19.2]];
  const shops = ['Harbour', 'Old Town', 'Station', 'University'];
  const lines = ['Date,Shop,Bean,Country,Bags,Price per bag,Revenue,Online'];
  for (let i = 0; i < 6000; i++) {
    const [bean, country, price] = beans[(i * 7 + (i >> 3)) % 5], bags = 1 + (i * 13) % 9;
    const date = new Date(Date.UTC(2026, 0, 1 + (i % 360))).toISOString().slice(0, 10);
    lines.push([date, shops[(i * 3 + (i >> 5)) % 4], bean, country, bags, price.toFixed(2), (bags * price).toFixed(2), i % 4 === 0].join(','));
  }
  return lines.join('\n');
}

export function start(host: HTMLElement, page: Page) {
  let api: GridApi | null = null;

  function show(name: string, text: string): void {
    const began = performance.now();
    const [head, ...body] = parse(text);
    if (head === undefined || body.length === 0) { page.note(`${name} has no rows. The first line should be the column names, with rows below it.`); return; }
    const kinds = head.map((_, c) => kindOf(body, c));
    // names in a file may have dots and may come twice, so the fields are c0, c1 and so on
    const columnDefs = head.map((headerName, c): ColDef => ({
      field: `c${c}`, headerName: headerName.trim() || `Column ${c + 1}`, cellDataType: kinds[c],
      filter: kinds[c] === 'number' ? 'agNumberColumnFilter' : 'agSetColumnFilter',
      ...(kinds[c] === 'number' ? { type: 'rightAligned', enableValue: true, aggFunc: 'sum', valueFormatter: (p) => (p.value == null ? '' : p.value.toLocaleString('en', { maximumFractionDigits: 2 })) } : { enableRowGroup: true, enablePivot: true }),
    }));
    const rowData = body.map((r) => Object.fromEntries(head.map((_, c) => [`c${c}`, valueOf(r[c], kinds[c])])));
    api?.destroy();
    host.replaceChildren();
    api = createGrid(host, {
      columnDefs, rowData, rowHeight: 30,
      defaultColDef: { minWidth: 110, flex: head.length < 9 ? 1 : undefined, enableRowGroup: true },
      autoGroupColumnDef: { minWidth: 200 },
      rowGroupPanelShow: 'always',
      suppressAggFuncInHeader: true,
      cellSelection: true,
      sideBar: page.wide ? { toolPanels: ['columns', 'filters'], defaultToolPanel: 'columns' } : false,
      statusBar: { statusPanels: [{ statusPanel: 'agTotalAndFilteredRowCountComponent', align: 'left' }, { statusPanel: 'agAggregationComponent' }] },
    });
    page.note(`${name}: ${whole.format(body.length)} rows and ${head.length} columns, read and shown in ${Math.round(performance.now() - began)} ms. It stays on your computer.`);
  }

  async function read(file: File | undefined): Promise<void> {
    if (file === undefined) return;
    if (/\.xlsx?$/i.test(file.name)) { page.note('That is an Excel file. Save it as CSV first, then open it here.'); return; }
    page.note(`Reading ${file.name}…`);
    show(file.name, await file.text());
  }

  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.csv,.tsv,.txt,text/csv';
  input.onchange = () => { read(input.files?.[0]); input.value = ''; };
  page.button('Open a CSV file', () => input.click()).classList.add('main');
  page.button('Download for Excel', () => api?.exportDataAsExcel({ fileName: 'gridstart.xlsx' }));

  // or drop one on the grid
  const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); host.classList.add('drop'); } };
  const out = () => host.classList.remove('drop');
  const drop = (e: DragEvent) => { if (!e.dataTransfer?.files.length) return; e.preventDefault(); out(); read(e.dataTransfer.files[0]); };
  host.addEventListener('dragover', over);
  host.addEventListener('dragleave', out);
  host.addEventListener('drop', drop);

  show('Sample, coffee sales', sample());
  return {
    destroy() {
      host.removeEventListener('dragover', over);
      host.removeEventListener('dragleave', out);
      host.removeEventListener('drop', drop);
      out();
      api?.destroy();
    },
  };
}
