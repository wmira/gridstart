import { AUTO_COLUMN, SELECTION_COLUMN, AggResult, Column, buildColumns, mergeDef } from './columns';
import { Engine, type AggSpec, type Compare, type SortSpec } from './engine';
import { Filters } from './filtering';
import { GridApi } from './api';
import { arrange, married, type ColumnGroup, type HeaderGroup } from './groups';
import { buildPivot, type PivotResult } from './pivot';
import { PinnedNode, RowNode } from './node';
import { Selection } from './selection';
import { View } from './view';
import { EVENTS, type ApplyColumnStateParams, type ColDef, type ColKey, type ColumnState, type Comparator, type EventName, type FilterModel, type GridEvent, type GridListener, type GridOptions, type IAggFunc, type RowDataTransaction, type RowNodeTransaction, type SortDirection } from './types';
import { warnOnce } from './warn';
import { autoSize, fit, fitGrid, MIN_CENTRE, total } from './widths';

const OPTIONS = new Set(`columnDefs defaultColDef defaultColGroupDef columnTypes autoGroupColumnDef maintainColumnOrder suppressFieldDotNotation components
  context gridId rowData getRowId resetRowDataOnUpdate suppressMaintainUnsortedOrder asyncTransactionWaitMillis rowModelType
  accentedSort sortingOrder suppressMultiSort alwaysMultiSort multiSortKey isExternalFilterPresent doesExternalFilterPass
  quickFilterText quickFilterParser quickFilterMatcher cacheQuickFilter includeHiddenColumnsInQuickFilter applyQuickFilterBeforePivotOrAgg alwaysPassFilter
  floatingFiltersHeight suppressSetFilterByDefault localeText getLocaleText
  groupDefaultExpanded groupDisplayType suppressGroupChangesColumnVisibility aggFuncs suppressAggFuncInHeader pivotMode pivotDefaultExpanded pivotMaxGeneratedColumns
  pivotRowTotals pivotColumnGroupTotals suppressExpandablePivotGroups enableStrictPivotColumnOrder removePivotHeaderRowWhenSingleValueColumn
  processPivotResultColDef processPivotResultColGroupDef hidePaddedHeaderRows rowHeight headerHeight groupHeaderHeight pivotHeaderHeight pivotGroupHeaderHeight suppressColumnVirtualisation rowBuffer domLayout loading
  rowSelection selectionColumnDef rowMultiSelectWithClick suppressRowClickSelection suppressRowDeselection groupSelectsChildren
  groupSelectsFiltered isRowSelectable enableCellTextSelection
  cellSelection enableRangeSelection suppressMultiRangeSelection enableRangeHandle enableFillHandle fillHandleDirection fillOperation suppressClearOnFillReduction
  copyHeadersToClipboard copyGroupHeadersToClipboard clipboardDelimiter suppressCopyRowsToClipboard suppressCutToClipboard suppressClipboardPaste
  suppressClipboardApi suppressLastEmptyLineOnPaste processCellForClipboard processHeaderForClipboard processGroupHeaderForClipboard
  processCellFromClipboard processDataFromClipboard sendToClipboard readOnlyEdit statusBar
  editType singleClickEdit suppressClickEdit suppressStartEditOnTab stopEditingWhenCellsLoseFocus enterNavigatesVerticallyAfterEdit enableCellEditingOnBackspace
  invalidEditValueMode getFullRowEditValidationErrors undoRedoCellEditing undoRedoCellEditingLimit
  pinnedTopRowData pinnedBottomRowData suppressMovableColumns suppressMoveWhenColumnDragging suppressDragLeaveHidesColumns
  colResizeDefault suppressAutoSize autoSizePadding skipHeaderOnAutoSize autoSizeStrategy processUnpinnedColumns
  navigateToNextCell tabToNextCell navigateToNextHeader tabToNextHeader suppressHeaderFocus suppressCellFocus enterNavigatesVertically
  suppressNoRowsOverlay suppressScrollOnNewData rowClass getRowClass rowClassRules rowStyle getRowStyle styleNonce`.split(/\s+/));
/** Options that ask for less than gridstart already does, or that only steer features it lacks. */
const QUIET = new Set(`suppressCopySingleCellRanges animateRows deltaSort debug suppressRowHoverHighlight
  suppressAnimationFrame suppressContextMenu suppressMenuHide suppressChangeDetection
  suppressPropertyNamesCheck suppressColumnMoveAnimation suppressRowTransform suppressTouch
  suppressCsvExport suppressExcelExport suppressLoadingOverlay aggregateOnlyChangedColumns
  ensureDomOrder valueCache valueCacheNeverExpires columnMenu functionsReadOnly suppressGroupRowsSticky`.split(/\s+/));
const SELECTING = ['rowSelection', 'selectionColumnDef', 'rowMultiSelectWithClick', 'suppressRowClickSelection', 'suppressRowDeselection',
  'groupSelectsChildren', 'groupSelectsFiltered', 'isRowSelectable'] as const;
const HANDLERS = new Set(EVENTS.map((e) => `on${e[0].toUpperCase()}${e.slice(1)}`));
const INITIAL = new Set(['getRowId', 'gridId', 'rowModelType', 'components', 'styleNonce', 'aggFuncs', 'suppressExpandablePivotGroups', 'undoRedoCellEditing', 'undoRedoCellEditingLimit']);
/** Options that say how pivot result columns are made. */
const PIVOT = ['pivotDefaultExpanded', 'pivotMaxGeneratedColumns', 'pivotRowTotals', 'pivotColumnGroupTotals', 'enableStrictPivotColumnOrder',
  'removePivotHeaderRowWhenSingleValueColumn', 'processPivotResultColDef', 'processPivotResultColGroupDef'] as const;

/** An event on its way, with the listeners it had when it was raised. */
interface Delivery<T> { event: GridEvent<T>; listeners: GridListener<T>[]; globals: ((type: string, event: GridEvent<T>) => void)[] }

/** What all of them have in common, if anything. */
function common<A, B>(xs: A[], of: (x: A) => B): B | undefined { return xs.length > 0 && xs.every((x) => of(x) === of(xs[0])) ? of(xs[0]) : undefined; }

/** The columns with some of them at another place, counted without those. */
export function moved<T>(all: Column<T>[], moving: Column<T>[], to: number): Column<T>[] {
  const next = all.filter((c) => !moving.includes(c));
  next.splice(to, 0, ...moving);
  return next;
}

/** Columns that are to come before or after all others do. */
function lockedInPlace<T>(cols: Column<T>[]): Column<T>[] {
  const at = (c: Column<T>) => c.colDef.lockPosition;
  if (!cols.some(at)) return cols;
  return [...cols.filter((c) => at(c) && at(c) !== 'right'), ...cols.filter((c) => !at(c)), ...cols.filter((c) => at(c) === 'right')];
}

let grids = 0;

export class Grid<T = any> {
  readonly api: GridApi<T>;
  readonly id: string;
  readonly engine = new Engine();
  readonly selection: Selection<T>;
  readonly view: View<T>;
  options: GridOptions<T>;
  destroyed = false;

  columns: Column<T>[] = [];
  autoColumn: Column<T> | null = null;
  /** The column with the checkboxes, while there is one. */
  selectionColumn: Column<T> | null = null;
  /** How many columns come before the group column, among the defined ones and among those a pivot makes. */
  private autoAt = { defined: 0, made: 0 };
  groupColumns: Column<T>[] = [];
  /** The groups in the column definitions. */
  columnGroups = new Map<string, ColumnGroup<T>>();
  pivotMode = false;
  pivotColumns: Column<T>[] = [];
  /** What the pivot columns make of the data. Kept in step by `synced`. */
  private pivotResult: PivotResult<T> | null = null;
  /** The columns of the last pivot while there is none, to have their widths, sorts and open groups again. */
  private shelved: PivotResult<T> | null = null;
  private columnsSeen = -1;
  private repivot = false;
  /** Only the sorts have changed since the engine last heard. */
  private resort = false;
  /** The next pivot result: with new definitions, in a fresh order. */
  private redefine = false;
  private reorderPivot = false;
  private tooManyColumns = false;
  /** Whether someone else will tell that the displayed columns changed. */
  private quiet = true;
  private aggColumns: Column<T>[] = [];
  private aggAt = new Map<Column<T>, number>();
  private dateAggs = new Set<Column<T>>();
  /** Columns with a total, in the order they were asked for. */
  valueColumns: Column<T>[] = [];
  readonly filters: Filters<T>;
  get filterModel(): FilterModel { return this.filters.model; }

  /** The rows that stay above and below the others. */
  readonly pinnedRows: Record<'top' | 'bottom', PinnedNode<T>[]> = { top: [], bottom: [] };
  private nextPinned = 0;

  private byId = new Map<string, RowNode<T>>();
  private byData: Map<T, RowNode<T>> | null = null;
  readonly rows: RowNode<T>[] = [];
  private groups: RowNode<T>[] = [];
  private aggCache: { version: number; data: Record<string, any> }[] = [];
  private nextId = 0;
  private nextOrder = 0;
  /** Rows in source order, while known. */
  private source: number[] | null = [];
  private inferred = false;

  /** How often rows have been filed. As long as it stays the same, so do groups and what the filter shows. */
  flushes = 0;
  private staged = true;
  private regroup = true;
  private flushing = false;
  /** The sort reads more of a row than the sorted value, so any edit may move any row. */
  private fickleSort = false;
  /** A column sorted by is gone, which shows when the rows are next looked at. */
  private resortLater = false;
  /** Rows edited in place, which move when the grid next sorts. */
  private parked = new Set<number>();

  private listeners = new Map<string, Set<GridListener<T>>>();
  private globals = new Set<(type: string, event: GridEvent<T>) => void>();
  private events: Delivery<T>[] = [];
  private eventTimer = 0;
  private asyncQueue: { tx: RowDataTransaction<T>; done?: (res: RowNodeTransaction<T>) => void }[] = [];
  private asyncTimer = 0;
  private asyncFrame = 0;

