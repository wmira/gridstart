/** The page that test/page.mjs clicks and types in. */
import { createGrid, type Edited, type Grid } from '../src/index';

const N = 5000, rows = Array.from({ length: N }, (_, i) => ({ id: `R${i}`, name: `Name ${i}`, side: i % 3 ? 'Buy' : 'Sell', price: i * 2, size: i % 50, up: i % 7 }));
const edits: Edited[] = [], clicks: string[] = [];
let refuse = false, timer = 0;
const grid: Grid = createGrid(document.getElementById('grid')!, {
  key: 'id', data: rows, sort: 'price', worker: '/worker.js',
  columns: {
    id: { type: 'text', pinned: true, width: 90 },
    name: { type: 'text', edit: true },
    side: { type: 'text', edit: true, choices: ['Buy', 'Sell'] },
    price: { type: 'number', edit: true, format: (v) => v.toFixed(2), total: 'sum' },
    size: { type: 'number', edit: true, parse: (t) => (t.endsWith('k') ? Number(t.slice(0, -1)) * 1000 : Number(t)) },
    up: { type: 'number', cell(el, value, key) {
      const button = (el.firstChild as HTMLButtonElement | null) ?? el.appendChild(document.createElement('button'));
      button.textContent = `${key}: ${value}`;
      button.onclick = () => clicks.push(key);
    } },
    a: 'number', b: 'number', c: 'number', d: 'number', e: 'number',
  },
  edited(e) { edits.push(e); return !refuse; },
});
const ring = () => { const el = [...document.querySelectorAll<HTMLElement>('div')].find((d) => d.style.border.startsWith('2px solid') && d.style.display === 'block'); return el ? el.getBoundingClientRect() : null; };
Object.assign(globalThis, { ready: true, grid, edits, clicks, t: {
  refuse(on: boolean) { refuse = on; },
  /** Which cell the ring is around. */
  chosen() {
    const r = ring();
    if (!r) return null;
    for (let i = 0; i < N; i++) for (const c of ['id', 'name', 'side', 'price', 'size', 'up', 'a', 'e']) { const at = grid.cell(`R${i}`, c); if (at === null && c === 'id') break; if (at && Math.abs(at.rect.x - r.x) < 1 && Math.abs(at.rect.y - r.y) < 1) return `R${i} ${c}`; }
    return 'elsewhere';
  },
  /** Cells of the page that are not where they should be, or show something else than the data. */
  async wrong() {
    await grid.settled();
    const cells = [...document.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().x > -5000), keys = cells.map((b) => b.textContent!.split(':')[0]);
    const bad: string[] = [];
    // all at one moment: the next frame may have moved them
    cells.forEach((b, i) => {
      const at = grid.cell(keys[i], 'up'), box = b.parentElement!.getBoundingClientRect();
      if (at === null || Math.abs(at.rect.y - box.y) > 1 || Math.abs(at.rect.x - box.x) > 1) bad.push(`${b.textContent} at ${box.x},${box.y}`);
    });
    if (!timer) {
      const now = await grid.get(keys);
      cells.forEach((b, i) => { if (b.textContent !== `${keys[i]}: ${now[i]!.up}`) bad.push(`${b.textContent}, not ${now[i]!.up}`); });
    }
    return { cells: cells.length, bad };
  },
  tick(on: boolean) {
    clearInterval(timer);
    timer = on ? window.setInterval(() => grid.update(Array.from({ length: 200 }, () => ({ id: `R${Math.floor(Math.random() * N)}`, up: Math.floor(Math.random() * 100), price: Math.random() * 10000 }))), 10) : 0;
  },
} });
