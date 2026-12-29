/**
 * Grouping has no counterpart in AG Grid Community, so here it is checked against a plain model.
 * `enterprise.mjs` compares it with AG Grid Enterprise itself, for those with a licence key.
 */
import { createGrid, type ColDef, type GridApi, type RowNode } from '../../src/index';

const frame = () => new Promise((ok) => requestAnimationFrame(ok));
const settle = async () => { await new Promise((ok) => setTimeout(ok, 20)); await frame(); await frame(); };
interface Data { id: string; region: string | null; desk: string; qty: number; price: number | null; day: Date }
interface Line { id: string; level: number; group: boolean; cells: Record<string, string> }

function mulberry(seed: number) { let s = seed; const next = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; const int = (n: number) => Math.floor(next() * n); return { int, chance: (p: number) => next() < p, pick: <X,>(xs: readonly X[]) => xs[int(xs.length)] }; }

const defs = (): ColDef<Data>[] => [
  { field: 'region', rowGroup: true, hide: true }, { field: 'desk', rowGroup: true, hide: true }, { field: 'id' },
  { field: 'qty', aggFunc: 'sum', filter: 'agNumberColumnFilter' }, { field: 'price', aggFunc: 'avg', valueFormatter: (p) => { const v = typeof p.value === 'object' ? p.value?.toNumber() : p.value; return v == null ? '' : v.toFixed(2); } },
  { colId: 'n', field: 'qty', aggFunc: 'count' }, { field: 'day', aggFunc: 'max' }, { colId: 'range', field: 'qty', aggFunc: 'range' },
];

/** What the grid should show, from the documentation, with no regard for speed. */
function expected(rows: Data[], keys: ('region' | 'desk')[], sort: { col: string; dir: number } | null, open: Set<string>, min: number | null, rank: (id: string) => number): Line[] {
  const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const total = (all: Data[]) => {
    const prices = all.map((r) => r.price).filter((p): p is number => p !== null);
    const q = all.map((r) => r.qty);
    return { qty: q.reduce((a, b) => a + b, 0), price: prices.length === 0 ? null : prices.reduce((a, b) => a + b, 0) / prices.length, n: all.length, day: Math.max(...all.map((r) => +r.day)), range: Math.max(...q) - Math.min(...q) } as Record<string, number | null>;
  };
  const by = (a: number | null, b: number | null) => (a === b ? 0 : a === null ? -1 : b === null ? 1 : a - b) * sort!.dir;
  const walk = (all: Data[], level: number, path: string): Line[] => {
    if (level === keys.length) {
      const sorted = sort && sort.col !== 'n' ? all.map((r, i) => ({ r, i })).sort((x, y) => { const v = (d: Data) => (sort.col === 'day' ? +d.day : sort.col === 'price' ? d.price : d.qty); return by(v(x.r), v(y.r)) || x.i - y.i; }).map((x) => x.r)
        : sort ? all.map((r, i) => ({ r, i })).sort((x, y) => by(x.r.qty, y.r.qty) || x.i - y.i).map((x) => x.r) : all;
      return sorted.map((r) => ({ id: r.id, level, group: false, cells: { id: r.id, qty: String(r.qty), price: r.price === null ? '' : r.price.toFixed(2), n: String(r.qty), day: day(r.day), range: String(r.qty) } }));
    }
    const groups = new Map<string, Data[]>();
    for (const r of all) { const k = r[keys[level]] ?? ''; groups.set(k, [...(groups.get(k) ?? []), r]); }
    let list = [...groups].map(([key, members]) => ({ key, members, t: total(members) }));
    list.sort((a, b) => rank(`${path}-${keys[level]}-${a.key}`) - rank(`${path}-${keys[level]}-${b.key}`));
    if (sort) list = list.map((g, i) => ({ g, i })).sort((a, b) => by(a.g.t[sort.col], b.g.t[sort.col]) || a.i - b.i).map((x) => x.g);
    return list.flatMap(({ key, members, t }) => {
      const id = `${path}-${keys[level]}-${key}`;
      const line: Line = { id, level, group: true, cells: { 'ag-Grid-AutoColumn': `${key || '(Blanks)'}(${members.length})`, id: '', qty: String(t.qty), price: t.price === null ? '' : t.price.toFixed(2), n: String(t.n), day: day(new Date(t.day!)), range: String(t.range) } };
      return [line, ...(open.has(id) ? walk(members, level + 1, id) : [])];
    });
  };
  return walk(rows.filter((r) => min === null || r.qty >= min), 0, 'row-group');
}

