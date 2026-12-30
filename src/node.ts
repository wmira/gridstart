import type { Column } from './columns';
import { detailOf, isFoot, nodeOf } from './engine';
import type { Grid } from './grid';
import type { DataValueFrom, DetailGridInfo, SelectionSource } from './types';
import { warnOnce } from './warn';

/** A row, or a group of rows. The grid keeps one object per row for as long as the row exists. */
export class RowNode<T = any> {
  readonly rowPinned: 'top' | 'bottom' | null = null;
  /** Whether it can be opened to show its detail, which is then a row of its own below it. */
  master = false;
  readonly detail: boolean = false;
  /** That row, once there is one. */
  detailNode: RowNode<T> | undefined = undefined;
  /** For a detail: the grid in it. */
  detailGridInfo: DetailGridInfo | null = null;
  destroyed = false;
  /** Whether it only stands in for a row that a server has yet to send, and whether that went wrong. */
  stub = false;
  failedLoad = false;
  /** Whether a server made it, groups with their totals too. */
  get served(): boolean { return false; }
  /** Its own height, null for the usual one. */
  tall: number | null = null;
  /** Whether that is known, rather than taken to be so until it comes into view. */
  sized = false;
  /** What its cells in columns with `autoHeight` need, as last seen. */
  content = 0;

  /** `line` is the engine's number of a row, of a group's header or of its total row; the root's header is -1. */
  constructor(readonly grid: Grid<T>, readonly id: string, public data: T | undefined, public line: number, public group: boolean) { this.row = group ? -1 : line; }

  /** The engine's number of the row whose data it has, which in a tree may be the head of a group, or -1. */
  readonly row: number;
  /** Whether it is a group and no row as well. */
  get bare(): boolean { return this.group && this.row < 0; }
  /** Whether its place is one of a tree. */
  private get placed(): boolean { return this.grid.tree !== null && this.rowPinned === null && !this.detail && !(this.group && this.tree === 0); }

  /** The engine's number for the group that this is the header or the total row of; 0 is the root. */
  get tree(): number { return nodeOf(this.line); }
  /** Whether it is a total row, which stands for its group in all but where it is. */
  get footer(): boolean { return isFoot(this.line); }

  /** Where the row is on display, or null when it is not. */
  get rowIndex(): number | null {
    if (this.destroyed) return null;
    const at = this.grid.lines.positionOf(this.line);
    return at < 0 ? null : at;
  }
  get rowHeight(): number { return this.grid.lines.of(this); }
  /** The rows move to make room at `api.onRowHeightChanged()`. */
  setRowHeight(height: number | null | undefined): void {
    this.tall = height ?? null;
    this.sized = height != null;
    this.grid.lines.vary();
  }
  get rowTop(): number | null { const at = this.rowIndex; return at === null ? null : this.grid.lines.depth(at); }
  get displayed(): boolean { return this.rowIndex !== null; }
  get level(): number {
    if (this.tree === 0) return -1;
    const e = this.grid.synced();
    return this.group ? e.depthOf(this.tree) : e.loose ? e.depthOf(e.homeOf(this.line)) + 1 : this.grid.levels.length;
  }
  /** How far in it is: the groups above it that show, unless each has a column of its own. */
  get uiLevel(): number {
    const { grid } = this;
    if (grid.multiColumn || this.tree === 0 || grid.options.groupDisplayType === 'multipleColumns') return 0;
    const e = grid.synced();
    let n = 0;
    // a total row goes below its group's own row, if there is one
    for (let at = !this.group ? e.homeOf(this.line) : this.footer ? this.tree : e.parentOf(this.tree); at !== 0; at = e.parentOf(at)) if (e.hasHead(at)) n++;
    return n;
  }
  get parent(): RowNode<T> | null {
    if (this.tree === 0) return null;
    const e = this.grid.synced();
    return this.grid.groupNode(this.group ? e.parentOf(this.tree) : e.homeOf(this.line));
  }

