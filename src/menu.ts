import { Chooser } from './chooser';
import { SELECTION_COLUMN, type Column } from './columns';
import { moved, type Grid } from './grid';
import { ColumnGroup } from './groups';
import { icon, toggles } from './inputs';
import { enterprise } from './modules';
import type { RowNode } from './node';
import type { Popups } from './popup';
import { TabbedMenu, TABS } from './tabs';
import type { ColumnMenuItemsSource, ColumnMenuTab, IMenuItemComp, MenuItemDef } from './types';
import { div } from './view';
import { autoSize } from './widths';
import { warnOnce } from './warn';

/** How long the mouse rests on an entry before its further entries show, and on another one before they go. */
const OPENS = 300, CLOSES = 100;

/** What a menu is about. */
export interface About<T> {
  column: Column<T> | null; group: ColumnGroup<T> | null; node: RowNode<T> | null; value: any;
  /** Entries that mean something else in the place the menu is for. */
  own?: (name: string) => MenuItemDef<T> | null | undefined;
}
type Entry<T> = MenuItemDef<T> | 'separator';
type Asked<T> = (string | MenuItemDef<T> | null | undefined)[];

const AGGREGATIONS: Record<string, string> = { sum: 'Sum', avg: 'Average', max: 'Max', min: 'Min', count: 'Count', first: 'First', last: 'Last' };

/** One entry on display. */
interface Item<T> { el: HTMLElement; def: MenuItemDef<T>; comp: IMenuItemComp | null; sub: MenuList<T> | null; shut: (() => void) | null }

/** A list of entries, some of which may have more of them behind. */
export class MenuList<T = any> {
  readonly el = div('ag-menu-list ag-focus-managed', 'presentation');
  private items: Item<T>[] = [];
  private active: Item<T> | null = null;
  private timer = 0;

