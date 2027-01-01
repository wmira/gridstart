import { createGrid, type Column } from 'gridnext';
import type { Page } from '../examples/page';
import { roboto } from './look';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LINES: [team: string, line: string, owner: string, perMonth: number][] = [
  ['Engineering', 'Salaries', 'Ines', 84000], ['Engineering', 'Cloud hosting', 'Tomas', 12400], ['Engineering', 'Software', 'Tomas', 3100], ['Engineering', 'Contractors', 'Ines', 9000],
  ['Marketing', 'Salaries', 'Amara', 31000], ['Marketing', 'Campaigns', 'Amara', 14500], ['Marketing', 'Events', 'Jonas', 4200],
  ['Office', 'Rent', 'Mei', 11800], ['Office', 'Electricity', 'Mei', 1450], ['Office', 'Cleaning', 'Mei', 900],
  ['Support', 'Salaries', 'Jonas', 26500], ['Support', 'Phone and chat', 'Jonas', 2300],
];
const money = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
const amount: Column = { type: 'number', width: 92, total: 'sum', format: (v) => money.format(v) };

export function start(host: HTMLElement, page: Page) {
  const data = LINES.map(([team, line, owner, perMonth], id) => ({ id: String(id), team, line, owner, fixed: line === 'Rent' || line === 'Salaries', ...Object.fromEntries(MONTHS.map((m, i) => [m, Math.round((perMonth * (1 + 0.012 * i)) / 50) * 50])) }));
  const grid = createGrid(host, {
    key: 'id',
    data,
    // a worker of the page's own, which knows how to work out the year: next/year.ts
    worker: new URL('./year.js', import.meta.url),
    columns: {
      id: { hidden: true },
      team: { title: 'Team' },
      line: { title: 'Line', width: 130, pin: 'left', edit: true, check: (v) => (v ? undefined : 'A line needs a name.') },
      owner: { title: 'Owner', width: 100, edit: true, choices: ['Amara', 'Ines', 'Jonas', 'Mei', 'Tomas'] },
      fixed: { type: 'bool', title: 'Fixed', width: 80, edit: true },
      // a new total for a team is shared out among its lines in proportion
      ...Object.fromEntries(MONTHS.map((m) => [m, { ...amount, edit: true, spread: 'ratio' as const }])),
      year: { ...amount, title: 'Year', width: 120, pin: 'right', compute: 'year' },
    },
    group: ['team'],
    groups: { title: 'Budget', width: 170, pin: 'left' },
    open: 1,
    grand: true,
    menu: true,
    undo: 100,
    status: true,
    theme: { ...roboto(), rowHeight: 32 },
  });
  page.button('Undo', () => grid.undo());
  page.button('Redo', () => grid.redo());
  page.button('Download for Excel', async () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await grid.excel({ sheet: 'Budget' }));
    a.download = 'budget.xlsx';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  return grid;
}