  get key(): string | null {
    if (this.placed) return this.row < 0 ? this.grid.synced().keyOfNode(this.tree) : this.grid.tree!.at(this.row)?.key ?? null;
    return this.group && this.tree !== 0 ? this.grid.synced().keyOfNode(this.tree) : null;
  }
  /** The keys on the way to a group, its own last. */
  getRoute(): string[] | undefined {
    if (this.key === null) return undefined;
    const route: string[] = [];
    for (let at: RowNode<T> | null = this; at !== null && at.key !== null; at = at.parent) route.unshift(at.key);
    return route;
  }
  get rowGroupColumn(): Column<T> | null { return this.group && this.tree !== 0 ? this.grid.levels[this.grid.synced().levelOf(this.tree)] ?? null : null; }
  get rowGroupIndex(): number | null { return this.group && this.tree !== 0 && this.grid.tree === null ? this.grid.synced().levelOf(this.tree) : null; }
  get field(): string | null { return this.rowGroupColumn?.colDef.field ?? null; }
  get leafGroup(): boolean | undefined { return this.group && this.grid.tree !== null ? false : this.group ? this.grid.synced().depthOf(this.tree) === this.grid.levels.length - 1 && !(this.footer && this.tree === 0) : undefined; }
  /** The value the rows of a group share. */
  get groupValue(): any { return this.placed ? (this.bare ? undefined : this.key) : this.group ? this.grid.synced().valueOfNode(this.tree) : undefined; }
  /** That value by the columns showing it. */
  get groupData(): Record<string, any> | null {
    if (this.placed) return Object.fromEntries(this.grid.showing.map((c) => [c.colId, c.treeValue(this)]));
    return this.group && this.tree !== 0 ? Object.fromEntries(this.grid.showing.filter((c) => c.shows(this.rowGroupColumn)).map((c) => [c.colId, this.groupValue])) : null;
  }
  get aggData(): Record<string, any> | null | undefined { return this.group && (this.tree !== 0 || this.grid.rooted) ? this.grid.aggData(this) : undefined; }
  /** An open group leaves its totals to its total row. */
  get blank(): boolean { return this.group && !this.footer && this.tree !== 0 && !this.grid.options.groupSuppressBlankHeader && this.grid.synced().footAt(this.tree) !== 0 && this.grid.synced().isOpen(this.tree, true); }
  get allChildrenCount(): number | null { return this.group ? this.grid.tree !== null ? this.grid.synced().countOf(this.tree) || null : this.grid.synced().sizeOf(this.tree) : null; }
  /** What the group holds, whatever the filter hides. */
  get childrenAfterGroup(): RowNode<T>[] | null {
    return this.group ? this.grid.membersOf(this.tree).map((line) => this.grid.nodeAt(line)) : null;
  }
  /** The same without what the filter hides. */
  get childrenAfterFilter(): RowNode<T>[] | null {
    return this.group ? this.grid.passing(this.tree).map((line) => this.grid.nodeAt(line)) : null;
  }
  get childrenAfterSort(): RowNode<T>[] | null {
    return this.group ? this.grid.synced().childrenOf(this.tree).map((line) => this.grid.nodeAt(line)) : null;
  }
  /** The rows below, whatever the filter hides. */
  get allLeafChildren(): RowNode<T>[] | null {
    if (!this.group) return null;
    const { grid } = this;
    // a row at the head of a group counts as well
    const within = (node: number): RowNode<T>[] => grid.membersOf(node).flatMap((line) => (line < 0 ? [...(grid.nodeAt(line).bare ? [] : [grid.nodeAt(line)]), ...within(-1 - line)] : [grid.nodeAt(line)]));
    return this.tree === 0 && grid.tree === null ? [...grid.sourceRows()].map((line) => grid.nodeAt(line)) : within(this.tree);
  }

  /** What this group's total is made of: rows, or the groups in it unless `recursive`. With a pivot column only the rows with its keys. */
  getAggregatedChildren(colKey?: string | Column<T> | null, recursive = false): RowNode<T>[] { return this.grid.addends(this, colKey == null ? null : this.grid.column(colKey), recursive); }

