/** Details, pages, selection, pivots, trees, searching and the rest of what the core does, each compared with a simple way to do it. SEED=n tries others. */
import { Core, pivotName, type ColumnSpec, type Frame, type State } from '../src/core';
import { isDetail, isFoot } from '../../src/engine';

let seed = Number(process.env.SEED ?? 1) * 15485863;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296), pick = (n: number) => Math.floor(rnd() * n);
let checks = 0;
const fail = (what: string, ...more: any[]): never => { console.log(`FAILED ${what}`, ...more); process.exit(1); };
const is = (what: string, got: any, should: any) => { if (JSON.stringify(got) !== JSON.stringify(should)) fail(what, { got: JSON.stringify(got)?.slice(0, 600), should: JSON.stringify(should)?.slice(0, 600) }); checks++; };
const all = { first: 0, count: 1e6 };
const specs: ColumnSpec[] = [{ name: 'id', kind: 'text' }, { name: 'kind', kind: 'text' }, { name: 'desk', kind: 'text' }, { name: 'price', kind: 'number' }, { name: 'day', kind: 'date' }, { name: 'live', kind: 'bool' }, { name: 'twice', kind: 'number', compute: 'twice' }];
const kit = {
  compute: { twice: (get: any) => (get('price') === null ? null : get('price') * 2) },
  compare: { length: (a: any, b: any) => String(a).length - String(b).length },
  totals: { span: (vs: any[]) => { const ns = vs.filter((v) => v !== null); return ns.length ? Math.max(...ns) - Math.min(...ns) : null; } },
  tests: { near: (v: any, by: any, get: any) => v !== null && Math.abs(v - by) < 5 && get('kind') !== null },
};
type Row = { id: string; kind: string | null; desk: string | null; price: number | null; day: number | null; live: boolean | null };
const make = (i: number): Row => ({ id: `R${i}`, kind: rnd() < 0.1 ? null : `K${pick(4)}`, desk: rnd() < 0.1 ? null : `Desk ${pick(6)}`, price: rnd() < 0.1 ? null : pick(50), day: pick(5) * 864e5, live: rnd() < 0.1 ? null : rnd() < 0.5 });
const filled = (rows: Row[], more: ColumnSpec[] = []) => {
  const core = new Core([...specs, ...more], 'id', kit);
  if (rows.length > 0) core.put(Object.fromEntries(Object.keys(rows[0]).map((k) => [k, rows.map((r) => (r as any)[k])])));
  return core;
};
const num = (f: Frame, i: number, c: number) => { const v = f.numbers[i * f.columns.length + f.columns.indexOf(c)]; return Number.isNaN(v) ? null : v; };
const near = (a: number | null, b: number | null) => a === b || (a !== null && b !== null && Math.abs(a - b) < 1e-6);

