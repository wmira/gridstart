/** Random use of menus, the side bar with its panels, the column chooser and the drop zones, and of multi filters, on one grid and then the other, with real keys, clicks and drags. */
import { press, type Side, type Step } from './edits';
import { clickOn, compare, floatOf, frame, inSight, TELLS as FILTER_TELLS, wait, widgets } from './filters';
import { input } from './focus';
import type { dice } from './layout';

type Dice = ReturnType<typeof dice>;
const shown = (e: Element | null | undefined): e is Element => e != null && !e.closest('.ag-hidden') && e.getClientRects().length > 0;
const all = (sel: string, from: ParentNode = document) => [...from.querySelectorAll(sel)].filter((e) => shown(e) && inSight(e));
const nth = <X,>(xs: X[], n: number): X | undefined => xs[n % Math.max(1, xs.length)];
const signs = (el: Element | null | undefined) => (el ? all('.ag-icon', el).map((i) => i.className.replace(/ag-icon-?/g, '').trim()).join('+') : '');
const text = (el: Element | null | undefined) => el?.textContent?.trim() ?? '';
const sorted = (m: any) => JSON.stringify(m, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

// ── menus and panels ───────────────────────────────────────────────────────────────────────────

const IDS = ['g', 'h', 'q', 'z', 'w', 'p'];
const data = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, g: ['a', 'b', 'c'][i % 3], h: ['x', 'y'][i % 2], q: i * 3 % 7, z: `z${i % 4}`, w: i % 5, p: i }));
function setup(r: Dice) {
  const col = (field: string, more: any = {}) => {
    const c: any = { field, colId: field, filter: r.chance(0.5) ? r.pick([true, 'agSetColumnFilter', 'agTextColumnFilter']) : undefined, ...more };
    for (const [k, p] of [['enableRowGroup', 0.6], ['enablePivot', 0.5], ['enableValue', 0.5], ['lockVisible', 0.06], ['suppressColumnsToolPanel', 0.06], ['suppressFiltersToolPanel', 0.06], ['suppressHeaderMenuButton', 0.06], ['suppressHeaderContextMenu', 0.05], ['suppressMovable', 0.06], ['lockPinned', 0.05]] as const) if (r.chance(p)) c[k] = true;
    if (r.chance(0.1)) c.sortable = false;
    if (r.chance(0.12)) c.hide = true;
    if (r.chance(0.08)) c.mainMenuItems = r.pick([['pinSubMenu', 'separator', 'autoSizeAll'], [{ name: 'Mine', action: () => {} }, 'sortAscending'], []]);
    return c;
  };
  const cols = [{ headerName: 'X', groupId: 'x', children: [col('g', r.chance(0.4) ? { rowGroup: true } : {}), col('h', r.chance(0.2) ? { rowGroup: true } : r.chance(0.2) ? { pivot: true } : {})] }, col('q', r.chance(0.5) ? { aggFunc: 'sum' } : {}), col('z'), { headerName: 'Y', groupId: 'y', openByDefault: r.chance(0.5), children: [col('w'), col('p', r.chance(0.3) ? { columnGroupShow: 'open' } : {})] }];
  const panel = (id: string, params?: any) => (params ? { id, labelKey: id, labelDefault: id === 'columns' ? 'Columns' : 'Filters', iconKey: id, toolPanel: id === 'columns' ? 'agColumnsToolPanel' : 'agFiltersToolPanel', toolPanelParams: params } : id);
  const flags = (names: string[], p: number) => Object.fromEntries(names.filter(() => r.chance(p)).map((n) => [n, true]));
  return { cols, more: {
    ...(r.chance(0.85) ? { sideBar: r.pick<any>([true, 'columns', { toolPanels: ['columns', 'filters'], defaultToolPanel: r.pick(['columns', 'filters']), position: r.pick(['left', 'right']) },
      { toolPanels: [panel('columns', flags(['suppressRowGroups', 'suppressValues', 'suppressPivots', 'suppressPivotMode', 'suppressColumnFilter', 'suppressColumnSelectAll', 'suppressColumnExpandAll', 'contractColumnSelection', 'suppressSyncLayoutWithGrid'], 0.2)), panel('filters', flags(['suppressExpandAll', 'suppressFilterSearch', 'suppressSyncLayoutWithGrid'], 0.25))], defaultToolPanel: 'columns' }]) } : {}),
    ...(r.chance(0.5) ? { rowGroupPanelShow: r.pick(['always', 'onlyWhenGrouping']) } : {}), ...(r.chance(0.4) ? { pivotPanelShow: r.pick(['always', 'onlyWhenPivoting']) } : {}),
    ...(r.chance(0.2) ? { pivotMode: true } : {}), ...(r.chance(0.25) ? { columnMenu: 'legacy' } : {}), ...(r.chance(0.3) ? { cellSelection: true } : {}), ...(r.chance(0.1) ? { functionsReadOnly: true } : {}),
  } };
}
const options = (m: ReturnType<typeof setup>): any => ({
  theme: 'legacy', suppressColumnVirtualisation: true, rowHeight: 30, headerHeight: 40, animateRows: false, suppressColumnMoveAnimation: true, getRowId: (p: any) => p.data.id, rowData: data, columnDefs: m.cols, defaultColDef: { width: 120 }, ...m.more,
});