  constructor(host: HTMLElement, options: GridOptions<T>, readonly modules?: unknown[]) {
    this.options = { ...options };
    for (const k of Object.keys(options)) this.check(k);
    this.id = options.gridId ?? String(++grids);
    this.api = new GridApi(this);
    this.pivotMode = this.repivot = options.pivotMode === true;
    this.selection = new Selection(this);
    this.filters = new Filters(this);
    this.engine.onGroup = (n) => this.meetGroup(n);
    this.setColumns(false);
    this.setPinnedRows('top');
    this.setPinnedRows('bottom');
    this.view = new View(this, host);
    if (options.rowData) this.setRowData(options.rowData, true);
    this.view.columnsChanged();
    this.quiet = false;
    this.narrowPinned();
    this.sizeAtFirst();
    this.emit('gridReady');
    this.emit('displayedColumnsChanged');
    this.emit('newColumnsLoaded', { source: 'gridInitializing' });
    if (options.rowData) {
      this.emit('rowDataUpdated');
      this.emit('modelUpdated', { newData: true, newPage: false });
    }
    this.view.paint();
  }

  private check(key: string): void {
    const value = (this.options as any)[key];
    if (value === undefined || value === null || value === false) return;
    if (!OPTIONS.has(key) && !QUIET.has(key) && !HANDLERS.has(key)) warnOnce(`grid option "${key}" is not supported yet`);
    else if (key === 'rowModelType' && value !== 'clientSide') warnOnce(`rowModelType "${value}" is not supported yet; using clientSide`);
    else if (key === 'groupDisplayType' && value !== 'singleColumn') warnOnce(`groupDisplayType "${value}" is not supported yet; using singleColumn`);
    else if (key === 'domLayout' && value === 'print') warnOnce('domLayout "print" is not supported yet; using normal');
  }

  get rowHeight(): number { return this.options.rowHeight ?? 42; }

  setOptions(changes: GridOptions<T>): void {
    const keys = Object.keys(changes) as (keyof GridOptions<T>)[];
    for (const k of keys)
      if (INITIAL.has(k)) {
        warnOnce(`grid option "${k}" can only be set when the grid is created`);
        delete (changes = { ...changes })[k];
      }
    Object.assign(this.options, changes);
    for (const k of keys) this.check(k);
    const any = (...ks: (keyof GridOptions<T>)[]) => ks.some((k) => k in changes);
    if (any('columnDefs', 'defaultColDef', 'defaultColGroupDef', 'columnTypes', 'autoGroupColumnDef')) this.setColumns(true);
    if (any(...SELECTING)) this.reselect();
    if (any('pivotMode')) this.setPivotMode(this.options.pivotMode === true);
    if (any(...PIVOT) && this.pivoting) {
      const open = this.options.pivotDefaultExpanded ?? 0;
      if (any('pivotDefaultExpanded')) for (const g of this.pivotResult?.groups.values() ?? []) g.expanded = open < 0 || g.level < open;
      this.redefine = this.staged = true;
      if (this.relayout()) this.emit('displayedColumnsChanged');
      this.modelUpdated();
    }
    // null and undefined say nothing about the rows; an empty array clears them
    if (this.options.rowData && any('rowData')) this.setRowData(this.options.rowData);
    for (const [k, where] of [['pinnedTopRowData', 'top'], ['pinnedBottomRowData', 'bottom']] as const) if (any(k)) { this.setPinnedRows(where); this.emit('pinnedRowDataChanged'); }
    if (any('accentedSort')) this.sortChanged([]);
    // groups that are there stay open or closed as they are
    if (any('groupDefaultExpanded')) { this.staged = true; this.engine.invalidate(true); this.modelUpdated(); }
    if (any('isExternalFilterPresent', 'doesExternalFilterPass', 'alwaysPassFilter')) this.filterChanged();
    if (any('quickFilterText', 'quickFilterParser', 'quickFilterMatcher', 'includeHiddenColumnsInQuickFilter', 'applyQuickFilterBeforePivotOrAgg')) this.quickFilterChanged(any('includeHiddenColumnsInQuickFilter', 'applyQuickFilterBeforePivotOrAgg'));
    if (any('statusBar')) this.view.status.configure();
    if (any('editType')) this.view.editing.stop(undefined, { cancel: true, source: 'api' });
    this.view.optionsChanged();
  }

  destroy(): void {
    if (this.destroyed) return;
    // the last event is the only synchronous one: afterwards there is nothing left to look at
    this.dispatch(this.delivery('gridPreDestroyed'));
    this.destroyed = true;
    clearTimeout(this.eventTimer);
    clearTimeout(this.asyncTimer);
    cancelAnimationFrame(this.asyncFrame);
    this.filters.destroy();
    this.view.destroy();
    this.listeners.clear();
    this.globals.clear();
    this.api.retire();
  }

  // ── events: always delivered later, in order ─────────────────────────────────────────────────

  event(type: EventName, extra: object = {}): GridEvent<T> { return { type, api: this.api, context: this.options.context, ...extra }; }

  private delivery(type: EventName, extra: object = {}): Delivery<T> {
    return { event: this.event(type, extra), listeners: [...(this.listeners.get(type) ?? [])], globals: [...this.globals] };
  }

  emit(type: EventName, extra: object = {}): void {
    if (this.destroyed) return;
    // the cell with the focus may be about anything after these
    if (type === 'columnPivotModeChanged' || type === 'columnGroupOpened' || type === 'columnRowGroupChanged') {
      this.view?.focus.clear();
      if (type !== 'columnGroupOpened') this.view?.ranges.clear();
    }
    this.events.push(this.delivery(type, extra));
    this.view?.undo.hear(type, extra);
    if (type === 'sortChanged' || type === 'filterChanged') this.view?.editing.settle();
    if (this.eventTimer === 0) this.eventTimer = setTimeout(() => this.deliver(), 0) as unknown as number;
  }

  /** Whether raising an event would reach anyone, for those that come by the thousands. */
  hears(type: EventName): boolean {
    return (this.listeners.get(type)?.size ?? 0) > 0 || this.globals.size > 0 || typeof (this.options as any)[`on${type[0].toUpperCase()}${type.slice(1)}`] === 'function';
  }

  private deliver(): void {
    this.eventTimer = 0;
    for (const e of this.events.splice(0)) this.dispatch(e);
  }

  private dispatch({ event, listeners, globals }: Delivery<T>): void {
    // one listener's mistake must not cost the others their event
    const call = (f: () => void) => { if (!this.destroyed) try { f(); } catch (err) { reportError(err); } };
    for (const f of listeners) call(() => f(event));
    // unlike listeners, a handler in the options is whichever is set by now
    const handler = (this.options as any)[`on${event.type[0].toUpperCase()}${event.type.slice(1)}`];
    if (typeof handler === 'function') call(() => handler(event));
    for (const f of globals) call(() => f(event.type, event));
  }

  listen(type: string, f: GridListener<T>): void {
    if (!(EVENTS as readonly string[]).includes(type)) warnOnce(`event "${type}" is not supported yet; it never fires`);
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(f);
  }
  unlisten(type: string, f: GridListener<T>): void { this.listeners.get(type)?.delete(f); }
  listenAll(f: (type: string, e: GridEvent<T>) => void): void { this.globals.add(f); }
  unlistenAll(f: (type: string, e: GridEvent<T>) => void): void { this.globals.delete(f); }

  private modelUpdated(newData = false): void {
    // columns that come with new keys are told about first
    if (this.pivoting && (this.hears('displayedColumnsChanged') || this.hears('modelUpdated'))) this.synced();
    // and so are selected groups that went, or rows that changed what is selected of a group
    else if (this.groupColumns.length > 0 && this.selection.any && this.hears('selectionChanged')) this.synced();
    this.emit('modelUpdated', { newData, newPage: false, animate: false, keepRenderedRows: true });
    this.view.schedule();
  }

  // ── nodes ────────────────────────────────────────────────────────────────────────────────────

  node(id: string): RowNode<T> | undefined { return this.byId.get(id); }
  get rowCount(): number { return this.byId.size === 0 ? 0 : this.engine.rowCount; }
  nodeAt(line: number): RowNode<T> { return line >= 0 ? this.rows[line] : this.groupNode(-1 - line); }

  groupNode(node: number): RowNode<T> {
    const known = this.groups[node];
    if (known) return known;
    return (this.groups[node] = new RowNode<T>(this, this.groupId(node), undefined, -1 - node, true));
  }

  private groupId(node: number): string {
    if (node === 0) return 'ROOT_NODE_ID';
    const path: string[] = [];
    for (let at = node; at !== 0; at = this.engine.parentOf(at)) path.unshift(`${this.groupColumns[this.engine.levelOf(at)].colId}-${this.engine.keyOfNode(at)}`);
    return `row-group-${path.join('-')}`;
  }

  /** Groups of the last grouping by id. Those the next one has too go on as they are. */
  private kept: Map<string, { node: RowNode<T>; open: boolean }> | null = null;

  private keepGroups(): void {
    if (this.kept !== null) return;
    const { engine } = this;
    this.kept = new Map();
    for (let n = 1; n < engine.nodeCount; n++) if (engine.isAlive(n)) { const node = this.groupNode(n); this.kept.set(node.id, { node, open: engine.isOpen(n, true) }); }
  }

  /** A group is new to the engine. */
  private meetGroup(n: number): boolean | undefined {
    if (this.kept === null) return undefined;
    const id = this.groupId(n);
    const was = this.kept.get(id);
    if (!was) return undefined;
    this.kept.delete(id);
    this.selection.regrouped(-1 - was.node.line, n);
    was.node.line = -1 - n;
    this.groups[n] = was.node;
    return was.open;
  }

  /** Lets go of groups that ended with the last flush. */
  private dropGroups(): void {
    const { gone } = this.engine;
    for (const n of gone) {
      if (this.groups[n]) this.groups[n].destroyed = true;
      delete this.groups[n];
      delete this.aggCache[n];
      this.selection.groupEnded(n);
    }
    gone.length = 0;
    if (this.kept === null) return;
    for (const { node } of this.kept.values()) node.destroyed = true;
    this.kept = null;
    this.selection.renumbered();
  }