  constructor(private grid: Grid<T>, private popups: Popups, private about: About<T>, entries: Entry<T>[], private done: (e?: Event) => void, private level = 0, private parent: MenuList<T> | null = null) {
    for (const e of entries) {
      if (e !== 'separator') { this.add(e); continue; }
      const line = div('ag-menu-separator');
      line.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < 4; i++) line.append(div('ag-menu-separator-part'));
      this.el.append(line);
    }
    this.el.addEventListener('keydown', (e) => this.key(e));
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.el.addEventListener('focusout', (e) => { if (e.relatedTarget && !(e.relatedTarget as Element).closest('.ag-menu, .ag-tabs')) this.rest(); });
  }

  private get params() { const { grid, about: { column, group, node, value } } = this; return { api: grid.api, context: grid.options.context, column, columnGroup: group, node, value }; }

  private add(def: MenuItemDef<T>): void {
    const item: Item<T> = { el: null!, def, comp: null, sub: null, shut: null };
    const { tips } = this.grid.view;
    let says = def.tooltip;
    let usual: boolean | { suppressTooltip?: boolean; suppressClick?: boolean; suppressMouseDown?: boolean; suppressMouseOver?: boolean; suppressKeyboardSelect?: boolean; suppressTabIndex?: boolean; suppressAria?: boolean; suppressRootStyles?: boolean; suppressFocus?: boolean } = true;
    if (def.menuItem) {
      const comp = item.comp = this.component(def.menuItem);
      if (!comp) return;
      comp.init?.({ ...def, ...def.menuItemParams, api: this.grid.api, context: this.grid.options.context, level: this.level, isAnotherSubMenuOpen: () => this.items.some((i) => i !== item && i.sub !== null),
        openSubMenu: (activate?: boolean) => this.open(item, activate === true), closeSubMenu: () => item.shut?.(), closeMenu: () => this.done(), updateTooltip: (t?: string) => { says = t; tips.renew(item.el); }, onItemActivated: () => this.activate(item) } as any);
      item.el = comp.getGui();
      usual = comp.configureDefaults?.() ?? false;
    } else item.el = this.draw(def);
    const { el } = item;
    if (usual) {
      const less = typeof usual === 'object' ? usual : {};
      if (!less.suppressRootStyles) el.classList.add('ag-menu-option');
      if (def.disabled && !less.suppressRootStyles) el.classList.add('ag-menu-option-disabled');
      if (def.cssClasses) el.classList.add(...def.cssClasses);
      if (!less.suppressTooltip) tips.attach(el, () => ({ value: says, location: 'menu' }));
      if (!less.suppressTabIndex) el.tabIndex = -1;
      if (!less.suppressAria) {
        el.setAttribute('role', def.menuItemRole ?? (def.checked === undefined ? 'menuitem' : 'menuitemcheckbox'));
        if (def.checked !== undefined) el.setAttribute('aria-checked', String(def.checked));
        if (def.disabled) el.setAttribute('aria-disabled', 'true');
        if (def.subMenu) { el.setAttribute('aria-haspopup', def.subMenuRole ?? 'menu'); el.setAttribute('aria-expanded', 'false'); }
      }
      if (!less.suppressClick) el.addEventListener('click', (e) => this.choose(item, e));
      if (!less.suppressMouseOver) {
        el.addEventListener('mouseenter', () => { if (this.activate(item) && def.subMenu) this.later(OPENS, () => this.open(item, false)); });
        el.addEventListener('mouseleave', (e) => {
          clearTimeout(this.timer);
          if (item.shut === null) { if (this.active === item) this.rest(); }
          // off to anywhere but what it opened, which may still be where it is going
          else if (!(e.relatedTarget as Element | null)?.closest?.('.ag-menu') || this.el.contains(e.relatedTarget as Node)) this.later(CLOSES, () => { item.shut?.(); if (this.active === item) this.rest(); });
        });
      }
    }
    this.items.push(item);
    this.el.append(el);
  }

  private component(what: NonNullable<MenuItemDef<T>['menuItem']>): IMenuItemComp | null {
    const C: any = typeof what === 'string' ? this.grid.options.components?.[what] : what;
    if (!C) { warnOnce(`menu item "${String(what)}" is not registered`); return null; }
    return new C() as IMenuItemComp;
  }

  private draw(def: MenuItemDef<T>): HTMLElement {
    const el = div('');
    const part = (name: string, fill?: string | Element | null) => {
      const span = document.createElement('span');
      span.className = `ag-menu-option-part ag-menu-option-${name}`;
      if (fill instanceof Element) span.append(fill);
      else if (fill && name === 'icon') span.innerHTML = fill;
      else if (fill) span.textContent = fill;
      el.append(span);
      return span;
    };
    part('icon', def.checked ? icon('tick') : def.icon).setAttribute('role', 'presentation');
    part('text', def.name);
    part('shortcut', def.shortcut);
    part('popup-pointer', def.subMenu ? icon('small-right') : null);
    return el;
  }

  // ── going about it ───────────────────────────────────────────────────────────────────────────

  private later(ms: number, f: () => void): void { clearTimeout(this.timer); this.timer = setTimeout(f, ms) as unknown as number; }

  private activate(item: Item<T>, byKey = false): boolean {
    if (item.def.disabled && !byKey) return false;
    // the mouse came back from further entries
    this.parent?.keep(this);
    if (this.active === item) { if (!item.el.contains(this.focused)) item.el.focus({ preventScroll: true }); return true; }
    this.rest();
    this.active = item;
    item.el.classList.add('ag-menu-option-active');
    item.comp?.setActive?.(true);
    item.el.focus({ preventScroll: true });
    if (this.items.some((i) => i.sub !== null)) this.later(CLOSES, () => { for (const i of this.items) if (i !== this.active) i.shut?.(); });
    return true;
  }
  private rest(): void {
    const { active } = this;
    if (active === null) return;
    this.active = null;
    active.el.classList.remove('ag-menu-option-active');
    active.comp?.setActive?.(false);
  }
  /** Someone went into the further entries, on the way there maybe over others. */
  private keep(sub: MenuList<T>): void {
    this.parent?.keep(this);
    const item = this.items.find((i) => i.sub === sub);
    if (!item) return;
    clearTimeout(this.timer);
    if (this.active === item) return;
    this.rest();
    this.active = item;
    item.el.classList.add('ag-menu-option-active');
    item.comp?.setActive?.(true);
  }
  first(): void { this.rest(); const item = this.items.find((i) => !i.def.disabled); if (item) this.activate(item); }

  private open(item: Item<T>, into: boolean): void {
    const { subMenu } = item.def;
    clearTimeout(this.timer);
    if (!subMenu || item.def.disabled) return;
    if (item.sub) { if (into) item.sub.first(); return; }
    for (const i of this.items) i.shut?.();
    const box = div('ag-menu', 'presentation');
    box.setAttribute('aria-label', this.grid.say('ariaLabelSubMenu', 'SubMenu'));
    if (Array.isArray(subMenu)) {
      item.sub = new MenuList(this.grid, this.popups, this.about, resolve(this.grid, subMenu, this.about), this.done, this.level + 1, this);
      item.sub.el.setAttribute('role', 'menu');
      box.append(item.sub.el);
    } else box.append((subMenu as { getGui(): HTMLElement }).getGui());
    item.el.setAttribute('aria-expanded', 'true');
    item.comp?.setExpanded?.(true);
    item.shut = this.popups.add({
      el: box, anchor: item.el, place: 'beside', modal: true, toggles: true, type: 'subMenu', about: this.about,
      closed: (e) => {
        const { sub } = item;
        const had = box.contains(this.focused);
        item.sub = item.shut = null;
        sub?.destroy();
        item.el.setAttribute('aria-expanded', 'false');
        item.comp?.setExpanded?.(false);
        if (e instanceof KeyboardEvent || (had && this.active === item)) item.el.focus({ preventScroll: true });
      },
    });
    if (into) item.sub?.first();
  }
  private get focused(): Element | null { return (this.el.getRootNode() as Document | ShadowRoot).activeElement; }

  choose(item: Item<T>, e: Event): void {
    const { def, comp } = item;
    if (def.disabled) return;
    if (def.subMenu) { this.activate(item); comp?.select?.(); this.open(item, e instanceof KeyboardEvent); return; }
    comp?.select?.();
    def.action?.(this.params);
    if (!def.suppressCloseOnSelect) this.done(e);
  }

  private key(e: KeyboardEvent): void {
    const { key } = e;
    const { active } = this;
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      // also those that do nothing, so that one hears of them
      const all = this.items;
      if (all.length === 0) return;
      const at = active ? all.indexOf(active) : key === 'ArrowDown' ? -1 : 0;
      this.activate(all[(at + (key === 'ArrowDown' ? 1 : -1) + all.length) % all.length], true);
    } else if (key === 'ArrowRight') { if (active?.def.subMenu) this.open(active, true); }
    else if (key === 'ArrowLeft') { const item = this.parent?.items.find((i) => i.sub === this); item?.shut?.(); item?.el.focus({ preventScroll: true }); }
    else if (key === 'Enter') { const item = active ?? this.items.find((i) => i.el === this.focused); if (item) this.choose(item, e); }
    else if (key !== 'Tab') return;
    e.preventDefault();
    e.stopPropagation();
  }

  destroy(): void {
    clearTimeout(this.timer);
    for (const i of this.items) { i.shut?.(); i.comp?.destroy?.(); }
  }
}

