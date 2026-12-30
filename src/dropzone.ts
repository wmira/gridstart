import type { Column } from './columns';
import type { Load, Zone } from './drag';
import type { Grid } from './grid';
import { icon } from './inputs';
import { aggregates } from './menu';
import type { Plan } from './plan';
import { div } from './view';

const kindOf = (f: unknown): unknown => (typeof f === 'function' ? 'agg' : f);

export type ZoneKind = 'rowGroup' | 'aggregation' | 'pivot';
const LOOKS = {
  rowGroup: { name: 'rowgroup', sign: 'group', key: 'groups', title: 'Row Groups', empty: ['rowGroupColumnsEmptyMessage', 'Drag here to set row groups'] },
  aggregation: { name: 'aggregation', sign: 'aggregation', key: 'values', title: 'Values', empty: ['valueColumnsEmptyMessage', 'Drag here to aggregate'] },
  pivot: { name: 'pivot', sign: 'pivot', key: 'pivots', title: 'Column Labels', empty: ['pivotColumnsEmptyMessage', 'Drag here to set column labels'] },
} as const;

/** Whether people may group by a column, pivot by it or total it. */
export function mayBe(grid: Grid<any>, c: Column<any>, kind: ZoneKind): boolean {
  if (!c.isPrimary() || c.service || grid.options.functionsReadOnly) return false;
  const { enableRowGroup, enableValue, enablePivot } = c.colDef;
  return (kind === 'rowGroup' ? enableRowGroup : kind === 'pivot' ? enablePivot : enableValue) === true;
}

/** Shows the columns the rows are grouped by, or pivoted by, or those totalled, and takes others that are dropped on it. */
export class DropZone<T = any> implements Zone<T> {
  readonly el: HTMLElement;
  private list: HTMLElement;
  private title: HTMLElement;
  /** What is dragged over it, and where it would go. */
  private here: { cols: Column<T>[]; at: number; hid: Column<T>[] } | null = null;
  private popup: (() => void) | null = null;
  private looks = '';
  private pills: { col: Column<T>; el: HTMLElement; ghost: boolean }[] = [];

  constructor(private grid: Grid<T>, private plan: Plan<T>, readonly kind: ZoneKind, private across: boolean) {
    const { name, sign } = LOOKS[kind];
    const way = this.way;
    this.el = div(`ag-unselectable ag-column-drop ag-column-drop-${way} ag-column-drop-${name} ag-column-drop-${way}-${name} ag-focus-managed`, 'presentation');
    this.title = div(`ag-column-drop-title-bar ag-column-drop-${way}-title-bar`);
    this.title.setAttribute('aria-hidden', 'true');
    const mark = icon(sign);
    mark.classList.add('ag-column-drop-icon', `ag-column-drop-${way}-icon`);
    this.title.append(mark);
    if (!across) this.title.append(this.span('title', grid.say(LOOKS[kind].key, LOOKS[kind].title)));
    this.list = div(`ag-column-drop-list ag-column-drop-${way}-list`);
    this.el.append(this.title, this.list);
    this.el.addEventListener('keydown', (e) => this.key(e));
    grid.view.drag.zones.add(this);
  }
  private get way(): string { return this.across ? 'horizontal' : 'vertical'; }
  private span(name: string, text = ''): HTMLSpanElement {
    const el = document.createElement('span');
    el.className = `ag-column-drop-${name} ag-column-drop-${this.way}-${name}`;
    el.textContent = text;
    return el;
  }

  /** Its columns. */
  get cols(): Column<T>[] { return this.kind === 'rowGroup' ? this.plan.groups : this.kind === 'pivot' ? this.plan.pivots : this.plan.values; }
  private set(cols: Column<T>[]): void { if (this.kind === 'rowGroup') this.plan.groupBy(cols); else if (this.kind === 'pivot') this.plan.pivotBy(cols); else this.plan.totalBy(cols); }
  private locked(c: Column<T>): boolean { return this.kind === 'rowGroup' && this.grid.lockedGroup(c); }
  private fixed(c: Column<T>): boolean { return this.grid.options.functionsReadOnly === true || this.locked(c); }
  private get sorts(): boolean {
    const { rowGroupPanelSuppressSort, pivotPanelSuppressSort } = this.grid.options;
    return this.kind === 'aggregation' ? false : !this.across || !(this.kind === 'rowGroup' ? rowGroupPanelSuppressSort : pivotPanelSuppressSort);
  }

