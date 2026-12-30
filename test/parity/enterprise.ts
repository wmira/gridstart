/**
 * Grouping, pivoting and selecting in groups against AG Grid Enterprise. Only ever compares what the two do: its source
 * stays unread. Needs a licence, so it is left out where there is none.
 */
import * as ag from 'ag-grid-community';
import { AllEnterpriseModule, LicenseManager } from 'ag-grid-enterprise';
import * as own from '../../src/index';
import { batches } from './batches';
import { edits } from './edits';
import { ranges } from './ranges';
import { play } from './selection';
import { setFilters } from './setfilters';
import { customTotals } from './customtotals';
import { groupEdits } from './groupedit';
import { multiFilters, panels } from './panels';
import { flashes } from './flashes';
import { sticky } from './sticky';
import { rowDrags } from './rowdrags';
import { tipsAround, tooltips } from './tooltips';
import { pages } from './pages';
import { details } from './details';
import { trees } from './trees';
import { servers } from './server';
import { exports } from './exports';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
const LIBS: Lib[] = [ag as any, own as any];
const frame = () => new Promise((ok) => requestAnimationFrame(ok));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const settle = async () => { await wait(50); await frame(); await frame(); await wait(15); await frame(); };
const WATCH = new Set(['rowDataUpdated', 'modelUpdated', 'sortChanged', 'filterChanged', 'cellValueChanged', 'rowGroupOpened', 'expandOrCollapseAll', 'columnRowGroupChanged', 'columnValueChanged', 'columnPivotChanged', 'columnPivotModeChanged', 'columnGroupOpened']);

function dice(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (n: number) => Math.floor(next() * n);
  return { int, chance: (p: number) => next() < p, pick: <X,>(xs: readonly X[]): X => xs[int(xs.length)] };
}
type Dice = ReturnType<typeof dice>;
interface Data { id: string; region: string | null; desk: string; year: number; side: string; qty: number; price: number | null }
const KEYS = ['region', 'desk', 'year', 'side'] as const;
const FUNCS = ['sum', 'min', 'max', 'count', 'avg', 'first', 'last'];
const data = (r: Dice, id: string): Data => ({
  id, region: r.pick(['EMEA', 'APAC', 'amer', 'a-b', null]), desk: r.pick(['Rates', 'FX', 'Credit']), year: r.pick([2001, 2002, 2010]), side: r.pick(['Buy', 'Sell']),
  qty: r.int(50) - 10, price: r.chance(0.15) ? null : r.int(400) / 4,
});

const show = (x: any): string => JSON.stringify(x, (_, v) => (v === undefined ? '<undefined>' : v)) ?? 'undefined';
const plain = (v: any): any => (v === null || v === undefined ? null : typeof v === 'object' ? plain(v.toNumber?.() ?? v.value) : typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);
/** AG Grid also lists the nameless groups it pads its header with, by numbers that depend on everything before. */
const columnGroups = (api: any): any[] => api.getColumnGroupState().filter((g: any) => !/^\d+$/.test(g.groupId));
interface Side { api: any; host: HTMLElement; events: string[] }
const isGroup = (id: string) => id.startsWith('row-group');

/** Which rows and columns groups have, for the runs that are about that. */
const LAYOUT: Record<string, (r: Dice) => any> = {
  groupDisplayType: (r) => r.pick(['singleColumn', 'multipleColumns', 'multipleColumns', 'groupRows']),
  groupTotalRow: (r) => r.pick([undefined, 'top', 'bottom', 'bottom']), grandTotalRow: (r) => r.pick([undefined, 'top', 'bottom', 'pinnedTop', 'pinnedBottom']),
  groupHideParentOfSingleChild: (r) => r.pick([false, true, 'leafGroupsOnly']), groupHideOpenParents: (r) => r.chance(0.4), showOpenedGroup: (r) => r.chance(0.5),
  groupSuppressBlankHeader: (r) => r.chance(0.5), groupHideColumnsUntilExpanded: (r) => r.chance(0.5),
};
const layoutOf = (r: Dice, p: number) => Object.fromEntries(Object.entries(LAYOUT).filter(() => r.chance(p)).map(([k, f]) => [k, f(r)]));

