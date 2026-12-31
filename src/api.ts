import type { Column } from './columns';
import type { Grid } from './grid';
import { ColumnGroup, inner } from './groups';
import type { RowNode } from './node';
import type { Server } from './server';
import { ServerSelection } from './serverselection';
import { warnOnce } from './warn';
import { autoSize, fit, fitGrid, setWidths } from './widths';
import { excel, manySheets, saveExcel, saveSheets, sheetData } from './excel';
import { csv, saveCsv } from './export';
import type { FlashCellsParams, ServerSideGroupSelectionState, LoadSuccessParams, RefreshServerSideParams, ServerSideGroupLevelState, ServerSideSelectionState, ServerSideTransaction, ServerSideTransactionResult, ColumnChooserParams, CsvExportParams, DetailGridInfo, ExcelExportMultipleSheetParams, ExcelExportParams, SideBarDef, ApplyColumnStateParams, AutoSizeColumnsParams, CellPosition, CellRange, CellRangeParams, CopyParams, CopyRowsParams, EditingCellPosition, ICellEditorComp, ICellEditorValidationError, IStatusPanelComp, ColDef, ColGroupDef, ColKey, ColumnFilterModel, ColumnState, EventName, FilterModel, GridEvent, GridListener, GridOptions, IAggFunc, RowDataTransaction, RowNodeTransaction, SelectAllMode, SelectionSource, SizeColumnsToFitParams, RowDropPosition, RowDropZoneEvents, RowDropZoneParams } from './types';

type Keys<T> = ColKey<T> | ColKey<T>[];