  // ── drawing ──────────────────────────────────────────────────────────────────────────────────

  refresh(): void {
    const { grid, list, here, cols, plan } = this;
    const { title, key, empty } = LOOKS[this.kind];
    const { activeElement } = list.getRootNode() as Document | ShadowRoot;
    const held = this.pills.find((p) => p.el === activeElement)?.col;
    const shown = here ? cols.filter((c) => !here.cols.includes(c)) : cols.slice();
    if (here) shown.splice(here.at, 0, ...here.cols);
    // as they are, they keep their elements, which may have the focus or a list open
    const looks = JSON.stringify([shown.map((c) => [c.colId, c.nameAt('columnDrop'), here?.cols.includes(c), this.fixed(c), this.sorts && c.isSortable(), kindOf(plan.agg(c)), this.kind === 'pivot' ? plan.pivotSort(c) : plan.sort(c)])]);
    if (looks === this.looks) return;
    this.looks = looks;
    this.pills = shown.map((col, i) => ({ col, ghost: here?.cols.includes(col) === true, el: this.pill(col, i, shown.length) }));
    for (const p of this.pills) p.el.classList.toggle('ag-column-drop-cell-ghost', p.ghost);
    this.el.classList.toggle('ag-column-drop-empty', shown.length === 0);
    list.setAttribute('role', shown.length === 0 ? 'presentation' : 'listbox');
    if (shown.length === 0) { list.removeAttribute('aria-label'); list.replaceChildren(this.span('empty-message', grid.say(empty[0], empty[1]))); return; }
    list.setAttribute('aria-label', grid.say(`aria${this.kind === 'rowGroup' ? 'RowGroup' : this.kind === 'pivot' ? 'Pivot' : 'Values'}DropZonePanelLabel`, title ?? key));
    list.replaceChildren(...this.pills.flatMap(({ el }, i) => {
      if (!this.across || i === 0 || this.kind === 'aggregation') return [el];
      const mark = icon('small-right');
      mark.classList.add('ag-column-drop-cell-separator', 'ag-column-drop-horizontal-cell-separator');
      return [mark, el];
    }));
    if (held) this.pills.find((p) => p.col === held)?.el.focus({ preventScroll: true });
  }

