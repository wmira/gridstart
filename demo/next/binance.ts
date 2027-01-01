import { createGrid, type Column } from 'gridnext';
import { follow, type Pair } from '../binance';
import type { Page } from '../examples/page';
import { roboto } from './look';

const short = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1, minimumFractionDigits: 1 });
const amount = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 4 });
const upOrDown = (v: number) => (v > 0 ? '#1f7a4d' : v < 0 ? '#bb1f25' : undefined);

export function start(host: HTMLElement, page: Page) {
  // each pair has its own number of decimals, so the page fills the cells with prices
  const price = (title: string, more: Column = {}): Column => ({ type: 'number', title, cell: (el, v, key) => { el.textContent = v === null ? '' : v.toFixed(feed.pairs.get(key)?.digits ?? 2); }, ...more });
  const last: Column['cell'] = (el, v, key) => {
    const pair = feed.pairs.get(key);
    el.textContent = v === null ? '' : v.toFixed(pair?.digits ?? 2);
    el.style.color = upOrDown(pair?.tick ?? 0) ?? '';
  };
  const grid = createGrid(host, {
    key: 'id',
    columns: {
      id: { hidden: true },
      name: { title: 'Pair', width: 150, pin: 'left' },
      last: price('Last', { cell: last, flash: true }),
      change: { type: 'number', title: '24h change', total: 'avg', format: (v) => `${v.toFixed(2)}%`, color: upOrDown },
      bid: price('Bid', { flash: true }),
      ask: price('Ask', { flash: true }),
      spread: { type: 'number', title: 'Spread', width: 100, format: (v) => `${v.toFixed(3)}%` },
      size: { type: 'number', title: 'Last amount', format: (v) => amount.format(v) },
      at: { type: 'date', title: 'Last trade', filter: false, cell: (el, v) => { el.textContent = v === null ? 'earlier' : new Date(v).toLocaleTimeString(); } },
      low: price('24h low'),
      high: price('24h high'),
      volume: { type: 'number', title: '24h volume', width: 150, total: 'sum', format: (v) => `$${short.format(v)}` },
      quote: { title: 'Quote' },
    },
    groups: { title: 'Quote currency', width: 160, pin: 'left' },
    sort: '-volume',
    filterRow: true,
    menu: true,
    status: true,
    empty: 'No pairs',
    theme: { ...roboto(), rowHeight: 30 },
  });

  const row = (p: Pair) => ({ id: p.id, name: p.name, last: p.last, change: p.change, bid: p.bid, ask: p.ask, spread: p.ask > 0 ? ((p.ask - p.bid) / p.ask) * 100 : null, size: p.size, at: p.at, low: p.low, high: p.high, volume: p.volume, quote: p.quote });
  let there: string[] = [], frame = 0;
  /** What changed since the last frame. It goes to the worker as one update. */
  const news = new Map<string, Pair>();
  const flush = () => { frame = 0; grid.update(Array.from(news.values(), row)); news.clear(); };
  const feed = follow({
    all(pairs) {
      const now = new Set(pairs.map((p) => p.id));
      news.clear();
      grid.remove(there.filter((id) => !now.has(id)));
      grid.update(pairs.map(row));
      there = [...now];
    },
    one(pair) { news.set(pair.id, pair); frame ||= requestAnimationFrame(flush); },
    say: page.note,
  }, 'gridnext');

  page.choice('Group by', [['', 'Nothing'], ['quote', 'Quote currency']], '', (value) => grid.set({ group: value ? [value] : [] }));
  let held = false;
  const pause = page.button('Hold still', () => {
    feed.hold((held = !held));
    pause.textContent = held ? 'Go on' : 'Hold still';
  });
  return { destroy() { feed.end(); cancelAnimationFrame(frame); grid.destroy(); } };
}
