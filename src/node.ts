import { AUTO_COLUMN, type Column } from './columns';
import type { Grid } from './grid';
import type { SelectionSource } from './types';
import { warnOnce } from './warn';

/** A row, or a group of rows. The grid keeps one object per row for as long as the row exists. */
export class RowNode<T = any> {
  readonly rowPinned: 'top' | 'bottom' | null = null;
  readonly footer = false;
  readonly master = false;
  destroyed = false;

  /** `line` is the engine's number: a row, or -1 - node for a group; the root is -1. */
  constructor(readonly grid: Grid<T>, readonly id: string, public data: T | undefined, public line: number, readonly group: boolean) {}

  /** Where the row is on display, or null when it is not. */
  get rowIndex(): number | null {
    if (this.destroyed) return null;
    const at = this.grid.synced().positionOf(this.line);
    return at < 0 ? null : at;
  }
  get rowHeight(): number { return this.grid.rowHeight; }
  get rowTop(): number | null { const at = this.rowIndex; return at === null ? null : at * this.rowHeight; }
  get displayed(): boolean { return this.rowIndex !== null; }
  get level(): number {
    if (this.line === -1) return -1;
    return this.group ? this.grid.synced().levelOf(-1 - this.line) : this.grid.groupColumns.length;
  }
  get uiLevel(): number { return this.level; }
  get parent(): RowNode<T> | null {
    if (this.line === -1) return null;
    const e = this.grid.synced();
    return this.grid.groupNode(this.group ? e.parentOf(-1 - this.line) : e.homeOf(this.line));
  }

  get key(): string | null { return this.group && this.line !== -1 ? this.grid.synced().keyOfNode(-1 - this.line) : null; }
  get rowGroupColumn(): Column<T> | null { return this.group && this.line !== -1 ? this.grid.groupColumns[this.level] : null; }
  get rowGroupIndex(): number | null { return this.group && this.line !== -1 ? this.level : null; }
  get field(): string | null { return this.rowGroupColumn?.colDef.field ?? null; }
  get leafGroup(): boolean | undefined { return this.group ? this.level === this.grid.groupColumns.length - 1 : undefined; }
  /** The value the rows of a group share. */
  get groupValue(): any { return this.group ? this.grid.synced().valueOfNode(-1 - this.line) : undefined; }
  /** That value by the column showing it. */
  get groupData(): Record<string, any> | null { return this.group && this.line !== -1 ? { [AUTO_COLUMN]: this.groupValue } : null; }
  get aggData(): Record<string, any> | undefined { return this.group && (this.line !== -1 || this.grid.pivotMode) ? this.grid.aggData(this) : undefined; }
  get allChildrenCount(): number | null { return this.group ? this.grid.synced().sizeOf(-1 - this.line) : null; }
  /** What the group holds, whatever the filter hides. */
  get childrenAfterGroup(): RowNode<T>[] | null {
    return this.group ? this.grid.membersOf(-1 - this.line).map((line) => this.grid.nodeAt(line)) : null;
  }
  get childrenAfterSort(): RowNode<T>[] | null {
    return this.group ? this.grid.synced().childrenOf(-1 - this.line).map((line) => this.grid.nodeAt(line)) : null;
  }
  get allLeafChildren(): RowNode<T>[] | null {
    return this.group ? this.grid.synced().rowsOf(-1 - this.line).map((line) => this.grid.nodeAt(line)) : null;
  }

  get expanded(): boolean { return this.group && this.grid.synced().isOpen(-1 - this.line); }
  set expanded(open: boolean) { this.setExpanded(open); }
  setExpanded(open: boolean): void { if (this.group && this.line !== -1) this.grid.expand(this, open); }
  /** The lowest groups have nothing to show in pivot mode, where rows stay out of sight. */
  isExpandable(): boolean { return this.group && !(this.grid.pivotMode && this.leafGroup); }
  hasChildren(): boolean { return this.group; }

  get selectable(): boolean { return this.grid.selection.isSelectable(this); }
  /** Undefined for a group of which only a part is selected. */
  isSelected(): boolean | undefined { return this.grid.selection.isSelected(this); }
  /** With `clearSelection` nothing else stays selected. */
  setSelected(newValue: boolean, clearSelection = false, source: SelectionSource = 'api'): void { this.grid.selection.set([this], newValue, source, clearSelection); }

  /** Replaces the data. The row keeps its place until the grid next sorts and filters. */
  setData(data: T): void { this.grid.editRow(this, data); }
  updateData(data: T): void { this.grid.editRow(this, data); }
  setDataValue(colKey: string | Column<T>, value: any, eventSource?: string): boolean { return this.grid.editCell(this, colKey, value, eventSource); }
}

/** A row held above or below the others. The engine knows nothing of it: no sort, filter or group applies. */
export class PinnedNode<T = any> extends RowNode<T> {
  /** Its place among those pinned to the same side. */
  at = 0;
  /** Goes up when its data changes. */
  version = 0;

  constructor(grid: Grid<T>, id: string, data: T, override readonly rowPinned: 'top' | 'bottom') { super(grid, id, data, NaN, false); }

  override get rowIndex(): number | null { return this.destroyed ? null : this.at; }
  override get rowTop(): number | null { return this.destroyed ? null : this.at * this.rowHeight; }
  override get displayed(): boolean { return false; }
  override get level(): number { return 0; }
  override get parent(): RowNode<T> | null { return null; }
  override get selectable(): boolean { return true; }
  override isSelected(): boolean { return false; }
  override setSelected(): void { warnOnce('pinned rows cannot be selected'); }
}
