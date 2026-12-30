import { pad, readDate, type Column } from './columns';
import type { Filters, FilterUi, Slot } from './filtering';
import { MONTHS } from './filters';
import { display, Field, icon, Tick } from './inputs';
import type { RowNode } from './node';
import type { ColumnFilterModel, SetFilterModel } from './types';
import { div } from './view';
import { warnOnce } from './warn';

type Key = string | number | null;
/** What a key is found by: without regard to case, unless that matters. */
type Id = string | null;
interface Entry { id: Id; key: Key; value: any; count: number; gone: boolean; text?: string }

export const isSet = (m: any): m is SetFilterModel => m != null && Array.isArray(m.values);
const dateText = (d: Date, time: boolean): string => `${String(d.getFullYear()).padStart(4, '0')}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}${time ? ` ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` : ''}`;
/** Whether two choices are the same, in whatever order they were made. */
export function sameChoice(a: SetFilterModel, b: SetFilterModel): boolean {
  if (a.values.length !== b.values.length) return false;
  const all = new Set(a.values);
  return b.values.every((v) => all.has(v));
}
const sameWay = (a: any, b: any): boolean => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((k, i) => k === b[i]);
/** What the set filter goes by when the page does not say. */
export function setParams(own: any): object {
  return own?.excelMode === 'windows' ? { buttons: ['apply', 'cancel'], closeOnApply: true } : own?.excelMode === 'mac' ? { buttons: ['reset'], debounceMs: 500 } : {};
}

/** The values there are to choose from. Those of the rows are counted, so that a change costs no more than the rows it is about. */
export class Values<T = any> {
  private entries = new Map<Id, Entry>();
  private rows = new Map<RowNode<T>, { value: any; ids: Id[] }>();
  private built = false;
  /** The page's own list, once there is one. */
  private given: any[] | null = null;
  private asked = 0;
  loading = false;
  private order: Entry[] | null = null;
  private near: Set<Id> | null | undefined;
  private due = false;
  private timer = 0;
  private dead = false;

  constructor(private filters: Filters<T>, private slot: Slot<T>) {}
  private get params(): any { return this.slot.params; }
  private get col(): Column<T> { return this.slot.col; }

  // ── keys ─────────────────────────────────────────────────────────────────────────────────────

  idOf(key: Key): Id { return key === null ? null : this.params.caseSensitive ? String(key) : String(key).toUpperCase(); }
  private keyOf(value: any, node: RowNode<T> | null): Key {
    const { col, params } = this;
    const make = params.keyCreator ?? col.colDef.keyCreator;
    if (!make && this.slot.trail !== null) { warnOnce(`the set filter on column "${col.colId}" needs a keyCreator, as its values are lists of keys`); return null; }
    if (make) return make({ ...this.slot.common, value, node, data: node?.data }) ?? null;
    if (value == null || value === '') return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : dateText(value, col.dataType !== 'date');
    if (typeof value !== 'object') return String(value);
    if (col.dataType !== 'object') warnOnce(`the set filter on column "${col.colId}" needs a keyCreator, as its values are objects`);
    return (node ? col.format(value, node) : null) || String(value);
  }
  /** Every key a value stands for: an array stands for each thing in it. */
  private *read(value: any, node: RowNode<T> | null): Generator<[Key, any]> {
    if (!Array.isArray(value) || this.slot.trail !== null) { yield [this.keyOf(value, node), value]; return; }
    if (value.length === 0) yield [null, null];
    for (const v of value) yield [this.keyOf(v, node), v];
  }
  test(model: SetFilterModel): (value: any, node: any) => boolean {
    const on = new Set(model.values.map((k) => this.idOf(k)));
    return (value, node) => {
      if (!Array.isArray(value) || this.slot.trail !== null) return on.has(this.idOf(this.keyOf(value, node)));
      for (const [k] of this.read(value, node)) if (on.has(this.idOf(k))) return true;
      return false;
    };
  }

  // ── what there is ────────────────────────────────────────────────────────────────────────────

