import type { Column } from './columns';
import { groupsOf, laidOut, leaves, matching, treeOf, type Line } from './columntree';
import type { Slot } from './filtering';
import type { Grid } from './grid';
import { display, Field, icon, newId } from './inputs';
import type { ColDef, ColGroupDef, FiltersPanelParams } from './types';
import { div } from './view';

const SEARCH_WAITS = 300;

/** What a line looks like. A column that is in no group looks like one, with nothing but its filter in it. */
interface Look<T> {
  line: Line<T>;
  /** All of it, and the bar to press. */
  el: HTMLElement;
  bar: HTMLElement;
  signs: [open: HTMLElement, closed: HTMLElement];
  title: HTMLElement;
  /** Shows that something in it is filtered. */
  active(on: boolean): void;
  /** Where its lines go, or its filter. */
  box: HTMLElement;
  slot: Slot<T> | null;
}

const sign = (name: string, className?: string): HTMLElement => {
  if (className === undefined) return icon(name);
  const el = document.createElement('span');
  el.className = className;
  el.setAttribute('role', 'presentation');
  el.append(icon(name));
  return el;
};

/** The panel of the side bar with the filters of all columns. */
export class FiltersPanel<T = any> {
  private el = div('ag-filter-toolpanel');
  private head = div('ag-filter-toolpanel-search', 'presentation');
  private twist = div('ag-filter-toolpanel-expand');
  private search!: Field;
  private body = div('ag-filter-list-panel', 'group');
  private none = div('ag-no-matches ag-filter-toolpanel-no-matches ag-hidden');
  private params!: FiltersPanelParams<T>;
  private tree: Line<T>[] = [];
  private looks = new Map<string, Look<T>>();
  private drawn = '';
  /** The groups that are closed, and the columns whose filter is open, by id. */
  private folded = new Set<string>();
  private open = new Set<string>();
  private shown = false;
  private looked = '';
  private timer = 0;
  /** The layout from the page, if any, which is kept until the columns move. */
  private layout: { defs: (ColDef<T> | ColGroupDef<T>)[]; order: Column<T>[] } | null = null;
  /** The order it keeps to while it does not follow the grid. */
  private order: Column<T>[] | null = null;

  constructor(private grid: Grid<T>) {}
  getGui(): HTMLElement { return this.el; }

  init(params: FiltersPanelParams<T>): void {
    const { grid, el, head, twist, body, none } = this;
    this.params = params;
    const say = (key: string, text: string) => grid.say(key, text);
    twist.append(icon('tree-open'), icon('tree-closed'), icon('tree-indeterminate'));
    twist.addEventListener('click', () => this.foldAll(this.unfolded === true));
    this.search = new Field({ search: true, clear: () => this.look(), changed: () => { clearTimeout(this.timer); this.timer = setTimeout(() => this.look(), SEARCH_WAITS) as unknown as number; } });
    this.search.el.classList.add('ag-filter-toolpanel-search-input');
    this.search.label(say('ariaFilterColumnsInput', 'Filter Columns Input'));
    this.search.placeholder(say('searchOoo', 'Search...'));
    head.append(twist, this.search.el);
    none.textContent = say('noMatches', 'No matches');
    el.append(head, body, none);
    const { expandedGroupIds, expandedColIds } = params.initialState ?? {};
    this.tree = this.read();
    if (expandedGroupIds) for (const g of groupsOf(this.tree)) if (!expandedGroupIds.includes(g.key)) this.folded.add(g.key);
    for (const id of expandedColIds ?? []) this.open.add(id);
  }

  // ── what is on it ────────────────────────────────────────────────────────────────────────────

