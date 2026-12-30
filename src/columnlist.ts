import type { Column } from './columns';
import { groupsOf, laidOut, leaves, matching, treeOf, type Line } from './columntree';
import type { Load, Zone } from './drag';
import { mayBe, type ZoneKind } from './dropzone';
import type { Grid } from './grid';
import type { ColumnGroup } from './groups';
import { display, Field, icon, newId, Tick } from './inputs';
import { Lines } from './lines';
import type { About } from './menu';
import type { Plan } from './plan';
import type { ColDef, ColGroupDef, ColumnListParams, MenuItemDef } from './types';
import { div } from './view';

const within = <T>(c: Column<T>, group: ColumnGroup<T>): boolean => { for (let g = c.group; g !== null; g = g.parent) if (g === group) return true; return false; };
const EDGE = 20, SCROLL_EVERY = 30, SEARCH_WAITS = 300;
const KINDS: ZoneKind[] = ['aggregation', 'rowGroup', 'pivot'];

/** The columns with a checkbox each, in the side bar and in the dialog to choose them from. */
export class ColumnList<T = any> implements Zone<T> {
  readonly el = div('ag-column-select');
  private head = div('ag-column-select-header', 'presentation');
  private twist = div('ag-column-select-header-icon');
  private all: Tick;
  private search: Field;
  private lines: Lines<Line<T>>;
  private none = div('ag-no-matches ag-column-select-no-matches ag-hidden');
  /** All lines, and those that match what is looked for. */
  private tree: Line<T>[] = [];
  private found: Line<T>[] = [];
  private open = new Map<string, boolean>();
  private looked = '';
  private timer = 0;
  /** The layout from the page, if any, which is kept until the columns move. */
  private layout: { defs: (ColDef<T> | ColGroupDef<T>)[]; order: Column<T>[] | null } | null = null;
  /** Where what is dragged would go. */
  private mark: { id: string; after: boolean; to: number } | null = null;
  private roll = 0;

