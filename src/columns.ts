import type { Grid } from './grid';
import type { RowNode } from './node';
import { planFor } from './groupedit';
import { ColumnGroup } from './groups';
import type { ColDef, ColGroupDef, ColumnState, EditableCallback, IAggFunc, IAggFuncResult, HeaderLocation, SortDirection } from './types';
import { warnOnce } from './warn';

export const AUTO_COLUMN = 'ag-Grid-AutoColumn';
export const SELECTION_COLUMN = 'ag-Grid-SelectionColumn';
export type DataType = 'number' | 'text' | 'boolean' | 'date' | 'dateString' | 'object' | null;

const COL_KEYS = new Set(`colId field type cellDataType headerName headerClass headerTooltip context valueGetter valueFormatter
  valueSetter keyCreator equals refData cellRenderer cellRendererParams cellRendererSelector loadingCellRenderer loadingCellRendererParams loadingCellRendererSelector cellClass cellClassRules cellStyle hide initialHide width
  initialWidth minWidth maxWidth flex initialFlex suppressSizeToFit sortable sort initialSort sortIndex initialSortIndex sortingOrder
  comparator filter filterParams filterValueGetter floatingFilter floatingFilterComponent floatingFilterComponentParams suppressFloatingFilterButton
  suppressHeaderFilterButton getQuickFilterText dateComponent dateComponentParams rowGroup initialRowGroup rowGroupIndex initialRowGroupIndex aggFunc initialAggFunc defaultAggFunc
  pivot initialPivot pivotIndex initialPivotIndex pivotComparator pivotSort initialPivotSort pivotKeys pivotValueColumn columnGroupShow showRowGroup
  valueParser editable groupRowEditable groupRowValueSetter cellEditor cellEditorParams cellEditorSelector cellEditorPopup cellEditorPopupPosition singleClickEdit suppressPaste suppressFillHandle useValueFormatterForExport useValueParserForImport
  onCellClicked onCellDoubleClicked onCellContextMenu onCellValueChanged suppressHeaderMenuButton suppressHeaderContextMenu contextMenuItems mainMenuItems columnMenuItems allowedAggFuncs enableRowGroup enableValue enablePivot
  headerValueGetter suppressColumnsToolPanel suppressFiltersToolPanel toolPanelClass columnChooserParams menuTabs
  checkboxSelection headerCheckboxSelection headerCheckboxSelectionFilteredOnly
  headerCheckboxSelectionCurrentPageOnly showDisabledCheckboxes pinned initialPinned lockPinned lockPosition lockVisible resizable
  suppressMovable suppressAutoSize suppressNavigable suppressKeyboardEvent suppressHeaderKeyboardEvent
  rowDrag rowDragText dndSource dndSourceOnRowDrag autoHeight wrapText autoHeaderHeight wrapHeaderText enableCellChangeFlash
  headerTooltipValueGetter tooltip tooltipField tooltipValueGetter tooltipComponent tooltipComponentParams tooltipComponentSelector`.split(/\s+/));
/** Options that ask for less than gridstart already does, or that only steer features it lacks. */
const COL_QUIET = new Set(`chartDataType unSortIcon pivotTotalColumnIds`.split(/\s+/));

export class AggResult implements IAggFuncResult {
  constructor(readonly value: number | null, readonly count?: number) {}
  toNumber(): number | null { return this.value; }
  toString(): string { return this.value == null ? '' : String(this.value); }
}
/** Whether two cell values look the same; a fresh wrapper around the same average does. */
export const sameValue = (a: any, b: any): boolean =>
  a === b || (a instanceof AggResult && b instanceof AggResult && a.value === b.value) || (a !== a && b !== b);