  private skips = (c: Column<T>): boolean => !this.grid.filters.allows(c) || !!c.colDef.suppressFiltersToolPanel;
  private read(): Line<T>[] {
    const { grid, params } = this;
    const { columns } = grid;
    if (this.layout && !params.suppressSyncLayoutWithGrid && this.layout.order.some((c, i) => c !== columns[i])) this.layout = null;
    if (this.layout) return laidOut(grid, this.layout.defs, 'filterToolPanel', this.skips);
    // columns may have come or gone all the same
    if (this.order && (!params.suppressSyncLayoutWithGrid || this.order.length !== columns.length || this.order.some((c) => !columns.includes(c)))) this.order = null;
    if (params.suppressSyncLayoutWithGrid) this.order ??= grid.definedOrder.slice();
    return treeOf(this.order ?? columns, 'filterToolPanel', (c, chain) => this.skips(c) || chain.some((g) => g.def.suppressFiltersToolPanel));
  }

  private look(): void {
    clearTimeout(this.timer);
    this.looked = (this.search.value ?? '').trim().toLowerCase();
    this.draw();
  }
  private isOpen(l: Line<T>): boolean { return l.column ? this.open.has(l.key) : !this.folded.has(l.key); }
  /** Whether all groups are open, or undefined if only some are. */
  private get unfolded(): boolean | undefined {
    const all = groupsOf(this.tree);
    const n = all.filter((l) => this.isOpen(l)).length;
    return n === all.length ? true : n === 0 ? false : undefined;
  }

  // ── opening and closing ──────────────────────────────────────────────────────────────────────

  private turn(l: Line<T>, on: boolean): void {
    if (this.isOpen(l) === on) return;
    if (l.column) this.filter(l.column, on, true);
    else if (on) this.folded.delete(l.key);
    else this.folded.add(l.key);
    this.settled();
  }
  private settled(): void { this.draw(); this.params.onStateUpdated?.(); }
  private foldAll(on: boolean, ids?: string[]): void {
    for (const g of groupsOf(this.tree)) if (!ids || ids.includes(g.key)) { if (on) this.folded.add(g.key); else this.folded.delete(g.key); }
    // columns in no group look like one, but opening them all would be too much
    if (on && !ids) for (const l of this.tree) if (l.column) this.filter(l.column, false);
    this.settled();
  }
  private filter(c: Column<T>, on: boolean, focus = false): void {
    if (this.open.has(c.colId) === on) return;
    if (on) { this.open.add(c.colId); this.fill(c, focus); return; }
    const told = this.looks.get(`c ${c.colId}`)?.slot?.out?.();
    this.open.delete(c.colId);
    told?.();
  }
  /** Puts the filter of a column under its name. */
  private fill(c: Column<T>, focus: boolean): void {
    const look = this.looks.get(`c ${c.colId}`);
    if (!look) return;
    const el = div('ag-filter-toolpanel-instance-filter');
    look.box.replaceChildren(el);
    this.dress();
    look.slot = this.grid.filters.showIn(c, el, focus, () => {
      look.slot = null;
      look.box.replaceChildren();
      // it went elsewhere
      if (this.open.delete(c.colId)) this.dress();
    });
    this.dress();
  }

  // ── drawing ──────────────────────────────────────────────────────────────────────────────────