  private count(key: Key, value: any): Id {
    const id = this.idOf(key);
    const e = this.entries.get(id);
    if (e) { if (e.count++ === 0) { e.gone = false; e.value = value; this.moved(); } }
    else { this.entries.set(id, { id, key, value: key === null ? null : value, count: 1, gone: false }); this.moved(); }
    return id;
  }
  private uncount(id: Id): void {
    const e = this.entries.get(id);
    if (!e || --e.count > 0) return;
    const { preservePreviousValues: keep, preservePreviousValuesLimit: limit = 1000 } = this.params;
    if (keep && (limit < 0 || [...this.entries.values()].filter((x) => x.gone).length < limit)) e.gone = true;
    else this.entries.delete(id);
    this.moved();
  }
  private moved(): void { this.order = null; this.near = undefined; if (this.built) this.later(); }
  private later(): void {
    if (this.due) return;
    this.due = true;
    queueMicrotask(() => { this.due = false; if (!this.dead) this.filters.valuesMoved(this.slot); });
  }
  /** Rows may have come to pass the other filters, or not to. Finding out takes a look at every row, so not at each tick. */
  private shifted(): void {
    this.near = undefined;
    if (this.timer !== 0 || this.given !== null || (!this.slot.live && this.slot.model === null)) return;
    this.timer = setTimeout(() => { this.timer = 0; if (this.filters.narrows(this.slot)) this.later(); }, 100) as unknown as number;
  }
  private build(): void {
    if (this.built) return;
    const { params, filters: { grid } } = this;
    if (this.slot.trail === 'tree') grid.synced();
    if (this.built) return;
    if (this.given === null && params.values !== undefined && !this.loading) this.ask();
    if (this.loading) return;
    if (this.given !== null) for (const v of this.given) for (const [k, x] of this.read(v, null)) this.count(k, x);
    else for (const r of grid.sourceRows()) this.add(grid.rows[r]);
    this.built = true;
  }
  /** Asks the page for its list, which may come later. */
  private ask(): void {
    const { values } = this.params;
    if (typeof values !== 'function') { this.given = [...values]; return; }
    const at = ++this.asked;
    this.loading = true;
    let now = true;
    const { api, context, column, colDef } = this.slot.common;
    values({ api, context, column, colDef, success: (list: any[]) => {
      if (at !== this.asked || this.dead) return;
      this.loading = false;
      this.given = list ? [...list] : [];
      if (!now) { this.restart(); this.later(); }
    } });
    now = false;
  }
  private restart(): void {
    const kept = this.params.preservePreviousValues ? [...this.entries.values()] : [];
    this.entries = new Map(kept.map((e) => [e.id, { ...e, count: 0, gone: true }]));
    this.rows.clear();
    this.built = false;
    this.order = null;
    this.near = undefined;
  }
  /** Reads everything again, also the page's list. */
  reload(): void { if (this.params.values !== undefined) { this.given = null; this.loading = false; } this.restart(); this.build(); this.later(); }
  /** Goes by another list than the definition says, or by that one again. */
  use(list: any[] | null): void { this.asked++; this.loading = false; this.given = list; this.restart(); this.later(); }
  /** The rows may say something else now, although none of them changed. */
  recount(): void { if (this.built && this.given === null) { this.restart(); this.later(); } }

  private add(node: RowNode<T>): void {
    // rows with others in them are not at the end of any way
    if (this.slot.trail === 'tree' && this.filters.grid.tree!.at(node.row)?.filled !== false) { this.rows.delete(node); return; }
    const value = this.slot.value(node);
    this.rows.set(node, { value, ids: [...this.read(value, node)].map(([k, v]) => this.count(k, v)) });
  }
  touch(node: RowNode<T>): void {
    if (this.given !== null || this.loading) return;
    // nothing was looked at yet, but a model may be waiting for rows
    if (!this.built) { if (this.slot.model !== null) this.later(); return; }
    this.shifted();
    const had = this.rows.get(node);
    if (had) {
      const value = this.slot.value(node);
      if (value === had.value && typeof value !== 'object') return;
      if (this.slot.trail === 'tree' && !this.filters.grid.tree!.at(node.row)?.filled && sameWay(value, had.value)) return;
      had.ids.forEach((id) => this.uncount(id));
    }
    this.add(node);
  }
  drop(node: RowNode<T>): void {
    const had = this.rows.get(node);
    if (!had) return;
    this.rows.delete(node);
    this.shifted();
    had.ids.forEach((id) => this.uncount(id));
  }