// tests of all kinds
for (let run = 0; run < 60; run++) {
  const rows = Array.from({ length: 1 + pick(120) }, (_, i) => make(i)), core = filled(rows);
  const cases: [Partial<State>, (r: Row) => boolean][] = [
    [{ filter: { price: { over: 10, under: 30 } } }, (r) => r.price !== null && r.price > 10 && r.price < 30],
    [{ filter: { kind: { lacks: ['K1', null] } } }, (r) => r.kind !== 'K1' && r.kind !== null],
    [{ filter: { kind: { any: [{ starts: 'k2' }, { blank: true }] } } }, (r) => r.kind === 'K2' || r.kind === null],
    [{ filter: { desk: { not: { ends: '3' } } } }, (r) => !(r.desk ?? '').endsWith('3')],
    [{ filter: { price: { blank: false }, live: { has: [true] } } }, (r) => r.price !== null && r.live === true],
    [{ filter: { price: { use: 'near', with: 20 } } }, (r) => r.price !== null && Math.abs(r.price - 20) < 5 && r.kind !== null],
    [{ filter: { twice: { min: 40 } } }, (r) => r.price !== null && r.price * 2 >= 40],
    [{ search: 'desk k2' }, (r) => (r.desk !== null) && r.kind === 'K2'],
    [{ search: 'R1' }, (r) => r.id.includes('R1')],
    [{ filter: { day: { min: 864e5, max: 2 * 864e5 } } }, (r) => r.day! >= 864e5 && r.day! <= 2 * 864e5],
  ];
  for (const [state, pass] of cases) {
    core.set({ filter: {}, search: '', ...state });
    is(`filter ${JSON.stringify(state)}`, core.look({ ...all, columns: [0] }).texts[0], rows.filter(pass).map((r) => r.id));
  }
  // the test holds for what changes too
  core.set({ filter: { twice: { min: 40 } }, search: '' });
  for (const r of rows) if (rnd() < 0.3) r.price = pick(50);
  core.put({ id: rows.map((r) => r.id), price: rows.map((r) => r.price) });
  is('computed after a change', core.look({ ...all, columns: [0] }).texts[0], rows.filter((r) => r.price !== null && r.price * 2 >= 40).map((r) => r.id));
  core.set({ filter: {}, sort: ['desk', '-price'] });
}
// a custom order
{
  const core = new Core([{ name: 'id', kind: 'text' }, { name: 'w', kind: 'text', compare: 'length' }], 'id', kit);
  core.put({ id: ['a', 'b', 'c'], w: ['xxx', 'y', 'zz'] });
  core.set({ sort: ['-w'] });
  is('custom order', core.look({ ...all, columns: [0] }).texts[0], ['a', 'c', 'b']);
  let said = ''; try { core.set({ sort: ['nothing'], group: ['nope'] }); } catch (e) { said = String(e); }
  is('a wrong name says so', said, 'Error: There is no column "nope"');
  is('and changes nothing', core.look({ ...all, columns: [0] }).texts[0], ['a', 'c', 'b']);
}