  /** The panel was opened, or the columns, their filters or the options changed while it is. */
  changed(): void {
    const back = !this.shown;
    this.shown = true;
    this.draw();
    if (back) for (const { slot } of this.looks.values()) slot?.attached('toolPanel', false);
  }
  private draw(): void {
    const { grid, body, looks, params, twist, search, head } = this;
    this.tree = this.read();
    const found = matching(this.tree, this.looked);
    const n = found.flatMap(leaves).length;
    const sketch = (l: Line<T>): unknown => [l.id, l.level, l.children?.map(sketch)];
    const next = JSON.stringify(found.map(sketch));
    const all = new Map<string, Line<T>>();
    const list = (lines: Line<T>[]) => { for (const l of lines) { all.set(l.id, l); if (l.children) list(l.children); } };
    list(this.tree);
    // columns that are gone take their filter along
    for (const [id, look] of looks) {
      const line = all.get(id);
      if (line && line.column === look.line.column && line.level === look.line.level) { look.line = line; continue; }
      const { slot } = look;
      if (line?.column) { const { key } = line; const was = this.open.has(key); slot?.out?.(); if (was) this.open.add(key); } else slot?.out?.()();
      look.el.remove();
      looks.delete(id);
    }
    for (const [id, l] of all) if (!looks.has(id)) looks.set(id, this.make(l));
    if (next !== this.drawn) {
      this.drawn = next;
      const { activeElement } = body.getRootNode() as Document | ShadowRoot;
      const fill = (el: HTMLElement, lines: Line<T>[]) => {
        const parts = lines.map((l) => { const look = looks.get(l.id)!; if (l.children) fill(look.box, l.children); return look.el; });
        if (parts.length !== el.children.length || parts.some((p, i) => p !== el.children[i])) el.replaceChildren(...parts);
      };
      fill(body, found);
      if (activeElement && body.contains(activeElement)) (activeElement as HTMLElement).focus({ preventScroll: true });
      [...body.children].forEach((el, i, { length }) => { el.classList.toggle('ag-first-group-visible', i === 0); el.classList.toggle('ag-last-group-visible', i === length - 1); });
    }
    // a filter may be another one by now
    for (const { line: { column: c }, slot } of [...looks.values()]) if (c && this.open.has(c.colId) && slot?.out == null) this.fill(c, false);
    display(twist, !params.suppressExpandAll);
    display(search.el, !params.suppressFilterSearch);
    display(head, !(params.suppressExpandAll && params.suppressFilterSearch));
    display(this.none, this.looked !== '' && n === 0);
    body.setAttribute('aria-label', `${grid.say('ariaFilterPanelList', 'Filter List')} ${n} ${grid.say('filters', 'Filters')}`);
    this.dress();
  }
  private dress(): void {
    const { grid, twist, unfolded } = this;
    const any = groupsOf(this.tree).length > 0;
    [true, false, undefined].forEach((is, i) => display(twist.children[i] as HTMLElement, any && unfolded === is));
    for (const { line, bar, signs: [open, closed], title, active, box } of this.looks.values()) {
      const on = this.isOpen(line);
      bar.setAttribute('aria-expanded', String(on));
      display(open, on);
      display(closed, !on);
      if (title.textContent !== line.name) title.textContent = line.name;
      active(leaves(line).some((c) => grid.filters.isActive(c)));
      const holds = line.level === 0 || line.children ? box.closest<HTMLElement>('.ag-group-container')! : box;
      display(holds, on);
    }
  }