// ── the grid's own entries ─────────────────────────────────────────────────────────────────────

/** Entries by name made into what they stand for, with lines only between others. */
export function resolve<T>(grid: Grid<T>, asked: Asked<T>, about: About<T>): Entry<T>[] {
  const out: Entry<T>[] = [];
  for (const a of asked) {
    const e = typeof a === 'string' ? named(grid, a, about) : a ?? null;
    if (e !== null && (e !== 'separator' || (out.length > 0 && out[out.length - 1] !== 'separator'))) out.push(e);
  }
  if (out[out.length - 1] === 'separator') out.pop();
  return out;
}

/** The columns a group column stands for that may be let go. */
function letGo<T>(grid: Grid<T>, c: Column<T>): Column<T>[] {
  return grid.groupColumns.filter((g) => (c.showsGroups ? c.shows(g) : g === c && g.colDef.enableRowGroup) && !grid.lockedGroup(g));
}
const canGroup = (c: Column<any>) => c.isPrimary() && !c.service && c.colDef.enableRowGroup === true;

/** Where columns go when they are moved past the next one that lets them. */
function beside<T>(grid: Grid<T>, { column, group }: About<T>, by: 1 | -1): { cols: Column<T>[]; to: number } | null {
  const all = grid.ordered();
  const cols = column ? [column] : all.filter((c) => group!.getLeafColumns().includes(c));
  const { left, centre, right } = grid.arranged();
  const row = [left, centre, right].find((r) => cols.some((c) => r.includes(c))) ?? [];
  const own = row.filter((c) => cols.includes(c));
  const rest = all.filter((c) => !cols.includes(c));
  for (let i = row.indexOf(by < 0 ? own[0] : own[own.length - 1]) + by; row[i]; i += by) {
    const to = rest.indexOf(row[i]) + (by > 0 ? 1 : 0);
    if (rest.includes(row[i]) && grid.mayOrder(moved(all, cols, to))) return { cols, to };
  }
  return null;
}

