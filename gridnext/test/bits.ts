/** Typed filters, tables on the clipboard, series, and rows from a make-believe server. SEED=n tries others. */
import { fromTable, goOn, toTable } from '../src/clip';
import type { Frame, Kind } from '../src/core';
import { readTest, writeTest } from '../src/filter';
import { remote, type Query } from '../src/remote';

let seed = Number(process.env.SEED ?? 1) * 32452843;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296), pick = (n: number) => Math.floor(rnd() * n);
let checks = 0;
const is = (what: string, got: any, should: any) => { if (JSON.stringify(got) !== JSON.stringify(should)) { console.log(`FAILED ${what}`, { got: JSON.stringify(got)?.slice(0, 700), should: JSON.stringify(should)?.slice(0, 700) }); process.exit(1); } checks++; };

const day = (y: number, m = 1, d = 1) => Date.UTC(y, m - 1, d);
for (const [text, kind, test] of [
  ['>5', 'number', { over: 5 }], ['>= 5', 'number', { min: 5 }], ['< -2.5', 'number', { under: -2.5 }], ['1,000', 'number', { min: 1000, max: 1000 }], ['5..10', 'number', { min: 5, max: 10 }], ['..10', 'number', { max: 10 }], ['5..', 'number', { min: 5 }],
  ['!3', 'number', { not: { min: 3, max: 3 } }], ['1 | >9', 'number', { any: [{ min: 1, max: 1 }, { over: 9 }] }], ['abc', 'number', undefined], ['', 'number', null], ['empty', 'number', { blank: true }], ['>', 'number', undefined],
  ['nor', 'text', { contains: 'nor' }], ['=Norway', 'text', { has: ['Norway'] }], ['!way', 'text', { not: { contains: 'way' } }], ['!=Norway', 'text', { not: { has: ['Norway'] } }], ['Nor*', 'text', { starts: 'Nor' }], ['*way', 'text', { ends: 'way' }], ['!empty', 'text', { blank: false }],
  ['2026', 'date', { min: day(2026), max: day(2027) - 1 }], ['2026-02', 'date', { min: day(2026, 2), max: day(2026, 3) - 1 }], ['>2026-02-03', 'date', { over: day(2026, 2, 4) - 1 }], ['2026-01..2026-03', 'date', { min: day(2026), max: day(2026, 4) - 1 }],
  ['yes', 'bool', { has: [true] }], ['!yes', 'bool', { has: [false] }], ['maybe', 'bool', undefined],
] as [string, Kind, any][]) {
  const got = readTest(text, kind);
  is(`"${text}" as ${kind}`, got ?? String(got), test ?? String(test));
  // what is written for a test has to be read as the same one
  if (got && kind !== 'date') is(`"${text}" there and back`, readTest(writeTest(got, kind)!, kind), got);
}

for (let run = 0; run < 400; run++) {
  const wide = 1 + pick(4), some = ['', 'a', 'b c', 'x\ty', '"', 'say "hi"', 'two\nlines', 'r\r\nn', ' ', '1.5'], by = pick(2) ? '\t' : ',';
  const table = Array.from({ length: 1 + pick(5) }, () => Array.from({ length: wide }, () => some[pick(some.length)]));
  // a last row of nothing looks like a line end
  if (table.at(-1)!.join('') === '') table.at(-1)![0] = 'z';
  is('a table there and back', fromTable(toTable(table, by), by), table);
}
is('what others write', fromTable('a\tb\nc\t"d ""e"""x\n'), [['a', 'b'], ['c', 'd "e"x']]);
is('a line', goOn([1, 3], 3), [5, 7, 9]);
is('one with a point', goOn([0.1, 0.2], 3), [0.3, 0.4, 0.5]);
is('one value', [goOn([4], 2), goOn([4], 2, true), goOn(['a', 'b'], 3)], [[4, 4], [5, 6], ['a', 'b', 'a']]);