  private pill(c: Column<T>, i: number, n: number): HTMLElement {
    const { grid, plan, kind } = this;
    const say = (key: string, text: string) => grid.say(key, text);
    const name = c.nameAt('columnDrop');
    const el = this.span('cell');
    el.setAttribute('role', 'option');
    el.tabIndex = 0;
    el.setAttribute('aria-posinset', String(i + 1));
    el.setAttribute('aria-setsize', String(n));
    el.setAttribute('aria-haspopup', 'menu');
    const grab = this.span('cell-drag-handle');
    grab.classList.add('ag-drag-handle');
    grab.append(icon('grip'));
    grab.style.touchAction = 'none';
    grab.addEventListener('pointerdown', (e) => { if (!this.fixed(c)) grid.view.drag.carry(e, { kind: 'pill', cols: [c], part: [c], name: c.nameAt('columnDrop'), from: this }); });
    if (this.fixed(c)) grab.classList.add('ag-column-select-column-readonly');
    const f = plan.agg(c);
    const agg = typeof f === 'string' ? say(f, f) : say('aggFunc', 'agg');
    const text = this.span('cell-text', kind === 'aggregation' ? `${agg}(${name})` : name);
    text.setAttribute('aria-hidden', 'true');
    const signs = document.createElement('span');
    signs.className = 'ag-sort-indicator-container';
    const sort = this.sorts && c.isSortable() ? (kind === 'pivot' ? plan.pivotSort(c) : plan.sort(c)) : null;
    if (sort) {
      const s = document.createElement('span');
      s.className = `ag-sort-indicator-icon ag-sort-${sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : 'mixed'}-icon`;
      s.append(icon(sort === 'mixed' ? 'none' : sort));
      signs.append(s);
    }
    const x = this.span('cell-button');
    x.append(icon('cancel'));
    x.classList.toggle('ag-hidden', this.fixed(c));
    x.addEventListener('click', (e) => { e.stopPropagation(); this.remove(c); });
    el.append(grab, text, signs, x);
    grid.view.tips.named(el, () => c, kind === 'rowGroup' ? 'rowGroupColumnsList' : kind === 'pivot' ? 'pivotColumnsList' : 'valueColumnsList', () => name);
    const does = kind === 'aggregation' ? say('ariaDropZoneColumnValueItemDescription', 'Press ENTER to change the aggregation type') : this.sorts && c.isSortable() ? say('ariaDropZoneColumnGroupItemDescription', 'Press ENTER to sort') : null;
    const way = sort === 'asc' ? ` ${say('ariaDropZoneColumnComponentSortAscending', 'ascending')}` : sort === 'desc' ? ` ${say('ariaDropZoneColumnComponentSortDescending', 'descending')}` : '';
    el.setAttribute('aria-label', [kind === 'aggregation' ? `${agg}${say('ariaDropZoneColumnComponentAggFuncSeparator', ' of ')}${name}` : name + way, does, this.fixed(c) ? null : say('ariaDropZoneColumnComponentDescription', 'Press DELETE to remove')].filter(Boolean).join('. '));
    el.addEventListener('click', (e) => this.press(c, e.shiftKey || e.ctrlKey || e.metaKey));
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!this.fixed(c)) this.menu(c, e); });
    return el;
  }

  // ── what people do with them ─────────────────────────────────────────────────────────────────

  private remove(c: Column<T>): void { if (!this.fixed(c)) this.set(this.cols.filter((x) => x !== c)); }
  private press(c: Column<T>, add: boolean): void {
    if (this.kind === 'aggregation') this.choose(c);
    else if (!this.sorts || !c.isSortable()) return;
    else if (this.kind === 'pivot') this.plan.turnPivotSort(c);
    else this.plan.turnSort(c, add);
  }
  private menu(c: Column<T>, event: MouseEvent): void {
    const { cols } = this;
    const at = cols.indexOf(c);
    const to = (by: number) => { const next = cols.slice(); next.splice(at, 1); next.splice(at + by, 0, c); this.set(next); };
    this.grid.menus.onPill(event, c, this.kind, this.across, {
      back: at > 0 && !this.locked(cols[at - 1]) ? () => to(-1) : null,
      on: at < cols.length - 1 ? () => to(1) : null,
    });
  }

  /** The list of what a column can be totalled with. */
  private choose(c: Column<T>): void {
    const { grid, popup } = this;
    if (popup) { popup(); return; }
    if (grid.options.functionsReadOnly) return;
    const pill = () => this.pills.find((p) => p.col === c)?.el;
    const el = div('ag-select-agg-func-popup', 'dialog');
    el.setAttribute('aria-label', grid.say('ariaLabelAggregationFunction', 'Aggregation Function'));
    const box = div('ag-virtual-list-container ag-select-agg-func-virtual-list-container', 'listbox');
    const all = aggregates(grid, c);
    const pick = (f: string) => { this.popup?.(); this.plan.setAgg(c, f); pill()?.focus({ preventScroll: true }); };
    const items = all.map((f, i) => {
      const item = div('ag-virtual-list-item ag-select-agg-func-virtual-list-item', 'option');
      const text = div('ag-select-agg-func-item');
      text.textContent = grid.say(f, f);
      item.append(text);
      item.tabIndex = -1;
      item.setAttribute('aria-posinset', String(i + 1));
      item.setAttribute('aria-setsize', String(all.length));
      item.addEventListener('click', () => pick(f));
      item.addEventListener('mouseenter', () => item.focus({ preventScroll: true }));
      return item;
    });
    box.append(...items);
    el.append(box);
    el.addEventListener('keydown', (e) => {
      const at = items.indexOf(e.target as HTMLDivElement);
      const next = ({ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 } as Record<string, number>)[e.key];
      if (next !== undefined) items[Math.max(0, Math.min(next, items.length - 1))].focus();
      else if (e.key === 'Enter' || e.key === ' ') { if (all[at]) pick(all[at]); }
      else if (e.key !== 'Tab') return;
      e.preventDefault();
      e.stopPropagation();
    });
    const anchor = pill()!;
    el.style.width = `${anchor.offsetWidth}px`;
    this.popup = grid.view.popups.add({ el, anchor, place: 'under', modal: true, toggles: true, type: 'aggFuncSelect', about: { column: c, node: null },
      closed: (e) => { this.popup = null; if (e instanceof KeyboardEvent) pill()?.focus({ preventScroll: true }); } });
    (items[all.indexOf(this.plan.agg(c) as string)] ?? items[0])?.focus();
  }

  private key(e: KeyboardEvent): void {
    const at = this.pills.findIndex((p) => p.el === e.target);
    if (at < 0) return;
    if (e.key === 'Tab') {
      // on to what comes after all of them
      const rest = this.pills.filter((p) => p.el !== e.target);
      for (const p of rest) p.el.tabIndex = -1;
      setTimeout(() => { for (const p of rest) p.el.tabIndex = 0; }, 0);
      return;
    }
    const { col } = this.pills[at];
    const [back, on] = this.across ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
    if (e.key === back || e.key === on) this.pills[at + (e.key === on ? 1 : -1)]?.el.focus();
    else if (e.key === 'Enter') this.press(col, e.shiftKey || e.ctrlKey || e.metaKey);
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (this.fixed(col)) return;
      this.remove(col);
      this.refresh();
      this.pills[Math.min(at, this.pills.length - 1)]?.el.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  // ── being dragged over ───────────────────────────────────────────────────────────────────────

  enter(load: Load<T>, e: PointerEvent): string | null {
    const { grid, kind, plan } = this;
    const own = load.from === this && this.cols.includes(load.cols[0]);
    const cols = own ? load.cols : load.cols.filter((c) => mayBe(grid, c, kind) && !this.cols.includes(c));
    // one people may not put here stays as it is
    if (cols.length === 0 || (own && !mayBe(grid, cols[0], kind))) return null;
    const keep = grid.options.suppressGroupChangesColumnVisibility;
    // the group column shows them from now on
    const hid = !own && kind === 'rowGroup' && !plan.waits && keep !== true && keep !== 'suppressHideOnGroup' ? load.cols : [];
    this.here = { cols, at: own ? this.cols.indexOf(cols[0]) : this.cols.length, hid };
    if (hid.length > 0) plan.show(hid, false, 'uiColumnDragged');
    this.refresh();
    if (!own) this.over(load, e);
    return LOOKS[kind].sign;
  }

  over(_load: Load<T>, e: PointerEvent): void {
    const { here, pills, across } = this;
    if (!here) return;
    const at = across ? e.clientX : e.clientY;
    const edges = pills.map(({ el }) => { const b = el.getBoundingClientRect(); return across ? [b.left, b.right] : [b.top, b.bottom]; });
    const over = edges.findIndex(([, end], i) => at < (edges[i + 1] ? (end + edges[i + 1][0]) / 2 : end));
    if (over >= 0 && pills[over].ghost) return;
    const free = this.cols.filter((c) => this.locked(c)).length;
    const rest = pills.length - here.cols.length;
    const to = Math.max(free, Math.min(over < 0 ? rest : over, rest));
    if (to === here.at) return;
    here.at = to;
    this.refresh();
  }

  leave(load: Load<T>): void {
    const { here } = this;
    this.cancel();
    // one that is dragged out is out
    if (here && load.from === this) this.set(this.cols.filter((c) => !here.cols.includes(c)));
  }
  drop(): void {
    const { here } = this;
    this.here = null;
    if (!here) return;
    const next = this.cols.filter((c) => !here.cols.includes(c));
    next.splice(here.at, 0, ...here.cols);
    this.set(next);
    this.refresh();
  }
  cancel(): void {
    const { here } = this;
    this.here = null;
    if (here && here.hid.length > 0) this.plan.show(here.hid, true, 'uiColumnDragged');
    if (here) this.refresh();
  }

  destroy(): void { this.popup?.(); this.grid.view.drag.zones.delete(this); this.el.remove(); }
}
