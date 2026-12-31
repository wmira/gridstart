/** The public surface: the names and shapes AG Grid documents, for the part gridstart supports. */
import type { Column } from './columns';
import type { GridApi } from './api';
import type { ColumnGroup } from './groups';
import type { RowNode } from './node';
import type { Theme } from './theme';

export type { Column, ColumnGroup, GridApi, RowNode };
export type IRowNode<T = any> = RowNode<T>;

export interface GridCommon<T = any, C = any> { api: GridApi<T>; context: C }
export type SortDirection = 'asc' | 'desc' | null;
export type ColKey<T = any> = string | ColDef<T> | Column<T>;

export interface ValueParams<T = any> extends GridCommon<T> {
  node: RowNode<T> | null;
  data: T | undefined;
  column: Column<T>;
  colDef: ColDef<T>;
}
export interface ValueGetterParams<T = any> extends ValueParams<T> { data: T; getValue(colId: string): any }
export interface ValueFormatterParams<T = any, V = any> extends ValueParams<T> { value: V }
export interface ValueSetterParams<T = any, V = any> extends ValueParams<T> { data: T; oldValue: V; newValue: V }
export interface KeyCreatorParams<T = any, V = any> extends ValueParams<T> { value: V }
export interface ValueParserParams<T = any, V = any> extends ValueParams<T> { oldValue: V; newValue: any }
export interface GroupRowValueSetterParams<T = any> extends ValueParams<T> {
  node: RowNode<T>;
  oldValue: any;
  newValue: any;
  /** What asked for it, such as `edit`, `paste` or `undo`. */
  eventSource: string | undefined;
  valueChanged: boolean;
  /** The rows or groups right in the group that its total is made of. */
  aggregatedChildren: RowNode<T>[];
}
/** Returns false if nothing changed. */
export type GroupRowValueSetterFunc<T = any> = (params: GroupRowValueSetterParams<T>) => boolean | void;
export type GroupRowValueSetterDistribution = 'uniform' | 'percentage' | 'increment' | 'overwrite';
export interface DistributionGetValueParams<T = any> extends ValueParams<T> { node: RowNode<T>; groupParams: GroupRowValueSetterParams<T> }
export interface DistributionSetValueParams<T = any> extends DistributionGetValueParams<T> { value: any }
export interface GroupRowValueSetterDistributionOptions {
  distribution?: GroupRowValueSetterDistribution | boolean | null;
  /** How many decimals rows get. What rounding leaves over goes to the first ones. */
  precision?: number | false;
  getValue?: (params: DistributionGetValueParams) => unknown;
  /** Returns whether it changed anything. */
  setValue?: (params: DistributionSetValueParams) => boolean;
}
export type GroupRowValueSetterDistributionEntry<T = any> = GroupRowValueSetterDistribution | GroupRowValueSetterDistributionOptions | GroupRowValueSetterFunc<T> | boolean | null | undefined;
export interface GroupRowValueSetterOptions<T = any> extends Omit<GroupRowValueSetterDistributionOptions, 'distribution'> {
  /** One way for all, or one by the name of each function that makes totals. */
  distribution?: GroupRowValueSetterDistribution | boolean | null | Record<string, GroupRowValueSetterDistributionEntry<T>>;
  /** For functions that `distribution` does not name. */
  default?: GroupRowValueSetterDistributionEntry<T>;
}
export type EditableCallback<T = any> = (params: ValueParams<T>) => boolean;
export interface CellClassParams<T = any, V = any> extends ValueParams<T> { value: V; rowIndex: number }
export type TooltipLocation = 'cell' | 'cellEditor' | 'fullWidthRow' | 'header' | 'headerGroup' | 'listItem' | 'menu' | 'setFilterValue' | (string & {});
export interface ITooltipParams<T = any, V = any> extends GridCommon<T> {
  /** What shows it. */
  location: TooltipLocation;
  /** The value of the cell or the name of the header, and for a component what the tooltip says. */
  value?: V | null;
  valueFormatted?: string | null;
  colDef?: ColDef<T> | ColGroupDef<T> | null;
  column?: Column<T> | ColumnGroup<T>;
  rowIndex?: number;
  node?: RowNode<T>;
  data?: T;
  hideTooltipCallback?: () => void;
}
/** True says the value as it is shown, false nothing. */
export type TooltipDefinition<T = any, V = any> = boolean | string | ((params: ITooltipParams<T, V>) => any);
export interface ITooltipComp<T = any> { init?(params: ITooltipParams<T>): void | Promise<void>; getGui(): HTMLElement; destroy?(): void }

export interface FlashCellsParams<T = any> {
  rowNodes?: RowNode<T>[];
  columns?: (string | Column<T>)[];
  flashDuration?: number;
  fadeDuration?: number;
}
export interface ICellRendererParams<T = any, V = any> extends GridCommon<T> {
  value: V;
  valueFormatted: string | null;
  data: T | undefined;
  node: RowNode<T>;
  colDef: ColDef<T>;
  column: Column<T>;
  eGridCell: HTMLElement;
  eParentOfValue: HTMLElement;
  getValue(): V;
  setValue(value: V): void;
  formatValue(value: V): string;
  refreshCell(): void;
  /** Gives the cell a tooltip that goes before the one of its column, and may say when it shows. */
  setTooltip(value: any, shouldDisplayTooltip?: () => boolean): void;
  /** Has the row be dragged by an element as well, once the mouse went `dragStartPixels` with it. `value` is what it says meanwhile, for full width rows. */
  registerRowDragger(rowDraggerElement: HTMLElement, dragStartPixels?: number, value?: string, suppressVisibilityChange?: boolean): void;
  [extra: string]: any;
}
export interface ICellRendererComp<T = any> {
  init?(params: ICellRendererParams<T>): void;
  getGui(): HTMLElement;
  refresh(params: ICellRendererParams<T>): boolean;
  destroy?(): void;
}
export interface CellRendererSelectorResult { component?: any; params?: any }
export interface CellEditorSelectorResult { component?: any; params?: any; popup?: boolean; popupPosition?: 'over' | 'under' }
export interface ICellEditorParams<T = any, V = any> extends GridCommon<T> {
  /** What the cell holds. */
  value: V | null | undefined;
  /** The key that started the edit, if one did. */
  eventKey: string | null;
  column: Column<T>;
  colDef: ColDef<T>;
  rowIndex: number;
  node: RowNode<T>;
  data: T | undefined;
  /** Of a row being edited only the cell it was started in is to take the focus. */
  cellStartedEdit: boolean;
  /** Hands a key press on to the grid, from an editor that keeps them from it. */
  onKeyDown(event: KeyboardEvent): void;
  stopEditing(suppressNavigateAfterEdit?: boolean, event?: Event): void;
  eGridCell: HTMLElement;
  parseValue(value: any): V | null | undefined;
  formatValue(value: V | null | undefined): any;
  /** Asks the editors again what is wrong. */
  validate(): void;
  [extra: string]: any;
}
/** An editor of the page's own. Its name goes by AG Grid's. */
export interface ICellEditorComp<T = any, V = any> {
  init?(params: ICellEditorParams<T, V>): void;
  getGui(): HTMLElement;
  getValue(): V | null | undefined;
  /** It is in the page now, and may take the focus. */
  afterGuiAttached?(): void;
  destroy?(): void;
  /** True to have it neither shown nor started. */
  isCancelBeforeStart?(): boolean;
  /** True to have its value dropped. */
  isCancelAfterEnd?(): boolean;
  /** The focus came to its cell, or left it, while the whole row is being edited. */
  focusIn?(): void;
  focusOut?(): void;
  isPopup?(): boolean;
  getPopupPosition?(): 'over' | 'under' | undefined;
  /** The cell's value was changed from outside. */
  refresh?(params: ICellEditorParams<T, V>): void;
  /** What is wrong with the value, if anything, and the element to mark for it. */
  getValidationErrors?(): string[] | null;
  getValidationElement?(tooltip: boolean): HTMLElement;
}
export interface ICellEditorValidationError<T = any> { column: Column<T>; rowIndex: number; rowPinned: 'top' | 'bottom' | null; messages: string[] | null }
export interface EditingCellPosition<T = any> extends RowPosition { column: Column<T>; colId: string; colKey: string | Column<T>; newValue: any; oldValue: any; state: 'editing' | 'changed' }
export interface GetFullRowEditValidationErrorsParams<T = any> extends GridCommon<T> { editorsState: { column: Column<T>; colId: string; rowIndex: number | null; rowPinned: 'top' | 'bottom' | null; oldValue: any; newValue: any }[] }
export type ICellRendererFunc<T = any> = (params: ICellRendererParams<T>) => HTMLElement | string | number | null | undefined;
export type CellRenderer<T = any> = string | ICellRendererFunc<T> | (new () => ICellRendererComp<T>);
export type CellStyle = Record<string, string | number>;

/** What `avg` and `count` produce: a value that knows how many rows are behind it. */
export interface IAggFuncResult { value: number | null; count?: number; toString(): string; toNumber(): number | null }
export interface IAggFuncParams<T = any, V = any> extends GridCommon<T> {
  values: (V | null)[];
  column: Column<T>;
  /** While pivoting, the column the total is for. */
  pivotResultColumn?: Column<T>;
  colDef: ColDef<T>;
  rowNode: RowNode<T>;
  data: any;
  aggregatedChildren: RowNode<T>[];
}
export type IAggFunc<T = any, V = any> = (params: IAggFuncParams<T, V>) => any;
export type Comparator<T = any> = (valueA: any, valueB: any, nodeA: RowNode<T>, nodeB: RowNode<T>, isDescending: boolean) => number;

export interface SuppressKeyboardEventParams<T = any> extends ValueParams<T> { event: KeyboardEvent; editing: boolean }
export interface SuppressHeaderKeyboardEventParams<T = any> extends GridCommon<T> { event: KeyboardEvent; column: Column<T> | ColumnGroup<T>; colDef: ColDef<T> | ColGroupDef<T>; headerRowIndex: number }

