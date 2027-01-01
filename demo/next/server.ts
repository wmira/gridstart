import { createGrid, remote } from 'gridnext';
import type { Page } from '../examples/page';
import { CARRIERS, parcels, STATES } from '../warehouse';
import { roboto } from './look';

const whole = new Intl.NumberFormat('en');

export function start(host: HTMLElement, page: Page) {
  let asked = 0, sent = 0;
  // stands where the worker is otherwise, and asks the server for what comes into view
  const rows = remote({
    async load(query) {
      const answer = parcels(query);
      await new Promise((ok) => setTimeout(ok, 350));
      asked++;
      sent += answer.rows.length;
      const place = query.path.length > 0 ? ` in ${query.path.join(', ')}` : '';
      page.note(`Last answer: ${answer.rows.length} of ${whole.format(answer.total!)} rows${place}. So far ${asked} ${asked === 1 ? 'request' : 'requests'} brought ${whole.format(sent)} rows.`);
      return answer;
    },
    values: async (column) => (column === 'carrier' ? CARRIERS : column === 'state' ? STATES : []).map((v) => [v, 0]),
  });
  const grid = createGrid(host, {
    key: 'id',
    theme: roboto(),
    worker: rows,
    columns: {
      id: { title: 'Parcel', width: 140 },
      carrier: { title: 'Carrier', width: 140 },
      city: { title: 'To', width: 140 },
      state: { title: 'State', width: 140 },
      kilos: { type: 'number', title: 'Weight', width: 140, total: 'sum', filter: false, format: (v) => `${v.toLocaleString('en', { maximumFractionDigits: 1 })} kg` },
      cost: { type: 'number', title: 'Cost', width: 140, total: 'sum', filter: false, format: (v) => v.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) },
    },
    group: ['carrier'],
    groups: { title: 'Carrier' },
    select: 'many',
    filterRow: true,
  });
  page.choice('Group by', [['carrier', 'Carrier'], ['', 'Nothing']], 'carrier', (value) => grid.set({ group: value ? [value] : [] }));
  page.button('Reload', () => rows.refresh());
  return grid;
}