/** A function of the page, with a name for the list of what was done. */
const called = <F,>(name: string, f: F): F => Object.assign(f as any, { toJSON: () => name });
const byKey = called('keys backwards', ({ nodeA: a, nodeB: b }: any) => (a.key < b.key ? 1 : a.key > b.key ? -1 : 0));
const rowAgg = called('count and sum', ({ nodes }: any) => {
  const of = (k: string) => nodes.reduce((s: number, n: any) => s + ((n.group ? n.aggData[k] : n.data[k]) ?? 0), 0);
  return { qty: of('qty') * 2, price: nodes.length, id: `${nodes.length} in it` };
});
/** Options about what groups add up to, which of them show and in what order. */
const TOTALS: Record<string, (r: Dice) => any> = {
  suppressAggFilteredOnly: (r) => r.chance(0.7), groupMaintainOrder: (r) => r.chance(0.7), initialGroupOrderComparator: (r) => (r.chance(0.7) ? byKey : undefined),
  groupAggFiltering: (r) => r.pick([true, true, called('leaf groups', (p: any) => !!p.node.leafGroup), called('top groups', (p: any) => p.node.level === 0), called('rows', (p: any) => !p.node.group), false]),
  getGroupRowAgg: (r) => (r.chance(0.5) ? rowAgg : undefined), applyQuickFilterBeforePivotOrAgg: (r) => r.chance(0.4),
};
const totalsOf = (r: Dice, p: number) => Object.fromEntries(Object.entries(TOTALS).filter(() => r.chance(p)).map(([k, f]) => [k, f(r)]));

function look({ api, host, events }: Side): Record<string, any> {
  const cols: any[] = api.getAllDisplayedColumns();
  const ids = cols.map((c) => c.getColId());
  const lines = Array.from({ length: api.getDisplayedRowCount() }, (_, i) => api.getDisplayedRowAtIndex(i));
  // with a column for each level, AG Grid leaves out the names of groups that skipped a level, and in the rows below them
  const odd = (n: any): boolean => n && n.level >= 0 && ((n.group && n.rowGroupColumn && api.getRowGroupColumns().indexOf(n.rowGroupColumn) !== n.level) || odd(n.parent));
  // and in pivot mode those of groups whose first group gives way to its only row, which has no line there
  const lost = api.isPivotMode() && api.getGridOption('groupHideOpenParents') && api.getGridOption('groupHideParentOfSingleChild');
  const names = (n: any, id: string, v: any) => (id.startsWith('ag-Grid-AutoColumn-') && (lost || odd(n)) ? '-' : v);
  const all: string[] = [];
  api.forEachNode((n: any) => all.push(n.id));
  const texts = (el: Element) => Object.fromEntries([...el.querySelectorAll('.ag-cell')].map((c) => {
    const value = c.querySelector('.ag-group-value');
    return [c.getAttribute('col-id')!, value ? `${value.textContent}${c.querySelector('.ag-group-child-count')?.textContent ?? ''}` : c.textContent];
  }));
  return {
    // expanding everything updates AG Grid's model twice
    events: events.splice(0).filter((e, i, all) => e !== 'modelUpdated' || all[i - 1] !== e), pivotMode: api.isPivotMode(),
    roles: [api.getRowGroupColumns(), api.getPivotColumns(), api.getValueColumns()].map((x: any[]) => x.map((c) => c.getColId()).join()).join(' | '),
    results: api.getPivotResultColumns()?.map((c: any) => c.getColId()) ?? null,
    columns: ids, widths: cols.map((c) => `${c.getColId()} ${c.getActualWidth()}`),
    // without groups AG Grid does not redraw a value column's header when pivot mode comes or goes
    headers: [...host.querySelectorAll('.ag-header-cell[col-id]')].map((h) => `${h.getAttribute('col-id')} ${h.querySelector('.ag-header-cell-text')?.textContent}`)
      .map((x) => (api.getRowGroupColumns().length === 0 && !api.getPivotResultColumns() ? x.replace(/ \w+\((.*)\)$/, ' $1') : x)).sort(),
    groupHeaders: [...host.querySelectorAll('.ag-header-group-cell-with-group')].map((h) => `${h.getAttribute('col-id')} ${h.querySelector('.ag-header-group-text')?.textContent}`).sort(),
    groupState: columnGroups(api).map((g: any) => `${g.groupId} ${g.open}`),
    // AG Grid's total rows go on counting the rows their groups had once, and stay open or closed as those were
    lines: lines.map((n) => `${n.id} ${n.level} ${n.group} ${n.key} ${n.field} ${n.footer ? '' : n.expanded} ${n.rowIndex} ${n.leafGroup} ${n.footer ? '' : n.allChildrenCount} ${n.isExpandable()} ${n.parent?.id} ${!!n.footer} ${n.uiLevel}`),
    pinned: ['Top', 'Bottom'].map((w) => Array.from({ length: api[`getPinned${w}RowCount`]() }, (_, i) => { const n = api[`getPinned${w}Row`](i); return `${n.id} ${cols.map((c) => show(plain(api.getCellValue({ rowNode: n, colKey: c })))).join()}`; })),
    values: lines.map((n) => `${n.id} ${cols.map((c) => show(names(n, c.getColId(), plain(api.getCellValue({ rowNode: n, colKey: c }))))).join()}`),
    totals: lines.filter((n) => n.group).map((n) => `${n.id} ${Object.entries(n.aggData ?? {}).map(([k, v]) => `${k}=${show(plain(v))}`).sort().join()}`),
    order: all, state: api.getColumnState().map((s: any) => `${s.colId} ${s.width} ${s.hide} ${s.sort} ${s.sortIndex} ${s.aggFunc} ${s.rowGroup} ${s.rowGroupIndex} ${s.pivot} ${s.pivotIndex}`),
    drawn: [...host.querySelectorAll('.ag-row[row-index]')].sort((a, b) => +a.getAttribute('row-index')! - +b.getAttribute('row-index')!).slice(0, ids.length > 0 ? 15 : 0).map((el) => `${el.getAttribute('row-id')} ${el.classList.contains('ag-row-group')} ${el.getAttribute('aria-expanded')} ${el.classList.contains('ag-full-width-row') ? `wide ${el.querySelector('.ag-group-value')?.textContent}${el.querySelector('.ag-group-child-count')?.textContent ?? ''}` : show(ids.map((c) => names(lines[+el.getAttribute('row-index')!], c, texts(el)[c])))}`),
  };
}