export interface ColDef<T = any, V = any> {
  colId?: string;
  field?: string;
  type?: string | string[];
  cellDataType?: boolean | string;
  headerName?: string;
  headerValueGetter?: (params: HeaderValueGetterParams<T>) => string;
  headerClass?: string | string[] | ((params: any) => string | string[] | undefined);
  headerTooltip?: TooltipDefinition<T, V>;
  headerTooltipValueGetter?: (params: ITooltipParams<T, V>) => any;
  tooltip?: TooltipDefinition<T, V>;
  tooltipField?: string;
  tooltipValueGetter?: (params: ITooltipParams<T, V>) => any;
  /** A class of your own, or the name of one in `components`. */
  tooltipComponent?: any;
  tooltipComponentParams?: any;
  tooltipComponentSelector?: (params: ITooltipParams<T, V>) => { component?: any; params?: any } | undefined;
  context?: any;

  valueGetter?: (params: ValueGetterParams<T>) => V;
  valueFormatter?: (params: ValueFormatterParams<T, V>) => string;
  valueSetter?: (params: ValueSetterParams<T, V>) => boolean;
  /** Makes a value of what was pasted, filled in or typed. Without one it goes by the data type. */
  valueParser?: (params: ValueParserParams<T, V>) => any;
  editable?: boolean | EditableCallback<T>;
  /** The same for groups, whose rows share what is typed there. */
  groupRowEditable?: boolean | EditableCallback<T>;
  /** How they share it. `true` goes by the total: rows get equal parts of a sum, and all of an average. */
  groupRowValueSetter?: boolean | GroupRowValueSetterFunc<T> | GroupRowValueSetterOptions<T>;
  /** What values are typed in: one of the grid's own by its name, one of `components`, or a class. By default it goes by the data type. */
  cellEditor?: any;
  cellEditorParams?: any;
  cellEditorSelector?: (params: ICellEditorParams<T, V>) => CellEditorSelectorResult | undefined;
  /** Shows it over the cell, or below it, rather than in it. */
  cellEditorPopup?: boolean;
  cellEditorPopupPosition?: 'over' | 'under';
  singleClickEdit?: boolean;
  suppressPaste?: boolean | EditableCallback<T>;
  /** Lights up cells for a moment when their value changes. */
  enableCellChangeFlash?: boolean;
  /** Rows can be dragged by a handle in this column. */
  rowDrag?: boolean | CheckboxCallback<T>;
  /** What it says beside the mouse while rows are dragged. */
  rowDragText?: RowDragTextFunc<T>;
  /** A handle for the browser's own drag and drop, which takes the row's data as JSON to other pages, or what `dndSourceOnRowDrag` says. */
  dndSource?: boolean | CheckboxCallback<T>;
  dndSourceOnRowDrag?: (params: GridCommon<T> & { rowNode: RowNode<T>; dragEvent: DragEvent }) => void;
  /** No fill handle on its cells. */
  suppressFillHandle?: boolean;
  /** False copies the values as they are. */
  useValueFormatterForExport?: boolean;
  /** False pastes text as it is. */
  useValueParserForImport?: boolean;
  keyCreator?: (params: KeyCreatorParams<T, V>) => string;
  /** Shows the groups of the column with this id, or with true those of every column. */
  showRowGroup?: string | boolean;
  equals?: (a: V, b: V) => boolean;
  refData?: Record<string, string>;

  cellRenderer?: CellRenderer<T>;
  cellRendererParams?: any;
  /** Picks a renderer cell by cell; without one the cell has the column's own. */
  cellRendererSelector?: (params: ICellRendererParams<T>) => CellRendererSelectorResult | undefined;
  /** What a cell shows until its row has come from a server. */
  loadingCellRenderer?: any;
  loadingCellRendererParams?: any;
  loadingCellRendererSelector?: (params: ICellRendererParams<T>) => CellRendererSelectorResult | undefined;
  cellClass?: string | string[] | ((params: CellClassParams<T, V>) => string | string[] | null | undefined);
  cellClassRules?: Record<string, (params: CellClassParams<T, V>) => boolean>;
  cellStyle?: CellStyle | ((params: CellClassParams<T, V>) => CellStyle | null | undefined);

  hide?: boolean | null;
  initialHide?: boolean;
  /** Keeps the column at one side while the others scroll; `true` is the left one. */
  pinned?: boolean | 'left' | 'right' | null;
  initialPinned?: boolean | 'left' | 'right';
  /** Keeps its header to one row next to groups, in exports too. */
  suppressSpanHeaderHeight?: boolean;
  /** Nobody can pin or unpin it by dragging, and it stays pinned however narrow the grid gets. */
  lockPinned?: boolean;
  /** Keeps it before or after all others. */
  lockPosition?: boolean | 'left' | 'right';
  /** Dragging it out of the grid does not hide it. */
  lockVisible?: boolean;
  suppressMovable?: boolean;
  resizable?: boolean;
  suppressAutoSize?: boolean;
  /** Arrow keys and Tab pass over its cells. */
  suppressNavigable?: boolean | ((params: ValueParams<T>) => boolean);
  /** Makes rows as high as what is in this column needs. */
  autoHeight?: boolean;
  /** Goes on to the next line where a value does not fit on one. */
  wrapText?: boolean;
  /** The same for the header, and the row of headers it is in. */
  autoHeaderHeight?: boolean;
  wrapHeaderText?: boolean;
  /** Return true to have the grid leave a key press alone. */
  suppressKeyboardEvent?: (params: SuppressKeyboardEventParams<T>) => boolean;
  suppressHeaderKeyboardEvent?: (params: SuppressHeaderKeyboardEventParams<T>) => boolean;
  width?: number;
  initialWidth?: number;
  minWidth?: number;
  maxWidth?: number;
  flex?: number | null;
  initialFlex?: number;
  suppressSizeToFit?: boolean;

  sortable?: boolean;
  /** Shows an icon in the header while the column is not sorted, too. */
  unSortIcon?: boolean;
  sort?: SortDirection;
  initialSort?: SortDirection;
  sortIndex?: number | null;
  initialSortIndex?: number;
  sortingOrder?: SortDirection[];
  comparator?: Comparator<T> | { default?: Comparator<T> };

  filter?: any;
  filterParams?: any;
  /** Shows an input under the header, or what the filter says. */
  floatingFilter?: boolean;
  floatingFilterComponent?: any;
  floatingFilterComponentParams?: any;
  suppressFloatingFilterButton?: boolean;
  suppressHeaderFilterButton?: boolean;
  /** What the quick filter finds in this column. */
  getQuickFilterText?: (params: GetQuickFilterTextParams<T>) => string;
  dateComponent?: any;
  dateComponentParams?: any;
  filterValueGetter?: (params: ValueGetterParams<T>) => any;

  rowGroup?: boolean | null;
  initialRowGroup?: boolean;
  rowGroupIndex?: number | null;
  initialRowGroupIndex?: number;
  aggFunc?: string | IAggFunc<T, V> | null;
  initialAggFunc?: string | IAggFunc<T, V>;

  pivot?: boolean | null;
  initialPivot?: boolean;
  pivotIndex?: number | null;
  initialPivotIndex?: number;
  /** Orders this column's pivot groups by their keys; without it they are in the order of their header names. */
  pivotComparator?: (keyA: string, keyB: string) => number;
  pivotSort?: SortDirection;
  initialPivotSort?: SortDirection;
  /** On pivot result columns, set by the grid: the keys and the column totalled. */
  pivotKeys?: string[];
  /** What it is totalled with when it is made a value column without saying how; "sum" by default. */
  defaultAggFunc?: string;
  /** On a total's column: the ids of the columns it is over. */
  pivotTotalColumnIds?: string[];
  pivotValueColumn?: Column<T>;
  /** Shows the column only while its group is open, or only while it is closed. */
  columnGroupShow?: 'open' | 'closed';

  /** From before `rowSelection` was an object; without effect next to one. */
  checkboxSelection?: boolean | CheckboxCallback<T>;
  showDisabledCheckboxes?: boolean;
  headerCheckboxSelection?: boolean | ((params: GridCommon<T> & { column: Column<T>; colDef: ColDef<T> }) => boolean);
  headerCheckboxSelectionFilteredOnly?: boolean;
  headerCheckboxSelectionCurrentPageOnly?: boolean;

  onCellClicked?: (event: any) => void;
  onCellDoubleClicked?: (event: any) => void;
  onCellContextMenu?: (event: any) => void;
  onCellValueChanged?: (event: any) => void;

  /** What people may do with it in the panels and menus. */
  enableRowGroup?: boolean;
  enablePivot?: boolean;
  suppressColumnsToolPanel?: boolean;
  suppressFiltersToolPanel?: boolean;
  toolPanelClass?: ToolPanelClass<T>;
  columnChooserParams?: ColumnChooserParams<T>;
  /** Which tabs its menu has with `columnMenu: 'legacy'`, in this order. */
  menuTabs?: ColumnMenuTab[];
  enableValue?: boolean;
  /** What they may total it with; anything unless given. */
  allowedAggFuncs?: string[];
  suppressHeaderMenuButton?: boolean;
  suppressHeaderContextMenu?: boolean;
  /** What is in the menu on its cells. */
  contextMenuItems?: MenuItems<T> | GetContextMenuItems<T>;
  /** What is in the menu on its header, there only or also in the lists of columns. */
  mainMenuItems?: MenuItems<T> | GetMainMenuItems<T>;
  columnMenuItems?: MenuItems<T> | GetColumnMenuItems<T>;
}
export interface ColGroupDef<T = any> {
  headerName?: string;
  headerValueGetter?: (params: HeaderValueGetterParams<T>) => string;
  groupId?: string;
  /** Leaves it and its columns out of the panel with the columns. */
  suppressColumnsToolPanel?: boolean;
  suppressFiltersToolPanel?: boolean;
  toolPanelClass?: ToolPanelClass<T>;
  children: (ColDef<T> | ColGroupDef<T>)[];
  headerClass?: string | string[] | ((params: any) => string | string[] | undefined);
  headerTooltip?: TooltipDefinition<T>;
  tooltipComponent?: any;
  tooltipComponentParams?: any;
  autoHeaderHeight?: boolean;
  wrapHeaderText?: boolean;
  openByDefault?: boolean;
  columnGroupShow?: 'open' | 'closed';
  /** Its columns stay side by side. */
  marryChildren?: boolean;
  suppressHeaderContextMenu?: boolean;
  mainMenuItems?: MenuItems<T> | GetMainMenuItems<T>;
  columnMenuItems?: MenuItems<T> | GetColumnMenuItems<T>;
  /** On pivot result groups, set by the grid. */
  pivotKeys?: string[];
}

