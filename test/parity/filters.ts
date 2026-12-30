/** Random filtering on one grid and then the other, with real keys and clicks: popups, floating filters, the quick filter and models from the code. */
import { press, say, type Side, type Step } from './edits';
import { input } from './focus';
import { dice } from './layout';

type Dice = ReturnType<typeof dice>;
type Lib = { createGrid: (host: HTMLElement, options: any) => any };
export const frame = () => new Promise((ok) => requestAnimationFrame(ok));
export const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const IDS = ['text', 'num', 'day', 'iso', 'live', 'obj', 'own', 'got', 'bare'];
const WORDS = ['Tom', 'ann', 'Bo b', 'cy', '', ' ', null, 'tomato', 'x1', 'ANN'];

/** A filter as a page would write one. */
class Longer {
  p: any; n: number | null = null;
  el = document.createElement('div');
  box = document.createElement('input');
  init(p: any) {
    this.p = p;
    this.box.className = 'longer';
    this.el.append(this.box);
    this.box.addEventListener('input', () => { this.n = this.box.value === '' ? null : Number(this.box.value) || 0; p.filterChangedCallback(); });
  }
  getGui() { return this.el; }
  afterGuiAttached() { this.box.focus(); }
  isFilterActive() { return this.n !== null; }
  doesFilterPass({ node }: any) { return String(this.p.getValue(node) ?? '').length > this.n!; }
  getModel() { return this.n === null ? null : { n: this.n }; }
  setModel(m: any) { this.n = m?.n ?? null; this.box.value = String(this.n ?? ''); }
  getModelAsString(m: any) { return m ? `longer than ${m.n}` : ''; }
}
const starts = { displayKey: 'even', displayName: 'Has even length', predicate: (_: any[], v: any) => String(v ?? '').length % 2 === 0, numberOfInputs: 0 };
const both = { displayKey: 'both', displayName: 'Has both', predicate: ([a, b]: any[], v: any) => v != null && String(v).includes(String(a)) && String(v).includes(String(b)), numberOfInputs: 2 };

