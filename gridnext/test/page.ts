/** The page that test/page.mjs clicks and types in. */
import { COMPACT, createGrid, type Edited, type Grid } from '../src/index';

const N = 5000, rows = Array.from({ length: N }, (_, i) => ({ id: `R${i}`, name: `Name ${i}`, side: i % 3 ? 'Buy' : 'Sell', price: i * 2, size: i % 50, up: i % 7 }));
const edits: Edited[] = [], clicks: string[] = [];
let refuse = false, timer = 0;
const grid: Grid = createGrid(document.getElementById('grid')!, {
  key: 'id', data: rows, sort: 'price', worker: '/worker.js', body: location.search === '?body=canvas' ? 'canvas' : 'html',
  columns: {
    id: { type: 'text', pin: 'left', width: 90 },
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
const ring = () => { const el = document.querySelector<HTMLElement>('.gn-ring:not([hidden])'); return el ? el.getBoundingClientRect() : null; };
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
    const view = document.querySelector('.gn-layer')!.getBoundingClientRect(), low = view.top + document.querySelector('.gn-scroll')!.clientHeight;
    // those of which something can be seen: there may be one more row below, and one that someone is busy in is kept away
    const cells = [...document.querySelectorAll<HTMLElement>('.gn-cell button')].filter((b) => { const r = b.parentElement!.getBoundingClientRect(); return r.width > 0 && r.right > view.left && r.left < view.right && r.bottom > view.top && r.top < low; }), keys = cells.map((b) => b.textContent!.split(':')[0]);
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
  /** What is in the last column of a tree: the page fills those of rows without others in them, and the grid writes the rest. */
  async tree(body: 'html' | 'canvas') {
    const el = document.createElement('div'), written: string[] = [], pen = CanvasRenderingContext2D.prototype, { fillText } = pen;
    el.style.cssText = 'width:900px;height:200px';
    document.body.append(el);
    pen.fillText = function (text, ...at) { written.push(text); fillText.call(this, text, ...at); };
    const small = createGrid(el, { key: 'id', body, tree: 'up', open: 9, worker: '/worker.js', columns: { id: 'text', up: 'text', n: { type: 'number', cell: (at, _, key) => { at.textContent = `*${key}`; } } }, data: [{ id: 'a', up: null, n: 70 }, { id: 'b', up: 'a', n: 71 }, { id: 'c', up: 'a', n: 72 }] });
    await small.settled();
    pen.fillText = fillText;
    const got = [...(body === 'html' ? [...el.querySelectorAll('[data-column=n]')].map((c) => c.textContent!) : written.filter((x) => /^7\d$/.test(x))), ...[...el.querySelectorAll('.gn-cell')].map((c) => c.textContent!)];
    small.destroy();
    el.remove();
    return got.filter(Boolean);
  },
  /** How many pixels the text of a cell the page fills is off from that of the cell next to it, for each height of rows. */
  async level() {
    const off: number[] = [];
    for (const theme of [{ rowHeight: 24 }, {}, { rowHeight: 30 }, COMPACT]) {
      const el = document.createElement('div');
      el.style.cssText = 'width:900px;height:200px';
      document.body.append(el);
      const small = createGrid(el, { key: 'id', theme, worker: '/worker.js', columns: { id: 'text', n: { type: 'number', cell: (at, v) => { at.textContent = v; } } }, data: [{ id: 'a', n: 70 }] });
      await small.settled();
      const at = (column: string) => { const text = document.createRange(); text.selectNodeContents(document.createTreeWalker(el.querySelector(`[data-key=a] [data-column=${column}]`)!, NodeFilter.SHOW_TEXT).nextNode()!); return text.getBoundingClientRect().y; };
      off.push(at('n') - at('id'));
      small.destroy();
      el.remove();
    }
    return off;
  },
  tick(on: boolean) {
    clearInterval(timer);
    timer = on ? window.setInterval(() => grid.update(Array.from({ length: 200 }, () => ({ id: `R${Math.floor(Math.random() * N)}`, up: Math.floor(Math.random() * 100), price: Math.random() * 10000 }))), 10) : 0;
  },
} });