/** How often AG Grid had to be asked to look again. */
let again = 0;
const brief = (t: any) => [...(t.remove ?? []).map((d: Data) => `-${d.id}`), ...(t.update ?? []).map((d: Data) => `~${row(d)}`), ...(t.add ?? []).map((d: Data) => `+${row(d)}`)].join(' ');
const row = (d: Data) => `${d.id}(${d.region}/${d.desk}/${d.year}/${d.side}/${d.qty}/${d.price})`;
type Step = { name: string; run: (s: Side) => any };
function step(r: Dice, rows: Map<string, Data>, fresh: () => string, pivot: boolean, layouts: boolean, totals = false): Step {
  if (totals && r.chance(0.12)) { const o = totalsOf(r, 0.25); return { name: `options ${show(o)}`, run: ({ api }) => { api.updateGridOptions(o); } }; }
  if (totals && r.chance(0.15)) {
    const m = { ...(r.chance(0.6) && { qty: { filterType: 'number', type: r.pick(['greaterThan', 'lessThan']), filter: r.int(80) } }), ...(r.chance(0.4) && { price: { filterType: 'number', type: 'greaterThan', filter: r.int(60) } }), ...(r.chance(0.3) && { side: { filterType: 'text', type: 'contains', filter: r.pick(['B', 'S', 'u']) } }) };
    return { name: `filter ${JSON.stringify(m)}`, run: ({ api }) => api.setFilterModel(m) };
  }
  if (totals && r.chance(0.08)) { const text = r.pick(['', '1', '2', 'b', '4 1']); return { name: `quick ${text}`, run: ({ api }) => api.setGridOption('quickFilterText', text) }; }
  if (layouts && r.chance(0.2)) { const o = layoutOf(r, 0.25); return { name: `options ${show(o)}`, run: ({ api }) => { api.updateGridOptions(o); } }; }
  const kind = r.int(pivot ? 24 : 18);
  const at = r.int(12);
  const some = (n: number) => { const ids = [...rows.keys()]; return ids.length === 0 ? [] : [...new Set(Array.from({ length: n }, () => r.pick(ids)))]; };
  if (kind < 5) {
    const t: any = {};
    const gone = r.chance(0.4) ? some(1 + r.int(4)) : [];
    for (const id of gone) rows.delete(id);
    if (gone.length > 0) t.remove = gone.map((id) => ({ id }));
    const upd = r.chance(0.8) ? some(1 + r.int(5)) : [];
    if (upd.length > 0) t.update = upd.map((id) => { const d = r.chance(0.6) ? { ...rows.get(id)!, qty: r.int(50) - 10, price: r.int(400) / 4 } : data(r, id); rows.set(id, d); return d; });
    if (r.chance(0.5)) t.add = Array.from({ length: 1 + r.int(3) }, () => { const d = data(r, fresh()); rows.set(d.id, d); return d; });
    const own = () => ({ ...t, update: t.update?.map((d: Data) => ({ ...d })), add: t.add?.map((d: Data) => ({ ...d })) });
    return { name: `transaction ${brief(t)}`, run: ({ api }) => { api.applyTransaction(own()); } };
  }
  if (kind === 5) {
    const [id] = some(1);
    if (id === undefined) return { name: 'nothing', run: () => {} };
    const [col, value] = r.pick<[keyof Data, any]>([['price', r.int(400) / 4], ['price', r.int(400) / 4], ['qty', r.int(50) - 10], ['desk', r.pick(['Rates', 'FX', 'Credit'])]]);
    rows.set(id, { ...rows.get(id)!, [col]: value });
    return { name: `${id} ${col} setDataValue ${value}`, run: ({ api }) => { api.getRowNode(id).setDataValue(col, value); } };
  }
  if (kind === 6) {
    const kept = [...rows.values()].filter(() => r.chance(0.85)).map((d) => (r.chance(0.3) ? { ...d, qty: r.int(50) - 10 } : d));
    if (r.chance(0.5)) kept.push(data(r, fresh()));
    rows.clear();
    for (const d of kept) rows.set(d.id, d);
    return { name: `rowData ${kept.map(row).join(' ')}`, run: ({ api }) => api.setGridOption('rowData', kept.map((d) => ({ ...d }))) };
  }
  if (kind === 7 || kind === 8) { const m = r.chance(0.35) ? null : { qty: { filterType: 'number', type: 'greaterThan', filter: r.int(35) - 5 } }; return { name: `filter ${JSON.stringify(m)}`, run: ({ api }) => api.setFilterModel(m) }; }
  if (kind === 9 || kind === 10) {
    const dir = r.pick(['asc', 'desc', null]);
    const which = r.int(100);
    const colId = r.pick(['ag-Grid-AutoColumn', 'qty', 'price', 'n', 'region']);
    return { name: `sort ${pivot ? `result ${which} or ` : ''}${colId} ${dir}`, run: ({ api }) => {
      const made = api.getPivotResultColumns();
      api.applyColumnState({ state: [{ colId: made?.length && colId !== 'ag-Grid-AutoColumn' ? made[which % made.length].getColId() : colId, sort: dir }], defaultState: { sort: null } });
    } };
  }
  if (kind === 11) { const open = r.chance(0.6); return { name: `expandAll ${open}`, run: ({ api }) => (open ? api.expandAll() : api.collapseAll()) }; }
  if (kind === 12 || kind === 13) { const open = r.chance(0.7); return { name: `line ${at} expand ${open}`, run: ({ api }) => { const n = api.getDisplayedRowAtIndex(at); if (n?.isExpandable()) n.setExpanded(open); } }; }
  if (kind === 14 || kind === 15) {
    const cols = [...KEYS].sort(() => r.int(3) - 1).slice(0, r.int(4));
    return { name: `group by ${cols}`, run: ({ api }) => api.setRowGroupColumns(cols) };
  }
  if (kind === 16) { const f = r.pick(FUNCS); const c = r.pick(['qty', 'price', 'n']); return { name: `${c} aggFunc ${f}`, run: ({ api }) => api.setColumnAggFunc(c, f) }; }
  if (kind === 17) { const cols = r.pick([['qty'], ['qty', 'price'], ['price', 'n'], ['n'], []]); return { name: `values ${cols}`, run: ({ api }) => api.setValueColumns(cols) }; }
  if (kind < 21) { const cols = [...KEYS].sort(() => r.int(3) - 1).slice(0, r.int(3)); return { name: `pivot by ${cols}`, run: ({ api }) => api.setPivotColumns(cols) }; }
  if (kind === 21) { const on = r.chance(0.7); return { name: `pivotMode ${on}`, run: ({ api }) => api.setGridOption('pivotMode', on) }; }
  const open = r.chance(0.6);
  const which = r.int(100);
  return { name: `column group ${which} open ${open}`, run: ({ api }) => { const g = columnGroups(api); if (g.length > 0) api.setColumnGroupOpened(g[which % g.length].groupId, open); } };
}