function params(r: Dice, id: string): any {
  const num = id === 'num', day = id === 'day' || id === 'iso';
  const p: any = { debounceMs: r.pick([0, 90]) };
  if (r.chance(0.3)) p.buttons = r.pick([['apply'], ['apply', 'reset'], ['clear', 'apply', 'cancel'], ['reset'], ['clear', 'reset']]);
  if (p.buttons?.includes('apply')) delete p.debounceMs;
  if (r.chance(0.4)) p.closeOnApply = true;
  if (r.chance(0.3)) p.maxNumConditions = r.pick([1, 3, 4]);
  if (r.chance(0.2)) p.numAlwaysVisibleConditions = r.pick([2, 3]);
  if (p.numAlwaysVisibleConditions > (p.maxNumConditions ?? 2)) p.numAlwaysVisibleConditions = p.maxNumConditions ?? 2;
  if (r.chance(0.2)) p.defaultJoinOperator = 'OR';
  if (r.chance(0.07)) p.readOnly = true;
  if (r.chance(0.2)) p.filterPlaceholder = r.pick(['type here', ({ filterOption, placeholder }: any) => `${filterOption} ${placeholder}`]);
  if (r.chance(0.2)) p.inRangeInclusive = true;
  for (const k of ['Equals', 'NotEqual', 'LessThan', 'GreaterThan', 'Range']) if (r.chance(0.1)) p[`includeBlanksIn${k}`] = true;
  if (!num && !day && r.chance(0.2)) p.caseSensitive = true;
  // after applying, AG Grid makes the whole form anew with this, and with it what was just picked for the next condition goes
  if (!num && !day && r.chance(0.3)) Object.assign(p, { trimInput: true, maxNumConditions: 1, numAlwaysVisibleConditions: 1, filterOptions: ['contains', 'equals'] });
  if (!num && !day && r.chance(0.1)) p.textFormatter = (s: any) => (s == null ? null : String(s).toLowerCase().replace(/o/g, '0'));
  if (!num && !day && r.chance(0.1)) p.textMatcher = ({ value, filterText }: any) => value != null && value.includes((filterText ?? '').slice(0, 1));
  if (r.chance(0.25)) p.filterOptions = p.trimInput ? ['contains', 'equals'] : r.pick(day ? [['equals', 'inRange', 'today', 'thisYear'], ['lessThan', 'last7Days', 'blank']] : num ? [['inRange', 'equals'], ['lessThan', 'blank', starts]] : [['contains', starts, both], [starts, 'equals'], ['empty', 'startsWith', 'notBlank'], ['equals']]);
  if (r.chance(0.2)) p.defaultOption = day ? 'inRange' : num ? r.pick(['inRange', 'lessThan']) : p.trimInput ? 'equals' : r.pick(['equals', 'startsWith', 'blank']);
  if (num && r.chance(0.15)) { p.allowedCharPattern = '\\d\\-\\,'; p.numberParser = (t: any) => (t == null ? null : parseFloat(String(t).replace(',', '.'))); p.numberFormatter = (v: any) => (v == null ? null : String(v).replace('.', ',')); }
  if (day && r.chance(0.15)) p.minValidYear = 2020;
  if (day && r.chance(0.15)) p.includeTime = r.chance(0.5);
  if (day && r.chance(0.15)) p.inRangeFloatingFilterDateFormat = 'D MMM YYYY';
  return p;
}
function column(r: Dice, field: string, floats: boolean): any {
  const c: any = { field, colId: field, width: 110 + r.int(50), filter: r.chance(0.93), filterParams: params(r, field) };
  if (floats && r.chance(0.85)) c.floatingFilter = true;
  if (r.chance(0.1)) c.suppressFloatingFilterButton = true;
  if (r.chance(0.1)) c.suppressHeaderFilterButton = true;
  if (r.chance(0.2)) c.floatingFilterComponentParams = { filterPlaceholder: r.pick([true, 'find']) };
  if (field === 'live' && r.chance(0.7)) c.filterParams = undefined;
  if (field === 'obj') c.valueFormatter = ({ value }: any) => (value ? `<${value.name}>` : '');
  if (field === 'own') { c.filter = Longer; delete c.filterParams; }
  if (field === 'got') c.filterValueGetter = ({ data }: any) => `${data.text}/${data.num}`;
  if (field === 'bare') { delete c.filter; delete c.filterParams; }
  if (field === 'text' && r.chance(0.3)) c.getQuickFilterText = ({ value }: any) => (value === 'cy' ? 'cyan' : value);
  return c;
}
export function setup(r: Dice) {
  const floats = r.chance(0.6);
  return {
    cols: IDS.map((id) => column(r, id, floats)),
    more: { ...(r.chance(0.2) ? { floatingFiltersHeight: 34 } : {}), ...(r.chance(0.2) ? { cacheQuickFilter: true } : {}), ...(r.chance(0.2) ? { includeHiddenColumnsInQuickFilter: true } : {}), ...(r.chance(0.12) ? { alwaysPassFilter: (n: any) => n.data.id === 'r3' } : {}) },
  };
}
const data = (n: number, from = 0) => Array.from({ length: n }, (_, k) => { const i = from + k; return {
  id: `r${i}`, text: WORDS[i % 10], num: [3, 10, null, -2, 7.5, 0, 22][i % 7], day: i % 6 === 5 ? null : new Date(2018 + (i % 9), i % 12, 1 + (i % 28)), iso: i % 5 === 4 ? null : `20${18 + (i % 9)}-0${1 + (i % 9)}-1${i % 10}`,
  live: [true, false, null][i % 3], obj: i % 4 === 3 ? null : { name: WORDS[(i * 3) % 10] ?? 'none' }, own: 'x'.repeat(i % 6), bare: `b${i % 4}`,
}; });
export const options = (m: ReturnType<typeof setup>): any => ({
  theme: 'legacy', suppressColumnVirtualisation: true, rowHeight: 30, headerHeight: 40, animateRows: false, getRowId: (p: any) => p.data.id, rowData: data(40), columnDefs: m.cols, ...m.more,
});