export interface ColumnStateParams {
  hide?: boolean | null;
  pinned?: boolean | 'left' | 'right' | null;
  width?: number | null;
  flex?: number | null;
  sort?: SortDirection;
  sortIndex?: number | null;
  aggFunc?: string | IAggFunc | null;
  rowGroup?: boolean | null;
  rowGroupIndex?: number | null;
  pivot?: boolean | null;
  pivotIndex?: number | null;
  pivotSort?: SortDirection;
}
export interface ColumnState extends ColumnStateParams { colId: string }
export interface ApplyColumnStateParams { state?: ColumnState[]; applyOrder?: boolean; defaultState?: ColumnStateParams }

/** A way to compare of the page's own. */
export interface FilterOptionDef {
  displayKey: string;
  displayName: string;
  predicate?: (filterValues: any[], cellValue: any, params?: any) => boolean;
  /** One if left out, and two at most. */
  numberOfInputs?: number;
}
export interface SimpleFilterModel {
  filterType?: string;
  type?: string | null;
  filter?: any;
  filterTo?: any;
  dateFrom?: string | null;
  dateTo?: string | null;
}
export interface CombinedFilterModel { filterType?: string; operator: 'AND' | 'OR'; conditions: SimpleFilterModel[] }
export interface SetFilterModel { filterType?: 'set'; values: (string | null)[] }
/** The models of the filters in a multi filter, in their order, with null for those that do not filter. */
export interface MultiFilterModel { filterType?: 'multi'; filterModels: any[] | null }
export type ColumnFilterModel = SimpleFilterModel | CombinedFilterModel | SetFilterModel | MultiFilterModel;
/** One of the filters in a multi filter. */
export interface MultiFilterDef<T = any> {
  filter?: any;
  filterParams?: any;
  /** All of it at once, or behind a line to press. 'inline' by default. */
  display?: 'inline' | 'accordion' | 'subMenu';
  /** What the line to press says. */
  title?: string;
  floatingFilterComponent?: any;
  floatingFilterComponentParams?: any;
  filterValueGetter?: ColDef<T>['filterValueGetter'];
}
/** The `filterParams` of 'agMultiColumnFilter'. */
export interface MultiFilterParams<T = any> { filters?: MultiFilterDef<T>[]; readOnly?: boolean }
export type FilterModel = Record<string, ColumnFilterModel>;

export interface RowDataTransaction<T = any> { add?: T[] | null; addIndex?: number | null; remove?: T[] | null; update?: T[] | null }
export interface RowNodeTransaction<T = any> { add: RowNode<T>[]; remove: RowNode<T>[]; update: RowNode<T>[] }

export type CheckboxCallback<T = any> = (params: ValueParams<T> & { node: RowNode<T> }) => boolean;
export type SelectAllMode = 'all' | 'filtered' | 'currentPage';
export type DataValueFrom = 'data' | 'value' | 'data-raw' | 'edit' | 'batch';
export type SelectionSource = 'api' | 'apiSelectAll' | 'apiSelectAllFiltered' | 'apiSelectAllCurrentPage' | 'checkboxSelected' | 'rowClicked' | 'rowDataChanged'
  | 'masterDetail' | 'rowGroupChanged' | 'selectableChanged' | 'spaceKey' | 'keyboardSelectAll' | 'uiSelectAll' | 'uiSelectAllFiltered' | 'uiSelectAllCurrentPage';
interface CommonRowSelection<T> {
  /** Whether selecting a master row selects the rows in its detail, and the other way around. */
  masterSelects?: 'self' | 'detail';
  /** Clicking a row selects it, Ctrl-clicking deselects it, or both. */
  enableClickSelection?: boolean | 'enableSelection' | 'enableDeselection';
  /** Clicks add to the selection without Ctrl. */
  enableSelectionWithoutKeys?: boolean;
  checkboxes?: boolean | CheckboxCallback<T>;
  checkboxLocation?: 'selectionColumn' | 'autoGroupColumn';
  hideDisabledCheckboxes?: boolean;
  isRowSelectable?: (node: RowNode<T>) => boolean;
}
export interface SingleRowSelectionOptions<T = any> extends CommonRowSelection<T> { mode: 'singleRow'; copySelectedRows?: boolean }
export interface MultiRowSelectionOptions<T = any> extends CommonRowSelection<T> {
  mode: 'multiRow';
  /** Whether selecting a group selects just that line, all rows in it, or those that pass the filter. */
  groupSelects?: 'self' | 'descendants' | 'filteredDescendants';
  selectAll?: SelectAllMode;
  headerCheckbox?: boolean;
  /** Only matters next to cell selection; without it Ctrl+A selects rows anyway. */
  ctrlASelectsRows?: boolean;
  /** Copying takes the selected rows before selected cells. */
  copySelectedRows?: boolean;
}
export type RowSelectionOptions<T = any> = SingleRowSelectionOptions<T> | MultiRowSelectionOptions<T>;

export interface GridEvent<T = any> extends GridCommon<T> { type: string; [extra: string]: any }
export type GridListener<T = any> = (event: GridEvent<T>) => void;
export interface RowClassParams<T = any> extends GridCommon<T> { data: T | undefined; node: RowNode<T>; rowIndex: number }

/** A cell by its place: whatever row gets there has it from then on. */
export type RowDropPosition = 'above' | 'inside' | 'below' | 'none';
export interface RowDragItem<T = any> { rowNode?: RowNode<T>; rowNodes?: RowNode<T>[]; columns?: Column<T>[]; defaultTextValue: any }
export type RowDragTextFunc<T = any> = (params: RowDragItem<T>, dragItemCount: number) => string;
/** Rows over a place where they could go. */
export interface RowDraggingEvent<T = any> extends GridCommon<T> {
  event: MouseEvent;
  /** Where the mouse is in `dropZoneTarget`. */
  x: number;
  y: number;
  vDirection: 'up' | 'down' | null;
  hDirection: 'left' | 'right' | null;
  initialSourcePointerOffsetX: number;
  initialSourcePointerOffsetY: number;
  dragSource: { type: number; eElement: HTMLElement; dragSourceDomDataKey: string; dragStartPixels: number; getDragItem: () => RowDragItem; dragItemName: () => string };
  dragItem: RowDragItem<T>;
  /** The mouse stayed where it is, but the rows under it did not. */
  fromNudge: boolean;
  dropZoneTarget: HTMLElement;
  dropTarget: RowsDrop<T> | null;
  changed: boolean;
}
export interface IsRowValidDropPositionParams<T = any> extends GridCommon<T> {
  draggingEvent: RowDraggingEvent<T> | null;
  rowDragManaged: boolean;
  suppressMoveWhenRowDragging: boolean;
  sameGrid: boolean;
  withinGrid: boolean;
  rootNode: RowNode<T>;
  /** How far down among the rows the mouse is. */
  y: number;
  moved: boolean;
  overNode: RowNode<T> | undefined;
  overIndex: number;
  /** Which part of the row the mouse is on. */
  pointerPos: RowDropPosition;
  /** Where the rows would go, next to `target`. */
  position: RowDropPosition;
  source: RowNode<T>;
  target: RowNode<T> | null;
  newParent: RowNode<T> | null;
  rows: RowNode<T>[];
  allowed: boolean;
}
export interface RowsDrop<T = any> extends IsRowValidDropPositionParams<T> { treeData: boolean; highlight: boolean; yDelta: number; inside: boolean; droppedManaged: boolean }
export interface IsRowValidDropPositionResult<T = any> {
  rows?: RowNode<T>[] | null;
  position?: RowDropPosition;
  newParent?: RowNode<T> | null;
  target?: RowNode<T> | null;
  allowed?: boolean;
  /** The row at `target` shows where the others would go. */
  highlight?: boolean;
  /** What it says beside the mouse has to be looked at again. */
  changed?: boolean;
}
export interface RowDragEvent<T = any> extends GridEvent<T> {
  event: MouseEvent;
  node: RowNode<T>;
  nodes: RowNode<T>[];
  overIndex: number;
  overNode: RowNode<T> | undefined;
  y: number;
  vDirection: 'up' | 'down' | null;
  rowsDrop: RowsDrop<T> | null;
}
export interface RowDropZoneEvents<T = any> {
  onDragEnter?: (params: RowDragEvent<T>) => void;
  onDragLeave?: (params: RowDragEvent<T>) => void;
  onDragging?: (params: RowDragEvent<T>) => void;
  onDragStop?: (params: RowDragEvent<T>) => void;
  onDragCancel?: (params: RowDragEvent<T>) => void;
}
export interface RowDropZoneParams<T = any> extends RowDropZoneEvents<T> { getContainer: () => HTMLElement }
export interface CellPosition<T = any> { rowIndex: number; rowPinned: 'top' | 'bottom' | null; column: Column<T> }
/** A header by its row, counted from the top. */
export interface HeaderPosition<T = any> { headerRowIndex: number; column: Column<T> | ColumnGroup<T> }

