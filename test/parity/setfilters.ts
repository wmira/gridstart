/** Random use of set filters on one grid and then the other, with real keys and clicks. */
import { press, type Side, type Step } from './edits';
import { inSight, active, clickOn, compare, floatOf, headerOf, popup, TELLS, widgets } from './filters';
import type { dice } from './layout';

type Dice = ReturnType<typeof dice>;
const IDS = ['word', 'num', 'day', 'flag', 'list', 'path', 'obj', 'text'];
const SETS = IDS.slice(0, 7);
const WORDS = ['Tom', 'ann', null, 'Bo b', 'cy', 'tom', '', 'x1', 'Zed', 'ANN', 'tomato'];
const DAYS = [[2020, 0, 5], [2020, 0, 9], [2020, 10, 2], [2019, 2, 1], [2019, 0, 30]];
const row = (id: string, i: number): any => ({
  id, word: WORDS[i % 11], num: [3, 20, null, 1, 7.5, 3][i % 6], day: i % 7 === 6 ? null : new Date(...(DAYS[(i * 3) % 5] as [number, number, number])), flag: [true, false, null][i % 3],
  list: [['a', 'b'], ['b'], [], null, ['c', 'a']][i % 5], path: ['a/x', 'a/y', 'b/z', 'c', null, 'b/q/r'][i % 6], obj: i % 5 === 4 ? null : { k: `k${i % 4}`, n: ['one', 'two', 'three', 'four'][i % 4] }, text: `t${i % 4}`,
});
const data = (n: number, from = 0) => Array.from({ length: n }, (_, k) => row(`r${from + k}`, from + k));

function params(r: Dice, id: string): any {
  const p: any = {};
  if (r.chance(0.3)) p.buttons = r.pick([['apply'], ['apply', 'reset'], ['clear', 'apply', 'cancel'], ['reset'], ['clear', 'reset']]);
  if (r.chance(0.2)) p.closeOnApply = true;
  if (r.chance(0.15)) p.excelMode = r.pick(['windows', 'mac']);
  if (p.excelMode === 'mac') delete p.buttons;
  if (r.chance(0.1)) p.suppressMiniFilter = true;
  if (r.chance(0.1)) p.suppressSelectAll = true;
  if (r.chance(0.1) && !p.excelMode) p.defaultToNothingSelected = true;
  // in Excel's mode AG Grid closes the popup on the first letter with this
  if (r.chance(0.15) && !p.excelMode) p.applyMiniFilterWhileTyping = true;
  if (r.chance(0.15)) p.caseSensitive = true;
  if (r.chance(0.05)) p.readOnly = true;
  if (r.chance(0.1)) p.suppressSorting = true;
  if (r.chance(0.1)) p.debounceMs = 90;
  if (r.chance(0.1)) p.preservePreviousValues = true;
  if (id === 'word') {
    if (r.chance(0.2)) p.values = r.pick([['Tom', 'cy', null, 'new'], (q: any) => q.success(['ann', 'Tom'])]);
    if (r.chance(0.15)) p.textFormatter = (s: any) => (s == null ? s : String(s).toLowerCase().replace(/o/g, '0'));
    if (r.chance(0.15)) p.valueFormatter = ({ value }: any) => (value == null ? 'none' : `<${value}>`);
    if (r.chance(0.15)) p.comparator = (a: any, b: any) => String(b).localeCompare(String(a));
  }
  if (id === 'day' && r.chance(0.2)) p.treeList = false;
  if (id === 'path') Object.assign(p, { treeList: true, treeListPathGetter: (v: any) => (v == null ? null : v.split('/')) }, r.chance(0.3) ? { treeListFormatter: (k: any, level: number, up: any[]) => `${k}.${level}${up?.length ? up.join('') : ''}` } : {});
  if (id === 'obj') Object.assign(p, { keyCreator: ({ value }: any) => value?.k ?? null, valueFormatter: ({ value }: any) => value?.n ?? '(Blanks)' });
  return p;
}
function setup(r: Dice) {
  return { cols: IDS.map((field) => ({
    field, colId: field, width: 140, filter: field === 'text' ? 'agTextColumnFilter' : r.chance(0.5) ? true : 'agSetColumnFilter', floatingFilter: true, ...(field === 'obj' ? { valueFormatter: ({ value }: any) => value?.n ?? '' } : {}),
    filterParams: field === 'text' ? { debounceMs: 0 } : params(r, field),
  })), rows: r.pick([12, 40]) };
}
const options = (m: ReturnType<typeof setup>): any => ({ theme: 'legacy', suppressColumnVirtualisation: true, rowHeight: 30, headerHeight: 40, animateRows: false, getRowId: (p: any) => p.data.id, rowData: data(m.rows), columnDefs: m.cols });

