import { createGrid } from 'gridnext';
import type { Page } from '../examples/page';
import { roboto } from './look';

interface Item { id: string; part: string; fits: string; count: number; price: number }

const PARTS: [string, string, number][] = [['Brake pads', 'Disc', 18.5], ['Chain, 12 speed', 'Road', 42], ['Bottom bracket', 'Gravel', 36.9], ['Tubeless valve', 'All', 6.4], ['Bar tape', 'Road', 21], ['Derailleur hanger', 'Mountain', 14.2], ['Spoke, 292 mm', 'All', 0.9], ['Cassette 11–34', 'Road', 88]];
const SHOPS = [['Spindle & Son', 'Utrecht'], ['Halvorsen Sykkel', 'Bergen'], ['Cadence Works', 'Leeds'], ['Officina Neri', 'Turin'], ['Second Gear', 'Portland'], ['Tatami Cycles', 'Osaka']];
const euros = (v: number) => v.toLocaleString('en', { style: 'currency', currency: 'EUR' });

const items = new Map<string, Item[]>();
const orders = Array.from({ length: 240 }, (_, i) => {
  const id = `No. ${4100 + i}`, [workshop, city] = SHOPS[(i * 5) % 6];
  const parts = Array.from({ length: 2 + (i * 7) % 5 }, (_, k): Item => { const [part, fits, price] = PARTS[(i + k * 3) % 8]; return { id: String(k), part, fits, price, count: 1 + ((i + k) * 11) % 24 }; });
  items.set(id, parts);
  return { id, workshop, city, ordered: Date.UTC(2026, 11, 28 - (i % 90)), total: parts.reduce((sum, x) => sum + x.count * x.price, 0) };
});

export function start(host: HTMLElement, _page: Page) {
  const grid = createGrid(host, {
    key: 'id',
    data: orders,
    columns: {
      id: { title: 'Order', flex: 1, min: 100 },
      workshop: { title: 'Workshop', flex: 1, min: 160 },
      city: { title: 'City', flex: 1, min: 100 },
      ordered: { type: 'date', title: 'Ordered', flex: 1, min: 110 },
      total: { type: 'number', title: 'Total', flex: 1, min: 110, format: euros },
    },
    sort: '-ordered',
    theme: { ...roboto(), rowHeight: 34 },
    page: { size: 50, at: 0 },
    status: true,
    menu: true,
    detail: {
      height: 238,
      fill(el, key) {
        const box = document.createElement('div');
        box.className = 'order';
        el.append(box);
        const inner = createGrid(box, { key: 'id', theme: roboto(), data: items.get(key)!, columns: { id: { hidden: true }, part: { title: 'Part', flex: 2, min: 130 }, fits: { title: 'Fits', flex: 1 }, count: { type: 'number', title: 'Count', flex: 1, min: 70 }, price: { type: 'number', title: 'Price', flex: 1, min: 80, format: euros } } });
        return () => inner.destroy();
      },
    },
  });
  grid.detail(orders[0].id, true);
  return grid;
}