  /** What is below a group whatever the filter hides, in the order it came. */
  membersOf(node: number): number[] {
    const e = this.synced();
    if (!e.isLowest(node)) return e.groupsIn(node).map((n) => -1 - n);
    if (this.rowsIn.at !== this.flushes) {
      const by = new Map<number, number[]>();
      for (const row of this.sourceRows()) {
        const home = e.homeOf(row);
        const rows = by.get(home);
        if (rows) rows.push(row);
        else by.set(home, [row]);
      }
      this.rowsIn = { at: this.flushes, by };
    }
    return this.rowsIn.by.get(node) ?? [];
  }
  /** The same without what the filters hide. */
  passing(node: number): number[] {
    const e = this.synced();
    return this.membersOf(node).filter((line) => (line < 0 ? e.sizeOf(-1 - line) > 0 : e.leafOf(line) >= 0));
  }
  private rowsIn: { at: number; by: Map<number, number[]> } = { at: -1, by: new Map() };

  /** A group by its row id, which spells out the keys on the way to it. */
  groupById(id: string): RowNode<T> | undefined {
    if (this.groupColumns.length === 0 || !String(id).startsWith('row-group-')) return undefined;
    const engine = this.synced();
    const look = (node: number): RowNode<T> | undefined => {
      for (const n of engine.groupsIn(node)) {
        const g = this.groupNode(n);
        const found = g.id === id ? g : id.startsWith(`${g.id}-`) ? look(n) : undefined;
        if (found) return found;
      }
      return undefined;
    };
    return look(0);
  }

  sourceRows(): number[] {
    if (this.source !== null) return this.source;
    const { engine } = this;
    const out: number[] = [];
    for (const n of this.rows) if (n !== undefined && !n.destroyed) out.push(n.line);
    return (this.source = out.sort((a, b) => engine.orderOf(a) - engine.orderOf(b)));
  }

  private find(data: T): RowNode<T> | undefined {
    const { getRowId } = this.options;
    if (getRowId) {
      const id = this.idOf(data);
      const node = this.byId.get(id);
      if (!node) console.error(`gridstart: no row with id "${id}"`);
      return node;
    }
    if (this.byData === null) this.byData = new Map(this.sourceRows().map((r) => [this.rows[r].data as T, this.rows[r]]));
    const node = this.byData.get(data);
    if (!node) console.error('gridstart: this data object is not in the grid; set getRowId to match rows by id');
    return node;
  }

  private idOf(data: T): string {
    return String(this.options.getRowId!({ data, level: 0, api: this.api, context: this.options.context }));
  }

  private addRow(data: T, order: number): RowNode<T> {
    const id = this.options.getRowId ? this.idOf(data) : String(this.nextId++);
    if (this.byId.has(id)) warnOnce(`row id "${id}" is used more than once; ids must be unique`);
    const line = this.engine.addRow(order);
    const node = new RowNode<T>(this, id, data, line, false);
    this.rows[line] = node;
    this.byId.set(id, node);
    this.byData?.set(data, node);
    this.selection.rowAdded(node);
    this.filters?.rowIn(node);
    return node;
  }

  private dropRow(node: RowNode<T>): void {
    this.selection.rowDropped(node);
    this.filters.rowOut(node);
    this.engine.removeRow(node.line);
    this.parked.delete(node.line);
    if (this.byId.get(node.id) === node) this.byId.delete(node.id);
    this.byData?.delete(node.data as T);
    node.destroyed = true;
    this.view?.editing.leave();
  }

  private replace(node: RowNode<T>, data: T): void {
    if (this.byData !== null) { this.byData.delete(node.data as T); this.byData.set(data, node); }
    node.data = data;
    this.engine.touchRow(node.line);
    this.filters.rowIn(node);
    this.selection.rowChanged(node);
  }

  /** Rows with the ids of ones that were there go on as those. */
  private setPinnedRows(where: 'top' | 'bottom'): void {
    const { getRowId, context } = this.options;
    const before = new Map(this.pinnedRows[where].map((n) => [n.id, n]));
    const next = new Map<string, PinnedNode<T>>();
    for (const data of this.options[where === 'top' ? 'pinnedTopRowData' : 'pinnedBottomRowData'] ?? []) {
      const id = getRowId ? String(getRowId({ data, level: 0, rowPinned: where, api: this.api, context })) : `${where[0]}-${this.nextPinned++}`;
      if (next.has(id)) { warnOnce(`pinned row id "${id}" is used more than once; ids must be unique`); continue; }
      const node = before.get(id) ?? new PinnedNode<T>(this, id, data, where);
      if (node.data !== data) { node.data = data; node.version++; }
      node.at = next.size;
      next.set(id, node);
    }
    for (const n of before.values()) if (next.get(n.id) !== n) n.destroyed = true;
    this.pinnedRows[where] = [...next.values()];
    this.view?.editing.leave();
    this.view?.schedule();
  }

  // ── data ─────────────────────────────────────────────────────────────────────────────────────

  setRowData(data: T[], first = false): void {
    const { engine, options } = this;
    if (!Array.isArray(data)) { console.error('gridstart: rowData must be an array'); return; }
    if (options.getRowId && !options.resetRowDataOnUpdate && this.byId.size > 0) {
      this.settleGroups();
      this.settleEdits();
      // the same objects in the same order are no news
      if (!this.diffRowData(data)) return;
    } else {
      // these events still tell the places the rows had
      this.selection.reset();
      this.settleEdits();
      for (const r of this.sourceRows()) this.dropRow(this.rows[r]);
      this.rows.length = 0;
      this.byId.clear();
      this.byData = null;
      this.nextId = this.nextOrder = 0;
      this.source = data.map((d) => this.addRow(d, this.nextOrder++).line);
      engine.invalidate();
      // the groups of other rows are other groups, open or closed as they come
      if (!first && this.groupColumns.length > 0) {
        this.groups.forEach((g, n) => { if (n > 0) g.destroyed = true; });
        this.regroup = this.staged = true;
      }
      // rows without ids are all new ones, so there is no place to stay at
      if (!first && !options.suppressScrollOnNewData) this.view.scrollToTop();
    }
    this.infer();
    if (first) { this.selection.settle(); return; }
    this.emit('rowDataUpdated');
    this.filters.newRows();
    this.selection.settle();
    this.modelUpdated(true);
  }

  /** Matches new row data by id: known rows keep their node, and the order follows the new array. */
  private diffRowData(data: T[]): boolean {
    const { engine } = this;
    const next = new Set<string>();
    const nodes: (RowNode<T> | T)[] = [];
    const keep = new Set<RowNode<T>>();
    let changed = false;
    for (const d of data) {
      const id = this.idOf(d);
      const node = next.has(id) ? undefined : this.byId.get(id);
      next.add(id);
      if (node) {
        if (node.data !== d) { this.replace(node, d); changed = true; }
        keep.add(node);
      }
      nodes.push(node ?? d);
    }
    for (const r of this.sourceRows()) if (!keep.has(this.rows[r])) { this.dropRow(this.rows[r]); changed = true; }
    // rows still in ascending order with the new ones last keep their places in the source
    let last = -Infinity;
    let tail = false;
    let inOrder = true;
    for (const n of nodes) {
      if (!(n instanceof RowNode)) { tail = true; continue; }
      const order = engine.orderOf(n.line);
      if (tail || order < last) inOrder = false;
      last = order;
    }
    const renumber = !inOrder && !this.options.suppressMaintainUnsortedOrder;
    if (renumber) this.nextOrder = 0;
    for (const n of nodes) {
      if (!(n instanceof RowNode)) { this.addRow(n, this.nextOrder++); changed = true; }
      else if (renumber) { engine.setOrder(n.line, this.nextOrder++); changed = true; }
    }
    this.source = null;
    return changed;
  }

  private infer(): void {
    if (this.inferred || this.byId.size === 0) return;
    this.inferred = true;
    for (const c of this.columns) if (c.dataType === null) c.infer(this.byId.values());
    this.filters.redefine((id) => this.known(id));
  }

  /** Applies a transaction to the rows; sorting and grouping wait until someone looks. */
  private apply(tx: RowDataTransaction<T>): RowNodeTransaction<T> {
    const { engine } = this;
    const res: RowNodeTransaction<T> = { add: [], remove: [], update: [] };
    for (const d of tx.remove ?? []) {
      const node = this.find(d);
      if (!node) continue;
      this.dropRow(node);
      res.remove.push(node);
    }
    if (res.remove.length > 0) this.source = null;
    for (const d of tx.update ?? []) {
      const node = this.find(d);
      if (!node) continue;
      this.replace(node, d);
      res.update.push(node);
    }
    const add = tx.add ?? [];
    if (add.length > 0) {
      const at = tx.addIndex;
      if (at != null && at >= 0 && at < engine.rowCount) this.addAt(add, Math.floor(at), res.add);
      else
        for (const d of add) {
          const node = this.addRow(d, this.nextOrder++);
          this.source?.push(node.line);
          res.add.push(node);
        }
      this.infer();
    }
    if (this.fickleSort) engine.invalidate();
    return res;
  }

  /** Fits new rows between two others, renumbering everything when the gap has run out. */
  private addAt(add: T[], index: number, out: RowNode<T>[]): void {
    const { engine } = this;
    const rows = this.sourceRows();
    const hi = engine.orderOf(rows[index]);
    const lo = index === 0 ? hi - add.length - 1 : engine.orderOf(rows[index - 1]);
    const step = (hi - lo) / (add.length + 1);
    // well above what doubles can still tell apart at this size
    if (step > Math.max(1, Math.abs(hi)) * 1e-12) for (const [i, d] of add.entries()) out.push(this.addRow(d, lo + step * (i + 1)));
    else {
      rows.forEach((r, i) => engine.setOrder(r, i < index ? i : i + add.length));
      this.nextOrder = rows.length + add.length;
      for (const [i, d] of add.entries()) out.push(this.addRow(d, index + i));
    }
    this.source = null;
  }

  /** A group whose rows all went and came back in the next change is another one, so changes cannot be looked at as one. */
  private settleGroups(): void { if (this.groupColumns.length > 0 && this.engine.pending) this.synced(); }

  transact(tx: RowDataTransaction<T>): RowNodeTransaction<T> {
    this.settleGroups();
    const res = this.apply(tx);
    this.settleEdits();
    this.emit('rowDataUpdated');
    this.selection.settle();
    this.modelUpdated();
    return res;
  }

