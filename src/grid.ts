import { AUTO_COLUMN, SELECTION_COLUMN, AggResult, Column, buildColumns, mergeDef } from './columns';
import { Engine, PLAIN, detailOf, footOf, isDetail, isFoot, nodeOf, type AggSpec, type Compare, type GroupLayout, type Settling, type SortSpec } from './engine';
import { Details } from './details';
import { Filters } from './filtering';
import { GridApi } from './api';
import { follow, planFor } from './groupedit';
import { arrange, married, type ColumnGroup, type HeaderGroup } from './groups';
import { buildPivot, pivotFromFields, type PivotResult } from './pivot';
import { PinnedNode, RowNode } from './node';
import { Pages } from './pages';
import { Places } from './places';
import { Selection } from './selection';
import { Server, ServerEngine, ServerNode } from './server';
import { ServerSelection } from './serverselection';
import { Menus } from './menu';
import { tipsOf } from './tooltip';
import { View } from './view';
import { EVENTS, type ApplyColumnStateParams, type ColDef, type ColKey, type ColumnState, type Comparator, type EventName, type FilterModel, type GridEvent, type GridListener, type GridOptions, type IAggFunc, type RowDataTransaction, type RowNodeTransaction, type SortDirection } from './types';
import { Tree, type Place } from './tree';
import type { Look } from './theme';
import { warnOnce } from './warn';
import { autoSize, fit, fitGrid, MIN_CENTRE, total } from './widths';

const OPTIONS = new Set(`columnDefs defaultColDef defaultColGroupDef columnTypes autoGroupColumnDef maintainColumnOrder suppressFieldDotNotation components
  context gridId rowData getRowId resetRowDataOnUpdate suppressMaintainUnsortedOrder asyncTransactionWaitMillis rowModelType serverSideDatasource serverSideInitialRowCount suppressServerSideFullWidthLoadingRow cacheBlockSize maxBlocksInCache maxConcurrentDatasourceRequests blockLoadDebounceMillis
  purgeClosedRowNodes serverSideSortAllLevels serverSideEnableClientSideSort serverSideOnlyRefreshFilteredGroups serverSidePivotResultFieldSeparator ssrmExpandAllAffectsAllRows isServerSideGroup getServerSideGroupKey getChildCount getServerSideGroupLevelParams isServerSideGroupOpenByDefault isApplyServerSideTransaction loadingCellRenderer loadingCellRendererParams
  accentedSort sortingOrder suppressMultiSort alwaysMultiSort multiSortKey isExternalFilterPresent doesExternalFilterPass
  quickFilterText quickFilterParser quickFilterMatcher cacheQuickFilter includeHiddenColumnsInQuickFilter applyQuickFilterBeforePivotOrAgg alwaysPassFilter
  floatingFiltersHeight suppressSetFilterByDefault localeText getLocaleText
  groupDefaultExpanded groupDisplayType groupRowRenderer groupRowRendererParams groupTotalRow grandTotalRow alwaysShowGrandTotalRow groupSuppressBlankHeader
  alwaysAggregateAtRootLevel showOpenedGroup groupHideParentOfSingleChild groupRemoveSingleChildren groupRemoveLowestSingleChildren groupHideOpenParents
  suppressGroupRowsSticky suppressStickyTotalRow stickyRowsMaxViewportRatio
  groupMaintainOrder initialGroupOrderComparator getGroupRowAgg suppressAggFilteredOnly groupAggFiltering
  masterDetail isRowMaster isMasterOpenByDefault masterDefaultExpanded keepDetailRows keepDetailRowsCount detailCellRenderer detailCellRendererParams detailRowHeight detailRowAutoHeight
  groupHideColumnsUntilExpanded groupAllowUnbalanced isFullWidthRow fullWidthCellRenderer fullWidthCellRendererParams suppressGroupChangesColumnVisibility aggFuncs suppressAggFuncInHeader pivotMode pivotDefaultExpanded pivotMaxGeneratedColumns
  pivotRowTotals pivotColumnGroupTotals suppressExpandablePivotGroups enableStrictPivotColumnOrder removePivotHeaderRowWhenSingleValueColumn
  processPivotResultColDef processPivotResultColGroupDef hidePaddedHeaderRows theme cellFlashDuration cellFadeDuration allowShowChangeAfterFilter rowHeight headerHeight groupHeaderHeight pivotHeaderHeight pivotGroupHeaderHeight suppressColumnVirtualisation rowBuffer domLayout loading
  rowSelection selectionColumnDef rowMultiSelectWithClick suppressRowClickSelection suppressRowDeselection groupSelectsChildren
  groupSelectsFiltered isRowSelectable enableCellTextSelection
  cellSelection enableRangeSelection suppressMultiRangeSelection enableRangeHandle enableFillHandle fillHandleDirection fillOperation suppressClearOnFillReduction
  copyHeadersToClipboard copyGroupHeadersToClipboard clipboardDelimiter suppressCopyRowsToClipboard suppressCutToClipboard suppressClipboardPaste
  suppressClipboardApi suppressLastEmptyLineOnPaste processCellForClipboard processHeaderForClipboard processGroupHeaderForClipboard
  processCellFromClipboard processDataFromClipboard sendToClipboard defaultCsvExportParams defaultExcelExportParams excelStyles readOnlyEdit statusBar
  editType singleClickEdit suppressClickEdit suppressStartEditOnTab stopEditingWhenCellsLoseFocus enterNavigatesVerticallyAfterEdit enableCellEditingOnBackspace
  suppressTouch invalidEditValueMode getFullRowEditValidationErrors undoRedoCellEditing undoRedoCellEditingLimit
  pagination paginationPageSize paginationPageSizeSelector paginationAutoPageSize paginateChildRows suppressPaginationPanel paginationPanels paginationNumberFormatter
  pinnedTopRowData pinnedBottomRowData suppressMovableColumns suppressMoveWhenColumnDragging suppressDragLeaveHidesColumns
  colResizeDefault suppressAutoSize autoSizePadding skipHeaderOnAutoSize autoSizeStrategy processUnpinnedColumns
  navigateToNextCell tabToNextCell navigateToNextHeader tabToNextHeader suppressHeaderFocus suppressCellFocus enterNavigatesVertically
  suppressNoRowsOverlay suppressContextMenu allowContextMenuWithControlKey preventDefaultOnContextMenu getContextMenuItems getMainMenuItems getColumnMenuItems getColumnDropZoneMenuItems postProcessPopup
  refreshAfterGroupEdit rowDragInsertDelay rowDragManaged suppressRowDrag suppressMoveWhenRowDragging rowDragEntireRow rowDragMultiRow rowDragText isRowValidDropPosition
  enableBrowserTooltips tooltipTrigger tooltipShowDelay tooltipSwitchShowDelay tooltipHideDelay tooltipMouseTrack tooltipShowMode tooltipInteraction
  sideBar rowGroupPanelShow pivotPanelShow rowGroupPanelSuppressSort pivotPanelSuppressSort allowDragFromColumnsToolPanel functionsReadOnly columnMenu suppressMenuHide
  treeData getDataPath treeDataChildrenField treeDataParentIdField treeDataDisplayType excludeChildrenWhenTreeDataFiltering isGroupOpenByDefault
  getRowHeight groupLockGroupColumns suppressScrollOnNewData rowClass getRowClass rowClassRules rowStyle getRowStyle styleNonce themeStyleContainer themeCssLayer loadThemeGoogleFonts`.split(/\s+/));
/** Options that ask for less than gridstart already does, or that only steer features it lacks. */
const QUIET = new Set(`suppressCopySingleCellRanges animateRows deltaSort debug suppressRowHoverHighlight
  suppressAnimationFrame suppressChangeDetection
  suppressPropertyNamesCheck suppressColumnMoveAnimation suppressRowTransform
  suppressCsvExport suppressExcelExport suppressLoadingOverlay aggregateOnlyChangedColumns
  ensureDomOrder valueCache valueCacheNeverExpires`.split(/\s+/));
const SELECTING = ['rowSelection', 'selectionColumnDef', 'rowMultiSelectWithClick', 'suppressRowClickSelection', 'suppressRowDeselection',
  'groupSelectsChildren', 'groupSelectsFiltered', 'isRowSelectable'] as const;
/** Options that leave rows looking as they do as long as their data stays the same. */
const CALM = new Set<string>(['rowData', 'pinnedTopRowData', 'pinnedBottomRowData', 'quickFilterText', 'loading', 'cellFlashDuration', 'cellFadeDuration', 'asyncTransactionWaitMillis', 'rowBuffer']);
const HANDLERS = new Set(EVENTS.map((e) => `on${e[0].toUpperCase()}${e.slice(1)}`));
const INITIAL = new Set(['serverSideInitialRowCount', 'maxBlocksInCache', 'maxConcurrentDatasourceRequests', 'blockLoadDebounceMillis', 'getChildCount', 'getServerSideGroupLevelParams', 'getDataPath', 'treeDataChildrenField', 'treeDataParentIdField', 'getRowId', 'paginateChildRows', 'gridId', 'rowModelType', 'components', 'styleNonce', 'themeStyleContainer', 'themeCssLayer', 'loadThemeGoogleFonts', 'aggFuncs', 'suppressExpandablePivotGroups', 'undoRedoCellEditing', 'undoRedoCellEditingLimit', 'suppressGroupRowsSticky', 'detailRowHeight', 'detailRowAutoHeight']);
/** Options that say how pivot result columns are made. */
const PIVOT = ['pivotDefaultExpanded', 'pivotMaxGeneratedColumns', 'pivotRowTotals', 'pivotColumnGroupTotals', 'enableStrictPivotColumnOrder',
  'removePivotHeaderRowWhenSingleValueColumn', 'processPivotResultColDef', 'processPivotResultColGroupDef'] as const;

/** Options that say which rows and columns groups have. */
const GROUPING = ['treeDataDisplayType', 'groupDisplayType', 'groupTotalRow', 'grandTotalRow', 'alwaysShowGrandTotalRow', 'groupSuppressBlankHeader', 'alwaysAggregateAtRootLevel', 'showOpenedGroup',
  'groupHideParentOfSingleChild', 'groupRemoveSingleChildren', 'groupRemoveLowestSingleChildren', 'groupHideOpenParents', 'groupHideColumnsUntilExpanded', 'groupAllowUnbalanced',
  'groupMaintainOrder', 'initialGroupOrderComparator', 'getGroupRowAgg', 'suppressAggFilteredOnly',
  'groupRowRenderer', 'groupRowRendererParams', 'isFullWidthRow', 'fullWidthCellRenderer', 'fullWidthCellRendererParams'] as const;

/** Those of them that have the rows grouped again, or only totalled. */
const REGROUPING = ['groupDisplayType', 'groupHideOpenParents', 'groupAllowUnbalanced', 'initialGroupOrderComparator'] as const;
const RETOTALLING = ['grandTotalRow', 'alwaysShowGrandTotalRow', 'alwaysAggregateAtRootLevel', 'getGroupRowAgg', 'suppressAggFilteredOnly'] as const;

