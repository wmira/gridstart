/**
 * Pivoting has no counterpart in AG Grid Community, so here it is checked against a plain model.
 * `enterprise.mjs` compares it with AG Grid Enterprise itself, for those with a licence key.
 */
import { createGrid, type ColDef, type Column, type GridApi, type GridOptions, type RowNode } from '../../src/index';

const frame = () => new Promise((ok) => requestAnimationFrame(ok));
const settle = async () => { await new Promise((ok) => setTimeout(ok, 20)); await frame(); await frame(); };
type Key = 'region' | 'desk' | 'year' | 'side';
type Value = 'qty' | 'price' | 'n' | 'top';
interface Data { id: string; region: string | null; desk: string; year: number; side: string; qty: number; price: number | null }

function mulberry(seed: number) { let s = seed; const next = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; const int = (n: number) => Math.floor(next() * n); return { int, chance: (p: number) => next() < p, pick: <X,>(xs: readonly X[]) => xs[int(xs.length)] }; }

const KEYS: Key[] = ['region', 'desk', 'year', 'side'];
const VALUES: Value[] = ['qty', 'price', 'n', 'top'];
const TITLES: Record<Value, string> = { qty: 'sum(Qty)', price: 'avg(Price)', n: 'count(N)', top: 'func(Top)' };
const defs = (): ColDef<Data>[] => [
  ...KEYS.map((field) => ({ field, width: 60 })), { field: 'id', width: 60 },
  { field: 'qty', aggFunc: 'sum', width: 60, filter: 'agNumberColumnFilter' }, { field: 'price', aggFunc: 'avg', width: 60, valueFormatter: (p) => { const v = typeof p.value === 'object' ? p.value?.toNumber() : p.value; return v == null ? '' : v.toFixed(2); } },
  { colId: 'n', headerName: 'N', field: 'qty', aggFunc: 'count', width: 60 }, { colId: 'top', headerName: 'Top', field: 'qty', aggFunc: (p) => Math.max(...p.values), width: 60 },
];
const text = (x: Data, k: Key) => (x[k] == null ? '' : String(x[k]));
const total = (xs: Data[], v: Value): number | null => {
  if (v === 'n') return xs.length;
  // a function runs over nothing too
  if (xs.length === 0 && v !== 'top') return null;
  if (v === 'qty') return xs.reduce((a, x) => a + x.qty, 0);
  if (v === 'top') return Math.max(...xs.map((x) => x.qty));
  const some = xs.map((x) => x.price).filter((p): p is number => p !== null);
  return some.length === 0 ? null : some.reduce((a, b) => a + b, 0) / some.length;
};
const shown = (n: number | null, v: Value) => (n === null ? '' : v === 'price' ? n.toFixed(2) : String(n));

/** A column of the result: a full set of keys, a group's total (fewer keys), or the row's total. */
interface Want { keys: string[]; value: Value | null; kind: '' | 'group' | 'row' }
const label = (w: Want) => `${w.kind}|${w.keys.join('|')}|${w.value}`;
const nameOf = (c: Column<Data>, depth: number): string => label({ keys: c.getColDef().pivotKeys!, value: (c.getColDef().pivotValueColumn?.getColId() ?? null) as Value | null, kind: c.getColDef().pivotKeys!.length === depth ? '' : c.getColDef().pivotKeys!.length === 0 ? 'row' : 'group' });