/** A date as in 2024-02-03 or 2024-02-03T10:20:30, or null when it is anything else. */
export function readDate(text: any): Date | null {
  const [, y, m, d, h = 0, min = 0, s = 0] = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z|[+-]\d{2}(?::?\d{2})?)?)?$/.exec(String(text ?? '')) ?? [];
  if (y === undefined) return null;
  const date = new Date(2000, 0, 1);
  date.setFullYear(+y, +m - 1, +d);
  if (date.getFullYear() !== +y || date.getMonth() !== +m - 1 || date.getDate() !== +d) return null;
  date.setHours(+h < 24 ? +h : 0, +min < 60 ? +min : 0, +s < 60 ? +s : 0, 0);
  return date;
}

const own = <T>(value: T | undefined, initial: T | undefined): T | undefined => (value !== undefined ? value : initial);
const side = (pinned: ColDef['pinned']): 'left' | 'right' | null => (pinned === true || pinned === 'left' ? 'left' : pinned === 'right' ? 'right' : null);
export const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export class Column<T = any> {
  readonly isColumn = true;
  dataType: DataType = null;
  colDef: ColDef<T> = {};
  hide = false;
  width = 200;
  flex: number | null = null;
  pinned: 'left' | 'right' | null = null;
  sort: SortDirection = null;
  sortIndex: number | null = null;
  rowGroup = false;
  rowGroupIndex: number | null = null;
  aggFunc: string | IAggFunc<T> | null = null;
  /** The last one it had, which it gets back when it is made a value column again. */
  lastAggFunc: string | IAggFunc<T> | null = null;
  pivot = false;
  pivotIndex: number | null = null;
  /** The order of this column's pivot groups; undefined is ascending, null as they come. */
  pivotSort: SortDirection | undefined;
  /** The group its header is under. */
  group: ColumnGroup<T> | null = null;

  // a pivot result column: its keys, the column it totals, and the engine's number for the keys
  pivotKeys: string[] | null = null;
  valueColumn: Column<T> | null = null;
  at = -1;
  /** Whether it totals a group of pivot keys, or the whole row, instead of one full set of keys. */
  total: '' | 'group' | 'row' = '';
  /** The numbers of the columns a total is over. */
  parts: number[] = [];
  /** The value columns it is over: a group's total takes in all of them. */
  over: Column<T>[] = [];
  aggInTitle = true;

  /** Pixels from the left edge of its section, set by layout: the columns pinned to one side, or those between. */
  left = 0;
  /** Its place among the columns on display, -1 when it is not. */
  index = -1;
  /** Its place among the definitions. */
  nth = -1;
  /** Its number for screen readers, which counts hidden columns too. */
  ariaIndex = 0;
  private path: string[] | null = null;

  constructor(readonly grid: Grid<T>, readonly colId: string, public userDef: ColDef<T> | null, merged: ColDef<T>) {
    this.define(merged);
    const d = merged;
    this.hide = own(d.hide, d.initialHide) ?? false;
    this.width = own(d.width, d.initialWidth) ?? 200;
    this.flex = own(d.flex, d.initialFlex) ?? null;
    this.pinned = side(own(d.pinned, d.initialPinned));
    this.sort = own(d.sort, d.initialSort) ?? null;
    this.sortIndex = own(d.sortIndex, d.initialSortIndex) ?? null;
    this.rowGroupIndex = own(d.rowGroupIndex, d.initialRowGroupIndex) ?? null;
    this.rowGroup = own(d.rowGroup, d.initialRowGroup) ?? this.rowGroupIndex !== null;
    this.aggFunc = own(d.aggFunc, d.initialAggFunc) ?? null;
    this.pivotIndex = own(d.pivotIndex, d.initialPivotIndex) ?? null;
    this.pivot = own(d.pivot, d.initialPivot) ?? this.pivotIndex !== null;
    this.pivotSort = own(d.pivotSort, d.initialPivotSort);
    this.clampWidth();
  }

  /** A new definition for an existing column: attributes it leaves out keep their state. */
  redefine(userDef: ColDef<T> | null, merged: ColDef<T>): void {
    this.userDef = userDef;
    this.define(merged);
    const d = merged;
    if (d.hide !== undefined) this.hide = d.hide === true;
    if (d.flex !== undefined) this.flex = d.flex;
    if (d.width !== undefined && !this.flex) this.width = d.width;
    if (d.pinned !== undefined) this.pinned = side(d.pinned);
    if (d.sort !== undefined) this.sort = d.sort;
    if (d.sortIndex !== undefined) this.sortIndex = d.sortIndex;
    if (d.rowGroupIndex !== undefined) this.rowGroupIndex = d.rowGroupIndex;
    if (d.rowGroup !== undefined) this.rowGroup = d.rowGroup === true;
    else if (d.rowGroupIndex !== undefined) this.rowGroup = d.rowGroupIndex !== null;
    if (d.aggFunc !== undefined) this.aggFunc = d.aggFunc;
    if (d.pivotIndex !== undefined) this.pivotIndex = d.pivotIndex;
    if (d.pivot !== undefined) this.pivot = d.pivot === true;
    else if (d.pivotIndex !== undefined) this.pivot = d.pivotIndex !== null;
    if (d.pivotSort !== undefined) this.pivotSort = d.pivotSort;
    this.clampWidth();
  }

  private define(d: ColDef<T>): void {
    this.colDef = d;
    for (const k of Object.keys(d)) if (!COL_KEYS.has(k) && !COL_QUIET.has(k) && (d as any)[k]) warnOnce(`column option "${k}" is not supported yet`);
    for (const k of ['valueGetter', 'valueFormatter', 'valueSetter', 'valueParser'] as const)
      if (typeof d[k] === 'string') throw new Error(`gridstart: "${k}" on column "${this.colId}" must be a function; expressions are not supported`);
    this.path = d.field !== undefined && d.field.includes('.') && !this.grid.options.suppressFieldDotNotation ? d.field.split('.') : null;
  }

  clampWidth(): void { this.width = this.clamp(this.width); }
  clamp(w: number): number { return Math.max(this.getMinWidth(), Math.min(w, this.getMaxWidth())); }
  /** A width given to it ends its flex. */
  resize(width: number): void {
    if (width === this.width) return;
    this.width = width;
    this.flex = null;
  }
  pin(where: ColDef['pinned']): void { this.pinned = side(where); }

  // ── values ───────────────────────────────────────────────────────────────────────────────────

  params(node: RowNode<T> | null) {
    const { api, options } = this.grid;
    return { api, context: options.context, node, data: node?.data as any, column: this as Column<T>, colDef: this.colDef };
  }

  /** The value a row holds in this column, whatever is on display. */
  dataValue(node: RowNode<T>): any {
    const { colDef, path } = this;
    if (this.valueColumn !== null && node.rowPinned === null && !node.served) return this.valueColumn.dataValue(node);
    if (this.grid.tree !== null && this.showsGroups && node.rowPinned === null && !node.detail) return this.treeValue(node);
    if (node.data == null) return undefined;
    if (colDef.valueGetter)
      return colDef.valueGetter({ ...this.params(node), getValue: (id) => this.grid.column(id)?.dataValue(node) ?? null });
    if (colDef.field === undefined) return undefined;
    if (path === null) return (node.data as any)[colDef.field];
    let v: any = node.data;
    for (const k of path) {
      if (v == null) return undefined;
      v = v[k];
    }
    return v;
  }

  /** What a column that shows a tree has for a line: what the page says, or else its key. */
  treeValue(node: RowNode<T>): any {
    const { valueGetter, field } = this.colDef;
    if (valueGetter) return valueGetter({ ...this.params(node), getValue: (id) => this.grid.column(id)?.dataValue(node) ?? null });
    // numbers that rows only got for want of an id say nothing
    if (field === undefined || node.data == null) return this.grid.tree!.form === 'paths' || this.grid.options.getRowId ? node.key : undefined;
    return (this.path ?? [field]).reduce((v: any, k) => v?.[k], node.data);
  }

  /** What an edit starts from: a row's value, or the plain total of a group whether or not it shows. */
  held(node: RowNode<T>): any {
    if (!node.group || node.served || (!node.bare && this.aggFunc === null)) return this.dataValue(node);
    const v = node.aggData?.[this.colId];
    return v instanceof AggResult ? v.value : v;
  }
  /** How many values are in a group's average. */
  countIn(node: RowNode<T>): number { return node.aggData?.[this.colId]?.count ?? 0; }

  /** The value a line shows: a row's own, or a group's total. */
  value(node: RowNode<T>): any {
    if (this.showsGroups) {
      const shown = this.grid.groupIn(node, this);
      if (shown !== null) return shown.node.tree === 0 ? null : this.grid.tree !== null ? this.treeValue(node.footer ? shown.node : node) : shown.node.groupValue;
      return node.group ? undefined : this.dataValue(node);
    }
    if (!node.group) return this.dataValue(node);
    if (node.served) return node.blank ? undefined : this.dataValue(node);
    // a row at the head of a group has values of its own
    if (this.grid.tree !== null && (node.blank || !(this.colId in (node.aggData ?? {})))) return this.dataValue(node);
    if (node.blank) return undefined;
    if (this.pivotKeys !== null) return this.grid.pivotValue(node, this);
    return this.aggFunc !== null || this.grid.rowAgg >= 0 ? node.aggData?.[this.colId] : undefined;
  }

  filterValue(node: RowNode<T>, get = this.colDef.filterValueGetter): any {
    return get ? get({ ...this.params(node), getValue: (id) => this.grid.column(id)?.dataValue(node) ?? null }) : this.dataValue(node);
  }

  /** The formatter from the definition. One set for all columns by default gives way to the data type's own. */
  get formatter(): ColDef<T>['valueFormatter'] {
    const { valueFormatter } = this.colDef;
    if (this.pivotKeys !== null) return valueFormatter;
    const typed = this.dataType !== null && this.dataType !== 'text';
    return typed && valueFormatter === this.grid.options.defaultColDef?.valueFormatter && this.userDef?.valueFormatter === undefined ? undefined : valueFormatter;
  }

  /** Whether values of this column are shown through a formatter, its own or its type's. */
  get formats(): boolean {
    return this.formatter !== undefined || this.colDef.refData !== undefined || (this.dataType !== null && this.dataType !== 'text');
  }

  /** Text has no formatter of its own that would turn a blank into something, nor have totals. */
  formatsBlank(node: RowNode<T>): boolean {
    const { aggFunc } = this.valueColumn ?? this;
    return this.formats && (!node.group || !aggFunc || aggFunc === 'first' || aggFunc === 'last' || this.formatter !== undefined || this.colDef.refData !== undefined);
  }
  format(value: any, node: RowNode<T> | null): string { return this.formatted(value, node) ?? (value == null ? '' : String(value)); }
  /** What a formatter, the column's own or its type's, makes of a value: null if none has anything to say. */
  formatted(value: any, node: RowNode<T> | null): string | null {
    const { colDef, formatter } = this;
    if (formatter) {
      const text = formatter({ ...this.params(node), value }) as unknown;
      return text == null ? (Array.isArray(value) ? value.join(', ') : null) : String(text);
    }
    if (colDef.refData) return colDef.refData[value] ?? '';
    // a type has nothing to say about a total that is not there
    if (value == null) return this.formats && !(node?.group && (this.valueColumn ?? this).aggFunc !== null) ? '' : null;
    // functions that make totals can make anything
    const { aggFunc } = this.valueColumn ?? this;
    if (this.dataType === 'number' && node?.group && typeof value === 'string' && aggFunc !== null && aggFunc !== 'first' && aggFunc !== 'last') return null;
    // numbers of groups may come as objects, and how many there are is a number for any type
    if (this.dataType === 'number' && !(node?.group && typeof value === 'object') && (typeof value !== 'number' || Number.isNaN(value)) && !(node?.group && typeof value === 'bigint')) return 'Invalid Number';
    if (value instanceof Date && this.dataType === 'date')
      return Number.isNaN(value.getTime()) ? '' : `${pad(value.getFullYear(), 4)}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
    return this.formats ? String(value) : Array.isArray(value) ? value.join(', ') : null;
  }

  /** What rows with this value are grouped or pivoted by. Dates and objects go by what is shown of them. */
  key(value: any, node: RowNode<T>): string {
    const { keyCreator } = this.colDef;
    const key: unknown = keyCreator ? keyCreator({ ...this.params(node), value })
      : value === '' || this.dataType === null || this.dataType === 'number' || this.dataType === 'text' || this.dataType === 'boolean' ? value : this.formatted(value, node);
    return key == null ? '' : String(key);
  }

  /** What draws its values. One set for all columns gives way to the type's own, and to the look of groups. */
  get renderer(): any {
    const { cellRenderer } = this.colDef;
    const type = this.dataType === 'boolean' ? 'agCheckboxCellRenderer' : undefined;
    if (cellRenderer === undefined) return type;
    const shared = (type !== undefined || this.auto) && cellRenderer === this.grid.options.defaultColDef?.cellRenderer && (this.auto ? this.grid.options.autoGroupColumnDef : this.userDef)?.cellRenderer === undefined;
    return shared ? type : cellRenderer;
  }

  /** Makes a value for this column of text, or of a value from another one: with its own parser, or by its type. */
  parse(node: RowNode<T>, newValue: any, oldValue: any = this.dataValue(node)): any {
    const { colDef, dataType } = this;
    if (this.valueColumn !== null) return this.valueColumn.parse(node, newValue);
    // like formatters, one set for all columns gives way to the type's own
    const shared = dataType !== null && this.userDef?.valueParser === undefined && colDef.valueParser === this.grid.options.defaultColDef?.valueParser;
    if (colDef.valueParser && !shared) return colDef.valueParser({ ...this.params(node), oldValue, newValue });
    const blank = typeof newValue === 'string' && newValue.trim() === '';
    switch (dataType) {
      case 'number': return blank ? null : Number(newValue);
      case 'text': return newValue === '' || newValue == null ? null : String(newValue);
      case 'boolean': return newValue == null || blank ? null : String(newValue).toLowerCase() === 'true';
      case 'date': return newValue instanceof Date ? newValue : readDate(newValue);
      case 'dateString': return readDate(newValue) ? newValue : null;
      case 'object': return null;
      default: return newValue;
    }
  }
  /** What a cell holds after it was cleared. */
  emptied(node: RowNode<T>): any { return this.dataType === null && !this.colDef.valueParser ? null : this.parse(node, '', this.grid.view.editing.valueFor(node, this, 'edit')) ?? null; }
  /** Whether a value is of the column's type. */
  private fits(value: any): boolean {
    if (value == null) return true;
    switch (this.dataType) {
      case 'number': return typeof value === 'number';
      case 'text': return typeof value === 'string';
      case 'boolean': return typeof value === 'boolean';
      case 'date': return value instanceof Date;
      case 'dateString': return typeof value === 'string' && readDate(value) !== null;
      default: return true;
    }
  }
  private yes(what: boolean | EditableCallback<T> | undefined, node: RowNode<T>): boolean { return typeof what === 'function' ? what(this.params(node)) === true : what === true; }
  isCellEditable(node: RowNode<T>): boolean {
    if (node.bare) return this.total !== 'group' && this.yes(this.colDef.groupRowEditable, node) && planFor(this) !== null;
    return !this.service && this.yes(this.colDef.editable, node);
  }
  /** Whether a new value for a group goes on to the rows in it, which code may ask for where people cannot edit. */
  get sharesOut(): boolean { return this.total !== 'group' && (this.colDef.groupRowValueSetter != null || !!this.colDef.groupRowEditable) && planFor(this) !== null; }
  isSuppressPaste(node: RowNode<T>): boolean { return this.yes(this.colDef.suppressPaste, node); }

  /** Whether writing the value would change the cell. One of another type is turned down. */
  takes(node: RowNode<T>, newValue: any): boolean {
    if (this.valueColumn !== null) return this.valueColumn.takes(node, newValue);
    // with a setter of the page's own it is that which knows
    if (!node.bare && !this.colDef.valueSetter && this.dataValue(node) === newValue) return false;
    if (this.fits(newValue)) return true;
    warnOnce(`a ${typeof newValue} is no ${this.dataType} for column "${this.colId}"; the cell stays as it is`);
    return false;
  }

  /** Writes a cell's value back into its row's data. */
  write(node: RowNode<T>, newValue: any): boolean {
    const { colDef, path } = this;
    if (this.valueColumn !== null) return this.valueColumn.write(node, newValue);
    const oldValue = this.dataValue(node);
    if (colDef.valueSetter) return Boolean(colDef.valueSetter({ ...this.params(node), oldValue, newValue }) ?? true);
    if (colDef.field === undefined) return false;
    let at: any = node.data;
    const keys = path ?? [colDef.field];
    for (const k of keys.slice(0, -1)) at = at[k] ??= {};
    at[keys[keys.length - 1]] = newValue;
    return true;
  }

  /** Learns the column's type from its first real value, as AG Grid does. */
  infer(nodes: Iterable<RowNode<T>>): void {
    const { cellDataType, field } = this.colDef;
    if (typeof cellDataType === 'string') { this.dataType = cellDataType as DataType; return; }
    if (cellDataType === false || field === undefined || this.colDef.valueGetter) return;
    for (const node of nodes) {
      const v = this.dataValue(node);
      if (v == null) continue;
      this.dataType = typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'boolean' : v instanceof Date ? 'date'
        : typeof v === 'string' ? (/^\d{4}-\d{2}-\d{2}$/.test(v) ? 'dateString' : 'text') : 'object';
      return;
    }
  }

  // ── what AG Grid's Column offers ─────────────────────────────────────────────────────────────

  getColId(): string { return this.colId; }
  getId(): string { return this.colId; }
  getUniqueId(): string { return this.colId; }
  getColDef(): ColDef<T> { return this.colDef; }
  getUserProvidedColDef(): ColDef<T> | null { return this.userDef; }
  getActualWidth(): number { return this.width; }
  getLeft(): number { return this.left; }
  getFlex(): number | null { return this.flex; }
  isVisible(): boolean { return !this.hide && !this.grid.tucked(this); }
  isSortable(): boolean { return this.colDef.sortable !== false; }
  getSort(): SortDirection { return this.sort; }
  getSortIndex(): number | null { return this.sortIndex; }
  getAggFunc(): string | IAggFunc<T> | null { return this.aggFunc; }
  isRowGroupActive(): boolean { return this.rowGroup; }
  isValueActive(): boolean { return this.aggFunc !== null; }
  isFilterActive(): boolean { return this.grid.filters.isActive(this); }
  isFilterAllowed(): boolean { return this.grid.filters.allows(this); }
  isPivotActive(): boolean { return this.pivot; }
  isPrimary(): boolean { return this.pivotKeys === null; }
  /** Whether the group column has something to show in rows too. */
  get valueless(): boolean { return this.colDef.field === undefined && this.colDef.valueGetter === undefined && !this.showsGroups; }
  get ownValues(): boolean { return this.colDef.field !== undefined || this.colDef.valueGetter !== undefined; }
  /** Whether it is a group column that the grid made. */
  get auto(): boolean { return this.colId.startsWith(AUTO_COLUMN) && this.userDef === null; }
  /** Whether it says which groups there are, and of which columns. */
  get showsGroups(): boolean { return !!this.colDef.showRowGroup; }
  shows(by: Column<T> | null): boolean { const { showRowGroup } = this.colDef; return by !== null && (showRowGroup === true || showRowGroup === by.colId); }
  isRowGroupDisplayed(colId: string): boolean { const { showRowGroup } = this.colDef; return showRowGroup === true || showRowGroup === colId; }
  /** Whether the grid made it for itself: a group column or the one with the checkboxes. */
  get service(): boolean { return this.auto || this.colId === SELECTION_COLUMN; }
  getOriginalParent(): ColumnGroup<T> | null { return this.group; }
  getMinWidth(): number { return this.colDef.minWidth ?? 36; }
  getMaxWidth(): number { return this.colDef.maxWidth ?? Infinity; }
  isResizable(): boolean { return this.colDef.resizable !== false; }
  /** Neither held in place nor bound to stay where it is. */
  isMovable(): boolean { return !this.grid.options.suppressMovableColumns && !this.colDef.suppressMovable && !this.colDef.lockPosition; }
  isSuppressNavigable(node: RowNode<T>): boolean {
    const no = this.colDef.suppressNavigable;
    return typeof no === 'function' ? no(this.params(node) as any) : no === true;
  }
  isPinned(): boolean { return this.pinned !== null; }
  isPinnedLeft(): boolean { return this.pinned === 'left'; }
  isPinnedRight(): boolean { return this.pinned === 'right'; }
  getPinned(): 'left' | 'right' | null { return this.pinned; }

  get name(): string { return this.nameAt('header'); }
  /** What it is called in some place, for definitions that make a difference. */
  nameAt(location: HeaderLocation): string {
    const { colDef, grid: { api, options: { context } } } = this;
    const { headerValueGetter: f, headerName, field } = colDef;
    if (typeof f === 'function') return String(f({ colDef, column: this, columnGroup: null, providedColumnGroup: null, location, api, context } as any) ?? '');
    return headerName ?? (field === undefined ? '' : words(field));
  }

  /** The header's text: "sum(Price)" for a totalled column while grouping or pivoting. */
  title(location: HeaderLocation = 'header'): string {
    const name = this.nameAt(location);
    const f = this.pivotKeys !== null ? (this.aggInTitle ? this.valueColumn?.aggFunc ?? null : null) : this.showsGroups || !(this.grid.pivotMode || this.grid.grouped) ? null : this.aggFunc;
    if (f === null || this.grid.options.suppressAggFuncInHeader) return name;
    return `${typeof f === 'string' ? f : 'func'}(${name})`;
  }

  state(): ColumnState {
    const { grid } = this;
    const at = grid.groupColumns.indexOf(this);
    const pivotAt = grid.pivotColumns.indexOf(this);
    return {
      colId: this.colId, width: this.width, hide: !this.isVisible(), pinned: this.pinned, sort: this.sort, sortIndex: this.sortIndex,
      aggFunc: this.aggFunc, rowGroup: this.rowGroup, rowGroupIndex: at < 0 ? null : at,
      pivot: this.pivot, pivotIndex: pivotAt < 0 ? null : pivotAt, pivotSort: this.pivotSort === undefined ? 'asc' : this.pivotSort, flex: this.flex,
    };
  }
}

/** "myLongField" and "my.long.field" both read as words. */
function words(field: string): string {
  return field.split('.').filter(Boolean).map((part) => {
    const s = part.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
    return s.split(' ').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  }).join(' ');
}

export function mergeDef<T>(grid: Grid<T>, d: ColDef<T>): ColDef<T> {
  const { defaultColDef = {}, columnTypes = {} } = grid.options;
  const types = d.type ?? defaultColDef.type;
  const merged: ColDef<T> = { ...defaultColDef };
  for (const name of typeof types === 'string' ? types.split(',').map((s) => s.trim()) : types ?? []) {
    const type = columnTypes[name] ?? (name === 'rightAligned' || name === 'numericColumn' ? RIGHT : undefined);
    if (type) Object.assign(merged, type);
    else warnOnce(`column type "${name}" is not defined`);
  }
  for (const [k, v] of Object.entries(d)) if (v !== undefined) (merged as any)[k] = v;
  // how the group column sorts is a matter of the columns it stands for
  const auto = grid.options.autoGroupColumnDef;
  if (d.rowGroup && auto && !auto.comparator) {
    if (auto.sort !== undefined) merged.sort = auto.sort;
    if (auto.initialSort !== undefined) merged.initialSort = auto.initialSort;
  }
  return merged;
}
const RIGHT: ColDef = { cellClass: 'ag-right-aligned-cell', headerClass: 'ag-right-aligned-header' };

const GROUP_KEYS = new Set(['headerName', 'groupId', 'children', 'headerClass', 'headerTooltip', 'tooltipComponent', 'tooltipComponentParams', 'autoHeaderHeight', 'wrapHeaderText', 'openByDefault', 'columnGroupShow', 'pivotKeys', 'marryChildren', 'suppressHeaderContextMenu', 'mainMenuItems', 'columnMenuItems', 'headerValueGetter', 'suppressColumnsToolPanel', 'suppressFiltersToolPanel', 'toolPanelClass']);

/** Columns and groups for new definitions, keeping the state of those that were there before. */
export function buildColumns<T>(grid: Grid<T>, defs: (ColDef<T> | ColGroupDef<T>)[], before: Column<T>[], groupsBefore: Map<string, ColumnGroup<T>>): { columns: Column<T>[]; groups: Map<string, ColumnGroup<T>> } {
  const old = new Map(before.map((c) => [c.colId, c]));
  const taken = new Set<string>();
  const wanted = new Set<string>();
  const want = (d: ColDef<T> | ColGroupDef<T>): void => {
    if ('children' in d) d.children.forEach(want);
    else if ((d.colId ?? d.field) !== undefined) wanted.add((d.colId ?? d.field)!);
  };
  defs.forEach(want);
  // numbers go to columns and groups without a name, in the order they are met
  const unique = (want: string | undefined) => {
    for (let i = 0; ; i++) {
      const id = want === undefined ? String(i) : i === 0 ? want : `${want}_${i}`;
      if (taken.has(id) || (want === undefined && wanted.has(id))) continue;
      taken.add(id);
      return id;
    }
  };
  const groups = new Map<string, ColumnGroup<T>>();
  const cols: Column<T>[] = [];
  const build = (d: ColDef<T> | ColGroupDef<T>, parent: ColumnGroup<T> | null): Column<T> | ColumnGroup<T> => {
    if ('children' in d) {
      const def: ColGroupDef<T> = { ...grid.options.defaultColGroupDef, ...d };
      for (const [k, v] of Object.entries(def)) if (!GROUP_KEYS.has(k) && v) warnOnce(`column group option "${k}" is not supported yet`);
      const id = unique(def.groupId);
      const known = groupsBefore.get(id);
      const g = known ?? new ColumnGroup<T>(id, def, grid);
      g.def = def;
      g.parent = parent;
      g.children = d.children.map((x) => build(x, g));
      groups.set(id, g);
      return g;
    }
    const c = column(d);
    c.group = parent;
    c.nth = cols.length;
    cols.push(c);
    return c;
  };
  const column = (d: ColDef<T>): Column<T> => {
    const id = unique(d.colId ?? d.field);
    const known = old.get(id);
    const merged = mergeDef(grid, d);
    if (!known) return new Column(grid, id, d, merged);
    known.redefine(d, merged);
    return known;
  };
  for (const d of defs) build(d, null);
  if (!grid.options.maintainColumnOrder) return { columns: cols, groups };
  const kept = before.filter((c) => cols.includes(c));
  return { columns: [...kept, ...cols.filter((c) => !kept.includes(c))], groups };
}