  transactAsync(tx: RowDataTransaction<T>, done?: (res: RowNodeTransaction<T>) => void): void {
    this.asyncQueue.push({ tx, done });
    if (this.asyncTimer !== 0) return;
    const wait = this.options.asyncTransactionWaitMillis;
    const flush = () => {
      this.flushAsync();
      // this is a frame already, so what came in goes out with it instead of waiting for the next
      if (!this.destroyed) this.view.paintNow();
    };
    // once per frame; the timer is for hidden pages, which get no frames
    if (wait === undefined) this.asyncFrame = requestAnimationFrame(flush);
    this.asyncTimer = setTimeout(flush, wait ?? 100) as unknown as number;
  }

  flushAsync(): void {
    clearTimeout(this.asyncTimer);
    cancelAnimationFrame(this.asyncFrame);
    this.asyncTimer = 0;
    if (this.asyncQueue.length === 0 || this.destroyed) return;
    this.settleGroups();
    const jobs = this.asyncQueue.splice(0);
    const results = jobs.map(({ tx }) => this.apply(tx));
    this.settleEdits();
    this.emit('rowDataUpdated');
    this.selection.settle();
    this.modelUpdated();
    this.emit('asyncTransactionsFlushed', { results });
    if (jobs.some((j) => j.done))
      setTimeout(() => jobs.forEach(({ done }, i) => { try { done?.(results[i]); } catch (err) { reportError(err); } }), 0);
  }

  /** Edits made in place wait until now to be sorted, filtered and grouped, or only to be sorted. */
  private settleEdits(sortOnly = false): void {
    if (this.resortLater) { this.resortLater = false; this.resort = true; }
    for (const line of this.parked) if (sortOnly) this.engine.resortRow(line); else this.engine.touchRow(line);
    if (!sortOnly) this.parked.clear();
    this.engine.placeGroups();
  }

  editRow(node: RowNode<T>, data: T): void {
    if (node.group || node.destroyed) return;
    if (node instanceof PinnedNode) { node.data = data; this.editInPlace(node); return; }
    if (this.byData !== null) { this.byData.delete(node.data as T); this.byData.set(data, node); }
    node.data = data;
    this.editInPlace(node);
    this.selection.edited(node);
  }

  editCell(node: RowNode<T>, key: ColKey<T>, newValue: any, source?: string): boolean {
    const column = this.column(key);
    if (!column || node.group || node.destroyed) return false;
    const { editing } = this.view;
    const taken = editing.committing || this.options.readOnlyEdit ? undefined : editing.take(node, column, newValue, source);
    if (taken !== undefined) return taken;
    if (!editing.committing && !this.options.readOnlyEdit && editing.has({ node, col: column })) source ??= 'edit';
    const oldValue = column.dataValue(node);
    // whoever keeps the data hears of every edit, also of those that change nothing
    if (!this.options.readOnlyEdit && !column.takes(node, newValue)) return false;
    const about = { node, data: node.data, rowIndex: editing.indexOf(node), rowPinned: node.rowPinned, column, colDef: column.colDef, oldValue, newValue, source };
    if (this.options.readOnlyEdit) { this.emit('cellEditRequest', { ...about, value: newValue }); return false; }
    if (!column.write(node, newValue)) return false;
    this.editInPlace(node);
    const extra = { ...about, value: column.dataValue(node) };
    const own = column.colDef.onCellValueChanged;
    if (own) setTimeout(() => own(this.event('cellValueChanged', extra)), 0);
    this.emit('cellValueChanged', extra);
    if (node.rowPinned === null) this.selection.edited(node);
    return true;
  }

  private editInPlace(node: RowNode<T>): void {
    if (node instanceof PinnedNode) { node.version++; this.view.schedule(); return; }
    this.filters.rowIn(node);
    // while this row is still being filed, it goes where its new values say
    this.engine.touchRow(node.line, true);
    this.parked.add(node.line);
    this.view.schedule();
  }

  /** The row's place may have changed, but that can wait until the grid next sorts. */
  park(line: number): void { this.parked.add(line); }

  refresh(step = 'everything'): void {
    // the last step, which only lists the rows again as they are
    if (step !== 'map') {
      this.settleEdits(step === 'sort' || step === 'aggregate' || step === 'pivot' || step === 'filter_aggregates');
      this.engine.invalidate(step === 'everything' || step === 'group');
    }
    this.modelUpdated();
  }

  // ── columns ──────────────────────────────────────────────────────────────────────────────────

  byColId(id: string): Column<T> | null {
    return id === AUTO_COLUMN ? this.autoColumn : id === SELECTION_COLUMN ? this.selectionColumn : this.columns.find((c) => c.colId === id) ?? this.result?.byId.get(id) ?? null;
  }

  /** A column by id, by field when no id matches, or by its definition. */
  column(key: ColKey<T>): Column<T> | null {
    if (key instanceof Column) return key;
    const all = this.autoColumn ? [this.autoColumn, ...this.columns] : this.columns;
    if (typeof key === 'string') return this.byColId(key) ?? all.find((c) => c.colDef.field === key) ?? null;
    return all.find((c) => c.userDef === key) ?? null;
  }

  /** The columns on display by section, and the groups over them. Numbers every column on the way. */
  arranged(): { left: Column<T>[]; centre: Column<T>[]; right: Column<T>[]; rows: HeaderGroup<T>[][] } {
    const all = this.ordered();
    const totals = this.pivotMode && !this.pivoting;
    const lanes = { left: [] as Column<T>[], centre: [] as Column<T>[], right: [] as Column<T>[] };
    const laneOf = (c: Column<T>) => lanes[c.pinned ?? 'centre'];
    // the checkboxes only show next to something
    let alone: Column<T> | null = null;
    for (const c of all) {
      c.index = -1;
      if (c === this.selectionColumn) { if (totals || !c.hide) alone = c; continue; }
      if (c !== this.autoColumn && (totals ? c.aggFunc === null : c.hide)) continue;
      if (alone !== null) { laneOf(alone).push(alone); alone = null; }
      laneOf(c).push(c);
    }
    let n = 0;
    for (const at of ['left', null, 'right'] as const) for (const c of all) if (c.pinned === at) c.ariaIndex = ++n;
    const rows: HeaderGroup<T>[][] = [];
    const parts = new Map<ColumnGroup<T>, number>();
    const left = arrange(lanes.left, rows, parts);
    const right = arrange(lanes.right, rows, parts);
    const centre = arrange(lanes.centre, rows, parts);
    // the header keeps its height while groups close and columns hide
    if (!this.options.hidePaddedHeaderRows) for (const c of all) while (c.group !== null && rows.length <= c.group.level) rows.push([]);
    [...left, ...centre, ...right].forEach((c, i) => { c.index = i; });
    return { left, centre, right, rows };
  }
  /** Every column in the order it has when nothing is pinned. */
  ordered(): Column<T>[] {
    const { pivoting, selectionColumn } = this;
    const out = [...(pivoting ? this.resultColumns : this.columns)];
    if (this.groupColumns.length > 0) out.splice(this.autoAt[pivoting ? 'made' : 'defined'], 0, this.autoColumn!);
    if (selectionColumn) out.unshift(selectionColumn);
    return out;
  }
  /** Where the group column goes among new columns: next to the same ones as before, or first when they are all gone. */
  private autoPlace(old: Column<T>[], at: number, next: Column<T>[]): number {
    if (at === 0) return 0;
    const places = new Map(next.map((c, i) => [c, i]));
    const after = old.slice(at).find((c) => places.has(c));
    if (after) return places.get(after)!;
    const last = old.slice(0, at).reverse().find((c) => places.has(c));
    if (!last) return 0;
    // new columns of the same group came in behind it
    const root = (c: Column<T>) => { let g = c.group; while (g?.parent) g = g.parent; return g; };
    let i = places.get(last)! + 1;
    while (i < next.length && root(last) !== null && root(next[i]) === root(last)) i++;
    return i;
  }
  /** Puts them in another one. False if it is the one they had. */
  private setOrder(next: Column<T>[]): boolean {
    const before = this.ordered();
    if (next.every((c, i) => c === before[i])) return false;
    const { pivoting } = this;
    const rest = next.filter((c) => !c.service);
    const auto = next.filter((c) => c !== this.selectionColumn).indexOf(this.autoColumn!);
    if (auto >= 0) this.autoAt[pivoting ? 'made' : 'defined'] = auto;
    if (pivoting) this.pivotResult!.columns = rest;
    else this.columns = rest;
    return true;
  }
  /** The columns the grid makes for itself. */
  get serviceColumns(): Column<T>[] {
    return [this.selectionColumn, this.groupColumns.length > 0 ? this.autoColumn : null].filter((c) => c !== null);
  }
  get displayedColumns(): Column<T>[] { const { left, centre, right } = this.arranged(); return [...left, ...centre, ...right]; }

  /** Whether groups, or the grand total of pivot mode, show totals. */
  get aggregating(): boolean { return this.pivotMode || this.groupColumns.length > 0; }
  /** Whether columns made from the data stand in for the defined ones. */
  get pivoting(): boolean { return this.pivotMode && this.pivotColumns.length > 0; }
  private get result(): PivotResult<T> | null { this.synced(); return this.pivotResult; }
  get madeColumns(): Column<T>[] | null { return this.pivoting ? this.result?.made ?? [] : null; }
  get resultColumns(): Column<T>[] { return this.result?.columns ?? []; }
  columnGroup(id: string): ColumnGroup<T> | null { return this.result?.groups.get(id) ?? this.columnGroups.get(id) ?? null; }
  /** The groups whose headers can show now. */
  get activeGroups(): ColumnGroup<T>[] { return [...(this.pivoting ? this.result?.groups.values() ?? [] : this.columnGroups.values())]; }

  /** Lays the columns out again: only for their widths if it says which got a new one, and with 'held' as they are. True if other ones are on display now; the caller tells. */
  relayout(resized: Column<T>[] | 'held' | null = null): boolean {
    this.quiet = true;
    try { return this.view.columnsChanged(resized); } finally { this.quiet = false; }
  }