  get expanded(): boolean { return this.master && !this.group ? this.grid.details.isOpen(this) : this.group && this.grid.synced().isOpen(this.tree); }
  set expanded(open: boolean) { this.setExpanded(open); }
  setExpanded(open: boolean, event?: Event): void { if (this.master || (this.group && this.tree !== 0 && !this.footer)) this.grid.expand(this, open, event); }
  /** The lowest groups have nothing to show in pivot mode, where rows stay out of sight. */
  isExpandable(): boolean { return this.master || this.group && !this.footer && !(this.grid.pivotMode && this.leafGroup); }
  hasChildren(): boolean { return this.group; }

  get selectable(): boolean { return this.grid.selection.isSelectable(this); }
  /** Undefined for a group of which only a part is selected. */
  isSelected(): boolean | undefined { return this.grid.selection.isSelected(this); }
  /** With `clearSelection` nothing else stays selected. */
  setSelected(newValue: boolean, clearSelection = false, source: SelectionSource = 'api'): void { this.grid.selection.set([this], newValue, source, clearSelection); }

  /** Replaces the data. The row keeps its place until the grid next sorts and filters. */
  setData(data: T): void { this.grid.view.replaced.add(this); this.grid.editRow(this, data); }
  updateData(data: T): void { this.grid.editRow(this, data); }
  /** The value in a column, with what is in an editor (`edit`) or waits in a batch (`batch`) or without. Totals that are objects come as such by default. */
  getDataValue(colKey: string | Column<T>, from: DataValueFrom = 'data'): any {
    let col = this.grid.column(colKey);
    if (col === null) return undefined;
    if (!this.group) col = col.valueColumn ?? col;
    if (from === 'data-raw' && !col.showsGroups) return this.bare ? undefined : col.dataValue(this);
    const v = from === 'edit' || from === 'batch' ? this.grid.view.editing.valueFor(this, col, from) : undefined;
    const value = v ?? (this.group ? this.aggData?.[col.colId] ?? col.value(this) : col.dataValue(this));
    if (from === 'data' || value === null || typeof value !== 'object' || !(col.valueColumn ?? col).aggFunc) return value;
    return typeof value.toNumber === 'function' ? value.toNumber() : 'value' in value ? value.value : value;
  }
  setDataValue(colKey: string | Column<T>, value: any, eventSource?: string): boolean { return this.grid.editCell(this, colKey, value, eventSource); }
}

/** The row below an open master row. It has the same data. */
export class DetailNode<T = any> extends RowNode<T> {
  override readonly detail = true;
  /** Goes up when the data is replaced. */
  version = 0;

  constructor(grid: Grid<T>, readonly of: RowNode<T>) { super(grid, `detail_${of.id}`, of.data, detailOf(of.row), false); }

  override get level(): number { return this.of.level + 1; }
  override get uiLevel(): number { return this.of.uiLevel; }
  override get parent(): RowNode<T> | null { return this.of; }
  override get selectable(): boolean { return false; }
  override isSelected(): boolean { return false; }
  override setSelected(): void {}
}

/** A row held above or below the others. The engine knows nothing of it: no sort, filter or group applies. */
export class PinnedNode<T = any> extends RowNode<T> {
  /** Its place among those pinned to the same side. */
  at = 0;
  /** Goes up when its data changes. */
  version = 0;

  constructor(grid: Grid<T>, id: string, data: T | undefined, override readonly rowPinned: 'top' | 'bottom', line = NaN) { super(grid, id, data, line, line < 0); }

  override get served(): boolean { return this.group && this.grid.server !== null; }
  override get rowIndex(): number | null { return this.destroyed ? null : this.at; }
  override get rowTop(): number | null { return this.destroyed ? null : this.grid.pinnedRows[this.rowPinned].slice(0, this.at).reduce((y, n) => y + n.rowHeight, 0); }
  override get displayed(): boolean { return false; }
  override get level(): number { return this.group ? -1 : 0; }
  override get uiLevel(): number { return 0; }
  override get parent(): RowNode<T> | null { return null; }
  override get selectable(): boolean { return true; }
  override isSelected(): boolean { return false; }
  override setSelected(): void { warnOnce('pinned rows cannot be selected'); }
}