const root = (x: RowNode<Data>): RowNode<Data> => (x.parent ? root(x.parent) : x);

function drawn(host: HTMLElement): Line[] {
  return [...host.querySelectorAll<HTMLElement>('.ag-row[row-index]')].sort((a, b) => +a.getAttribute('row-index')! - +b.getAttribute('row-index')!).map((el) => ({
    id: el.getAttribute('row-id')!, level: 0, group: el.classList.contains('ag-row-group'),
    cells: Object.fromEntries([...el.querySelectorAll<HTMLElement>('.ag-cell')].map((c) => [c.getAttribute('col-id')!, (c.querySelector('.ag-group-value') ? c.querySelector('.ag-group-value')!.textContent! + c.querySelector('.ag-group-child-count')!.textContent! : c.textContent!)])),
  }));
}

async function random(seed: number): Promise<string | null> {
  const r = mulberry(seed);
  let n = 0;
  const make = (): Data => ({ id: `r${n++}`, region: r.pick(['EMEA', 'APAC', 'AMER', null]), desk: r.pick(['Rates', 'FX', 'Credit']), qty: r.int(50) - 10, price: r.chance(0.15) ? null : r.int(400) / 4, day: new Date(2024, r.int(12), 1 + r.int(28)) });
  let rows = Array.from({ length: [0, 8, 60][seed % 3] }, make);
  let keys: ('region' | 'desk')[] = ['region', 'desk'];
  let sort: { col: string; dir: number } | null = null;
  let min: number | null = null;
  const open = new Set<string>();
  /** The groups that have rows, whether or not the filter shows them. One that ran out of rows starts afresh. */
  const known = new Set<string>();
  const ranks = new Map<string, number>();
  const paths = () => { known.clear(); for (const x of rows) { let id = 'row-group'; for (const k of keys) known.add((id += `-${k}-${x[k] ?? ''}`)); } for (const id of open) if (!known.has(id)) open.delete(id); };
  paths();
  const host = document.createElement('div');
  host.style.cssText = 'width:1700px;height:3000px';
  document.body.append(host);
  const api: GridApi<Data> = createGrid<Data>(host, {
    columnDefs: defs(), rowData: rows, getRowId: (p) => p.data.id, rowHeight: 20, rowBuffer: 200, aggFuncs: { range: (p) => Math.max(...p.values.map((v: any) => (typeof v === 'object' && v ? v.max : v))) - Math.min(...p.values.map((v: any) => (typeof v === 'object' && v ? v.min : v))) },
  });
  // a range cannot be made from ranges, so this total is taken over the rows themselves, those the filter lets through
  const below = (node: any): any[] => node.childrenAfterFilter.flatMap((x: any) => (x.group ? below(x) : [x]));
  api.setColumnAggFunc('range', (p) => { const q = below(p.rowNode).map((x) => x.data!.qty); return Math.max(...q) - Math.min(...q); });
  let failed: string | null = null;
  for (let i = 0; i < 45 && failed === null; i++) {
    const what = r.int(9);
    let name = '';
    if (what < 4) {
      const gone = r.chance(0.5) ? rows.filter(() => r.chance(0.08)) : [];
      const left = rows.filter((x) => !gone.includes(x));
      const update = left.filter(() => r.chance(0.15)).map((x) => ({ ...x, qty: r.int(50) - 10, ...(r.chance(0.3) ? { price: r.chance(0.2) ? null : r.int(400) / 4 } : {}), ...(r.chance(0.2) ? { desk: r.pick(['Rates', 'FX', 'Credit']) } : {}) }));
      const add = r.chance(0.5) ? Array.from({ length: r.int(5) }, make) : [];
      const at = r.chance(0.3) ? r.int(left.length + 1) : left.length;
      rows = left.map((x) => update.find((u) => u.id === x.id) ?? x);
      rows.splice(at, 0, ...add);
      name = `transaction +${add.length} -${gone.length} ~${update.length}`;
      const tx = { add, remove: gone, update, addIndex: at };
      if (r.chance(0.5)) api.applyTransaction(tx); else { api.applyTransactionAsync(tx); api.flushAsyncTransactions(); }
    } else if (what === 4) {
      sort = r.chance(0.25) ? null : { col: r.pick(['qty', 'price', 'n', 'day']), dir: r.pick([1, -1]) };
      name = `sort ${JSON.stringify(sort)}`;
      api.applyColumnState({ state: sort ? [{ colId: sort.col, sort: sort.dir > 0 ? 'asc' : 'desc' }] : [], defaultState: { sort: null } });
    } else if (what === 5) {
      min = r.chance(0.4) ? null : r.int(30) - 5;
      name = `filter ${min}`;
      api.setFilterModel(min === null ? null : { qty: { filterType: 'number', type: 'greaterThanOrEqual', filter: min } });
    } else if (what === 6) {
      const all = r.chance(0.5);
      name = `expandAll ${all}`;
      if (all) api.expandAll(); else api.collapseAll();
      open.clear();
      if (all) for (const id of known) open.add(id);
    } else if (what === 7) {
      const el = r.pick([...host.querySelectorAll<HTMLElement>('.ag-row .ag-group-toggle')]);
      const id = el?.closest('.ag-row')!.getAttribute('row-id');
      name = `click toggle ${id}`;
      if (id) { el.click(); if (open.has(id)) open.delete(id); else open.add(id); }
    } else {
      keys = r.pick([['region', 'desk'], ['desk'], ['desk', 'region'], ['region']] as const).slice() as typeof keys;
      if (keys.join() === api.getRowGroupColumns().map((c) => c.getColId()).join()) continue;
      name = `group by ${keys}`;
      api.setRowGroupColumns(keys);
    }
    paths();
    // among equals a group stays where it was first seen; the engine's own test covers that order
    ranks.clear();
    const rank = (x: RowNode<Data>) => x.childrenAfterGroup?.forEach((kid, k) => { if (kid.group) { ranks.set(kid.id, k); rank(kid); } });
    if (rows.length > 0) rank(root(api.getRowNode(rows[0].id)!));
    const model: Line[] = [];
    for (let k = 0; k < api.getDisplayedRowCount(); k++) {
      const x = api.getDisplayedRowAtIndex(k) as RowNode<Data>;
      if (x.rowIndex !== k) failed = `step ${i}, ${name}: row ${k} says its index is ${x.rowIndex}`;
      if (x.expanded && x.group !== open.has(x.id)) failed = `step ${i}, ${name}: ${x.id} is open`;
      model.push({ id: x.id, level: x.level, group: x.group, cells: Object.fromEntries(['id', 'qty', 'price', 'n', 'day', 'range'].map((c) => [c, api.getCellValue({ rowNode: x, colKey: c, useFormatter: true }) ?? ''])) });
    }
    const want = expected(rows, keys, sort, open, min, (id) => ranks.get(id) ?? 0);
    const strip = (l: Line) => JSON.stringify([l.id, l.group, l.level, l.cells.qty, l.cells.price, l.cells.n, l.cells.day, l.cells.range]);
    const at = want.findIndex((w, k) => !model[k] || strip(w) !== strip(model[k]));
    if (failed === null && (at >= 0 || want.length !== model.length)) failed = `step ${i}, ${name}: api line ${at} of ${want.length}/${model.length}\n    want: ${want[at] && strip(want[at])}\n    got:  ${model[at] && strip(model[at])}`;
    await settle();
    const seen = drawn(host);
    const text = (l: Line, w: Line) => JSON.stringify([l.id, l.group, ...Object.keys(w.cells).map((c) => l.cells[c])]);
    const bad = want.slice(0, seen.length).findIndex((w, k) => text(w, w) !== text(seen[k], w));
    if (failed === null && (bad >= 0 || seen.length < Math.min(want.length, 140))) failed = `step ${i}, ${name}: drawn line ${bad} of ${want.length}/${seen.length}\n    want: ${want[bad] && text(want[bad], want[bad])}\n    got:  ${seen[bad] && text(seen[bad], want[bad])}`;
  }
  api.destroy();
  host.remove();
  return failed;
}