  get size(): number { this.build(); return this.entries.size; }
  get(id: Id): Entry | undefined { this.build(); return this.entries.get(id); }
  /** As they came. */
  all(): Entry[] { this.build(); return [...this.entries.values()]; }
  /** Whether there is anything yet to hold a model against. */
  private get ready(): boolean {
    this.build();
    return !this.loading && (this.given !== null || this.rows.size > 0 || this.filters.grid.options.rowData != null);
  }
  private compare = (a: any, b: any): number => {
    if (a == null || b == null) return a == null ? (b == null ? 0 : -1) : 1;
    if (Array.isArray(a) && Array.isArray(b) && this.slot.trail !== null) {
      for (let i = 0; i < a.length && i < b.length; i++) { const d = this.compare(a[i], b[i]); if (d !== 0) return d; }
      return a.length - b.length;
    }
    if (typeof a === 'object' && !(a instanceof Date)) [a, b] = [this.format(a, ''), this.format(b, '')];
    return a < b ? -1 : a > b ? 1 : 0;
  };
  sorted(): Entry[] {
    this.build();
    if (this.order !== null) return this.order;
    const all = [...this.entries.values()];
    const { params } = this;
    if (!params.suppressSorting) {
      const own = params.comparator ?? this.col.colDef.comparator;
      const by = typeof own === 'function' ? own : this.compare;
      const last = !!params.excelMode;
      all.sort((a, b) => (last && (a.id === null) !== (b.id === null) ? (a.id === null ? 1 : -1) : by(a.value, b.value)));
    }
    return this.order = all;
  }
  /** Another filter lets other rows through. */
  narrowed(): void { this.near = undefined; }
  /** Those in rows that pass the other filters, or null when that is all of them. */
  private within(): Set<Id> | null {
    this.build();
    if (this.near !== undefined) return this.near;
    if (this.given !== null || !this.filters.narrows(this.slot)) return this.near = null;
    const pass = this.filters.others(this.slot);
    const near = new Set<Id>();
    for (const [node, { ids }] of this.rows) if (ids.some((id) => !near.has(id)) && pass(node)) ids.forEach((id) => near.add(id));
    return this.near = near;
  }
  /** What the list shows, in its order. */
  listed(): Entry[] {
    const near = this.within();
    if (near === null) return this.sorted();
    return this.params.suppressSorting && !this.params.preservePreviousValues ? [...near].map((id) => this.entries.get(id)!) : this.sorted().filter((e) => this.available(e));
  }
  available(e: Entry): boolean { const near = this.within(); return near === null || e.gone || near.has(e.id); }

  // ── models ───────────────────────────────────────────────────────────────────────────────────

  /** What a choice comes to: nothing if it leaves nothing out. */
  model(ids: Iterable<Id>): SetFilterModel | null {
    const on = [...ids].map((id) => this.entries.get(id)).filter((e) => e !== undefined);
    if (startsEmpty(this.slot) || (this.params.excelMode && on.length === 0) ? on.length === 0 : on.length === this.size) return null;
    return { values: on.map((e) => e.key as string | null), filterType: 'set' };
  }
  /** A model without what there is not, and null if there is nothing left to filter by it. */
  accept(model: ColumnFilterModel): ColumnFilterModel | null {
    if (!isSet(model)) return null;
    if (!this.ready || (this.slot.trail === 'tree' && this.entries.size === 0 && model.values.length > 0)) return model;
    const ids = new Set<Id>();
    for (const v of model.values) {
      const id = this.idOf(v === '' ? null : v ?? null);
      if (!this.entries.has(id) && this.params.preservePreviousValues) { this.entries.set(id, { id, key: v, value: v, count: 0, gone: true }); this.order = null; }
      if (this.entries.has(id)) ids.add(id);
    }
    // what was there before may be there again
    if (ids.size === 0 && startsEmpty(this.slot)) return model.values.length === 0 && model.filterType === 'set' ? model : { filterType: 'set', values: [] };
    if (this.params.preservePreviousValues && ids.size === model.values.length && ids.size > 0 && model.filterType === 'set') return model;
    const next = this.model(ids);
    return next === null ? null : model.filterType === 'set' && next.values.length === model.values.length && next.values.every((v, i) => v === model.values[i]) ? model : { filterType: 'set', values: next.values };
  }
  /** What someone reads. */
  text(e: Entry): string { return e.text ??= this.format(e.value === '' ? null : e.value, e.key); }
  private format(value: any, key: Key): string {
    const { params, col, slot } = this;
    if (params.valueFormatter) return String(params.valueFormatter({ ...slot.common, value, node: null, data: null }) ?? '');
    if (key === null || value == null) return slot.say('blanks', '(Blanks)');
    if (typeof value === 'boolean') return slot.say(String(value), value ? 'True' : 'False');
    if (value instanceof Date) return dateText(value, col.dataType !== 'date');
    if (typeof value === 'object' && col.colDef.valueFormatter) return String(col.colDef.valueFormatter({ ...slot.common, value, node: null, data: null } as any) ?? '');
    return String(value);
  }
  describe(model: ColumnFilterModel | null): string {
    if (!isSet(model)) return '';
    const on = model.values.map((v) => this.get(this.idOf(v))).filter((e) => e !== undefined && this.available(e)) as Entry[];
    return `(${on.length}) ${on.slice(0, 10).map((e) => this.text(e)).join(',')}${on.length > 10 ? ',...' : ''}`;
  }

