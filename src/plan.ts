import type { Column } from './columns';
import { moved, type Grid } from './grid';
import type { IAggFunc, SortDirection } from './types';

type Agg<T> = string | IAggFunc<T>;
/** How the columns are, or are to be. */
interface State<T> {
  order: Column<T>[];
  shown: Set<Column<T>>;
  groups: Column<T>[];
  pivots: Column<T>[];
  values: Column<T>[];
  aggs: Map<Column<T>, Agg<T>>;
  sorts: Map<Column<T>, SortDirection>;
  pivotSorts: Map<Column<T>, SortDirection>;
  pivotMode: boolean;
}

const same = <V>(a: V[], b: V[]) => a.length === b.length && a.every((v, i) => v === b[i]);
const NEXT: SortDirection[] = ['asc', 'desc', null];

/**
 * What the panels change the columns through: at once, or all together when someone says to apply
 * it. Until then they show what would come of it.
 */
export class Plan<T = any> {
  private next: State<T> | null = null;
  /** How the grid was when changes to it were begun. */
  private base = '';

  constructor(readonly grid: Grid<T>, readonly waits: boolean, private changed: () => void = () => {}, readonly source = 'toolPanelUi') {}

  // ── how it is ────────────────────────────────────────────────────────────────────────────────

  get pending(): boolean { return this.next !== null; }
  get pivotMode(): boolean { return this.next?.pivotMode ?? this.grid.pivotMode; }
  /** The defined columns, in their order. */
  get order(): Column<T>[] { return this.next?.order ?? this.grid.columns; }
  get groups(): Column<T>[] { return this.next?.groups ?? this.grid.groupColumns; }
  get pivots(): Column<T>[] { return this.next?.pivots ?? this.grid.pivotColumns; }
  get values(): Column<T>[] { return this.next?.values ?? this.grid.valueColumns; }
  shows(c: Column<T>): boolean { return this.next ? this.next.shown.has(c) : c.isVisible(); }
  agg(c: Column<T>): Agg<T> | null { return this.next?.aggs.get(c) ?? c.aggFunc; }
  sort(c: Column<T>): SortDirection | 'mixed' { const s = this.next?.sorts.get(c); return s === undefined ? this.grid.shownSort(c) : s; }
  pivotSort(c: Column<T>): SortDirection { const s = this.next?.pivotSorts.get(c); return s !== undefined ? s : c.pivotSort === undefined ? 'asc' : c.pivotSort; }

  // ── changing it ──────────────────────────────────────────────────────────────────────────────

  private get draft(): State<T> {
    const { grid } = this;
    if (!this.next) this.base = this.sketch();
    return this.next ??= { order: grid.columns.slice(), shown: new Set(grid.columns.filter((c) => c.isVisible())), groups: grid.groupColumns, pivots: grid.pivotColumns, values: grid.valueColumns, aggs: new Map(), sorts: new Map(), pivotSorts: new Map(), pivotMode: grid.pivotMode };
  }
  private later(change: (s: State<T>) => void): void { change(this.draft); if (this.alike()) this.next = null; this.changed(); }
  /** Whether what is pending has come back to how the grid is. */
  private alike(): boolean {
    const { grid, next: s } = this;
    return s !== null && same(s.order, grid.columns) && grid.columns.every((c) => s.shown.has(c) === c.isVisible())
      && same(s.groups, grid.groupColumns) && same(s.pivots, grid.pivotColumns) && same(s.values, grid.valueColumns) && s.pivotMode === grid.pivotMode
      && [...s.aggs].every(([c, f]) => !s.values.includes(c) || c.aggFunc === f) && [...s.sorts].every(([c, way]) => c.sort === way)
      && [...s.pivotSorts].every(([c, way]) => (c.pivotSort === undefined ? 'asc' : c.pivotSort) === way);
  }

