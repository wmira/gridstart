/** Random edits, sorts, filters and groupings, compared with doing it all from scratch. SEED=n tries others. */
import { Core, type Frame, type State, type Total } from '../src/core';

let seed = Number(process.env.SEED ?? 1) * 7919;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296), pick = (n: number) => Math.floor(rnd() * n);
const columns = [
  { name: 'id', kind: 'text' as const }, { name: 'kind', kind: 'text' as const }, { name: 'desk', kind: 'text' as const },
  { name: 'price', kind: 'number' as const }, { name: 'size', kind: 'number' as const }, { name: 'note', kind: 'number' as const },
];
const totals: Record<string, Total> = { price: 'sum', size: 'max' };
type Row = { id: string; kind: string | null; desk: string | null; price: number | null; size: number | null; note: number | null; at: number };
const num = () => (rnd() < 0.05 ? null : pick(40)), text = (n: number) => (rnd() < 0.05 ? null : `T${pick(n)}`);
const order = (a: any, b: any) => (a === b ? 0 : a === null ? -1 : b === null ? 1 : a < b ? -1 : 1);

let checks = 0;
for (let run = 0; run < 60; run++) {
  const core = new Core(columns, 'id'), rows = new Map<string, Row>();
  let next = 0, born = 0, state: Pick<State, 'sort' | 'group' | 'filter'> = { sort: [], group: [], filter: {} };
  const make = (id: string): Row => ({ id, kind: text(4), desk: text(5), price: num(), size: num(), note: num(), at: born++ });
  const first = Array.from({ length: pick(200) }, () => make(`R${next++}`));
  for (const r of first) rows.set(r.id, r);
  if (first.length > 0) core.put(Object.fromEntries(columns.map((c) => [c.name, first.map((r) => (r as any)[c.name])])));
  core.set({ open: 9, totals });
  for (let k = 0; k < 60; k++) {
    // edits, some to rows that are not there yet
    const keys: string[] = [], at: number[] = [], where: number[] = [], numbers: number[] = [], texts: (string | null)[] = [];
    for (let n = pick(12); n > 0; n--) {
      const id = rnd() < 0.15 ? `R${next++}` : `R${pick(Math.max(1, next))}`;
      if (!rows.has(id)) rows.set(id, { id, kind: null, desk: null, price: null, size: null, note: null, at: born++ });
      const i = keys.push(id) - 1;
      for (const c of [1, 2, 3, 4, 5]) if (rnd() < 0.4) {
        const v: any = c < 3 ? text(5) : num();
        (rows.get(id) as any)[columns[c].name] = v;
        at.push(i); where.push(c); numbers.push(c < 3 ? NaN : v ?? NaN); texts.push(c < 3 ? v : null);
      }
    }
    core.change({ keys, rows: Uint32Array.from(at), columns: Uint16Array.from(where), numbers: Float64Array.from(numbers), texts });
    if (rnd() < 0.3) { const gone = [...rows.keys()].filter(() => rnd() < 0.05); core.remove(gone); for (const id of gone) rows.delete(id); }
    if (rnd() < 0.2) {
      const news: Partial<State> = {};
      if (rnd() < 0.5) news.sort = [[], ['price'], ['-size', 'desk'], ['-kind'], ['note', '-price']][pick(5)];
      if (rnd() < 0.4) news.group = [[], ['kind'], ['desk', 'kind']][pick(3)];
      if (rnd() < 0.5) news.filter = [{}, { price: { min: 10, max: 30 } }, { kind: { has: ['T1', 'T2'] } }, { desk: { contains: 't3' }, size: { min: 5 } }][pick(4)];
      state = { ...state, ...news };
      core.set(news);
    }
    // from scratch
    const { filter, group, sort } = state;
    const seen = [...rows.values()].filter((r: any) => Object.entries(filter).every(([c, t]) => {
      const v = r[c];
      if (t.has) return t.has.includes(v);
      if (t.contains) return v !== null && v.toLowerCase().includes(t.contains);
      return v !== null && v >= (t.min ?? -Infinity) && v <= (t.max ?? Infinity);
    }));
    const by = (a: any, b: any) => { for (const s of sort) { const down = s[0] === '-', c = down ? s.slice(1) : s, d = order(a[c], b[c]); if (d) return down ? -d : d; } return a.at - b.at; };
    const lines: string[] = [], frame = core.look({ first: 0, count: 1e6, columns: [0, 1, 2, 3, 4, 5] });
    const shown = (f: Frame, i: number) => { const g = f.groups[i], n = (c: number) => (Number.isNaN(f.numbers[i * 6 + c]) ? null : f.numbers[i * 6 + c]);
      return g ? `${g.level}:${g.key}:${g.size}:${n(3)}:${n(4)}` : [f.texts[0][i], f.texts[1][i], f.texts[2][i], n(3), n(4), n(5)].join(); };
    const plain = (r: Row) => [r.id, r.kind, r.desk, r.price, r.size, r.note].join();
    const total = (rs: Row[]) => { const p = rs.flatMap((r) => r.price ?? []), s = rs.flatMap((r) => r.size ?? []); return `${rs.length}:${p.length ? p.reduce((a, b) => a + b) : null}:${s.length ? Math.max(...s) : null}`; };
    const walk = (rs: Row[], level: number) => {
      if (level === group.length) { for (const r of rs.sort(by)) lines.push(plain(r)); return; }
      const parts = Map.groupBy(rs, (r: any) => r[group[level]] ?? '');
      for (const [key, part] of parts) { lines.push(`${level}:${key}:${total(part)}`); walk(part, level + 1); }
    };
    walk(seen, 0);
    const got = Array.from(frame.lines, (_, i) => shown(frame, i));
    // the order of groups is the engine's own matter, and tested with it: here each has to be there with its totals and its rows in order
    const blocks = (xs: string[]) => { if (group.length === 0) return xs; const out: string[] = []; let path: string[] = [], n = 0; for (const x of xs) { const m = /^(\d):([^:]*):/.exec(x); if (m) { path = [...path.slice(0, Number(m[1])), m[2]]; n = 0; out.push(`${path}|${x}`); } else out.push(`${path}|${String(n++).padStart(6, '0')}|${x}`); } return out.sort(); };
    const a = blocks(got), b = blocks(lines);
    if (frame.total !== lines.length || a.join('\n') !== b.join('\n')) {
      const i = b.findIndex((x, j) => x !== a[j]);
      console.log(`FAILED run ${run} step ${k}`, state, `${frame.total} lines, not ${lines.length}`, { got: a[i], should: b[i] });
      process.exit(1);
    }
    // a part of it is the same as that part of all
    const from = pick(lines.length + 1), some = core.look({ first: from, count: 10, columns: [0, 1, 2, 3, 4, 5] });
    Array.from(some.lines).forEach((_, i) => { if (shown(some, i) !== got[some.first + i]) { console.log(`FAILED window, run ${run} step ${k}`); process.exit(1); } });
    checks++;
  }
}
console.log(`gridnext core: ${checks} states ok`);
