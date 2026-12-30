/** A server that isn't one: it has 200,000 parcels, answers after a moment, and sends one block of rows at a time. */
import type { IServerSideGetRowsRequest } from '../src/index';

const N = 200_000;
export const CARRIERS = ['Blue Heron', 'Coastline', 'Northway', 'Parcel & Co', 'Quickstep', 'Tern'];
export const STATES = ['Delayed', 'Delivered', 'In transit', 'Packed'];
const CITIES = ['Bergen', 'Cebu', 'Galway', 'Hobart', 'Kobe', 'Leipzig', 'Manila', 'Nantes', 'Oslo', 'Porto', 'Quito', 'Turku'];
const at = (i: number, k: number, n: number) => ((Math.imul(i + 1, k) >>> 7) % n);

const COLUMNS: Record<string, (i: number) => string | number> = {
  id: (i) => `P${String(i + 1).padStart(6, '0')}`,
  carrier: (i) => CARRIERS[at(i, 2654435761, 6)],
  city: (i) => CITIES[at(i, 1597334677, 12)],
  state: (i) => STATES[at(i, 3812015801, 4)],
  kilos: (i) => 1 + at(i, 958689277, 300) / 10,
  cost: (i) => 5 + at(i, 2246822519, 9000) / 100,
};
const row = (i: number) => Object.fromEntries(Object.entries(COLUMNS).map(([k, f]) => [k, f(i)]));

/** What a database would do with the request. */
export function query(q: IServerSideGetRowsRequest): { rows: any[]; count: number } {
  const groups = q.rowGroupCols.map((c) => COLUMNS[c.id]);
  const model = Object.entries((q.filterModel ?? {}) as Record<string, any>);
  let hits: number[] = [];
  for (let i = 0; i < N; i++) {
    if (!q.groupKeys.every((k, g) => groups[g](i) === k)) continue;
    if (!model.every(([id, f]) => (f.filterType === 'set' ? f.values.includes(COLUMNS[id](i)) : String(COLUMNS[id](i)).toLowerCase().includes(String(f.filter ?? '').toLowerCase())))) continue;
    hits.push(i);
  }
  const level = q.groupKeys.length;
  const [sort] = q.sortModel.filter((s) => level === groups.length || s.colId === q.rowGroupCols[level].id || s.colId === 'kilos' || s.colId === 'cost');
  const way = sort?.sort === 'desc' ? -1 : 1;
  const order = (a: any, b: any) => (a < b ? -way : a > b ? way : 0);
  if (level < groups.length) {
    const field = q.rowGroupCols[level].id;
    const totals = new Map<string | number, any>();
    for (const i of hits) {
      const key = groups[level](i);
      let t = totals.get(key);
      if (t === undefined) totals.set(key, (t = { [field]: key, parcels: 0, kilos: 0, cost: 0 }));
      t.parcels++; t.kilos += COLUMNS.kilos(i) as number; t.cost += COLUMNS.cost(i) as number;
    }
    const rows = [...totals.values()].sort((a, b) => order(a[sort?.colId ?? field], b[sort?.colId ?? field]));
    return { rows: rows.slice(q.startRow, q.endRow), count: rows.length };
  }
  if (sort) { const by = COLUMNS[sort.colId]; const keys = new Map(hits.map((i) => [i, by(i)])); hits = hits.sort((a, b) => order(keys.get(a), keys.get(b)) || a - b); }
  return { rows: hits.slice(q.startRow, q.endRow).map(row), count: hits.length };
}