  show(cols: Column<T>[], on: boolean, source = this.source): void {
    if (this.waits) this.later((s) => { for (const c of cols) if (on) s.shown.add(c); else s.shown.delete(c); });
    else this.grid.showColumns(cols, on, source);
  }
  /** With `only`, just those are told of. */
  groupBy(cols: Column<T>[], only?: Column<T>[]): void { if (this.waits) this.later((s) => { s.groups = cols; }); else this.grid.groupBy(cols, this.source, only); }
  pivotBy(cols: Column<T>[], only?: Column<T>[]): void { if (this.waits) this.later((s) => { s.pivots = cols; }); else this.grid.pivotBy(cols, this.source, only); }
  totalBy(cols: Column<T>[], only?: Column<T>[]): void {
    if (this.waits) this.later((s) => { s.values = cols; for (const c of cols) if (this.agg(c) === null) s.aggs.set(c, c.lastAggFunc ?? c.colDef.defaultAggFunc ?? 'sum'); });
    else this.grid.totalBy(cols, this.source, only);
  }
  setAgg(c: Column<T>, f: string): void { if (this.waits) this.later((s) => { s.aggs.set(c, f); }); else this.grid.setAggFunc(c, f, 'toolPanelDragAndDrop'); }
  /** The next way to sort by it, as after a click on its header. */
  turnSort(c: Column<T>, add: boolean): void {
    if (!this.waits) { this.grid.clickSort(c, add); return; }
    const way = this.sort(c);
    this.later((s) => { if (!add) for (const o of this.grid.sortedColumns()) s.sorts.set(o, null); s.sorts.set(c, NEXT[(NEXT.indexOf(way === 'mixed' ? null : way) + 1) % 3]); });
  }
  turnPivotSort(c: Column<T>): void {
    const way = NEXT[(NEXT.indexOf(this.pivotSort(c)) + 1) % 3];
    if (this.waits) this.later((s) => { s.pivotSorts.set(c, way); });
    else this.grid.sortPivot(c, way, 'uiColumnSorted');
  }
  setPivotMode(on: boolean): void { if (this.waits) this.later((s) => { s.pivotMode = on; }); else this.grid.switchPivot(on); }

  /** Whether columns may go to a place among the defined ones, counted without them. */
  mayMove(cols: Column<T>[], at: number): boolean { return this.order.includes(cols[0]) && this.grid.mayOrder(this.orderWith(cols, at)); }
  move(cols: Column<T>[], at: number): void {
    if (this.waits) { this.later((s) => { s.order = moved(s.order, cols, at); }); return; }
    this.grid.moveColumns(cols, this.placeOf(cols, at), this.source);
  }
  /** The place among all columns, the grid's own too. */
  private placeOf(cols: Column<T>[], at: number): number {
    const all = this.grid.placed().filter((c) => !cols.includes(c));
    const rest = this.order.filter((c) => !cols.includes(c));
    return at < rest.length ? all.indexOf(rest[at]) : rest.length === 0 ? all.length : all.indexOf(rest[rest.length - 1]) + 1;
  }
  private orderWith(cols: Column<T>[], at: number): Column<T>[] {
    return this.waits ? moved(this.order, cols, at) : moved(this.grid.placed(), cols, this.placeOf(cols, at));
  }

  // ── when it waits ────────────────────────────────────────────────────────────────────────────

  private sketch(): string {
    const { grid } = this;
    const ids = (cols: Column<T>[]) => cols.map((c) => c.colId).join();
    return [ids(grid.columns), ids(grid.columns.filter((c) => c.isVisible())), ids(grid.groupColumns), ids(grid.pivotColumns), ids(grid.valueColumns), grid.pivotMode,
      grid.columns.map((c) => `${typeof c.aggFunc === 'function' ? 'f' : c.aggFunc} ${c.sort} ${c.pivotSort}`).join()].join('|');
  }
  /** Someone else changed the columns, so what was pending is about others than those there are. */
  keep(): void { if (this.next && this.sketch() !== this.base) this.next = null; }
  /** Forgets what is pending. True if there was anything. */
  drop(): boolean { const had = this.next !== null; this.next = null; return had; }
  cancel(): void { if (this.drop()) this.changed(); }
  apply(): void {
    const { grid, next: s, source } = this;
    if (!s) return;
    this.next = null;
    for (const [c, way] of s.sorts) if (c.sort !== way) grid.sortBy(c, way, source, true);
    if (!same(s.order, grid.columns)) grid.reorder(s.order, source);
    for (const on of [false, true]) grid.showColumns(grid.columns.filter((c) => s.shown.has(c) === on), on, source);
    grid.groupBy(s.groups, source);
    grid.pivotBy(s.pivots, source);
    for (const [c, way] of s.pivotSorts) grid.sortPivot(c, way, source);
    grid.totalBy(s.values, source);
    for (const [c, f] of s.aggs) if (s.values.includes(c)) grid.setAggFunc(c, f, source);
    if (s.pivotMode !== grid.pivotMode) grid.switchPivot(s.pivotMode);
    this.changed();
  }
}