async function run(seed: number, steps: number, pivot: boolean, layouts = false, totals = false): Promise<string | null> {
  const r = dice(seed + (pivot ? 5000 : 0) + (layouts ? 9000 : 0) + (totals ? 21000 : 0));
  let n = 0;
  const fresh = () => `r${n++}`;
  const rows = new Map(Array.from({ length: [6, 14, 40][seed % 3] }, () => { const d = data(r, fresh()); return [d.id, d] as const; }));
  const group = r.pick([['region'], ['region', 'desk'], ['desk', 'side']]);
  const across = pivot ? r.pick([['year'], ['year', 'side'], ['side']]).filter((k) => !group.includes(k)) : [];
  const options = {
    groupDefaultExpanded: r.pick([0, 1, -1]),
    ...(pivot ? { pivotMode: true, ...(r.chance(0.3) && { pivotRowTotals: r.pick(['before', 'after']) }), ...(r.chance(0.25) && { pivotColumnGroupTotals: r.pick(['before', 'after']) }), ...(r.chance(0.2) && { suppressExpandablePivotGroups: true }),
      ...(r.chance(0.3) && { enableStrictPivotColumnOrder: true }), ...(r.chance(0.3) && { removePivotHeaderRowWhenSingleValueColumn: true }), ...(r.chance(0.5) && { pivotDefaultExpanded: r.pick([1, -1]) }) } : {}),
    ...(r.chance(0.2) && { suppressAggFuncInHeader: true }), ...(layouts && layoutOf(r, 0.5)), ...(layouts && r.chance(0.3) && { groupAllowUnbalanced: true }),
    ...(totals && totalsOf(r, 0.35)), ...(totals && r.chance(0.3) && { grandTotalRow: 'bottom' }), ...(totals && r.chance(0.2) && { groupTotalRow: 'bottom' }),
  };
  const columnDefs = () => [
    ...KEYS.map((field) => ({ field, width: 80, rowGroup: group.includes(field), pivot: across.includes(field), ...(totals && { filter: 'agTextColumnFilter' }) })), { field: 'id', width: 60 },
    { field: 'qty', aggFunc: 'sum', width: 90, filter: 'agNumberColumnFilter' }, { field: 'price', aggFunc: 'avg', width: 90, ...(totals && { filter: 'agNumberColumnFilter' }), valueFormatter: (p: any) => (p.value == null ? '' : Number(p.value).toFixed(2)) },
    { colId: 'n', headerName: 'N', field: 'qty', width: 70, aggFunc: 'count' },
  ];
  const defs = columnDefs;
  const box = document.createElement('div');
  box.style.cssText = 'display:flex;gap:8px';
  document.body.append(box);
  const sides = LIBS.map(({ createGrid }): Side => {
    const host = document.createElement('div');
    host.style.cssText = 'width:1500px;height:520px;flex:none';
    box.append(host);
    const events: string[] = [];
    const api = createGrid(host, { theme: 'legacy', rowHeight: 25, headerHeight: 30, groupHeaderHeight: 25, animateRows: false, suppressColumnVirtualisation: true, columnDefs: defs(), rowData: [...rows.values()].map((d) => ({ ...d })), getRowId: (p: any) => p.data.id, ...options });
    api.addGlobalListener((type: string, e: any) => { if (WATCH.has(type)) events.push(type === 'rowGroupOpened' ? `${type} ${e.node.id} ${e.expanded}` : type); });
    return { api, host, events };
  });
  await wait(700);
  for (const s of sides) s.events.length = 0;
  const history = [`options ${show({ group, across, ...options })}`];
  let failed: string | null = null;
  let before: string[] = [];
  const compare = (what: string) => {
    const [a, b] = sides.map(look);
    // with several options at once AG Grid may update its model once more before it filters again
    if (totals) for (const x of [a, b]) x.events = x.events.filter((e: string, i: number) => e !== 'modelUpdated' || x.events[i + 1] !== 'filterChanged');
    // while there are no keys to make columns of, AG Grid's row totals keep the names and the sort they had with other pivot columns
    if (b.results?.length && b.results.every((id: string) => id.startsWith('PivotRowTotal_')) && a.results?.length === b.results.length) {
      const named = a.results.map((id: string, i: number) => [id, b.results[i]]);
      const old = new Set(named.filter(([x, y]: string[]) => x !== y).map(([x]: string[]) => x));
      a.state = a.state.map((s: string) => { const cells = s.split(' '); if (old.has(cells[0])) cells[3] = cells[4] = 'null'; return cells.join(' '); });
      for (const k of Object.keys(a)) if (k !== 'events') a[k] = JSON.parse(named.reduce((s: string, [x, y]: string[]) => s.replaceAll(x, y), JSON.stringify(a[k]) ?? 'null'));
    }
    const was = before;
    before = [a, b].map((x) => x.order.join(' ').replaceAll('row-group-', '#'));
    for (const k of Object.keys(a)) {
      if (show(a[k]) === show(b[k])) continue;
      const at = Array.isArray(a[k]) && Array.isArray(b[k]) ? Math.max(0, Array.from({ length: Math.max(a[k].length, b[k].length) }).findIndex((_, j) => show(a[k][j]) !== show(b[k][j]))) : -1;
      return `${what}: ${k}\n    ag:  ${show(at < 0 ? a[k] : a[k].slice(at, at + 5)).slice(0, 600)}\n    own: ${show(at < 0 ? b[k] : b[k].slice(at, at + 5)).slice(0, 600)}${['lines', 'order'].includes(k) ? `\n    ag was  ${was[0]}\n    ag now  ${before[0]}\n    own was ${was[1]}\n    own now ${before[1]}\n    totals  ${show(a.totals.slice(0, 4))}` : ''}\n  after: ${history.slice(0, 1)}\n         ${history.slice(1).slice(-Number((globalThis as any).STEPS ?? 7)).join('\n         ')}`;
    }
    return null;
  };
  failed = compare('at first');
  let regrouped = false;
  for (let k = 0; k < steps && failed === null; k++) {
    const s = step(r, rows, fresh, pivot, layouts, totals);
    // AG Grid sorts rows that are in no group in among the groups, here they stay in front
    if ((options as any).groupAllowUnbalanced && /^sort/.test(s.name)) continue;
    history.push(s.name);
    for (const side of sides) try {
      s.run(side);
      // Regrouping puts AG Grid's groups in the order of the data, until a row joins one of them: then they jump
      // back to the order they were made in. gridstart's stay where they are. This puts both in the order of the data.
      // Which rows name the hidden groups they are in, AG Grid does not look at again for a row that comes to be the first.
      if ((regrouped || side.api.getGridOption('groupHideOpenParents')) && /^(transaction|rowData|filter)/.test(s.name)) side.api.refreshClientSideRowModel('group');
      // AG Grid decides whether a filter goes by rows or totals when the filter is set, or the pivot. When a column
      // gets or loses its total later, only gridstart follows.
      const model = side.api.getFilterModel();
      if (pivot && /^(values|\w+ aggFunc)/.test(s.name) && 'qty' in model) { side.api.setFilterModel(null); side.api.setFilterModel(model); }
    } catch (e) { side.events.push(`threw ${(e as Error).message}`); }
    regrouped ||= /^(group by|pivotMode|options)/.test(s.name);
    await settle();
    // with no groups and no row left by the filter, AG Grid ignores every change of the pivot columns, so that is where this ends
    const [theirs, ours] = sides.map((x) => x.api.getPivotColumns().map((c: any) => c.getColId()).join());
    if (/^pivot by/.test(s.name) && theirs !== ours && sides.every((x) => x.api.getRowGroupColumns().length === 0 && !x.events.some((e) => e.startsWith('threw')))) {
      let left = 0;
      sides[0].api.forEachNodeAfterFilter((n: any) => { if (!n.group) left++; });
      if (left === 0) break;
    }
    // without groups AG Grid does not filter by value columns at all when groups are to be filtered; here the rows still are
    if (totals && !sides[0].api.isPivotMode() && sides[0].api.getRowGroupColumns().length === 0 && sides[0].api.getGridOption('groupAggFiltering') && sides[0].api.isAnyFilterPresent()) break;
    // a group column that waited for a group to open goes on waiting in AG Grid when it comes to be the first
    const front = `ag-Grid-AutoColumn-${sides[1].api.getRowGroupColumns()[0]?.getColId()}`;
    const [group1, group2] = sides.map((x) => x.api.getAllDisplayedColumns().some((c: any) => c.getColId() === front));
    if (layouts && !group1 && group2 && sides[0].api.getGridOption('groupHideColumnsUntilExpanded')) break;
    failed = compare(`step ${k}`);
    if (failed !== null && (layouts || totals)) {
      // now and then AG Grid leaves a name or a total as it was before; what counts is what it says when asked to look again
      sides[0].api.refreshClientSideRowModel('group');
      sides[0].api.redrawRows();
      await settle();
      for (const x of sides) x.events.length = 0;
      if (compare('again') === null) { failed = null; again++; }
    }
  }
  for (const { api } of sides) api.destroy();
  box.remove();
  return failed;
}