// details, pages, marks and selection, with groups and without
for (let run = 0; run < 120; run++) {
  const rows = Array.from({ length: 1 + pick(90) }, (_, i) => make(i)), core = filled(rows), grouped = run % 3 > 0;
  core.set({ totals: { price: run % 2 ? 'sum' : 'span' }, group: grouped ? ['kind', 'desk'].slice(0, run % 3) : [], open: 9, select: 'many', foot: run % 4 === 0 ? 'last' : null, sort: run % 5 === 0 ? ['price'] : [], grand: run % 2 === 0 });
  const bare = core.look({ ...all, columns: [0] }), plain = [...bare.lines];
  const open = new Map<number, number>();
  for (const id of plain) if (id >= 0 && rnd() < 0.15) { const n = 1 + pick(6); open.set(id, n); core.detail(bare.keys[plain.indexOf(id)]!, n); }
  let should = plain.flatMap((id) => [id, ...Array(open.get(id) ?? 0).fill(2 ** 30 + id)]);
  const whole = core.look({ ...all, columns: [0, 3] });
  is('lines with details', [...whole.lines], should);
  is('and how many', whole.total, should.length);
  for (let k = 0; k < 12; k++) { const from = pick(should.length + 2), n = 1 + pick(15), f = core.look({ first: from, count: n, columns: [0] }); is(`a window at ${from}`, [...f.lines], should.slice(f.first, f.first + n)); }
  const spots = Array.from({ length: 5 }, () => pick(should.length));
  core.follow(spots.map((at) => ({ at })));
  is('marks', core.look({ first: 0, count: 1, columns: [0] }).marks, spots.map((at) => (should[at] >= 2 ** 30 ? should.indexOf(should[at] - 2 ** 30) : at)));
  // the group around each line
  if (grouped) whole.lines.forEach((id, i) => {
    let at = i - 1; const level = isDetail(id) || !whole.groups[i] ? 99 : whole.groups[i].foot ? whole.groups[i].level + 0.5 : whole.groups[i].level;
    while (at >= 0 && (!whole.groups[at] || whole.groups[at].foot || whole.groups[at].level >= level)) at--;
    if (whole.parents![i] !== at) fail('parents', { i, got: whole.parents![i], should: at });
  });
  if (grouped && should.length > 8) {
    const f = core.look({ first: Math.floor(should.length / 2), count: 4, columns: [0, 3] });
    for (const o of f.outer) { is('an outer group', o.group, whole.groups[o.at]); if (!near(Number.isNaN(o.numbers[1]) ? null : o.numbers[1], num(whole, o.at, 3))) fail('an outer total'); }
    let up = f.parents![0]; while (up >= 0) { const o = f.outer.find((x) => x.at === up); if (!o) { fail('an outer group is missing'); break; } up = o.parent; }
    checks++;
  }
  // selection
  const sel = new Set<string>(), line = (i: number) => plain[i];
  for (let k = 0; k < 6; k++) {
    const i = pick(plain.length), id = line(i);
    const under = id >= 0 ? [whole.keys[should.indexOf(id)]!] : isFoot(id) ? null : rows.filter((r) => { const g = whole.groups[should.indexOf(id)], path: string[] = []; let at = should.indexOf(id); while (at >= 0) { path.unshift(whole.groups[at].key); at = whole.parents![at]; } void g; return path.every((key, l) => String((r as any)[['kind', 'desk'][l]] ?? '') === key); }).map((r) => r.id);
    if (under === null) continue;
    if (rnd() < 0.5) { core.pick({ line: id, how: 'only' }); sel.clear(); for (const u of under) sel.add(u); } else { const on = !under.every((u) => sel.has(u)); core.pick({ line: id, how: 'toggle' }); for (const u of under) if (on) sel.add(u); else sel.delete(u); }
    is('selected', core.selected().sort(), [...sel].sort());
    const f = core.look({ ...all, columns: [0] });
    is('how many', f.counts.picked, sel.size);
    f.lines.forEach((l, j) => {
      if (l >= 0 && !isDetail(l) && f.picked![j] !== Number(sel.has(f.keys[j]!))) fail('a selected row');
      if (l < 0 && !isFoot(l)) { let some = 0, n = 0; for (let m = j + 1; m < f.lines.length && !(f.groups[m] && !f.groups[m].foot && f.groups[m].level <= f.groups[j].level); m++) if (f.lines[m] >= 0 && !isDetail(f.lines[m])) { n++; some += f.picked![m]; } if (f.picked![j] !== (some === 0 ? 0 : some === n ? 1 : 2)) fail('a selected group', { some, n, got: f.picked![j] }); }
    });
  }
  const gone = [...sel].slice(0, 2);
  core.remove(gone);
  is('removed ones are not selected', core.look({ ...all, columns: [0] }).counts.picked, sel.size - gone.length);
  core.pick({ all: true }); is('all selected', core.selected().length, rows.length - gone.length);
  core.pick({ all: false }); is('none selected', core.selected(), []);
  // pages of what is on the top level
  if (gone.length === 0) {
    const tops = should.flatMap((id, i) => (!grouped || whole.groups[i]?.level === 0 && !whole.groups[i].foot ? (isDetail(id) ? [] : [i]) : [])), size = 1 + pick(5), at = pick(Math.ceil(tops.length / size));
    core.set({ page: { size, at } });
    is('a page', [...core.look({ ...all, columns: [0] }).lines], should.slice(tops[at * size], tops[(at + 1) * size] ?? should.length));
    is('how many pages', core.look({ ...all, columns: [0] }).counts.pages, Math.ceil(tops.length / size));
    core.set({ page: null });
  }
  if (run % 2 === 0) { const f = core.look({ ...all, columns: [3] }), left = rows.filter((r) => !gone.includes(r.id) && r.price !== null).map((r) => r.price!); if (!near(f.grand!.numbers[0] === f.grand!.numbers[0] ? f.grand!.numbers[0] : null, left.length ? Math.max(...left) - Math.min(...left) : null)) fail('the grand total', f.grand, left); checks++; }
}