  // ── trees ────────────────────────────────────────────────────────────────────────────────────

  get tree(): boolean { return this.params.treeList ?? (this.col.dataType === 'date' || this.col.dataType === 'dateString'); }
  path(e: Entry): (string | null)[] {
    const { treeListPathGetter: own } = this.params;
    const value = e.key === null ? null : e.value;
    if (own) return own(value) ?? [null];
    if (this.slot.trail !== null && Array.isArray(value)) return value.map((k) => (k == null ? null : String(k)));
    if (value === null) return [null];
    const date = value instanceof Date ? value : this.col.dataType === 'dateString' ? readDate(value) : null;
    return date ? [String(date.getFullYear()), String(date.getMonth() + 1), pad(date.getDate())] : [String(value)];
  }
  pathText(key: string | null, level: number, parents: (string | null)[]): string {
    const { treeListFormatter: own, treeListPathGetter } = this.params;
    if (own) return String(own(key, level, parents) ?? '');
    if (key === null) return this.slot.say('blanks', '(Blanks)');
    const month = level === 1 && !treeListPathGetter && (this.col.dataType === 'date' || this.col.dataType === 'dateString') ? MONTHS[+key - 1] : undefined;
    return month ? this.slot.say(month.toLowerCase(), month) : key;
  }
  destroy(): void { this.dead = true; clearTimeout(this.timer); }
}

/** A line of the list: a value, a branch with values under it, or one that stands for others. */
interface Item { id: string; kind: 'all' | 'add' | 'value'; /** In a tree. */ key?: string | null; text: string; entry: Entry | null; level: number; children: Item[] | null; open: boolean; /** The children there is something to see of. */ kept?: Item[] }
interface Line { el: HTMLElement; tick: Tick; box: HTMLElement; shown: string; twist: HTMLElement | null }

/** The list of values to tick, with the input to look for them. */
export class SetForm implements FilterUi {
  readonly el = div('ag-filter-body-wrapper ag-set-filter-body-wrapper');
  private body = div('ag-set-filter');
  private busy = div('ag-filter-loading ag-loading ag-hidden', 'status');
  private none = div('ag-no-matches ag-filter-no-matches ag-hidden');
  private list = div('ag-set-filter-list', 'presentation');
  private port = div('ag-virtual-list-viewport ag-filter-virtual-list-viewport', 'presentation');
  private box: HTMLElement;
  private guards = [div('ag-tab-guard'), div('ag-tab-guard')];
  private mini: Field | null = null;
  private looked = '';
  private on = new Set<Id>();
  /** Excel's way: what is found is added to what was chosen. */
  private adds = false;
  private opened = false;
  /** How many values there were when the list was last drawn up. */
  private size = 0;
  /** All that the branches of a tree stand for, where there is something to see of them. */
  private roots = new Set<Id>();
  private items: Item[] = [];
  private lines = new Map<string, Line>();
  private open = new Set<string>();
  private readonly tree: boolean;
  private readonly height: number;