export interface RowPosition { rowIndex: number; rowPinned: 'top' | 'bottom' | null }
/** Selected cells: rows from one to another, in either direction, by columns. */
export interface CellRange<T = any> { id?: string; type?: string; startRow?: RowPosition; endRow?: RowPosition; columns: Column<T>[]; startColumn: Column<T> }
/** Without a row it is about every one. */
export interface CellRangeParams<T = any> {
  rowStartIndex: number | null;
  rowStartPinned?: 'top' | 'bottom' | null;
  rowEndIndex: number | null;
  rowEndPinned?: 'top' | 'bottom' | null;
  columnStart?: ColKey<T>;
  columnEnd?: ColKey<T>;
  columns?: ColKey<T>[];
}
export interface FillOperationParams<T = any> extends GridCommon<T> {
  event: MouseEvent;
  /** The values so far: those of the range and what was filled in after them. */
  values: any[];
  initialValues: any[];
  initialNonAggregatedValues: any[];
  initialFormattedValues: (string | null)[];
  currentIndex: number;
  currentCellValue: any;
  direction: 'up' | 'down' | 'left' | 'right';
  column: Column<T>;
  rowNode: RowNode<T>;
  /** Return what these return: to leave the cell alone, to fill in what the grid would, or to fill in a value. */
  skipCell(): any;
  useDefault(): any;
  useValue(value: any): any;
}
/** The handle changes the size of the range. */
export interface RangeHandleOptions { mode: 'range' }
/** The handle fills cells from those in the range. */
export interface FillHandleOptions<T = any> {
  mode: 'fill';
  direction?: 'x' | 'y' | 'xy';
  /** Dragged inwards it leaves the cells it passes as they are. */
  suppressClearOnFillReduction?: boolean;
  setFillValue?: (params: FillOperationParams<T>) => any;
}
export interface CellSelectionOptions<T = any> {
  suppressMultiRanges?: boolean;
  enableHeaderHighlight?: boolean;
  /** A click on a header selects the column; with Alt it sorts. */
  enableColumnSelection?: boolean;
  handle?: RangeHandleOptions | FillHandleOptions<T>;
}

export interface CopyParams { includeHeaders?: boolean; includeGroupHeaders?: boolean }
export interface CopyRowsParams<T = any> extends CopyParams { columnKeys?: ColKey<T>[] }
export interface ProcessCellParams<T = any> extends GridCommon<T> {
  value: any;
  node: RowNode<T> | null;
  column: Column<T>;
  type: string;
  accumulatedRowIndex?: number;
  formatValue(value: any): string;
  parseValue(value: string): any;
}

export interface IStatusPanelParams<T = any> extends GridCommon<T> { key: string }
export interface IStatusPanelComp<T = any> {
  init?(params: IStatusPanelParams<T>): void;
  getGui(): HTMLElement;
  refresh?(params: IStatusPanelParams<T>): boolean;
  destroy?(): void;
}
export interface StatusPanelDef<T = any> {
  statusPanel: string | (new () => IStatusPanelComp<T>);
  align?: 'left' | 'center' | 'right';
  key?: string;
  statusPanelParams?: any;
}

interface WidthLimits { minWidth?: number; maxWidth?: number }
export interface SizeColumnsToFitParams { defaultMinWidth?: number; defaultMaxWidth?: number; columnLimits?: ({ key: string | Column<any> } & WidthLimits)[] }
export interface AutoSizeColumnsParams {
  colIds?: string[];
  skipHeader?: boolean;
  skipHeaderGroups?: boolean;
  defaultMinWidth?: number;
  defaultMaxWidth?: number;
  columnLimits?: ({ colId: string } & WidthLimits)[];
  /** Makes them wider again if that leaves room in the grid. */
  scaleUpToFitGridWidth?: boolean;
}
export type AutoSizeStrategy = { continuous?: boolean } & (
  | { type: 'fitGridWidth'; defaultMinWidth?: number; defaultMaxWidth?: number; columnLimits?: ({ colId: string } & WidthLimits)[] }
  | { type: 'fitProvidedWidth'; width: number }
  | ({ type: 'fitCellContents' } & AutoSizeColumnsParams));

export interface GetQuickFilterTextParams<T = any> extends GridCommon<T> { value: any; node: RowNode<T>; data: T; column: Column<T>; colDef: ColDef<T> }

/** An entry in a menu. */
export interface MenuItemDef<T = any> {
  name: string;
  disabled?: boolean;
  shortcut?: string;
  action?: (params: IMenuActionParams<T>) => void;
  /** Shows a tick, or the room for one. */
  checked?: boolean;
  menuItemRole?: 'menuitem' | 'menuitemcheckbox' | 'menuitemradio';
  /** An element, or HTML. */
  icon?: Element | string;
  cssClasses?: string[];
  tooltip?: string;
  suppressCloseOnSelect?: boolean;
  /** Further entries, or something with an element of its own to show. */
  subMenu?: (MenuItemDef<T> | string)[] | { getGui(): HTMLElement };
  subMenuRole?: 'dialog' | 'grid' | 'listbox' | 'menu' | 'tree';
  /** Draws the entry in place of the grid: a class, or the name of one in `components`. */
  menuItem?: string | (new () => IMenuItemComp);
  menuItemParams?: any;
}
export interface IMenuActionParams<T = any> extends GridCommon<T> { column: Column<T> | null; columnGroup: ColumnGroup<T> | null; node: RowNode<T> | null; value: any }
export interface IMenuItemComp {
  init?(params: any): void;
  getGui(): HTMLElement;
  /** True has the grid give its element the looks and habits of the other entries, or all but those it names. */
  configureDefaults?(): boolean | Record<string, boolean>;
  setActive?(active: boolean): void;
  setExpanded?(expanded: boolean): void;
  select?(): void;
  destroy?(): void;
}
/** Entries of the grid's own go by their names, as in `defaultItems`. */
export type MenuItems<T = any> = (string | MenuItemDef<T>)[];
export interface DetailGridInfo { id: string; api?: GridApi }
/** What a detail does when its master gets new data: ask for its rows again, start over, or nothing. */
export type DetailRefreshStrategy = 'rows' | 'everything' | 'nothing';
export interface GetDetailRowDataParams<T = any, D = any> { node: RowNode<T>; data: T; context?: any; successCallback(rowData: D[]): void }
/** What `detailCellRendererParams` may have. */
export interface IDetailCellRendererParams<T = any, D = any> extends ICellRendererParams<T> {
  detailGridOptions: GridOptions<D>;
  getDetailRowData: (params: GetDetailRowDataParams<T, D>) => void;
  refreshStrategy?: DetailRefreshStrategy;
  /** The markup around the grid, which goes in the element with `data-ref="eDetailGrid"`. */
  template?: string | ((params: ICellRendererParams<T>) => string);
}
export interface GetContextMenuItemsParams<T = any> extends GridCommon<T> { column: Column<T> | null; node: RowNode<T> | null; value: any; defaultItems: string[] | undefined; event?: MouseEvent }
export interface GetMainMenuItemsParams<T = any> extends GridCommon<T> { column: Column<T> | null; columnGroup: ColumnGroup<T> | null; defaultItems: string[] }
export type ColumnMenuTab = 'filterMenuTab' | 'generalMenuTab' | 'columnsMenuTab';
export type ColumnMenuItemsSource = 'columnMenu' | 'columnsToolPanel' | 'columnChooser';
export interface GetColumnMenuItemsParams<T = any> extends GetMainMenuItemsParams<T> { source: ColumnMenuItemsSource }
type Later<T> = MenuItems<T> | Promise<MenuItems<T>>;
export type GetContextMenuItems<T = any> = (params: GetContextMenuItemsParams<T>) => Later<T>;
export type GetMainMenuItems<T = any> = (params: GetMainMenuItemsParams<T>) => Later<T>;
export type GetColumnMenuItems<T = any> = (params: GetColumnMenuItemsParams<T>) => Later<T>;
export interface PostProcessPopupParams<T = any> extends GridCommon<T> {
  /** What it is: 'contextMenu', 'columnMenu', 'subMenu', 'columnFilter', 'popupCellEditor', 'columnChooser' or 'aggFuncSelect'. */
  type: string;
  ePopup: HTMLElement;
  column?: Column<T> | null;
  rowNode?: RowNode<T> | null;
  /** What was clicked to have it, or the press of the right button that was. */
  eventSource?: HTMLElement | null;
  mouseEvent?: MouseEvent | null;
}