const many = (from: number, pivot: boolean, layouts = false, totals = false) => Promise.all(Array.from({ length: (globalThis as any).ONLY ? 1 : 16 }, async (_, i) => ({ name: `run ${from + i}`, failed: await run(from + i, 30, layouts ? (from + i) % 4 === 0 : pivot, layouts, totals).catch((e) => `threw ${e.stack ?? e}`) })));
const WHOLE = [ag, { createGrid: (host: any, o: any) => own.createGrid(host, o, { modules: [own.AllEnterpriseModule] }) }];
Object.assign(globalThis, {
  entPanels: (from: number) => panels(WHOLE, from, (globalThis as any).ONLY ? 1 : 6, 30),
  entMulti: (from: number) => multiFilters(WHOLE, from, (globalThis as any).ONLY ? 1 : 6, 30),
  entFilters: (from: number) => setFilters(WHOLE, from, (globalThis as any).ONLY ? 1 : 6, 30),
  LIBS,
  entTotals: (from: number) => many(from, false, false, true).then((all) => { console.log(`entTotals: AG Grid looked again ${again} times`); return all; }),
  entCustomTotals: (from: number) => customTotals(LIBS, from, (globalThis as any).ONLY ? 1 : 24, 16),
  entGroupEdits: (from: number) => groupEdits(LIBS, from, (globalThis as any).ONLY ? 1 : 6, 40),
  entExports: (from: number) => exports(LIBS, from, (globalThis as any).ONLY ? 1 : 24, 12, true),
  entExcel: (from: number) => exports(LIBS, from, (globalThis as any).ONLY ? 1 : 24, 12, true, true),
  entServer: (from: number) => servers(LIBS, from, (globalThis as any).ONLY ? 1 : 10, 25),
  entTrees: (from: number) => trees(LIBS, from, (globalThis as any).ONLY ? 1 : 15, 30),
  entDetails: (from: number) => details(LIBS, from, (globalThis as any).ONLY ? 1 : 8, 30),
  entPages: (from: number) => pages(LIBS, from, (globalThis as any).ONLY ? 1 : 8, 40, true),
  entTooltips: async (from: number) => [...(from % 12 === 1 && !(globalThis as any).ONLY ? await tipsAround(LIBS) : []), ...await tooltips(LIBS, from, (globalThis as any).ONLY ? 1 : 4, 14, true)],
  entRowDrags: (from: number) => rowDrags(LIBS, from, (globalThis as any).ONLY ? 1 : 6, 7, true),
  entFlashes: (from: number) => flashes(LIBS, from, (globalThis as any).ONLY ? 1 : 16, 16, true),
  entSticky: (from: number) => sticky(LIBS, from, (globalThis as any).ONLY ? 1 : 12, 40),
  // before any grid, and never written into the bundle
  license(key: string) { LicenseManager.setLicenseKey(key); ag.ModuleRegistry.registerModules([ag.AllCommunityModule, AllEnterpriseModule]); },
  entEdits: (from: number) => edits(LIBS as any, from, (globalThis as any).ONLY ? 1 : 6, (globalThis as any).ONLY ? 30 : 30, batches),
  entRanges: (from: number) => ranges(LIBS, from, (globalThis as any).ONLY ? 1 : 3, (globalThis as any).ONLY ? 30 : 30),
  entGroups: (from: number) => many(from, false), entPivots: (from: number) => many(from, true), entLayouts: (from: number) => many(from, false, true).then((all) => { console.log(`entLayouts: AG Grid looked again ${again} times`); return all; }), entSelection: (from: number) => play(LIBS, from, (globalThis as any).ONLY ? 1 : 24, 40, true),
});