  private setColumns(update: boolean): void {
    const before = this.columnStates();
    const old = this.columns;
    ({ columns: this.columns, groups: this.columnGroups } = buildColumns(this, this.options.columnDefs ?? [], this.columns, this.columnGroups));
    this.columns = lockedInPlace(this.columns);
    this.autoAt.defined = this.options.maintainColumnOrder ? this.autoPlace(old, this.autoAt.defined, this.columns) : 0;
    if (this.inferred) for (const c of this.columns) if (c.dataType === null) c.infer(this.byId.values());
    if (this.autoColumn) this.autoColumn.redefine(null, this.autoDef());
    else this.autoColumn = new Column(this, AUTO_COLUMN, null, this.autoDef());
    this.makeSelectionColumn(true);
    const refiltered = this.filters.redefine((id) => this.known(id));
    this.filters.quick.forget();
    this.setGroupColumns(this.groupOrder());
    this.setPivotColumns(this.pivotOrder());
    this.followValues();
    this.redefine = this.staged = true;
    if (!update) return;
    this.view.editing.leave();
    this.settleEdits();
    this.relayout();
    const [changed, removed] = [true, false].map((there) => refiltered.filter(({ col }) => (this.known(col.colId) === col) === there));
    if (removed.length > 0) this.emit('filterChanged', { columns: [], source: 'columnFilter' });
    for (const { col, gone } of changed) this.emit('filterChanged', { columns: [col], source: gone ? 'api' : 'columnFilter' });
    this.emit('displayedColumnsChanged');
    const sorted = this.columnEvents(before, 'gridOptionsUpdated');
    if (sorted.length > 0) this.emit('sortChanged', { source: 'gridOptionsUpdated', columns: sorted });
    this.emit('newColumnsLoaded', { source: 'gridOptionsUpdated' });
    const { focus } = this.view;
    if (focus.cell !== null && this.column(focus.cell.column.colId) !== focus.cell.column) focus.clear();
    this.narrowPinned();
    this.modelUpdated();
  }

  /** Whether the group column sorts through the columns it stands for, rather than with a comparator of its own. */
  get coupled(): boolean { return !this.options.autoGroupColumnDef?.comparator; }

  private autoDef(): ColDef<T> {
    const def = { headerName: 'Group', ...mergeDef(this, this.options.autoGroupColumnDef ?? {}) };
    if (this.coupled) delete def.initialSort;
    return def;
  }

  /** Adds or takes away the column with the checkboxes. True if that changed anything. */
  private makeSelectionColumn(redefine = false): boolean {
    const had = this.selectionColumn;
    if (!this.selection.ownColumn) this.selectionColumn = null;
    else if (had === null || redefine) {
      const def: ColDef<T> = { initialWidth: 50, sortable: false, resizable: false, suppressMovable: true, lockPosition: 'left', suppressAutoSize: true, ...this.options.selectionColumnDef, colId: SELECTION_COLUMN };
      if (had) had.redefine(null, def);
      else this.selectionColumn = new Column(this, SELECTION_COLUMN, null, def);
    }
    return had !== this.selectionColumn;
  }

  /** The options for selecting changed. */
  private reselect(): void {
    this.selection.configure();
    const sorted = this.selectionColumn?.sort ?? null;
    const changed = this.makeSelectionColumn(true);
    if (this.relayout()) this.emit('displayedColumnsChanged');
    // the order it gave stays until the rows are next sorted
    if (changed && sorted !== null) this.resortLater = true;
  }

  private columnStates(): Map<Column<T>, ColumnState> {
    return new Map([...this.columns, ...(this.autoColumn ? [this.autoColumn] : []), ...(this.selectionColumn ? [this.selectionColumn] : []), ...(this.pivotResult?.columns ?? [])].map((c) => [c, c.state()]));
  }

  /** Raises what changed since `before` for columns that were already there; returns those whose sort did. */
  private columnEvents(before: Map<Column<T>, ColumnState>, source: string): Column<T>[] {
    // in the order they are in by now
    const place = new Map(this.ordered().map((c, i) => [c, i]));
    const old = [...before].sort(([a], [b]) => (place.get(a) ?? Infinity) - (place.get(b) ?? Infinity) || 0);
    const changed = (...keys: (keyof ColumnState)[]) => old.filter(([c, was]) => { const now = c.state(); return (c.service || (c.pivotKeys === null ? this.columns.includes(c) : this.pivotResult?.byId.get(c.colId) === c)) && keys.some((k) => now[k] !== was[k]); }).map(([c]) => c);
    const raise = (type: EventName, columns: Column<T>[], extra: object = {}) => {
      if (columns.length > 0) this.emit(type, { columns, column: columns.length === 1 ? columns[0] : null, source, ...extra });
    };
    const shown = changed('hide');
    const pinned = changed('pinned');
    raise('columnRowGroupChanged', changed('rowGroup', 'rowGroupIndex'));
    raise('columnPivotChanged', changed('pivot', 'pivotIndex', 'pivotSort'));
    raise('columnValueChanged', changed('aggFunc'));
    raise('columnResized', changed('width'), { finished: true, flexColumns: null });
    raise('columnPinned', pinned, { pinned: common(pinned, (c) => c.pinned) ?? null });
    if (pinned.length > 0) this.narrowPinned();
    raise('columnVisible', shown, { visible: common(shown, (c) => !c.hide) });
    return changed('sort', 'sortIndex');
  }