// rows of a server, compared with the same worked out here
for (let run = 0; run < 25; run++) {
  type Row = { id: string; kind: string; desk: string; price: number };
  const rows: Row[] = Array.from({ length: pick(300) }, (_, i) => ({ id: `R${i}`, kind: `K${pick(5)}`, desk: `D${pick(3)}`, price: pick(1000) }));
  const known = pick(2) === 1, block = 5 + pick(30), names = ['id', 'kind', 'desk', 'price'];
  let group: string[] = [], sort: string[] = [], out = 0, fails = 0, told = 0, seen = 0;
  const sorted = (some: any[], by: string | null) => { const s = sort[0]; if (!s) return some; const name = s.replace(/^-/, ''), dir = s.startsWith('-') ? -1 : 1; return by === null || name === by || name === 'price' ? some.slice().sort((a, b) => (a[name] < b[name] ? -dir : a[name] > b[name] ? dir : 0)) : some; };
  const at = (path: any[]) => {
    let some: any[] = rows.filter((r: any) => path.every((v, i) => r[group[i]] === v));
    const by = group[path.length] ?? null, sizes = new Map<any, number>();
    if (by !== null) some = [...Map.groupBy(some, (r) => r[by])].map(([v, rs]) => { sizes.set(v, rs.length); return { [by]: v, price: rs.reduce((n, r) => n + r.price, 0) }; });
    some = sorted(some, by);
    return { some, by, sizes: by === null ? undefined : some.map((r) => sizes.get(r[by])!) };
  };
  const load = async (q: Query, signal: AbortSignal) => {
    out++;
    await new Promise((ok) => setTimeout(ok, pick(3)));
    out--;
    if (rnd() < 0.03) { if (!signal.aborted) fails++; throw new Error('the line is down'); }
    const { some, sizes } = at(q.path);
    return { rows: some.slice(q.first, q.first + q.count).map((r) => ({ ...r })), ...(known ? { total: some.length } : {}), sizes: sizes?.slice(q.first, q.first + q.count) };
  };
  const source = remote({ load, block, keep: 6 });
  let frame: Frame | null = null, asked = 0, sent = 0;
  source.onmessage = ({ data }) => { if ('frame' in data) { ({ frame, asked } = data); source.postMessage({ do: 'seen' }); } else if ('error' in data) told++; };
  const ask = (m: Parameters<typeof source.postMessage>[0]) => { sent++; source.postMessage(m); };
  ask({ do: 'start', key: 'id', columns: names.map((name) => ({ name, kind: name === 'price' ? 'number' : 'text' })) });
  ask({ do: 'set', state: { sort: [], group: [], filter: {}, open: 0, totals: {}, pivot: [], tree: null, label: null, having: {}, search: '', foot: null, grand: false, skipSingle: false, skipBlank: false, page: null, select: 'many' } });
  const open = new Set<string>();
  for (let k = 0; k < 12; k++) {
    let fresh = false;
    if (rnd() < 0.2) { const was = group.join(); fresh = true; group = [[], ['kind'], ['kind', 'desk']][pick(3)]; if (group.join() !== was) open.clear(); ask({ do: 'set', state: { group } }); }
    if (rnd() < 0.2) { fresh = true; sort = [['price'], ['-price'], []][pick(3)]; ask({ do: 'set', state: { sort } }); }
    const now = frame as Frame | null, heads = Object.keys(now?.groups ?? {}).map(Number);
    // what was set in this step makes others of them
    if (now && heads.length > 0 && !fresh && rnd() < 0.8) {
      const i = heads[pick(heads.length)], way = [now.groups[i].key];
      for (let p = now.parents![i]; p >= 0;) { const o = now.outer.find((x) => x.at === p), j = p - now.first; way.unshift(o ? o.group.key : now.groups[j].key); p = o ? o.parent : now.parents![j]; }
      if (!open.delete(way.join('/'))) open.add(way.join('/'));
      ask({ do: 'toggle', line: now.lines[i] });
    }
    const first = pick(60);
    // how much is above is only known once it was seen
    for (const [top, count] of fresh || !known || k === 0 ? [[0, 700], [first, 40]] : [[first, 40]]) for (let n = 0; n < 400; n++) {
      ask({ do: 'view', view: { first: top, count, columns: [0, 1, 2, 3] } });
      await new Promise((ok) => setTimeout(ok, 1));
      const f = frame as Frame | null;
      if (f && asked >= sent - 1 && out === 0 && ![...f.lines].some((l) => l >= 2 ** 29) && n > 2) break;
      if (told > seen) { seen = told; source.refresh(); }
      if (n === 399) is('everything arrives', f && [...f.lines], []);
    }
    const f = frame as unknown as Frame;
    const lines: string[] = [], walk = (path: any[]) => { const { some, by } = at(path); for (const r of some) { lines.push(by === null ? `${r.id} ${r.price}` : `${path.length} ${r[by]} ${r.price}`); if (by !== null && open.has([...path, r[by]].join('/'))) walk([...path, r[by]]); } };
    walk([]);
    const got = Array.from(f.lines, (_, i) => (f.groups[i] ? `${f.groups[i].level} ${f.groups[i].key} ` : `${f.keys[i]} `) + f.numbers[i * 4 + 3]);
    if (f.first === first) is(`run ${run}, step ${k}`, got.slice(0, 40), lines.slice(f.first, f.first + got.length).slice(0, 40));
  }
  source.terminate();
  is('failures are told', told, fails);
}
console.log(`gridnext bits: ${checks} checks ok`);
