import type { Column } from './columns';
import type { Grid } from './grid';
import type { RowNode } from './node';
import type { CellRange, EventName, RowPosition } from './types';

interface Change<T> { node: RowNode<T>; col: Column<T>; from: any; to: any }
/** What one key, paste, fill or edit did, and which cells were selected before and after if that is to come back. */
interface Action<T> { changes: Change<T>[]; ranges?: { from: CellRange<T>[]; to: CellRange<T>[] } }

/** Events after which the rows and columns are no longer what they were. */
const OTHER = new Set<EventName>(['modelUpdated', 'columnPivotModeChanged', 'newColumnsLoaded', 'columnGroupOpened', 'columnRowGroupChanged', 'columnMoved', 'columnPinned', 'columnVisible']);

/** Ctrl+Z and Ctrl+Y for what people changed in cells. Changes from the code are none of its business. */
export class Undo<T = any> {
  private readonly limit: number;
  private done: Action<T>[] = [];
  private undone: Action<T>[] = [];
  private changes: Change<T>[] = [];
  /** What is going on, during which every change counts. */
  private during: 'keys' | 'paste' | 'fill' | null = null;
  private cell: { node: RowNode<T>; col: Column<T> } | null = null;
  private row: RowNode<T> | null = null;
  private big = false;
  private batching = false;

  constructor(private grid: Grid<T>) {
    const { undoRedoCellEditing, undoRedoCellEditingLimit = 10 } = grid.options;
    this.limit = undoRedoCellEditing ? Math.max(0, undoRedoCellEditingLimit) : 0;
  }

  get on(): boolean { return this.limit > 0; }
  get sizes(): [number, number] { return [this.done.length, this.undone.length]; }
  clear(): void { this.done = []; this.undone = []; }

  private push(action: Action<T>): void {
    this.changes = [];
    if (action.changes.length > 0) {
      if (this.done.length >= this.limit) this.done.shift();
      this.done.push(action);
    } else if (!this.batching) return;
    this.undone.length = 0;
  }

  /** Every event of the grid comes by here, as it is raised. */
  hear(type: EventName, e: any): void {
    if (!this.on) return;
    if (OTHER.has(type)) { this.clear(); return; }
    switch (type) {
      case 'cellValueChanged':
        if (this.during !== null || this.row === e.node || (this.cell?.node === e.node && this.cell?.col === e.column)) this.changes.push({ node: e.node, col: e.column, from: e.oldValue, to: e.value });
        break;
      case 'rowEditingStarted': this.row = e.node; break;
      case 'rowEditingStopped': this.push({ changes: this.changes }); this.row = null; break;
      case 'cellEditingStarted': this.cell = { node: e.node, col: e.column }; break;
      case 'cellEditingStopped':
        this.cell = null;
        if (e.valueChanged && this.row === null && this.during === null) this.push({ changes: this.changes });
        break;
      case 'pasteStart': this.during = 'paste'; break;
      case 'pasteEnd': this.during = null; this.push({ changes: this.changes }); break;
      case 'fillStart': this.during = 'fill'; break;
      case 'fillEnd': this.during = null; this.push({ changes: this.changes, ranges: { from: [e.initialRange], to: [e.finalRange] } }); break;
      case 'batchEditingStarted': this.batching = this.big = true; break;
      case 'bulkEditingStarted': this.big = true; break;
      case 'batchEditingStopped': case 'bulkEditingStopped': {
        if (!this.big) break;
        this.big = this.batching = false;
        const changes = (e.changes as any[]).map((c) => ({ node: this.nodeAt(c)!, col: this.grid.byColId(c.columnId)!, from: c.oldValue, to: c.newValue })).filter((c) => c.node && c.col);
        if (changes.length > 0) this.push({ changes });
      }
    }
  }
  private nodeAt(c: RowPosition): RowNode<T> | undefined { return this.grid.view.focus.nodeAt({ ...c, column: null! }); }

  /** What a key does to cells is one step, with the ranges it did that to. */
  key(run: () => void): void {
    if (!this.on) { run(); return; }
    this.during = 'keys';
    try { run(); } finally { this.during = null; }
    const { ranges } = this.grid.view;
    const list = ranges.published();
    this.push({ changes: this.changes, ...(ranges.on ? { ranges: { from: list, to: list } } : {}) });
  }

  undo(source: 'api' | 'ui'): void { this.go(source, 'undo', this.done, this.undone); }
  redo(source: 'api' | 'ui'): void { this.go(source, 'redo', this.undone, this.done); }

  private go(source: 'api' | 'ui', way: 'undo' | 'redo', from: Action<T>[], to: Action<T>[]): void {
    const { grid } = this;
    grid.emit(`${way}Started`, { source });
    const action = from.pop();
    if (action) {
      grid.hold(() => { for (const { node, col, from: was, to: is } of action.changes) if (node.rowIndex !== null) grid.editCell(node, col, way === 'undo' ? was : is, way); });
      // showing it may end an edit, which is a step of its own and forgets what was undone before
      this.show(action, way);
      to.push(action);
    }
    grid.emit(`${way}Ended`, { source, operationPerformed: action !== undefined });
  }

  private show({ changes, ranges }: Action<T>, way: 'undo' | 'redo'): void {
    const { view } = this.grid;
    const there = (node: RowNode<T>, column: Column<T>) => {
      const { rowIndex, rowPinned } = node;
      if (rowIndex === null) return null;
      if (rowPinned === null) view.showRow(rowIndex, null);
      view.showColumn(column);
      const at = { rowIndex, rowPinned, column };
      view.focus.set(at, true);
      return at;
    };
    if (ranges) {
      const list = (way === 'undo' ? ranges.from : ranges.to).filter(Boolean);
      const last = list[list.length - 1];
      const node = last?.startRow && this.nodeAt(last.startRow);
      if (node) there(node, last.startColumn);
      view.ranges.restore(list);
      return;
    }
    const at = there(changes[0].node, changes[0].col);
    if (at && view.ranges.on) view.ranges.only(at);
  }
}