  private groupOrder(): Column<T>[] {
    const at = (c: Column<T>) => c.rowGroupIndex ?? Infinity;
    return this.columns.filter((c) => c.rowGroup).sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)));
  }

  private setGroupColumns(cols: Column<T>[]): boolean {
    const same = cols.length === this.groupColumns.length && cols.every((c, i) => c === this.groupColumns[i]);
    if (!same) {
      this.keepGroups();
      // the group column starts afresh each time there is something to group by again
      if (this.groupColumns.length === 0 && this.autoColumn) {
        this.autoColumn = new Column(this, AUTO_COLUMN, null, this.autoDef());
        this.autoAt = { defined: 0, made: 0 };
      }
    }
    this.groupColumns = cols;
    for (const c of this.columns) {
      const i = cols.indexOf(c);
      c.rowGroup = i >= 0;
      c.rowGroupIndex = i >= 0 ? i : null;
    }
    if (!same) this.regroup = this.staged = true;
    // checkboxes in the group column move out when that goes
    this.makeSelectionColumn();
    return !same;
  }

  private pivotOrder(): Column<T>[] {
    const at = (c: Column<T>) => c.pivotIndex ?? Infinity;
    return this.columns.filter((c) => c.pivot).sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)));
  }

  private setPivotColumns(cols: Column<T>[]): boolean {
    const same = cols.length === this.pivotColumns.length && cols.every((c, i) => c === this.pivotColumns[i]);
    this.pivotColumns = cols;
    for (const c of this.columns) {
      const i = cols.indexOf(c);
      c.pivot = i >= 0;
      c.pivotIndex = i >= 0 ? i : null;
    }
    if (!same && this.pivotMode) this.repivots();
    return !same;
  }

  /** Pivots by something else from here on. */
  private repivots(): void {
    this.repivot = this.redefine = this.staged = true;
    if (this.pivoting) return;
    this.shelved = this.pivotResult ?? this.shelved;
    this.pivotResult = null;
  }

  pivotBy(cols: Column<T>[]): void {
    const before = this.pivotColumns;
    if (!this.setPivotColumns(cols)) return;
    const changed = [...before, ...cols].filter((c) => before.indexOf(c) !== cols.indexOf(c)).filter((c, i, all) => all.indexOf(c) === i);
    this.settleEdits();
    this.relayout();
    this.emit('displayedColumnsChanged', { source: 'api' });
    this.emit('columnPivotChanged', { columns: changed, column: changed.length === 1 ? changed[0] : null, source: 'api' });
    // what the filters apply to, rows or totals, goes by the pivot
    if (this.anyFilter()) this.emit('filterChanged', { columns: [] });
    this.modelUpdated();
  }

  private setPivotMode(on: boolean): void {
    if (on === this.pivotMode) return;
    this.settleEdits();
    this.engine.invalidate(true);
    this.pivotMode = on;
    this.repivots();
    this.relayout();
    this.emit('displayedColumnsChanged', { source: 'api' });
    this.emit('columnPivotModeChanged');
    this.modelUpdated();
  }

  openGroups(items: { groupId: string; open: boolean }[]): void {
    const changed: ColumnGroup<T>[] = [];
    for (const { groupId, open } of items) {
      const g = this.columnGroup(groupId);
      if (!g || g.expanded === open) continue;
      g.expanded = open;
      changed.push(g);
    }
    if (changed.length === 0) return;
    if (this.relayout()) this.emit('displayedColumnsChanged');
    this.emit('columnGroupOpened', { columnGroup: changed.length === 1 ? changed[0] : undefined, columnGroups: changed });
  }

  groupBy(cols: Column<T>[]): void {
    if (this.regroup) this.synced();
    const before = this.groupColumns;
    if (!this.setGroupColumns(cols)) return;
    this.settleEdits();
    const changed = [...before, ...cols].filter((c, i, all) => before.indexOf(c) !== cols.indexOf(c) && all.indexOf(c) === i);
    // a column the rows are grouped by has its values in the group column
    const keep = this.options.suppressGroupChangesColumnVisibility;
    const turned = changed.filter((c) => {
      const grouped = cols.includes(c);
      return grouped !== before.includes(c) && c.hide !== grouped && keep !== true && keep !== (grouped ? 'suppressHideOnGroup' : 'suppressShowOnUngroup');
    });
    for (const c of turned) c.hide = !c.hide;
    this.relayout();
    const one = (columns: Column<T>[]) => ({ columns, column: columns.length === 1 ? columns[0] : null, source: 'api' });
    this.emit('displayedColumnsChanged', { source: 'api' });
    if (turned.length > 0) this.emit('columnVisible', { ...one(turned), visible: turned.every((c) => c.hide === turned[0].hide) ? !turned[0].hide : undefined });
    this.emit('columnRowGroupChanged', one(changed));
    this.modelUpdated();
  }

  /** Columns that got a total go last, those without one are out. */
  private followValues(): void {
    for (const c of this.columns) if (c.aggFunc !== null) c.lastAggFunc = c.aggFunc;
    const left = this.valueColumns.filter((c) => c.aggFunc !== null && this.columns.includes(c));
    this.valueColumns = [...left, ...this.columns.filter((c) => c.aggFunc !== null && !left.includes(c))];
  }

  setAggFunc(c: Column<T>, f: string | IAggFunc<T> | null): void {
    if (c.aggFunc === f || c.pivotKeys !== null || c.service) return;
    c.aggFunc = f;
    this.followValues();
    this.valuesChanged([c], false);
  }

  totalBy(cols: Column<T>[]): void {
    const before = this.valueColumns;
    const changed = [...before, ...cols].filter((c, i, all) => before.indexOf(c) !== cols.indexOf(c) && all.indexOf(c) === i);
    if (changed.length === 0) return;
    for (const c of before) if (!cols.includes(c)) c.aggFunc = null;
    for (const c of cols) c.aggFunc ??= c.lastAggFunc ?? c.colDef.defaultAggFunc ?? 'sum';
    this.valueColumns = cols;
    this.valuesChanged(changed, true);
  }

  private valuesChanged(columns: Column<T>[], other: boolean): void {
    this.redefine = this.staged = true;
    if (this.relayout() || other) this.emit('displayedColumnsChanged', { source: 'api' });
    this.emit('columnValueChanged', { columns, column: columns.length === 1 ? columns[0] : null, source: 'api' });
    this.modelUpdated();
  }

  showColumns(cols: Column<T>[], visible: boolean, source = 'api'): void {
    const changed = cols.filter((c) => c.hide === visible);
    if (changed.length === 0) return;
    for (const c of changed) c.hide = !visible;
    this.relayout();
    this.emit('displayedColumnsChanged');
    this.emit('columnVisible', { columns: changed, column: changed.length === 1 ? changed[0] : null, visible, source });
  }

  /**
   * Gives columns new widths. While they are being dragged there is an event for each step that changes
   * something, and at the end one with `finished`, whatever that last step did.
   */
  resizeColumns(widths: { col: Column<T>; width: number }[], source = 'api', finished = true, reflexAll = false): void {
    const changes = widths.some(({ col, width }) => col.clamp(width) !== col.width);
    if (widths.length === 0 || (!changes && !finished)) return;
    for (const { col, width } of widths) col.resize(col.clamp(width));
    const cols = widths.map((w) => w.col);
    // flexed columns left of the resized one hold still, so it does not move away while it changes
    if (changes) this.relayout(reflexAll ? [] : cols);
    const reflexed = changes ? this.view.reflexed : [];
    const columns = [...new Set([...cols, ...reflexed])];
    this.emit('columnResized', { columns, column: columns.length === 1 ? columns[0] : null, flexColumns: reflexAll ? null : reflexed, finished, source });
  }

  pinColumns(cols: Column<T>[], where: ColDef['pinned'], source = 'api'): void {
    const before = cols.map((c) => c.pinned);
    for (const c of cols) c.pin(where);
    const changed = cols.filter((c, i) => c.pinned !== before[i]);
    if (changed.length === 0) return;
    this.relayout();
    this.emit('displayedColumnsChanged', { source });
    this.emit('columnPinned', { columns: changed, column: changed.length === 1 ? changed[0] : null, pinned: changed[0].pinned, source });
    this.narrowPinned();
  }

  /** The view has another width, which columns with a flex share. */
  reflex(): void {
    const before = this.displayedColumns.map((c) => c.width);
    if (this.view.columns.every((c) => !c.flex)) return;
    this.relayout([]);
    const { reflexed } = this.view;
    const columns = this.displayedColumns.filter((c, i) => c.width !== before[i]);
    if (columns.length > 0) this.emit('columnResized', { columns, column: columns.length === 1 ? columns[0] : null, flexColumns: reflexed, finished: true, source: 'flex' });
  }

  private sizeAtFirst(): void {
    const how = this.options.autoSizeStrategy;
    if (!how) return;
    if (how.continuous) warnOnce('autoSizeStrategy: "continuous" is not supported yet');
    if (how.type === 'fitCellContents') {
      const { colIds, ...params } = how;
      const once = () => {
        this.unlisten('firstDataRendered', once);
        autoSize(this, colIds ? colIds.map((id) => this.column(id)).filter((c) => c !== null) : this.displayedColumns, params, 'autosizeColumns');
      };
      this.listen('firstDataRendered', once);
      return;
    }
    setTimeout(() => {
      if (this.destroyed) return;
      if (how.type === 'fitProvidedWidth') fit(this, how.width, {}, 'sizeColumnsToFit');
      else fitGrid(this, { ...how, columnLimits: how.columnLimits?.map(({ colId: key, ...l }) => ({ key, ...l })) });
    }, 0);
  }

  /** Lets go of pinned columns until the others have some room between them. */
  narrowPinned(): void {
    const width = this.view.width;
    if (width <= MIN_CENTRE) return;
    const { left, right } = this.arranged();
    let over = total(left) + total(right) - (width - MIN_CENTRE);
    if (over < 0) return;
    // with nothing but pinned columns in view there is nothing to scroll
    if (over >= MIN_CENTRE) this.view.scroller.scrollLeft = 0;
    let columns: Column<T>[] | null = [];
    let locked = false;
    const free = (c: Column<T> | undefined) => {
      if (c === undefined || over <= 0) return;
      if (c.colDef.lockPinned) { locked = true; return; }
      over -= c.width;
      columns!.push(c);
    };
    for (let i = 0; i < Math.max(left.length, right.length) && over > 0; i++) { free(right[i]); free(left[i]); }
    if (columns.length === 0 && !locked) return;
    const { processUnpinnedColumns: f, context } = this.options;
    if (f) columns = f({ columns, viewportWidth: width, api: this.api, context }) ?? null;
    if (columns && columns.length > 0) this.pinColumns(columns, null, 'viewportSizeFeature');
  }

  /** `to` counts every column of the grid, also the group and checkbox columns. */
  moveColumns(cols: Column<T>[], to: number, source = 'api', finished = true): void {
    const all = this.ordered();
    const moving = cols.filter((c) => all.includes(c));
    if (to < 0 || to > all.length - cols.length) { warnOnce(`moveColumns: there is no place ${to} to move ${cols.length} columns to`); return; }
    if (moving.length === 0) return;
    const next = moved(all, moving, to);
    if (!this.mayOrder(next)) return;
    this.setOrder(next);
    this.relayout();
    this.emit('displayedColumnsChanged', { source });
    this.emit('columnMoved', { columns: moving, column: moving.length === 1 ? moving[0] : null, toIndex: to, finished, source });
  }

  /** Whether columns that are to come first or last do, and those that are to stay together. */
  mayOrder(next: Column<T>[]): boolean {
    const place = (c: Column<T>) => { const at = c.colDef.lockPosition; return !at ? 0 : at === 'right' ? 1 : -1; };
    if (next.some((c, i) => i > 0 && place(c) < place(next[i - 1]))) return false;
    if (this.selectionColumn !== null && next[0] !== this.selectionColumn) return false;
    return married(next, this.activeGroups);
  }

  applyState({ state = [], defaultState, applyOrder }: ApplyColumnStateParams): boolean {
    if (this.regroup) this.synced();
    const before = this.columnStates();
    const named = new Set<Column<T>>();
    let found = true;
    const set = (c: Column<T>, s: typeof defaultState & {}) => {
      if (s.hide !== undefined) c.hide = s.hide === true;
      if (s.flex !== undefined) c.flex = s.flex;
      // too narrow a width is passed over, and so is one next to a flex
      if (s.flex == null && s.width != null && s.width >= c.getMinWidth()) c.resize(c.clamp(s.width));
      if (s.pinned !== undefined) c.pin(s.pinned);
      if (s.sort !== undefined) c.sort = s.sort;
      if (s.sortIndex !== undefined) c.sortIndex = s.sortIndex;
      if (c.pivotKeys !== null) return;
      if (s.aggFunc !== undefined && !c.service) c.aggFunc = s.aggFunc;
      if (c.service) return;
      if (s.rowGroup !== undefined) { c.rowGroup = s.rowGroup === true; if (!c.rowGroup) c.rowGroupIndex = null; }
      if (s.rowGroupIndex !== undefined) { c.rowGroupIndex = s.rowGroupIndex; if (s.rowGroup === undefined) c.rowGroup = s.rowGroupIndex !== null; }
      if (s.pivot !== undefined) { c.pivot = s.pivot === true; if (!c.pivot) c.pivotIndex = null; }
      if (s.pivotIndex !== undefined) { c.pivotIndex = s.pivotIndex; if (s.pivot === undefined) c.pivot = s.pivotIndex !== null; }
      if (s.pivotSort !== undefined && s.pivotSort !== (c.pivotSort === undefined ? 'asc' : c.pivotSort)) { c.pivotSort = s.pivotSort; if (c.pivot) this.reorderPivot = this.staged = true; }
    };
    const service = [...(this.groupColumns.length > 0 || this.columns.some((c) => c.rowGroup) ? [this.autoColumn!] : []), ...(this.selectionColumn ? [this.selectionColumn] : [])];
    const defined = new Map([...this.columns, ...service].map((c) => [c.colId, c]));
    const rest: ColumnState[] = [];
    const apply = (c: Column<T>, s: ColumnState) => {
      named.add(c);
      set(c, { ...defaultState, ...Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)) });
    };
    for (const s of state) {
      const c = defined.get(s.colId);
      if (c) apply(c, s);
      else rest.push(s);
    }
    if (defaultState) for (const c of [...this.columns, ...service]) if (!named.has(c)) set(c, defaultState);
    const regrouped = this.setGroupColumns(this.groupOrder());
    const repivoted = this.setPivotColumns(this.pivotOrder()) || (this.pivoting && this.reorderPivot);
    const aggs = [...before].some(([c, was]) => c.aggFunc !== was.aggFunc);
    if (aggs) { this.followValues(); this.redefine = this.staged = true; }
    // what is left may be about pivot result columns, which the state above may just have made
    this.quiet = true;
    const made = this.pivoting ? this.result?.byId : undefined;
    this.quiet = false;
    for (const s of rest) {
      const c = made?.get(s.colId);
      if (c) apply(c, s);
      else found = false;
    }
    if (defaultState && made) for (const c of made.values()) if (!named.has(c)) set(c, defaultState);
    const was = this.ordered();
    if (applyOrder) {
      const mine = new Set(was);
      const rest = was.filter((c) => !named.has(c) && c !== this.autoColumn);
      const place = new Map(state.map((s, i) => [s.colId, i]));
      const next = [...[...named].filter((c) => mine.has(c)).sort((a, b) => place.get(a.colId)! - place.get(b.colId)!), ...rest];
      // the group column stays in front unless told otherwise
      if (mine.has(this.autoColumn!) && !named.has(this.autoColumn!)) next.unshift(this.autoColumn!);
      const order = lockedInPlace(next);
      if (married(order, this.activeGroups)) this.setOrder(order);
      else warnOnce('applyColumnState: this order would part columns of a group with marryChildren');
    }
    this.relayout();
    const now = this.ordered();
    const displaced = was.filter((c, i) => c !== now[i]);
    this.emit('displayedColumnsChanged', { source: 'api' });
    const sorted = this.columnEvents(before, 'api');
    if (displaced.length > 0) this.emit('columnMoved', { columns: displaced, column: displaced.length === 1 ? displaced[0] : null, finished: true, source: 'api' });
    if (sorted.length > 0) this.sortChanged(sorted, 'api');
    else if (regrouped || aggs || (this.pivotMode && repivoted)) this.modelUpdated();
    return found;
  }

  // ── sorting and filtering ────────────────────────────────────────────────────────────────────

  sortedColumns(): Column<T>[] {
    // in pivot mode only what makes up the result counts
    const own = this.pivotMode ? this.columns.filter((c) => c.aggFunc !== null || c.rowGroup) : this.columns;
    const made = this.pivoting ? this.pivotResult?.columns ?? [] : [];
    const all = [...this.serviceColumns, ...own, ...made];
    const at = (c: Column<T>) => c.sortIndex ?? Infinity;
    return all.filter((c) => c.sort).sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)));
  }

  private sortChanged(columns: Column<T>[], source = 'api'): void {
    this.settleEdits(true);
    this.resort = true;
    this.view.headerChanged();
    this.emit('sortChanged', { columns, source });
    this.modelUpdated();
  }

  /** A click on a header: the next direction in the column's sorting order. */
  clickSort(col: Column<T>, add: boolean): void {
    if (!col.isSortable()) return;
    const order = col.colDef.sortingOrder ?? this.options.sortingOrder ?? ['asc', 'desc', null];
    const next = order[(order.indexOf(col.sort) + 1) % order.length] ?? null;
    const auto = this.coupled && this.groupColumns.length > 0 ? this.autoColumn : null;
    // the group column and the columns it stands for take each other along
    const changed = [col, ...(col === auto ? this.groupColumns.filter((c) => c.isSortable()) : [])];
    for (const c of changed) c.sort = next;
    const follows = auto !== null && this.groupColumns.includes(col);
    if (follows) changed.push(auto);
    const all = [this.autoColumn!, ...(this.selectionColumn ? [this.selectionColumn] : []), ...this.columns, ...(this.pivotResult?.columns ?? [])];
    const cleared = add ? [] : all.filter((c) => c.sort !== null && !changed.includes(c));
    for (const c of cleared) c.sort = null;
    if (follows) auto.sort = this.groupColumns.find((c) => c.sort !== null)?.sort ?? null;
    // the column clicked last matters least, even if it was already part of the order
    const last = follows ? auto : col;
    const ranked = [...this.sortedColumns().filter((c) => c !== auto && c !== last), ...(last.sort === null ? [] : [last])];
    for (const c of all) c.sortIndex = null;
    ranked.forEach((c, i) => { c.sortIndex = i; });
    this.sortChanged([...cleared, ...changed], 'uiColumnSorted');
  }

  /** What a header says about its column's sort. The group column's goes by the columns it stands for. */
  shownSort(c: Column<T>): SortDirection | 'mixed' {
    if (c !== this.autoColumn || !this.coupled || this.groupColumns.length === 0) return c.sort;
    const first = c.ownValues ? c.sort : this.groupColumns[0].sort;
    return this.groupColumns.every((g) => g.sort === first) ? first : 'mixed';
  }
  /** Sorted columns as headers number them: those behind the group column share its number. */
  sortOrder(): Column<T>[] {
    const auto = this.coupled && this.groupColumns.length > 0 ? this.autoColumn : null;
    return [...new Set(this.sortedColumns().map((c) => (auto !== null && this.groupColumns.includes(c) ? auto : c)))];
  }

  filterChanged(columns: Column<T>[] = [], source = 'api', extra: object = {}): void {
    this.settleEdits();
    this.staged = true;
    this.filters.announce(source === 'columnFilter' ? columns[0] : undefined, extra);
    this.emit('filterChanged', { columns, source, ...extra });
    this.view.headerChanged();
    this.modelUpdated();
  }
  private quickFilterChanged(columns: boolean): void {
    const { quick } = this.filters;
    if (columns) quick.forget();
    if (quick.take() || (columns && quick.on)) this.filterChanged([], 'quickFilter');
  }
  /** Whether anything at all filters the rows. */
  anyFilter(): boolean { return this.filters.columnFilters || this.filters.quick.on || this.externalFilter(); }

  /** A column that a filter may be on, as far as the columns are known by now. */
  known(id: string): Column<T> | undefined { return this.columns.find((c) => c.colId === id) ?? (id === AUTO_COLUMN ? this.autoColumn ?? undefined : this.pivotResult?.byId.get(id)); }
  filterable(id: string): Column<T> | undefined { return this.known(id) ?? (this.pivoting ? this.result?.byId.get(id) : undefined); }
  /** In pivot mode there are only totals to see, so what filters them goes by those; next to pivot columns
   * a value column shows up as many, and a filter on it goes by the rows. */
  filtersTotals(c: Column<T>): boolean { return c.pivotKeys !== null || (this.pivotMode && !this.pivoting && c.aggFunc !== null); }
  /** Whether any column, on display or not, asks for a floating filter. */
  floats(): boolean { return [...(this.pivoting ? this.pivotColumnsMade : this.columns), ...(this.groupColumns.length > 0 && this.autoColumn ? [this.autoColumn] : [])].some((c) => c.colDef.floatingFilter); }
  get pivotColumnsMade(): Column<T>[] { return this.pivotResult?.columns ?? []; }

  /** One of the grid's own texts, or what the page has in place of it. */
  say(key: string, defaultValue: string, variableValues?: string[]): string {
    const { getLocaleText, localeText, context } = this.options;
    if (getLocaleText) return getLocaleText({ key, defaultValue, variableValues, api: this.api, context });
    const own = localeText?.[key];
    return own === undefined ? defaultValue : typeof own === 'function' ? own({ key, defaultValue, variableValues }) : variableValues?.reduce((t, v, i) => t.replace(`\${${['variable', 'variable2'][i] ?? i}}`, v), own) ?? own;
  }

  externalFilter(): boolean {
    const { isExternalFilterPresent: f, context } = this.options;
    return f?.({ api: this.api, context }) === true;
  }

  // ── groups ───────────────────────────────────────────────────────────────────────────────────

  expand(node: RowNode<T>, open: boolean): void {
    if (node.expanded === open) return;
    this.synced().setOpen(-1 - node.line, open);
    this.emit('rowGroupOpened', { node, data: undefined, expanded: open, rowIndex: node.rowIndex, rowPinned: null });
    this.modelUpdated();
  }

  expandAll(open: boolean): void {
    // next to pivot columns the lowest groups stay as they were, for when the rows are back
    this.synced().setAllOpen(() => open, !this.pivoting);
    this.modelUpdated();
    this.emit('expandOrCollapseAll', { source: open ? 'expandAll' : 'collapseAll' });
  }

  /** A group's totals by column, made when asked for and kept until they change. */
  aggData(node: RowNode<T>): Record<string, any> {
    const e = this.synced();
    const n = -1 - node.line;
    const cached = this.aggCache[n];
    if (cached && cached.version === e.nodeVersion[n]) return cached.data;
    const data: Record<string, any> = {};
    if (!this.pivoting) this.aggColumns.forEach((c, a) => { data[c.colId] = this.wrap(c, e.aggValue(n, a), () => e.aggCount(n, a)); });
    else if (e.sizeOf(n) === 0 && !this.pivotResult?.columns.length) this.aggColumns.forEach((c, a) => { data[c.colId] = this.wrap(c, e.aggValue(n, a), () => 0); });
    else for (const c of this.pivotResult?.columns ?? []) if (c.valueColumn !== null) data[c.colId] = this.pivotValue(node, c);
    this.aggCache[n] = { version: e.nodeVersion[n], data };
    return data;
  }

  /** A total as the page sees it. */
  private wrap(c: Column<T>, v: any, count: () => number): any {
    return c.aggFunc === 'avg' && !this.options.aggFuncs?.avg ? new AggResult(v, count())
      : c.aggFunc === 'count' && !this.options.aggFuncs?.count ? new AggResult(v ?? 0)
      : v !== null && this.dateAggs.has(c) ? new Date(v) : v;
  }

  /** What a group shows in a pivot result column. */
  pivotValue(node: RowNode<T>, c: Column<T>): any {
    const e = this.synced();
    const n = -1 - node.line;
    const a = c.valueColumn === null ? undefined : this.aggAt.get(c.valueColumn);
    if (a === undefined) return undefined;
    const total = this.totalled(c, a);
    if (total !== undefined) return this.wrap(c.valueColumn!, total(n), () => c.over.reduce((sum, v) => sum + e.cellCount(n, c.at, this.aggAt.get(v)!), 0));
    return c.total === 'row' ? this.wrap(c.valueColumn!, e.aggValue(n, a), () => e.aggCount(n, a)) : this.wrap(c.valueColumn!, e.cellValue(n, c.at, a), () => e.cellCount(n, c.at, a));
  }

  /** Which aggregates are functions, by their number in the engine. */
  private customAgg: boolean[] = [];
  private leafAt = new Map<number, Column<T>>();

  /** How to work out a total that is not a cell of its own: one by a function, or over several values. */
  private totalled(c: Column<T>, a: number): ((node: number) => any) | undefined {
    if (c.total === '' || a < 0 || (!this.customAgg[a] && c.over.length < 2)) return undefined;
    const as = c.over.map((v) => this.aggAt.get(v)!);
    return this.customAgg[a] ? (n) => this.engine.totalOver(n, c.parts, as, c) : (n) => this.engine.cellAcross(n, c.at, as);
  }

  /** A total as filters see it: the plain value. */
  private plainTotal(n: number, c: Column<T>): any {
    const e = this.engine;
    const a = this.aggAt.get(c.valueColumn ?? c);
    if (a === undefined) return null;
    const total = this.totalled(c, a);
    const v = total !== undefined ? total(n) : c.pivotKeys === null || c.total === 'row' ? e.aggValue(n, a) : e.cellValue(n, c.at, a);
    return v !== null && this.dateAggs.has(c.valueColumn ?? c) ? new Date(v) : v;
  }

  private aggSpec(c: Column<T>): AggSpec {
    const value = (row: number) => c.dataValue(this.rows[row]);
    const named = typeof c.aggFunc === 'string' ? this.options.aggFuncs?.[c.aggFunc] : c.aggFunc;
    if (!named) {
      switch (c.aggFunc) {
        case 'sum': case 'avg': case 'count': return { kind: c.aggFunc, value };
        case 'min': case 'max': return { kind: c.aggFunc, value: (row) => { const v = value(row); if (v instanceof Date) this.dateAggs.add(c); return v; } };
        case 'first': return { kind: (values) => (values.length > 0 ? values[0] : null), value };
        case 'last': return { kind: (values) => (values.length > 0 ? values[values.length - 1] : null), value };
      }
      warnOnce(`aggFunc "${String(c.aggFunc)}" is not defined`);
      return { kind: () => null, value };
    }
    return {
      value,
      kind: (values, node, children, at) => {
        const grid = this;
        const pivotResultColumn = at instanceof Column ? at : at >= 0 ? this.leafAt.get(at * this.aggColumns.length + this.aggAt.get(c)!) : undefined;
        return named({
          values, column: c, pivotResultColumn, colDef: c.colDef, rowNode: this.groupNode(node), data: undefined, api: this.api, context: this.options.context,
          get aggregatedChildren() { return children.map((line) => grid.nodeAt(line)); },
        });
      },
    };
  }

  private groupSpec(c: Column<T>) {
    return {
      value: (row: number) => c.dataValue(this.rows[row]),
      // rows without a value share one group, shown as "(Blanks)"
      key: (value: any, row: number) => (value == null || value === '' ? '' : String(c.colDef.keyCreator ? c.colDef.keyCreator({ ...c.params(this.rows[row]), value }) : value)),
    };
  }

  private sortSpec(c: Column<T>): SortSpec {
    const desc = c.sort === 'desc';
    const given = c.colDef.comparator;
    let user: Comparator<T> | undefined = typeof given === 'function' ? given : given?.default;
    if (user === undefined && this.options.accentedSort)
      user = (a, b) => (typeof a === 'string' && typeof b === 'string' ? a.localeCompare(b) : a == null ? (b == null ? 0 : -1) : b == null ? 1 : a > b ? 1 : a < b ? -1 : 0);
    // objects go by what is shown of them
    if (user === undefined && c.dataType === 'object') user = (a, b) => { const [x, y] = [a, b].map((v) => (v == null ? '' : c.format(v, null))); return x === y ? 0 : x > y ? 1 : -1; };
    if (user !== undefined && user.length > 2) this.fickleSort = true;
    const compare: Compare | null = user === undefined ? null : (a, b, x, y) => user(a, b, this.nodeAt(x), this.nodeAt(y), desc);
    const auto = c === this.autoColumn;
    const level = this.coupled ? this.groupColumns.indexOf(c) : -1;
    // rows are never seen next to a pivot result column, so there is no use in sorting them by it
    if (c.pivotKeys !== null) {
      const agg = c.valueColumn === null ? -1 : this.aggAt.get(c.valueColumn) ?? -1;
      const total = this.totalled(c, agg);
      return { dir: desc ? -1 : 1, compare, value: () => undefined, agg, column: c.at, total, levels: [] };
    }
    if (c === this.selectionColumn) return { dir: desc ? -1 : 1, compare, value: (row) => (this.rows[row].isSelected() ? 1 : 0), agg: -1, levels: [] };
    return {
      dir: desc ? -1 : 1, compare, value: (row) => c.dataValue(this.rows[row]),
      // next to pivot columns a value column's own total does not exist
      agg: this.pivoting ? -1 : this.aggAt.get(c) ?? -1,
      levels: auto && !this.coupled ? this.groupColumns.map((_, l) => l) : level >= 0 ? [level] : [],
    };
  }

  // ── keeping the engine up to date ────────────────────────────────────────────────────────────

  /** The engine with every change so far applied. Anything that reads the model goes through here. */
  synced(): Engine {
    const { engine } = this;
    if (this.flushing || (!this.staged && !this.resort && !engine.pending && !this.selection.stale)) return engine;
    this.flushing = true;
    let news = false;
    try {
      // a column that comes, goes or gets another number may be the one sorted by, so that takes another look
      do {
        if (this.staged) this.stage();
        else if (this.resort) this.stageSorts();
        engine.showRoot = this.aggColumns.length > 0 && (this.options.rowData != null || this.byId.size > 0);
        engine.flush();
        this.dropGroups();
        this.flushes++;
        news = this.followColumns() || news;
      } while (this.staged || this.resort);
      this.selection.follow();
    } finally { this.flushing = false; }
    if (news) {
      this.view?.columnsStale();
      if (!this.quiet) this.emit('displayedColumnsChanged');
    }
    return engine;
  }

  /** Makes the pivot result columns match the keys in the data. True if there are other ones now. */
  private followColumns(): boolean {
    const shown = this.pivotResult;
    const before = shown ?? this.shelved;
    if (!this.pivoting) {
      this.shelved = before;
      this.pivotResult = null;
      this.redefine = false;
      this.dropFilters(shown);
      return shown !== null;
    }
    const { engine } = this;
    if (engine.columnsVersion === this.columnsSeen && !this.redefine && !this.reorderPivot) return false;
    this.columnsSeen = engine.columnsVersion;
    // what a column reads: the engine's numbers for its keys change when it starts over
    const reads = (c: Column<T>) => `${c.at} ${c.parts.join()} ${c.over.map((v) => v.colId).join()}`;
    const filters = before?.columns.filter((c) => c.isFilterActive()).map((c) => ({ c, read: reads(c) })) ?? [];
    const sorts = before?.columns.filter((c) => c.sort !== null).map((c) => ({ c, read: reads(c) })) ?? [];
    const next = buildPivot(this, engine, before, this.aggColumns, this.redefine, this.reorderPivot, shown === null);
    const told = this.redefine;
    this.redefine = this.reorderPivot = false;
    if (next === null && !this.tooManyColumns) this.emit('pivotMaxColumnsExceeded', { message: `the pivot would make more than ${this.options.pivotMaxGeneratedColumns} columns` });
    this.tooManyColumns = next === null;
    this.pivotResult = next ?? { columns: [], made: [], byId: new Map(), groups: new Map(), ids: new Map(), owners: new Map(), prefix: '', values: [], unplaced: false };
    if (before) this.autoAt.made = this.autoPlace(before.columns, this.autoAt.made, this.pivotResult.columns);
    if (sorts.some(({ c, read }) => this.pivotResult!.byId.get(c.colId) !== c || reads(c) !== read)) this.resort = true;
    this.dropFilters(before);
    if (filters.some(({ c, read }) => this.pivotResult!.byId.get(c.colId) === c && reads(c) !== read)) this.staged = true;
    this.shelved = null;
    const { columns } = this.pivotResult;
    if (shown === null && sorts.length > 0) this.resort = true;
    const same = shown !== null && before !== null && columns.length === before.columns.length && columns.every((c, i) => c === before.columns[i]);
    if (!same) {
      this.aggCache = [];
      this.leafAt = new Map(columns.filter((c) => c.total === '' && c.valueColumn !== null).map((c) => [c.at * this.aggColumns.length + this.aggAt.get(c.valueColumn!)!, c]));
      if (columns.some((c) => c.sort !== null && c.total !== '')) this.resort = true;
    }
    return !same || told;
  }

  /** A filter on a pivot result column ends with the column. */
  private dropFilters(before: PivotResult<T> | null): void {
    if (before === null) return;
    const gone = this.filters.redefine((id) => this.known(id));
    if (gone.length === 0) return;
    this.staged = true;
    this.emit('filterChanged', { columns: gone.map(({ col }) => col), source: 'api' });
  }

  private stageSorts(): void {
    this.resort = this.fickleSort = false;
    // coupled to the columns it stands for, the group column itself only sorts rows, by values of its own
    this.engine.setSorts(this.sortedColumns().filter((c) => c !== this.autoColumn || !this.coupled || c.ownValues).map((c) => this.sortSpec(c)));
  }

  private stage(): void {
    const { engine, options } = this;
    this.staged = false;
    if (this.regroup) { this.groups.length = Math.min(1, this.groups.length); this.aggCache = []; }
    this.aggColumns = !this.aggregating ? [] : this.valueColumns;
    this.aggAt = new Map(this.aggColumns.map((c, i) => [c, i]));
    this.dateAggs.clear();
    const open = options.groupDefaultExpanded ?? 0;
    const aggs = this.aggColumns.map((c) => this.aggSpec(c));
    this.customAgg = aggs.map((spec) => typeof spec.kind === 'function');
    engine.setGroups(this.groupColumns.map((c) => this.groupSpec(c)), aggs, open < 0 ? Infinity : open, this.regroup);
    if (this.repivot) engine.setPivots(this.pivoting ? this.pivotColumns.map((c) => this.groupSpec(c)) : [], this.pivotMode);
    this.regroup = this.repivot = false;
    this.stageSorts();
    const { filters } = this;
    const { alwaysPassFilter } = options;
    const all = filters.tests();
    const totals = all.filter(({ col }) => this.filtersTotals(col));
    const quick = filters.quick.totalTest((n, c) => this.plainTotal(n, c));
    const rows = all.length > totals.length || this.externalFilter() || filters.quick.rowTest() !== null ? filters.rowTest() : null;
    engine.setFilter(rows && ((row) => rows(this.rows[row])), totals.length === 0 && quick === null ? null : (n) =>
      alwaysPassFilter?.(this.groupNode(n)) === true || ((quick === null || quick(n)) && totals.every(({ col, test }) => test(this.plainTotal(n, col), this.groupNode(n)))));
  }
}