/** Those of them that change which rows there are. */
const RELINING = ['groupDisplayType', 'groupTotalRow', 'grandTotalRow', 'alwaysShowGrandTotalRow', 'groupHideParentOfSingleChild', 'groupRemoveSingleChildren', 'groupRemoveLowestSingleChildren', 'groupHideOpenParents', 'groupAllowUnbalanced', 'groupMaintainOrder', 'initialGroupOrderComparator', 'getGroupRowAgg', 'suppressAggFilteredOnly'] as const;

const NONE: never[] = [];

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
  readonly engine: Engine;
  /** Where the rows are when a server has them. The engine then has none. */
  readonly server: Server<T> | null = null;
  readonly selection: Selection<T>;
  readonly menus = new Menus<T>(this);
  readonly view: View<T>;
  options: GridOptions<T>;
  destroyed = false;

  columns: Column<T>[] = [];
  /** The group columns the grid made: one, or one for each column grouped by. */
  autoColumns: Column<T>[] = [];
  /** Those there are with how many other columns come before each, among the defined ones and among those a pivot makes. */
  private places: Record<'defined' | 'made', { col: Column<T>; at: number }[]> = { defined: [], made: [] };
  get autoColumn(): Column<T> | null { return this.autoColumns[0] ?? null; }
  /** Every column that shows groups. */
  get showing(): Column<T>[] { return this.ownShow ? this.columns.filter((c) => c.showsGroups) : this.autoColumns; }
  /** Whether the page has columns of its own for groups. Pivot mode does without them. */
  get ownShow(): boolean { return this.tree !== null ? this.options.treeDataDisplayType === 'custom' : !this.pivotMode && this.options.groupDisplayType === 'custom'; }
  /** Whether each level of groups has a column of its own. */
  get multiColumn(): boolean { return this.tree === null && (this.options.groupHideOpenParents === true || this.options.groupDisplayType === 'multipleColumns'); }
  /** Whether group rows go across all columns. */
  get groupRows(): boolean { return !this.pivotMode && this.options.groupDisplayType === 'groupRows'; }
  /** The column with the checkboxes, while there is one. */
  selectionColumn: Column<T> | null = null;
  groupColumns: Column<T>[] = [];
  /** The rows as a tree, when they come as one. No other groups are made then. */
  tree: Tree<T> | null = null;
  /** The columns that groups are made of. */
  get levels(): Column<T>[] { return this.tree === null ? this.groupColumns : NONE; }
  get grouped(): boolean { return this.tree !== null || this.groupColumns.length > 0; }
  /** The groups in the column definitions. */
  columnGroups = new Map<string, ColumnGroup<T>>();
  pivotMode = false;
  /** Those pivoted by when people switched pivot mode off. */
  private heldPivots: Column<T>[] = [];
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
  /** Total rows, by the group they are of. */
  private feet: RowNode<T>[] = [];
  private aggCache: { version: number; data: Record<string, any> }[] = [];
  private nextId = 0;
  private nextOrder = 0;
  /** Rows in source order, while known. */
  private source: number[] | null = [];
  private inferred = false;

  /** How often rows have been filed. As long as it stays the same, so do groups and what the filter shows. */
  flushes = 0;
  /** Its theme. */
  look!: Look;
  readonly lines = new Places<T>(this);
  readonly pages: Pages<T>;
  readonly details = new Details<T>(this);
  private staged = true;
  private regroup = true;
  private flushing = false;
  /** The sort reads more of a row than the sorted value, so any edit may move any row. */
  private fickleSort = false;
  /** A column sorted by is gone, which shows when the rows are next looked at. */
  private resortLater = false;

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
    this.pages = new Pages(this);
    this.id = options.gridId ?? String(++grids);
    this.api = new GridApi(this);
    if (options.rowModelType === 'serverSide') {
      const engine = (this.engine = new ServerEngine());
      this.server = new Server<T>(this, engine);
    } else this.engine = new Engine();
    this.plant();
    this.pivotMode = this.repivot = this.pivots(options.pivotMode === true);
    this.selection = this.server !== null ? new ServerSelection(this) : new Selection(this);
    this.filters = new Filters(this);
    this.engine.onGroup = (n) => this.meetGroup(n);
    this.engine.leafOpen = (row) => (this.details.on && this.kept === null ? this.details.was(this.rows[row]) : undefined);
    this.engine.onLeaf = (row, open) => { if (this.details.on) this.details.take(this.rows[row], open); };
    this.setColumns(false);
    this.setPinnedRows('top');
    this.setPinnedRows('bottom');
    this.view = new View(this, host);
    this.view.paging.configure();
    if (options.rowData && this.server === null) this.setRowData(options.rowData, true);
    this.server?.begin();
    this.view.side.configure(true);
    this.view.columnsChanged();
    this.view.drops.refresh();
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
    // once for the grid without rows, and once for them
    for (const newData of options.rowData ? [false, true] : [false]) this.emit('paginationChanged', { animate: false, newData, newPage: false, newPageSize: false, keepRenderedRows: false });
    this.view.paint();
  }

  // ── trees ────────────────────────────────────────────────────────────────────────────────────

  /** Starts a tree for the rows to come, or ends it. */
  private plant(): void {
    const { treeData, treeDataChildrenField, treeDataParentIdField, getDataPath, getRowId } = this.options;
    const field = (name: string) => { const keys = this.options.suppressFieldDotNotation ? [name] : name.split('.'); return (d: any) => keys.reduce((v, k) => v?.[k], d); };
    const had = this.tree;
    this.tree = null;
    if (this.server !== null) {
      if (treeData && !(this.options.isServerSideGroup && this.options.getServerSideGroupKey)) warnOnce('treeData with rowModelType "serverSide" needs isServerSideGroup and getServerSideGroupKey');
      // it only says that this is a tree: the rows are in their stores
      if (treeData) this.tree = new Tree<T>(this.engine, 'paths', [], () => null, () => undefined);
      return;
    }
    if (treeData && !treeDataChildrenField && !treeDataParentIdField && !getDataPath) warnOnce('treeData needs getDataPath, treeDataChildrenField or treeDataParentIdField');
    else if (treeData && !treeDataChildrenField && treeDataParentIdField && !getRowId) warnOnce('treeDataParentIdField needs getRowId');
    else if (treeData) {
      this.childrenOf = treeDataChildrenField ? field(treeDataChildrenField) : null;
      const parentOf = treeDataParentIdField ? field(treeDataParentIdField) : null;
      this.tree = new Tree<T>(this.engine, treeDataChildrenField ? 'children' : parentOf ? 'parents' : 'paths', this.rows, parentOf ? (n) => parentOf(n.data) : (n) => getDataPath?.(n.data as T), (id) => this.byId.get(id));
    }
    if (had === null && this.tree === null) return;
    this.engine.setTree(this.tree);
    this.replanted = this.regroup = this.staged = true;
  }
  /** Reads the children of a row where these are in its data. */
  private childrenOf: ((d: T) => unknown) | null = null;
  private replanted = false;
  private replant(): void {
    // all rows are loaded once more, as new ones
    const nested = this.childrenOf !== null;
    const data = this.sourceRows().map((r) => this.rows[r].data as T);
    this.selection.reset();
    this.settleEdits();
    this.keepGroups();
    this.kept = null;
    this.plant();
    this.setPivotMode(this.options.pivotMode === true);
    this.makeAutos();
    this.makeSelectionColumn();
    if (this.relayout()) this.emit('displayedColumnsChanged');
    this.view.redraw();
    this.setRowData(nested || this.childrenOf !== null ? this.options.rowData ?? [] : data, false, true);
  }
  private pivots(on: boolean): boolean {
    if (on && this.tree !== null) warnOnce('pivotMode does nothing with treeData');
    return on && this.tree === null;
  }
  /** Rows that came to the head of a group are groups as well, and those that are not there any more are not. */
  private followTree(): void {
    const { tree, engine } = this;
    if (tree === null && engine.switched.length === 0) return;
    const turned = new Set<RowNode<T>>();
    for (const row of engine.switched.splice(0)) {
      const node = this.rows[row];
      if (node === undefined || node.destroyed) continue;
      turned.add(node);
      const head = tree === null ? 0 : engine.headAt(row);
      if (head > 0) this.groupNode(head);
      else if (node.group) {
        if (this.groups[node.tree] === node) this.selection.headChanged(node.tree, node);
        node.group = false;
        node.line = row;
      }
    }
    if (turned.size > 0) this.view?.turned(turned);
    if (tree === null) return;
    tree.moved.clear();
    for (const n in this.groups) if (Number(n) > 0 && engine.isAlive(Number(n))) this.groupNode(Number(n));
  }

  private check(key: string): void {
    const value = (this.options as any)[key];
    if (value === undefined || value === null || value === false) return;
    if (!OPTIONS.has(key) && !QUIET.has(key) && !HANDLERS.has(key)) warnOnce(`grid option "${key}" is not supported yet`);
    else if (key === 'rowModelType' && value !== 'clientSide' && value !== 'serverSide') warnOnce(`rowModelType "${value}" is not supported yet; using clientSide`);
    else if (key === 'domLayout' && value === 'print') warnOnce('domLayout "print" is not supported yet; using normal');
  }

  /** The height of rows that have none of their own. */
  get rowHeight(): number { return this.options.rowHeight ?? this.look.sizes.rowHeight; }
  /** Something that goes by the theme has another size. */
  themeChanged(): void { this.lines.changed(true); this.modelUpdated(); this.view.optionsChanged(); }
  /** Rows got other heights, or with `ask` should be asked for them again. */
  heightsChanged(ask = false): void { this.lines.changed(ask); this.modelUpdated(); }

  setOptions(changes: GridOptions<T>): void {
    const keys = Object.keys(changes) as (keyof GridOptions<T>)[];
    for (const k of keys)
      if (INITIAL.has(k)) {
        warnOnce(`grid option "${k}" can only be set when the grid is created`);
        delete (changes = { ...changes })[k];
      }
    const before = this.options;
    this.options = { ...before, ...changes };
    for (const k of keys) this.check(k);
    const other = (...ks: readonly (keyof GridOptions<T>)[]) => ks.some((k) => k in changes && changes[k] !== before[k]);
    const any = (...ks: (keyof GridOptions<T>)[]) => ks.some((k) => k in changes);
    if (other('treeData')) this.replant();
    if (other('serverSideDatasource')) { this.server?.setSource(this.options.serverSideDatasource); this.modelUpdated(); }
    if (any('columnDefs', 'defaultColDef', 'defaultColGroupDef', 'columnTypes', 'autoGroupColumnDef')) this.setColumns(true, any('columnDefs', 'defaultColDef', 'defaultColGroupDef', 'columnTypes'));
    if (other(...REGROUPING)) this.settleEdits();
    else if (other(...RETOTALLING)) this.settleEdits(this.totalStep);
    else if (other('groupMaintainOrder')) this.settleEdits('sort');
    if (other('excludeChildrenWhenTreeDataFiltering') && this.tree !== null) this.filterChanged([], undefined);
    if (other(...GROUPING)) this.regrouped(other('groupAllowUnbalanced', 'initialGroupOrderComparator'), other('groupDisplayType', 'groupHideOpenParents'), other(...RELINING));
    if (other('groupAggFiltering')) this.filterChanged([], undefined);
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
    if (any('theme') && this.look.use(this.options)) this.themeChanged();
    if (any('rowHeight')) this.lines.changed(true);
    if (other('rowHeight') && this.lines.count > 0) this.modelUpdated();
    if (other('masterDetail')) { this.details.configure(); if (this.tree !== null) this.staged = true; this.modelUpdated(); }
    if (any('accentedSort')) this.sortChanged([]);
    // groups that are there stay open or closed as they are
    if (any('groupDefaultExpanded')) { this.staged = true; this.engine.invalidate(true); this.modelUpdated(); }
    if (any('isExternalFilterPresent', 'doesExternalFilterPass', 'alwaysPassFilter')) this.filterChanged([], 'api');
    if (any('quickFilterText', 'quickFilterParser', 'quickFilterMatcher') || other('includeHiddenColumnsInQuickFilter', 'applyQuickFilterBeforePivotOrAgg')) this.quickFilterChanged(other('includeHiddenColumnsInQuickFilter', 'applyQuickFilterBeforePivotOrAgg'));
    this.pages.configure((k) => other(k));
    if (other('paginationPanels', 'paginationPageSizeSelector', 'paginationAutoPageSize')) this.view.paging.configure();
    if (any('statusBar')) this.view.status.configure();
    if (any('sideBar')) this.view.side.configure();
    if (any('editType')) this.view.editing.stop(undefined, { cancel: true, source: 'api' });
    this.view.optionsChanged(keys.some((k) => !CALM.has(k) && !HANDLERS.has(k)));
  }

  destroy(): void {
    if (this.destroyed) return;
    // the last event is the only synchronous one: afterwards there is nothing left to look at
    this.dispatch(this.delivery('gridPreDestroyed'));
    this.destroyed = true;
    clearTimeout(this.eventTimer);
    clearTimeout(this.asyncTimer);
    cancelAnimationFrame(this.asyncFrame);
    this.server?.destroy();
    this.filters.destroy();
    this.details.destroy();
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

  deliver(): void {
    clearTimeout(this.eventTimer);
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

  modelUpdated(newData = false): void {
    this.server?.check();
    // columns that come with new keys are told about first
    if (this.pivoting && (this.hears('displayedColumnsChanged') || this.hears('modelUpdated'))) this.synced();
    // and so are selected groups that went, or rows that changed what is selected of a group
    else if (this.tree !== null || this.groupColumns.length > 0 && this.selection.any && this.hears('selectionChanged')) this.synced();
    this.lines.changed();
    // a later page may be gone before anyone looks, even if it is back by then
    if (this.pages.page > 0) this.lines.look();
    this.emit('modelUpdated', { newData, newPage: false, animate: false, keepRenderedRows: true });
    this.emit('paginationChanged', { animate: false, newData, newPage: false, newPageSize: false, keepRenderedRows: true });
    this.view.schedule();
  }

  // ── nodes ────────────────────────────────────────────────────────────────────────────────────

  node(id: string): RowNode<T> | undefined { if (this.server !== null) return this.server.byId.get(id); return this.byId.get(id) ?? (String(id).startsWith('detail_') ? this.byId.get(id.slice('detail_'.length))?.detailNode : undefined); }
  get rowCount(): number { return this.server !== null ? this.engine.rowCount : this.byId.size === 0 ? 0 : this.engine.rowCount; }
  /** The same without making one for a group nobody asked about yet. */
  made(line: number): RowNode<T> | undefined { return isDetail(line) ? this.rows[line - detailOf(0)]?.detailNode : line >= 0 ? this.rows[line] : isFoot(line) ? this.feet[nodeOf(line)] : this.groups[-1 - line]; }
  everyNode(): RowNode<T>[] { return [...this.sourceRows().flatMap((r) => { const n = this.rows[r]; return n.detailNode ? [n, n.detailNode] : [n]; }), ...this.groups, ...this.feet, ...this.pinnedRows.top, ...this.pinnedRows.bottom].filter(Boolean); }
  nodeAt(line: number): RowNode<T> { return isDetail(line) ? this.rows[line - detailOf(0)].detailNode! : line >= 0 ? this.rows[line] : isFoot(line) ? this.footNode(nodeOf(line)) : this.groupNode(-1 - line); }
  footNode(node: number): RowNode<T> {
    const of = this.groupNode(node);
    const foot = (this.feet[node] ??= new RowNode<T>(this, `rowGroupFooter_${of.id}`, undefined, footOf(node), true));
    foot.data = of.data;
    return foot;
  }

  groupNode(node: number): RowNode<T> {
    if (this.server !== null && node > 0) return this.rows[node - 1];
    const known = this.groups[node];
    const place = this.tree !== null && node > 0 ? this.engine.placeAt(node) as Place | null : null;
    if (place !== null && place.filled && this.engine.isAlive(node) && this.engine.nodeAt(place) === node) {
      // the row whose place it is, if there is one, is the group
      const own = place.row >= 0 ? this.rows[place.row] : undefined;
      if (own !== undefined) {
        const from = own.group ? own.tree : node;
        own.line = -1 - node;
        own.group = true;
        if (known === own) return own;
        this.headChanged(node, known);
        // what was said of the row goes along with it
        this.selection.headMoved(own, from, node);
        return (this.groups[node] = own);
      }
      if (known && known.row >= 0) { this.headChanged(node, known); delete this.groups[node]; } else if (known) return known;
    } else if (known) return known;
    return (this.groups[node] = new RowNode<T>(this, this.groupId(node), undefined, -1 - node, true));
  }

  /** A group has another row at its head, or none. */
  private headChanged(node: number, was: RowNode<T> | undefined): void {
    if (was) this.selection.headChanged(node, was);
    if (this.groups[node]?.bare) this.groups[node].destroyed = true;
    if (this.feet[node]) this.feet[node].destroyed = true;
    delete this.feet[node];
  }

  private groupId(node: number): string {
    if (node === 0) return this.server !== null ? undefined as unknown as string : 'ROOT_NODE_ID';
    const path: string[] = [];
    if (this.tree !== null) {
      for (let at = node; at !== 0; at = this.engine.parentOf(at)) path.unshift(`${this.engine.levelOf(at)}-${this.engine.keyOfNode(at)}`);
      return `row-group-${path.join('-')}`;
    }
    for (let at = node; at !== 0; at = this.engine.parentOf(at)) path.unshift(`${this.groupColumns[this.engine.levelOf(at)].colId}-${this.engine.keyOfNode(at)}`);
    return `row-group-${path.join('-')}`;
  }

  /** Groups of the last grouping by id. Those the next one has too go on as they are. */
  private kept: Map<string, { node: RowNode<T>; open: boolean }> | null = null;

  private keepGroups(): void {
    if (this.kept !== null || this.tree !== null) return;
    this.keep();
  }
  private keep(): void {
    const { engine } = this;
    this.kept = new Map();
    for (let n = 1; n < engine.nodeCount; n++) if (engine.isAlive(n) && !engine.isBucket(n)) { const node = this.groupNode(n); this.kept.set(engine.placeAt(n)?.name ?? node.id, { node, open: engine.isOpen(n, true) }); }
  }

  /** A group is new to the engine. */
  private meetGroup(n: number): boolean | undefined {
    if (this.kept === null) return this.opensAtFirst(n);
    const id = this.engine.placeAt(n)?.name ?? this.groupId(n);
    const was = this.kept.get(id);
    if (!was) return this.opensAtFirst(n);
    this.kept.delete(id);
    this.selection.regrouped(was.node.tree, n);
    was.node.line = -1 - n;
    this.groups[n] = was.node;
    return was.open;
  }

  private opensAtFirst(n: number): boolean | undefined {
    const { isGroupOpenByDefault, context } = this.options;
    if (!isGroupOpenByDefault) return undefined;
    const rowNode = this.groupNode(n);
    const rowGroupColumn = this.levels[this.engine.levelOf(n)];
    return isGroupOpenByDefault({ api: this.api, context, rowNode, rowGroupColumn, level: this.engine.depthOf(n), field: rowGroupColumn?.colDef.field ?? null, key: this.engine.keyOfNode(n) }) === true;
  }

  /** Lets go of groups that ended with the last flush. */
  private dropGroups(): void {
    const { gone } = this.engine;
    for (const n of gone) {
      if (this.groups[n]?.bare) this.groups[n].destroyed = true;
      delete this.groups[n];
      if (this.feet[n]) this.feet[n].destroyed = true;
      delete this.feet[n];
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
    if (this.server !== null) return node === 0 ? this.server.root.loaded().map((n) => n.line) : [];
    const e = this.synced();
    let groups = e.isLowest(node) ? [] : e.groupsIn(node).map((n) => -1 - n);
    if (!e.ahead) {
      if (!e.isLowest(node) && !e.loose) return groups;
      if (!e.loose && !e.filters) return e.rowsOf(node);
    }
    if (this.rowsIn.at !== this.flushes) {
      const by = new Map<number, number[]>();
      for (const row of this.sourceRows()) {
        // the head of a group is that group, and some rows are nowhere
        if (this.tree !== null && this.tree.at(row)?.filled !== false) continue;
        const home = e.ahead ? e.homeSoon(row) : e.homeOf(row);
        const rows = by.get(home);
        if (rows) rows.push(row);
        else by.set(home, [row]);
      }
      this.rowsIn = { at: this.flushes, by };
    }
    // groups that lost their rows are still there then
    if (e.ahead) groups = groups.filter((line) => this.membersOf(-1 - line).length > 0);
    const rows = this.rowsIn.by.get(node) ?? [];
    if (this.tree !== null && rows.length > 0 && groups.length > 0) {
      const rank = (line: number) => (line >= 0 ? e.orderOf(line) : e.placeAt(-1 - line)!.rank);
      return [...rows, ...groups].sort((a, b) => rank(a) - rank(b));
    }
    return groups.length === 0 ? rows : [...rows, ...groups];
  }
  /** The same without what the filters hide. */
  passing(node: number): number[] {
    const e = this.synced();
    if (e.ahead) return this.membersOf(node).filter((line) => (line < 0 ? this.passing(-1 - line).length > 0 : e.lets(line)));
    if (!e.loose && e.isLowest(node)) return e.rowsOf(node);
    return this.membersOf(node).filter((line) => (line < 0 ? e.sizeOf(-1 - line) > 0 : e.leafOf(line) >= 0));
  }
  /** What a group's total is made of: the rows and groups right in it, or all rows below. */
  addends(node: RowNode<T>, column: Column<T> | null, deep: boolean): RowNode<T>[] {
    if (!node.group) return [];
    const e = this.synced();
    const all = !this.pivotMode && (this.filtersGroups || this.options.suppressAggFilteredOnly === true);
    const at = this.pivoting && column !== null && column.pivotKeys !== null && column.total === '' ? column.at : -1;
    const within = (n: number): number[] => (all ? this.membersOf(n) : this.passing(n)).flatMap((line) => (line < 0 ? (deep ? within(-1 - line) : [line]) : at < 0 || e.isUnder(line, at) ? [line] : []));
    return within(node.tree).map((line) => this.nodeAt(line));
  }
  private rowsIn: { at: number; by: Map<number, number[]> } = { at: -1, by: new Map() };

  /** A group by its row id, which spells out the keys on the way to it. */
  groupById(id: string): RowNode<T> | undefined {
    if (String(id).startsWith('rowGroupFooter_')) {
      const of = id.slice('rowGroupFooter_'.length);
      const n = of === 'ROOT_NODE_ID' ? 0 : this.groupById(of)?.tree;
      return n !== undefined && this.synced().footAt(n) !== 0 ? this.footNode(n) : undefined;
    }
    if (this.tree !== null) {
      const own = this.byId.get(id);
      if (own) { this.synced(); return own.group ? own : undefined; }
      if (!String(id).startsWith('row-group-')) return undefined;
      const e = this.synced();
      for (let n = 1; n < e.nodeCount; n++) if (e.isAlive(n) && !e.isBucket(n) && e.ownerOf(n) < 0 && this.groupNode(n).id === id) return this.groupNode(n);
      return undefined;
    }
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
    for (const n of this.rows) if (n !== undefined && !n.destroyed) out.push(n.row);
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
    this.tree?.rowIn(line);
    this.selection.rowAdded(node);
    this.filters?.rowIn(node);
    if (this.details.on) this.details.rowIn(node, true);
    return node;
  }

  private dropRow(node: RowNode<T>): void {
    this.selection.rowDropped(node);
    this.filters.rowOut(node);
    this.details.rowOut(node);
    this.tree?.rowOut(node.row);
    this.engine.removeRow(node.row);
    if (this.byId.get(node.id) === node) this.byId.delete(node.id);
    this.byData?.delete(node.data as T);
    node.destroyed = true;
    this.view?.editing.leave();
  }

  private replace(node: RowNode<T>, data: T): void {
    if (this.byData !== null) { this.byData.delete(node.data as T); this.byData.set(data, node); }
    node.data = data;
    this.tree?.rowIn(node.row);
    this.engine.touchRow(node.row);
    this.filters.rowIn(node);
    if (this.details.on) this.details.rowIn(node);
    this.selection.rowChanged(node);
  }

  /** Rows with the ids of ones that were there go on as those. */
  private pinsGrand(where: 'top' | 'bottom'): boolean { return this.options.grandTotalRow === (where === 'top' ? 'pinnedTop' : 'pinnedBottom'); }
  /** The totals of all rows are only there with rows to go with them. */
  private followGrand(): void {
    for (const where of ['top', 'bottom'] as const) if (this.pinnedRows[where].some((n) => n.group) !== (this.pinsGrand(where) && this.engine.hasGrand) || (this.server !== null && this.pinnedRows[where].some((n) => n.group && n.data !== this.server!.total))) this.setPinnedRows(where);
  }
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
    if (this.pinsGrand(where) && this.engine.hasGrand) {
      const id = `${where[0]}-${where}-rowGroupFooter_ROOT_NODE_ID`;
      const node = before.get(id) ?? new PinnedNode<T>(this, id, this.server?.total, where, footOf(0));
      if (this.server !== null && node.data !== this.server.total) { node.data = this.server.total; node.version++; }
      node.at = next.size;
      next.set(id, node);
    }
    for (const n of before.values()) if (next.get(n.id) !== n) n.destroyed = true;
    this.pinnedRows[where] = [...next.values()];
    this.view?.editing.leave();
    this.view?.schedule();
  }

  // ── data ─────────────────────────────────────────────────────────────────────────────────────

  setRowData(data: T[], first = false, anew = false): void {
    const { engine, options } = this;
    if (!Array.isArray(data)) { console.error('gridstart: rowData must be an array'); return; }
    if (options.getRowId && !anew && !options.resetRowDataOnUpdate && this.byId.size > 0) {
      this.settleGroups();
      this.settleEdits();
      if (this.tree?.form === 'children') data = this.tree.flatten(data, this.childrenOf!);
      // the same objects in the same order are no news
      if (!this.diffRowData(data) && this.childrenOf === null) return;
      if (this.tree?.form === 'children') this.tree.renew(this.sourceRows());
    } else {
      // these events still tell the places the rows had
      this.selection.reset();
      this.settleEdits();
      for (const r of this.sourceRows()) this.dropRow(this.rows[r]);
      this.rows.length = 0;
      this.byId.clear();
      this.byData = null;
      this.nextId = this.nextOrder = 0;
      this.plant();
      if (this.tree?.form === 'children') data = this.tree.flatten(data, this.childrenOf!);
      engine.reserve(Math.max(0, data.length - engine.vacant));
      this.source = data.map((d) => this.addRow(d, this.nextOrder++).row);
      engine.invalidate();
      // the groups of other rows are other groups, open or closed as they come
      if (!first && this.grouped) {
        this.groups.forEach((g, n) => { if (n > 0 && g.bare) g.destroyed = true; });
        this.feet.forEach((g, n) => { if (n > 0) g.destroyed = true; });
        this.regroup = this.staged = true;
      }
      // rows without ids are all new ones, so there is no place to stay at
      if (!first && !options.suppressScrollOnNewData) this.view.scrollToTop();
    }
    this.infer();
    if (this.tree !== null && !first) this.selection.whenSettled(() => this.synced());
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
      const order = engine.orderOf(n.row);
      if (tail || order < last) inOrder = false;
      last = order;
    }
    const renumber = !inOrder && !this.options.suppressMaintainUnsortedOrder;
    if (renumber) this.nextOrder = 0;
    for (const n of nodes) {
      if (!(n instanceof RowNode)) { this.addRow(n, this.nextOrder++); changed = true; }
      else if (renumber) { engine.setOrder(n.row, this.nextOrder++); changed = true; }
    }
    if (renumber) this.tree?.reordered();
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
    // rows with paths go below the one that shows right above that line, wherever it is in the data
    const line = this.tree?.form === 'paths' && tx.addIndex != null && tx.addIndex > 0 && tx.add?.length ? this.api.getDisplayedRowAtIndex(Math.ceil(tx.addIndex) - 1) : undefined;
    const above = line?.detail ? undefined : line;
    const res: RowNodeTransaction<T> = { add: [], remove: [], update: [] };
    if (this.tree?.form === 'children') { warnOnce('transactions cannot be used with treeDataChildrenField; set rowData instead'); return res; }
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
      let at = tx.addIndex;
      if (at != null && at >= 0 && at < engine.rowCount) {
        at = Math.ceil(at);
        if (above !== undefined && !above.footer && above.row >= 0 && !above.destroyed) at = this.sourceRows().indexOf(above.row) + 1;
      } else at = null;
      if (at !== null && at < engine.rowCount) this.addAt(add, at, res.add);
      else
        for (const d of add) {
          const node = this.addRow(d, this.nextOrder++);
          this.source?.push(node.row);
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
      this.tree?.reordered();
      for (const [i, d] of add.entries()) out.push(this.addRow(d, index + i));
    }
    this.source = null;
  }

  /** Puts rows right above or below another one in the data, or at its end. `also` is what else is to change along with that, and says whether it did. */
  moveRows(nodes: RowNode<T>[], target: RowNode<T> | null, above: boolean, also?: () => boolean): void {
    const { engine } = this;
    const rows = this.sourceRows();
    const own = new Set(nodes.map((n) => n.row));
    if (own.size === 0) return;
    const found = target === null ? -1 : rows.indexOf(target.row);
    const at = found < 0 ? rows.length : found + Number(!above);
    let from = at;
    while (from > 0 && own.has(rows[from - 1])) from--;
    let to = at;
    while (to < rows.length && own.has(rows[to])) to++;
    const stay = to - from === own.size && [...own].every((r, i) => rows[from + i] === r);
    if (stay && !also) return;
    const { focus } = this.view;
    const { cell } = focus;
    const held = cell !== null && cell.rowPinned === null ? this.api.getDisplayedRowAtIndex(cell.rowIndex) ?? null : null;
    const drawn = held !== null && this.view.cellAt(held, cell!.column) !== undefined ? held : null;
    if (!(also?.() ?? false) && stay) return;
    if (stay) { this.modelUpdated(); focus.ride(drawn, this.groupColumns.length > 0); return; }
    const next = [...rows.slice(0, from).filter((r) => !own.has(r)), ...own, ...rows.slice(to).filter((r) => !own.has(r))];
    const lo = from === 0 ? null : engine.orderOf(rows[from - 1]);
    const hi = to === rows.length ? null : engine.orderOf(rows[to]);
    const step = lo === null ? 1 : hi === null ? 1 : (hi - lo) / (own.size + 1);
    const first = lo ?? (hi ?? 0) - own.size - 1;
    if (step > Math.max(1, Math.abs(first), Math.abs(hi ?? 0)) * 1e-12) {
      [...own].forEach((r, i) => engine.setOrder(r, first + step * (i + 1)));
      if (hi === null) this.nextOrder = Math.max(this.nextOrder, first + own.size + 1);
    } else {
      next.forEach((r, i) => engine.setOrder(r, i));
      this.nextOrder = next.length;
    }
    this.tree?.reordered();
    this.source = next;
    this.modelUpdated();
    focus.ride(drawn, this.groupColumns.length > 0);
  }

  /** A group whose rows all went and came back in the next change is another one, so changes cannot be looked at as one. */
  private settleGroups(): void { if (this.grouped && this.engine.pending) this.synced(); }

  transact(tx: RowDataTransaction<T>): RowNodeTransaction<T> {
    this.settleGroups();
    const res = this.apply(tx);
    this.arrived();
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
    this.arrived();
    this.emit('rowDataUpdated');
    this.selection.settle();
    this.modelUpdated();
    this.emit('asyncTransactionsFlushed', { results });
    if (jobs.some((j) => j.done))
      setTimeout(() => jobs.forEach(({ done }, i) => { try { done?.(results[i]); } catch (err) { reportError(err); } }), 0);
  }

  private settleSort(): void { if (this.resortLater) { this.resortLater = false; this.resort = true; } }
  private arrived(): void {
    this.settleSort();
    this.engine.arrive();
    // what is a group and what is not is known right away
    if (this.tree !== null) this.selection.whenSettled(() => this.synced());
  }
  /** Edits made in place wait until now to be sorted, or filtered as well, or even grouped. */
  private settleEdits(how: Settling = 'group'): void {
    this.settleSort();
    this.engine.settle(how);
  }

  editRow(node: RowNode<T>, data: T): void {
    if (node.detail) node = node.parent!;
    if (node.bare || node.destroyed) return;
    if (node instanceof PinnedNode) { node.data = data; this.editInPlace(node); return; }
    if (this.byData !== null) { this.byData.delete(node.data as T); this.byData.set(data, node); }
    node.data = data;
    this.editInPlace(node);
    this.details.touch(node);
    this.selection.edited(node);
  }

  editCell(node: RowNode<T>, key: ColKey<T>, newValue: any, source?: string): boolean {
    let column = this.column(key);
    // a detail has the data of its master
    if (node.detail) node = node.parent!;
    if (!column || node.destroyed) return false;
    // a row at the head of a group has its total when that is shared out, and its own values otherwise
    const total = node.group && (node.bare || column.sharesOut);
    if (!total) column = column.valueColumn ?? column;
    else if (!this.options.readOnlyEdit) {
      if (!column.sharesOut) return false;
      // with nothing said about how to share, this takes a group that can be edited
      const { groupRowEditable, groupRowValueSetter } = column.colDef;
      if (groupRowValueSetter == null && typeof groupRowEditable === 'function' && !column.isCellEditable(node)) return false;
    }
    const { editing } = this.view;
    const taken = editing.committing || this.options.readOnlyEdit ? undefined : editing.take(node, column, newValue, source);
    if (taken !== undefined) return taken;
    if (!editing.committing && !this.options.readOnlyEdit && editing.has({ node, col: column })) source ??= 'edit';
    const oldValue = total ? (this.options.readOnlyEdit ? column.value(node) : node.aggData?.[column.colId]) : column.dataValue(node);
    // whoever keeps the data hears of every edit, also of those that change nothing
    if (!this.options.readOnlyEdit && !column.takes(node, newValue)) return false;
    const about = { node, data: node.data, rowIndex: editing.indexOf(node), rowPinned: node.rowPinned, column, colDef: column.colDef, oldValue, newValue, source };
    if (this.options.readOnlyEdit) { this.emit('cellEditRequest', { ...about, value: newValue }); return false; }
    if (total) { if (!this.shareOut(node, column, newValue, oldValue, source)) return false; } else {
      if (!column.write(node, newValue)) return false;
      this.editInPlace(node);
    }
    const value = total ? (newValue === undefined ? oldValue : newValue) : column.dataValue(node);
    const extra = { ...about, newValue: value, newRawValue: newValue, value };
    const own = column.colDef.onCellValueChanged;
    if (own) setTimeout(() => own(this.event('cellValueChanged', extra)), 0);
    this.emit('cellValueChanged', extra);
    if (node.rowPinned === null && !total) this.selection.edited(node);
    if (this.options.refreshAfterGroupEdit && source !== 'rowDrag' && node.row >= 0 && node.rowPinned === null && this.groupColumns.includes(column)) { this.refile([node]); this.modelUpdated(); }
    return true;
  }

  /** A new total for a group is an edit of what is in it. */
  private shareOut(node: RowNode<T>, column: Column<T>, newValue: any, oldValue: any, eventSource: string | undefined): boolean {
    return this.hold(() => follow(planFor(column), {
      ...column.params(node), node, column, oldValue, newValue, eventSource, valueChanged: oldValue !== newValue, aggregatedChildren: this.addends(node, column, false),
    }));
  }

  /** While edits that belong together go on, groups keep the totals they had before. */
  hold<R>(work: () => R): R {
    if (this.held === 0) this.synced();
    this.held++;
    try { return work(); } finally { this.held--; }
  }
  private held = 0;
  /** The keys of the groups that a row belongs in, null for a value that is missing. */
  groupWay(node: RowNode<T>): (string | null)[] {
    const way = this.levels.map((c) => c.key(c.dataValue(node), node) || null);
    return this.unbalanced ? way.filter((k) => k !== null) : way;
  }
  /** Brings the totals up to date in the middle of such edits. */
  recount(): void {
    const { held } = this;
    this.held = 0;
    try { this.synced(); } finally { this.held = held; }
  }

  /** Where a row, or what stands in for one, is in the tree. The root is nowhere. */
  placeOf(node: RowNode<T>): Place | null { return this.tree === null || node.tree === 0 ? null : node.row >= 0 ? this.tree.at(node.row) : this.engine.placeAt(node.tree) as Place | null; }
  /** Rows go to the groups that their values say by now. */
  refile(nodes: RowNode<T>[]): void { for (const n of nodes) this.engine.touchRow(n.row); }
  private editInPlace(node: RowNode<T>): void {
    if (node instanceof PinnedNode) { node.version++; this.view.schedule(); return; }
    this.filters.rowIn(node);
    // while this row is still being filed, it goes where its new values say
    this.engine.touchRow(node.row, true);
    this.view.schedule();
  }

  /** The row's place may have changed, but that can wait until the grid next sorts. */
  park(line: number): void { this.engine.park(line); }

  refresh(step = 'everything'): void {
    // the last step, which only lists the rows again as they are
    if (step !== 'map') {
      this.settleEdits(step === 'aggregate' || step === 'filter_aggregates' ? this.totalStep : step === 'pivot' ? (this.pivoting ? step : this.totalStep) : step === 'sort' || step === 'filter' ? step : 'group');
      this.engine.invalidate(step === 'everything' || step === 'group');
    }
    this.modelUpdated();
  }

  // ── columns ──────────────────────────────────────────────────────────────────────────────────

  byColId(id: string): Column<T> | null {
    return this.autoColumns.find((c) => c.colId === id) ?? (id === SELECTION_COLUMN ? this.selectionColumn : null) ?? this.columns.find((c) => c.colId === id) ?? this.result?.byId.get(id) ?? null;
  }

  /** A column by id, by field when no id matches, or by its definition. */
  column(key: ColKey<T>): Column<T> | null {
    if (key instanceof Column) return key;
    const all = [...this.autoColumns, ...this.columns];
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
      if (c.auto ? this.tucked(c) : totals ? c.aggFunc === null : c.hide) continue;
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
    const own = pivoting ? this.resultColumns : this.columns;
    const autos = this.places[pivoting ? 'made' : 'defined'];
    const out: Column<T>[] = [];
    let k = 0;
    for (let i = 0; i <= own.length; i++) {
      while (k < autos.length && (autos[k].at <= i || i === own.length)) out.push(autos[k++].col);
      if (i < own.length) out.push(own[i]);
    }
    if (selectionColumn) out.unshift(selectionColumn);
    return out;
  }
  /** The defined columns with the grid's own between them, also while others made from the data are on display. */
  placed(): Column<T>[] {
    if (!this.pivoting) return this.ordered();
    const out = this.columns.slice();
    for (const { col, at } of [...this.places.defined].reverse()) out.splice(at, 0, col);
    return this.selectionColumn ? [this.selectionColumn, ...out] : out;
  }
  /** The defined columns in the order of their definitions. */
  get definedOrder(): Column<T>[] { return this.columns.slice().sort((a, b) => a.nth - b.nth); }
  /** Puts the defined columns in this order. */
  reorder(next: Column<T>[], source: string): void {
    if (this.pivoting) { this.columns = next; return; }
    const own = this.ordered().filter((c) => !c.service);
    const order = this.ordered().map((c) => (c.service ? c : next[own.indexOf(c)]));
    if (!this.mayOrder(order) || !this.setOrder(order)) return;
    this.relayout();
    this.emit('displayedColumnsChanged', { source });
    const columns = order.filter((c) => !c.service && own.indexOf(c) !== next.indexOf(c));
    this.emit('columnMoved', { columns, column: columns.length === 1 ? columns[0] : null, toIndex: order.indexOf(columns[0]), finished: true, source });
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
    const rest: Column<T>[] = [];
    const autos: { col: Column<T>; at: number }[] = [];
    for (const c of next) if (c.auto) autos.push({ col: c, at: rest.length }); else if (!c.service) rest.push(c);
    if (autos.length > 0) this.places[pivoting ? 'made' : 'defined'] = autos;
    if (pivoting) this.pivotResult!.columns = rest;
    else this.columns = rest;
    return true;
  }
  /** The columns the grid makes for itself. */
  get serviceColumns(): Column<T>[] {
    return [...(this.selectionColumn ? [this.selectionColumn] : []), ...this.autoColumns];
  }
  get displayedColumns(): Column<T>[] { const { left, centre, right } = this.arranged(); return [...left, ...centre, ...right]; }

  /** Whether there are totals of groups or of all rows. */
  get aggregating(): boolean { return this.rooted || this.grouped; }
  /** Whether there are totals of all rows. */
  get rooted(): boolean { return this.pivotMode || !!this.options.grandTotalRow || this.options.alwaysAggregateAtRootLevel === true; }
  /** Whether columns made from the data stand in for the defined ones. */
  /** Until a server says what the pivot result has, there is none. */
  get pivoting(): boolean { return this.pivotMode && this.pivotColumns.length > 0 && (this.server === null || this.server.fields !== null); }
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

  private setColumns(update: boolean, rows = true): void {
    const before = this.columnStates();
    const old = this.columns;
    ({ columns: this.columns, groups: this.columnGroups } = buildColumns(this, this.options.columnDefs ?? [], this.columns, this.columnGroups));
    this.columns = lockedInPlace(this.columns);
    this.placeAutos('defined', this.options.maintainColumnOrder ? (at) => this.autoPlace(old, at, this.columns) : () => 0);
    if (this.inferred) for (const c of this.columns) if (c.dataType === null) c.infer(this.byId.values());
    this.makeSelectionColumn(true);
    const refiltered = this.filters.redefine((id) => this.known(id));
    this.filters.quick.forget();
    this.setGroupColumns(this.groupOrder());
    this.makeAutos(true);
    this.setPivotColumns(this.pivotOrder());
    this.followValues();
    this.redefine = this.staged = true;
    if (!update) return;
    this.view.editing.leave();
    if (rows) this.settleEdits('filter');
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

  /** Groups are to show in another way. */
  private regrouped(afresh: boolean, columns: boolean, lines: boolean): void {
    if (afresh) { this.keepGroups(); this.regroup = true; }
    this.staged = true;
    this.engine.invalidate(columns);
    this.view.editing.leave();
    this.makeAutos();
    this.makeSelectionColumn();
    if (this.relayout()) this.emit('displayedColumnsChanged');
    this.view.redraw();
    if (lines) this.modelUpdated();
    else this.synced();
  }

  /** Whether the group column sorts through the columns it stands for, rather than with a comparator of its own. */
  get coupled(): boolean { return this.tree === null && !this.options.autoGroupColumnDef?.comparator; }

  private autoDef(by: Column<T> | null): ColDef<T> {
    const def = { headerName: by === null ? this.say('group', 'Group') : by.name, ...tipsOf(by?.colDef), ...mergeDef(this, this.options.autoGroupColumnDef ?? {}), showRowGroup: by === null ? true : by.colId };
    if (this.coupled) delete def.initialSort;
    return def;
  }

  /** Has the group columns that the groups and the options ask for. True if there are other ones now. */
  private makeAutos(redefine = false): boolean {
    const had = this.autoColumns;
    const wanted: (Column<T> | null)[] = !this.grouped || this.groupRows || this.ownShow ? [] : this.multiColumn ? this.groupColumns : [null];
    const next = wanted.map((by) => {
      const id = by === null ? AUTO_COLUMN : `${AUTO_COLUMN}-${by.colId}`;
      const known = had.find((c) => c.colId === id);
      if (known && redefine) known.redefine(null, this.autoDef(by));
      return known ?? new Column(this, id, null, this.autoDef(by));
    });
    if (next.length === had.length && next.every((c, i) => c === had[i])) return false;
    this.autoColumns = next;
    // those that stay share out the places they had, and new ones go next to the one before them
    for (const which of ['defined', 'made'] as const) {
      const at = this.places[which].filter(({ col }) => next.includes(col)).map((p) => p.at);
      const stay = next.filter((c) => had.includes(c));
      const list = stay.map((col, i) => ({ col, at: at[i] ?? 0 }));
      next.forEach((col, i) => {
        if (stay.includes(col)) return;
        const k = i === 0 ? 0 : list.findIndex((p) => p.col === next[i - 1]) + 1;
        list.splice(k, 0, { col, at: list[i === 0 ? 0 : k - 1]?.at ?? 0 });
      });
      this.places[which] = list;
    }
    return true;
  }
  private placeAutos(which: 'defined' | 'made', to: (at: number) => number): void {
    this.places[which] = this.places[which].map(({ col, at }) => ({ col, at: to(at) })).sort((a, b) => a.at - b.at);
  }

  /** How many levels have an open group, for columns that wait for one. */
  private opened = 0;
  tucked(c: Column<T>): boolean {
    return c.auto && this.options.groupHideColumnsUntilExpanded === true && this.multiColumn && this.autoColumns.indexOf(c) > this.opened;
  }
  /** True if that changes which columns there are to see. */
  private followOpened(): boolean {
    const was = this.opened;
    this.opened = 0;
    if (!this.options.groupHideColumnsUntilExpanded || !this.multiColumn) return false;
    const e = this.engine;
    // parents come before what is in them
    const open = new Uint8Array(e.nodeCount).fill(1, 0, 1);
    for (let n = 1; n < e.nodeCount; n++) {
      if (!e.isAlive(n) || !e.isOpen(n) || e.isBucket(n) || open[e.parentOf(n)] === 0) continue;
      open[n] = 1;
      this.opened = Math.max(this.opened, e.depthOf(n) + 1);
    }
    this.opened = Math.min(this.opened, this.groupColumns.length - 1);
    return was !== this.opened;
  }

  /**
   * The group that a line names in a column: its own, or one it is in whose own row is hidden or that is to be
   * named again. Only a `whole` one has a sign to open or close it and a count.
   */
  shownIn(node: RowNode<T>, c: Column<T>): { node: RowNode<T>; whole: boolean } | null {
    if (!c.showsGroups) return null;
    if ((node.group || node.footer) && node.tree === 0) return node.footer && c === this.showing[0] ? { node, whole: true } : null;
    if (node.group && (this.tree !== null || c.shows(node.rowGroupColumn))) return { node, whole: true };
    const { groupHideOpenParents: hide, showOpenedGroup: repeat } = this.options;
    const again = repeat && this.tree === null;
    if ((!hide && !again) || node.rowPinned !== null) return null;
    const e = this.synced();
    for (let at = node.parent; at !== null && at.tree !== 0; at = at.parent) {
      if (this.tree === null && !c.shows(at.rowGroupColumn)) continue;
      if (hide && !node.footer && e.isFirstIn(at.tree, node.line)) return { node: at, whole: true };
      return again ? { node: at, whole: false } : null;
    }
    return null;
  }
  /** The group whose value a group column has in a row, unless the row has one of its own there. */
  groupIn(node: RowNode<T>, c: Column<T>): { node: RowNode<T>; whole: boolean } | null {
    const shown = this.shownIn(node, c);
    return shown !== null && (node.group || shown.whole || !c.ownValues) ? shown : null;
  }
  /** What a group is called where groups are shown. */
  labelOf(node: RowNode<T>): string { return this.nameOf(node) ?? String(node.groupValue ?? ''); }
  /** That where it is not just the group's value. */
  nameOf(node: RowNode<T>): string | null {
    if (this.tree !== null && node.tree !== 0) {
      const c = this.showing[0];
      const value = c === undefined ? node.key : c.treeValue(node);
      return c?.formatted(value, node) ?? (value == null ? '' : String(value));
    }
    const by = node.rowGroupColumn;
    if (by === null) return null;
    const text = by.formatted(node.groupValue, node);
    return !text && node.key === '' ? this.say('blanks', '(Blanks)') : text;
  }
  /** That, or for a total row what it is the total of. */
  titleOf(node: RowNode<T>): string {
    if (!node.footer) return this.labelOf(node);
    // that of a tree has the value as it is
    const value = this.tree !== null && node.tree !== 0 && this.showing.length > 0 ? this.showing[0].treeValue(node) : undefined;
    return `${this.say('footerTotal', 'Total')} ${value === undefined ? this.labelOf(node) : value ?? ''}`;
  }

  /** Whether a row is one renderer's to draw across all columns. */
  isFullWidth(node: RowNode<T>): boolean {
    if (node.detail || (node.stub && this.options.suppressServerSideFullWidthLoadingRow !== true)) return true;
    if (node.group && !node.footer && node.rowPinned === null && this.groupRows) return true;
    const { isFullWidthRow, context } = this.options;
    return isFullWidthRow !== undefined && isFullWidthRow({ rowNode: node, api: this.api, context }) === true;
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
    return new Map([...this.columns, ...this.autoColumns, ...(this.selectionColumn ? [this.selectionColumn] : []), ...(this.pivotResult?.columns ?? [])].map((c) => [c, c.state()]));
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
    if (!same) this.keepGroups();
    this.groupColumns = cols;
    for (const c of this.columns) {
      const i = cols.indexOf(c);
      c.rowGroup = i >= 0;
      c.rowGroupIndex = i >= 0 ? i : null;
    }
    if (!same) this.regroup = this.staged = true;
    this.makeAutos();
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

  pivotBy(cols: Column<T>[], source = 'api', only?: Column<T>[]): void {
    const before = this.pivotColumns;
    if (!this.setPivotColumns(cols)) return;
    const changed = only ?? [...before, ...cols].filter((c) => before.indexOf(c) !== cols.indexOf(c)).filter((c, i, all) => all.indexOf(c) === i);
    this.settleEdits('filter');
    this.relayout();
    this.emit('displayedColumnsChanged', { source });
    this.emit('columnPivotChanged', { columns: changed, column: changed.length === 1 ? changed[0] : null, source });
    // what the filters apply to, rows or totals, goes by the pivot
    if (this.anyFilter()) this.emit('filterChanged', { columns: [] });
    this.modelUpdated();
  }

  sortPivot(c: Column<T>, way: SortDirection, source: string): void {
    if ((c.pivotSort === undefined ? 'asc' : c.pivotSort) === way) return;
    c.pivotSort = way;
    if (!c.pivot) return;
    this.reorderPivot = this.redefine = this.staged = true;
    this.relayout();
    this.emit('displayedColumnsChanged', { source });
    this.emit('columnPivotChanged', { columns: [c], column: c, source });
    this.modelUpdated();
  }

  /** As people switch it, which takes the columns to pivot by along and brings them back. */
  switchPivot(on: boolean): void {
    if (!on && this.pivotColumns.length > 0) { this.heldPivots = this.pivotColumns; this.pivotBy([], 'toolPanelUi'); }
    this.api.setGridOption('pivotMode', on);
    if (on && this.pivotColumns.length === 0) this.pivotBy(this.heldPivots.filter((c) => this.columns.includes(c)), 'toolPanelUi');
  }

  private setPivotMode(on: boolean): void {
    on = this.pivots(on);
    if (on === this.pivotMode) return;
    this.settleEdits();
    this.engine.invalidate(true);
    if (this.options.groupAllowUnbalanced) { this.keepGroups(); this.regroup = true; }
    this.pivotMode = on;
    this.makeAutos();
    this.repivots();
    this.relayout();
    this.emit('displayedColumnsChanged', { source: 'api' });
    this.emit('columnPivotModeChanged');
    this.totalsMoved();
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

  /** Whether it is one of the columns that the rows are to stay grouped by. */
  lockedGroup(c: Column<T>): boolean {
    const { groupLockGroupColumns: n = 0 } = this.options;
    const at = this.groupColumns.indexOf(c);
    return at >= 0 && (n < 0 || at < n);
  }

  /** With `only` columns stay as visible as they are, and only those are told of. */
  groupBy(cols: Column<T>[], source = 'api', only?: Column<T>[]): void {
    if (this.regroup) this.synced();
    const before = this.groupColumns;
    if (!this.setGroupColumns(cols)) return;
    this.settleEdits();
    const changed = [...before, ...cols].filter((c, i, all) => before.indexOf(c) !== cols.indexOf(c) && all.indexOf(c) === i);
    // a column the rows are grouped by has its values in the group column
    const keep = this.options.suppressGroupChangesColumnVisibility;
    const turned = changed.filter((c) => {
      const grouped = cols.includes(c);
      return !only && grouped !== before.includes(c) && c.hide !== grouped && keep !== true && keep !== (grouped ? 'suppressHideOnGroup' : 'suppressShowOnUngroup');
    });
    for (const c of turned) c.hide = !c.hide;
    this.relayout();
    const one = (columns: Column<T>[]) => ({ columns, column: columns.length === 1 ? columns[0] : null, source });
    this.emit('displayedColumnsChanged', { source });
    if (turned.length > 0) this.emit('columnVisible', { ...one(turned), visible: turned.every((c) => c.hide === turned[0].hide) ? !turned[0].hide : undefined });
    this.emit('columnRowGroupChanged', one(only ?? changed));
    this.modelUpdated();
  }

  /** Columns that got a total go last, those without one are out. */
  private followValues(): void {
    for (const c of this.columns) if (c.aggFunc !== null) c.lastAggFunc = c.aggFunc;
    const left = this.valueColumns.filter((c) => c.aggFunc !== null && this.columns.includes(c));
    this.valueColumns = [...left, ...this.columns.filter((c) => c.aggFunc !== null && !left.includes(c))];
  }

  setAggFunc(c: Column<T>, f: string | IAggFunc<T> | null, source = 'api'): void {
    if (c.aggFunc === f || c.pivotKeys !== null || c.service) return;
    c.aggFunc = f;
    this.followValues();
    this.valuesChanged([c], false, source);
  }

  totalBy(cols: Column<T>[], source = 'api', only?: Column<T>[]): void {
    const before = this.valueColumns;
    const changed = [...before, ...cols].filter((c, i, all) => before.indexOf(c) !== cols.indexOf(c) && all.indexOf(c) === i);
    if (changed.length === 0) return;
    for (const c of before) if (!cols.includes(c)) c.aggFunc = null;
    for (const c of cols) c.aggFunc ??= c.lastAggFunc ?? c.colDef.defaultAggFunc ?? 'sum';
    this.valueColumns = cols;
    this.valuesChanged(only ?? changed, true, source);
  }

  private valuesChanged(columns: Column<T>[], other: boolean, source: string): void {
    this.redefine = this.staged = true;
    if (this.pivoting) this.settleEdits('pivot');
    if (this.relayout() || other) this.emit('displayedColumnsChanged', { source });
    this.emit('columnValueChanged', { columns, column: columns.length === 1 ? columns[0] : null, source });
    this.totalsMoved();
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

  applyState({ state = [], defaultState, applyOrder }: ApplyColumnStateParams, source = 'api'): boolean {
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
    const service = [...this.autoColumns, ...(this.selectionColumn ? [this.selectionColumn] : [])];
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
    if (aggs) {
      this.followValues();
      this.redefine = this.staged = true;
      if (this.pivoting) this.settleEdits('pivot');
    }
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
      const rest = was.filter((c) => !named.has(c) && !c.auto);
      const place = new Map(state.map((s, i) => [s.colId, i]));
      const next = [...[...named].filter((c) => mine.has(c)).sort((a, b) => place.get(a.colId)! - place.get(b.colId)!), ...rest];
      // the group columns stay in front unless told otherwise
      next.unshift(...was.filter((c) => c.auto && !named.has(c)));
      const order = lockedInPlace(next);
      if (married(order, this.activeGroups)) this.setOrder(order);
      else warnOnce('applyColumnState: this order would part columns of a group with marryChildren');
    }
    this.relayout([]);
    const now = this.ordered();
    const displaced = was.filter((c, i) => c !== now[i]);
    this.emit('displayedColumnsChanged', { source });
    const sorted = this.columnEvents(before, source);
    if (displaced.length > 0) this.emit('columnMoved', { columns: displaced, column: displaced.length === 1 ? displaced[0] : null, finished: true, source });
    if (sorted.length > 0) this.sortChanged(sorted, source);
    else if (regrouped || aggs || (this.pivotMode && repivoted)) this.modelUpdated();
    return found;
  }

  /** Has every column as its definition says, at the place it was defined. */
  resetState(source = 'api'): void {
    const fresh = (c: Column<T>) => { const d = c.colDef; return {
      colId: c.colId, hide: d.hide ?? d.initialHide ?? false, pinned: d.pinned !== undefined ? d.pinned : d.initialPinned ?? null, width: d.width ?? d.initialWidth, flex: d.flex ?? d.initialFlex ?? null,
      sort: d.sort ?? d.initialSort ?? null, sortIndex: d.sortIndex ?? d.initialSortIndex ?? null, aggFunc: d.aggFunc ?? d.initialAggFunc ?? null,
      rowGroup: d.rowGroup ?? d.initialRowGroup ?? (d.rowGroupIndex ?? d.initialRowGroupIndex) != null, rowGroupIndex: d.rowGroupIndex ?? d.initialRowGroupIndex ?? null,
      pivot: d.pivot ?? d.initialPivot ?? (d.pivotIndex ?? d.initialPivotIndex) != null, pivotIndex: d.pivotIndex ?? d.initialPivotIndex ?? null,
      pivotSort: d.pivotSort !== undefined ? d.pivotSort : d.initialPivotSort !== undefined ? d.initialPivotSort : 'asc' as const,
    }; };
    this.applyState({ state: [...this.serviceColumns, ...this.definedOrder].map(fresh), applyOrder: true }, source);
    this.emit('columnsReset', { source });
  }

  // ── sorting and filtering ────────────────────────────────────────────────────────────────────

  sortedColumns(): Column<T>[] {
    // in pivot mode only what makes up the result counts
    const own = this.pivotMode ? this.columns.filter((c) => c.aggFunc !== null || c.rowGroup) : this.columns;
    const made = this.pivoting ? this.pivotResult?.columns ?? [] : [];
    const all = [...this.serviceColumns, ...made, ...own];
    const at = (c: Column<T>) => c.sortIndex ?? Infinity;
    return all.filter((c) => c.sort).sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)));
  }

  private sortChanged(columns: Column<T>[], source = 'api'): void {
    this.settleEdits('sort');
    this.resort = true;
    this.view.headerChanged();
    this.emit('sortChanged', { columns, source });
    this.modelUpdated();
  }

  /** A click on a header: the next direction in the column's sorting order. */
  clickSort(col: Column<T>, add: boolean): void {
    if (!col.isSortable()) return;
    const order = col.colDef.sortingOrder ?? this.options.sortingOrder ?? ['asc', 'desc', null];
    this.sortBy(col, order[(order.indexOf(col.sort) + 1) % order.length] ?? null, 'uiColumnSorted', add);
  }

  /** Sorts by a column, next to the others it is sorted by already or in place of them. */
  sortBy(col: Column<T>, next: SortDirection, source: string, add = false): void {
    const auto = this.coupled ? (col.showsGroups ? col : this.showerOf(col)) : null;
    // a group column and the columns it stands for take each other along
    const changed = [col, ...(col === auto ? this.groupColumns.filter((c) => auto.shows(c) && c.isSortable()) : [])];
    for (const c of changed) c.sort = next;
    const follows = auto !== null && auto !== col;
    if (follows) changed.push(auto);
    const all = [...this.autoColumns, ...(this.selectionColumn ? [this.selectionColumn] : []), ...this.columns, ...(this.pivotResult?.columns ?? [])];
    const cleared = add ? [] : all.filter((c) => c.sort !== null && !changed.includes(c));
    for (const c of cleared) c.sort = null;
    if (follows) auto.sort = this.groupColumns.find((c) => auto.shows(c) && c.sort !== null)?.sort ?? null;
    // the column clicked last matters least, even if it was already part of the order
    const last = follows ? auto : col;
    const ranked = [...this.sortedColumns().filter((c) => c !== auto && c !== last), ...(last.sort === null ? [] : [last])];
    for (const c of all) c.sortIndex = null;
    ranked.forEach((c, i) => { c.sortIndex = i; });
    this.sortChanged([...cleared, ...changed], source);
  }

  /** The column that shows the groups of one. */
  showerOf(c: Column<T>): Column<T> | null { return this.groupColumns.includes(c) ? this.showing.find((x) => x.shows(c)) ?? null : null; }

  /** What a header says about its column's sort. The group column's goes by the columns it stands for. */
  shownSort(c: Column<T>): SortDirection | 'mixed' {
    const by = c.showsGroups && this.coupled ? this.groupColumns.filter((g) => c.shows(g)) : [];
    if (by.length === 0) return c.sort;
    const first = c.ownValues ? c.sort : by[0].sort;
    return by.every((g) => g.sort === first) ? first : 'mixed';
  }
  /** Sorted columns as headers number them: those behind the group column share its number. */
  sortOrder(): Column<T>[] {
    return [...new Set(this.sortedColumns().map((c) => (this.coupled && this.showerOf(c)) || c))];
  }

  filterChanged(columns: Column<T>[], source: string | undefined, extra: object = {}): void {
    this.settleEdits('filter');
    this.staged = true;
    this.filters.announce(source === 'columnFilter' ? columns[0] : undefined, extra);
    this.emit('filterChanged', { columns, source, ...extra });
    this.view.filtered = true;
    this.view.headerChanged();
    this.modelUpdated();
  }
  /** How far back new totals reach: to the filters if those look at them. */
  private get totalStep(): 'sort' | 'filter' { return this.options.groupAggFiltering ? 'filter' : 'sort'; }
  /** What there is to total changed, and with that maybe what passes the filters. */
  private totalsMoved(): void {
    if (this.options.groupAggFiltering && this.anyFilter()) this.filterChanged([], undefined);
    else this.modelUpdated();
  }
  private quickFilterChanged(columns: boolean): void {
    const { quick } = this.filters;
    if (columns) quick.forget();
    if (quick.take() || (columns && quick.on)) this.filterChanged([], 'quickFilter');
  }
  /** Whether anything at all filters the rows. */
  anyFilter(): boolean { return this.filters.columnFilters || this.filters.quick.on || this.externalFilter(); }

  /** A column that a filter may be on, as far as the columns are known by now. */
  known(id: string): Column<T> | undefined { return this.columns.find((c) => c.colId === id) ?? this.autoColumns.find((c) => c.colId === id) ?? this.pivotResult?.byId.get(id); }
  filterable(id: string): Column<T> | undefined { return this.known(id) ?? (this.pivoting ? this.result?.byId.get(id) : undefined); }
  /** In pivot mode there are only totals to see, so what filters them goes by those; next to pivot columns
   * a value column shows up as many, and a filter on it goes by the rows. */
  filtersTotals(c: Column<T>): boolean { return c.pivotKeys !== null || (this.tree === null && (this.pivotMode ? !this.pivoting : this.filtersGroups) && c.aggFunc !== null); }
  /** Whether groups can pass filters for all rows in them, by their totals. In pivot mode they are all there is. */
  /** Whether groups of a tree can pass with their totals, which takes some that do not go by the filter themselves. */
  get totalsPass(): boolean { return this.filtersGroups || (this.tree !== null && this.options.suppressAggFilteredOnly === true); }
  get filtersGroups(): boolean { return !this.pivoting && !!this.options.groupAggFiltering; }
  /** Whether any column, on display or not, asks for a floating filter. */
  floats(): boolean { return [...(this.pivoting ? this.pivotColumnsMade : this.columns), ...this.autoColumns].some((c) => c.colDef.floatingFilter); }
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

  expand(node: RowNode<T>, open: boolean, event?: Event): void {
    if (node.expanded === open) return;
    if (node.master && !node.group) { this.details.set(node, open); this.view.redraw([node]); }
    else if (node instanceof ServerNode) this.server!.setOpen(node, open);
    else this.synced().setOpen(node.tree, open);
    this.lines.changed();
    this.unfolded();
    this.emit('rowGroupOpened', { node, data: node.data, expanded: open, rowIndex: node.rowIndex, rowPinned: null, event, eventPath: event?.composedPath() });
    this.modelUpdated();
  }

  /** Groups opened or closed, which may bring columns or take them away. */
  private unfolded(): void {
    if (!this.followOpened()) return;
    this.view.columnsStale();
    this.emit('displayedColumnsChanged');
  }

  expandAll(open: boolean): void {
    // next to pivot columns the lowest groups stay as they were, for when the rows are back
    if (this.server !== null) this.server.setAll(open);
    else this.synced().setAllOpen(() => open, !this.pivoting);
    if (this.details.on) { this.details.setAll(open); this.view.redraw(); this.lines.changed(); }
    this.unfolded();
    this.modelUpdated();
    this.emit('expandOrCollapseAll', { source: open ? 'expandAll' : 'collapseAll' });
  }

  /** A group's totals by column, made when asked for and kept until they change. */
  aggData(node: RowNode<T>): Record<string, any> | null {
    const e = this.synced();
    if (this.rowAgg < 0 && this.aggColumns.length === 0 && !this.pivoting) return null;
    const n = node.tree;
    if (this.rowAgg >= 0) return e.aggValue(n, this.rowAgg);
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
    const n = node.tree;
    if (this.rowAgg >= 0) return this.aggData(node)?.[c.colId];
    const a = c.valueColumn === null ? undefined : this.aggAt.get(c.valueColumn);
    if (a === undefined) return undefined;
    const total = this.totalled(c, a);
    if (total !== undefined) return this.wrap(c.valueColumn!, total(n), () => c.over.reduce((sum, v) => sum + e.cellCount(n, c.at, this.aggAt.get(v)!), 0));
    return c.total === 'row' ? this.wrap(c.valueColumn!, e.aggValue(n, a), () => e.aggCount(n, a)) : this.wrap(c.valueColumn!, e.cellValue(n, c.at, a), () => e.cellCount(n, c.at, a));
  }

  /** Which aggregates are functions, by their number in the engine. */
  private customAgg: boolean[] = [];
  /** The number of the one function that makes all totals of a group, or -1. */
  rowAgg = -1;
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
    if (this.rowAgg >= 0) return e.aggValue(n, this.rowAgg)?.[c.colId] ?? null;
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
          values, column: c, pivotResultColumn, colDef: c.colDef, rowNode: this.groupNode(node), data: this.groupNode(node).data, api: this.api, context: this.options.context,
          get aggregatedChildren() { return children.map((line) => grid.nodeAt(line)); },
        });
      },
    };
  }

  private groupSpec(c: Column<T>) {
    return {
      value: (row: number) => c.dataValue(this.rows[row]),
      // rows without a value share one group, shown as "(Blanks)"
      key: (value: any, row: number) => c.key(value, this.rows[row]),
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
    if (this.tree !== null) {
      const { rowAgg } = this;
      const agg = c.showsGroups ? -1 : rowAgg >= 0 ? rowAgg : this.aggAt.get(c) ?? -1;
      const own = agg < 0 ? (n: number) => c.dataValue(this.groupNode(n)) : rowAgg >= 0 ? (n: number) => this.engine.aggValue(n, rowAgg)?.[c.colId] : undefined;
      return { dir: desc ? -1 : 1, compare, value: c === this.selectionColumn ? (row) => (this.rows[row].isSelected() ? 1 : 0) : (row) => c.dataValue(this.rows[row]), agg, own, levels: [] };
    }
    const level = this.coupled ? this.groupColumns.indexOf(c) : -1;
    // then only the columns that groups are made of sort them
    const stay = this.options.groupMaintainOrder === true;
    const { rowAgg } = this;
    const told = { ...(rowAgg >= 0 && !stay && { total: (n: number) => this.engine.aggValue(n, rowAgg)?.[c.colId] }) };
    // rows are never seen next to a pivot result column, so there is no use in sorting them by it
    if (c.pivotKeys !== null) {
      const agg = stay || c.valueColumn === null ? -1 : this.aggAt.get(c.valueColumn) ?? -1;
      if (stay || rowAgg >= 0) return { dir: desc ? -1 : 1, compare, value: () => undefined, agg: stay ? -1 : rowAgg, ...told, levels: [] };
      return { dir: desc ? -1 : 1, compare, value: () => undefined, agg, column: c.at, total: this.totalled(c, agg), levels: [] };
    }
    if (c === this.selectionColumn) return { dir: desc ? -1 : 1, compare, value: (row) => (this.rows[row].isSelected() ? 1 : 0), agg: -1, levels: [] };
    return {
      dir: desc ? -1 : 1, compare, value: (row) => c.dataValue(this.rows[row]),
      // next to pivot columns a value column's own total does not exist
      agg: stay ? -1 : rowAgg >= 0 ? (c.showsGroups || level >= 0 ? -1 : rowAgg) : this.pivoting ? -1 : this.aggAt.get(c) ?? -1,
      ...told,
      levels: c.showsGroups && !this.coupled ? this.groupColumns.flatMap((g, l) => (c.shows(g) ? [l] : [])) : level >= 0 ? [level] : [],
    };
  }

  // ── keeping the engine up to date ────────────────────────────────────────────────────────────

  /** The engine with every change so far applied. Anything that reads the model goes through here. */
  synced(): Engine {
    const { engine } = this;
    if (this.flushing || this.held > 0 || (!this.staged && !this.resort && !engine.pending && !this.selection.stale)) return engine;
    this.flushing = true;
    let news = false;
    try {
      // a column that comes, goes or gets another number may be the one sorted by, so that takes another look
      do {
        this.tree?.settle();
        this.filters.placed();
        if (this.staged) this.stage();
        else if (this.resort) this.stageSorts();
        engine.showRoot = this.aggColumns.length > 0 && (this.options.rowData != null || this.byId.size > 0);
        // functions that make totals look at what is in the groups by now
        this.flushes++;
        engine.flush();
        this.followTree();
        this.dropGroups();
        this.flushes++;
        news = this.followColumns() || news;
        news = this.followOpened() || news;
        // a tree whose rows keep moving about would fill up with groups that are gone
        if (this.tree !== null && !this.staged && engine.sparse) { this.keep(); this.replanted = this.regroup = this.staged = true; this.view?.redraw(); }
      } while (this.staged || this.resort);
      this.followGrand();
      this.selection.follow();
    } finally { this.flushing = false; }
    if (news) {
      this.view?.columnsStale();
      if (!this.quiet) this.emit('displayedColumnsChanged');
    }
    return engine;
  }

  private fieldsSeen: string[] | null = null;
  /** The server came up with other pivot columns. */
  fieldsChanged(): void { this.staged = true; this.synced(); }

  /** Makes the pivot result columns match the keys in the data. True if there are other ones now. */
  private followColumns(): boolean {
    const shown = this.pivotResult;
    const before = shown ?? this.shelved;
    if (this.server !== null) {
      const { fields } = this.server;
      if (!this.pivoting || fields === null) { this.pivotResult = this.shelved = null; this.dropFilters(shown); return shown !== null; }
      if (shown !== null && !this.redefine && fields === this.fieldsSeen) return false;
      this.fieldsSeen = fields;
      this.pivotResult = pivotFromFields(this, fields, before, this.redefine);
      this.redefine = this.reorderPivot = false;
      this.shelved = null;
      this.dropFilters(before);
      return true;
    }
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
    if (before) this.placeAutos('made', (at) => this.autoPlace(before.columns, at, this.pivotResult!.columns));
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
      if (columns.some((c) => c.sort !== null)) this.resort = true;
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
    this.engine.setSorts(this.sortedColumns().filter((c) => !c.showsGroups || !this.coupled || c.ownValues).map((c) => this.sortSpec(c)));
  }

  /** Whether rows without a value stay outside of groups, which pivot mode has no lines for. */
  private get unbalanced(): boolean { return this.tree !== null || this.options.groupAllowUnbalanced === true && !this.pivotMode; }

  /** What the options say about total rows and hidden groups. */
  private layout(): GroupLayout {
    const { options: o, api } = this;
    const { groupTotalRow: total, grandTotalRow: grand, initialGroupOrderComparator: order } = o;
    const at = (where: unknown) => (where === 'top' ? 1 : where === 'bottom' ? 2 : 0);
    const last = at(grand);
    const single = o.groupHideParentOfSingleChild ?? (o.groupRemoveLowestSingleChildren ? 'leafGroupsOnly' : o.groupRemoveSingleChildren);
    const hideOpen = o.groupHideOpenParents === true;
    return {
      ...PLAIN, hideOpen, root: this.rooted, always: o.alwaysShowGrandTotalRow === true, loose: this.unbalanced,
      // what is in a detail would hang in the air without the row it is about
      keeps: this.tree !== null && this.details.on ? (n) => this.rows[this.engine.ownerOf(n)]?.master === true : null,
      solo: !single ? 0 : single === 'leafGroupsOnly' ? 2 : 1,
      order: order ? (a, b) => order({ nodeA: this.groupNode(a), nodeB: this.groupNode(b), api, context: o.context }) : null,
      foot: (n) => (n === 0 ? last : typeof total === 'function' ? at(total({ node: this.groupNode(n), api, context: o.context })) : at(total)),
    };
  }

  private stage(): void {
    const { engine, options } = this;
    this.staged = false;
    // columns say nothing about the groups of a tree
    if (this.tree !== null && !this.replanted) this.regroup = false;
    this.replanted = false;
    if (this.regroup) { this.groups.length = Math.min(1, this.groups.length); this.feet.length = Math.min(1, this.feet.length); this.aggCache = []; }
    this.aggColumns = !this.aggregating ? [] : this.valueColumns;
    this.aggAt = new Map(this.aggColumns.map((c, i) => [c, i]));
    this.dateAggs.clear();
    const open = options.groupDefaultExpanded ?? 0;
    const aggs = this.aggColumns.map((c) => this.aggSpec(c));
    this.customAgg = aggs.map((spec) => typeof spec.kind === 'function');
    const { getGroupRowAgg, groupAggFiltering } = options;
    this.rowAgg = getGroupRowAgg && this.aggregating ? aggs.length : -1;
    if (this.rowAgg >= 0) aggs.push({ value: () => 0, kind: (_, _node, lines) => getGroupRowAgg!({ nodes: lines.map((line) => this.nodeAt(line)), api: this.api, context: options.context }) });
    const { filters } = this;
    const all = filters.tests();
    const totals = all.filter(({ col }) => this.filtersTotals(col));
    const quick = filters.quick.totalTest((n, c) => this.plainTotal(n, c));
    const rows = all.length > totals.length || this.externalFilter() || filters.quick.rowTest() !== null ? filters.rowTest() : null;
    const byTotals = totals.length > 0 || quick !== null;
    engine.setWhole(!this.pivoting && this.aggregating && (this.rowAgg >= 0 ? this.filtersGroups && byTotals : (rows !== null || byTotals) && (this.filtersGroups || options.suppressAggFilteredOnly === true)));
    engine.setLayout(this.layout());
    engine.setGroups(this.levels.map((c) => this.groupSpec(c)), aggs, open < 0 ? Infinity : open, this.regroup);
    if (this.repivot) engine.setPivots(this.pivoting ? this.pivotColumns.map((c) => this.groupSpec(c)) : [], this.pivotMode);
    this.regroup = this.repivot = false;
    this.stageSorts();
    if (this.tree !== null) {
      if (!this.anyFilter()) { engine.setFilter(null); return; }
      const part = (which: 'all' | 'totals' | 'rest') => {
        const row = filters.treeTest(which);
        const group = filters.treeTest(which, (node, c) => this.plainTotal(node.tree, c));
        return { any: row !== null || group !== null, row: (r: number) => row === null || row(this.rows[r]), group: (n: number) => group === null || group(this.groupNode(n)) };
      };
      // where groups are filtered by their totals, that comes on top of the other filters, and may be passed somewhere else
      const first = part(this.filtersGroups ? 'rest' : 'all');
      const also = this.filtersGroups ? part('totals') : undefined;
      // stand-ins only show for what is in them then
      const alone = options.excludeChildrenWhenTreeDataFiltering === true && first.any;
      engine.setFilter(null, null, { row: first.row, group: (n) => !(alone && this.groupNode(n).bare) && first.group(n), alone, also: also?.any ? also : undefined });
      return;
    }
    const { alwaysPassFilter } = options;
    const group = (n: number) =>
      alwaysPassFilter?.(this.groupNode(n)) === true || ((quick === null || quick(n)) && totals.every(({ col, test }) => test(this.plainTotal(n, col), this.groupNode(n))));
    const pass = rows && ((row: number) => rows(this.rows[row]));
    if (!byTotals || !this.filtersGroups) { engine.setFilter(pass, byTotals ? group : null); return; }
    const may = (node: RowNode<T>) => typeof groupAggFiltering !== 'function' || groupAggFiltering({ node, api: this.api, context: options.context });
    const row = filters.rowTest(undefined, true);
    engine.setFilter(pass, null, { row: (r) => may(this.rows[r]) && row(this.rows[r]), group: (n) => may(this.groupNode(n)) && group(n) }, this.rowAgg >= 0);
  }
}