function named<T>(grid: Grid<T>, name: string, about: About<T>): Entry<T> | null {
  const { column: c, group } = about;
  const own = name === 'separator' ? undefined : about.own?.(name);
  if (own !== undefined) return own;
  const say = (key: string, text: string, ...values: string[]) => grid.say(key, text, values.length > 0 ? values : undefined);
  const { clipboard } = grid.view;
  const from = 'columnMenu';
  const act = (key: string, text: string, sign: string | null, action: () => void, more: Partial<MenuItemDef<T>> = {}): MenuItemDef<T> => ({ name: say(key, text), icon: sign === null ? undefined : icon(sign), action, ...more });
  const pin = (key: string, text: string, to: 'left' | 'right' | null) => c && { name: say(key, text), action: () => grid.pinColumns([c], to, from), checked: c.pinned === to, menuItemRole: 'menuitemradio' as const };
  switch (name) {
    case 'separator': return name;
    case 'sortAscending': return c && act(name, 'Sort Ascending', 'asc', () => grid.sortBy(c, 'asc', from));
    case 'sortDescending': return c && act(name, 'Sort Descending', 'desc', () => grid.sortBy(c, 'desc', from));
    case 'sortUnSort': return c && act(name, 'Clear Sort', 'none', () => grid.sortBy(c, null, from));
    case 'columnFilter': return c && act(name, 'Column Filter', 'filter', () => grid.filters.showFor(c));
    case 'pinSubMenu': return c && { name: say('pinColumn', 'Pin Column'), icon: icon('pin'), subMenu: ['clearPinned', 'pinLeft', 'pinRight'] };
    case 'pinLeft': return pin(name, 'Pin Left', 'left');
    case 'pinRight': return pin(name, 'Pin Right', 'right');
    case 'clearPinned': return pin('noPin', 'No Pin', null);
    case 'valueAggSubMenu': return aggregations(grid, about);
    case 'autoSizeThis': return c && act('autosizeThisColumn', 'Autosize This Column', null, () => autoSize(grid, [c], {}, 'autosizeColumns'));
    case 'autoSizeAll': return act('autosizeAllColumns', 'Autosize All Columns', null, () => autoSize(grid, grid.displayedColumns, {}, 'autosizeColumns'));
    case 'rowGroup': return c && act('groupBy', 'Group by', 'group', () => grid.groupBy([...grid.groupColumns, c], from), { name: `${say('groupBy', 'Group by')} ${c.name}`, disabled: grid.options.functionsReadOnly === true || !canGroup(c) || grid.groupColumns.includes(c) });
    case 'rowUnGroup': {
      if (!c) return null;
      const gone = letGo(grid, c);
      const only = c.showsGroups ? (c.colDef.showRowGroup === true ? null : grid.column(c.colDef.showRowGroup as string)) : c;
      return { name: only === null ? say('ungroupAll', 'Un-Group All') : `${say('ungroupBy', 'Un-Group by')} ${only.name}`, icon: icon('group'), disabled: grid.options.functionsReadOnly === true || gone.length === 0, action: () => grid.groupBy(grid.groupColumns.filter((g) => !gone.includes(g)), from) };
    }
    case 'moveLeft': case 'moveRight': {
      // a cell is no place to move a column from
      if (about.node !== null || (!c && !group)) return null;
      const to = beside(grid, about, name === 'moveLeft' ? -1 : 1);
      return act(name, name === 'moveLeft' ? 'Move Left' : 'Move Right', name === 'moveLeft' ? 'left' : 'right', () => grid.moveColumns(to!.cols, to!.to, from), { disabled: to === null });
    }
    case 'columnChooser': return act(name, 'Choose Columns', 'columns', () => grid.menus.showChooser(c));
    case 'resetColumns': return act(name, 'Reset Columns', null, () => grid.resetState(from));
    case 'expandAll': return act(name, 'Expand All Row Groups', null, () => grid.expandAll(true));
    case 'contractAll': return act('collapseAll', 'Collapse All Row Groups', null, () => grid.expandAll(false));
    case 'copy': return act(name, 'Copy', 'copy', () => clipboard.copy(), { shortcut: say('ctrlC', 'Ctrl+C') });
    case 'copyWithHeaders': return act(name, 'Copy with Headers', 'copy', () => clipboard.copy({ includeHeaders: true }));
    case 'copyWithGroupHeaders': return act(name, 'Copy with Group Headers', 'copy', () => clipboard.copy({ includeHeaders: true, includeGroupHeaders: true }));
    case 'cut': return grid.options.suppressCutToClipboard ? null : act(name, 'Cut', 'cut', () => clipboard.cut('ui'), { shortcut: say('ctrlX', 'Ctrl+X'), disabled: !clipboard.cuts });
    case 'export': return grid.options.suppressCsvExport && grid.options.suppressExcelExport ? null : { name: say(name, 'Export'), icon: icon('save'), subMenu: ['csvExport', 'excelExport'] };
    case 'excelExport': return grid.options.suppressExcelExport ? null : act(name, 'Excel Export', 'excel', () => grid.api.exportDataAsExcel());
    case 'csvExport': return grid.options.suppressCsvExport ? null : act(name, 'CSV Export', 'csv', () => grid.api.exportDataAsCsv());
    case 'paste': return act(name, 'Paste', 'paste', () => clipboard.pasteFromApi(), { shortcut: say('ctrlV', 'Ctrl+V'), disabled: !clipboard.reads || !(c && about.node && c.isCellEditable(about.node)) });
  }
  warnOnce(`menu item "${name}" is not supported yet`);
  return null;
}

/** What a column can be totalled with, which a pivot column's values are too. */
export function aggregates(grid: Grid<any>, c: Column<any>): string[] {
  return (c.valueColumn ?? c).colDef.allowedAggFuncs ?? [...Object.keys(AGGREGATIONS), ...Object.keys(grid.options.aggFuncs ?? {}).filter((n) => !(n in AGGREGATIONS))];
}
export const aggregationName = (grid: Grid<any>, f: string): string => grid.say(f, AGGREGATIONS[f] ?? f);

function aggregations<T>(grid: Grid<T>, { column }: About<T>): MenuItemDef<T> | null {
  const c = column?.valueColumn ?? column;
  if (!c || c.service) return null;
  const one = (name: string, f: string | null): MenuItemDef<T> => ({ name, checked: c.aggFunc === f, menuItemRole: 'menuitemradio', action: () => {
    if (f === null) grid.totalBy(grid.valueColumns.filter((v) => v !== c), 'contextMenu');
    else grid.setAggFunc(c, f, 'contextMenu');
  } });
  return { name: grid.say('valueAggregation', 'Value Aggregation'), icon: icon('aggregation'), disabled: grid.options.functionsReadOnly === true, subMenu: [one(grid.say('noAggregation', 'None'), null), ...aggregates(grid, c).map((f) => one(aggregationName(grid, f), f))] };
}