export type ProcessCellForExportParams<T = any> = ProcessCellParams<T>;
export interface ProcessHeaderForExportParams<T = any> extends GridCommon<T> { column: Column<T> }
export interface ProcessGroupHeaderForExportParams<T = any> extends GridCommon<T> { columnGroup: ColumnGroup<T> }
export interface ProcessRowGroupForExportParams<T = any> extends GridCommon<T> { node: RowNode<T>; column?: Column<T> }
export interface ShouldRowBeSkippedParams<T = any> extends GridCommon<T> { node: RowNode<T> }
export interface BaseExportParams {
  /** All columns, hidden ones too, and not only those on display. */
  allColumns?: boolean;
  columnKeys?: ColKey[];
  /** Only the rows at these places. */
  rowPositions?: { rowIndex: number; rowPinned?: 'top' | 'bottom' | null }[];
  fileName?: string | ((params: GridCommon) => string);
  /** All rows as they came, or those the filters let through in the order they are sorted in. */
  exportedRows?: 'all' | 'filteredAndSorted';
  onlySelected?: boolean;
  /** Selected rows wherever they are, even in closed groups. */
  onlySelectedAllPages?: boolean;
  skipColumnGroupHeaders?: boolean;
  skipColumnHeaders?: boolean;
  skipRowGroups?: boolean;
  skipPinnedTop?: boolean;
  skipPinnedBottom?: boolean;
  /** Whether what waits in a batch, or is in an editor, counts. */
  valueFrom?: 'data' | 'batch' | 'edit';
  shouldRowBeSkipped?(params: ShouldRowBeSkippedParams): boolean;
  processCellCallback?(params: ProcessCellForExportParams): any;
  processHeaderCallback?(params: ProcessHeaderForExportParams): string;
  processGroupHeaderCallback?(params: ProcessGroupHeaderForExportParams): string;
  processRowGroupCallback?(params: ProcessRowGroupForExportParams): string;
}
export interface ExportParams<C> extends BaseExportParams {
  prependContent?: C;
  appendContent?: C;
  getCustomContentBelowRow?: (params: ProcessRowGroupForExportParams) => C | undefined;
}
export interface CsvCellData { value: string | null }
export interface CsvCell { data: CsvCellData; /** How many more columns it takes. */ mergeAcross?: number }
export type CsvCustomContent = CsvCell[][] | string;
// ── Excel ──
export interface ExcelAlignment {
  horizontal?: 'Automatic' | 'Left' | 'Center' | 'Right' | 'Fill' | 'Justify' | 'CenterAcrossSelection' | 'Distributed' | 'JustifyDistributed';
  vertical?: 'Automatic' | 'Top' | 'Bottom' | 'Center' | 'Justify' | 'Distributed' | 'JustifyDistributed';
  indent?: number;
  readingOrder?: 'RightToLeft' | 'LeftToRight' | 'Context';
  /** In degrees. */
  rotate?: number;
  shrinkToFit?: boolean;
  wrapText?: boolean;
}
export interface ExcelBorder {
  color?: string;
  lineStyle?: 'None' | 'Continuous' | 'Dash' | 'Dot' | 'DashDot' | 'DashDotDot' | 'SlantDashDot' | 'Double';
  weight?: 0 | 1 | 2 | 3;
}
export interface ExcelBorders { borderBottom?: ExcelBorder; borderLeft?: ExcelBorder; borderRight?: ExcelBorder; borderTop?: ExcelBorder }
export interface ExcelFont {
  bold?: boolean;
  color?: string;
  family?: string;
  fontName?: string;
  italic?: boolean;
  outline?: boolean;
  shadow?: boolean;
  size?: number;
  strikeThrough?: boolean;
  underline?: 'Single' | 'Double';
  verticalAlign?: 'Superscript' | 'Subscript';
}
export interface ExcelInterior {
  pattern: 'None' | 'Solid' | 'Gray75' | 'Gray50' | 'Gray25' | 'Gray125' | 'Gray0625' | 'HorzStripe' | 'VertStripe' | 'ReverseDiagStripe' | 'DiagStripe' | 'DiagCross' | 'ThickDiagCross'
    | 'ThinHorzStripe' | 'ThinVertStripe' | 'ThinReverseDiagStripe' | 'ThinDiagStripe' | 'ThinHorzCross' | 'ThinDiagCross';
  color?: string;
  patternColor?: string;
}
export interface ExcelNumberFormat { format: string }
export interface ExcelProtection { protected: boolean; hideFormula: boolean }
export type ExcelDataType = 'String' | 'Formula' | 'Number' | 'Boolean' | 'DateTime' | 'Error';
export type ExcelOOXMLDataType = 'str' | 's' | 'f' | 'inlineStr' | 'n' | 'b' | 'd' | 'e' | 'empty';
export interface ExcelStyle {
  id: string;
  alignment?: ExcelAlignment;
  borders?: ExcelBorders;
  dataType?: ExcelDataType;
  font?: ExcelFont;
  interior?: ExcelInterior;
  numberFormat?: ExcelNumberFormat;
  protection?: ExcelProtection;
}
export interface ExcelData { type: ExcelDataType | ExcelOOXMLDataType; value: string | null }
export interface ExcelCell { data?: ExcelData; /** How many more columns it takes. */ mergeAcross?: number; styleId?: string | string[] }
export interface ExcelRow { cells: ExcelCell[]; height?: number; outlineLevel?: number; collapsed?: boolean; hidden?: boolean }
export interface ExcelImagePosition { row?: number; rowSpan?: number; column?: number; colSpan?: number; offsetX?: number; offsetY?: number }
export interface ExcelImage {
  id: string;
  base64: string;
  imageType: 'jpg' | 'png' | 'gif';
  altText?: string;
  /** As large as its cell. */
  fitCell?: boolean;
  /** From 0 to 100. */
  transparency?: number;
  /** In degrees. */
  rotation?: number;
  recolor?: 'Grayscale' | 'Sepia' | 'Washout';
  width?: number;
  height?: number;
  position?: ExcelImagePosition;
}
export interface ExcelSheetProtection {
  autoFilter?: boolean;
  deleteColumns?: boolean;
  deleteRows?: boolean;
  formatCells?: boolean;
  formatColumns?: boolean;
  formatRows?: boolean;
  insertColumns?: boolean;
  insertHyperlinks?: boolean;
  insertRows?: boolean;
  pivotTables?: boolean;
  sort?: boolean;
  selectLockedCells?: boolean;
  selectUnlockedCells?: boolean;
  password?: string;
}
export interface ExcelHeaderFooterContent { value: string; position?: 'Left' | 'Center' | 'Right'; font?: ExcelFont; image?: unknown }
export type ExcelHeaderFooter = { header?: ExcelHeaderFooterContent[]; footer?: ExcelHeaderFooterContent[] };
export interface ExcelHeaderFooterConfig { all?: ExcelHeaderFooter; first?: ExcelHeaderFooter; even?: ExcelHeaderFooter }
export interface ExcelSheetMargin { top?: number; right?: number; bottom?: number; left?: number; header?: number; footer?: number }
export interface ExcelSheetPageSetup {
  orientation?: 'Portrait' | 'Landscape';
  pageSize?: 'Letter' | 'Letter Small' | 'Tabloid' | 'Ledger' | 'Legal' | 'Statement' | 'Executive' | 'A3' | 'A4' | 'A4 Small' | 'A5' | 'A6' | 'B4' | 'B5' | 'Folio' | 'Envelope' | 'Envelope DL'
    | 'Envelope C5' | 'Envelope B5' | 'Envelope C3' | 'Envelope C4' | 'Envelope C6' | 'Envelope Monarch' | 'Japanese Postcard' | 'Japanese Double Postcard';
}
export interface ExcelTableConfig {
  name?: string;
  showFilterButton?: boolean | 'match';
  showRowStripes?: boolean;
  showColumnStripes?: boolean;
  highlightFirstColumn?: boolean;
  highlightLastColumn?: boolean;
}
export type ExcelCustomMetadata = Record<string, string | number | boolean>;
export interface ExcelFileParams {
  fileName?: string | ((params: GridCommon) => string);
  author?: string;
  fontSize?: number;
  mimeType?: string;
  customMetadata?: ExcelCustomMetadata;
}
export interface ExcelExportParams extends ExcelFileParams, ExportParams<ExcelRow[]> {
  /** Text that begins with `=` becomes a formula. */
  autoConvertFormulas?: boolean;
  columnWidth?: number | ((params: { column: Column | null; index: number }) => number);
  headerRowHeight?: number | ((params: { rowIndex: number }) => number);
  rowHeight?: number | ((params: { rowIndex: number }) => number);
  sheetName?: string | ((params: GridCommon) => string);
  protectSheet?: boolean | ExcelSheetProtection;
  headerFooterConfig?: ExcelHeaderFooterConfig;
  margins?: ExcelSheetMargin;
  pageSetup?: ExcelSheetPageSetup;
  exportAsExcelTable?: boolean | ExcelTableConfig;
  /** Which groups are open in the file. */
  rowGroupExpandState?: 'expanded' | 'collapsed' | 'match';
  suppressRowOutline?: boolean;
  suppressColumnOutline?: boolean;
  /** The header alone, that with the rows pinned to the top, or also the first rows this says yes to. */
  freezeRows?: 'headers' | 'headersAndPinnedRows' | ((params: GridCommon & { node?: RowNode }) => boolean);
  freezeColumns?: 'pinned' | ((params: GridCommon & { column: Column }) => boolean);
  rightToLeft?: boolean;
  addImageToCell?: (rowIndex: number, column: Column, value: string) => { image: ExcelImage; value?: string } | undefined;
}
export interface ExcelExportMultipleSheetParams extends ExcelFileParams { data: string[]; activeSheetIndex?: number }

export interface CsvExportParams extends ExportParams<CsvCustomContent> { columnSeparator?: string; suppressQuotes?: boolean }

export type HeaderLocation = 'columnDrop' | 'columnToolPanel' | 'csv' | 'filterToolPanel' | 'header' | null;
export interface HeaderValueGetterParams<T = any> extends GridCommon<T> { colDef: ColDef<T> | ColGroupDef<T>; column?: Column<T> | null; columnGroup?: ColumnGroup<T> | null; providedColumnGroup: ColumnGroup<T> | null; location: HeaderLocation }
export type ToolPanelClass<T = any> = string | string[] | ((params: GridCommon<T> & { column: Column<T> | null; columnGroup: ColumnGroup<T> | null; colDef: ColDef<T> | null; colGroupDef: ColGroupDef<T> | null }) => string | string[] | undefined);