  private make(line: Line<T>): Look<T> {
    const { level } = line;
    const say = (key: string, text: string) => this.grid.say(key, text);
    const press = (el: HTMLElement) => {
      el.setAttribute('role', 'button');
      el.tabIndex = 0;
      el.addEventListener('click', () => this.turn(look.line, !this.isOpen(look.line)));
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') this.turn(look.line, !this.isOpen(look.line));
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') this.turn(look.line, e.key === 'ArrowRight');
        else return;
        e.preventDefault();
      });
    };
    const text = (className: string) => { const el = document.createElement('span'); el.className = className; return el; };
    const filtered = () => { const el = icon('filter'); el.setAttribute('role', 'img'); el.setAttribute('aria-label', say('ariaFilterActive', 'Filter Active')); return el; };
    /** A column with its filter under it. */
    const instance = (deep: number): [el: HTMLElement, bar: HTMLElement, box: HTMLElement] => {
      const el = div('ag-filter-toolpanel-instance ag-group-item ag-filter-toolpanel-group-item');
      el.style.setProperty('--ag-indentation-level', String(deep));
      const bar = div(`ag-filter-toolpanel-header ag-filter-toolpanel-instance-header ag-filter-toolpanel-group-level-${deep}-header`);
      const box = div('ag-filter-toolpanel-instance-body ag-filter');
      el.append(bar, box);
      return [el, bar, box];
    };
    let look!: Look<T>;
    if (line.column && level > 0) {
      const [el, bar, box] = instance(level);
      const signs: Look<T>['signs'] = [sign('tree-open'), sign('tree-closed')];
      const turns = div('ag-filter-toolpanel-expand');
      turns.append(...signs);
      const title = text('ag-header-cell-text');
      const mark = text('ag-header-icon ag-filter-icon ag-filter-toolpanel-instance-header-icon');
      const { role, ariaLabel } = filtered();
      mark.setAttribute('role', role!);
      mark.setAttribute('aria-label', ariaLabel!);
      mark.append(icon('filter'));
      bar.append(turns, title, mark);
      press(bar);
      look = { line, el, bar, signs, title, active: (on) => display(mark, on), box, slot: null };
      return look;
    }
    const el = div(`ag-filter-toolpanel-group-wrapper${level > 0 ? ' ag-group-item ag-filter-toolpanel-group-item' : ''}`);
    const group = div(`ag-group ag-filter-toolpanel-group ag-group-item-alignment-stretch ag-filter-toolpanel-group-level-${level}`, 'presentation');
    group.style.setProperty('--ag-indentation-level', String(level));
    const bar = div(`ag-group-title-bar ag-filter-toolpanel-group-title-bar ag-unselectable ag-filter-toolpanel-group-level-${level}-header ag-filter-toolpanel-header`);
    const signs: Look<T>['signs'] = [sign('tree-open', 'ag-group-title-bar-icon ag-filter-toolpanel-group-title-bar-icon'), sign('tree-closed', 'ag-group-title-bar-icon ag-filter-toolpanel-group-title-bar-icon')];
    const title = text('ag-group-title ag-filter-toolpanel-group-title');
    const mark = filtered();
    mark.classList.add('ag-filter-toolpanel-group-instance-header-icon');
    bar.append(...signs, title, mark);
    press(bar);
    const inside = div('ag-group-container ag-group-container-vertical ag-filter-toolpanel-group-container');
    inside.id = newId();
    bar.setAttribute('aria-controls', inside.id);
    group.append(bar, inside);
    el.append(group);
    let box = inside;
    if (line.column) {
      const [item, , holds] = instance(level + 1);
      item.firstElementChild!.remove();
      inside.append(item);
      box = holds as HTMLDivElement;
    }
    look = { line, el, bar, signs, title, active: (on) => group.classList.toggle('ag-has-filter', on), box, slot: null };
    return look;
  }

  // ── for the page ─────────────────────────────────────────────────────────────────────────────

  /** The panel was closed, and with it all that was entered but not applied. */
  hidden(): void { this.shown = false; for (const { slot } of this.looks.values()) slot?.detached(); }

  expandFilterGroups(groupIds?: string[]): void { this.foldAll(false, groupIds); }
  collapseFilterGroups(groupIds?: string[]): void { this.foldAll(true, groupIds); }
  expandFilters(colIds?: string[]): void {
    const under = (lines: Line<T>[], chain: Line<T>[]): void => {
      for (const l of lines) {
        if (l.children) { under(l.children, [...chain, l]); continue; }
        if (colIds && !colIds.includes(l.key)) continue;
        for (const g of chain) this.folded.delete(g.key);
        this.filter(l.column!, true, this.shown);
      }
    };
    under(this.tree, []);
    this.settled();
  }
  collapseFilters(colIds?: string[]): void {
    for (const c of this.tree.flatMap(leaves)) if (!colIds || colIds.includes(c.colId)) this.filter(c, false);
    this.settled();
  }
  setFilterLayout(colDefs: (ColDef<T> | ColGroupDef<T>)[]): void { this.layout = { defs: colDefs, order: this.grid.columns.slice() }; this.draw(); }
  syncLayoutWithGrid(): void { this.layout = null; this.order = this.params.suppressSyncLayoutWithGrid ? this.grid.columns.slice() : null; this.draw(); }
  getState(): { expandedGroupIds: string[]; expandedColIds: string[] } {
    const all = groupsOf(this.tree).filter((l) => this.isOpen(l)).map((l) => l.key);
    return { expandedGroupIds: [...new Set(all)], expandedColIds: this.tree.flatMap(leaves).filter((c) => this.open.has(c.colId)).map((c) => c.colId) };
  }

  refresh(params: FiltersPanelParams<T>): boolean { this.params = params; if (this.shown) this.changed(); return true; }
  destroy(): void { clearTimeout(this.timer); for (const { slot } of this.looks.values()) slot?.out?.()(); this.looks.clear(); this.el.remove(); }
}