/** The menu on display. The one with tabs stays open below that of a line in its list of columns. */
interface Open<T> { el: HTMLElement; close: (e?: Event) => void; column: Column<T> | null; button: HTMLElement | null; below: Open<T> | null; tabs?: TabbedMenu<T>; under?: boolean }

/** The menus on the cells and on the headers. */
export class Menus<T = any> {
  private open: Open<T> | null = null;
  /** The tab someone went to last, which the next menu opens with. */
  private last: ColumnMenuTab | null = null;
  private buttons = new Map<Column<T>, HTMLElement>();

  constructor(private grid: Grid<T>) { this.chooser = new Chooser(grid); }

  /** The page has them if it registered them, or if it says what is to be in them. */
  private asked(kind: 'ContextMenu' | 'ColumnMenu'): boolean {
    const { options: o, columns } = this.grid;
    return enterprise(this.grid, kind) || (kind === 'ContextMenu' ? !!o.getContextMenuItems || columns.some((c) => c.colDef.contextMenuItems)
      : !!o.getMainMenuItems || !!o.getColumnMenuItems || columns.some((c) => c.colDef.mainMenuItems || c.colDef.columnMenuItems));
  }

  readonly chooser: Chooser<T>;

  hide(e?: Event): void { while (this.open) this.open.close(e); }
  private gone(menu: Open<T>): void {
    if (this.open === menu) this.open = menu.below;
    else if (this.open?.below === menu) this.open.below = null;
  }
  /** The columns are others, or in another order. */
  changed(): void { this.chooser.changed(); this.open?.tabs?.changed(); }
  /** The button that a menu is open under. */
  get openAt(): HTMLElement | null { return this.open?.button ?? null; }

  private show(entries: Entry<T>[], about: About<T>, how: { column: boolean; label: string; button?: HTMLElement; at?: { x: number; y: number }; event?: MouseEvent; over?: boolean; visible: (on: boolean, by: 'ui' | 'api') => void; back: () => void }): void {
    const below = how.over && this.open?.tabs ? this.open : null;
    if (below === null) this.hide();
    const { grid } = this;
    const { popups } = grid.view;
    const el = div(`ag-menu${how.column ? ' ag-column-menu' : ''}`, 'menu');
    el.setAttribute('aria-label', how.label);
    const list = new MenuList(grid, popups, about, entries, (e) => own.close(e));
    el.append(list.el);
    const { scroller, root } = grid.view;
    const from = { x: scroller.scrollLeft, y: scroller.scrollTop, ...how.at };
    const box = root.getBoundingClientRect();
    const start = { left: scroller.scrollLeft, top: scroller.scrollTop };
    let by: Event | undefined;
    const shut = popups.add({
      el, anchor: how.button ?? root, modal: true, toggles: how.button !== undefined, type: how.column ? 'columnMenu' : 'contextMenu', about, event: how.event,
      ...(how.button ? { place: 'under' as const, gap: 4, nudge: -4 }
        // it goes along with what it was opened on
        : { place: 'at' as const, at: () => ({ x: from.x - box.left - (scroller.scrollLeft - start.left), y: from.y - box.top - (how.column ? 0 : scroller.scrollTop - start.top) }) }),
      closed: (e) => {
        const cause = e ?? by;
        const { activeElement } = root.getRootNode() as Document | ShadowRoot;
        const inside = el.contains(activeElement) || (activeElement?.closest('.ag-menu') ?? null) !== null;
        own.button?.classList.remove('ag-has-menu-open');
        this.gone(own);
        list.destroy();
        if (inside && !(e instanceof MouseEvent)) how.back();
        how.visible(false, cause ? 'ui' : 'api');
      },
    });
    const own: Open<T> = this.open = { el, close: (e) => { by = e; shut(); }, column: how.column ? about.column : null, button: how.button ?? null, below };
    how.button?.classList.add('ag-has-menu-open');
    list.first();
    // with nothing to choose it still hears keys
    if (!el.contains((root.getRootNode() as Document | ShadowRoot).activeElement)) { el.tabIndex = -1; el.focus({ preventScroll: true }); }
    how.visible(true, how.event || how.button ? 'ui' : 'api');
  }

  /** What the page wants in a menu, which may come later, or else what is there by default. */
  private ask(of: any, params: object, usual: Asked<T>, then: (items: Asked<T>) => void): boolean {
    const { api, options: { context } } = this.grid;
    const items = typeof of === 'function' ? of({ ...params, api, context }) : of;
    if (typeof items?.then === 'function') { items.then((late: Asked<T>) => { if (!this.grid.destroyed) then(late ?? usual); }); return true; }
    const all = items ?? usual;
    if (all.length === 0) return false;
    then(all);
    return true;
  }

  // ── on the cells ─────────────────────────────────────────────────────────────────────────────

  /** The right button on a row, on one of its cells maybe, or below the rows. */
  onCells(e: MouseEvent, about: About<T>): void {
    const { grid } = this;
    const o = grid.options;
    if (o.preventDefaultOnContextMenu) e.preventDefault();
    if (o.suppressContextMenu || (e.ctrlKey && !o.allowContextMenuWithControlKey) || !this.asked('ContextMenu')) return;
    if (this.context(about, { x: e.clientX, y: e.clientY }, e)) e.preventDefault();
  }

