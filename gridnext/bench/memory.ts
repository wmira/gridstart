/** What bench/memory.mjs weighs: rows as objects with gridstart on them, or gridnext's data and engine as they are in its worker. */
import * as gridstart from '../../src/index';
import { Core } from '../src/core';

let seed = 7;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const kept: any[] = [];
Object.assign(globalThis, { ready: true, weigh: {
  rows(n: number, cols: number) { const names = Array.from({ length: cols - 2 }, (_, i) => `n${i}`); kept.push(Array.from({ length: n }, (_, r) => { const o: any = { id: `S${r}`, sector: `Sector ${r % 11}` }; for (const c of names) o[c] = rnd() * 1000; return o; })); },
  async gridstart() {
    kept.push(gridstart.createGrid(document.getElementById('grid')!, { rowData: kept[0], getRowId: (p: any) => p.data.id, columnDefs: Object.keys(kept[0][0]).map((field) => ({ field, ...(field === 'n0' ? { sort: 'desc' } : {}) })) as any }));
    await new Promise((ok) => setTimeout(ok, 500));
  },
  gridnext(n: number, cols: number) {
    const names = Array.from({ length: cols - 2 }, (_, i) => `n${i}`);
    const core = new Core([{ name: 'id', kind: 'text' }, { name: 'sector', kind: 'text' }, ...names.map((name) => ({ name, kind: 'number' as const }))], 'id');
    const lists: Record<string, any> = { id: Array.from({ length: n }, (_, r) => `S${r}`), sector: Array.from({ length: n }, (_, r) => `Sector ${r % 11}`) };
    for (const c of names) lists[c] = Float64Array.from({ length: n }, () => rnd() * 1000);
    core.put(lists);
    core.set({ sort: ['-n0'] });
    core.look({ first: 0, count: 100, columns: [0, 1, 2] });
    kept.push(core);
  },
} });
