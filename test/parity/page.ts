/** The same page code, run against AG Grid Community and gridstart side by side. */
import * as ag from 'ag-grid-community';
import * as own from '../../src/index';
import { edits } from './edits';
import { filters } from './filters';
import { focuses } from './focus';
import { groups } from './groups';
import { layouts } from './layout';
import { sizes } from './sizes';
import { heights } from './heights';
import { pages } from './pages';
import { exports } from './exports';
import { pivots } from './pivots';
import { scenarios } from './scenarios';
import { play } from './selection';
import { selectGroups } from './selectgroups';
import { flashes } from './flashes';
import { themes } from './themes';
import { rowDrags } from './rowdrags';
import { tooltips } from './tooltips';

ag.ModuleRegistry.registerModules([ag.AllCommunityModule]);
type Lib = { createGrid: (host: HTMLElement, options: any) => any };
const LIBS: Lib[] = [ag as any, own as any];
/** Events compared; the two may differ in others, such as AG Grid's focus events. */
const WATCH = new Set(['gridReady', 'firstDataRendered', 'rowDataUpdated', 'modelUpdated', 'asyncTransactionsFlushed', 'sortChanged', 'filterChanged', 'cellValueChanged', 'newColumnsLoaded', 'columnVisible', 'columnHeaderClicked', 'cellClicked', 'rowClicked']);
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const frame = () => new Promise((ok) => requestAnimationFrame(ok));
/** Long enough for both grids to have raised their events and drawn, however slow the frames are. */
const settle = async () => { await wait(60); await frame(); await frame(); await wait(20); await frame(); };

function random(seed: number) {
  let s = seed * 2654435761 >>> 0;
  const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (n: number) => Math.floor(next() * n);
  return { next, int, pick: <X,>(xs: readonly X[]): X => xs[int(xs.length)], chance: (p: number) => next() < p };
}
type R = ReturnType<typeof random>;

const NAMES = ['Bob', 'alice', 'Al', 'ALICE', 'zed', 'Émile', 'bob', '', ' ', 'a b', 'Zoe', null, undefined];
const SECTORS = ['Tech', 'Energy', 'Bonds', 'FX', null];
const row = (r: R, id: string) => ({
  id, name: r.pick(NAMES), sector: r.pick(SECTORS), qty: r.chance(0.1) ? null : r.int(40) - 10, price: r.chance(0.1) ? undefined : r.int(2000) / 8,
  day: r.chance(0.1) ? null : new Date(2020 + r.int(3), r.int(12), 1 + r.int(28), r.chance(0.3) ? 13 : 0), iso: r.chance(0.1) ? null : `202${r.int(4)}-0${1 + r.int(9)}-1${r.int(10)}`,
  live: r.pick([true, false, null]), deep: r.chance(0.1) ? null : { x: r.int(9) },
});
type Data = ReturnType<typeof row>;

class Badge {
  el = document.createElement('i');
  init(p: any) { this.el.className = 'badge'; this.refresh(p); }
  getGui() { return this.el; }
  refresh(p: any) { this.el.textContent = `${p.prefix}${p.valueFormatted ?? p.value}/${p.data.id}`; return true; }
}
/** What a page might switch to: other columns, another order, sorts and widths in the definitions. */
const otherDefs = (r: R) => {
  const keep = columnDefs().filter(() => r.chance(0.8)).map((d) => ({ ...d, ...(r.chance(0.2) ? { sort: r.pick(['asc', 'desc', null]) } : {}), ...(r.chance(0.2) ? { width: 100 + r.int(100) } : {}), ...(r.chance(0.2) ? { hide: r.chance(0.5) } : {}) }));
  return r.chance(0.5) ? keep : keep.sort(() => r.next() - 0.5);
};
const columnDefs = () => [
  { field: 'id', filter: 'agTextColumnFilter' },
  { field: 'name', filter: true },
  { field: 'sector', filter: 'agTextColumnFilter', filterParams: { caseSensitive: true }, cellClassRules: { hot: (p: any) => p.value === 'Tech' } },
  { field: 'qty', filter: 'agNumberColumnFilter', comparator: (a: any, b: any) => Math.abs(a ?? 0) - Math.abs(b ?? 0) },
  { field: 'price', filter: 'agNumberColumnFilter', valueFormatter: (p: any) => (p.value == null ? '-' : p.value.toFixed(2)), cellStyle: (p: any) => ({ color: p.value > 100 ? 'red' : 'blue' }) },
  { field: 'day', filter: 'agDateColumnFilter' },
  { field: 'iso', filter: 'agDateColumnFilter' },
  { field: 'live', comparator: (a: any, b: any, x: any, y: any, desc: boolean) => (a ? 1 : 0) - (b ? 1 : 0) || ((x.data.qty ?? 0) - (y.data.qty ?? 0)) * (desc ? -1 : 1) },
  { colId: 'badge', field: 'price', cellRenderer: Badge, cellRendererParams: { prefix: '#' }, flex: 1, minWidth: 90, sortable: false },
  { field: 'deep.x', filter: 'agNumberColumnFilter', filterParams: { inRangeInclusive: true, includeBlanksInLessThan: true } },
  { headerName: 'Value', colId: 'value', filter: 'agNumberColumnFilter', valueGetter: (p: any) => p.data.qty * (p.data.price ?? 0) },
  { headerName: 'Twice', valueGetter: (p: any) => p.getValue('value') * 2, cellRenderer: (p: any) => `<b>${p.value}</b>` },
];
const IDS = ['badge', 'id', 'name', 'sector', 'qty', 'price', 'day', 'iso', 'live', 'deep.x', 'value', '0'];