export interface ToolPanelDef {
  id: string;
  labelKey: string;
  labelDefault: string;
  iconKey: string;
  minWidth?: number;
  maxWidth?: number;
  width?: number;
  toolPanel?: any;
  toolPanelParams?: any;
  /** Where the panel is to be instead of next to the rows. */
  parent?: HTMLElement | null;
}
export interface SideBarDef {
  toolPanels?: (ToolPanelDef | string)[];
  defaultToolPanel?: string;
  hiddenByDefault?: boolean;
  position?: 'left' | 'right';
  hideButtons?: boolean;
}
export interface ColumnLabelParams<T = any> extends GridCommon<T> { displayName: string; column: Column<T> | null; columnGroup: ColumnGroup<T> | null; source: 'columnsToolPanel' | 'columnChooser' }
/** What the lists of columns have in common. */
export interface ColumnListParams<T = any> {
  suppressColumnFilter?: boolean;
  suppressColumnSelectAll?: boolean;
  suppressColumnExpandAll?: boolean;
  contractColumnSelection?: boolean;
  suppressColumnMove?: boolean;
  suppressSyncLayoutWithGrid?: boolean;
  columnLabelRenderer?: any;
  columnLabelRendererParams?: any;
  columnLabelRendererSelector?: (params: ColumnLabelParams<T>) => { component?: any; params?: any } | undefined;
}
export interface ColumnChooserParams<T = any> extends ColumnListParams<T> { columnLayout?: (ColDef<T> | ColGroupDef<T>)[] }
export interface FiltersPanelParams<T = any> {
  suppressExpandAll?: boolean;
  suppressFilterSearch?: boolean;
  suppressSyncLayoutWithGrid?: boolean;
  initialState?: { expandedGroupIds: string[]; expandedColIds: string[] };
  onStateUpdated?: () => void;
  api?: GridApi<T>;
  context?: any;
}
export interface ColumnsPanelParams<T = any> extends ColumnListParams<T> {
  suppressRowGroups?: boolean;
  suppressValues?: boolean;
  suppressPivots?: boolean;
  suppressPivotMode?: boolean;
  /** With 'apply' nothing changes until that is pressed. */
  buttons?: ('apply' | 'cancel' | 'reset')[];
  initialState?: { expandedGroupIds: string[] };
  onStateUpdated?: () => void;
}

export interface PageSizePanelParams { type: 'pageSize'; paginationPageSize?: number; paginationPageSizeSelector?: number[] | boolean }
export interface RowSummaryPanelParams { type: 'rowSummary' }
export interface PageSummaryPanelParams { type: 'pageSummary'; suppressPageInput?: boolean }
export interface PageNumbersPanelParams { type: 'pageNumbers' }
export type PaginationPanelParams = PageSizePanelParams | RowSummaryPanelParams | PageSummaryPanelParams | PageNumbersPanelParams;
export type PaginationPanel = PaginationPanelParams['type'] | PaginationPanelParams;

/** A column as a server is told of it. */
export interface ColumnVO { id: string; displayName: string; field?: string; aggFunc?: string }
export interface IServerSideGetRowsRequest {
  startRow: number | undefined;
  endRow: number | undefined;
  rowGroupCols: ColumnVO[];
  valueCols: ColumnVO[];
  pivotCols: ColumnVO[];
  pivotMode: boolean;
  /** The keys on the way to the group whose rows are wanted. */
  groupKeys: string[];
  filterModel: FilterModel | null;
  sortModel: { colId: string; sort: 'asc' | 'desc' }[];
}
export interface LoadSuccessParams<T = any> { rowData: T[]; rowCount?: number; groupLevelInfo?: any; pivotResultFields?: string[]; grandTotalData?: Partial<T> | null }
export interface IServerSideGetRowsParams<T = any> extends GridCommon<T> {
  request: IServerSideGetRowsRequest;
  parentNode: RowNode<T>;
  needsGrandTotal: boolean;
  /** One of these is to be called, once. */
  success(params: LoadSuccessParams<T>): void;
  fail(): void;
}
export interface IServerSideDatasource<T = any> { getRows(params: IServerSideGetRowsParams<T>): void; destroy?(): void }
export interface RefreshServerSideParams { route?: string[]; purge?: boolean }
export interface ServerSideGroupLevelState { route: string[]; rowCount: number; lastRowIndexKnown?: boolean; info?: any; maxBlocksInCache?: number; cacheBlockSize?: number }
export interface ServerSideTransaction<T = any> { route?: string[]; addIndex?: number; add?: T[]; remove?: T[]; update?: T[]; rowCount?: number }
export interface ServerSideTransactionResult<T = any> {
  status: 'Applied' | 'StoreNotFound' | 'StoreLoading' | 'StoreWaitingToLoad' | 'StoreLoadingFailed' | 'StoreWrongType' | 'Cancelled' | 'StoreNotStarted';
  add?: RowNode<T>[];
  remove?: RowNode<T>[];
  update?: RowNode<T>[];
}
export interface ServerSideSelectionState { selectAll: boolean; toggledNodes: string[] }
/** The same where groups stand for what is in them. */
export interface ServerSideGroupSelectionState { nodeId?: string; selectAllChildren?: boolean; toggledNodes?: ServerSideGroupSelectionState[] }

export const EVENTS = [
  'gridReady', 'firstDataRendered', 'gridPreDestroyed', 'gridSizeChanged', 'viewportChanged', 'bodyScroll',
  'modelUpdated', 'paginationChanged', 'storeRefreshed', 'rowDataUpdated', 'pinnedRowDataChanged', 'virtualColumnsChanged', 'asyncTransactionsFlushed', 'sortChanged', 'filterChanged',
  'filterModified', 'filterOpened', 'filterClosed', 'filterDestroyed', 'columnMenuVisibleChanged', 'contextMenuVisibleChanged',
  'rowSelected', 'selectionChanged', 'rowGroupOpened', 'expandOrCollapseAll', 'columnRowGroupChanged', 'columnValueChanged',
  'columnPivotChanged', 'columnPivotModeChanged', 'pivotMaxColumnsExceeded', 'columnGroupOpened', 'columnsReset', 'toolPanelVisibleChanged', 'toolPanelSizeChanged',
  'newColumnsLoaded', 'displayedColumnsChanged', 'columnMoved', 'columnVisible', 'columnPinned', 'columnResized', 'columnHeaderClicked', 'columnHeaderContextMenu',
  'dragStarted', 'dragStopped', 'dragCancelled', 'rowDragEnter', 'rowDragMove', 'rowDragLeave', 'rowDragEnd', 'rowDragCancel', 'cellFocused', 'cellFocusCleared', 'headerFocused', 'cellKeyDown',
  'cellClicked', 'cellDoubleClicked', 'cellContextMenu', 'cellValueChanged', 'cellEditRequest', 'rowClicked', 'rowDoubleClicked',
  'tooltipShow', 'tooltipHide', 'cellSelectionChanged', 'rangeSelectionChanged', 'cellSelectionDeleteStart', 'cellSelectionDeleteEnd', 'rangeDeleteStart', 'rangeDeleteEnd',
  'fillStart', 'fillEnd', 'cutStart', 'cutEnd', 'pasteStart', 'pasteEnd',
  'cellEditingStarted', 'cellEditingStopped', 'rowEditingStarted', 'rowEditingStopped', 'rowValueChanged',
  'batchEditingStarted', 'batchEditingStopped', 'bulkEditingStarted', 'bulkEditingStopped', 'undoStarted', 'undoEnded', 'redoStarted', 'redoEnded',
] as const;
export type EventName = (typeof EVENTS)[number];
type Handlers<T> = { [E in EventName as `on${Capitalize<E>}`]?: GridListener<T> };

export interface IsGroupOpenByDefaultParams<T = any> {
  api: GridApi<T>;
  context: any;
  rowNode: RowNode<T>;
  /** The column the group is made of, if there is one. */
  rowGroupColumn: Column<T> | undefined;
  level: number;
  field: string | null;
  key: string;
}

export interface GridOptions<T = any> extends Handlers<T> {
  columnDefs?: (ColDef<T> | ColGroupDef<T>)[] | null;
  defaultColDef?: ColDef<T>;
  defaultColGroupDef?: Partial<ColGroupDef<T>>;
  columnTypes?: Record<string, ColDef<T>>;
  autoGroupColumnDef?: ColDef<T>;
  maintainColumnOrder?: boolean;
  suppressFieldDotNotation?: boolean;
  components?: Record<string, any>;
  context?: any;
  gridId?: string;
  /** `title` attributes instead of tooltips of the grid's own. */
  enableBrowserTooltips?: boolean;
  tooltipTrigger?: 'hover' | 'focus';
  /** In milliseconds: 2000 before one shows, 200 after another one, and 10,000 until it hides. */
  tooltipShowDelay?: number;
  tooltipSwitchShowDelay?: number;
  tooltipHideDelay?: number;
  tooltipMouseTrack?: boolean;
  tooltipShowMode?: 'standard' | 'whenTruncated';
  /** Keeps one open while the mouse or the focus is in it. */
  tooltipInteraction?: boolean;
  /** How long rows have to be held over a closed group until it opens, or in a tree over a row until they can go into it. 500 ms by default. */
  rowDragInsertDelay?: number;
  /** A row goes to another group as soon as its value in a grouped column was edited, and dragging one to another group edits that. */
  refreshAfterGroupEdit?: boolean;
  /** The grid moves rows by itself as they are dragged, as long as nothing sorts, filters or groups them. */
  rowDragManaged?: boolean;
  suppressRowDrag?: boolean;
  /** Rows move when they are dropped, not while they are dragged, and a line shows where to. */
  suppressMoveWhenRowDragging?: boolean;
  /** Rows can be dragged by any of their cells. */
  rowDragEntireRow?: boolean;
  /** All selected rows come along with one that is dragged. */
  rowDragMultiRow?: boolean;
  rowDragText?: RowDragTextFunc<T>;
  /** Whether rows may go somewhere, or where they are to go instead. */
  isRowValidDropPosition?: (params: IsRowValidDropPositionParams<T>) => IsRowValidDropPositionResult<T> | boolean | null;
  suppressTouch?: boolean;