  constructor(private slot: Slot, private values: Values) {
    const { params, say } = slot;
    this.tree = values.tree;
    this.height = params.cellHeight ?? slot.filters.grid.look.sizes.listItemHeight;
    this.box = div('ag-virtual-list-container ag-filter-virtual-list-container', this.tree ? 'tree' : 'listbox');
    this.box.setAttribute('aria-label', say('ariaFilterList', 'Filter List'));
    if (this.tree) this.list.classList.add('ag-set-filter-tree-list');
    this.busy.textContent = say('loadingOoo', 'Loading...');
    this.none.textContent = say('noMatches', 'No matches');
    this.body.append(this.busy);
    if (!params.suppressMiniFilter) {
      const mini = this.mini = new Field({ search: true, clear: () => this.look(), changed: () => this.look() });
      mini.el.classList.add('ag-mini-filter');
      mini.label(say('ariaSearchFilterValues', 'Search filter values'));
      mini.placeholder(say('searchOoo', 'Search...'));
      mini.input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!params.readOnly) this.enter(e); } });
      this.body.append(mini.el);
    }
    this.port.append(this.box);
    this.list.append(this.guards[0], this.port, this.guards[1]);
    this.body.append(this.none, this.list);
    this.el.append(this.body);
    this.port.tabIndex = -1;
    this.port.addEventListener('scroll', () => this.paint());
    this.box.addEventListener('keydown', (e) => this.key(e));
    // one stop for Tab on each side, which leads to the nearest line
    this.guards.forEach((g, i) => { g.tabIndex = 0; g.addEventListener('focus', () => this.focus(i === 0 ? 0 : this.items.length - 1)); });
    const stops = (on: boolean) => this.guards.forEach((g) => { g.tabIndex = on ? 0 : -1; });
    this.box.addEventListener('focusin', () => stops(false));
    this.box.addEventListener('focusout', () => stops(true));
  }

  // ── what is chosen ───────────────────────────────────────────────────────────────────────────

  reset(): void { this.search(''); }
  read(): ColumnFilterModel | null {
    const { slot, values } = this;
    if (this.adds && this.excel && this.looked !== '') {
      const had = isSet(slot.model) ? slot.model.values.map((v) => values.idOf(v)) : [];
      return values.model(new Set([...had, ...this.on]));
    }
    // Excel leaves out what is not there to be seen
    if (this.excel && this.on.size < values.size) return values.model([...this.on].filter((id) => (this.tree ? this.roots.has(id) : values.available(values.get(id)!))));
    return values.model(this.on);
  }
  show(model: ColumnFilterModel | null): void {
    const { values } = this;
    this.adds = false;
    this.on = new Set(isSet(model) ? model.values.map((v) => values.idOf(v)) : startsEmpty(this.slot) ? [] : values.sorted().map((e) => e.id));
    this.arrange();
  }
  attached(focus: boolean): void {
    const { slot, values } = this;
    if (this.excel && this.looked !== '') { this.search(''); this.show(slot.model); }
    if (slot.params.refreshValuesOnOpen && this.opened) values.reload();
    this.opened = true;
    this.fit();
    this.arrange();
    if (!focus) return;
    if (this.mini) this.mini.input.focus(); else this.focus(0);
  }
  detached(): void { this.list.style.maxHeight = ''; }
  /** In a popup the list ends where the grid does, wherever other filters have pushed it. */
  private fit(): void {
    const { list, slot, height } = this;
    list.style.maxHeight = '';
    if (!list.closest('.ag-popup-child') || list.getClientRects().length === 0) return;
    const room = slot.filters.grid.view.root.getBoundingClientRect().bottom - 2 - list.getBoundingClientRect().top;
    list.style.maxHeight = `${Math.max(height, room)}px`;
  }
  destroy(): void { this.lines.clear(); }
  /** Excel does not let anyone leave out everything. */
  private get valid(): boolean { return !this.excel || this.adds || (this.on.size > 0 && this.on.size === this.values.size) || [...this.on].some((id) => { const e = this.values.get(id); return e !== undefined && this.values.available(e); }); }
  private get excel(): boolean { return this.slot.params.excelMode === 'windows' || this.slot.params.excelMode === 'mac'; }

  /** The values or the rows let through changed. */
  refresh(): void {
    const { state, model } = this.slot;
    if (state === null) this.on = new Set(isSet(model) ? model.values.map((v) => this.values.idOf(v)) : startsEmpty(this.slot) ? [] : this.values.sorted().map((e) => e.id));
    else {
      const every = this.on.size === this.size && !startsEmpty(this.slot);
      this.on = every ? new Set(this.values.sorted().map((e) => e.id)) : new Set([...this.on].filter((id) => this.values.get(id)));
      state.model = this.read();
    }
    this.arrange();
  }

  // ── looking for values ───────────────────────────────────────────────────────────────────────

  get miniFilter(): string | null { return this.looked || null; }
  search(text: string | null): void { this.looked = text ?? ''; this.mini?.set(this.looked); this.arrange(); }
  private look(): void {
    const { slot } = this;
    this.looked = this.mini!.input.value;
    this.port.scrollTop = 0;
    this.arrange();
    if (slot.params.readOnly) { slot.common.filterModifiedCallback(); return; }
    if (this.excel) {
      if (this.looked === '') this.show(slot.model);
      else { this.on = new Set(this.found().map((e) => e.id)); this.adds = false; this.arrange(); }
      slot.edited(this.read(), this.valid);
    } else if (slot.params.applyMiniFilterWhileTyping) { this.only(); slot.edited(this.read(), true, slot.patience > 0 ? undefined : 'now', {}); }
    else slot.common.filterModifiedCallback();
  }
  /** Chooses what was found and nothing else. */
  private only(): void { this.on = new Set((this.looked === '' ? this.values.sorted() : this.found()).map((e) => e.id)); this.arrange(); }
  private enter(e: Event): void {
    const { slot } = this;
    if (this.excel) {
      if (this.looked !== '' && this.found().length === 0) { slot.common.filterModifiedCallback(); return; }
      if (slot.byButton) slot.act('apply', e); else slot.commit();
      return;
    }
    this.only();
    const before = slot.model;
    slot.edited(this.read(), true, 'now');
    if (slot.params.closeOnApply && slot.byButton && slot.model !== before) slot.shut(e);
  }
  /** Blanks are looked for by name only the way Excel does it. */
  private sought(e: Entry): boolean { return (e.id !== null || this.excel) && this.matches(this.values.text(e)); }
  private matches(text: string): boolean {
    const { textFormatter: own, caseSensitive } = this.slot.params;
    const fold = (s: string) => { const t = own ? own(s) ?? '' : s; return caseSensitive ? t : t.toUpperCase(); };
    return fold(text).includes(fold(this.looked));
  }

  // ── the list ─────────────────────────────────────────────────────────────────────────────────

  private found(): Entry[] { return this.items.flatMap((i) => (i.kind !== 'value' || i.level > 0 ? [] : this.under(i))); }
  private under(i: Item): Entry[] { return i.children ? i.children.flatMap((c) => this.under(c)) : i.entry ? [i.entry] : []; }
  private seen(all: Entry[]): Entry[] { return all.filter((e) => this.values.available(e)); }
  /** The lines there are, with the branches that are closed left in one. */
  private arrange(): void {
    const { values, slot, tree, looked } = this;
    const { say, params } = slot;
    // a branch stands for all of its values, also those the other filters leave out
    const entries = values.loading ? [] : tree ? values.sorted() : values.listed();
    const items = tree ? this.branches(entries) : entries.filter((e) => looked === '' || this.sought(e)).map((e): Item => ({ id: `v${e.id === null ? '' : `:${e.id}`}`, kind: 'value', text: values.text(e), entry: e, level: 0, children: null, open: false }));
    const finds = looked !== '' && this.excel;
    this.size = values.size;
    const top: Item[] = [];
    const line = (kind: 'all' | 'add', text: string): Item => ({ id: kind, kind, text, entry: null, level: 0, children: null, open: this.open.has('all') });
    if (!params.suppressSelectAll) top.push(line('all', finds ? say('selectAllSearchResults', '(Select All Search Results)') : say('selectAll', '(Select All)')));
    if (finds && params.excelMode === 'windows') top.push(line('add', say('addCurrentSelectionToFilter', 'Add current selection to filter')));
    const flat = (all: Item[]): Item[] => all.flatMap((i) => (i.children && i.open ? [i, ...flat(i.kept ?? i.children)] : [i]));
    const nothing = items.length === 0 && looked !== '';
    this.items = nothing ? [] : [...top, ...flat(items)];
    display(this.busy, values.loading);
    display(this.none, nothing && !values.loading);
    display(this.list, !nothing && !values.loading);
    this.box.style.height = `${this.items.length * this.height}px`;
    this.port.style.maxHeight = `${10 * this.height}px`;
    this.paint(true);
  }
  private branches(entries: Entry[]): Item[] {
    const { values, looked } = this;
    const root: Item[] = [];
    const by = new Map<string, Item>();
    for (const e of entries) {
      const path = values.path(e);
      let into = root;
      let id = 'v';
      path.forEach((key, level) => {
        id += `/${key === null ? '' : `:${key}`}`;
        const last = level === path.length - 1;
        let item = by.get(id);
        if (!item || (last && item.entry)) {
          item = { id: item ? `${id}#${e.id}` : id, kind: 'value', key, text: values.pathText(key, level, path.slice(0, level)), entry: last ? e : null, level, children: last ? null : [], open: this.open.has(id) };
          by.set(item.id, item);
          into.push(item);
        }
        if (!last) into = item.children ??= [];
      });
    }
    const near = (all: Item[]): Item[] => all.filter((i) => { if (i.children) i.kept = near(i.children); return this.under(i).some((e) => values.available(e)); });
    const seen = near(root);
    this.roots = new Set(seen.flatMap((i) => this.under(i)).map((e) => e.id));
    if (looked === '') return seen;
    const cut = (all: Item[]): Item[] => all.flatMap((i) => {
      if ((i.key !== null || this.excel) && this.matches(i.text)) return [i];
      const children = i.children && cut(i.children);
      return children?.length ? [{ ...i, children }] : [];
    });
    return near(cut(root));
  }
  private state(item: Item): boolean | undefined {
    if (item.kind === 'add') return this.adds;
    const all = this.seen(item.kind === 'all' ? this.found() : this.under(item));
    // with nothing to go by, it goes by what there is besides
    if (all.length === 0) return this.on.size === this.values.size;
    const n = all.reduce((sum, e) => sum + (this.on.has(e.id) ? 1 : 0), 0);
    return n === all.length ? true : n === 0 ? false : undefined;
  }
  private toggle(item: Item): void {
    const { slot } = this;
    if (slot.params.readOnly) return;
    const on = this.state(item) !== true;
    if (item.kind === 'add') this.adds = on;
    // with nothing looked for, all is also what the other filters leave out
    else for (const e of item.kind === 'all' ? (this.looked === '' ? this.values.sorted() : this.found()) : this.under(item)) if (on) this.on.add(e.id); else this.on.delete(e.id);
    this.paint(true);
    slot.edited(this.read(), this.valid, slot.byButton || slot.patience > 0 ? undefined : 'now', {});
  }
  private twist(item: Item, open = !item.open): void {
    if (item.kind === 'all') {
      this.open.clear();
      const all = (items: Item[]): void => items.forEach((i) => { if (i.children) { this.open.add(i.id); all(i.children); } });
      if (open) { this.open.add('all'); all(this.items.filter((i) => i.level === 0)); }
    } else if (!item.children || open === item.open) return;
    else if (open) this.open.add(item.id);
    else this.open.delete(item.id);
    this.arrange();
  }

  /** Draws the lines in sight. */
  private paint(anew = false): void {
    const { port, items, height, lines, box } = this;
    const { activeElement } = box.getRootNode() as Document;
    const first = Math.max(0, Math.floor(port.scrollTop / height) - 5);
    const last = first + Math.ceil((port.clientHeight || 10 * height) / height) + 10;
    const old = new Set(lines.keys());
    let before: Element | null = null;
    items.forEach((item, i) => {
      let line = lines.get(item.id);
      // the one with the focus stays, or the keys would have nowhere to go
      if ((i < first || i > last) && !(line && line.el === activeElement)) return;
      old.delete(item.id);
      const fresh = !line;
      if (!line) { line = this.line(item); lines.set(item.id, line); }
      if (before ? before.nextSibling !== line.el : box.firstChild !== line.el) box.insertBefore(line.el, before ? before.nextSibling : box.firstChild);
      before = line.el;
      if (fresh || anew) this.dress(line, item, i);
    });
    for (const id of old) { const line = lines.get(id)!; lines.delete(id); line.el.remove(); }
  }
  private line(item: Item): Line {
    const el = div('ag-virtual-list-item ag-filter-virtual-list-item', this.tree ? 'treeitem' : 'option');
    const box = div('ag-set-filter-item');
    const at = () => this.items.find((i) => i.id === item.id)!;
    const tick = new Tick('checkbox', '', () => this.toggle(at()));
    tick.el.classList.add('ag-set-filter-item-checkbox');
    tick.input.tabIndex = -1;
    tick.disabled = this.slot.params.readOnly === true;
    let twist: HTMLElement | null = null;
    if (this.tree) {
      twist = document.createElement('span');
      twist.className = 'ag-set-filter-group-icons';
      for (const [name, sign] of [['closed', 'tree-closed'], ['opened', 'tree-open'], ['indeterminate', 'tree-indeterminate']]) {
        const s = document.createElement('span');
        s.className = `ag-set-filter-group-${name}-icon`;
        s.append(icon(sign));
        twist.append(s);
      }
      twist.addEventListener('click', () => this.twist(at()));
      box.append(twist);
      box.classList.toggle('ag-set-filter-add-group-indent', !item.children && item.kind !== 'all');
      if (item.level > 0) box.classList.add(`ag-set-filter-indent-${item.level}`);
      box.style.setProperty('--ag-indentation-level', String(item.level));
    }
    box.append(tick.el);
    el.append(box);
    el.tabIndex = -1;
    const { col, params } = this.slot, { tips } = col.grid.view;
    if (params.showTooltips) tips.attach(el, () => { const { text } = at(); return { value: text, location: 'setFilterValue', def: col.colDef, about: { column: col, colDef: col.colDef, valueFormatted: text }, shows: () => !tips.cuts || [box, tick.el, tick.text].some((x) => x.clientWidth < x.scrollWidth) }; });
    el.addEventListener('click', (e) => {
      if (e.target === tick.input || twist?.contains(e.target as Node)) return;
      e.stopPropagation();
      this.toggle(at());
    }, true);
    return { el, tick, box, shown: '', twist };
  }
  private dress(line: Line, item: Item, i: number): void {
    const { el, tick, twist } = line;
    const { slot } = this;
    const on = this.state(item);
    el.style.height = `${this.height}px`;
    el.style.top = `${i * this.height}px`;
    el.setAttribute('aria-setsize', String(this.items.length));
    el.setAttribute('aria-posinset', String(i + 1));
    el.setAttribute('aria-checked', on === undefined ? 'mixed' : String(on));
    if (tick.on !== on || tick.input.checked !== (on === true)) tick.on = on;
    if (twist) {
      el.setAttribute('aria-level', String(item.level + 1));
      const some = item.children !== null || item.kind === 'all';
      const all = item.kind === 'all' ? this.items.filter((x) => x.children) : [];
      const open = item.kind === 'all' ? (all.every((x) => x.open) && all.length > 0 ? true : all.some((x) => x.open) ? undefined : false) : item.open;
      item.open = open === true;
      if (item.children || item.kind === 'all') el.setAttribute('aria-expanded', String(open === true));
      display(twist, some);
      [open === false, open === true, open === undefined].forEach((is, k) => display(twist.children[k] as HTMLElement, is));
    }
    const label = item.entry?.gone ? slot.params.preservePreviousValuesLabel ?? '' : '';
    const shown = `${item.text}\n${label}`;
    if (line.shown === shown) return;
    line.shown = shown;
    slot.col.grid.view.tips.renew(el);
    const drawn = this.draw(item);
    tick.text.replaceChildren(drawn);
    if (label) { const x = document.createElement('span'); x.className = 'ag-set-filter-item-missing-label'; x.textContent = ` ${label}`; tick.text.append(x); }
  }
  /** The text of a line, or what the page makes of it. */
  private draw(item: Item): Node {
    const { slot } = this;
    let { cellRenderer: own } = slot.params;
    if (typeof own === 'string') own = slot.col.grid.options.components?.[own];
    if (!own) return document.createTextNode(item.text);
    const params = { ...slot.common, value: item.entry ? item.entry.value ?? null : item.text, valueFormatted: item.text, ...slot.params.cellRendererParams };
    let out: any;
    if (own.prototype?.getGui) { const comp = new own(); comp.init?.(params); out = comp.getGui(); }
    else out = own(params);
    if (out instanceof Node) return out;
    const span = document.createElement('span');
    span.innerHTML = String(out ?? '');
    return span;
  }

  // ── keys ─────────────────────────────────────────────────────────────────────────────────────

  private focus(i: number): void {
    const { port, height, items } = this;
    const item = items[Math.max(0, Math.min(i, items.length - 1))];
    if (!item) return;
    const top = items.indexOf(item) * height;
    if (top < port.scrollTop) port.scrollTop = top;
    else if (top + height > port.scrollTop + port.clientHeight) port.scrollTop = top + height - port.clientHeight;
    this.paint();
    this.lines.get(item.id)?.el.focus({ preventScroll: true });
  }
  edge(back: boolean): void { this.focus(back ? 0 : this.items.length - 1); }
  private key(e: KeyboardEvent): void {
    const { items, lines, port, height } = this;
    const i = items.findIndex((x) => lines.get(x.id)?.el.contains(e.target as Node));
    if (i < 0) return;
    const page = Math.max(1, Math.floor(port.clientHeight / height) - 1);
    const to: Record<string, number> = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1, PageDown: i + page, PageUp: i - page };
    if (e.key in to) this.focus(to[e.key]);
    else if (e.key === ' ') this.toggle(items[i]);
    else if (this.tree && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) this.twist(items[i], e.key === 'ArrowRight');
    else if (e.key !== 'Enter') return;
    e.preventDefault();
  }
}
const startsEmpty = (slot: Slot): boolean => slot.params.defaultToNothingSelected === true && !slot.params.excelMode;