// taking cells out, and adding them up
for (let run = 0; run < 60; run++) {
  const rows = Array.from({ length: 5 + pick(40) }, (_, i) => make(i)), core = filled(rows), a = pick(rows.length), b = pick(rows.length), c = pick(rows.length), d = pick(rows.length);
  core.follow([{ at: a }, { at: b }, { at: c }, { at: d }]);
  const [p, q] = [Math.min(a, b), Math.max(a, b)], part = rows.slice(p, q + 1);
  is('taken', core.take({ marks: [0, 1] }, [3, 1]), { keys: part.map((r) => r.id), lines: part.map((r) => rows.indexOf(r)), groups: {}, values: [part.map((r) => r.price), part.map((r) => r.kind)] });
  const cells = new Map<string, number | null>(), [x, y] = [Math.min(c, d), Math.max(c, d)];
  for (let i = p; i <= q; i++) { cells.set(`${i}p`, rows[i].price); cells.set(`${i}t`, rows[i].price === null ? null : rows[i].price! * 2); }
  for (let i = x; i <= y; i++) cells.set(`${i}p`, rows[i].price);
  const s = core.stats([{ marks: [0, 1], columns: [3, 6] }, { marks: [2, 3], columns: [3] }]), ns = [...cells.values()].filter((v) => v !== null);
  is('added up', [s.cells, s.numbers, s.sum], [cells.size, ns.length, ns.reduce((m, v) => m + v, 0)]);
  const vs = core.values('kind')!; is('values', vs.reduce((n, [, k]) => n + k, 0), rows.length);
  // rows moved about
  const list = rows.map((r) => r.id);
  for (let k = 0; k < 8; k++) {
    const moving = list.filter(() => rnd() < 0.1), to = list[pick(list.length)], after = rnd() < 0.5;
    if (moving.includes(to) || moving.length === 0) continue;
    core.move(moving, to, after);
    for (const m of moving) list.splice(list.indexOf(m), 1);
    list.splice(list.indexOf(to) + Number(after), 0, ...moving);
    is('moved', core.look({ ...all, columns: [0] }).texts[0], list);
  }
}

// pivots
for (let run = 0; run < 60; run++) {
  const rows = Array.from({ length: pick(90) }, (_, i) => make(i)), core = filled(rows), by = [['kind'], ['kind', 'live'], ['desk']][pick(3)], group = by[0] === 'desk' ? ['kind'] : pick(2) ? ['desk'] : [];
  core.set({ pivot: by, group, totals: { price: 'sum' }, open: 9 });
  for (let k = 0; k < 5; k++) {
    const first = core.look({ ...all, columns: [0] });
    const should = new Set(rows.map((r) => pivotName(by.map((c) => String((r as any)[c] ?? '')), 'price')));
    if (first.pivots) is('pivot columns', new Set(first.pivots.map((p) => p.name)).size, should.size);
    const known = first.pivots ?? pivots;
    var pivots = known;
    const f = core.look({ ...all, columns: known.map((p) => p.index) });
    if (group.length > 0) is('pivot lines', f.total, new Set(rows.map((r) => (r as any)[group[0]] ?? '')).size);
    for (let i = 0; i < f.lines.length; i++) known.forEach((p, j) => {
      const vs = rows.filter((r) => (group.length === 0 || String((r as any)[group[0]] ?? '') === f.groups[i].key) && by.every((c, l) => String((r as any)[c] ?? '') === p.path[l])).flatMap((r) => r.price ?? []);
      const got = Number.isNaN(f.numbers[i * known.length + j]) ? null : f.numbers[i * known.length + j];
      if (!near(got, vs.length ? vs.reduce((m, v) => m + v, 0) : null)) fail('a pivoted total', { got, vs, p, group: f.groups[i] });
    });
    checks++;
    if (known.length > 0 && group.length > 0) { core.set({ sort: [`-${known[0].name}`] }); const g = core.look({ ...all, columns: [known[0].index] }), xs = [...g.numbers].map((v) => (Number.isNaN(v) ? -Infinity : v)); is('sorted by a pivot column', xs, xs.slice().sort((m, n) => n - m)); core.set({ sort: [] }); }
    for (const r of rows) if (rnd() < 0.2) { r.price = pick(50); r.kind = `K${pick(6)}`; }
    if (rows.length > 0) core.put({ id: rows.map((r) => r.id), price: rows.map((r) => r.price), kind: rows.map((r) => r.kind) });
  }
}

