import { createGrid, type Column } from 'gridnext';
import type { Page } from '../examples/page';
import { roboto } from './look';

const LEVELS = 400, VENUES = ['All venues', 'Alpha', 'Brava', 'Coral'];
const whole = new Intl.NumberFormat('en');

/** The number with a bar behind it. It is called again whenever the value changes. */
const depth = (side: 'bid' | 'ask', most: number) => (el: HTMLElement, value: number | null) => {
  const size = value ?? 0, part = `${Math.min(100, (size / most) * 100)}%`;
  el.textContent = size === 0 ? '' : whole.format(size);
  el.style.background = side === 'bid' ? `linear-gradient(270deg, #cfe8da ${part}, #0000 0)` : `linear-gradient(90deg, #f6d3d1 ${part}, #0000 0)`;
};

export function start(host: HTMLElement, page: Page) {
  let middle = LEVELS / 2;
  /** More orders are close to the middle than far from it. */
  const size = (i: number) => Math.round((200 + Math.random() * 1800) * (0.35 + 0.65 * Math.exp(-Math.abs(i - middle) / 25)));
  // the highest price comes first: above the middle is what is asked for, below it what is bid
  const sizes = Array.from({ length: LEVELS }, (_, i) => [0, size(i), size(i), size(i)]);
  const row = (i: number) => {
    const [, ...at] = sizes[i], all = [at[0] + at[1] + at[2], ...at], asks = i < middle;
    return { id: String(i), price: 104 - i * 0.02, best: i === middle || i === middle - 1, ...Object.fromEntries(all.flatMap((n, v) => [[`bid${v}`, asks ? null : n], [`ask${v}`, asks ? n : null]])) };
  };
  const side = (name: 'bid' | 'ask', v: number): Column => ({ type: 'number', title: name === 'bid' ? 'Bid' : 'Ask', under: VENUES[v], flex: v === 0 ? 3 : 2, min: v === 0 ? 150 : 105, sort: false, cell: depth(name, v === 0 ? 6000 : 2000) });

  const grid = createGrid(host, {
    key: 'id',
    data: Array.from({ length: LEVELS }, (_, i) => row(i)),
    columns: {
      id: { hidden: true }, best: { type: 'bool', hidden: true },
      price: { type: 'number', title: 'Price', width: 96, pin: 'left', sort: false, format: (v) => v.toFixed(2) },
      ...Object.fromEntries(VENUES.flatMap((_, v) => [[`bid${v}`, side('bid', v)], [`ask${v}`, side('ask', v)]])),
    },
    row: { uses: ['best'], back: (get) => (get('best') ? '#fdf3d6' : undefined) },
    theme: { ...roboto(), rowHeight: 24 },
  });
  // a line goes to the top, so this many stay above the middle
  const centre = () => grid.scrollTo(middle - 12);

  let since = 0;
  page.pace('Order changes per second', (n) => {
    const changed = new Set<number>();
    for (let k = 0; k < n; k++) {
      const i = Math.max(0, Math.min(LEVELS - 1, middle + Math.round((Math.random() - Math.random()) * 40)));
      sizes[i][1 + (k % 3)] = size(i);
      changed.add(i);
    }
    // the price goes up or down a step every now and then
    if (performance.now() - since > 700) {
      since = performance.now();
      const was = middle;
      middle = Math.max(100, Math.min(300, middle + (Math.random() < 0.5 ? -1 : 1)));
      for (const i of [was - 1, was, middle - 1, middle]) changed.add(i);
    }
    grid.update(Array.from(changed, row));
  });
  page.button('Back to the middle', centre);
  centre();
  return grid;
}
