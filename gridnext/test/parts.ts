/** The page that test/parts.mjs goes through the features of the page on. ?on= picks which grid, and &body= what its cells are. */
import { createGrid, remote, type Edited, type Grid, type Options, type Query } from '../src/index';

const N = 2000, SECTORS = ['Energy', 'Banks', 'Tech', 'Health'], COUNTRIES = ['Norway', 'Chile', 'Japan'];
const rows = Array.from({ length: N }, (_, i) => ({
  id: `R${i}`, name: `Company ${i}`, sector: SECTORS[i % 4], country: COUNTRIES[i % 3], price: (i * 37) % 500, size: i % 50, since: Date.UTC(2020, i % 12, 1 + (i % 28)), active: i % 5 !== 0,
  note: i % 10 ? '' : 'Pays its dividends in spring and in autumn, as it has for a long time',
}));
const edits: Edited[] = [], heard: string[] = [], queries: Query[] = [];
const columns: Options['columns'] = {
  id: { type: 'text', title: 'ID', pin: 'left', width: 70 },
  name: { edit: true, title: 'Company', width: 150 },
  sector: { edit: true, choices: SECTORS, title: 'Sector', under: 'Where' },
  country: { title: 'Country', under: 'Where', when: 'open' },
  price: { type: 'number', edit: true, title: 'Price', under: 'Numbers', format: (v) => v.toFixed(2), total: 'avg', flash: true, spread: 'ratio', back: (v) => (v > 480 ? '#ffe3a3' : undefined), check: (v) => (v < 0 ? 'A price is never below 0' : undefined) },
  size: { type: 'number', edit: true, title: 'Size', under: 'Numbers', total: 'sum', width: 90, spread: 'ratio' },
  since: { type: 'date', edit: true, title: 'Since', width: 110 },
  active: { type: 'bool', edit: true, title: 'Active', width: 80 },
  note: { edit: true, long: true, title: 'Note', width: 160 },
};
const kinds: Record<string, () => Partial<Options>> = {
  flat: () => ({ filterRow: true, status: true, bar: true, select: 'many', hold: false, undo: 20, top: [{ id: 'Top', name: 'Pinned above', price: 1 }], bottom: [{ id: 'Low', name: 'Pinned below', price: 2 }] }),
  groups: () => ({ group: ['sector', 'country'], open: 1, grand: true, select: 'many', side: true, bar: true, status: true }),
  pivot: () => ({ group: ['sector'], pivot: ['country'], totals: { price: 'avg', size: 'sum' }, open: 1, side: true }),
  drag: () => ({ drag: true, select: 'many', detail: { height: 100, fill(el, key) { el.textContent = `All about ${key}`; heard.push(`open ${key}`); return () => heard.push(`close ${key}`); } } }),
  tree: () => ({ tree: 'boss', label: 'name', open: 9, drag: true, columns: { ...columns, boss: { hidden: true } }, data: rows.slice(0, 40).map((r, i) => ({ ...r, boss: i === 0 ? null : `R${Math.floor((i - 1) / 3)}` })) }),
  pages: () => ({ page: { size: 20, at: 0 }, theme: 'dark' }),
  remote: () => ({ data: undefined, status: true, select: 'many', group: ['sector'], worker: remote({ block: 50, load: async (q) => {
    queries.push(q);
    await new Promise((ok) => setTimeout(ok, 20));
    let some: any[] = rows.filter((r: any) => q.path.every((v, i) => r[q.group[i]] === v));
    const { by } = q;
    let sizes: number[] | undefined;
    if (by !== null) { const all = Map.groupBy(some, (r) => r[by]); some = [...all].map(([v, rs]) => ({ [by]: v, size: rs.reduce((n, r) => n + r.size, 0) })); sizes = [...all.values()].map((rs) => rs.length); }
    for (const s of q.sort) { const down = s.startsWith('-') ? -1 : 1, name = s.replace(/^-/, ''); some = some.slice().sort((a, b) => (a[name] < b[name] ? -down : a[name] > b[name] ? down : 0)); }
    return { rows: some.slice(q.first, q.first + q.count).map((r) => ({ ...r })), sizes, total: some.length };
  } }) }),
};
const asked = new URLSearchParams(location.search), kind = asked.get('on') ?? 'flat';
const grid: Grid = createGrid(document.getElementById('grid')!, {
  key: 'id', columns, data: rows, worker: '/worker.js', body: asked.get('body') === 'canvas' ? 'canvas' : 'html',
  edited(e) { edits.push(e); }, changed() { heard.push('changed'); }, picked(n) { heard.push(`picked ${n}`); }, failed(x) { heard.push(`failed ${x}`); },
  ...kinds[kind](),
});
Object.assign(globalThis, { ready: true, grid, edits, heard, queries });
