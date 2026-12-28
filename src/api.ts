import type { Column } from './columns';
import type { Grid } from './grid';
import { ColumnGroup, inner } from './groups';
import type { RowNode } from './node';
import { warnOnce } from './warn';
import type { ApplyColumnStateParams, ColDef, ColGroupDef, ColKey, ColumnFilterModel, ColumnState, EventName, FilterModel, GridEvent, GridListener, GridOptions, IAggFunc, RowDataTransaction, RowNodeTransaction, SelectAllMode, SelectionSource } from './types';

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
  destroy(): void { this.#grid.destroy(); }
  isDestroyed(): boolean { return this.#grid.destroyed; }
  getGridOption<K extends keyof GridOptions<T>>(key: K): GridOptions<T>[K] { return this.#grid.options[key]; }
  setGridOption<K extends keyof GridOptions<T>>(key: K, value: GridOptions<T>[K]): void { this.#grid.setOptions({ [key]: value } as GridOptions<T>); }
  updateGridOptions(options: GridOptions<T>): void { this.#grid.setOptions(options); }
  addEventListener(type: EventName, listener: GridListener<T>): void { this.#grid.listen(type, listener); }
  removeEventListener(type: EventName, listener: GridListener<T>): void { this.#grid.unlisten(type, listener); }
  addGlobalListener(listener: (type: string, event: GridEvent<T>) => void): void { this.#grid.listenAll(listener); }
  removeGlobalListener(listener: (type: string, event: GridEvent<T>) => void): void { this.#grid.unlistenAll(listener); }

  // rows
  applyTransaction(tx: RowDataTransaction<T>): RowNodeTransaction<T> { return this.#grid.transact(tx); }
  applyTransactionAsync(tx: RowDataTransaction<T>, callback?: (res: RowNodeTransaction<T>) => void): void { this.#grid.transactAsync(tx, callback); }
  flushAsyncTransactions(): void { this.#grid.flushAsync(); }
  refreshClientSideRowModel(step?: string): void { this.#grid.refresh(step); }
  getRowNode(id: string): RowNode<T> | undefined { return this.#grid.node(id) ?? this.#grid.groupById(id); }
  getDisplayedRowCount(): number { return this.#grid.synced().displayed; }
  getDisplayedRowAtIndex(index: number): RowNode<T> | undefined {
    const [line] = index < 0 ? [] : this.#grid.synced().window(index, 1);
    return line === undefined ? undefined : this.#grid.nodeAt(line);
  }
  getFirstDisplayedRowIndex(): number { return this.#grid.view.range()[0]; }
  getLastDisplayedRowIndex(): number { return this.#grid.view.range()[1]; }
  getRenderedNodes(): RowNode<T>[] { return this.#grid.view.renderedNodes(); }

  /** Every row in the order it was given; while grouping, groups come first, each before its rows. */
  forEachNode(callback: (node: RowNode<T>, index: number) => void): void {
    let i = 0;
    const visit = (node: number) => {
      for (const line of this.#grid.membersOf(node).slice()) {
        callback(this.#grid.nodeAt(line), i++);
        if (line < 0) visit(-1 - line);
      }
    };
    visit(0);
  }
  forEachLeafNode(callback: (node: RowNode<T>, index: number) => void): void {
    this.#grid.sourceRows().slice().forEach((line, i) => callback(this.#grid.nodeAt(line), i));
  }
  forEachNodeAfterFilter(callback: (node: RowNode<T>, index: number) => void): void {
    const e = this.#grid.synced();
    let i = 0;
    const visit = (node: number) => {
      for (const line of this.#grid.passing(node)) {
        callback(this.#grid.nodeAt(line), i++);
        if (line < 0) visit(-1 - line);
      }
    };
    if (this.#grid.groupColumns.length > 0) visit(0);
    else for (const line of e.rowsOf(0)) callback(this.#grid.nodeAt(line), i++);
  }
  forEachNodeAfterFilterAndSort(callback: (node: RowNode<T>, index: number) => void): void {
    let i = 0;
    this.#walk(0, (n) => callback(n, i++));
  }
  #walk(node: number, visit: (n: RowNode<T>) => void): void {
    for (const line of this.#grid.synced().childrenOf(node)) {
      visit(this.#grid.nodeAt(line));
      if (line < 0) this.#walk(-1 - line, visit);
    }
  }
  getCellValue({ rowNode, colKey, useFormatter }: { rowNode: RowNode<T>; colKey: ColKey<T>; useFormatter?: boolean }): any {
    const c = this.#grid.column(colKey);
    if (!c) return undefined;
    const v = c.value(rowNode);
    if (!useFormatter) return v;
    if (rowNode.group && rowNode.rowGroupColumn && c === this.#grid.autoColumn) return rowNode.rowGroupColumn.format(v, rowNode);
    // text has no formatter of its own, so there is nothing to turn a blank into
    return v == null && !c.formats ? null : c.format(v, rowNode);
  }

  // drawing
  refreshCells(params: { rowNodes?: RowNode<T>[]; columns?: ColKey<T>[]; force?: boolean } = {}): void {
    this.#grid.view.refreshCells(params.rowNodes, params.columns && this.#cols(params.columns), params.force === true);
  }
  redrawRows(params: { rowNodes?: RowNode<T>[] } = {}): void { this.#grid.view.redraw(params.rowNodes); }
  refreshHeader(): void { this.#grid.view.columnsChanged(); }
  ensureIndexVisible(index: number, position: 'top' | 'bottom' | 'middle' | null = null): void { this.#grid.view.showRow(index, position); }
  ensureNodeVisible(which: RowNode<T> | T | ((node: RowNode<T>) => boolean), position: 'top' | 'bottom' | 'middle' | null = null): void {
    let hit: RowNode<T> | undefined;
    this.forEachNodeAfterFilterAndSort((n) => { if (!hit && (typeof which === 'function' ? (which as (n: RowNode<T>) => boolean)(n) : n === which || n.data === which)) hit = n; });
    if (hit && hit.rowIndex !== null) this.ensureIndexVisible(hit.rowIndex, position);
  }
  ensureColumnVisible(key: ColKey<T>): void { const [c] = this.#cols(key); if (c) this.#grid.view.showColumn(c); }

  // columns
  getColumn(key: ColKey<T>): Column<T> | null { return this.#grid.column(key); }
  getColumns(): Column<T>[] { return this.#grid.columns.slice(); }
  getAllGridColumns(): Column<T>[] {
    const { serviceColumns, columns, pivoting, resultColumns } = this.#grid;
    return [...serviceColumns, ...(pivoting ? resultColumns : columns)];
  }
  getAllDisplayedColumns(): Column<T>[] { return this.#grid.displayedColumns; }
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
  resetColumnState(): void {
    const fresh = (c: Column<T>) => { const d = c.colDef; return {
      colId: c.colId, hide: d.hide ?? d.initialHide ?? false, width: d.width ?? d.initialWidth, flex: d.flex ?? d.initialFlex ?? null,
      sort: d.sort ?? d.initialSort ?? null, sortIndex: d.sortIndex ?? d.initialSortIndex ?? null, aggFunc: d.aggFunc ?? d.initialAggFunc ?? null,
      rowGroup: d.rowGroup ?? d.initialRowGroup ?? (d.rowGroupIndex ?? d.initialRowGroupIndex) != null, rowGroupIndex: d.rowGroupIndex ?? d.initialRowGroupIndex ?? null,
      pivot: d.pivot ?? d.initialPivot ?? (d.pivotIndex ?? d.initialPivotIndex) != null, pivotIndex: d.pivotIndex ?? d.initialPivotIndex ?? null,
      pivotSort: d.pivotSort !== undefined ? d.pivotSort : d.initialPivotSort !== undefined ? d.initialPivotSort : 'asc' as const,
    }; };
    const { columns, serviceColumns } = this.#grid;
    const defined = columns.slice().sort((a, b) => this.#definedAt(a) - this.#definedAt(b));
    this.#grid.applyState({ state: [...defined, ...serviceColumns].map(fresh), applyOrder: true });
  }
  #definedAt(c: Column<T>): number {
    const flat = (defs: any[]): any[] => defs.flatMap((d) => (d.children ? flat(d.children) : [d]));
    return flat(this.#grid.options.columnDefs ?? []).indexOf(c.userDef);
  }
  setColumnsVisible(keys: ColKey<T>[], visible: boolean): void { this.#grid.showColumns(this.#cols(keys), visible); }
  setColumnWidths(widths: { key: ColKey<T>; newWidth: number }[]): void {
    const wanted = widths.flatMap(({ key, newWidth }) => this.#cols(key).map((col) => ({ col, width: newWidth })));
    // a width outside a column's limits is refused, not rounded
    this.#grid.resizeColumns(wanted.filter(({ col, width }) => col.clamp(width) === width));
  }
  sizeColumnsToFit(): void { this.#grid.view.fitColumns(); }
  moveColumns(keys: ColKey<T>[], toIndex: number): void { this.#grid.moveColumns(this.#cols(keys), toIndex); }
  moveColumnByIndex(from: number, to: number): void { const c = this.getAllGridColumns()[from] as Column<T> | undefined; if (c) this.#grid.moveColumns([c], to); }

  // sorting and filtering
  onSortChanged(): void { this.#grid.refresh('sort'); }
  setFilterModel(model: FilterModel | null): void { this.#grid.setFilters(model); }
  getFilterModel(): FilterModel { return { ...this.#grid.filterModel }; }
  getColumnFilterModel(key: ColKey<T>): ColumnFilterModel | null { return this.#grid.filterModel[this.#grid.column(key)?.colId ?? ''] ?? null; }
  async setColumnFilterModel(key: ColKey<T>, model: ColumnFilterModel | null): Promise<void> {
    const c = this.#grid.column(key);
    if (!c) return;
    const { [c.colId]: _, ...rest } = this.#grid.filterModel;
    this.#grid.setFilters(model ? { ...rest, [c.colId]: model } : rest);
  }
  isColumnFilterPresent(): boolean { return Object.keys(this.#grid.filterModel).length > 0; }
  isAnyFilterPresent(): boolean { return this.isColumnFilterPresent() || this.#grid.externalFilter(); }
  onFilterChanged(): void { this.#grid.filterChanged(); }

  // selection
  /** The nodes in the order they were selected. */
  getSelectedNodes(): RowNode<T>[] { return this.#grid.selection.nodes(); }
  getSelectedRows(): T[] { return this.#grid.selection.nodes().filter((n) => n.data != null).map((n) => n.data!); }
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
    if (expandParents) for (let p = node.parent; p && p.level >= 0; p = p.parent) p.setExpanded(true);
    node.setExpanded(expanded);
  }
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
