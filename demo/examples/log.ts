import { createGrid, type GridOptions } from 'gridstart';
import type { Page } from './page';

interface Line { id: number; time: string; level: string; service: string; message: string; ms: number }

/** As many of the latest lines are kept. */
const KEEP = 20_000;
const SERVICES = ['api', 'billing', 'images', 'mail', 'search', 'signin'];
const SAYS: Record<string, string[]> = {
  info: ['Request finished', 'Cache filled', 'Session opened', 'Job picked up', 'File stored'],
  warn: ['Slow answer from the database', 'Trying again after a timeout', 'Queue is filling up'],
  error: ['Connection refused', 'Payment was declined by the bank', 'Out of memory, restarting'],
};
let count = 0;
function line(): Line {
  const id = ++count, dice = Math.random();
  const level = dice < 0.01 ? 'error' : dice < 0.06 ? 'warn' : 'info', says = SAYS[level];
  return { id, time: new Date().toISOString().slice(11, 23), level, service: SERVICES[id % 6], message: says[Math.floor(Math.random() * says.length)], ms: Math.round((level === 'info' ? 5 : 400) * (1 + Math.random() * 12)) };
}

export function start(host: HTMLElement, page: Page) {
  let kept: Line[] = Array.from({ length: 2000 }, line);
  let waiting: Line[] = [], held = false;
  const options: GridOptions<Line> = {
    rowData: kept,
    getRowId: (p) => String(p.data.id),
    rowHeight: 26,
    defaultColDef: { filter: true, floatingFilter: true },
    columnDefs: [
      { field: 'id', headerName: 'Line', width: 120, sort: 'desc', type: 'rightAligned', filter: 'agNumberColumnFilter' },
      { field: 'time', width: 130, filter: 'agTextColumnFilter' },
      { field: 'level', width: 110, filter: 'agSetColumnFilter' },
      { field: 'service', width: 120, filter: 'agSetColumnFilter' },
      { field: 'message', flex: 1, minWidth: 240, filter: 'agTextColumnFilter' },
      { field: 'ms', headerName: 'Took', width: 120, type: 'rightAligned', filter: 'agNumberColumnFilter', valueFormatter: (p) => `${p.value} ms` },
    ],
    rowClassRules: { 'log-error': (p) => p.data?.level === 'error', 'log-warn': (p) => p.data?.level === 'warn' },
    cellSelection: true,
    statusBar: { statusPanels: [{ statusPanel: 'agTotalAndFilteredRowCountComponent', align: 'left' }] },
  };
  const api = createGrid(host, options);

  function write(add: Line[]): void {
    kept = kept.concat(add);
    const remove = kept.splice(0, Math.max(0, kept.length - KEEP));
    // what came and went in one go was never shown
    const gone = new Set(remove);
    api.applyTransactionAsync({ add: add.filter((l) => !gone.has(l)), remove: remove.filter((l) => l.id < add[0].id) });
  }
  page.pace('Log lines per second', (n) => {
    const add = Array.from({ length: n }, line);
    if (held) { waiting = waiting.concat(add).slice(-KEEP); hold.textContent = `Go on, ${waiting.length.toLocaleString('en')}${waiting.length === KEEP ? ' or more' : ''} waiting`; } else write(add);
  });

  const hold = page.button('Hold still', () => {
    held = !held;
    hold.textContent = held ? 'Go on' : 'Hold still';
    if (!held && waiting.length > 0) { write(waiting); waiting = []; }
  });
  page.choice('Show', [['', 'Everything'], ['warn,error', 'Warnings and errors'], ['error', 'Errors']], '', (value) => api.setFilterModel(value ? { level: { filterType: 'set', values: value.split(',') } } : null));
  return api;
}