/** What `createGrid` returns: AG Grid's documented method names, for the features gridstart has. */
export class GridApi<T = any> {
  #grid: Grid<T>;
  constructor(grid: Grid<T>) { this.#grid = grid; }

  #cols(keys: Keys<T>): Column<T>[] {
    return (Array.isArray(keys) ? keys : [keys]).map((k) => this.#grid.column(k)).filter((c): c is Column<T> => c !== null);
  }

  /** After destroy a late call, such as a feed's last batch, says so once and does nothing. */
  retire(): void {
    for (const name of Object.getOwnPropertyNames(GridApi.prototype)) {
      if (name === 'constructor' || name === 'isDestroyed') continue;
      Object.defineProperty(this, name, { value: name === 'destroy' ? () => {} : () => warnOnce(`${name}() was called on a destroyed grid`) });
    }
  }

  // the grid itself
  getGridId(): string { return this.#grid.id; }
  /** Sets what the grid tells screen readers of itself, such as its `label`. With null, it is taken away. */
  setGridAriaProperty(property: string, value: string | null): void { this.#grid.view.aria(property, value); }
  destroy(): void { this.#grid.destroy(); }
  isDestroyed(): boolean { return this.#grid.destroyed; }
  getGridOption<K extends keyof GridOptions<T>>(key: K): GridOptions<T>[K] { return this.#grid.options[key]; }
  setGridOption<K extends keyof GridOptions<T>>(key: K, value: GridOptions<T>[K]): void { this.#grid.setOptions({ [key]: value } as GridOptions<T>); }
  updateGridOptions(options: GridOptions<T>): void { this.#grid.setOptions(options); }
  addEventListener(type: EventName, listener: GridListener<T>): void { this.#grid.listen(type, listener); }
  removeEventListener(type: EventName, listener: GridListener<T>): void { this.#grid.unlisten(type, listener); }
  addGlobalListener(listener: (type: string, event: GridEvent<T>) => void): void { this.#grid.listenAll(listener); }
  removeGlobalListener(listener: (type: string, event: GridEvent<T>) => void): void { this.#grid.unlistenAll(listener); }

  // rows that a server has
  refreshServerSide(params?: RefreshServerSideParams): void { this.#server('refreshServerSide')?.refresh(params); }
  retryServerSideLoads(): void { this.#server('retryServerSideLoads')?.retry(); }
  getServerSideGroupLevelState(): ServerSideGroupLevelState[] { return this.#server('getServerSideGroupLevelState')?.levels() ?? []; }
  getCacheBlockState(): any { return this.#server('getCacheBlockState')?.blocks(); }
  isLastRowIndexKnown(): boolean | undefined { return this.#grid.server === null ? true : this.#grid.server.root.known; }
  applyServerSideTransaction(tx: ServerSideTransaction<T>): ServerSideTransactionResult<T> | undefined { return this.#server('applyServerSideTransaction')?.transact(tx); }
  applyServerSideTransactionAsync(tx: ServerSideTransaction<T>, callback?: (res: ServerSideTransactionResult<T>) => void): void { this.#server('applyServerSideTransactionAsync')?.transactAsync(tx, callback); }
  flushServerSideAsyncTransactions(): void { this.#server('flushServerSideAsyncTransactions')?.flushAsync(); }
  applyServerSideRowData({ successParams, route, startRow }: { successParams: LoadSuccessParams<T>; route?: string[]; startRow?: number }): void { this.#server('applyServerSideRowData')?.put(successParams, route, startRow); }
  getServerSideSelectionState(): ServerSideSelectionState | ServerSideGroupSelectionState | null { return this.#grid.selection.state; }
  setServerSideSelectionState(state: ServerSideSelectionState | ServerSideGroupSelectionState): void { const { selection } = this.#grid; if (selection instanceof ServerSelection) selection.setState(state); else this.#server('setServerSideSelectionState'); }
  setRowCount(rowCount: number, lastRowIndexKnown?: boolean): void { this.#server('setRowCount')?.setCount(rowCount, lastRowIndexKnown); }
  /** Whether rows are a server's, of which some things cannot be asked. */
  #only(what: string): boolean {
    if (this.#grid.server === null) return false;
    warnOnce(`${what} does nothing with rowModelType "serverSide"; forEachNode goes over the rows that are loaded`);
    return true;
  }
  #server(what: string): Server<T> | null {
    if (this.#grid.server === null) warnOnce(`${what} needs rowModelType "serverSide"`);
    return this.#grid.server;
  }

  // rows
  applyTransaction(tx: RowDataTransaction<T>): RowNodeTransaction<T> { return this.#grid.transact(tx); }
  applyTransactionAsync(tx: RowDataTransaction<T>, callback?: (res: RowNodeTransaction<T>) => void): void { this.#grid.transactAsync(tx, callback); }
  flushAsyncTransactions(): void { this.#grid.flushAsync(); }
  refreshClientSideRowModel(step?: string): void { this.#grid.refresh(step); }
  getRowNode(id: string): RowNode<T> | undefined { return this.#grid.node(id) ?? this.#grid.groupById(id); }
  getDisplayedRowCount(): number { return this.#grid.lines.count; }
  getDisplayedRowAtIndex(index: number): RowNode<T> | undefined {
    const [line] = index < 0 ? [] : this.#grid.lines.window(index, 1);
    return line === undefined ? undefined : this.#grid.nodeAt(line);
  }
  getFirstDisplayedRowIndex(): number { return this.#grid.view.range()[0]; }
  getLastDisplayedRowIndex(): number { return this.#grid.view.range()[1]; }
  getRenderedNodes(): RowNode<T>[] { return this.#grid.view.renderedNodes(); }

  /** Every row in the order it was given; while grouping, groups come first, each before its rows. */
  forEachNode(callback: (node: RowNode<T>, index: number) => void): void {
    let i = 0;
    if (this.#grid.server !== null) { this.#grid.server.each((n) => callback(n, i++)); return; }
    const visit = (node: number) => {
      for (const line of this.#grid.membersOf(node).slice()) {
        callback(this.#grid.nodeAt(line), i++);
        if (line < 0) visit(-1 - line);
      }
    };
    visit(0);
  }
  forEachLeafNode(callback: (node: RowNode<T>, index: number) => void): void {
    if (this.#only('forEachLeafNode')) return;
    this.#grid.sourceRows().slice().forEach((line, i) => callback(this.#grid.nodeAt(line), i));
  }
  forEachNodeAfterFilter(callback: (node: RowNode<T>, index: number) => void): void {
    if (this.#only('forEachNodeAfterFilter')) return;
    const e = this.#grid.synced();
    let i = 0;
    const visit = (node: number) => {
      for (const line of this.#grid.passing(node)) {
        callback(this.#grid.nodeAt(line), i++);
        if (line < 0) visit(-1 - line);
      }
    };
    if (this.#grid.grouped) visit(0);
    else for (const line of e.rowsOf(0)) callback(this.#grid.nodeAt(line), i++);
  }
  forEachNodeAfterFilterAndSort(callback: (node: RowNode<T>, index: number) => void): void {
    if (this.#only('forEachNodeAfterFilterAndSort')) return;
    let i = 0;
    this.#walk(0, (n) => callback(n, i++));
  }
  #walk(node: number, visit: (n: RowNode<T>) => void): void {
    for (const line of this.#grid.synced().childrenOf(node)) {
      visit(this.#grid.nodeAt(line));
      if (line < 0) this.#walk(-1 - line, visit);
    }
  }
  /** `from` says whether what is in an editor or waits in a batch counts. */
  getCellValue({ rowNode, colKey, useFormatter, from = 'edit' }: { rowNode: RowNode<T>; colKey: ColKey<T>; useFormatter?: boolean; from?: 'edit' | 'batch' | 'data' }): any {
    const c = this.#grid.column(colKey);
    if (!c) return undefined;
    const v = this.#grid.view.editing.valueFor(rowNode, c, from);
    if (!useFormatter) return v;
    const shown = c.showsGroups && (rowNode.group || !c.ownValues) ? this.#grid.shownIn(rowNode, c) : null;
    if (shown) return shown.node.footer ? this.#grid.titleOf(shown.node) : this.#grid.nameOf(shown.node) ?? shown.node.groupValue;
    return v == null && !c.formatsBlank(rowNode) ? null : c.format(v, rowNode);
  }

  // rows that stay above and below the others
  getPinnedTopRowCount(): number { return this.#grid.pinnedRows.top.length; }
  getPinnedBottomRowCount(): number { return this.#grid.pinnedRows.bottom.length; }
  getPinnedTopRow(index: number): RowNode<T> | undefined { return this.#grid.pinnedRows.top[index]; }
  getPinnedBottomRow(index: number): RowNode<T> | undefined { return this.#grid.pinnedRows.bottom[index]; }
  forEachPinnedRow(where: 'top' | 'bottom', callback: (node: RowNode<T>, index: number) => void): void { this.#grid.pinnedRows[where].forEach(callback); }

  // the focus
  getFocusedCell(): CellPosition<T> | null { return this.#grid.view.focus.cell; }
  setFocusedCell(rowIndex: number, colKey: ColKey<T>, rowPinned?: 'top' | 'bottom' | null): void {
    this.#grid.view.focus.set({ rowIndex, rowPinned: rowPinned ?? null, column: this.#grid.column(colKey)! }, true);
  }
  clearFocusedCell(): void { this.#grid.view.focus.clear(); }
  setFocusedHeader(key: string | Column<T> | ColumnGroup<T>, floatingFilter = false): void { this.#grid.view.focus.setHeader(key, floatingFilter); }
  tabToNextCell(event?: KeyboardEvent): boolean { return this.#tab(false, event); }
  tabToPreviousCell(event?: KeyboardEvent): boolean { return this.#tab(true, event); }
  #tab(backwards: boolean, event?: KeyboardEvent): boolean {
    const { focus } = this.#grid.view;
    if (!focus.there) return false;
    const went = focus.tab(backwards, event);
    return went === true || (went === false && focus.cell !== null && focus.header !== null);
  }
  /** The part of the columns, without the pinned ones, and of the rows that is in view, in pixels. */
  getHorizontalPixelRange(): { left: number; right: number } {
    const { scroller, widths } = this.#grid.view;
    return { left: scroller.scrollLeft, right: scroller.scrollLeft + Math.max(0, scroller.clientWidth - widths.left - widths.right) };
  }
  getVerticalPixelRange(): { top: number; bottom: number } {
    const { top, viewHeight } = this.#grid.view;
    return { top, bottom: top + viewHeight };
  }

  // pages
  #paged(): Grid<T>['pages'] { this.#grid.lines.look(); return this.#grid.pages; }
  paginationIsLastPageFound(): boolean { return true; }
  paginationGetPageSize(): number { this.#grid.view.paint(); return this.#grid.pages.size; }
  paginationGetCurrentPage(): number { return this.#paged().page; }
  paginationGetTotalPages(): number { return this.#paged().total; }
  paginationGetRowCount(): number { return this.#paged().rows; }
  paginationGoToPage(page: number): void { this.#paged().go(page); }
  paginationGoToNextPage(): void { const p = this.#paged(); p.go(p.page + 1); }
  paginationGoToPreviousPage(): void { const p = this.#paged(); p.go(p.page - 1); }
  paginationGoToFirstPage(): void { this.#paged().go(0); }
  paginationGoToLastPage(): void { const p = this.#paged(); p.go(Math.max(0, p.total - 1)); }

  // selected cells and the clipboard
  getCellRanges(): CellRange<T>[] | null { return this.#grid.view.ranges.published(); }
  addCellRange(params: CellRangeParams<T>): void { this.#grid.view.ranges.add(params); }
  clearCellSelection(): void { this.#grid.view.ranges.clear(); }
  clearRangeSelection(): void { this.clearCellSelection(); }
  /** What `exportDataAsCsv` puts in the file. */
  getDataAsCsv(params?: CsvExportParams): string { return csv(this.#grid, { ...this.#grid.options.defaultCsvExportParams, ...params }); }
  exportDataAsCsv(params?: CsvExportParams): void { saveCsv(this.#grid, params); }
  /** The file that `exportDataAsExcel` saves. */
  getDataAsExcel(params?: ExcelExportParams): Blob { return excel(this.#grid, params); }
  exportDataAsExcel(params?: ExcelExportParams): void { saveExcel(this.#grid, params); }
  /** One sheet, to go into a file with others by `getMultipleSheetsAsExcel` or `exportMultipleSheetsAsExcel`. */
  getSheetDataForExcel(params?: ExcelExportParams): string { return sheetData(this.#grid, params); }
  getMultipleSheetsAsExcel(params: ExcelExportMultipleSheetParams): Blob | undefined { return manySheets(params); }
  exportMultipleSheetsAsExcel(params: ExcelExportMultipleSheetParams): void { saveSheets(this.#grid, params); }
  copyToClipboard(params?: CopyParams): void { this.#grid.view.clipboard.copy(params); }
  cutToClipboard(_params?: CopyParams, source: 'api' | 'ui' = 'api'): void { this.#grid.view.clipboard.cut(source); }
  copySelectedRowsToClipboard(params?: CopyRowsParams<T>): void { this.#grid.view.clipboard.copyRows(params); }
  copySelectedRangeToClipboard(params?: CopyParams): void { this.#grid.view.clipboard.copyRanges(params); }
  copySelectedRangeDown(): void { this.#grid.view.clipboard.copyDown(); }
  pasteFromClipboard(): void { this.#grid.view.clipboard.pasteFromApi(); }
  getStatusPanel<P = IStatusPanelComp<T>>(key: string): P | undefined { return this.#grid.view.status.get(key) as P | undefined; }

  // editing
  startEditingCell({ rowIndex, colKey, rowPinned = null, key }: { rowIndex: number; colKey: ColKey<T>; rowPinned?: 'top' | 'bottom' | null; key?: string }): void {
    const { view } = this.#grid;
    const column = this.#grid.column(colKey);
    if (!column) { warnOnce(`startEditingCell: there is no column "${String(colKey)}"`); return; }
    const node = view.focus.nodeAt({ rowIndex, rowPinned, column });
    if (!node || !view.editing.editable(node, column, true)) return;
    if (rowPinned === null) view.showRow(rowIndex, null);
    view.showColumn(column);
    // there is nowhere to put an editor for a hidden one, and nobody to end it
    if (column.index < 0 && this.#grid.options.editType !== 'fullRow') return;
    view.editing.startAt(node, column, key);
  }
  stopEditing(cancel = false): void {
    const { editing } = this.#grid.view;
    if (editing.batch) editing.stopEditors(cancel);
    else editing.stop(undefined, { cancel, source: 'edit', forceStop: !cancel, forceCancel: cancel });
  }
  getEditingCells(): EditingCellPosition<T>[] { return this.#grid.view.editing.positions(); }
  getEditRowValues(node: RowNode<T>): Record<string, any> | undefined { return this.#grid.view.editing.rowValues(node); }
  isEditing({ rowIndex, rowPinned, column }: CellPosition<T>): boolean {
    const { focus, editing } = this.#grid.view;
    const node = focus.nodeAt({ rowIndex, rowPinned: rowPinned ?? null, column });
    return node !== undefined && editing.has({ node, col: column });
  }
  getCellEditorInstances(params: { rowNodes?: RowNode<T>[]; columns?: ColKey<T>[] } = {}): ICellEditorComp<T>[] { return this.#grid.view.editing.editors(params.rowNodes, params.columns && this.#cols(params.columns)); }
  /** What is wrong with the values in the editors, or null. */
  validateEdit(): ICellEditorValidationError<T>[] | null { this.#grid.view.editing.validate(true); return this.getEditValidationErrors(); }
  getEditValidationErrors(): ICellEditorValidationError<T>[] | null { return this.#grid.view.editing.errors(); }
  /** From here on edits wait to be written until the batch is committed. */
  startBatchEdit(): void { this.#grid.view.editing.startBatch(); }
  commitBatchEdit(): void { this.#grid.view.editing.endBatch(true); }
  cancelBatchEdit(): void { this.#grid.view.editing.endBatch(false); }
  isBatchEditing(): boolean { return this.#grid.view.editing.batch; }
  undoCellEditing(): void { this.#grid.view.undo.undo('api'); }
  redoCellEditing(): void { this.#grid.view.undo.redo('api'); }
  getCurrentUndoSize(): number { return this.#grid.view.undo.sizes[0]; }
  getCurrentRedoSize(): number { return this.#grid.view.undo.sizes[1]; }

  // drawing
  refreshCells(params: { rowNodes?: RowNode<T>[]; columns?: ColKey<T>[]; force?: boolean; suppressFlash?: boolean } = {}): void {
    this.#grid.view.refreshCells(params.rowNodes, params.columns && this.#cols(params.columns), params.force === true, params.suppressFlash === true);
  }
  /** Lets rows be dropped on an element outside the grid. */
  addRowDropZone(params: RowDropZoneParams<T>): void { this.#grid.view.rowDrag.addZone(params); }
  removeRowDropZone(params: RowDropZoneParams<T>): void { this.#grid.view.rowDrag.removeZone(params); }
  /** What another grid's `addRowDropZone` needs for its rows to be dropped on this one. */
  getRowDropZoneParams(events?: RowDropZoneEvents<T>): RowDropZoneParams<T> { return this.#grid.view.rowDrag.zone(events); }
  /** The row that shows where dragged rows would go. */
  getRowDropPositionIndicator(): { row: RowNode<T> | null; dropIndicatorPosition: RowDropPosition } { return this.#grid.view.rowDrag.spot; }
  setRowDropPositionIndicator(at: { row: RowNode<T> | null; dropIndicatorPosition?: RowDropPosition } | null | undefined): void { this.#grid.view.rowDrag.mark(at?.row, at?.dropIndicatorPosition); }
  flashCells(params: FlashCellsParams<T> = {}): void { this.#grid.view.flashCells(params); }
  redrawRows(params: { rowNodes?: RowNode<T>[] } = {}): void { this.#grid.details.remake(params.rowNodes); this.#grid.view.redraw(params.rowNodes); }
  onRowHeightChanged(): void { this.#grid.heightsChanged(); }
  resetRowHeights(): void { this.#grid.heightsChanged(true); }
  refreshHeader(): void { this.#grid.view.columnsChanged(); }
  ensureIndexVisible(index: number, position: 'top' | 'bottom' | 'middle' | null = null): void { this.#grid.view.showRow(index, position); }
  ensureNodeVisible(which: RowNode<T> | T | ((node: RowNode<T>) => boolean), position: 'top' | 'bottom' | 'middle' | null = null): void {
    let hit: RowNode<T> | undefined;
    this.forEachNodeAfterFilterAndSort((n) => { if (!hit && (typeof which === 'function' ? (which as (n: RowNode<T>) => boolean)(n) : n === which || n.data === which)) hit = n; });
    if (hit && hit.rowIndex !== null) this.ensureIndexVisible(hit.rowIndex, position);
  }
  ensureColumnVisible(key: ColKey<T>, position: 'auto' | 'start' | 'middle' | 'end' = 'auto'): void { const [c] = this.#cols(key); if (c) this.#grid.view.showColumn(c, position); }

  // columns
  getColumn(key: ColKey<T>): Column<T> | null { return this.#grid.column(key); }
  getColumns(): Column<T>[] { return this.#grid.columns.slice(); }
  getAllGridColumns(): Column<T>[] { return this.#grid.ordered(); }
  getAllDisplayedColumns(): Column<T>[] { return this.#grid.displayedColumns; }
  getDisplayedLeftColumns(): Column<T>[] { return this.#grid.arranged().left; }
  getDisplayedCenterColumns(): Column<T>[] { return this.#grid.arranged().centre; }
  getDisplayedRightColumns(): Column<T>[] { return this.#grid.arranged().right; }
  getAllDisplayedVirtualColumns(): Column<T>[] { return this.#grid.view.drawnColumns(); }
  getDisplayedColAfter(column: Column<T>): Column<T> | null { return this.#beside(column, 1); }
  getDisplayedColBefore(column: Column<T>): Column<T> | null { return this.#beside(column, -1); }
  #beside(column: Column<T>, by: number): Column<T> | null { const all = this.#grid.displayedColumns; return column.index < 0 ? null : all[column.index + by] ?? null; }
  getColumnDef(key: ColKey<T>): ColDef<T> | null { return this.#grid.column(key)?.colDef ?? null; }
  /** The definitions with the columns' present state, each group where its first column is. */
  getColumnDefs(): (ColDef<T> | ColGroupDef<T>)[] {
    const out: (ColDef<T> | ColGroupDef<T>)[] = [];
    const made = new Map<ColumnGroup<T>, ColGroupDef<T>>();
    const into = (g: ColumnGroup<T> | null): (ColDef<T> | ColGroupDef<T>)[] => {
      if (g === null) return out;
      let def = made.get(g);
      if (!def) {
        made.set(g, (def = { ...g.def, groupId: g.groupId, children: [] }));
        into(g.parent).push(def);
      }
      return def.children;
    };
    for (const c of this.#grid.columns) {
      const { colId, ...state } = c.state();
      into(c.group).push({ ...c.userDef, colId, ...state, pivotSort: c.pivotSort } as ColDef<T>);
    }
    return out;
  }
  getColumnState(): ColumnState[] {
    const all = this.getAllGridColumns();
    return (this.#grid.pivoting ? [...this.#grid.columns, ...all] : all).map((c) => c.state());
  }
  applyColumnState(params: ApplyColumnStateParams): boolean { return this.#grid.applyState(params); }
  resetColumnState(): void { this.#grid.resetState(); }
  // menus
  showContextMenu(params?: { rowNode?: RowNode<T> | null; column?: Column<T> | null; value?: any; x?: number; y?: number }): void { this.#grid.menus.showContext(params); }
  showColumnMenu(key: ColKey<T>): void { const c = this.#grid.column(key); if (c) this.#grid.menus.showColumn(c); }
  showColumnChooser(params?: ColumnChooserParams<T>): void { this.#grid.menus.chooser.show(null, params); }
  hideColumnChooser(): void { this.#grid.menus.chooser.hide(); }

  isSideBarVisible(): boolean { return this.#grid.view.side.visible; }
  setSideBarVisible(show: boolean): void { this.#grid.view.side.show(show); }
  setSideBarPosition(position: 'left' | 'right'): void { this.#grid.view.side.place(position); }
  getSideBar(): SideBarDef | undefined { return this.#grid.view.side.described; }
  openToolPanel(key: string, parent?: HTMLElement | null): void { this.#grid.view.side.openPanel(key, 'api', parent); }
  closeToolPanel(): void { this.#grid.view.side.close(); }
  getOpenedToolPanel(): string | null { return this.#grid.view.side.opened; }
  isToolPanelShowing(): boolean { return this.#grid.view.side.opened !== null; }
  refreshToolPanel(): void { this.#grid.view.side.refresh(); }
  getToolPanelInstance<P = any>(id: string): P | undefined { return this.#grid.view.side.instance(id); }

  hidePopupMenu(): void { this.#grid.menus.hide(); this.#grid.filters.hide(); }
  setColumnsPinned(keys: ColKey<T>[], pinned: ColDef['pinned']): void { this.#grid.pinColumns(this.#cols(keys), pinned); }
  isPinning(): boolean { return this.isPinningLeft() || this.isPinningRight(); }
  isPinningLeft(): boolean { return this.getDisplayedLeftColumns().length > 0; }
  isPinningRight(): boolean { return this.getDisplayedRightColumns().length > 0; }
  setColumnsVisible(keys: ColKey<T>[], visible: boolean): void { this.#grid.showColumns(this.#cols(keys), visible); }
  setColumnWidths(widths: { key: ColKey<T>; newWidth: number }[], finished = true, source = 'api'): void {
    setWidths(this.#grid, widths.flatMap(({ key, newWidth }) => this.#cols(key).map((col) => ({ col, width: newWidth }))), finished, source);
  }
  sizeColumnsToFit(params?: number | SizeColumnsToFitParams): void {
    if (typeof params === 'number') fit(this.#grid, params, {}, 'api');
    else fitGrid(this.#grid, params);
  }
  autoSizeColumns(keys: ColKey<T>[] | AutoSizeColumnsParams, skipHeader?: boolean): void {
    if (Array.isArray(keys)) autoSize(this.#grid, this.#cols(keys), { skipHeader });
    else autoSize(this.#grid, keys.colIds ? this.#cols(keys.colIds) : this.#grid.displayedColumns, keys);
  }
  autoSizeAllColumns(params?: boolean | AutoSizeColumnsParams): void { this.autoSizeColumns(typeof params === 'object' ? params : { skipHeader: params }); }
  moveColumns(keys: ColKey<T>[], toIndex: number): void { this.#grid.moveColumns(this.#cols(keys), toIndex); }
  moveColumnByIndex(from: number, to: number): void { const c = this.getAllGridColumns()[from] as Column<T> | undefined; if (c) this.#grid.moveColumns([c], to); }

  // sorting and filtering
  onSortChanged(): void { this.#grid.refresh('sort'); }
  setFilterModel(model: FilterModel | null): void { this.#grid.filters.setAll(model); }
  getFilterModel(): FilterModel { return { ...this.#grid.filterModel }; }
  getColumnFilterModel(key: ColKey<T>, useUnapplied = false): ColumnFilterModel | null {
    if (useUnapplied) warnOnce('getColumnFilterModel: the unapplied model takes enableFilterHandlers, which is not supported yet; this is the applied one');
    return this.#grid.filterModel[this.#grid.column(key)?.colId ?? ''] ?? null;
  }
  async setColumnFilterModel(key: ColKey<T>, model: ColumnFilterModel | null): Promise<void> {
    const c = this.#grid.column(key);
    if (!c) return;
    this.#grid.filters.put(c, model);
  }
  isColumnFilterPresent(): boolean { return this.#grid.filters.columnFilters; }
  isAnyFilterPresent(): boolean { return this.#grid.anyFilter(); }
  onFilterChanged(source = 'api'): void { this.#grid.filterChanged([], source); }
  isQuickFilterPresent(): boolean { return this.#grid.filters.quick.on; }
  getQuickFilter(): string | undefined { return this.#grid.options.quickFilterText ?? undefined; }
  /** Reads the texts of the rows again, where they are kept. */
  resetQuickFilter(): void { this.#grid.filters.quick.forget(); }
  showColumnFilter(key: ColKey<T>): void { const c = this.#grid.column(key); if (c) this.#grid.filters.showFor(c); }
  hideColumnFilter(): void { this.#grid.filters.hide(); }
  /** What a filter component of the page's own is, or the methods of a filter the grid has. */
  async getColumnFilterInstance(key: ColKey<T>): Promise<any> { const c = this.#grid.column(key); return c ? this.#grid.filters.slot(c)?.instance ?? null : undefined; }
  getColumnFilterHandler(key: ColKey<T>): any { const c = this.#grid.column(key); return c ? this.#grid.filters.slot(c)?.instance : undefined; }
  destroyFilter(key: ColKey<T>): void { const c = this.#grid.column(key); if (c) this.#grid.filters.drop(c); }

  // selection
  /** The nodes in the order they were selected. */
  getSelectedNodes(): RowNode<T>[] { this.#listed(); return this.#grid.selection.nodes(); }
  #listed(): void {
    if (this.#grid.server === null) return;
    const { state } = this.#grid.selection;
    if (state !== null && 'selectAll' in state && state.selectAll) warnOnce('with all rows selected, getServerSideSelectionState says which; getSelectedNodes and getSelectedRows know only of single rows');
  }
  getSelectedRows(): T[] { this.#listed(); return this.#grid.selection.nodes().filter((n) => n.data != null).map((n) => n.data!); }
  setNodesSelected({ nodes, newValue, source }: { nodes: RowNode<T>[]; newValue: boolean; source?: SelectionSource }): void { this.#grid.selection.set(nodes.filter((n) => !!n), newValue, source); }
  selectAll(mode?: SelectAllMode, source?: SelectionSource): void { this.#grid.selection.selectAll(mode, source); }
  deselectAll(mode?: SelectAllMode, source?: SelectionSource): void { this.#grid.selection.deselectAll(mode, source); }
  selectAllFiltered(source: SelectionSource = 'apiSelectAllFiltered'): void { this.selectAll('filtered', source); }
  deselectAllFiltered(source: SelectionSource = 'apiSelectAllFiltered'): void { this.deselectAll('filtered', source); }
  selectAllOnCurrentPage(source: SelectionSource = 'apiSelectAllCurrentPage'): void { this.selectAll('currentPage', source); }
  deselectAllOnCurrentPage(source: SelectionSource = 'apiSelectAllCurrentPage'): void { this.deselectAll('currentPage', source); }
  getBestCostNodeSelection(): RowNode<T>[] { return this.#grid.selection.shortest(); }

  // grouping
  getRowGroupColumns(): Column<T>[] { return this.#grid.groupColumns.slice(); }
  setRowGroupColumns(keys: ColKey<T>[]): void { this.#grid.groupBy(this.#cols(keys).filter((c) => !c.service)); }
  addRowGroupColumns(keys: ColKey<T>[]): void { this.setRowGroupColumns([...new Set([...this.#grid.groupColumns, ...this.#cols(keys)])]); }
  removeRowGroupColumns(keys: ColKey<T>[]): void { const gone = this.#cols(keys); this.setRowGroupColumns(this.#grid.groupColumns.filter((c) => !gone.includes(c))); }
  setColumnAggFunc(key: ColKey<T>, aggFunc: string | IAggFunc<T> | null | undefined): void { for (const c of this.#cols(key)) this.#grid.setAggFunc(c, aggFunc ?? null); }
  getValueColumns(): Column<T>[] { return this.#grid.valueColumns.slice(); }
  setValueColumns(keys: ColKey<T>[]): void { this.#grid.totalBy([...new Set(this.#cols(keys))].filter((c) => !c.service && c.isPrimary())); }
  addValueColumns(keys: ColKey<T>[]): void { this.setValueColumns([...this.getValueColumns(), ...this.#cols(keys)]); }
  removeValueColumns(keys: ColKey<T>[]): void { const gone = this.#cols(keys); this.setValueColumns(this.getValueColumns().filter((c) => !gone.includes(c))); }
  setRowNodeExpanded(node: RowNode<T>, expanded: boolean, expandParents = false): void {
    if (!node) return;
    if (expandParents) for (let p = node.parent; p && p.level >= 0; p = p.parent) p.setExpanded(true);
    node.setExpanded(expanded);
  }
  /** The grid in a detail by the id of its row, which is `detail_` and that of its master. */
  getDetailGridInfo(id: string): DetailGridInfo | undefined { return this.#grid.details.infos.get(id); }
  addDetailGridInfo(id: string, gridInfo: DetailGridInfo): void { this.#grid.details.infos.set(id, gridInfo); }
  removeDetailGridInfo(id: string): void { this.#grid.details.infos.delete(id); }
  forEachDetailGridInfo(callback: (gridInfo: DetailGridInfo, index: number) => void): void { [...this.#grid.details.infos.values()].forEach((info, i) => callback(info, i)); }
  expandAll(): void { this.#grid.expandAll(true); }
  collapseAll(): void { this.#grid.expandAll(false); }

  // pivoting
  isPivotMode(): boolean { return this.#grid.pivotMode; }
  getPivotColumns(): Column<T>[] { return this.#grid.pivotColumns.slice(); }
  setPivotColumns(keys: ColKey<T>[]): void { this.#grid.pivotBy([...new Set(this.#cols(keys))].filter((c) => !c.service && c.isPrimary())); }
  addPivotColumns(keys: ColKey<T>[]): void { this.setPivotColumns([...this.#grid.pivotColumns, ...this.#cols(keys)]); }
  removePivotColumns(keys: ColKey<T>[]): void { const gone = this.#cols(keys); this.setPivotColumns(this.#grid.pivotColumns.filter((c) => !gone.includes(c))); }
  /** The columns made from the data, or null when the grid is not pivoting. */
  getPivotResultColumns(): Column<T>[] | null { return this.#grid.madeColumns?.slice() ?? null; }
  getPivotResultColumn(pivotKeys: string[], valueColKey: ColKey<T>): Column<T> | null {
    const [value] = this.#cols(valueColKey);
    return this.#grid.resultColumns.find((c) => c.valueColumn === value && c.pivotKeys!.length === pivotKeys.length && c.pivotKeys!.every((k, i) => k === pivotKeys[i])) ?? null;
  }

  // column groups
  getProvidedColumnGroup(id: string): ColumnGroup<T> | null { return this.#grid.columnGroup(id); }
  getDisplayNameForColumn(column: Column<T>): string { return column.title(); }
  setColumnGroupOpened(group: ColumnGroup<T> | string, open: boolean): void { this.setColumnGroupState([{ groupId: group instanceof ColumnGroup ? group.groupId : group, open }]); }
  getColumnGroupState(): { groupId: string; open: boolean }[] { return inner(this.#grid.activeGroups).map((g) => ({ groupId: g.groupId, open: g.expanded })); }
  setColumnGroupState(state: { groupId: string; open: boolean }[]): void { this.#grid.openGroups(state); }
  resetColumnGroupState(): void { this.#grid.openGroups([...this.#grid.columnGroups.values()].map((g) => ({ groupId: g.groupId, open: g.def.openByDefault === true }))); }
}