/** What is on top of all else, which is all there is to click then: the rest is covered here and there, and not the same in both. */
const top = (): ParentNode => all('.ag-popup > *, .ag-popup-child, .ag-dialog').at(-1) ?? document;
const topMenu = () => all('.ag-menu').findLast((m) => all('.ag-menu-option', m).length > 0);
// the clipboard is the browser's, and files come later
const LATER = /^export/i;
const SKIP = /copy|cut|paste|export|csv|excel|pin row/i;
const entries = () => { const m = topMenu(); return m ? all('.ag-menu-option', m).filter((o) => !SKIP.test(text(o))) : []; };
async function rightClick(el: Element | null | undefined): Promise<void> {
  if (!el) return;
  const b = el.getBoundingClientRect();
  // with a real one the mouse is over the entries that show there, not the same in both
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 8, clientY: b.top + 8, button: 2 }));
  await frame(); await wait(12);
}
// the browser's own menu would keep all that comes after it to itself
addEventListener('contextmenu', (e) => e.preventDefault());
const head = (host: HTMLElement, id: string) => host.querySelector(`.ag-header-cell[col-id="${id}"]:not(.ag-floating-filter)`);
const mid = (el: Element) => { const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; };
/** Into a zone, behind all that is in it: how big that is differs. */
async function drag(from: Element | undefined, to: Element | undefined): Promise<void> {
  if (!from || !to) return;
  const z = to.getBoundingClientRect();
  const [a, b] = [mid(from), { x: z.right - 8, y: z.bottom - 5 }];
  const mouse = (type: string, x: number, y: number) => input('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  await mouse('mousePressed', a.x, a.y);
  for (const [x, y] of [[a.x + 4, a.y + 4], [a.x + 9, a.y + 7], [b.x - 3, b.y - 2], [b.x, b.y]]) { await mouse('mouseMoved', x, y); await wait(35); }
  await wait(60);
  await mouse('mouseReleased', b.x, b.y);
  await wait(60);
}
const grips = () => all('.ag-column-select .ag-virtual-list-item .ag-drag-handle, .ag-column-drop-cell .ag-drag-handle');
const open = () => top() !== document;

function step(r: Dice): Step {
  const id = r.pick(IDS), kind = r.int(50), n = r.int(12);
  if (kind < 4) return { name: `context menu on ${id} ${n}`, run: ({ host }) => rightClick(all(`.ag-row .ag-cell[col-id="${id}"]`, host)[n % 5]) };
  if (kind < 6) return { name: `context menu on header ${id}`, run: ({ host }) => (open() ? undefined : rightClick(head(host, id))) };
  if (kind < 9) return { name: `menu button ${id}`, run: ({ host }) => (open() ? undefined : clickOn(head(host, id)?.querySelector('.ag-header-cell-menu-button'))) };
  if (kind < 16) return { name: `item ${n}`, run: () => clickOn(nth(entries(), n)) };
  if (kind < 21) { const key = r.pick(['ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Enter', 'Escape', 'Tab']); return { name: `key ${key}`, run: () => (document.activeElement?.closest('.ag-menu') && !(key === 'Enter' && SKIP.test(text(document.activeElement))) ? press(key) : undefined) }; }
  if (kind < 24) return { name: `side button ${n}`, run: ({ host }) => (open() ? undefined : clickOn(nth(all('.ag-side-button-button', host), n))) };
  if (kind < 29) return { name: `tick ${n}`, run: ({ api }) => { const el = nth(all('.ag-column-select .ag-virtual-list-item .ag-checkbox-input-wrapper', top()), n); return frozen(api) && el?.closest('.ag-column-select-column-group') ? undefined : clickOn(el); } };
  if (kind < 31) return { name: `twist ${n}`, run: () => clickOn(nth(all('.ag-column-select .ag-column-group-icons .ag-icon, .ag-filter-toolpanel-group-title-bar, .ag-filter-toolpanel-instance-header', top()), n)) };
  if (kind < 33) return { name: `list head ${n % 3}`, run: () => clickOn([...all('.ag-column-select-header-icon', top()), ...all('.ag-column-select-header-checkbox .ag-checkbox-input-wrapper', top()), ...all('.ag-filter-toolpanel-expand', top())][n % 3]) };
  if (kind < 34) { const what = r.pick(['', 'g', 'q', 'x', 'nope']); return { name: `find ${what}`, run: async () => { const at = nth(all('.ag-column-select-header-filter-wrapper input, .ag-filter-toolpanel-search-input input', top()), n) as HTMLInputElement | undefined; if (!at) return; await clickOn(at); if (document.activeElement !== at) return; at.value = what; at.dispatchEvent(new InputEvent('input', { bubbles: true })); await wait(500); } }; }
  if (kind < 36) return { name: `pivot mode`, run: ({ host }) => (open() ? undefined : clickOn(all('.ag-pivot-mode-select .ag-toggle-button-input-wrapper', host)[0])) };
  if (kind < 38) return { name: `take out ${n}`, run: () => (open() ? undefined : clickOn(nth(all('.ag-column-drop-cell-button'), n))) };
  if (kind < 40) return { name: `press pill ${n}`, run: () => (open() ? undefined : clickOn(nth(all('.ag-column-drop-cell .ag-column-drop-cell-text'), n))) };
  if (kind < 44) { const to = r.int(6); return { name: `drag ${n} to zone ${to}`, run: () => (open() ? undefined : drag(nth(grips(), n), nth(all('.ag-column-drop'), to))) }; }
  if (kind < 45) return { name: `drag header ${id} to zone ${n}`, run: ({ host }) => (open() ? undefined : drag(head(host, id)?.querySelector('.ag-header-cell-text') ?? undefined, nth(all('.ag-column-drop-horizontal', host), n))) };
  return r.pick<Step>([
    { name: 'click away', run: ({ host }) => clickOn(host.nextElementSibling) }, { name: 'click away', run: ({ host }) => clickOn(host.nextElementSibling) },
    { name: 'hidePopupMenu', run: ({ api }) => api.hidePopupMenu() },
    { name: `showColumnMenu ${id}`, run: ({ api }) => { if (!open() && api.getColumn(id)?.isVisible()) api.showColumnMenu(id); } },
    { name: 'showColumnChooser', run: ({ api }) => api.showColumnChooser() }, { name: 'hideColumnChooser', run: ({ api }) => api.hideColumnChooser() },
    { name: 'openToolPanel columns', run: ({ api }) => { if (api.getSideBar()) api.openToolPanel('columns'); } }, { name: 'openToolPanel filters', run: ({ api }) => { if (api.getSideBar()) api.openToolPanel('filters'); } }, { name: 'closeToolPanel', run: ({ api }) => { if (api.getSideBar()) api.closeToolPanel(); } },
    { name: `side bar ${n % 2}`, run: ({ api }) => { if (api.getSideBar()) api.setSideBarVisible(n % 2 === 0); } },
    { name: `hide ${id}`, run: ({ api }) => api.setColumnsVisible([id], false) }, { name: 'show all', run: ({ api }) => api.setColumnsVisible(IDS, true) },
    { name: `group by ${id}`, run: ({ api }) => { if (!open()) api.setRowGroupColumns(n < 4 ? [] : [id]); } }, { name: `value ${id}`, run: ({ api }) => { if (!open()) api.addValueColumns([id]); } }, { name: `pivot ${id}`, run: ({ api }) => { if (!open()) api.setPivotColumns(n < 5 ? [] : [id]); } },
    { name: `sort ${id}`, run: ({ api }) => api.applyColumnState({ state: [{ colId: id, sort: 'asc' }], defaultState: { sort: null } }) },
    { name: 'filter', run: ({ api }) => api.setFilterModel(n < 5 ? null : { z: { filterType: 'text', type: 'contains', filter: '1' } }) },
  ]);
}
const NAMES: Record<string, (e: any) => string> = Object.fromEntries(['columnVisible', 'columnPinned', 'columnRowGroupChanged', 'columnValueChanged', 'columnPivotChanged', 'columnPivotModeChanged', 'sortChanged', 'toolPanelVisibleChanged', 'columnMenuVisibleChanged', 'contextMenuVisibleChanged', 'filterChanged'].map((t) => [t, (e: any) => `${t} ${[e.visible, e.source, e.key, e.switchingToolPanel, e.switchingTab, e.column?.getColId?.(), e.columns?.map((c: any) => c.getColId()).join('+')].map((x) => x ?? '').join()}`]));

/** AG Grid leaves the box of a group so that it can be changed where those in it cannot, and then does change them. */
const frozen = (api: any) => api.isPivotMode() && api.getGridOption('functionsReadOnly') === true;
const box = (e: Element) => { const w = e.querySelector('.ag-checkbox-input-wrapper'); return !shown(w) ? '' : `${w.matches('.ag-indeterminate') ? '~' : w.matches('.ag-checked') ? 'x' : 'o'}${w.matches('.ag-disabled') ? '!' : ''}`; };
function look({ api, host, events }: Side) {
  const pill = (e: Element) => `${text(e.querySelector('.ag-column-drop-cell-text'))}${signs(e.querySelector('.ag-sort-indicator-container'))}${shown(e.querySelector('.ag-column-drop-cell-button')) ? '' : ' stays'}`;
  const el = document.activeElement;
  const within = el?.closest('.ag-menu-option, .ag-virtual-list-item, .ag-side-button-button, .ag-column-drop-cell, .ag-tab');
  return {
    // when one menu follows another, which of the two tells first goes either way
    events: events.splice(0).sort(), cols: api.getColumnState().map((s: any) => `${s.colId.replace('ag-Grid-', '')}${s.hide ? '-' : ''}${s.pinned ?? ''}${s.rowGroup ? 'G' : ''}${s.pivot ? 'P' : ''}${s.aggFunc ?? ''}${s.sort ?? ''}`),
    menus: all('.ag-menu').map((m) => all('.ag-menu-option, .ag-menu-separator', m).filter((o, i, us) => !LATER.test(text(o)) && !(us[i + 1] && LATER.test(text(us[i + 1])))).map((o) => (o.matches('.ag-menu-separator') ? '---' : `${text(o.querySelector('.ag-menu-option-text'))}${signs(o.querySelector('.ag-menu-option-icon'))}${o.matches('.ag-menu-option-disabled') ? ' off' : ''}${o.matches('.ag-menu-option-active') ? '*' : ''}${o.querySelector('.ag-menu-option-popup-pointer')?.children.length ? '>' : ''}`)).join(' | ')),
    tabs: all('.ag-tabs-header .ag-tab').map((t) => `${signs(t)}${t.matches('.ag-tab-selected') ? '*' : ''}`),
    lists: all('.ag-column-select').map((l) => `${signs(l.querySelector('.ag-column-select-header-icon'))} ${box(l.querySelector('.ag-column-select-header')!)} ${all('.ag-virtual-list-item', l).map((x) => `${/indent-(\d+)/.exec(x.innerHTML)?.[1]}${signs(x.querySelector('.ag-column-group-icons'))}${frozen(api) ? box(x).replace('!', '') : box(x)} ${text(x.querySelector('.ag-column-select-column-label'))}`).join(' | ')}${all('.ag-no-matches', l).length ? ' none' : ''}`),
    zones: all('.ag-column-drop').map((z) => `${/ag-column-drop-(?:(?:horizontal|vertical)-)?(rowgroup|aggregation|pivot|values)/.exec(z.className)?.[1]}${z.matches('.ag-column-drop-horizontal') ? ' across' : ''}: ${all('.ag-column-drop-cell', z).map(pill).join(', ') || text(z.querySelector('.ag-column-drop-empty-message'))}`),
    side: `${api.getSideBar() ? `${api.isSideBarVisible()} ${api.getOpenedToolPanel()}` : 'none'} ${all('.ag-side-button', host).map((b) => `${text(b)}${b.matches('.ag-selected') ? '*' : ''}`)}`,
    filters: all('.ag-filter-toolpanel-group-title-bar, .ag-filter-toolpanel-instance-header', host).map((b) => `${/level-(\d+)/.exec(b.className)?.[1]} ${text(b).replace('Enabled', '')} ${b.getAttribute('aria-expanded')}`),
    dialog: all('.ag-dialog').map((d) => text(d.querySelector('.ag-panel-title-bar-title'))), mode: `${api.isPivotMode()} ${all('.ag-pivot-mode-select .ag-checked', host).length}`, rows: api.getDisplayedRowCount(),
    active: !el || el === document.body ? 'body' : el.closest('.ag-column-select, .ag-dialog') || (!el.closest('.ag-popup') && el.closest('.ag-side-bar')) ? 'side bar' : within ? `${within.className.split(' ')[0]} ${text(within).slice(0, 24)}` : el.closest('.ag-header') ? `header ${el.closest('[col-id]')?.getAttribute('col-id')}` : el.closest('.ag-cell') ? `cell ${el.closest('[col-id]')?.getAttribute('col-id')}` : el.localName,
  };
}
/** AG Grid makes its lists anew after most changes and loses the focus that was in them. Ours keeps it. */
const lost = (a: any, b: any): boolean => { if (a.active === 'body' || a.active === 'side bar' || b.active === 'side bar') b.active = a.active; return false; };
export const panels = (libs: any[], from: number, runs: number, steps: number) => compare({ base: 53000, cut: lost, tells: NAMES, setup, step, options, look }, libs, from, runs, steps);

// ── multi filters ──────────────────────────────────────────────────────────────────────────────

const MULTI = ['word', 'num', 'day', 'flat'];
const WORDS = ['Tom', 'ann', null, 'Bo b', 'cy', 'tomato', 'x1'];
const row = (i: number) => ({ id: `r${i}`, word: WORDS[i % 7], num: [3, 20, null, 1, 7.5][i % 5], day: i % 6 === 5 ? null : new Date(2019 + (i % 3), i % 12, 1 + (i % 9)), flat: `f${i % 4}` });
function part(r: Dice, filter: string): any {
  const p: any = { debounceMs: 0 };
  if (r.chance(0.3)) p.buttons = r.pick([['apply'], ['apply', 'reset'], ['reset'], ['clear', 'apply', 'cancel']]);
  if (p.buttons?.includes('apply')) delete p.debounceMs;
  if (r.chance(0.3)) p.closeOnApply = true;
  if (r.chance(0.06)) p.readOnly = true;
  if (filter === 'agSetColumnFilter') { if (r.chance(0.15)) p.suppressMiniFilter = true; if (r.chance(0.15)) p.suppressSelectAll = true; } else if (r.chance(0.3)) p.maxNumConditions = 1;
  return { filter, filterParams: p, ...(r.chance(0.55) ? { display: r.pick(['accordion', 'subMenu', 'inline']) } : {}), ...(r.chance(0.2) ? { title: `My ${filter.slice(2, 5)}` } : {}) };
}
function multiSetup(r: Dice) {
  const own: Record<string, string> = { word: 'agTextColumnFilter', num: 'agNumberColumnFilter', day: 'agDateColumnFilter' };
  return { cols: MULTI.map((field) => {
    if (field === 'flat') return { field, colId: field, width: 160, filter: r.pick(['agTextColumnFilter', 'agSetColumnFilter']), floatingFilter: true };
    const kinds = r.pick([[own[field], 'agSetColumnFilter'], [own[field], 'agSetColumnFilter'], ['agSetColumnFilter', own[field]], [own[field], 'agTextColumnFilter', 'agSetColumnFilter']]);
    const filterParams = field === 'word' && r.chance(0.2) ? undefined : { filters: kinds.map((k) => part(r, k)), ...(r.chance(0.08) ? { readOnly: true } : {}) };
    return { field, colId: field, width: 170, filter: 'agMultiColumnFilter', floatingFilter: true, ...(filterParams && { filterParams }) };
  }) };
}
const multiOptions = (m: ReturnType<typeof multiSetup>): any => ({ theme: 'legacy', suppressColumnVirtualisation: true, rowHeight: 30, headerHeight: 40, animateRows: false, getRowId: (p: any) => p.data.id, rowData: Array.from({ length: 24 }, (_, i) => row(i)), columnDefs: m.cols });
const forms = () => all('.ag-popup .ag-menu').flatMap((m) => all('input:not([type=checkbox],[type=radio],[type=date])', m)) as HTMLInputElement[];
const KEYS: Record<string, any[]> = { word: ['Tom', 'ann', null, 'cy'], num: ['3', null, '20'], day: ['2019-01-01', '2020-02-02', null] };
const TYPED: Record<string, string[]> = { word: ['o', 'Tom', 'n'], num: ['3', '7.5', '1'], day: [], flat: ['1', 'f'] };
function one(r: Dice, id: string, def: any): any {
  if (r.chance(0.35)) return null;
  if (def.filter === 'agSetColumnFilter') return { filterType: 'set', values: KEYS[id].filter(() => r.chance(0.6)) };
  if (def.filter === 'agNumberColumnFilter') return { filterType: 'number', type: r.pick(['equals', 'greaterThan']), filter: r.pick([3, 1]) };
  if (def.filter === 'agDateColumnFilter') return { filterType: 'date', type: 'greaterThan', dateFrom: '2020-01-01 00:00:00', dateTo: null };
  return { filterType: 'text', type: r.pick(['contains', 'startsWith']), filter: r.pick(['o', '3', 'a']) };
}
/** Without params it takes a filter this long to hear of what was typed. */
const LATE = 420;
const wordType = async (t: string) => { for (const c of t) await press(c); };
function multiStep(r: Dice): Step {
  const id = r.pick(MULTI), of = r.pick(MULTI.slice(0, 3)), kind = r.int(40), n = r.int(8);
  if (kind < 7) return { name: `floating button ${id}`, run: ({ host }) => clickOn(floatOf(host, id)?.querySelector('.ag-floating-filter-button:not(.ag-hidden) button')) };
  if (kind < 10) return { name: `showColumnFilter ${id}`, run: ({ api }) => { api.hideColumnFilter(); api.showColumnFilter(id); } };
  if (kind < 11) return { name: 'hideColumnFilter', run: ({ api }) => api.hideColumnFilter() };
  if (kind < 16) return { name: `line ${n}`, run: () => clickOn(nth(all('.ag-popup .ag-multi-filter-group-title-bar, .ag-popup .ag-multi-filter-menu-item'), n)) };
  if (kind < 20) return { name: `item ${n}`, run: () => clickOn(nth(all('.ag-popup .ag-virtual-list-item'), n)?.querySelector('.ag-label')) };
  if (kind < 24) { const t = r.pick(['o', '1', '3', 'a']); return { name: `type ${n} ${t}`, run: async () => { const at = nth(forms().filter((i) => !i.disabled), n); if (!at) return; await clickOn(at); if (document.activeElement === at) await wordType(t); await wait(LATE); } }; }
  if (kind < 27) return { name: `button ${n}`, run: () => clickOn(nth(all('.ag-popup .ag-filter-apply-panel button'), n)) };
  if (kind < 30) { const t = r.pick(TYPED[id].length ? TYPED[id] : ['1']); return { name: `floating ${id} ${t}`, run: async ({ host }) => { const at = (all('input', floatOf(host, id)!) as HTMLInputElement[]).find((i) => !i.disabled && i.type !== 'date'); if (!at) return; await clickOn(at); await press('End'); if (document.activeElement === at) await wordType(t); await wait(LATE); } }; }
  if (kind < 35) { const key = r.pick(['Tab', 'Tab', 'Enter', 'Escape', 'ArrowRight', 'ArrowLeft', 'ArrowDown', ' ']); return { name: `key ${key}`, run: () => (document.activeElement?.closest('.ag-popup') && !document.activeElement.matches('[type=date]') && !(/^Arrow/.test(key) && document.activeElement.matches('[type=number],[type=radio]')) ? press(key) : undefined) }; }
  if (kind < 37) return { name: `setColumnFilterModel ${of}`, run: async ({ api }) => { const defs = api.getColumnDef(of).filterParams?.filters ?? [{ filter: 'agTextColumnFilter' }, { filter: 'agSetColumnFilter' }]; const own = pickModel(n, of, defs); await api.setColumnFilterModel(of, own); api.onFilterChanged(); } };
  if (kind < 38) return { name: 'clear all', run: ({ api }) => api.setFilterModel(null) };
  if (kind < 39) return { name: 'flat', run: async ({ api }) => { await api.setColumnFilterModel('flat', n < 4 ? null : api.getColumnDef('flat').filter === 'agSetColumnFilter' ? { filterType: 'set', values: ['f1', 'f2'] } : { filterType: 'text', type: 'endsWith', filter: '1' }); api.onFilterChanged(); } };
  return { name: `transaction ${n}`, run: ({ api }) => { const a = api.getRowNode(`r${n}`); api.applyTransaction({ update: a ? [{ ...a.data, word: n % 2 ? 'new' : 'Tom' }] : [], add: api.getRowNode(`n${n}`) ? [] : [{ ...row(n + 3), id: `n${n}` }] }); } };
}
/** The same on both sides, whichever of them asks. */
function pickModel(n: number, id: string, defs: any[]): any {
  let s = n * 7 + 3;
  const r: any = { int: (k: number) => (s = (s * 31 + 11) % 997) % k, chance: (p: number) => (s = (s * 31 + 11) % 997) / 997 < p, pick: (xs: any[]) => xs[(s = (s * 31 + 11) % 997) % xs.length] };
  const filterModels = defs.map((d) => one(r, id, d));
  return n === 0 ? null : { filterType: 'multi', filterModels };
}
function multiLook({ api, host, events }: Side) {
  const rows: string[] = [];
  api.forEachNodeAfterFilterAndSort((x: any) => rows.push(x.id));
  const plain = (m: any) => sorted(m && JSON.parse(JSON.stringify(m), (_, v) => (Array.isArray(v?.values) ? { ...v, values: v.values.map(String).sort() } : v)));
  const el = document.activeElement;
  const line = el?.closest('.ag-virtual-list-item, .ag-multi-filter-menu-item, .ag-multi-filter-group-title-bar');
  return {
    // an empty number input is another in AG Grid when it is first left, and it says so
    events: events.splice(0).filter((e) => !e.startsWith('modified num')).sort(), rows: rows.join(' '), model: plain(api.getFilterModel()),
    lines: all('.ag-popup .ag-multi-filter-menu-item, .ag-popup .ag-multi-filter-group-title-bar').map((l) => `${text(l)} ${l.getAttribute('aria-expanded')}`),
    popups: all('.ag-popup .ag-menu').map((m) => widgets(m).filter((w) => !w.startsWith('checkbox')).join(' ; ')),
    items: all('.ag-popup .ag-virtual-list-item').map((e) => { const c = e.querySelector('input')!; return `${text(e)} ${c.indeterminate ? '~' : c.checked ? '+' : '-'}`; }),
    floats: MULTI.map((id) => floatOf(host, id)!).map((x) => `${x.getAttribute('col-id')} ${widgets(x).map((w) => w.replace(/\) ([^"]*)"/, (_, l) => `) ${l.split(',').length > 9 ? 'many' : l.split(',').sort()}"`))}${x.querySelector('.ag-filter-active') ? ' active' : ''}`),
    active: !el || el === document.body ? 'body' : line ? `line ${text(line)}` : el.closest('.ag-floating-filter') ? `floating ${el.closest('[col-id]')?.getAttribute('col-id')} ${el.localName}` : el.closest('.ag-popup') ? `popup ${el.localName}` : el.localName,
  };
}
const multiTells = { ...FILTER_TELLS, filterChanged: (e: any) => `changed ${e.source} ${e.columns.map((c: any) => c.getColId()).sort()} ${e.afterFloatingFilter ?? ''} ${e.afterDataChange ?? ''}` };
/** Opened from the header's menu and then from the floating filter, AG Grid has folded the accordions again. Ours leaves them open. */
const folded = (a: any, b: any): boolean => a.lines.length === b.lines.length && a.events.some((e: string) => e.startsWith('opened')) && a.lines.some((x: string, i: number) => x.endsWith(' false') && b.lines[i] === x.replace(/false$/, 'true'));
export const multiFilters = (libs: any[], from: number, runs: number, steps: number) => compare({ base: 61000, cut: folded, tells: multiTells, setup: multiSetup, step: multiStep, options: multiOptions, look: multiLook }, libs, from, runs, steps);