function filterFor(r: R, id: string): any {
  const text = ['id', 'name', 'sector'].includes(id);
  const date = id === 'day' || id === 'iso';
  const scalar = ['equals', 'notEqual', 'lessThan', 'lessThanOrEqual', 'greaterThan', 'greaterThanOrEqual', 'inRange', 'blank', 'notBlank'];
  // AG Grid's dates have no "or equal" types
  const types = text ? ['contains', 'notContains', 'equals', 'notEqual', 'startsWith', 'endsWith', 'blank', 'notBlank'] : date ? scalar.filter((t) => !t.endsWith('OrEqual')) : scalar;
  const one = () => {
    const type = r.pick(types);
    const filterType = text ? 'text' : date ? 'date' : 'number';
    if (type === 'blank' || type === 'notBlank') return { filterType, type };
    if (text) return { filterType, type, filter: r.pick(['a', 'AL', 'e', 'bob', '1', 'Tech', 'T', 'nothing']) };
    if (date) return { filterType, type, dateFrom: `2020-0${1 + r.int(9)}-11`, dateTo: type === 'inRange' ? `2022-0${1 + r.int(9)}-12` : null };
    const at = r.int(30) - 5;
    return { filterType, type, filter: at, ...(type === 'inRange' ? { filterTo: at + r.int(60) } : {}) };
  };
  if (r.chance(0.65)) return one();
  const a = one();
  return { filterType: a.filterType, operator: r.pick(['AND', 'OR']), conditions: [a, one()] };
}

/** `own` gives each grid its private copy of a row, the same one each time. */
interface Side { api: any; host: HTMLElement; events: string[]; own: (d: any) => any }
const copies = () => { const seen = new WeakMap(); return (d: any) => { if (!seen.has(d)) seen.set(d, structuredClone(d)); return seen.get(d); }; };
const copyTx = (t: any, own: (d: any) => any) => ({ ...t, ...Object.fromEntries(['add', 'update', 'remove'].filter((k) => t[k]).map((k) => [k, t[k].map(own)])) });
type Step = { name: string; run: (s: Side) => any };