  rowData?: T[] | null;
  getRowId?: (params: GridCommon<T> & { data: T; level: number; parentKeys?: string[]; rowPinned?: 'top' | 'bottom' }) => string;
  /** Rows that stay above and below the others: no sort, filter or group applies to them. */
  pinnedTopRowData?: any[];
  pinnedBottomRowData?: any[];
  resetRowDataOnUpdate?: boolean;
  suppressMaintainUnsortedOrder?: boolean;
  /** How long async transactions wait for company. Left out, they are applied once per frame. */
  asyncTransactionWaitMillis?: number;
  rowModelType?: 'clientSide' | 'serverSide';
  /** Where rows come from with `rowModelType: 'serverSide'`. */
  serverSideDatasource?: IServerSideDatasource<T>;
  /** How many loading rows there are before anything is known. */
  serverSideInitialRowCount?: number;
  suppressServerSideFullWidthLoadingRow?: boolean;
  /** How many rows a request asks for. */
  cacheBlockSize?: number;
  maxBlocksInCache?: number;
  /** How many requests may be under way at once, -1 for any number. */
  maxConcurrentDatasourceRequests?: number;
  blockLoadDebounceMillis?: number;
  /** Forgets what is in a group when it is closed. */
  purgeClosedRowNodes?: boolean;
  serverSideSortAllLevels?: boolean;
  /** Sorts on the page what is there as a whole. */
  serverSideEnableClientSideSort?: boolean;
  /** Leaves groups as they are when a filter is on nothing that says something about them. */
  serverSideOnlyRefreshFilteredGroups?: boolean;
  /** What separates pivot keys and value column in the names of fields, "_" unless said otherwise. */
  serverSidePivotResultFieldSeparator?: string;
  /** Has `expandAll` and `collapseAll` go for groups that are not loaded yet too. */
  ssrmExpandAllAffectsAllRows?: boolean;
  /** Rows of a tree that have others in them, and what they are called in requests for these. */
  isServerSideGroup?: (data: any) => boolean;
  getServerSideGroupKey?: (data: any) => string;
  getChildCount?: (data: any) => number | undefined;
  getServerSideGroupLevelParams?: (params: GridCommon<T> & { level: number; parentRowNode?: RowNode<T>; rowGroupColumns: Column<T>[]; pivotColumns: Column<T>[]; pivotMode: boolean }) => { cacheBlockSize?: number; maxBlocksInCache?: number };
  isServerSideGroupOpenByDefault?: (params: GridCommon<T> & { data: T; rowNode: RowNode<T> }) => boolean;
  isApplyServerSideTransaction?: (params: GridCommon<T> & { transaction: ServerSideTransaction<T>; parentNode: RowNode<T>; groupLevelInfo: any }) => boolean;
  loadingCellRenderer?: any;
  loadingCellRendererParams?: any;

  accentedSort?: boolean;
  sortingOrder?: SortDirection[];
  suppressMultiSort?: boolean;
  alwaysMultiSort?: boolean;
  multiSortKey?: 'ctrl';
  isExternalFilterPresent?: (params: GridCommon<T>) => boolean;
  doesExternalFilterPass?: (node: RowNode<T>) => boolean;
  /** Rows this is true for are there whatever the filters say. */
  alwaysPassFilter?: (node: RowNode<T>) => boolean;
  /** Rows that have all of its words in them somewhere. */
  quickFilterText?: string | null;
  quickFilterParser?: (quickFilter: string) => string[];
  quickFilterMatcher?: (quickFilterParts: string[], rowQuickFilterAggregateText: string) => boolean;
  cacheQuickFilter?: boolean;
  includeHiddenColumnsInQuickFilter?: boolean;
  applyQuickFilterBeforePivotOrAgg?: boolean;
  floatingFiltersHeight?: number;
  /** Leaves `filter: true` with the text, number or date filter, also when the set filter was registered. */
  suppressSetFilterByDefault?: boolean;
  localeText?: Record<string, string | ((params: any) => string)>;
  getLocaleText?: (params: GridCommon<T> & { key: string; defaultValue: string; variableValues?: string[] }) => string;

  rowSelection?: RowSelectionOptions<T> | 'single' | 'multiple';
  selectionColumnDef?: ColDef<T>;
  /** Next to the older `rowSelection` strings. */
  rowMultiSelectWithClick?: boolean;
  suppressRowClickSelection?: boolean;
  suppressRowDeselection?: boolean;
  groupSelectsChildren?: boolean;
  groupSelectsFiltered?: boolean;
  isRowSelectable?: (node: RowNode<T>) => boolean;
  /** Lets people mark the text in cells with the mouse. */
  enableCellTextSelection?: boolean;
  suppressCellFocus?: boolean;
  suppressHeaderFocus?: boolean;
  /** Enter goes down, and with Shift up. */
  enterNavigatesVertically?: boolean;
  /** Where an arrow key goes; null stays put. */
  navigateToNextCell?: (params: GridCommon<T> & { key: string; previousCellPosition: CellPosition<T>; nextCellPosition: CellPosition<T> | null; event: KeyboardEvent | null }) => CellPosition<T> | null;
  /** Where Tab goes; true stays put and false lets the browser decide. */
  tabToNextCell?: (params: GridCommon<T> & { backwards: boolean; editing: boolean; previousCellPosition: CellPosition<T>; nextCellPosition: CellPosition<T> | null }) => CellPosition<T> | boolean;
  navigateToNextHeader?: (params: GridCommon<T> & { key: string; previousHeaderPosition: HeaderPosition<T> | null; nextHeaderPosition: HeaderPosition<T> | null; headerRowCount: number; event: KeyboardEvent }) => HeaderPosition<T> | null;
  tabToNextHeader?: (params: GridCommon<T> & { backwards: boolean; previousHeaderPosition: HeaderPosition<T> | null; nextHeaderPosition: HeaderPosition<T> | null; headerRowCount: number }) => HeaderPosition<T> | boolean;

  cellSelection?: boolean | CellSelectionOptions<T>;
  /** From before `cellSelection`; without effect next to one that is an object. */
  enableRangeSelection?: boolean;
  suppressMultiRangeSelection?: boolean;
  enableRangeHandle?: boolean;
  enableFillHandle?: boolean;
  fillHandleDirection?: 'x' | 'y' | 'xy';
  fillOperation?: (params: FillOperationParams<T>) => any;
  suppressClearOnFillReduction?: boolean;

  copyHeadersToClipboard?: boolean;
  copyGroupHeadersToClipboard?: boolean;
  clipboardDelimiter?: string;
  suppressCopyRowsToClipboard?: boolean;
  suppressCutToClipboard?: boolean;
  /** Ctrl+V does nothing; the API still pastes. */
  suppressClipboardPaste?: boolean;
  suppressClipboardApi?: boolean;
  suppressLastEmptyLineOnPaste?: boolean;
  processCellForClipboard?: (params: ProcessCellParams<T>) => any;
  processHeaderForClipboard?: (params: GridCommon<T> & { column: Column<T> }) => any;
  processGroupHeaderForClipboard?: (params: GridCommon<T> & { columnGroup: ColumnGroup<T> }) => any;
  processCellFromClipboard?: (params: ProcessCellParams<T>) => any;
  /** Rows of cells as they were copied. Null pastes nothing. */
  processDataFromClipboard?: (params: GridCommon<T> & { data: string[][] }) => string[][] | null;
  /** Gets copied text in place of the clipboard. */
  defaultCsvExportParams?: CsvExportParams;
  /** Takes the export to CSV off the menu and out of the API. */
  suppressCsvExport?: boolean;
  defaultExcelExportParams?: ExcelExportParams;
  suppressExcelExport?: boolean;
  /** What cells look like in Excel, by the classes they have in the grid. `header`, `headerGroup` and `cell` go for all. */
  excelStyles?: ExcelStyle[];
  sendToClipboard?: (params: GridCommon<T> & { data: string }) => void;
  /** Edits raise `cellEditRequest` and leave the data as it is. */
  readOnlyEdit?: boolean;
  /** Edits all cells of a row together. */
  editType?: 'fullRow';
  singleClickEdit?: boolean;
  suppressClickEdit?: boolean;
  /** Tab ends an edit without beginning the next one. */
  suppressStartEditOnTab?: boolean;
  stopEditingWhenCellsLoseFocus?: boolean;
  enterNavigatesVerticallyAfterEdit?: boolean;
  /** On a Mac, where Backspace clears the cell otherwise. */
  enableCellEditingOnBackspace?: boolean;
  /** What becomes of an invalid value: the cell goes back to the old one, or its editor stays until it is put right. */
  invalidEditValueMode?: 'revert' | 'block';
  getFullRowEditValidationErrors?: (params: GetFullRowEditValidationErrorsParams<T>) => string[] | null;
  /** Ctrl+Z and Ctrl+Y, for as many edits as the limit says. */
  undoRedoCellEditing?: boolean;
  undoRedoCellEditingLimit?: number;
  statusBar?: { statusPanels: StatusPanelDef<T>[] };

  /** Shows the rows page by page. */
  pagination?: boolean;
  paginationPageSize?: number;
  /** The sizes to pick from; false offers none. */
  paginationPageSizeSelector?: number[] | boolean;
  /** Pages with as many rows as fit in view. */
  paginationAutoPageSize?: boolean;
  /** Counts the rows in groups too, so that a group may go on on the next page. */
  paginateChildRows?: boolean;
  suppressPaginationPanel?: boolean;
  /** What the line below the rows shows, in this order. */
  paginationPanels?: PaginationPanel[];
  paginationNumberFormatter?: (params: { value: number; api: GridApi<T>; context: any }) => string;

  /** The menus are there once AG Grid Enterprise's modules were registered, or if one of these says what is to be in them. */
  getContextMenuItems?: GetContextMenuItems<T>;
  getMainMenuItems?: GetMainMenuItems<T>;
  /** The same for headers and for the lists of columns, and it goes before `getMainMenuItems`. */
  getColumnMenuItems?: GetColumnMenuItems<T>;
  suppressContextMenu?: boolean;
  /** Ctrl with the right button opens the grid's menu too, rather than the browser's. */
  allowContextMenuWithControlKey?: boolean;
  /** Keeps the browser's menu away also where the grid has none. */
  preventDefaultOnContextMenu?: boolean;
  /** 'legacy' has one menu with tabs, opened by the button in the header only. */
  columnMenu?: 'legacy' | 'new';
  /** False shows the button in a header only while the mouse is on it. */
  suppressMenuHide?: boolean;
  /** For what is in the panels that columns are dropped on. */
  getColumnDropZoneMenuItems?: (params: GridCommon<T> & { column: Column<T>; source: 'rowGroup' | 'pivot' | 'aggregation'; defaultItems: string[] }) => MenuItems<T> | Promise<MenuItems<T>>;