async function random(seed: number): Promise<string | null> {
  const r = mulberry(seed * 131);
  let n = 0;
  const make = (): Data => ({ id: `r${n++}`, region: r.pick(['EMEA', 'APAC', 'a', 'a-b', null]), desk: r.pick(['Rates', 'FX', 'b', 'b-c', 'c']), year: r.pick([2001, 2002, 2010]), side: r.pick(['Buy', 'Sell']), qty: r.int(50) - 10, price: r.chance(0.2) ? null : r.int(400) / 4 });
  let rows = Array.from({ length: [6, 25, 90][seed % 3] }, make);
  let groups: Key[] = ['region'];
  let pivots: Key[] = ['year'];
  let values: Value[] = ['qty', 'price'];
  let on = true;
  let min: number | null = null;
  let sort: { by: string; dir: number } | null = null;
  const descending = new Set<Key>();
  const closed = new Set<string>();
  /** Column groups that are not as they start out. */
  let flipped = new Set<string>();
  const options: GridOptions<Data> = {
    ...(r.chance(0.3) && { pivotRowTotals: r.pick(['before', 'after'] as const) }), ...(r.chance(0.25) && { pivotColumnGroupTotals: r.pick(['before', 'after'] as const) }),
    ...(r.chance(0.2) && { suppressExpandablePivotGroups: true }), ...(r.chance(0.3) && { enableStrictPivotColumnOrder: true }),
    ...(r.chance(0.3) && { removePivotHeaderRowWhenSingleValueColumn: true }), ...(r.chance(0.5) && { pivotDefaultExpanded: r.pick([1, -1]) }),
  };
  const host = document.createElement('div');
  host.style.cssText = 'width:1700px;height:2000px';
  document.body.append(host);
  const api: GridApi<Data> = createGrid<Data>(host, {
    ...options, columnDefs: defs().map((d) => ({ ...d, ...(d.field === 'region' && { rowGroup: true }), ...(d.field === 'year' && { pivot: true }), ...(d.colId && { aggFunc: null }), ...(d.colId === 'n' && { initialAggFunc: 'count' }) })),
    pivotMode: true, rowData: rows, getRowId: (p) => p.data.id, rowHeight: 20, rowBuffer: 200, headerHeight: 30, groupHeaderHeight: 24, groupDefaultExpanded: -1, suppressColumnVirtualisation: true,
  });
  const func = (v: Value) => defs().find((d) => (d.colId ?? d.field) === v)!.aggFunc!;
  const setValues = (next: Value[]) => { for (const v of VALUES) api.setColumnAggFunc(v, next.includes(v) ? func(v) : null); };

  const totalsAt = options.pivotColumnGroupTotals;
  const expandable = () => !options.suppressExpandablePivotGroups && values.length > 0;
  /** Whether closing a group leaves something of it: without a total everything stays. */
  const closable = (keys: string[]) => expandable() && (!totalsAt || summed(keys).length > 0);
  const summed = (above: string[]) => (values.length === 1 && keysAt(under(passing(), above), above.length).length > 1 ? values : []);
  const opened = (keys: string[]) => ((options.pivotDefaultExpanded ?? 0) < 0 || keys.length <= (options.pivotDefaultExpanded ?? 0)) !== flipped.has(keys.join('|'));
  /** The pivot columns the result was last made for: it is kept while there is no pivoting. */
  let madeFor = 'year';
  const alive = (id: string) => rows.some((x) => { let path = 'row-group'; return groups.some((k) => (path += `-${k}-${text(x, k)}`) === id); });
  /** Grouping by a column takes it out of sight, until it is no longer grouped by. */
  const hidden = new Set<Key>();
  /** With nothing but totals to see, a filter on one goes by the total of each lowest group. */
  const byTotals = () => on && pivots.length === 0 && values.includes('qty');
  const passing = () => rows.filter((x) => min === null || byTotals() || x.qty >= min);
  const kept = (xs: Data[], level: number): number => {
    if (min === null || !byTotals()) return xs.length;
    if (level === groups.length - 1) return total(xs, 'qty')! >= min ? xs.length : 0;
    return [...new Set(xs.map((x) => text(x, groups[level + 1])))].reduce((sum, k) => sum + kept(xs.filter((x) => text(x, groups[level + 1]) === k), level + 1), 0);
  };
  const under = (xs: Data[], keys: string[]) => xs.filter((x) => keys.every((k, i) => text(x, pivots[i]) === k));
  const keysAt = (xs: Data[], level: number) => {
    const way = descending.has(pivots[level]) ? -1 : 1;
    return [...new Set(xs.map((x) => text(x, pivots[level])))].sort((a, b) => way * (a < b ? -1 : 1));
  };
  /** The columns in their own order. */
  const canonical = (): Want[] => {
    const walk = (xs: Data[], above: string[]): Want[] => {
      const inner = keysAt(xs, above.length).flatMap((k) => {
        const keys = [...above, k];
        return keys.length < pivots.length ? walk(under(xs, keys), keys) : (values.length > 0 ? values : [null]).map((value) => ({ keys, value, kind: '' as const }));
      });
      // no two of these values are totalled the same way, so only one alone has a total of a group to show
      const over = above.length === 0 ? [] : totalsAt ? summed(above) : expandable() ? values : [];
      const sums = over.map((value) => ({ keys: above, value, kind: 'group' as const }));
      return totalsAt === 'before' ? [...sums, ...inner] : [...inner, ...sums];
    };
    const sums = options.pivotRowTotals ? values.map((value) => ({ keys: [], value, kind: 'row' as const })) : [];
    const all = passing().length > 0 ? walk(passing(), []) : [];
    return options.pivotRowTotals === 'before' ? [...sums, ...all] : [...all, ...sums];
  };
  const visible = (w: Want): boolean => {
    if (w.kind === 'row' || !expandable()) return true;
    const depth = w.kind === 'group' ? w.keys.length - 1 : pivots.length - 1;
    for (let i = 1; i <= depth; i++) if (closable(w.keys.slice(0, i)) && !opened(w.keys.slice(0, i))) return false;
    return w.kind !== 'group' || totalsAt !== undefined || !opened(w.keys);
  };

  let failed: string | null = null;
  let before: string[] = [];
  let fresh = true;
  const errors = (): string | null => {
    if (!on) {
      const got = api.getAllDisplayedColumns().map((c) => c.getColId()).join();
      const want = [...(groups.length > 0 ? ['ag-Grid-AutoColumn'] : []), ...KEYS.filter((k) => !hidden.has(k)), 'id', ...VALUES].join();
      return api.getPivotResultColumns() !== null ? 'result columns outside pivot mode' : got !== want ? `columns ${got}, want ${want}` : null;
    }
    const all = passing();
    const made = api.getPivotResultColumns();
    const want = pivots.length > 0 ? canonical() : [];
    const names = want.map(label);
    const got = made === null ? [] : api.getAllGridColumns().filter((c) => c.getColDef().pivotKeys).map((c) => nameOf(c, pivots.length));
    if (made !== null && made.map((c) => nameOf(c, pivots.length)).join(' ') !== names.join(' ')) return `result columns ${made.map((c) => nameOf(c, pivots.length)).join(' ')}\n    want ${names.join(' ')}`;
    if ((made === null) !== (pivots.length === 0)) return `result columns are ${made}`;
    if ([...got].sort().join(' ') !== [...names].sort().join(' ')) return `result columns ${got.join(' ')}\n    want ${names.join(' ')}`;
    if (new Set((made ?? []).map((c) => c.getColId())).size !== got.length) return 'two columns with one id';
    if ((fresh || options.enableStrictPivotColumnOrder) && got.join(' ') !== names.join(' ')) return `order ${got.join(' ')}\n    want ${names.join(' ')}`;
    // columns that were there keep their order, and every group stays in one piece
    const stayed = before.filter((x) => got.includes(x));
    if (!fresh && !options.enableStrictPivotColumnOrder && got.filter((x) => stayed.includes(x)).join(' ') !== stayed.join(' ')) return `columns moved: ${before.join(' ')}\n    to ${got.join(' ')}`;
    for (let d = 1; d < pivots.length; d++) {
      const path = (x: string) => { const p = x.split('|'); return p.length - 2 < d || p[0] === 'row' ? null : p.slice(1, d + 1).join('|'); };
      const runs = got.map(path).filter((p, i, xs) => p !== null && p !== xs[i - 1]);
      if (new Set(runs).size !== runs.length) return `a group in pieces: ${got.join(' ')}`;
    }
    before = got;
    fresh = false;

    const byName = new Map(want.map((w) => [label(w), w]));
    const cols: Want[] = pivots.length > 0 ? got.map((x) => byName.get(x)!).filter(visible) : VALUES.filter((v) => values.includes(v)).map((value) => ({ keys: [], value, kind: 'row' }));
    const auto = groups.length > 0 ? 1 : 0;
    const displayed = api.getAllDisplayedColumns();
    const have = displayed.slice(auto).map((c) => (pivots.length > 0 ? nameOf(c, pivots.length) : label({ keys: [], value: c.getColId() as Value, kind: 'row' })));
    if (have.join(' ') !== cols.map(label).join(' ')) return `displayed ${have.join(' ')}\n    want ${cols.map(label).join(' ')}`;

    // lines: in the order the groups were first seen, or sorted
    const rank = new Map<string, number>();
    const root = (x: RowNode<Data>): RowNode<Data> => (x.parent ? root(x.parent) : x);
    const file = (x: RowNode<Data>) => x.childrenAfterGroup?.forEach((kid, k) => { if (kid.group) { rank.set(kid.id, k); file(kid); } });
    if (rows.length > 0) file(root(api.getRowNode(rows[0].id)!));
    const value = (xs: Data[], w: Want) => (w.value === null ? null : total(under(xs, w.keys), w.value));
    const lines: { id: string; label: string; cells: string[] }[] = [];
    const by = sort && byName.get(sort.by);
    const walk = (xs: Data[], level: number, path: string): void => {
      let list = [...new Set(xs.map((x) => text(x, groups[level])))].map((key) => ({ key, id: `${path}-${groups[level]}-${key}`, members: xs.filter((x) => text(x, groups[level]) === key) }));
      list.sort((a, b) => {
        const [p, q] = by ? [value(a.members, by), value(b.members, by)] : [0, 0];
        return (p === q ? 0 : p === null ? -1 : q === null ? 1 : p - q) * (sort?.dir ?? 1) || rank.get(a.id)! - rank.get(b.id)!;
      });
      for (const g of list) {
        const left = kept(g.members, level);
        if (left === 0) continue;
        lines.push({ id: g.id, label: `${g.key || '(Blanks)'}(${left})`, cells: cols.map((w) => (w.value === null ? '' : shown(value(g.members, w), w.value))) });
        if (level < groups.length - 1 && !closed.has(g.id)) walk(g.members, level + 1, g.id);
      }
    };
    if (groups.length > 0) walk(all, 0, 'row-group');
    else if (values.length > 0) lines.push({ id: api.getDisplayedRowAtIndex(0)?.id ?? '', label: '', cells: cols.map((w) => (w.value === null ? '' : shown(value(all, w), w.value))) });
    if (api.getDisplayedRowCount() !== lines.length) return `${api.getDisplayedRowCount()} lines, want ${lines.length}`;
    for (const [i, l] of lines.entries()) {
      const x = api.getDisplayedRowAtIndex(i) as RowNode<Data>;
      const cells = displayed.slice(auto).map((c) => api.getCellValue({ rowNode: x, colKey: c, useFormatter: true }) ?? '');
      if (x.id !== l.id || x.rowIndex !== i || cells.join('|') !== l.cells.join('|')) return `line ${i} is ${x.id} ${cells.join('|')}\n    want ${l.id} ${l.cells.join('|')}`;
      const data = displayed.slice(auto).map((c) => { const v = x.aggData?.[c.getColId()]; return v === undefined ? 'missing' : v === null ? '' : typeof v === 'object' ? 'x' : String(v); });
      const bad = cols.findIndex((w, k) => (w.value === 'qty' || w.value === 'top') && data[k] !== l.cells[k]);
      if (bad >= 0) return `aggData of ${x.id}: ${data[bad]} in ${label(cols[bad])}, want ${l.cells[bad]}`;
      if (x.isExpandable() !== (groups.length > 0 && x.level < groups.length - 1)) return `${x.id} expandable: ${x.isExpandable()}`;
    }
    // the page
    const drawn = [...host.querySelectorAll<HTMLElement>('.ag-row[row-index]')].sort((a, b) => +a.getAttribute('row-index')! - +b.getAttribute('row-index')!);
    if (drawn.length !== lines.length) return `${drawn.length} rows drawn, want ${lines.length}`;
    for (const [i, el] of drawn.entries()) {
      const cells = [...el.querySelectorAll<HTMLElement>('.ag-cell')].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      const ids = cells.map((c) => c.getAttribute('col-id')).join();
      if (ids !== displayed.map((c) => c.getColId()).join()) return `row ${i} has cells ${ids}`;
      const title = auto ? cells[0].querySelector('.ag-group-value')!.textContent! + cells[0].querySelector('.ag-group-child-count')!.textContent! : '';
      const values = cells.slice(auto).map((c) => c.textContent);
      if (title !== lines[i].label || values.join('|') !== lines[i].cells.join('|')) return `drawn row ${i} ${title} ${values.join('|')}\n    want ${lines[i].label} ${lines[i].cells.join('|')}`;
    }
    const heads = [...host.querySelectorAll<HTMLElement>('.ag-header-cell')].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    const over = [...host.querySelectorAll<HTMLElement>('.ag-header-group-cell')].map((el) => ({ box: el.getBoundingClientRect(), text: el.querySelector('.ag-header-group-text')!.textContent!, open: el.getAttribute('aria-expanded') }));
    const single = options.removePivotHeaderRowWhenSingleValueColumn && values.length === 1;
    for (const [i, el] of heads.slice(auto).entries()) {
      const w = cols[i];
      const box = el.getBoundingClientRect();
      const above = over.filter((o) => o.box.left <= box.left + 1 && o.box.right >= box.right - 1).sort((a, b) => a.box.top - b.box.top);
      const path = [...above.map((o) => o.text), el.querySelector('.ag-header-cell-text')!.textContent];
      const { keys } = w;
      const sum = w.value !== null && (w.kind === 'group' && totalsAt ? TITLES[w.value].replace(/\(.*/, '(Total)') : TITLES[w.value]);
      const right = pivots.length === 0 ? [TITLES[w.value!]] : w.kind === 'row' ? [...(single ? [] : ['']), TITLES[w.value!]] : single && w.kind === '' ? keys : [...keys, sum || '-'];
      if (path.join('|') !== right.join('|')) return `header ${path.join('|')}, want ${right.join('|')}`;
      const states = above.map((o) => o.open).join();
      const open = above.map((_, d) => (w.kind === 'row' || d >= pivots.length - 1 || !closable(w.keys.slice(0, d + 1)) ? null : String(opened(w.keys.slice(0, d + 1))))).join();
      if (states !== open) return `header ${path.join('|')} is open ${states}, want ${open}`;
      if (Math.round(box.bottom) !== Math.round(heads[0].getBoundingClientRect().bottom)) return `header ${path.join('|')} ends elsewhere`;
      if (above.length > 0 && Math.round(above[above.length - 1].box.bottom) !== Math.round(box.top)) return `header ${path.join('|')} leaves a gap`;
    }
    return null;
  };

  const settleModel = () => {
    for (const id of closed) if (!alive(id)) closed.delete(id);
    if (!on || pivots.length === 0) return;
    if (pivots.join() !== madeFor) { madeFor = pivots.join(); flipped = new Set(); sort = null; before = []; fresh = true; }
    const all = passing();
    flipped = new Set([...flipped].filter((p) => under(all, p.split('|')).length > 0));
    if (sort && !canonical().some((w) => label(w) === sort!.by)) sort = null;
  };
  await settle();
  failed = errors();
  if (failed) failed = `at the start (${JSON.stringify(options)}): ${failed}`;
  const history: string[] = [];
  for (let i = 0; i < 40 && failed === null; i++) {
    const what = r.int(14);
    let did = '';
    if (what < 5) {
      const gone = r.chance(0.5) ? rows.filter(() => r.chance(0.12)) : [];
      const left = rows.filter((x) => !gone.includes(x));
      const update = left.filter(() => r.chance(0.2)).map((x) => ({ ...x, qty: r.int(50) - 10, ...(r.chance(0.3) ? { price: r.chance(0.2) ? null : r.int(400) / 4 } : {}), ...(r.chance(0.3) ? { year: r.pick([2001, 2002, 2010]), desk: r.pick(['Rates', 'FX', 'b', 'b-c', 'c']) } : {}) }));
      const add = r.chance(0.5) ? Array.from({ length: r.int(5) }, make) : [];
      rows = [...left.map((x) => update.find((u) => u.id === x.id) ?? x), ...add];
      did = `transaction +${add.length} -${gone.length} ~${update.length}`;
      if (r.chance(0.5)) api.applyTransaction({ add, remove: gone, update }); else { api.applyTransactionAsync({ add, remove: gone, update }); api.flushAsyncTransactions(); }
    } else if (what === 5) {
      const next = KEYS.filter((k) => !groups.includes(k)).sort(() => r.int(2) - 0.5).slice(0, r.int(3));
      did = `pivot by ${next}`;
      pivots = next;
      api.setPivotColumns(next);
    } else if (what === 6) {
      const had = groups;
      groups = KEYS.filter((k) => !pivots.includes(k)).sort(() => r.int(2) - 0.5).slice(0, r.int(3));
      for (const k of KEYS) if (groups.includes(k) !== had.includes(k)) { if (groups.includes(k)) hidden.add(k); else hidden.delete(k); }
      did = `group by ${groups}`;
      api.setRowGroupColumns(groups);
    } else if (what === 7) {
      const next = VALUES.filter(() => r.chance(0.45));
      // new ones come after those that stay
      values = [...values.filter((v) => next.includes(v)), ...next.filter((v) => !values.includes(v))];
      did = `values ${values}`;
      setValues(values);
    } else if (what === 8) {
      on = r.chance(0.8);
      did = `pivotMode ${on}`;
      api.setGridOption('pivotMode', on);
    } else if (what === 9) {
      min = r.chance(0.4) ? null : r.int(30) - 5;
      did = `filter ${min}`;
      api.setFilterModel(min === null ? null : { qty: { filterType: 'number', type: 'greaterThanOrEqual', filter: min } });
    } else if (what === 10) {
      const cols = api.getPivotResultColumns()?.filter((c) => c.getColDef().pivotValueColumn);
      if (!cols?.length) continue;
      const c = r.pick(cols);
      sort = { by: nameOf(c, pivots.length), dir: r.pick([1, -1]) };
      did = `sort ${JSON.stringify(sort)}`;
      api.applyColumnState({ state: [{ colId: c.getColId(), sort: sort.dir > 0 ? 'asc' : 'desc' }], defaultState: { sort: null } });
    } else if (what === 11) {
      const toggles = [...host.querySelectorAll<HTMLElement>('.ag-header-expand-icon')];
      if (toggles.length === 0) continue;
      const el = r.pick(toggles);
      const g = api.getProvidedColumnGroup(el.closest('.ag-header-group-cell')!.getAttribute('col-id')!.replace(/_\d+$/, ''))!;
      const path = g.getColGroupDef().pivotKeys!.join('|');
      did = `click group ${path}`;
      el.click();
      if (!flipped.delete(path)) flipped.add(path);
    } else if (what === 12) {
      const k = r.pick(KEYS);
      const dir = r.pick(['asc', 'desc'] as const);
      did = `pivotSort ${k} ${dir}`;
      if (pivots.includes(k) && descending.has(k) !== (dir === 'desc')) fresh = true;
      if (dir === 'desc') descending.add(k); else descending.delete(k);
      api.applyColumnState({ state: [{ colId: k, pivotSort: dir }] });
    } else {
      const el = r.pick([...host.querySelectorAll<HTMLElement>('.ag-row[aria-expanded] .ag-group-toggle')]);
      const id = el?.closest('.ag-row')!.getAttribute('row-id');
      if (!id || !on) continue;
      did = `click toggle ${id}`;
      el.click();
      if (!closed.delete(id)) closed.add(id);
    }
    history.push(did);
    settleModel();
    // half the time the page is painted before anything asks the api
    if (r.chance(0.5)) await settle(); else { api.getAllDisplayedColumns(); await settle(); }
    failed = errors();
    if (failed) failed = `step ${i}, ${did} (${JSON.stringify(options)}, groups ${groups}, pivots ${pivots}, values ${values}): ${failed}\n  before: ${history.slice(-5, -1).join('\n          ')}`;
  }
  api.destroy();
  host.remove();
  return failed;
}

/** Documented details that a random walk would not name. */
async function details(): Promise<string | null> {
  const host = document.createElement('div');
  host.style.cssText = 'width:600px;height:400px';
  document.body.append(host);
  const got: string[] = [];
  const is = (what: string, a: any, b: any) => { if (JSON.stringify(a) !== JSON.stringify(b)) got.push(`${what}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
  const events: string[] = [];
  const messages: string[] = [];
  const day = (n: number) => new Date(2024, 0, n);
  const row = (id: string, country: string, sport: string, year: number, gold: number) => ({ id, country, sport, year, gold, silver: gold * 2, day: day(year - 2000) });
  const api = createGrid<any>(host, {
    columnDefs: [
      { field: 'country', rowGroup: true }, { field: 'sport', pivot: true }, { field: 'year', pivot: true }, { field: 'day' },
      { field: 'gold', aggFunc: 'sum', width: 90, valueFormatter: (p) => (p.value == null ? '' : `#${p.value}`), cellClass: 'gold' }, { field: 'silver' },
    ],
    getRowId: (p) => p.data.id, pivotMode: true, pivotRowTotals: 'after', pivotMaxGeneratedColumns: 12,
    processPivotResultColDef: (d) => { if (d.pivotKeys!.includes('Diving')) d.cellClass = 'wet'; }, processPivotResultColGroupDef: (d) => { if (d.pivotKeys![0] === 'Diving') d.headerName = 'DIVE'; },
    rowData: [row('1', 'US', 'Skiing', 2002, 1), row('2', 'US', 'Diving', 2004, 2), row('3', 'NO', 'Skiing', 2002, 4), row('4', 'NO', 'Skiing', 2006, 0)],
  });
  const on = () => api.addGlobalListener((type: string, e: any) => { if (/^(columnPivot|columnValue|columnGroup|displayedColumns|pivotMax|sortChanged|modelUpdated)/.test(type)) events.push(type); if (e.message) messages.push(e.message); });
  const heard = async () => { await settle(); return events.splice(0).join(); };
  const ids = () => api.getAllDisplayedColumns().map((c) => c.getColId());
  await settle();
  on();
  const p = 'pivot_sport-year';
  is('ids', api.getPivotResultColumns()!.map((c) => c.getColId()), [`${p}_Diving-2004_gold`, `${p}_Diving_gold`, `${p}_Skiing-2002_gold`, `${p}_Skiing-2006_gold`, `${p}_Skiing_gold`, `PivotRowTotal_${p}__gold`]);
  is('closed', ids(), ['ag-Grid-AutoColumn', `${p}_Diving_gold`, `${p}_Skiing_gold`, `PivotRowTotal_${p}__gold`]);
  is('groups', api.getColumnGroupState().map((g) => `${g.groupId} ${g.open}`).sort(), ['PivotRowTotal__pivotGroup_gold false', 'pivotGroup_sport-year_Diving false', 'pivotGroup_sport-year_Diving-2004 false', 'pivotGroup_sport-year_Skiing false', 'pivotGroup_sport-year_Skiing-2002 false', 'pivotGroup_sport-year_Skiing-2006 false']);
  is('drawn', [...host.querySelectorAll('.ag-row')].map((r) => [...r.querySelectorAll('.ag-cell')].slice(1).map((c) => `${c.textContent}${c.classList.contains('gold') ? ' gold' : ''}${c.classList.contains('wet') ? ' wet' : ''}`).join('|')).sort(), ['#2 wet|#1 gold|#3 gold', '|#4 gold|#4 gold'].sort().map((x) => (x[0] === '|' ? ` wet${x}` : x)).sort());
  is('group headers', [...host.querySelectorAll('.ag-header-group-text')].map((h) => h.textContent), ['DIVE', 'Skiing', '']);
  api.setColumnGroupOpened('pivotGroup_sport-year_Skiing', true);
  is('open', ids(), ['ag-Grid-AutoColumn', `${p}_Diving_gold`, `${p}_Skiing-2002_gold`, `${p}_Skiing-2006_gold`, `PivotRowTotal_${p}__gold`]);
  is('events of opening', await heard(), 'displayedColumnsChanged,columnGroupOpened');
  is('focus', (host.querySelector<HTMLElement>('.ag-header-expand-icon[aria-expanded=true]')!.focus(), host.querySelector<HTMLElement>('.ag-header-expand-icon[aria-expanded=true]')!.click(), document.activeElement?.getAttribute('aria-label')), 'Open Skiing');
  api.setColumnGroupOpened('pivotGroup_sport-year_Skiing', true);
  await heard();
  const us = api.getRowNode('1')!;
  const c2 = api.getPivotResultColumn(['Skiing', '2002'], 'gold')!;
  is('found', [c2.getColId(), c2.isPrimary(), api.getPivotResultColumn(['Skiing', '1999'], 'gold'), api.getColumn(c2.getColId()) === c2], [`${p}_Skiing-2002_gold`, false, null, true]);
  is('a row in a result column', api.getCellValue({ rowNode: us, colKey: c2 }), 1);
  is('zero and nothing', ['US', 'NO'].map((c) => api.getCellValue({ rowNode: api.getRowNode(`row-group-country-${c}`)!, colKey: `${p}_Skiing-2006_gold` })), [null, 0]);

  // ticks: totals follow, a new key adds a column at the end of its group
  api.applyTransaction({ update: [row('1', 'US', 'Skiing', 2002, 9)] });
  is('events of a tick', await heard(), 'modelUpdated');
  is('ticked', api.getCellValue({ rowNode: api.getRowNode('row-group-country-US')!, colKey: c2 }), 9);
  const total = api.getColumn(`PivotRowTotal_${p}__gold`)!;
  api.moveColumns([total], 0);
  api.setColumnWidths([{ key: c2, newWidth: 133 }]);
  await heard();
  is('aggData before', api.getRowNode('row-group-country-NO')!.aggData![c2.getColId()], 4);
  api.applyTransaction({ add: [row('5', 'US', 'Skiing', 2001, 5), row('6', 'US', 'Archery', 2001, 5)] });
  is('after new keys', api.getPivotResultColumns()!.map((c) => c.getColId().replace(`${p}_`, '')), ['Archery-2001_gold', 'Archery_gold', 'Diving-2004_gold', 'Diving_gold', 'Skiing-2001_gold', 'Skiing-2002_gold', 'Skiing-2006_gold', 'Skiing_gold', 'PivotRowTotal__gold']);
  is('and where they went', api.getAllGridColumns().filter((c) => c.getColDef().pivotKeys).map((c) => c.getColId().replace(`${p}_`, '')), ['PivotRowTotal__gold', 'Diving-2004_gold', 'Diving_gold', 'Skiing-2002_gold', 'Skiing-2006_gold', 'Skiing_gold', 'Skiing-2001_gold', 'Archery-2001_gold', 'Archery_gold']);
  is('width stays', c2.getActualWidth(), 133);
  is('events of new keys', (await heard()).split(',').sort().join(), 'displayedColumnsChanged,modelUpdated');

  // a group without rows there says so, though nothing about the group itself changed
  is('aggData', [`${p}_Archery_gold`, `${p}_Skiing-2002_gold`].map((id) => api.getRowNode('row-group-country-NO')!.aggData![id]), [null, 4]);

  // state
  api.applyColumnState({ state: [{ colId: c2.getColId(), sort: 'desc' }] });
  is('sorted', [0, 1].map((i) => api.getDisplayedRowAtIndex(i)!.key), ['US', 'NO']);
  await heard();
  host.querySelector<HTMLElement>(`.ag-header-cell[col-id="${CSS.escape(c2.getColId())}"] .ag-header-cell-label`)!.click();
  is('next sort', [c2.getSort() ?? null, await heard()], [null, 'sortChanged,modelUpdated']);
  const state = api.getColumnState();
  is('state', [state.length, state.find((s) => s.colId === 'year')!.pivotIndex, state.find((s) => s.colId === 'gold')!.pivot, state.find((s) => s.colId === c2.getColId())!.width], [6 + 1 + 9, 1, false, 133]);
  api.setPivotColumns(['year']);
  is('events of pivoting', (await heard()).split(',').sort().join(), 'columnPivotChanged,displayedColumnsChanged,modelUpdated');
  is('one level', ids().slice(1).map((x) => x.replace('pivot_year_', '')), ['2001_gold', '2002_gold', '2004_gold', '2006_gold', 'PivotRowTotal__gold']);
  is('restored', api.applyColumnState({ state, applyOrder: true }), true);
  is('state again', api.getColumnState(), state);
  await heard();

  // definitions, titles and limits
  api.setGridOption('pivotMaxGeneratedColumns', 4);
  is('too many', [ids().length, (await heard()).includes('pivotMaxColumnsExceeded'), messages.length], [1, true, 1]);
  api.setGridOption('pivotMaxGeneratedColumns', undefined);
  api.setPivotColumns(['day']);
  is('dates', [...api.getPivotResultColumns()!.map((c) => c.getOriginalParent()!.getColGroupDef().headerName)], ['2024-01-01', '2024-01-02', '2024-01-04', '2024-01-06', '']);
  api.setValueColumns(['gold', 'silver']);
  is('events of values', (await heard()).includes('columnValueChanged'), true);
  is('two values', api.getPivotResultColumns()!.slice(0, 2).map((c) => api.getDisplayNameForColumn(c)), ['sum(Gold)', 'sum(Silver)']);
  // columns out of view get no cells until they are scrolled to
  const cells = () => [...host.querySelectorAll('.ag-row[row-index="0"] .ag-cell')].map((c) => +c.getAttribute('aria-colindex')!);
  is('first cells', [cells()[0], cells().length < ids().length], [1, true]);
  host.querySelector('.ag-body-viewport')!.scrollLeft = 1e6;
  await settle();
  is('last cells', [cells()[0] > 1, cells().at(-1), [...host.querySelectorAll('.ag-row[row-index="0"] .ag-cell')].at(-1)!.textContent], [true, ids().length, String(api.getCellValue({ rowNode: api.getDisplayedRowAtIndex(0)!, colKey: ids().at(-1)! }))]);
  is('headers follow', host.querySelectorAll('.ag-header-cell').length, cells().length);
  api.setGridOption('pivotMode', false);
  is('off', [ids().length, api.getPivotResultColumns(), (await heard()).split(',').sort().join()], [7, null, 'columnPivotModeChanged,displayedColumnsChanged,modelUpdated']);
  api.destroy();

  // different keys that spell the same id
  const twins = createGrid<any>(host, {
    columnDefs: [{ field: 'g', rowGroup: true }, { field: 'x', pivot: true }, { field: 'y', pivot: true }, { field: 'v', aggFunc: 'sum' }], pivotMode: true, pivotDefaultExpanded: -1, getRowId: (q) => q.data.id,
    rowData: [{ id: '1', g: 'g', x: 'a-b', y: 'c', v: 1 }],
  });
  const seen = () => twins.getPivotResultColumns()!.filter((c) => c.getColDef().pivotKeys!.length === 2).map((c) => [c.getColId(), c.getColDef().pivotKeys!.join('/'), twins.getCellValue({ rowNode: twins.getDisplayedRowAtIndex(0)!, colKey: c.getColId() })]);
  const id = 'pivot_x-y_a-b-c_v';
  is('one', seen(), [[id, 'a-b/c', 1]]);
  twins.applyTransaction({ add: [{ id: '2', g: 'g', x: 'a', y: 'b-c', v: 2 }] });
  is('its twin', seen(), [[`${id}_1`, 'a/b-c', 2], [id, 'a-b/c', 1]]);
  twins.applyTransaction({ remove: [{ id: '1' }] });
  is('alone', seen(), [[`${id}_1`, 'a/b-c', 2]]);
  // the only key of a group makes way for another: the new one belongs where the group is
  twins.applyTransaction({ add: [{ id: '3', g: 'g', x: 'z', y: 'k', v: 3 }] });
  twins.applyTransaction({ update: [{ id: '2', g: 'g', x: 'a', y: 'new', v: 2 }] });
  is('swapped', seen().map((x) => x[1]), ['a/new', 'z/k']);
  twins.setGridOption('columnDefs', [{ field: 'g', rowGroup: true }, { field: 'x', pivot: true, pivotComparator: (a, b) => (a < b ? 1 : -1) }, { field: 'v', aggFunc: 'sum' }]);
  twins.setPivotColumns([]);
  twins.setPivotColumns(['x']);
  is('comparator', twins.getPivotResultColumns()!.map((c) => c.getColDef().pivotKeys!.join()), ['z', 'a']);
  twins.destroy();
  host.remove();
  return got.length === 0 ? null : got.join('\n    ');
}

export async function pivots(from = 1): Promise<{ name: string; failed: string | null }[]> {
  const guard = async (what: string, run: () => Promise<string | null>) => { try { return { name: what, failed: await run() }; } catch (e) { return { name: what, failed: `threw ${(e as Error).stack}` }; } };
  return Promise.all([guard('details', details), ...Array.from({ length: 24 }, (_, i) => guard(`random ${from + i}`, () => random(from + i)))]);
}