  constructor(private grid: Grid<T>, private plan: Plan<T>, private params: ColumnListParams<T>, private source: 'columnsToolPanel' | 'columnChooser', private turned: () => void = () => {}, private still = false) {
    const { head, twist } = this;
    const say = (key: string, text: string) => grid.say(key, text);
    for (const name of ['tree-open', 'tree-closed', 'tree-indeterminate']) twist.append(icon(name));
    twist.tabIndex = 0;
    const flip = () => this.unfold(undefined, this.unfolded !== true);
    twist.addEventListener('click', flip);
    twist.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); } });
    this.all = new Tick('checkbox', '', () => this.toggle(this.found.flatMap(leaves)));
    this.all.el.classList.add('ag-column-select-header-checkbox');
    this.all.text.classList.add('ag-hidden');
    this.all.input.removeAttribute('aria-labelledby');
    this.all.input.setAttribute('aria-label', say('ariaColumnSelectAll', 'Toggle All Columns Visibility'));
    this.search = new Field({ search: true, clear: () => this.look(), changed: () => { clearTimeout(this.timer); this.timer = setTimeout(() => this.look(), SEARCH_WAITS) as unknown as number; } });
    this.search.el.classList.add('ag-column-select-header-filter-wrapper');
    this.search.label(say('ariaFilterColumnsInput', 'Filter Columns Input'));
    this.search.placeholder(say('searchOoo', 'Search...'));
    head.append(twist, this.all.el, this.search.el);
    this.none.textContent = say('noMatches', 'No matches');
    this.lines = new Lines<Line<T>>({ name: 'column-select', role: 'tree', height: grid.look.sizes.listItemHeight, make: (of) => this.make(of), dress: (el, l) => this.dress(el, l), key: (e, l) => this.key(e, l) });
    this.lines.box.addEventListener('contextmenu', (e) => { e.preventDefault(); const at = this.lines.at(e.clientY); if (at) this.menu(e, this.lines.items[at.i]); });
    this.lines.el.prepend(this.none);
    this.el.append(head, this.lines.el);
    grid.view.drag.zones.add(this);
    this.refresh();
  }

  destroy(): void { clearTimeout(this.timer); clearInterval(this.roll); this.lines.destroy(); this.grid.view.drag.zones.delete(this); this.el.remove(); }
  focusHead(): void { [this.twist, this.all.input, this.search.input].find((el) => el.getClientRects().length > 0)?.focus(); }

  // ── what is on it ────────────────────────────────────────────────────────────────────────────

  /** Whether it goes by the definitions rather than by the grid. */
  private get apart(): boolean { return this.params.suppressSyncLayoutWithGrid === true; }

  private read(): Line<T>[] {
    const { layout, plan, grid } = this;
    // a layout of the page's goes once the columns are in another order
    if (layout?.order && !this.apart && layout.order.some((c, i) => c !== plan.order[i])) this.layout = null;
    if (this.layout) return laidOut(grid, this.layout.defs, 'columnToolPanel', () => false);
    return treeOf(this.apart ? grid.definedOrder : plan.order, 'columnToolPanel', (c, chain) => !!c.colDef.suppressColumnsToolPanel || chain.some((g) => g.def.suppressColumnsToolPanel));
  }

  setLayout(defs: (ColDef<T> | ColGroupDef<T>)[]): void { this.layout = { defs, order: this.plan.order.slice() }; this.refresh(); }
  sync(): void { this.layout = null; this.refresh(); }

  private look(): void {
    clearTimeout(this.timer);
    this.looked = (this.search.value ?? '').trim().toLowerCase();
    this.refresh();
  }
  private isOpen(l: Line<T>): boolean { return this.open.get(l.key) ?? !this.params.contractColumnSelection; }

  /** The groups that are open, by id. */
  get opened(): string[] { return [...new Set(groupsOf(this.tree).filter((l) => this.isOpen(l)).map((l) => l.key))]; }
  /** Whether all groups are open, also those a search leaves out, or undefined if only some are. */
  private get unfolded(): boolean | undefined {
    const all = groupsOf(this.tree);
    const n = all.filter((l) => this.isOpen(l)).length;
    return n === all.length ? true : n === 0 ? false : undefined;
  }
  unfold(ids: string[] | undefined, on: boolean): void {
    for (const l of groupsOf(this.tree)) if (!ids || ids.includes(l.key)) this.open.set(l.key, on);
    this.refresh();
    this.turned();
  }

  // ── what is checked ──────────────────────────────────────────────────────────────────────────

  /** What there is of functions that the column may have, readonly or not. */
  private able(c: Column<T>): boolean { const { enableRowGroup, enablePivot, enableValue } = c.colDef; return enableRowGroup === true || enablePivot === true || enableValue === true; }
  private free(c: Column<T>): boolean { return this.plan.pivotMode ? this.able(c) : !c.colDef.lockVisible; }
  private isOn(c: Column<T>): boolean {
    const { plan } = this;
    return plan.pivotMode ? plan.groups.includes(c) || plan.pivots.includes(c) || plan.values.includes(c) : plan.shows(c);
  }
  private state(cols: Column<T>[]): boolean | undefined {
    const n = cols.filter((c) => this.isOn(c)).length;
    return n === 0 ? false : n === cols.length ? true : undefined;
  }
  private stateOf(l: Line<T>): boolean | undefined { return l.column ? this.isOn(l.column) : this.state(leaves(l).filter((c) => this.free(c))); }
  private get readOnly(): boolean { return this.plan.pivotMode && this.grid.options.functionsReadOnly === true; }

  private toggle(all: Column<T>[]): void {
    const { plan, grid } = this;
    const cols = all.filter((c) => this.free(c));
    if (cols.length === 0 || this.readOnly) { this.refresh(); return; }
    const on = this.state(cols) !== true;
    if (!plan.pivotMode) plan.show(cols.filter((c) => plan.shows(c) !== on), on);
    else if (on) {
      const more: Record<ZoneKind, Column<T>[]> = { aggregation: [], rowGroup: [], pivot: [] };
      for (const c of cols) if (!this.isOn(c)) more[KINDS.find((k) => mayBe(grid, c, k))!].push(c);
      if (more.rowGroup.length > 0) plan.groupBy([...plan.groups, ...more.rowGroup], more.rowGroup);
      if (more.pivot.length > 0) plan.pivotBy([...plan.pivots, ...more.pivot], more.pivot);
      if (more.aggregation.length > 0) plan.totalBy([...plan.values, ...more.aggregation], more.aggregation);
    } else {
      const without = (was: Column<T>[], set: (next: Column<T>[], only: Column<T>[]) => void) => {
        const gone = was.filter((c) => cols.includes(c));
        if (gone.length > 0) set(was.filter((c) => !cols.includes(c)), gone);
      };
      without(plan.groups, (next, gone) => plan.groupBy(next, gone));
      without(plan.pivots, (next, gone) => plan.pivotBy(next, gone));
      without(plan.values, (next, gone) => plan.totalBy(next, gone));
    }
    this.refresh();
  }

  // ── drawing ──────────────────────────────────────────────────────────────────────────────────

  refresh(): void {
    const { params, all, search, twist, head } = this;
    this.tree = this.read();
    this.found = matching(this.tree, this.looked);
    const flat = (lines: Line<T>[]): Line<T>[] => lines.flatMap((l) => (l.children && this.isOpen(l) ? [l, ...flat(l.children)] : [l]));
    const groups = groupsOf(this.tree).length > 0;
    display(twist, groups && !params.suppressColumnExpandAll);
    [true, false, undefined].forEach((is, i) => display(twist.children[i] as HTMLElement, this.unfolded === is));
    display(all.el, !params.suppressColumnSelectAll);
    display(search.el, !params.suppressColumnFilter);
    display(head, !(params.suppressColumnExpandAll && params.suppressColumnSelectAll && params.suppressColumnFilter));
    all.on = this.state(this.found.flatMap(leaves).filter((c) => this.free(c)));
    all.disabled = this.grid.options.functionsReadOnly === true;
    display(this.none, this.looked !== '' && this.found.length === 0);
    const say = (key: string, text: string) => this.grid.say(key, text);
    const items = flat(this.found);
    this.lines.box.setAttribute('aria-label', `${say('ariaColumnPanelList', 'Column List')} ${items.length} ${say('columns', 'Columns')}`);
    this.lines.set(items);
  }

  private ticks = new WeakMap<HTMLElement, Tick>();
  private make(of: () => Line<T>): HTMLElement {
    const { params } = this;
    const line = of();
    const el = div(`ag-column-select-column${line.column ? '' : '-group'}`);
    const what = line.column?.colDef ?? line.group?.def;
    const about = () => { const l = of(); return { column: l.column, columnGroup: l.group, colDef: l.column?.colDef ?? null, colGroupDef: l.group?.def ?? null, api: this.grid.api, context: this.grid.options.context }; };
    const own = what?.toolPanelClass;
    const classes = typeof own === 'function' ? own(about() as any) : own;
    if (classes) el.classList.add(...(Array.isArray(classes) ? classes : String(classes).split(/\s+/)).filter(Boolean));
    if (line.column) el.classList.toggle('ag-column-select-add-group-indent', true);
    else {
      const signs = document.createElement('span');
      signs.className = 'ag-column-group-icons';
      for (const [name, sign] of [['closed', 'tree-closed'], ['opened', 'tree-open']]) {
        const s = document.createElement('span');
        s.className = `ag-column-group-${name}-icon`;
        s.append(icon(sign));
        signs.append(s);
      }
      signs.addEventListener('click', () => this.fold(of()));
      el.append(signs);
    }
    const tick = new Tick('checkbox', '', () => this.toggle(leaves(of())));
    tick.el.classList.add('ag-column-select-checkbox');
    tick.text.classList.add('ag-hidden');
    tick.input.id = newId();
    tick.input.tabIndex = -1;
    tick.input.removeAttribute('aria-labelledby');
    const grab = icon('grip');
    grab.classList.add('ag-drag-handle', `ag-column-select-column${line.column ? '' : '-group'}-drag-handle`);
    grab.style.touchAction = 'none';
    grab.addEventListener('pointerdown', (e) => this.take(e, of()));
    if (this.still) display(grab, false);
    const label = document.createElement('span');
    label.className = 'ag-column-select-column-label';
    label.addEventListener('click', () => { if (!tick.disabled) this.toggle(leaves(of())); });
    el.append(tick.el, grab, label);
    const select = params.columnLabelRendererSelector?.({ ...about(), displayName: line.name, source: this.source } as any);
    const draws = select?.component ?? params.columnLabelRenderer;
    if (draws) label.append(this.own(draws, { ...about(), displayName: line.name, source: this.source, ...(select?.params ?? params.columnLabelRendererParams) }));
    this.ticks.set(el, tick);
    if (line.column || line.group) this.grid.view.tips.named(el, () => of().column ?? of().group!, line.column ? 'columnToolPanelColumn' : 'columnToolPanelColumnGroup', () => of().name, label);
    return el;
  }
  /** The label as the page draws it. */
  private own(what: any, params: object): Node {
    const C = typeof what === 'string' ? this.grid.options.components?.[what] : what;
    let out: any;
    if (C?.prototype?.getGui) { const comp = new C(); comp.init?.(params); out = comp.getGui(); } else out = C?.(params);
    if (out instanceof Node) return out;
    const span = document.createElement('span');
    span.innerHTML = String(out ?? '');
    return span;
  }

  private dress(item: HTMLElement, l: Line<T>): void {
    const { grid, plan, params, mark } = this;
    const say = (key: string, text: string) => grid.say(key, text);
    const el = item.firstElementChild as HTMLElement;
    const tick = this.ticks.get(el)!;
    const open = this.isOpen(l);
    const cols = leaves(l);
    const on = this.stateOf(l);
    for (const c of [...el.classList]) if (c.startsWith('ag-column-select-indent-')) el.classList.remove(c);
    el.classList.add(`ag-column-select-indent-${l.level}`);
    el.style.setProperty('--ag-indentation-level', String(l.level));
    item.setAttribute('aria-level', String(l.level + 1));
    item.setAttribute('aria-label', `${l.name} ${l.column ? say('ariaColumn', 'Column') : say('ariaColumnGroup', 'Column Group')}`);
    item.setAttribute('aria-describedby', tick.input.id);
    if (l.children) {
      item.setAttribute('aria-expanded', String(open));
      const [closed, opened] = el.firstElementChild!.children;
      display(closed as HTMLElement, !open);
      display(opened as HTMLElement, open);
    }
    if (tick.on !== on) tick.on = on;
    // one of its group will do that is not on the list
    tick.disabled = this.readOnly || !(l.group ? grid.columns.filter((c) => within(c, l.group!)) : cols).some((c) => this.free(c));
    tick.input.setAttribute('aria-label', `${say('ariaToggleVisibility', 'Press SPACE to toggle visibility')} (${on === true ? say('ariaVisible', 'visible') : on === false ? say('ariaHidden', 'hidden') : say('ariaIndeterminate', 'indeterminate')})`);
    el.classList.toggle('ag-column-select-column-readonly', tick.disabled && (plan.pivotMode || l.children !== null));
    el.children[l.children ? 2 : 1].classList.toggle('ag-column-select-column-readonly', !cols.some((c) => this.able(c)) && (plan.pivotMode || !cols.every((c) => !c.colDef.suppressMovable && !c.colDef.lockPosition)));
    const label = el.lastElementChild!;
    if (!params.columnLabelRenderer && !params.columnLabelRendererSelector && label.textContent !== l.name) label.textContent = l.name;
    const here = mark?.id === l.id;
    item.classList.toggle('ag-list-item-hovered', here);
    item.classList.toggle('ag-item-highlight-top', here && !mark!.after);
    item.classList.toggle('ag-item-highlight-bottom', here && mark!.after);
  }

  // ── keys and menus ───────────────────────────────────────────────────────────────────────────

  private fold(l: Line<T>, on = !this.isOpen(l)): void { this.open.set(l.key, on); this.refresh(); this.turned(); }
  private key(e: KeyboardEvent, l: Line<T>): boolean {
    if (e.key === ' ') { this.toggle(leaves(l)); return true; }
    if (l.children && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { this.fold(l, e.key === 'ArrowRight'); return true; }
    return false;
  }

  private menu(event: MouseEvent, l: Line<T>): void {
    const { grid, plan } = this;
    const cols = leaves(l);
    const can = (kind: ZoneKind) => cols.some((c) => { const { enableRowGroup, enableValue, enablePivot } = c.colDef; return (kind === 'rowGroup' ? enableRowGroup : kind === 'pivot' ? enablePivot : enableValue) === true && !(kind === 'rowGroup' && grid.lockedGroup(c)); });
    const moves = !plan.pivotMode && this.moves && cols.every((c) => c.isMovable());
    const usual = [
      ...(!plan.pivotMode && cols.some((c) => c.index >= 0) ? ['scrollIntoView'] : []),
      ...(grid.options.functionsReadOnly ? [] : [...(can('rowGroup') ? ['rowGroup'] : []), ...(can('aggregation') ? ['value'] : []), ...(plan.pivotMode && can('pivot') ? ['pivot'] : [])]),
      ...(moves ? ['separator', 'moveUp', 'moveDown'] : []),
    ];
    const about: About<T> = { column: l.column, group: l.group, node: null, value: undefined, own: (name) => this.entry(name, l, can) };
    grid.menus.onList(event, about, this.source, usual);
  }
  /** What one of the menu's own entries does with a line. */
  private entry(name: string, l: Line<T>, can: (kind: ZoneKind) => boolean): MenuItemDef<T> | null | undefined {
    const { grid, plan } = this;
    const cols = leaves(l);
    const say = (key: string, text: string) => grid.say(key, text.replace('$', l.name), [l.name]);
    const some = (kind: ZoneKind, was: Column<T>[], set: (next: Column<T>[]) => void, sign: string, add: [string, string], remove: [string, string]): MenuItemDef<T> | null => {
      if (!can(kind)) return null;
      const free = cols.filter((c) => mayBe(grid, c, kind) && !(kind === 'rowGroup' && grid.lockedGroup(c)));
      const out = cols.some((c) => was.includes(c)) && free.every((c) => was.includes(c));
      return { name: say(...(out ? remove : add)), icon: icon(sign), disabled: grid.options.functionsReadOnly === true, action: () => set(out ? was.filter((c) => !free.includes(c)) : [...was, ...free.filter((c) => !was.includes(c))]) };
    };
    switch (name) {
      case 'scrollIntoView': return { name: say('scrollColumnIntoView', 'Scroll $ into View'), icon: icon('column-arrow'), action: () => { const c = cols.find((x) => x.index >= 0); if (c) grid.view.showColumn(c); } };
      case 'rowGroup': case 'rowUnGroup': return some('rowGroup', plan.groups, (next) => plan.groupBy(next), 'group', ['groupBy', 'Group by $'], ['ungroupBy', 'Un-Group by $']);
      case 'value': return some('aggregation', plan.values, (next) => plan.totalBy(next), 'aggregation', ['addToValues', 'Add $ to values'], ['removeFromValues', 'Remove $ from values']);
      case 'pivot': return plan.pivotMode ? some('pivot', plan.pivots, (next) => plan.pivotBy(next), 'pivot', ['addToLabels', 'Add $ to labels'], ['removeFromLabels', 'Remove $ from labels']) : null;
      case 'moveUp': case 'moveDown': {
        const by = name === 'moveUp' ? -1 : 1;
        const at = this.moves ? this.past(cols, by) : null;
        return { name: grid.say(name, by < 0 ? 'Move Up' : 'Move Down'), icon: icon(by < 0 ? 'up' : 'down'), disabled: at === null, action: () => plan.move(cols, at!) };
      }
    }
    return undefined;
  }
  /** The place past the next column that lets them by. */
  private past(cols: Column<T>[], by: 1 | -1): number | null {
    const { order } = this.plan;
    const rest = order.filter((c) => !cols.includes(c));
    for (let i = order.indexOf(by < 0 ? cols[0] : cols[cols.length - 1]) + by; order[i]; i += by) {
      const at = rest.indexOf(order[i]) + (by > 0 ? 1 : 0);
      if (rest.includes(order[i]) && this.plan.mayMove(cols, at)) return at;
    }
    return null;
  }

  // ── dragging ─────────────────────────────────────────────────────────────────────────────────

  /** Whether the columns can be put in another order here. */
  private get moves(): boolean { return !this.still && !this.params.suppressColumnMove && !this.apart && !this.grid.options.suppressMovableColumns; }

  private take(e: PointerEvent, l: Line<T>): void {
    const { grid, plan } = this;
    const cols = leaves(l);
    grid.view.drag.carry(e, { kind: 'list', cols, part: cols, name: l.name, from: this, source: plan.source, onRows: this.source === 'columnsToolPanel' && !plan.waits && grid.options.allowDragFromColumnsToolPanel === true });
  }

  enter(load: Load<T>): string | null {
    if (load.kind === 'pill') return 'arrows';
    return load.from === this && this.moves && load.cols.every((c) => c.isMovable()) ? 'arrows' : null;
  }
  over(load: Load<T>, e: PointerEvent): void {
    if (load.from !== this || this.enter(load) === null || this.grid.pivoting) return;
    const { lines } = this;
    const box = lines.port.getBoundingClientRect();
    const by = e.clientY < box.top + EDGE ? -1 : e.clientY > box.bottom - EDGE ? 1 : 0;
    clearInterval(this.roll);
    this.roll = 0;
    if (by !== 0) this.roll = setInterval(() => { const was = lines.port.scrollTop; lines.port.scrollTop += by * 5; if (lines.port.scrollTop !== was) this.aim(load, e.clientY); }, SCROLL_EVERY) as unknown as number;
    this.aim(load, e.clientY);
  }
  private aim({ cols }: Load<T>, y: number): void {
    const { lines, plan } = this;
    const at = lines.at(y);
    // under the last line is after it
    const l = at ? lines.items[at.i] : y > lines.box.getBoundingClientRect().bottom ? lines.items[lines.items.length - 1] : undefined;
    let next: ColumnList<T>['mark'] = null;
    if (l && !leaves(l).every((c) => cols.includes(c))) {
      const after = at === null || at.part >= .5;
      const rest = plan.order.filter((c) => !cols.includes(c));
      const under = leaves(l).filter((c) => !cols.includes(c));
      const to = after && !(l.children && this.isOpen(l)) ? rest.indexOf(under[under.length - 1]) + 1 : rest.indexOf(under[0]);
      if (plan.mayMove(cols, to)) next = { id: l.id, after, to };
    }
    if (next?.id === this.mark?.id && next?.after === this.mark?.after) return;
    this.mark = next;
    lines.paint();
  }
  leave(): void { this.cancel(); }
  drop({ cols }: Load<T>): void {
    const { mark } = this;
    this.cancel();
    if (mark) this.plan.move(cols, mark.to);
  }
  cancel(): void {
    clearInterval(this.roll);
    this.roll = 0;
    if (this.mark === null) return;
    this.mark = null;
    this.lines.paint();
  }
}