/** The middle of something, unless there is another thing over it. */
/** Whether a line of a long list is where it can be seen: how many more are drawn is each grid's own affair. */
export function inSight(el: Element): boolean {
  const line = el.closest('.ag-virtual-list-item')?.getBoundingClientRect(), port = el.closest('.ag-virtual-list-viewport')?.getBoundingClientRect();
  return !line || !port || (line.bottom > port.top + 1 && line.top < port.bottom - 1);
}
export async function clickOn(el: Element | null | undefined): Promise<void> {
  if (!el) return;
  el.scrollIntoView({ block: 'nearest' });
  const p = el.getBoundingClientRect();
  const at = { x: p.left + p.width / 2, y: p.top + p.height / 2, button: 'left', clickCount: 1 };
  const hit = document.elementFromPoint(at.x, at.y);
  if (!hit || !(el.contains(hit) || hit.contains(el))) return;
  for (const type of ['mousePressed', 'mouseReleased']) await input('Input.dispatchMouseEvent', { type, ...at });
  await input('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1275, y: 555 });
  await frame(); await wait(12);
}
export const popup = () => document.querySelector<HTMLElement>('.ag-filter');
const shown = (el: Element) => el.getClientRects().length > 0;
export const headerOf = (host: HTMLElement, id: string) => host.querySelector(`.ag-header-cell[col-id="${id}"]:not(.ag-floating-filter)`);
export const floatOf = (host: HTMLElement, id: string) => host.querySelector(`.ag-floating-filter[col-id="${id}"]`);
const DATES = ['2020-02-03', '2024-05-06', '2019-01-01 00:00:00', '2022-10-15 10:20:30'];

function simple(r: Dice, id: string): any {
  const day = id === 'day' || id === 'iso', num = id === 'num';
  const type = r.pick(day ? ['equals', 'lessThan', 'greaterThan', 'inRange', 'notEqual', 'blank', 'thisYear', 'last12Months'] : num ? ['equals', 'notEqual', 'lessThan', 'greaterThanOrEqual', 'inRange', 'blank', 'notBlank', 'even'] : ['contains', 'notContains', 'equals', 'startsWith', 'endsWith', 'blank', 'notEqual', 'even', 'both']);
  const m: any = { filterType: day ? 'date' : num ? 'number' : 'text', type };
  if (r.chance(0.05)) m.filterType = r.pick(['text', 'number']);
  if (day) { m.dateFrom = r.pick(DATES); m.dateTo = type === 'inRange' ? '2025-01-01 00:00:00' : null; return m; }
  if (/blank|even/i.test(type)) return m;
  m.filter = num ? r.pick([3, 0, 7.5, 5]) : r.pick(['o', 'Tom', 'n', 'ann', '1', 'true']);
  if (type === 'inRange' || type === 'both') m.filterTo = num ? r.pick([10, 22]) : 'm';
  return m;
}
export function model(r: Dice, id: string): any {
  if (id === 'own') return { n: r.int(5) };
  if (id === 'live') return { filterType: 'text', type: r.pick(['true', 'false']) };
  if (!r.chance(0.3)) return simple(r, id);
  const conditions = Array.from({ length: 2 + r.int(2) }, () => simple(r, id));
  return { filterType: conditions[0].filterType, operator: r.pick(['AND', 'OR']), conditions };
}

const type = async (text: string) => { for (const c of text) await press(c); };
/** Steps that typed so slowly, on a busy computer, that a filter took what was there halfway as well. */
const slow = new Set<string>();
const TYPED: Record<string, string[]> = { num: ['3', '7.5', '-2', '1', '22'], day: ['02032020', '05062024', '01012019'], iso: ['02032020', '05062024'], own: ['3', '1'] };
const nth = (xs: string[], k: number) => xs[k % xs.length];
const words = ['o', 'To', 'ann', ' b', 'x ', '1', 'n'];
const inputs = () => [...(popup()?.querySelectorAll<HTMLInputElement>('input:not([type=radio],[type=checkbox])') ?? [])].filter((i) => shown(i) && !i.disabled);

export function step(r: Dice): Step {
  const id = r.pick(IDS.slice(0, 8));
  const kind = r.int(44);
  const n = r.int(4);
  if (kind < 4) return { name: `header button ${id}`, run: ({ host }) => clickOn(headerOf(host, id)?.querySelector('.ag-header-cell-filter-button')) };
  if (kind < 6) return { name: `floating button ${id}`, run: ({ host }) => clickOn(floatOf(host, id)?.querySelector('.ag-floating-filter-button:not(.ag-hidden) button')) };
  if (kind < 9) return { name: `showColumnFilter ${id}`, run: ({ api }) => { if (popup()) api.hideColumnFilter(); if (api.getColumn(id).isFilterAllowed() && api.getColumn(id).isVisible()) api.showColumnFilter(id); } };
  if (kind < 16) {
    const pick = r.int(9);
    return { name: `pick type ${n} ${pick}`, run: async () => {
      const all = [...(popup()?.querySelectorAll('.ag-filter-select [role=combobox]') ?? [])].filter((x) => !x.closest('.ag-disabled'));
      const box = all[n % Math.max(1, all.length)];
      if (!box) return;
      await clickOn(box);
      const items = document.querySelectorAll('.ag-select-list .ag-list-item');
      await clickOn(items[pick % Math.max(1, items.length)]);
    } };
  }
  if (kind < 24) {
    const k = r.int(5);
    return { name: `type in ${n} ${k}`, run: async ({ events }) => {
      const all = inputs();
      const at = all[n % Math.max(1, all.length)];
      if (!at || document.querySelector('.ag-select-list')) return;
      if (at.type === 'date') at.focus(); else { await clickOn(at); await press('End'); }
      if (document.activeElement !== at) { events.push('not focused'); return; }
      const from = performance.now();
      await type(/date/.test(at.type) ? nth(['02032020', '05062024', '10152022'], k) : at.type === 'number' ? nth(TYPED.num, k) : /yyyy/.test(at.placeholder) ? '' : nth(words, k));
      if (performance.now() - from > 400) slow.add(`type in ${n} ${k}`);
    } };
  }
  if (kind < 26) { const or = r.chance(0.5); return { name: `join ${or}`, run: () => clickOn([...(popup()?.querySelectorAll(`.ag-filter-condition-operator-${or ? 'or' : 'and'} .ag-label`) ?? [])].filter((x) => !x.parentElement!.querySelector('input')!.disabled)[n % 2]) }; }
  if (kind < 29) return { name: `button ${n}`, run: () => { const b = [...(popup()?.querySelectorAll('.ag-filter-apply-panel button') ?? [])]; return clickOn(b[n % Math.max(1, b.length)]); } };
  if (kind < 33) {
    const text = r.pick(TYPED[id] ?? words);
    return { name: `floating ${id} ${text}`, run: async ({ host }) => {
      const at = [...(floatOf(host, id)?.querySelectorAll('input') ?? [])].find((i) => shown(i) && !i.disabled);
      if (!at || document.querySelector('.ag-select-list')) return;
      if (at.type === 'date') at.focus(); else { await clickOn(at); await press('End'); }
      const from = performance.now();
      if (document.activeElement === at) await type(text);
      if (performance.now() - from > 400) slow.add(`floating ${id} ${text}`);
    } };
  }
  if (kind < 38) { const key = r.pick(['Tab', 'Tab', 'Enter', 'Enter', 'Escape', 'Backspace', 'ArrowDown', 'ArrowRight', 'ArrowUp', ' ']); const shift = key === 'Tab' && r.chance(0.35); return { name: `${shift ? 'shift ' : ''}${key}`, run: () => (/date/.test((document.activeElement as HTMLInputElement)?.type ?? '') || (/^Arrow/.test(key) && document.activeElement?.matches('[type=number],[type=radio]')) || (document.activeElement?.matches('.ag-cell') && key === ' ') ? undefined : press(key, { shift })) }; }
  if (kind === 38) return { name: `clear ${n}`, run: () => { const all = [...document.querySelectorAll('.ag-input-field-clear-button')].filter(shown); return clickOn(all[n % Math.max(1, all.length)]); } };
  if (kind === 39) { const m = Object.fromEntries([id, r.pick(IDS.slice(0, 8))].map((c) => [c, model(r, c)])); return { name: `setFilterModel ${JSON.stringify(m)}`, run: ({ api }) => api.setFilterModel(n === 3 ? null : Object.fromEntries(Object.entries(m).map(([c, x]) => [c, fit(api, c, x)]))) }; }
  if (kind === 40) { const m = r.chance(0.2) ? null : model(r, id); return { name: `setColumnFilterModel ${id} ${JSON.stringify(m)}`, run: async ({ api }) => { await api.setColumnFilterModel(id, fit(api, id, m)); api.onFilterChanged(); } }; }
  if (kind === 41) { const quickFilterText = r.pick(['', 'tom', 'an 1', 'CY', 'b2', undefined, 'none']); return { name: `quick ${quickFilterText}`, run: ({ api }) => api.setGridOption('quickFilterText', quickFilterText) }; }
  // AG Grid leaves the button and the editable input as they were, a form with the options it had, and goes on hinting at the comparison that was the default before
  if (kind === 42) { const c = column(r, id, true); if (c.floatingFilterComponentParams) c.floatingFilterComponentParams = { filterPlaceholder: 'find' }; return { name: `redefine ${id} ${say(c.filterParams)}`, run: ({ api, formed }: any) => { if (popup()) return; api.setGridOption('columnDefs', api.getColumnDefs().map((d: any) => (d.colId === id ? again(d, c, formed.has(id)) : d))); api.onFilterChanged(); } }; }
  return r.pick<Step>([
    { name: `destroyFilter ${id}`, run: ({ api }) => { if (!popup()) api.destroyFilter(id); } }, { name: 'hideColumnFilter', run: ({ api }) => api.hideColumnFilter() },
    { name: `hide ${id}`, run: ({ api }) => { if (!popup()) api.setColumnsVisible([id], false); } }, // a popup goes along with its column here, and stays behind in AG Grid
    { name: 'show all', run: ({ api }) => { if (!popup()) api.setColumnsVisible(IDS, true); } },
    { name: 'transaction', run: ({ api }) => { const x = api.getDisplayedRowAtIndex(n); api.applyTransaction({ add: data(2, 60 + n * 2).filter((d) => !api.getRowNode(d.id)), ...(x ? { update: [{ ...x.data, text: 'tom', num: 3 }] } : {}) }); } },
    { name: `header ${id}`, run: ({ api, host }) => { api.hideColumnFilter(); (headerOf(host, id) as HTMLElement | null)?.focus(); return press('Enter', { ctrl: true }); } },
    { name: `focus floating ${id}`, run: ({ host }) => { if (!popup()) (floatOf(host, id) as HTMLElement | null)?.focus(); } },
  ]);
}
const again = (d: any, c: any, formed: boolean): any => ({ ...c, width: d.width, suppressFloatingFilterButton: d.suppressFloatingFilterButton, ...(c.filterParams && { filterParams: { ...c.filterParams, ...Object.fromEntries(['minValidYear', 'filterOptions', 'defaultOption', ...(formed ? ['maxNumConditions', 'numAlwaysVisibleConditions', 'defaultJoinOperator'] : [])].map((k) => [k, d.filterParams?.[k]])) } }) });
/** AG Grid cuts the conditions there is no room for out of the very model it was given, as soon as its form is made. */
function fit(api: any, id: string, m: any): any {
  const own = structuredClone(m);
  if (own?.conditions && api.getColumnDef(id)?.filterParams?.maxNumConditions === undefined) own.conditions.splice(2);
  return own;
}

const widget = (el: Element): string => {
  const i = el as HTMLInputElement;
  const label = el.getAttribute('aria-label') ?? el.closest('.ag-labeled')?.querySelector('.ag-label')?.textContent ?? '';
  if (el.matches('[role=combobox]')) return `select ${el.textContent!.replace('▾', '').trim()}${el.closest('.ag-disabled') ? ' off' : ''}`;
  if (el.matches('button')) return `button ${el.getAttribute('aria-label') ?? el.textContent}${(el as HTMLButtonElement).disabled ? ' off' : ''}`;
  if (i.type === 'radio' || i.type === 'checkbox') return `${i.type} ${label} ${i.disabled ? 'off' : i.checked}`;
  return `${i.type} "${i.value}" ${i.placeholder} (${label})${i.disabled ? ' off' : ''}${i.min || i.max ? ` ${i.min}..${i.max}` : ''}${i.validationMessage && !/valid value/.test(i.validationMessage) ? ` ! ${i.validationMessage}` : ''}`;
};
// AG Grid shows the cross even where nothing can be changed
const idle = (x: Element) => x.matches('.ag-input-field-clear-button') && x.closest('.ag-input-field')?.querySelector('input')?.disabled === true;
export const widgets = (el: Element | null): string[] => (el ? [...el.querySelectorAll('input,button,[role=combobox]')].filter((x) => shown(x) && !idle(x) && !x.closest('.ag-input-field-label')).map(widget) : []);
export function active(host: HTMLElement): string {
  const el = document.activeElement as HTMLElement | null;
  if (!el || el === document.body) return 'body';
  if (el === host.previousElementSibling) return 'before';
  if (el === host.nextElementSibling) return 'after';
  const cell = el.closest('[col-id]');
  const where = el.closest('.ag-menu') ? 'popup' : cell ? `${cell.matches('.ag-floating-filter') ? 'floating' : cell.closest('.ag-header') ? 'header' : 'cell'} ${cell.getAttribute('col-id')}` : 'elsewhere';
  // with nothing in the popup to go to, either of the two will do
  if (where === 'popup' && el.closest('.ag-disabled')) return 'popup div';
  return `${where} ${el === cell ? 'itself' : el.matches('input,button,[role=combobox]') ? widget(el) : el.localName}`;
}
export const TELLS: Record<string, (e: any) => string> = {
  filterChanged: (e) => `changed ${e.source} ${e.columns.map((c: any) => c.getColId())} ${e.afterFloatingFilter ?? ''} ${e.afterDataChange ?? ''}`,
  filterModified: (e) => `modified ${e.column.getColId()} ${e.filterInstance != null}`,
  filterOpened: (e) => `opened ${e.column.getColId()} ${e.source} ${e.eGui.className}`, filterClosed: (e) => `closed ${e.column.getColId()}`,
  columnMenuVisibleChanged: (e) => `menu ${e.visible} ${e.key} ${e.column?.getColId()} ${e.switchingTab}`, sortChanged: () => 'sorted', headerFocused: (e) => `header ${e.column.getColId()}`,
};

/** Where the popup is as seen from its button, which looks different in each. */
function placed(host: HTMLElement, menu: Element): (number | string)[] | null {
  const source = [...host.querySelectorAll('.ag-has-menu-open')].find(shown);
  const at = source?.getBoundingClientRect();
  const own = menu.getBoundingClientRect();
  const all = host.getBoundingClientRect();
  // against the edge it depends on how big it is, and near it on how big the button is
  return at ? [own.right > all.right - 60 ? 'edge' : Math.round(own.left - at.left - (source!.matches('.ag-header-cell') ? parseFloat(getComputedStyle(source!).paddingLeft) : 0)), own.bottom > all.bottom - 3 ? 'edge' : Math.round(own.top - at.bottom), source!.closest('.ag-floating-filter') ? 'floating' : 'header'] : null;
}
export function look({ api, host, events }: Side) {
  const rows: string[] = [];
  api.forEachNodeAfterFilterAndSort((n: any) => rows.push(n.id));
  const menu = document.querySelector('.ag-menu');
  const sorted = (m: any) => JSON.stringify(m, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
  return {
    // an empty number input is another in AG Grid when it is first left, and it says so
    events: events.splice(0).filter((e, i, all) => !e.startsWith('modified num') && !(e.startsWith('modified') && e === all[i - 1])), rows: rows.join(' '), model: sorted(api.getFilterModel()), any: [api.isAnyFilterPresent(), api.isColumnFilterPresent(), api.isQuickFilterPresent()].join(),
    unapplied: IDS.slice(0, 8).filter((id) => id !== 'own' && menu).map((id) => `${id} ${sorted(api.getColumnFilterModel(id, true))}`),
    popup: widgets(popup()), floats: IDS.map((id) => floatOf(host, id)).filter((x) => x !== null).map((x) => `${x!.getAttribute('col-id')} ${widgets(x)}${[...x!.querySelectorAll('.ag-filter-active')].some(shown) ? ' active' : ''}`),
    heads: IDS.map((id) => headerOf(host, id)).filter((x) => x !== null).map((x) => `${x!.getAttribute('col-id')} ${x!.matches('.ag-header-cell-filtered') ? 'filtered' : ''} ${[...x!.querySelectorAll('.ag-header-cell-filter-button')].map((b) => `button${b.matches('.ag-filter-active') ? ' active' : ''}${b.matches('.ag-has-menu-open') ? ' open' : ''}`)}`),
    active: active(host), lists: [...document.querySelectorAll('.ag-select-list')].map((l) => [...l.children].map((c) => `${c.textContent!.trim()}${c.matches('.ag-active-item') ? '*' : ''}`).join()),
    placed: menu ? placed(host, menu) : null, height: Math.round(host.querySelector('.ag-header')!.getBoundingClientRect().height),
  };
}

/** What is being typed in a floating filter stays here while other columns' filters change. AG Grid may empty the input. */
const kept = (a: any, b: any) => a.floats.length === b.floats.length && a.floats.some((x: string, i: number) => x !== b.floats[i] && / ! /.test(b.floats[i]) && x.split('"')[0] === b.floats[i].split('"')[0]);
const kit: any = { base: 77000, setup, step, options, look, cut: kept };
export const filters = (libs: Lib[], from: number, runs: number, steps: number) => compare(kit, libs, from, runs, steps);
export async function compare({ base, setup, step, options, look, tells = TELLS, cut = () => false }: any, libs: Lib[], from: number, runs: number, steps: number): Promise<{ name: string; failed: string | null; cut: boolean }[]> {
  const out: { name: string; failed: string | null; cut: boolean }[] = [];
  for (let seed = from; seed < from + runs; seed++) {
    const r = dice(seed + base);
    const m = setup(r);
    const plan: Step[] = Array.from({ length: steps }, () => step(r));
    const seen: any[][] = [];
    for (const { createGrid } of libs) {
      const wrap = document.createElement('div');
      wrap.innerHTML = '<button>before</button><div style="width:1280px;height:560px"></div><button>after</button>';
      wrap.style.cssText = 'position:fixed;left:0;top:0';
      // clear of the header, which it covers more of in one than in the other
      const down = document.createElement('style');
      down.textContent = '.ag-filter-menu{padding-top:90px!important;pointer-events:none}.ag-filter{pointer-events:auto;min-width:230px}';
      wrap.append(down);
      document.body.append(wrap);
      const host = wrap.children[1] as HTMLElement;
      const events: string[] = [];
      const api = createGrid(host, options(m));
      (globalThis as any).TRACE?.push(JSON.stringify(m.cols) + JSON.stringify(m.more ?? {}));
      for (const [t, tell] of Object.entries<(e: any) => string>(tells)) api.addEventListener(t, (e: any) => events.push(tell(e)));
      const formed = new Set<string>();
      for (const t of ['filterOpened', 'filterModified']) api.addEventListener(t, (e: any) => formed.add(e.column.getColId()));
      const side = { api, host, events, formed };
      await wait(150);
      events.length = 0;
      const looks: any[] = [look(side)];
      for (const s of plan) {
        try { await s.run(side); } catch (e) { events.push(`threw ${(e as Error).message}`); }
        await frame(); await wait(s.name.startsWith('hide ') || s.name === 'show all' ? 260 : 130);
        looks.push(look(side));
        const now = looks[looks.length - 1];
        (globalThis as any).TRACE?.push(`${seen.length === 0 ? 'ag ' : 'own'} ${looks.length - 1} ${s.name.slice(0, 90)}\n      ${now.events.join(' / ')}\n      ${now.active} | ${now.popup?.join(', ') ?? JSON.stringify({ ...now, events: 0 })} ## ${now.rows} ## ${now.model} ## ${(now.items ?? []).join(", ")} ## ${(now.unapplied ?? []).filter((u: string) => !u.endsWith(" null")).join(" ")}`);
      }
      seen.push(looks);
      api.destroy();
      wrap.remove();
      for (const el of document.querySelectorAll('.ag-popup')) el.remove();
    }
    let failed: string | null = null, ends = false;
    for (let k = 0; k <= steps && failed === null; k++) {
      const [a, b] = [seen[0][k], seen[1][k]];
      if (cut(a, b)) { ends = true; break; }
      if (k > 0 && slow.has(plan[k - 1].name)) for (const x of [a, b]) x.events = [...new Set(x.events)];
      const wrong = Object.keys(a).filter((x) => JSON.stringify(a[x]) !== JSON.stringify(b[x]));
      if (wrong.length === 0) continue;
      const names = ['start', ...plan.map((s) => s.name)];
      failed = `step ${k}, ${names[k]}\n${wrong.slice(0, 4).map((x) => {
        const [p, q] = [a[x], b[x]];
        if (!Array.isArray(p)) return `    ${x}\n      ag:  ${say(p).slice(0, 700)}\n      own: ${say(q).slice(0, 700)}`;
        return `    ${x}\n      ag:  ${p.filter((l: any) => !q?.includes(l)).join(' / ').slice(0, 700) || `the same, in order ${p}`.slice(0, 500)}\n      own: ${(q ?? []).filter((l: any) => !p.includes(l)).join(' / ').slice(0, 700) || `${q}`.slice(0, 500)}`;
      }).join('\n')}\n  before: ${names.slice(Math.max(0, k - 6), k).join('\n          ')}`;
    }
    out.push({ name: `seed ${seed}`, failed, cut: ends });
  }
  return out;
}
