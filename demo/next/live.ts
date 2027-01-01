import { COMPACT, createGrid, type ThemeChoice } from 'gridnext';
import type { Page } from '../examples/page';
import { changes, contracts } from '../market';
import { follow } from './near';
import { roboto } from './look';

const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
const upOrDown = (v: number) => (v > 0 ? '#2f9461' : v < 0 ? '#d9484c' : undefined);
const LOOKS: Record<string, ThemeChoice> = { light: roboto(), dark: ['dark', roboto()], compact: [COMPACT, roboto(12)] };

export function start(host: HTMLElement, page: Page) {
  const near = follow();
  const grid = createGrid(host, {
    key: 'id',
    theme: roboto(),
    drawn: near.drawn,
    data: contracts(),
    columns: {
      id: { title: 'Contract', width: 200, pin: 'left' },
      sector: { title: 'Sector' },
      desk: { title: 'Desk' },
      last: { type: 'number', title: 'Last', format: (v) => v.toFixed(2), flash: true },
      change: { type: 'number', title: 'Change', total: 'avg', format: (v) => `${v.toFixed(2)}%`, color: upOrDown },
      pnl: { type: 'number', title: 'Profit', width: 140, total: 'sum', format: (v) => whole.format(v), color: upOrDown },
      position: { type: 'number', title: 'Position', total: 'sum', format: (v) => whole.format(v) },
      volume: { type: 'number', title: 'Volume', width: 130, total: 'sum', format: (v) => whole.format(v) },
      type: { title: 'Type' },
      expiry: { title: 'Expiry' },
      strike: { type: 'number', title: 'Strike' },
    },
    sort: '-pnl',
    select: 'many',
    filterRow: true,
    menu: true,
    side: page.wide,
    status: true,
  });

  // half of the changes are to be seen wherever you scroll
  page.pace('Price changes per second', (n) => grid.update(changes(n, near.of(grid))));
  page.choice('Group by', [['', 'Nothing'], ['sector', 'Sector'], ['sector,desk', 'Sector, then desk']], '', (value) => grid.set({ group: value.split(',').filter(Boolean) }));
  page.choice('Look', [['light', 'Light'], ['dark', 'Dark'], ['compact', 'Compact']], 'light', (value) => grid.theme(LOOKS[value]));
  return grid;
}