  showContext({ rowNode, column, value, x, y }: { rowNode?: RowNode<T> | null; column?: Column<T> | null; value?: any; x?: number; y?: number } = {}): void {
    const { view } = this.grid;
    const cell = rowNode && column ? view.cellAt(rowNode, column)?.el : null;
    const box = (cell ?? view.root).getBoundingClientRect();
    const at = x !== undefined && y !== undefined ? { x, y } : cell ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: box.left, y: box.top };
    this.context({ column: column ?? null, node: rowNode ?? null, value, group: null }, at);
  }

  private context(about: About<T>, at: { x: number; y: number }, event?: MouseEvent): boolean {
    const { grid } = this;
    const { column, node, value } = about;
    const usual = node && column ? ['cut', 'copy', 'copyWithHeaders', 'copyWithGroupHeaders', 'paste', 'separator', 'export'] : [];
    return this.ask(column?.colDef.contextMenuItems ?? grid.options.getContextMenuItems, { column, node, value, defaultItems: node ? usual : undefined, event }, usual, (items) => {
      const entries = resolve(grid, items, about);
      if (entries.length === 0) return;
      this.show(entries, about, {
        column: false, label: grid.say('ariaLabelContextMenu', 'Context Menu'), at: { x: at.x + 1, y: at.y + 1 }, event,
        visible: (visible, source) => grid.emit('contextMenuVisibleChanged', { visible, source: event && visible ? 'ui' : source }),
        back: () => grid.view.focus.take(),
      });
    });
  }

  // ── on the headers ───────────────────────────────────────────────────────────────────────────

  /** What a column's menu has when nobody says otherwise. */
  usual({ column: c, group }: About<T>): string[] {
    const { grid } = this;
    const { options: o } = grid;
    const moves = () => { const cols = c ? [c] : group?.getLeafColumns() ?? []; return cols.length > 0 && cols.every((x) => x.isMovable()) && c?.colId !== SELECTION_COLUMN; };
    // with tabs there is one for the columns, and one for the filter
    const { legacy } = this;
    const last = [...(legacy ? [] : ['columnChooser']), 'resetColumns'];
    if (!c) return [...(moves() ? ['moveLeft', 'moveRight', 'separator'] : []), ...last];
    const { colDef: d } = c;
    const checks = c.colId === SELECTION_COLUMN;
    const sort = grid.shownSort(c);
    const groups = grid.groupColumns;
    const grouped = c.showsGroups ? groups.length > 0 && 'rowUnGroup' : canGroup(c) && !grid.lockedGroup(c) && (groups.includes(c) ? 'rowUnGroup' : 'rowGroup');
    const totals = c.pivotKeys !== null || (groups.length > 0 && d.enableValue && !c.service);
    return [
      ...(c.isSortable() && !checks && !legacy ? [...(sort === 'asc' ? [] : ['sortAscending']), ...(sort === 'desc' ? [] : ['sortDescending']), ...(sort ? ['sortUnSort'] : []), 'separator'] : []),
      ...(!legacy && grid.filters.allows(c) && d.suppressHeaderFilterButton && (!d.floatingFilter || d.suppressFloatingFilterButton) ? ['columnFilter', 'separator'] : []),
      ...(d.lockPinned ? [] : ['pinSubMenu']),
      ...(totals ? ['valueAggSubMenu'] : []),
      ...(d.lockPinned && !totals ? [] : ['separator']),
      ...(d.suppressAutoSize || checks ? [] : ['autoSizeThis']), 'autoSizeAll', 'separator',
      ...(grouped ? [grouped, 'separator'] : []),
      ...(moves() ? ['moveLeft', 'moveRight', 'separator'] : []),
      ...last,
      ...(groups.length > (o.pivotMode ? 1 : 0) ? ['expandAll', 'contractAll'] : []),
    ];
  }

  /** What the page has for the menu of a column or group, wherever that shows. */
  wants(about: About<T>, source: ColumnMenuItemsSource, usual: string[], then: (entries: Entry<T>[]) => void): boolean {
    const { column, group } = about;
    const { getColumnMenuItems, getMainMenuItems } = this.grid.options;
    const def = column?.colDef ?? group?.def;
    const both = def?.columnMenuItems ?? getColumnMenuItems;
    const of = both ?? (source === 'columnMenu' ? def?.mainMenuItems ?? getMainMenuItems : undefined);
    return this.ask(of, { column, columnGroup: group, defaultItems: usual, ...(both ? { source } : {}) }, usual, (items) => {
      const entries = resolve(this.grid, items, about);
      if (entries.length > 0) then(entries);
    });
  }

  private header(about: About<T>, how: { button: HTMLElement } | { at: { x: number; y: number }; event?: MouseEvent }): boolean {
    const { grid } = this;
    const { column, group } = about;
    return this.wants(about, 'columnMenu', this.usual(about), (entries) => this.show(entries, about, {
      ...how, column: true, label: grid.say('ariaLabelColumnMenu', 'Column Menu'),
      visible: (visible) => grid.emit('columnMenuVisibleChanged', { visible, switchingTab: false, key: 'columnMenu', column, columnGroup: group }),
      back: () => { const to = column ?? group; if (to && (!column || column.index >= 0)) grid.view.focus.setHeader(to); },
    }));
  }

  // ── with tabs ────────────────────────────────────────────────────────────────────────────────

  get legacy(): boolean { return this.grid.options.columnMenu === 'legacy'; }
  /** Whether the menu has more to it than the filter. */
  get tabbed(): boolean { return this.asked('ColumnMenu'); }
  /** The tabs that a column's menu has. */
  private tabsOf(c: Column<T>): ColumnMenuTab[] {
    const has = (name: ColumnMenuTab) => (name === 'filterMenuTab' ? this.grid.filters.allows(c) : this.tabbed);
    return (c.colDef.menuTabs ?? TABS).filter((name) => TABS.includes(name) && has(name));
  }
  /** Opens a column's menu with its tabs, or with its filter only. */
  tabs(column: Column<T>, button: HTMLElement, filter: boolean): void {
    const { grid } = this;
    const tabs = filter ? ['filterMenuTab' as const] : this.tabsOf(column);
    if (tabs.length === 0) return;
    if (!this.tabbed) { grid.filters.show(column, button, 'columnMenu'); return; }
    if (!tabs.includes('generalMenuTab')) { this.showTabs(column, button, tabs, []); return; }
    const about: About<T> = { column, group: null, node: null, value: undefined };
    const { getColumnMenuItems, getMainMenuItems } = grid.options;
    const { colDef: d } = column;
    const both = d.columnMenuItems ?? getColumnMenuItems;
    const usual = this.usual(about);
    if (!this.ask(both ?? d.mainMenuItems ?? getMainMenuItems, { column, columnGroup: null, defaultItems: usual, ...(both ? { source: 'columnMenu' } : {}) }, usual, (items) => this.showTabs(column, button, tabs, resolve(grid, items, about)))) this.showTabs(column, button, tabs, []);
  }
  private showTabs(column: Column<T>, button: HTMLElement, tabs: ColumnMenuTab[], entries: Entry<T>[]): void {
    this.hide();
    const { grid } = this;
    const { popups, root } = grid.view;
    grid.filters.hide();
    let by: Event | undefined;
    let shut = () => {};
    const close = (e?: Event) => { by = e; shut(); };
    const about: About<T> = { column, group: null, node: null, value: undefined };
    const list = tabs.includes('generalMenuTab') ? new MenuList(grid, popups, about, entries, close) : null;
    list?.el.setAttribute('role', 'menu');
    const told = (visible: boolean, key: ColumnMenuTab, switchingTab = false) => grid.emit('columnMenuVisibleChanged', { visible, switchingTab, key, column, columnGroup: null });
    const filter = tabs.includes('filterMenuTab') ? grid.filters.lend(column, close) : null;
    const menu = new TabbedMenu(grid, column, tabs, this.last && tabs.includes(this.last) ? this.last : tabs[0], list, filter, (from, to) => { this.last = to; told(false, from, true); told(true, to, true); });
    const { el } = menu;
    el.setAttribute('aria-label', grid.say('ariaLabelColumnMenu', 'Column Menu'));
    shut = popups.add({
      el, anchor: button, place: 'under', modal: true, toggles: true, type: 'columnMenu', about: { column, node: null },
      closed: (e) => {
        const cause = e ?? by;
        const inside = el.contains((root.getRootNode() as Document | ShadowRoot).activeElement);
        const source = own.button!;
        source.classList.remove('ag-has-menu-open');
        this.gone(own);
        menu.destroy();
        filter?.back();
        if (cause instanceof KeyboardEvent || (inside && !(e instanceof MouseEvent))) source.closest<HTMLElement>('[tabindex]')?.focus({ preventScroll: true });
        told(false, menu.now);
      },
    });
    const own: Open<T> = this.open = { el, close, column, button, below: null, tabs: menu, under: button.closest('.ag-floating-filter') !== null };
    button.classList.add('ag-has-menu-open');
    menu.enter();
    told(true, menu.now);
  }

  private get byRight(): boolean { return !this.legacy && this.asked('ColumnMenu'); }

  /** The right button on a header, or next to them. */
  onHeader(e: MouseEvent, column: Column<T> | null, group: ColumnGroup<T> | null): void {
    const { grid } = this;
    if (grid.options.preventDefaultOnContextMenu) e.preventDefault();
    const def = column?.colDef ?? group?.def;
    if (this.byRight && !def?.suppressHeaderContextMenu && this.header({ column, group, node: null, value: undefined }, { at: { x: e.clientX + 1, y: e.clientY + 1 }, event: e })) e.preventDefault();
    if (column || group) grid.emit('columnHeaderContextMenu', { column: column ?? group });
  }

  /** The button in a header that opens the column's menu. */
  headerButton(col: Column<T>): HTMLElement | null {
    const { grid } = this;
    const { legacy } = this;
    if (!this.hasMenu(col)) return null;
    let el = this.buttons.get(col);
    if (!el) {
      const made = el = document.createElement('span');
      el.className = 'ag-header-icon ag-header-cell-menu-button';
      el.setAttribute('aria-hidden', 'true');
      toggles(el, () => {
        const own = this.open?.button === made || grid.filters.openAt === made;
        this.hide();
        grid.filters.hide();
        if (!own) this.showFor(col, made);
        return !own;
      });
      this.buttons.set(col, el);
    }
    const sign = `ag-icon-${legacy ? 'menu' : 'menu-alt'}`;
    if (!el.firstElementChild?.classList.contains(sign)) el.replaceChildren(icon(legacy ? 'menu' : 'menu-alt'));
    el.classList.toggle('ag-header-menu-icon', !legacy);
    el.classList.toggle('ag-header-menu-always-show', grid.options.suppressMenuHide ?? !legacy);
    return el;
  }

  private hasMenu(c: Column<T>): boolean {
    if (c.colDef.suppressHeaderMenuButton || c.colId === SELECTION_COLUMN) return false;
    return this.legacy ? this.tabsOf(c).length > 0 : this.tabbed;
  }
  private showFor(column: Column<T>, button: HTMLElement): void { if (this.legacy) { this.tabs(column, button, false); return; } this.grid.filters.hide(); this.header({ column, group: null, node: null, value: undefined }, { button }); }
  /** Opens a column's menu from the code or by a key, under its button or its header. */
  showColumn(column: Column<T>): void {
    const { view } = this.grid;
    view.showColumn(column);
    view.paint();
    const button = this.anchor(column);
    if (button) this.showFor(column, button);
  }
  private anchor(column: Column<T>): HTMLElement | undefined {
    const button = this.buttons.get(column);
    return button?.isConnected ? button : this.grid.view.heads.find((h) => h.column === column && !h.floating)?.el;
  }
  /** Alt with the arrow down on a header. */
  byKey(column: Column<T>): boolean {
    if (!this.hasMenu(column)) return false;
    this.showColumn(column);
    return true;
  }

  /** The headers were drawn anew. */
  redrawn(): void {
    const { open } = this;
    if (!open?.button || !open.column || open.button.isConnected) return;
    const next = open.under ? this.grid.filters.floating(open.column).button : this.anchor(open.column);
    if (!next) return;
    open.button = next;
    next.classList.add('ag-has-menu-open');
    this.grid.view.popups.move(open.el, next);
  }
  forget(there: (c: Column<T>) => boolean): void { for (const c of this.buttons.keys()) if (!there(c)) this.buttons.delete(c); }

  showChooser(column: Column<T> | null): void { this.chooser.show(column, column?.colDef.columnChooserParams); }

  // ── in the panels ────────────────────────────────────────────────────────────────────────────

  /** The right button on a line of a list of columns. */
  onList(event: MouseEvent, about: About<T>, source: ColumnMenuItemsSource, usual: string[]): void {
    // one for another line, maybe, but not the menu that the list is in
    if (this.open?.tabs?.el.contains(event.target as Node) !== true) { if (this.open?.below) this.open.close(); else this.hide(); }
    this.wants(about, source, usual, (entries) => this.panel(event, about, entries));
  }
  /** The right button on a column in a panel for grouping, pivoting or totals. It moves on from there where it can. */
  onPill(event: MouseEvent, column: Column<T>, source: 'rowGroup' | 'pivot' | 'aggregation', across: boolean, moves: { back: (() => void) | null; on: (() => void) | null }): void {
    const { grid } = this;
    this.hide();
    const [back, on] = across ? ['moveLeft', 'moveRight'] : ['moveUp', 'moveDown'];
    const texts: Record<string, [string, string]> = { moveLeft: ['Move Left', 'left'], moveRight: ['Move Right', 'right'], moveUp: ['Move Up', 'up'], moveDown: ['Move Down', 'down'] };
    const about: About<T> = { column, group: null, node: null, value: undefined, own: (name) => {
      if (name !== back && name !== on) return undefined;
      const move = name === back ? moves.back : moves.on;
      return { name: grid.say(name, texts[name][0]), icon: icon(texts[name][1]), disabled: move === null, action: () => move!() };
    } };
    this.ask(grid.options.getColumnDropZoneMenuItems, { column, source, defaultItems: [back, on] }, [back, on], (items) => this.panel(event, about, resolve(grid, items, about)));
  }
  private panel(event: MouseEvent, about: About<T>, entries: Entry<T>[]): void {
    if (entries.length === 0) return;
    const from = event.target as HTMLElement;
    this.show(entries, about, { column: false, label: this.grid.say('ariaLabelContextMenu', 'Context Menu'), at: { x: event.clientX + 1, y: event.clientY + 1 }, event, over: true, visible: () => {}, back: () => (from.closest('[tabindex]') as HTMLElement | null)?.focus({ preventScroll: true }) });
  }
}