const lines = () => [...(popup()?.querySelectorAll('.ag-virtual-list-item') ?? [])].filter(inSight);
const KEYS: Record<string, any[]> = { word: ['Tom', 'ann', null, 'cy', 'TOM', 'none', 'Zed'], num: ['3', '20', null, '1', '7.5'], day: ['2020-01-05', null, '2019-03-01'], flag: ['true', 'false', null], list: ['a', 'b', 'c', null], path: ['a/x', 'c', null, 'b/q/r'], obj: ['k0', 'k1', 'k2', null] };
const choose = (r: Dice, id: string): any => ({ filterType: 'set', values: KEYS[id].filter(() => r.chance(0.45)) });
const type = async (text: string) => { for (const c of text) await press(c); };

function step(r: Dice): Step {
  const id = r.pick(SETS), kind = r.int(40), n = r.int(9);
  if (kind < 5) return { name: `showColumnFilter ${id}`, run: ({ api }) => { api.hideColumnFilter(); api.showColumnFilter(id); } };
  if (kind < 6) return { name: 'hideColumnFilter', run: ({ api }) => api.hideColumnFilter() };
  if (kind < 17) return { name: `item ${n}`, run: () => { const all = lines(); return clickOn(all[n % Math.max(1, all.length)]?.querySelector('.ag-label')); } };
  if (kind < 20) return { name: `twist ${n}`, run: () => { const all = [...(popup()?.querySelectorAll('.ag-set-filter-group-icons') ?? [])].filter((x) => x.getClientRects().length > 0); return clickOn(all[n % Math.max(1, all.length)]); } };
  if (kind < 25) { const text = r.pick(['o', 'to', 'a', '2', 'j', 'x', 'b', 'q', 'zz', '0', 'T']); return { name: `search ${text}`, run: async () => { const at = popup()?.querySelector('.ag-mini-filter input'); if (!at) return; await clickOn(at); if (document.activeElement === at) await type(text); } }; }
  if (kind < 28) return { name: `button ${n}`, run: () => { const b = [...(popup()?.querySelectorAll('.ag-filter-apply-panel button') ?? [])]; return clickOn(b[n % Math.max(1, b.length)]); } };
  if (kind < 34) { const key = r.pick(['Tab', 'Tab', 'Enter', 'Enter', 'ArrowDown', 'ArrowDown', 'ArrowUp', ' ', ' ', 'Home', 'End', 'ArrowRight', 'ArrowLeft', 'Backspace', 'Escape']); const shift = key === 'Tab' && r.chance(0.4); return { name: `${shift ? 'shift ' : ''}${key}`, // AG Grid applies the same again on Enter in Excel's mode for the Mac
      run: ({ api }) => (popup()?.contains(document.activeElement) && !(key === 'Enter' && mac(api)) ? press(key, { shift }) : undefined) }; }
  if (kind < 36) { const m = Object.fromEntries([id, r.pick(SETS)].map((c) => [c, choose(r, c)])); return { name: `setFilterModel ${JSON.stringify(m)}`, run: ({ api }) => api.setFilterModel(n < 2 ? null : structuredClone(m)) }; }
  if (kind === 36) { const m = r.chance(0.2) ? null : choose(r, id); return { name: `setColumnFilterModel ${id} ${JSON.stringify(m)}`, run: async ({ api }) => { await api.setColumnFilterModel(id, structuredClone(m)); api.onFilterChanged(); } }; }
  if (kind === 37) { const m = r.chance(0.3) ? null : { filterType: 'text', type: 'equals', filter: r.pick(['t1', 't2']) }; return { name: `text ${m?.filter}`, run: async ({ api }) => { await api.setColumnFilterModel('text', m); api.onFilterChanged(); } }; }
  if (kind === 38) { const quickFilterText = r.pick(['', 'tom', 't1']); return { name: `quick ${quickFilterText}`, run: ({ api }) => api.setGridOption('quickFilterText', quickFilterText) }; }
  const i = r.int(30);
  return { name: `transaction ${i} ${n}`, run: ({ api }) => {
    const [a, b] = [api.getRowNode(`r${i}`), api.getRowNode(`r${i + 1}`)];
    api.applyTransaction({ ...(a ? { update: [{ ...row(a.id, i + n), word: n === 3 ? 'fresh' : row(a.id, i + n).word }] } : {}), ...(b ? { remove: [b.data] } : {}), add: data(2, 60 + i * 2 + n * 60).filter((d) => !api.getRowNode(d.id)) });
  } };
}
function look({ api, host, events }: Side) {
  const rows: string[] = [];
  api.forEachNodeAfterFilterAndSort((n: any) => rows.push(n.id));
  const sorted = (m: any) => JSON.stringify(m, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
  // choices have no order that matters, and in AG Grid it depends on whether rows changed since
  const plain = (m: any) => sorted(m && JSON.parse(JSON.stringify(m), (_, v) => (Array.isArray(v?.values) ? { ...v, values: v.values.map(String).sort() } : v)));
  const p = popup();
  const shown = (e: Element | null | undefined) => e != null && e.getClientRects().length > 0;
  const el = document.activeElement?.closest('.ag-virtual-list-item');
  return {
    // what is told first, the model set or what became of it, goes either way in AG Grid
    events: events.splice(0).sort(), rows: rows.join(' '), model: plain(api.getFilterModel()), any: api.isColumnFilterPresent(),
    items: lines().map((e) => { const c = e.querySelector('input')!; return `${(e.querySelector('.ag-label') ?? e).textContent!.trim()} ${c.indeterminate ? '~' : c.checked ? '+' : '-'}${c.disabled ? ' off' : ''}${e.getAttribute('aria-level') ? ` L${e.getAttribute('aria-level')} ${e.getAttribute('aria-expanded')}` : ''}`; }),
    popup: p ? widgets(p).filter((w) => !w.startsWith('checkbox')) : [], none: shown(p?.querySelector('.ag-filter-no-matches')),
    unapplied: p ? SETS.map((id) => `${id} ${plain(api.getColumnFilterModel(id, true))}`) : [],
    floats: IDS.map((id) => floatOf(host, id)!).map((x) => `${x.getAttribute('col-id')} ${widgets(x).map((w) => w.replace(/\) ([^"]*)"/, (_, l) => `) ${l.split(',').sort()}"`))}${x.querySelector('.ag-filter-active') ? ' active' : ''}`),
    heads: IDS.filter((id) => headerOf(host, id)?.matches('.ag-header-cell-filtered')).join(),
    active: el ? `item ${(el.querySelector('.ag-label') ?? el).textContent!.trim()}` : active(host),
  };
}
/** With other values to choose from, AG Grid closes the branches of a tree, lets go of the focus and leaves the button for applying as it was. Ours does not, and from there on the two are no longer the same. */
const cut = (a: any, b: any): boolean => (a.items.length < b.items.length && !a.items.some((x: string) => x.endsWith(' true')) && b.items.some((x: string) => x.endsWith(' true')))
  // whether some of what a branch stands for is left out counts for its Select All or not, by what was drawn before
  || (a.items.length === b.items.length && /L1/.test(a.items[0] ?? '') && a.items[0].startsWith('(Select All') && a.items[0] !== b.items[0] && a.items.slice(1).join() === b.items.slice(1).join() && /[-+~] L1/.test(a.items[0]) && (a.items[0].includes('~') || b.items[0].includes('~')))
  || (a.active === 'body' && b.active.startsWith('item ')) || (JSON.stringify(a.popup) === JSON.stringify(b.popup.map((x: string) => x.replace(/^button Apply$/, 'button Apply off'))) && b.popup.includes('button Apply') && b.model === '{}');
const mac = (api: any): boolean => { const id = popup() && document.querySelector('.ag-has-menu-open')?.closest('[col-id]')?.getAttribute('col-id'); return !!id && api.getColumnDef(id)?.filterParams?.excelMode === 'mac'; };
export const setFilters = (libs: any[], from: number, runs: number, steps: number) => compare({ base: 91000, cut, tells: { ...TELLS, filterChanged: (e: any) => `changed ${e.source} ${e.columns.map((c: any) => c.getColId()).sort()} ${e.afterFloatingFilter ?? ''} ${e.afterDataChange ?? ''}` }, setup, step, options, look }, libs, from, runs, steps);