/** Documented details that a random walk would not name. */
async function details(): Promise<string | null> {
  const host = document.createElement('div');
  host.style.cssText = 'width:1600px;height:500px';
  document.body.append(host);
  const got: string[] = [];
  const is = (what: string, a: any, b: any) => { if (JSON.stringify(a) !== JSON.stringify(b)) got.push(`${what}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
  const events: string[] = [];
  const api = createGrid<any>(host, {
    columnDefs: [{ field: 'team', rowGroup: true }, { field: 'who' }, { field: 'pts', aggFunc: 'sum', cellClassRules: { win: (p) => p.value >= 10 } }, { colId: 'avg', headerName: 'Mean', field: 'pts', aggFunc: 'avg' }, { colId: 'first', field: 'who', aggFunc: 'first' }, { colId: 'last', field: 'who', aggFunc: 'last' }, { colId: 'min', field: 'pts', aggFunc: 'min' }],
    rowData: [{ team: 'B', who: 'x', pts: 4 }, { team: 'A', who: 'y', pts: 7 }, { team: 'B', who: 'z', pts: 6 }], groupDefaultExpanded: -1, autoGroupColumnDef: { headerName: 'Team', width: 250 },
    onRowGroupOpened: (e) => events.push(`${e.type} ${e.node.key} ${e.expanded}`),
  });
  await settle();
  const headers = () => [...host.querySelectorAll('.ag-header-cell-text')].map((h) => h.textContent);
  is('headers', headers(), ['Team', 'Team', 'Who', 'sum(Pts)', 'avg(Mean)', 'first(Who)', 'last(Who)', 'min(Pts)']);
  api.addEventListener('modelUpdated', () => { throw new Error("a listener's own mistake"); });
  api.addEventListener('modelUpdated', () => events.push('still told'));
  const quiet = (e: ErrorEvent) => { if (/own mistake/.test(e.message)) e.preventDefault(); };
  window.addEventListener('error', quiet);
  is('opened by default', api.getDisplayedRowCount(), 5);
  const b = api.getDisplayedRowAtIndex(0)!;
  is('group node', [b.id, b.key, b.group, b.level, b.field, b.leafGroup, b.expanded, b.allChildrenCount, b.data, b.childrenAfterSort!.map((x) => x.data.who), b.parent!.id], ['row-group-team-B', 'B', true, 0, 'team', true, true, 2, undefined, ['x', 'z'], 'ROOT_NODE_ID']);
  is('totals', [b.aggData!.pts, b.aggData!.avg.toNumber(), b.aggData!.avg.count, String(b.aggData!.avg), b.aggData!.first, b.aggData!.last, b.aggData!.min], [10, 5, 2, '5', 'x', 'z', 4]);
  is('class rule on a total', host.querySelector('.ag-row[row-index="0"] .ag-cell[col-id="pts"]')!.classList.contains('win'), true);
  is('leaf', [api.getDisplayedRowAtIndex(1)!.level, api.getDisplayedRowAtIndex(1)!.parent!.key], [1, 'B']);
  api.applyColumnState({ state: [{ colId: 'ag-Grid-AutoColumn', sort: 'asc' }, { colId: 'team', sort: 'asc' }] });
  is('sorted by group', [0, 2].map((i) => api.getDisplayedRowAtIndex(i)!.key), ['A', 'B']);
  b.setExpanded(false);
  is('closed', api.getDisplayedRowCount(), 3);
  is('same node object', api.getDisplayedRowAtIndex(2) === b, true);
  await settle();
  is('events', events, ['still told', 'rowGroupOpened B false', 'still told']);
  is('aria-expanded', host.querySelector('.ag-row[row-index="2"]')!.getAttribute('aria-expanded'), 'false');
  api.applyTransaction({ add: [{ team: 'C', who: 'q', pts: 1 }] });
  is('new groups follow the default', api.getDisplayedRowCount(), 5);
  api.setGridOption('suppressAggFuncInHeader', true);
  api.refreshHeader();
  is('plain headers', headers()[3], 'Pts');
  api.setRowGroupColumns([]);
  await settle();
  is('ungrouped', [api.getDisplayedRowCount(), host.querySelectorAll('.ag-row-group').length, headers()[0]], [4, 0, 'Team']);
  is('leaves back to level 0', api.getDisplayedRowAtIndex(0)!.level, 0);
  window.removeEventListener('error', quiet);
  api.destroy();
  host.remove();
  return got.length === 0 ? null : got.join('\n    ');
}

export async function groups(): Promise<{ name: string; failed: string | null }[]> {
  const guard = async (name: string, f: () => Promise<string | null>) => ({ name, failed: await f().catch((e) => `threw ${e.stack}`) });
  return Promise.all([guard('details', details), ...Array.from({ length: 18 }, (_, i) => guard(`random ${i + 1}`, () => random(i + 1)))]);
}
