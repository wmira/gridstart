/** What bench/memory.mjs weighs: rows as objects, with AG Grid Community or gridstart on them, or gridnext with the same values. */
import * as gridstart from '../../src/index';
import { createGrid } from '../src/index';

let seed = 7;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const kept: any[] = [], host = document.getElementById('grid')!, later = () => new Promise((ok) => setTimeout(ok, 500));
const names = (cols: number) => Array.from({ length: cols - 2 }, (_, i) => `n${i}`);
const onRows = (lib: any) => async () => {
  kept.push(lib.createGrid(host, { rowData: kept[0], getRowId: (p: any) => p.data.id, columnDefs: Object.keys(kept[0][0]).map((field) => ({ field, ...(field === 'n0' ? { sort: 'desc' } : {}) })) }));
  await later();
};
Object.assign(globalThis, { ready: true, weigh: {
  rows(n: number, cols: number) { kept.push(Array.from({ length: n }, (_, r) => { const o: any = { id: `S${r}`, sector: `Sector ${r % 11}` }; for (const c of names(cols)) o[c] = rnd() * 1000; return o; })); },
  ag: onRows((globalThis as any).agGrid),
  gridstart: onRows(gridstart),
  async gridnext(n: number, cols: number) {
    const data: Record<string, any> = { id: Array.from({ length: n }, (_, r) => `S${r}`), sector: Array.from({ length: n }, (_, r) => `Sector ${r % 11}`) };
    for (const c of names(cols)) data[c] = Float64Array.from({ length: n }, () => rnd() * 1000);
    const grid = createGrid(host, { key: 'id', columns: { id: 'text', sector: 'text', ...Object.fromEntries(names(cols).map((c) => [c, 'number' as const])) }, data, sort: '-n0', worker: '/worker.js' });
    kept.push(grid);
    await grid.settled();
    await later();
  },
  /** How many rows each has on screen, to see that they are there. */
  shown: () => host.querySelectorAll('[role=row]').length,
} });