  sideBar?: SideBarDef | string | string[] | boolean | null;
  /** What the rows are grouped by, and pivoted by, above the headers. */
  rowGroupPanelShow?: 'always' | 'onlyWhenGrouping' | 'never';
  pivotPanelShow?: 'always' | 'onlyWhenPivoting' | 'never';
  rowGroupPanelSuppressSort?: boolean;
  pivotPanelSuppressSort?: boolean;
  /** Columns can be dragged from the side bar to between the headers. */
  allowDragFromColumnsToolPanel?: boolean;
  /** The panels show what the rows are grouped, pivoted and totalled by, but nobody can change it there. */
  functionsReadOnly?: boolean;

  /** Lets the page change menus, filters, editors and lists that float over the grid. */
  postProcessPopup?: (params: PostProcessPopupParams<T>) => void;

  suppressMovableColumns?: boolean;
  /** Columns move when they are dropped, not while they are dragged. */
  suppressMoveWhenColumnDragging?: boolean;
  suppressDragLeaveHidesColumns?: boolean;
  /** With 'shift' a resize is at the cost of the next column, unless Shift is held. */
  colResizeDefault?: 'shift';
  suppressAutoSize?: boolean;
  autoSizePadding?: number;
  skipHeaderOnAutoSize?: boolean;
  autoSizeStrategy?: AutoSizeStrategy;

  groupDefaultExpanded?: number;
  /** Grouping by a column hides it and ungrouping shows it again, unless this says not to. */
  suppressGroupChangesColumnVisibility?: boolean | 'suppressHideOnGroup' | 'suppressShowOnUngroup';
  /** How many of the columns the rows are grouped by people cannot take away, counted from the first; -1 for all. */
  groupLockGroupColumns?: number;
  /** Groups in one column, one column for each level, rows across all columns, or columns of the page's own with `showRowGroup`. */
  groupDisplayType?: 'singleColumn' | 'multipleColumns' | 'groupRows' | 'custom';
  /** Draws group rows for 'groupRows' in place of the grid. */
  groupRowRenderer?: any;
  groupRowRendererParams?: any;
  /** Adds a row with a group's totals while it is open. */
  groupTotalRow?: 'top' | 'bottom' | ((params: { node: RowNode<T>; api: GridApi<T>; context: any }) => 'top' | 'bottom' | undefined);
  /** Adds a row with the totals of all rows. */
  grandTotalRow?: 'top' | 'bottom' | 'pinnedTop' | 'pinnedBottom';
  alwaysShowGrandTotalRow?: boolean;
  /** Headers of open groups do not stay in view while their rows scroll by. */
  suppressGroupRowsSticky?: boolean;
  /** Nor do total rows, or only one kind of them. */
  suppressStickyTotalRow?: boolean | 'grand' | 'group';
  /** How much of the height rows that stay may take at the top, and as much at the bottom; half unless given. */
  stickyRowsMaxViewportRatio?: number;
  /** Open groups show their totals even when they have a total row. */
  groupSuppressBlankHeader?: boolean;
  alwaysAggregateAtRootLevel?: boolean;
  /** Sorting by anything but what they are made of leaves groups where they are, and only sorts the rows in them. */
  groupMaintainOrder?: boolean;
  /** The order of groups that nothing sorts, in place of the one they came in. */
  initialGroupOrderComparator?: (params: { nodeA: RowNode<T>; nodeB: RowNode<T>; api: GridApi<T>; context: any }) => number;
  /** Makes all totals of a group at once, by column id. */
  getGroupRowAgg?: (params: { nodes: RowNode<T>[]; api: GridApi<T>; context: any }) => any;
  /** Totals are of all rows, also those the filter hides. */
  suppressAggFilteredOnly?: boolean;
  /** Filters on value columns look at the totals of groups as well as at rows, and a group that passes shows all its rows. */
  groupAggFiltering?: boolean | ((params: { node: RowNode<T>; api: GridApi<T>; context: any }) => boolean);
  /** Rows also say which group they are in. */
  showOpenedGroup?: boolean;
  /** Groups of one give way to the one. */
  groupHideParentOfSingleChild?: boolean | 'leafGroupsOnly';
  /** @deprecated Use `groupHideParentOfSingleChild`. */
  groupRemoveSingleChildren?: boolean;
  /** @deprecated Use `groupHideParentOfSingleChild: 'leafGroupsOnly'`. */
  groupRemoveLowestSingleChildren?: boolean;
  /** Open groups have no row; the first row in them says which ones they are. */
  groupHideOpenParents?: boolean;
  /** With a column for each level: only those down to the first closed one. */
  groupHideColumnsUntilExpanded?: boolean;
  /** Rows without a value stay next to the groups rather than in one called "(Blanks)". */
  groupAllowUnbalanced?: boolean;
  /** Which groups are open at first, one by one, in place of `groupDefaultExpanded`. */
  isGroupOpenByDefault?: (params: IsGroupOpenByDefaultParams<T>) => boolean;
  /** The rows make up a tree. It takes one of the three below to say how. */
  treeData?: boolean;
  /** The keys on the way to a row, its own last. Groups stand in for rows that are missing on the way. */
  getDataPath?: (data: T) => string[];
  /** The field with the rows in a row. */
  treeDataChildrenField?: string;
  /** The field with the id of the row that a row is in. Takes `getRowId`. */
  treeDataParentIdField?: string;
  /** With 'custom', the page has columns with `showRowGroup` for the tree. */
  treeDataDisplayType?: 'auto' | 'custom';
  /** Of what is in a row that passes the filters, only show what passes too. */
  excludeChildrenWhenTreeDataFiltering?: boolean;
  /** Rows open to show their detail below them: another grid, unless `detailCellRenderer` has something else there. */
  masterDetail?: boolean;
  /** Which rows do; without it all of them. */
  isRowMaster?: (dataItem: T) => boolean;
  isMasterOpenByDefault?: (params: GridCommon<T> & { rowNode: RowNode<T>; data: T; level: number }) => boolean;
  /** How many levels start open, counting the groups they are in; -1 is all. Without it, as many as `groupDefaultExpanded` says. */
  masterDefaultExpanded?: number;
  /** Closed details are there as they were when they open again, for as many as `keepDetailRowsCount` says. */
  keepDetailRows?: boolean;
  keepDetailRowsCount?: number;
  detailCellRenderer?: any;
  detailCellRendererParams?: any;
  detailRowHeight?: number;
  /** Details are as high as what is in them. */
  detailRowAutoHeight?: boolean;
  /** Rows that a renderer has all to itself, across all columns. */
  isFullWidthRow?: (params: { rowNode: RowNode<T>; api: GridApi<T>; context: any }) => boolean;
  fullWidthCellRenderer?: any;
  fullWidthCellRendererParams?: any;
  aggFuncs?: Record<string, IAggFunc<T>>;
  suppressAggFuncInHeader?: boolean;

  pivotMode?: boolean;
  pivotDefaultExpanded?: number;
  pivotMaxGeneratedColumns?: number;
  pivotRowTotals?: 'before' | 'after';
  pivotColumnGroupTotals?: 'before' | 'after';
  suppressExpandablePivotGroups?: boolean;
  enableStrictPivotColumnOrder?: boolean;
  removePivotHeaderRowWhenSingleValueColumn?: boolean;
  /** Both change the definition they are given. */
  processPivotResultColDef?: (colDef: ColDef<T>) => void;
  processPivotResultColGroupDef?: (colGroupDef: ColGroupDef<T>) => void;

  /** Called when the grid gets too narrow for its pinned columns, with those it is about to unpin; returns the ones to unpin. */
  processUnpinnedColumns?: (params: GridCommon<T> & { columns: Column<T>[]; viewportWidth: number }) => Column<T>[] | null | undefined;

  rowHeight?: number;
  headerHeight?: number;
  /** Gives every column cells, not only those in view. */
  suppressColumnVirtualisation?: boolean;
  groupHeaderHeight?: number;
  /** Leaves out header rows without a single group in them, rather than keeping one for each level there is. */
  hidePaddedHeaderRows?: boolean;
  pivotHeaderHeight?: number;
  pivotGroupHeaderHeight?: number;
  rowBuffer?: number;
  /** How long a cell that changed stays lit, and how long it takes to fade after that, in ms: 500 and 1000. */
  cellFlashDuration?: number;
  cellFadeDuration?: number;
  /** Light up cells too that only changed because the rows were filtered. */
  allowShowChangeAfterFilter?: boolean;
  domLayout?: 'normal' | 'autoHeight';
  loading?: boolean;
  suppressNoRowsOverlay?: boolean;
  suppressLoadingOverlay?: boolean;
  suppressRowHoverHighlight?: boolean;
  /** Has rows follow each other in the page as they do on screen, for screen readers. */
  ensureDomOrder?: boolean;
  unSortIcon?: boolean;
  suppressScrollOnNewData?: boolean;
  rowClass?: string | string[];
  getRowClass?: (params: RowClassParams<T>) => string | string[] | undefined;
  rowClassRules?: Record<string, (params: RowClassParams<T>) => boolean>;
  rowStyle?: CellStyle;
  getRowStyle?: (params: RowClassParams<T>) => CellStyle | undefined;
  getRowHeight?: (params: { node: RowNode<T>; data: T | undefined; api: GridApi<T>; context: any }) => number | null | undefined;
  styleNonce?: string;
  /** How it looks: a theme object, or 'legacy' to go by the variables of a stylesheet in the page. */
  theme?: Theme | 'legacy';
  /** Where the styles of the theme go, if not in the head of the page or the shadow root. */
  themeStyleContainer?: HTMLElement | (() => HTMLElement | undefined);
  /** The CSS layer that all styles go in. */
  themeCssLayer?: string;
  /** Loads the fonts of the theme that are Google's from there. */
  loadThemeGoogleFonts?: boolean;
}
