import { createGrid, type ColDef, type GridOptions, type ICellRendererParams } from 'gridstart';
import type { Page } from './page';

/** A price with what is bid and asked for at it: together, and at each of three venues. */
interface Level { id: string; price: number; bid: number[]; ask: number[] }

const LEVELS = 400, VENUES = ['All venues', 'Alpha', 'Brava', 'Coral'];
const whole = new Intl.NumberFormat('en');

/** Draws the number with a bar behind it. It is made once per cell and told of every change after that. */
class Depth {
  private readonly el = document.createElement('div');
  private readonly bar = document.createElement('i');
  private readonly text = document.createElement('span');
  private most = 1;
  init(p: ICellRendererParams & { most: number; side: string }): void {
    this.el.className = `depth ${p.side}`;
    this.el.append(this.bar, this.text);
    this.most = p.most;
    this.refresh(p);
  }
  getGui(): HTMLElement { return this.el; }
  refresh(p: ICellRendererParams): boolean {
    const size = p.value ?? 0;
    this.bar.style.transform = `scaleX(${Math.min(1, size / this.most)})`;
    this.text.textContent = size === 0 ? '' : whole.format(size);
    return true;
  }
}

export function start(host: HTMLElement, page: Page) {
  let middle = LEVELS / 2;
  /** More orders are close to the middle than far from it. */
  const size = (i: number) => Math.round((200 + Math.random() * 1800) * (0.35 + 0.65 * Math.exp(-Math.abs(i - middle) / 25)));
  const sum = (xs: number[]) => { xs[0] = xs[1] + xs[2] + xs[3]; return xs; };
  // the highest price comes first: above the middle is what is asked for, below it what is bid
  const book: Level[] = Array.from({ length: LEVELS }, (_, i) => {
    const sizes = sum([0, size(i), size(i), size(i)]), none = [0, 0, 0, 0];
    return { id: String(i), price: 104 - i * 0.02, bid: i >= middle ? sizes : none, ask: i < middle ? sizes : none };
  });

  const side = (name: 'bid' | 'ask', venue: number): ColDef<Level> => ({
    colId: `${name}${venue}`, headerName: name === 'bid' ? 'Bid' : 'Ask', flex: venue === 0 ? 3 : 2, minWidth: venue === 0 ? 150 : 105, type: name === 'bid' ? 'rightAligned' : undefined,
    valueGetter: (p) => p.data?.[name][venue], cellRenderer: Depth, cellRendererParams: { side: name, most: venue === 0 ? 6000 : 2000 },
  });
  const options: GridOptions<Level> = {
    rowData: book,
    getRowId: (p) => p.data.id,
    rowHeight: 24,
    defaultColDef: { sortable: false, resizable: true },
    columnDefs: [
      { field: 'price', width: 96, pinned: 'left', type: 'rightAligned', valueFormatter: (p) => p.value.toFixed(2) },
      ...VENUES.map((headerName, v) => ({ headerName, children: [side('bid', v), side('ask', v)] })),
    ],
    rowClassRules: { 'best-ask': (p) => p.data!.ask[0] > 0 && Number(p.data!.id) === middle - 1, 'best-bid': (p) => p.data!.bid[0] > 0 && Number(p.data!.id) === middle },
  };
  const api = createGrid(host, options);
  const centre = () => api.ensureIndexVisible(middle, 'middle');

  let since = 0;
  page.pace('Order changes per second', (n) => {
    const changed = new Set<number>();
    const place = (i: number, venue: number) => {
      const l = book[i], asks = i < middle, now = [...(asks ? l.ask : l.bid)];
      now[venue] = size(i);
      book[i] = { ...l, bid: asks ? [0, 0, 0, 0] : sum(now), ask: asks ? sum(now) : [0, 0, 0, 0] };
      changed.add(i);
    };
    for (let k = 0; k < n; k++) place(Math.max(0, Math.min(LEVELS - 1, middle + Math.round((Math.random() - Math.random()) * 40))), 1 + k % 3);
    // the price goes up or down a step every now and then
    if (performance.now() - since > 700) {
      since = performance.now();
      const was = middle;
      middle = Math.max(100, Math.min(300, middle + (Math.random() < 0.5 ? -1 : 1)));
      for (let i = Math.min(was, middle) - 1; i <= Math.max(was, middle); i++) for (const v of [1, 2, 3]) place(i, v);
    }
    api.applyTransactionAsync({ update: Array.from(changed, (i) => book[i]) });
  });
  page.button('Back to the middle', centre);
  setTimeout(() => { if (!api.isDestroyed()) centre(); });
  return api;
}