/** One random step. Everything it needs is drawn here, so both grids get the very same call. */
function step(r: R, model: Map<string, Data>, fresh: () => string, byId: boolean, seen: { rows: boolean }): Step {
  seen.rows ||= model.size > 0;
  const ids = [...model.keys()];
  const find = (api: any, id: string) => { if (byId) return api.getRowNode(id); let hit: any; api.forEachNode((n: any) => { if (n.data.id === id) hit = n; }); return hit; };
  const edit = (id: string) => { const d = { ...model.get(id)!, ...(r.chance(0.5) ? { price: r.int(2000) / 8, qty: r.int(40) - 10 } : { ...row(r, id) }) };
    // without ids a row is its data object, so the page edits that object and passes it again
    if (!byId) { patches.push([model.get(id)!, d]); return model.get(id)!; }
    model.set(id, d);
    return d;
  };
  const patches: [Data, Data][] = [];
  const patch = (own: (d: any) => any) => { for (const [d, next] of patches) Object.assign(own(d), next); };
  const some = (n: number) => { const ids = [...model.keys()]; return [...new Set(Array.from({ length: Math.min(n, ids.length) }, () => r.pick(ids)))]; };
  const tx = () => {
    const t: any = {};
    const gone = r.chance(0.4) ? some(r.int(6)) : [];
    if (gone.length > 0) t.remove = gone.map((id) => (byId ? { id } : model.get(id)));
    const upd = r.chance(0.8) ? some(1 + r.int(12)).filter((id) => !gone.includes(id)) : [];
    if (upd.length > 0) t.update = upd.map(edit);
    for (const id of gone) model.delete(id);
    if (r.chance(0.5)) {
      t.add = Array.from({ length: 1 + r.int(4) }, () => { const d = row(r, fresh()); model.set(d.id, d); return d; });
      if (r.chance(0.4)) t.addIndex = r.int(model.size + 5);
    }
    return t;
  };
  const res = (x: any) => x && { add: x.add.map((n: any) => n.id), remove: x.remove.map((n: any) => n.id), update: x.update.map((n: any) => n.id) };
  const kind = r.int(18);
  if (kind === 16) {
    const defs = otherDefs(r);
    if (r.chance(0.5)) return { name: `columnDefs ${defs.map((d: any) => `${d.colId ?? d.field ?? d.headerName}${d.sort === undefined ? '' : ` ${d.sort}`}${d.hide === undefined ? '' : ` hide:${d.hide}`}${d.width ? ` ${d.width}` : ''}`)}`, run: ({ api }) => api.setGridOption('columnDefs', defs.map((d) => ({ ...d }))) };
    return { name: 'columnDefs reset', run: ({ api }) => api.setGridOption('columnDefs', columnDefs()) };
  }
  if (kind === 17) {
    const id = r.pick(IDS);
    const n = r.int(250);
    return r.pick<Step>([
      { name: `setColumnWidths ${id} ${n}`, run: ({ api }) => api.setColumnWidths([{ key: id, newWidth: n }]) },
      { name: `moveColumns ${id} to ${n % 8}`, run: ({ api }) => { if (api.getColumn(id)) api.moveColumns([id], n % 8); } },
      { name: `applyColumnState order from ${id}`, run: ({ api }) => api.applyColumnState({ state: [{ colId: id }, { colId: 'price', hide: n % 2 === 0 }], applyOrder: true }) },
      { name: 'resetColumnState', run: ({ api }) => api.resetColumnState() },
    ]);
  }
  if (kind < 4) { const t = tx(); return { name: `applyTransaction ${JSON.stringify({ add: t.add?.length, addIndex: t.addIndex, remove: t.remove?.length, update: t.update?.length })}`, run: ({ api, own }) => { patch(own); return res(api.applyTransaction(copyTx(t, own))); } }; }
  if (kind < 6) {
    const jobs = Array.from({ length: 1 + r.int(4) }, tx);
    const flush = r.chance(0.5);
    return { name: `applyTransactionAsync x${jobs.length}${flush ? ' + flush' : ''}`, run: ({ api, events, own }) => { patch(own); jobs.forEach((t, i) => api.applyTransactionAsync(copyTx(t, own), (x: any) => events.push(`callback ${i} ${JSON.stringify(res(x))}`))); if (flush) api.flushAsyncTransactions(); } };
  }
  if (kind < 9) {
    const state = [...new Set(Array.from({ length: 1 + r.int(3) }, () => r.pick(IDS)))].map((colId, sortIndex) => ({ colId, sort: r.pick(['asc', 'desc', null] as const), sortIndex }));
    if (r.chance(0.1)) state.push({ colId: 'nope', sort: 'asc', sortIndex: 9 });
    const defaultState = r.chance(0.8) ? { sort: null } : undefined;
    return { name: `applyColumnState ${JSON.stringify({ state, defaultState })}`, run: ({ api }) => api.applyColumnState({ state, defaultState }) };
  }
  // until its first row arrives AG Grid queues filter models, because it does not know the column types yet
  if (kind < 12) {
    if (!seen.rows) return { name: 'nothing', run: () => null };
    const m: any = r.chance(0.25) ? null : {};
    if (m) for (let i = 1 + r.int(2); i > 0; i--) { const id = r.pick(['id', 'name', 'sector', 'qty', 'price', 'day', 'iso', 'deep.x', 'value', 'live']); m[id] = filterFor(r, id); }
    return { name: `setFilterModel ${JSON.stringify(m)}`, run: ({ api }) => api.setFilterModel(m) };
  }
  if (kind === 12) {
    const id = r.pick(IDS.slice(0, 11));
    const shift = r.chance(0.4);
    return { name: `click header ${id}${shift ? ' with shift' : ''}`, run: ({ host }) => { host.querySelector(`.ag-header-cell[col-id="${id}"] .ag-header-cell-label`)?.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: shift })); } };
  }
  if (kind === 13) {
    if (r.chance(0.3) || ids.length === 0) {
      const id = r.pick(IDS);
      const on = r.chance(0.7);
      return { name: `setColumnsVisible ${id} ${on}`, run: ({ api }) => api.setColumnsVisible([id], on) };
    }
    const id = r.pick(ids);
    const qty = r.int(40);
    if (byId) model.set(id, { ...model.get(id)!, qty });
    return { name: `setDataValue ${id} qty ${qty}`, run: ({ api }) => find(api, id).setDataValue('qty', qty) };
  }
  if (kind === 14) {
    const keep = ids.filter(() => r.chance(0.8));
    if (r.chance(0.5)) keep.sort(() => r.next() - 0.5);
    const data = keep.map((id) => (r.chance(0.3) ? edit(id) : model.get(id)!));
    for (let i = r.int(5); i > 0; i--) data.splice(r.int(data.length + 1), 0, row(r, fresh()));
    model.clear();
    for (const d of data) model.set(d.id, d);
    return { name: `rowData x${data.length}`, run: ({ api, own }) => api.setGridOption('rowData', data.map(own)) };
  }
  if (r.chance(0.5)) { const at = r.int(60); return { name: `ensureIndexVisible ${at}`, run: ({ api }) => { if (at < api.getDisplayedRowCount()) api.ensureIndexVisible(at, 'top'); } }; }
  return { name: 'click a cell', run: ({ host }) => { host.querySelector('.ag-row[row-index="1"] .ag-cell[col-id="id"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true })); } };
}

/** firstDataRendered follows drawing, whose moment differs; the rest must come in the same order. */
const events = (all: string[], defs: boolean) => ({
  // new column definitions make AG Grid drop filters that were no longer active, and it raises filterChanged for that too
  events: all.filter((e) => e !== 'firstDataRendered' && !(defs && e === 'filterChanged')), drew: all.includes('firstDataRendered'),
});

const cellText = (el: Element): string => {
  const box = el.querySelector<HTMLInputElement>('input[type=checkbox]');
  return box ? (box.indeterminate ? '[?]' : box.checked ? '[x]' : '[ ]') : el.textContent!.trim();
};

/** Everything a page can see of a grid. Flexed widths have a test of their own: AG Grid notices late that its scrollbar came or went. */
function look({ api, host }: Side): Record<string, any> {
  const order: string[] = [];
  api.forEachNodeAfterFilterAndSort((n: any) => order.push(n.id));
  const source: string[] = [];
  api.forEachNode((n: any) => source.push(n.id));
  const filtered: string[] = [];
  api.forEachNodeAfterFilter((n: any) => filtered.push(n.id));
  const body = host.getBoundingClientRect();
  const drawn: Record<string, any> = {};
  const tops: Record<string, number> = {};
  for (const el of host.querySelectorAll('.ag-row[row-index]')) {
    const box = el.getBoundingClientRect();
    if (box.height === 0 || box.bottom < body.top + 60 || box.top > body.bottom - 20) continue;
    tops[el.getAttribute('row-index')!] = Math.round(box.top - body.top);
    drawn[el.getAttribute('row-index')!] = [el.getAttribute('row-id'), el.getAttribute('aria-rowindex'), ...[...el.querySelectorAll('.ag-cell')]
      .sort((a, b) => +a.getAttribute('aria-colindex')! - +b.getAttribute('aria-colindex')!)
      .map((c) => `${c.getAttribute('col-id')}=${cellText(c)}${c.classList.contains('hot') ? '!' : ''}${(c as HTMLElement).style.color}`)].join('|');
  }
  const probe = api.getDisplayedRowAtIndex(3);
  const data: any[] = [];
  api.forEachNode((n: any) => data.push(n.data));
  return {
    count: api.getDisplayedRowCount(), order: order.join(), source: source.join(), filtered: filtered.join(), drawn, tops, data,
    model: Object.entries(api.getFilterModel()).sort(([a], [b]) => (a < b ? -1 : 1)), anyFilter: api.isAnyFilterPresent(),
    columns: api.getAllDisplayedColumns().map((c: any) => `${c.getColId()}:${c.getFlex() ? 'flex' : c.getActualWidth()}`).join(),
    state: api.getColumnState().map((s: any) => ({ colId: s.colId, width: s.flex ? 'flex' : s.width, hide: s.hide, sort: s.sort, sortIndex: s.sortIndex, aggFunc: s.aggFunc, rowGroup: s.rowGroup, rowGroupIndex: s.rowGroupIndex, flex: s.flex })),
    headers: [...host.querySelectorAll('.ag-header-cell')].sort((a, b) => +a.getAttribute('aria-colindex')! - +b.getAttribute('aria-colindex')!)
      .map((h) => `${h.getAttribute('col-id')} ${h.querySelector('.ag-header-cell-text')!.textContent} ${h.getAttribute('aria-sort')}`),
    node: probe && { id: probe.id, rowIndex: probe.rowIndex, rowTop: probe.rowTop, rowHeight: probe.rowHeight, level: probe.level, displayed: probe.displayed, group: !!probe.group, data: probe.data, parent: probe.parent.id },
    values: probe && IDS.filter((id) => api.getColumn(id)).map((colKey) => [api.getCellValue({ rowNode: probe, colKey }), api.getCellValue({ rowNode: probe, colKey, useFormatter: true })]),
  };
}

const show = (x: any): string => JSON.stringify(x, (_, v) => (v === undefined ? '<undefined>' : v !== v ? '<NaN>' : v)) ?? 'undefined';
function difference(a: any, b: any): string | null {
  // scrolled to the end, rows may sit a scrollbar's height apart
  for (const k of Object.keys(a.tops)) if (Math.abs(a.tops[k] - b.tops[k]) <= 16) b.tops[k] = a.tops[k];
  for (const k of Object.keys(a)) if (show(a[k]) !== show(b[k])) {
    if (k === 'drawn' && show(a.data) !== show(b.data)) continue;
    if (k === 'drawn') for (const at of new Set([...Object.keys(a.drawn), ...Object.keys(b.drawn)])) if (a.drawn[at] !== b.drawn[at]) return `drawn row ${at}\n    ag:  ${a.drawn[at]}\n    own: ${b.drawn[at]}`;
    if (Array.isArray(a[k]) && Array.isArray(b[k]) && k !== 'events') for (let i = 0; i < Math.max(a[k].length, b[k].length); i++) if (show(a[k][i]) !== show(b[k][i])) return `${k}[${i}]\n    ag:  ${show(a[k][i])}\n    own: ${show(b[k][i])}`;
    return `${k}\n    ag:  ${show(a[k]).slice(0, 1500)}\n    own: ${show(b[k]).slice(0, 1500)}`;
  }
  return null;
}

async function run(seed: number, steps: number): Promise<{ seed: number; steps: number; failed: string | null; kinds: string[] }> {
  const r = random(seed);
  let n = 0;
  const fresh = () => `r${n++}`;
  const model = new Map<string, Data>();
  for (let i = [0, 5, 60, 300][seed % 4]; i > 0; i--) { const d = row(r, fresh()); model.set(d.id, d); }
  const rowData = [...model.values()];
  const byId = seed % 4 !== 2 || seed % 3 !== 0;
  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex;gap:8px;margin-bottom:8px';
  document.body.append(wrap);
  const sides = LIBS.map(({ createGrid }) => {
    const host = document.createElement('div');
    host.style.cssText = 'width:2300px;height:460px;flex:none';
    wrap.append(host);
    const events: string[] = [];
    const own = copies();
    const api = createGrid(host, {
      theme: 'legacy', columnDefs: columnDefs(), rowData: rowData.map(own), getRowId: byId ? (p: any) => p.data.id : undefined, rowHeight: 30, headerHeight: 40,
      suppressColumnVirtualisation: true, animateRows: false, asyncTransactionWaitMillis: 20, accentedSort: seed % 3 === 2, onGridReady: () => events.push('gridReady'),
    });
    api.addGlobalListener((type: string) => { if (WATCH.has(type) && type !== 'gridReady') events.push(type); });
    return { api, host, events, own } as Side;
  });
  const kinds: string[] = [];
  const check = (what: string, returned: any[]): string | null => {
    const seen = sides.map((s, i) => ({ returned: returned[i], ...events(s.events.splice(0), what.includes('columnDefs')), ...look(s) }));
    const d = difference(seen[0], seen[1]);
    return d && `${what}: ${d}`;
  };
  await wait(600);
  for (let i = 0; i < 40 && rowData.length > 0 && sides.some((s) => !s.events.includes('firstDataRendered')); i++) await wait(100);
  let failed: string | null = check('after createGrid', [null, null]);
  let done = 0;
  const history: string[] = [];
  const seen = { rows: false };
  for (; done < steps && failed === null; done++) {
    const s = step(r, model, fresh, byId, seen);
    history.push(s.name);
    kinds.push(s.name.split(' ')[0]);
    const returned = sides.map((side) => { try { return s.run(side); } catch (e) { return `threw ${(e as Error).message}`; } });
    // reading straight after the call must already see its effect
    const now = sides.map(({ api }) => { const ids: string[] = []; api.forEachNodeAfterFilterAndSort((x: any) => ids.push(x.id)); return ids.join(); });
    const [x, y] = now.map((o) => o.split(','));
    const at = x.findIndex((id, i) => id !== y[i]);
    const cells = (id: string) => `${id} ${sides[0].api.getRowNode(id)?.sourceRowIndex} ${IDS.map((colKey) => { const v = sides[0].api.getCellValue({ rowNode: sides[0].api.getRowNode(id), colKey }); return Object.is(v, -0) ? '-0' : show(v); }).join()}`;
    if (now[0] !== now[1]) failed = `step ${done}, ${s.name}: order right after the call, sorted by ${sides.map(({ api }) => api.getColumnState().filter((c: any) => c.sort).map((c: any) => `${c.colId} ${c.sort} ${c.sortIndex}`).join(', ')).join(' | ')}\n    ag:  ${now[0].slice(0, 300)}\n    own: ${now[1].slice(0, 300)}\n    first at ${at}, lengths ${x.length} ${y.length}: ${x[at] && cells(x[at])} | ${y[at] && cells(y[at])}`;
    await settle();
    failed ??= check(`step ${done}, ${s.name}`, returned);
  }
  if (failed !== null) failed += `\n  before: ${history.slice(-5, -1).join('\n          ')}`;
  for (const { api } of sides) api.destroy();
  if (failed === null && [...wrap.children].some((h) => h.querySelector('.ag-row'))) failed = 'rows left in the page after destroy';
  wrap.remove();
  return { seed, steps: done, failed, kinds };
}
Object.assign(globalThis, { AG: ag, OWN: own, rowDrags: (from: number, runs = 6) => rowDrags(LIBS as any, from, (globalThis as any).ONLY ? 1 : runs, 7), tooltips: (from: number, runs = 4) => tooltips(LIBS as any, from, runs, 14), flashes: (from: number, runs = 16) => flashes(LIBS as any, from, runs, 16), themes: (from: number, runs = 12) => themes(LIBS as any, from, runs), exports: (from: number, runs = 40) => exports(LIBS, from, runs, 12), fixed: () => scenarios(LIBS, show), groups, pivots, selectGroups, keys: (from: number, runs = 8) => focuses(LIBS, from, runs, 40), edits: (from: number, runs = 8) => edits(LIBS, from, runs, 30), filters: (from: number, runs = 6) => filters(LIBS, from, runs, 30), sizes: (from: number, runs = 24) => sizes(LIBS, from, runs, 12), heights: (from: number, runs = 12) => heights(LIBS, from, runs, 30), pages: (from: number, runs = 8) => pages(LIBS, from, runs, 40), layout: (from: number, runs = 9) => layouts(LIBS, from, runs, 25), selection: (from: number) => play(LIBS, from, 24, 40, false), parity: (seeds: number[], steps: number) => Promise.all(seeds.map((s) => run(s, steps))) });