// trees by parent
for (let run = 0; run < 80; run++) {
  const up = new Map<string, string | null>(), prices = new Map<string, number>(), core = new Core([{ name: 'id', kind: 'text' }, { name: 'in', kind: 'text' }, { name: 'price', kind: 'number' }, { name: 'name', kind: 'text' }], 'id');
  core.set({ tree: 'in', open: 99, select: 'many', label: run % 2 ? 'name' : null });
  let next = 0;
  for (let k = 0; k < 12; k++) {
    for (let n = pick(8); n > 0; n--) { const id = `T${next++}`, all = [...up.keys()]; up.set(id, rnd() < 0.3 || all.length === 0 ? null : all[pick(all.length)]); prices.set(id, pick(50)); }
    // others go elsewhere, but never into themselves
    for (const id of up.keys()) if (rnd() < 0.08) { const to = [...up.keys()][pick(up.size)]; let at: string | null = to, loop = false; while (at !== null && at !== undefined) { if (at === id) loop = true; at = up.get(at) ?? null; } if (!loop) up.set(id, to); }
    const ids = [...up.keys()];
    if (ids.length === 0) continue;
    core.put({ id: ids, in: ids.map((i) => up.get(i)), price: ids.map((i) => prices.get(i)), name: ids.map((i) => `n${i}`) });
    const should: string[] = [], walk = (p: string | null, level: number) => { for (const id of ids) if ((up.get(id) ?? null) === p) { should.push(`${level}${run % 2 ? 'n' : ''}${id}`); walk(id, level + 1); } };
    walk(null, 0);
    const f = core.look({ ...all, columns: [0, 2] });
    is('a tree', [...f.lines].map((_, i) => `${f.groups[i].level}${f.groups[i].key}`), should);
    is('its rows', f.keys.map((_, i) => num(f, i, 2)), f.keys.map((key) => prices.get(key!)));
  }
}

// groups: tests of their totals, groups of one, rows without a value, opening by level, and sharing a total out
for (let run = 0; run < 80; run++) {
  const rows = Array.from({ length: 2 + pick(60) }, (_, i) => make(i)), core = filled(rows), key = (r: Row) => r.kind ?? '';
  const kinds = [...Map.groupBy(rows, key)], sum = (rs: Row[]) => (rs.some((r) => r.price !== null) ? rs.reduce((n, r) => n + (r.price ?? 0), 0) : null);
  const heads = (f: Frame) => [...f.lines].flatMap((id, i) => (id < 0 ? [f.groups[i].key] : [])).sort();
  core.set({ group: ['kind'], totals: { price: 'sum' }, open: 0, having: { price: { min: 100 } } });
  is('only groups with such a total', heads(core.look({ ...all, columns: [3] })), kinds.filter(([, rs]) => (sum(rs) ?? -1) >= 100).map(([k]) => k).sort());
  core.set({ having: {}, skipSingle: true });
  is('no groups of one', heads(core.look({ ...all, columns: [3] })), kinds.filter(([, rs]) => rs.length > 1).map(([k]) => k).sort());
  core.set({ skipSingle: false, skipBlank: true });
  const loose = core.look({ ...all, columns: [3] });
  is('nor of rows without a value', [heads(loose), loose.keys.filter((k) => k !== null).sort()], [kinds.map(([k]) => k).filter((k) => k !== '').sort(), rows.filter((r) => r.kind === null).map((r) => r.id).sort()]);
  core.set({ skipBlank: false, group: ['kind', 'desk'], open: 0 });
  core.unfold(1);
  const deep = core.look({ ...all, columns: [3] });
  is('open to one level', deep.total, kinds.length + kinds.reduce((n, [, rs]) => n + new Set(rs.map((r) => r.desk)).size, 0));
  core.unfold(true);
  is('all open', core.look({ ...all, columns: [3] }).total, deep.total + rows.length);
  is('the lines of rows', core.lines([rows[0].id, 'nobody']).map((l) => l < 0 ? null : core.look({ first: l, count: 1, columns: [0] }).keys[0]), [rows[0].id, null]);
  // the parts have to come to the new total
  for (const how of ['ratio', 'even', 'add', 'set'] as const) for (const total of ['sum', 'avg'] as const) {
    core.set({ totals: { price: total }, group: ['kind'], open: 0 });
    const f = core.look({ ...all, columns: [3] }), at = pick(f.lines.length), rs = kinds.find(([k]) => k === f.groups[at].key)![1];
    if (total === 'avg' && rs.some((r) => r.price === null)) continue;
    const s = core.spread(f.lines[at], 3, 60, how), n = s.values.reduce((m, v) => m + v, 0);
    is('all rows of the group', [...s.keys].sort(), rs.map((r) => r.id).sort());
    if (how === 'set' ? s.values.some((v) => v !== 60) : !near(n, total === 'sum' ? 60 : 60 * rs.length)) fail('a shared total', { how, total, n, s });
  }
  // from one line to another
  core.set({ group: [], select: 'many' });
  const ids = core.look({ ...all, columns: [0] }), a = pick(rows.length), b = pick(rows.length);
  core.pick({ line: ids.lines[a], how: 'only' });
  core.pick({ line: ids.lines[b], how: 'to' });
  is('selected up to a line', core.selected().sort(), rows.slice(Math.min(a, b), Math.max(a, b) + 1).map((r) => r.id).sort());
}

// trees by the way to each row
for (let run = 0; run < 60; run++) {
  const core = new Core([{ name: 'id', kind: 'text' }, { name: 'way', kind: 'text' }, { name: 'size', kind: 'number' }], 'id'), files = new Map<string, { way: string; size: number }>();
  core.set({ tree: { path: 'way', by: '/' }, open: 99, totals: { size: 'sum' } });
  for (let k = 0; k < 4; k++) {
    for (let n = 1 + pick(8); n > 0; n--) { const way = Array.from({ length: 1 + pick(3) }, () => 'abc'[pick(3)]).join('/') + `/f${files.size}`; files.set(`F${files.size}`, { way, size: pick(100) }); }
    core.put({ id: [...files.keys()], way: [...files.values()].map((x) => x.way), size: [...files.values()].map((x) => x.size) });
    const f = core.look({ ...all, columns: [2] }), at: string[] = [], got = new Map<string, number | null>();
    for (let i = 0; i < f.lines.length; i++) { const g = f.groups[i]; at.length = g.level; at.push(g.key); got.set(at.join('/'), num(f, i, 2)); }
    const should = new Map<string, number>();
    for (const x of files.values()) x.way.split('/').forEach((_, i, parts) => { const p = parts.slice(0, i + 1).join('/'); should.set(p, (should.get(p) ?? 0) + x.size); });
    is('a tree of files', [...got].sort(), [...should].sort());
  }
}
console.log(`gridnext features: ${checks} checks ok`);
