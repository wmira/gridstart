import type { Column } from './columns';
import { Handle } from './fill';
import type { Grid } from './grid';
import type { RowNode } from './node';
import type { CellPosition, CellRange, CellRangeParams, CellSelectionOptions, FillHandleOptions, RangeHandleOptions, RowPosition } from './types';
import type { Cell, Row, View } from './view';
import { warnOnce } from './warn';

/** What `cellSelection` and the older options that came before it ask for, in one shape. */
interface Rules<T> { multi: boolean; columns: boolean; highlight: boolean; handle: RangeHandleOptions | FillHandleOptions<T> | null }

/** A block of cells between two places. Its columns may have gaps where some were taken out. */
export interface Range<T = any> {
  /** Left out, it is about every row there is. */
  start?: RowPosition;
  end?: RowPosition;
  columns: Column<T>[];
  /** The column it was begun in, and the one its moving end is at. */
  from: Column<T>;
  to: Column<T>;
  /** The one that came of the last press on a header, whatever became of it since. */
  head?: boolean;
}
/** Rows by their number counted over all three kinds, and columns by their place. */
export interface Block { top: number; bottom: number; left: number; right: number }

/** A range as it is drawn. */
interface Shape<T> { top: number; bottom: number; has: Set<Column<T>>; first: Set<Column<T>>; last: Set<Column<T>> }
/** What a fill in progress marks: cells, and which of their sides. */
export interface Marks { block: Block; sides: number }

export const TOP = 1, RIGHT = 2, BOTTOM = 4, LEFT = 8;
const SINGLE = 16, FILL = 32, COUNT = 1024;
const SIDES = [[TOP, 'top'], [RIGHT, 'right'], [BOTTOM, 'bottom'], [LEFT, 'left']] as const;
const same = (a: RowPosition, b: RowPosition) => a.rowIndex === b.rowIndex && a.rowPinned === b.rowPinned;
const row = ({ rowIndex, rowPinned }: RowPosition): RowPosition => ({ rowIndex, rowPinned: rowPinned ?? null });

/** Which cells are selected, as ranges of rows by columns, and what the mouse and keys do about it. */
export class Ranges<T = any> {
  list: Range<T>[] = [];
  /** Goes up with everything that changes how cells look. */
  version = 0;
  marks: Marks | null = null;
  readonly handle: Handle<T>;
  private shapes: { at: number; list: Shape<T>[]; first: number; last: number } = { at: -1, list: [], first: 0, last: -1 };
  /** The column that Shift stretches a selection of columns from. */
  private headAnchor: Column<T> | null = null;
  /** The cell that the last range was begun in, by which the keys stretch it: even when that cell was taken out of it. */
  origin: CellPosition<T> | null = null;
  private endDrag: (() => void) | null = null;

  constructor(private grid: Grid<T>, private view: View<T>) { this.handle = new Handle(grid, view, this); }

  get on(): boolean { const o = this.grid.options; return !!(o.cellSelection ?? o.enableRangeSelection); }

  get rules(): Rules<T> {
    const o = this.grid.options;
    const s: CellSelectionOptions<T> = typeof o.cellSelection === 'object' ? o.cellSelection : {};
    const old = typeof o.cellSelection === 'object' ? null : o.enableFillHandle
      ? { mode: 'fill' as const, direction: o.fillHandleDirection, suppressClearOnFillReduction: o.suppressClearOnFillReduction, setFillValue: o.fillOperation }
      : o.enableRangeHandle ? { mode: 'range' as const } : null;
    return { multi: !(s.suppressMultiRanges ?? o.suppressMultiRangeSelection), columns: s.enableColumnSelection === true, highlight: s.enableHeaderHighlight === true, handle: s.handle ?? old };
  }

  destroy(): void { this.endDrag?.(); }

  // ── rows by number: those pinned to the top first, those pinned to the bottom last ───────────

  get counts(): { top: number; body: number; bottom: number; all: number } {
    const { pinnedRows: p } = this.grid;
    const body = this.grid.synced().displayed;
    return { top: p.top.length, body, bottom: p.bottom.length, all: p.top.length + body + p.bottom.length };
  }
  /** A range may reach further down than there are rows: that is a half past the last. */
  numberOf({ rowIndex, rowPinned }: RowPosition): number {
    const { top, body } = this.counts;
    return rowPinned === 'top' ? rowIndex : rowPinned === 'bottom' ? top + body + rowIndex : top + Math.min(rowIndex, body - 0.5);
  }
  placeOf(at: number): RowPosition {
    const { top, body } = this.counts;
    const n = Math.floor(at);
    return n < top ? { rowIndex: n, rowPinned: 'top' } : n < top + body ? { rowIndex: n - top, rowPinned: null } : { rowIndex: n - top - body, rowPinned: 'bottom' };
  }
  /** The rows from one number to another, both included, as far as they are there. */
  rows(from: number, to: number): RowNode<T>[] {
    const { grid } = this;
    const { top, body, all } = this.counts;
    const a = Math.max(0, Math.ceil(from));
    const b = Math.min(all - 1, Math.floor(to));
    if (b < a) return [];
    const lines = Array.from(grid.synced().window(Math.max(0, a - top), Math.max(0, Math.min(body, b - top + 1) - Math.max(0, a - top))));
    return [...grid.pinnedRows.top.slice(a, b + 1), ...lines.map((line) => grid.nodeAt(line)), ...grid.pinnedRows.bottom.slice(Math.max(0, a - top - body), Math.max(0, b + 1 - top - body))];
  }
  /** The numbers of a range's first and last row. */
  span({ start, end }: Range<T>): [number, number] {
    if (!start || !end) return [0, this.counts.all - 1];
    const a = this.numberOf(start);
    const b = this.numberOf(end);
    return a < b ? [a, b] : [b, a];
  }
  nodesIn(r: Range<T>): RowNode<T>[] { return this.rows(...this.span(r)); }

  // ── the ranges ───────────────────────────────────────────────────────────────────────────────

  private between(a: Column<T>, b: Column<T>): Column<T>[] { return this.view.columns.slice(Math.min(a.index, b.index), Math.max(a.index, b.index) + 1); }
  private make(start: RowPosition, from: Column<T>, end: RowPosition, to: Column<T>): Range<T> { return { start: row(start), end: row(end), columns: this.between(from, to), from, to }; }
  /** One with these corners, its first row and column being where it starts. */
  block({ top, bottom, left, right }: Block): Range<T> { const { columns } = this.view; return this.make(this.placeOf(top), columns[left], this.placeOf(bottom), columns[right]); }

  /** Whether they are more than a single cell. */
  get several(): boolean {
    const [r] = this.list;
    return this.list.length > 1 || (r !== undefined && (r.columns.length > 1 || !r.start || !r.end || !same(r.start, r.end)));
  }

  set(list: Range<T>[], started: boolean, finished: boolean): void {
    this.list = list;
    this.changed(started, finished);
  }
  private changed(started: boolean, finished: boolean): void {
    this.version++;
    this.view.schedule();
    this.view.focus.note();
    this.handle.place();
    for (const type of ['cellSelectionChanged', 'rangeSelectionChanged'] as const) this.grid.emit(type, { started, finished });
  }
  clear(): void { if (this.list.length > 0) this.set([], false, true); }

  /** A range of the one cell that got the focus. */
  only({ rowIndex, rowPinned, column }: CellPosition<T>): void {
    if (this.on && column) this.origin = { rowIndex, rowPinned, column };
    if (this.on && column) this.set([this.make({ rowIndex, rowPinned }, column, { rowIndex, rowPinned }, column)], true, true);
  }

  /** The columns were laid out again: those that no longer show are out of the ranges too. */
  follow(): void {
    this.version++;
    if (this.list.length === 0) return;
    const { columns } = this.view;
    const shows = (c: Column<T>) => c.index >= 0 && columns[c.index] === c;
    let fewer = false;
    this.list = this.list.flatMap((r) => {
      const left = r.columns.filter(shows);
      if (left.length < r.columns.length) fewer = true;
      if (left.length === 0) return [];
      left.sort((a, b) => a.index - b.index);
      // it still starts at the side it started at
      const [first, last] = [left[0], left[left.length - 1]];
      const side = (c: Column<T>) => (c === r.columns[0] ? first : c === r.columns[r.columns.length - 1] ? last : shows(c) ? c : null);
      const from = side(r.from) ?? first;
      return [{ ...r, columns: left, from, to: r.from === r.to ? from : side(r.to) ?? (from === first ? last : first) }];
    });
    if (fewer) this.changed(false, true);
  }

  published(): CellRange<T>[] {
    return this.list.map(({ start, end, columns, from }) => ({ startRow: start && { ...start }, endRow: end && { ...end }, columns: columns.slice(), startColumn: from }));
  }

  /** Puts back what was published once. */
  restore(list: CellRange<T>[]): void {
    this.origin = null;
    this.set(list.filter((r) => r.columns.length > 0).map((r) => {
      const columns = r.columns.slice() as Column<T>[];
      const from = (r.startColumn ?? columns[0]) as Column<T>;
      return { start: r.startRow && row(r.startRow), end: r.endRow && row(r.endRow), columns, from, to: from === columns[0] ? columns[columns.length - 1] : columns[0] };
    }), false, true);
  }

  add(p: CellRangeParams<T>): void {
    if (!this.on) return;
    const { columns } = this.view;
    const find = (key: Parameters<Grid<T>['column']>[0]) => {
      const c = this.grid.column(key);
      if (c === null) warnOnce(`no column "${String(key)}" to select cells in`);
      return c;
    };
    let cols: Column<T>[];
    let from: Column<T> | null = null;
    if (p.columns) {
      cols = p.columns.map(find).filter((c) => c !== null && c.index >= 0) as Column<T>[];
      [from = null] = cols;
    } else {
      if (p.columnStart == null || p.columnEnd == null) return;
      from = find(p.columnStart);
      const to = find(p.columnEnd);
      cols = from && to && from.index >= 0 && to.index >= 0 ? columns.slice(Math.min(from.index, to.index), Math.max(from.index, to.index) + 1) : [];
    }
    if (cols.length === 0 || from === null) return;
    if (!this.rules.multi && this.list.length > 1) { warnOnce('suppressMultiRanges allows no more ranges; the new one is left out'); return; }
    const at = (index: number | null, pinned: RowPosition['rowPinned'] | undefined) => (index == null ? undefined : { rowIndex: index, rowPinned: pinned ?? null });
    this.origin = null;
    const to = from === cols[0] ? cols[cols.length - 1] : cols[0];
    this.set([...this.list, { start: at(p.rowStartIndex, p.rowStartPinned), end: at(p.rowEndIndex, p.rowEndPinned), columns: [...new Set(cols)], from, to }], false, true);
  }

  private holds(r: Range<T>, n: number, c: Column<T>): boolean { const [a, b] = this.span(r); return n >= a && n <= b && r.columns.includes(c); }
  has(at: CellPosition<T>): boolean { const n = this.numberOf(at); return this.list.some((r) => this.holds(r, n, at.column)); }

  /** What is left of a range without a block of cells: the rows above, those beside it, and the rows below. */
  private without(r: Range<T>, cut: Range<T>): Range<T>[] {
    const [a, b] = this.span(r);
    const [top, bottom] = this.span(cut);
    const beside = r.columns.filter((c) => !cut.columns.includes(c));
    if (bottom < a || top > b || beside.length === r.columns.length) return [r];
    const part = (from: number, to: number, columns: Column<T>[]): Range<T>[] => {
      if (from > to || columns.length === 0) return [];
      const start = columns.includes(cut.from) ? cut.from : columns[0];
      return [{ start: this.placeOf(from), end: this.placeOf(to), columns, from: start, to: start === columns[0] ? columns[columns.length - 1] : columns[0] }];
    };
    return [...part(a, top - 1, r.columns), ...part(Math.max(a, top), Math.min(b, bottom), beside), ...part(bottom + 1, b, r.columns)];
  }

  // ── the mouse ────────────────────────────────────────────────────────────────────────────────

  /** A button went down on a cell. */
  down(e: MouseEvent, at: CellPosition<T>): void {
    const { focus } = this.view;
    if (e.button === 2 && this.has(at)) return;
    const { multi } = this.rules;
    if (!e.shiftKey) this.origin = at;
    const add = (e.ctrlKey || e.metaKey) && multi;
    const last = this.list[this.list.length - 1];
    if (e.shiftKey && !last) {
      // only a drag from here selects anything
      focus.set(at, false, e);
      this.origin = at;
      if (e.button === 0) this.pull(e, at, at, [], false);
      return;
    }
    const stretch = e.shiftKey && last?.start ? last : null;
    const anchor: CellPosition<T> = stretch ? { ...stretch.start!, column: stretch.from } : at;
    if (e.shiftKey) {
      e.preventDefault();
      const { cell } = focus;
      if (cell && (!same(cell, at) || cell.column !== at.column)) focus.again(e);
      else focus.take();
      // one of all rows has no end to move
      if (!stretch) return;
    } else focus.set(at, false, e);
    const others = stretch ? this.list.slice(0, -1) : add ? this.list : [];
    const cut = add && others.some((r) => this.holds(r, this.numberOf(at), at.column));
    const there = stretch && this.ends(stretch, at);
    const head = stretch?.head;
    if (!there) this.set(this.upTo(at, anchor, others, cut, head), true, true);
    if (e.button === 0) this.pull(e, at, anchor, others, cut, head);
  }

  /** In the lowest row of a range, where it ends sideways, there is nothing to do but to go on from there. */
  private ends(r: Range<T>, at: CellPosition<T>): boolean { return at.column === r.to && this.numberOf(at) === Math.max(this.numberOf(r.start!), this.numberOf(r.end!)); }

  /** The last range goes as far as this cell. */
  reach(to: CellPosition<T>): void {
    const last = this.list[this.list.length - 1];
    if (last?.start && !this.ends(last, to)) this.set(this.upTo(to, { ...last.start, column: last.from }, this.list.slice(0, -1), false, last.head), true, true);
  }

  /** The ranges with the one from the anchor to a cell, or without what is in it. */
  private upTo(to: CellPosition<T>, anchor: CellPosition<T>, others: Range<T>[], cut: boolean, head?: boolean): Range<T>[] {
    const r = { ...this.make(anchor, anchor.column, to, to.column), head };
    return cut ? others.flatMap((o) => this.without(o, r)) : [...others, r];
  }

  private pull(e: MouseEvent, at: CellPosition<T>, anchor: CellPosition<T>, others: Range<T>[], cut: boolean, head?: boolean): void {
    let now = at;
    this.drag(e, 4, {
      move: (to, first) => {
        if (!first && same(to, now) && to.column === now.column) return;
        now = to;
        this.set(this.upTo(to, anchor, others, cut, head), first, false);
      },
      end: (moved) => { if (moved || cut) this.changed(false, true); },
    });
  }

  /** Follows the pointer from cell to cell until it is let go, and scrolls when it gets to an edge. */
  drag(e: MouseEvent, threshold: number, on: { move: (to: CellPosition<T>, first: boolean, m: MouseEvent) => void; end: (moved: boolean, m: MouseEvent | null) => void }): void {
    this.endDrag?.();
    const { view, grid } = this;
    const doc = view.root.ownerDocument;
    const win = doc.defaultView!;
    let last = e;
    let moved = false;
    let timer = 0;
    let ticks = 0;
    const step = (m: MouseEvent) => {
      const to = view.cellUnder(m.clientX, m.clientY);
      if (to === null) return;
      const first = !moved;
      moved = true;
      on.move(to, first, m);
    };
    // the longer it stays at an edge the faster it goes
    const scroll = () => { if (view.scrollBeside(last.clientX, last.clientY, ++ticks > 20 ? 200 : ticks > 10 ? 80 : 40)) step(last); };
    const edges = () => {
      const near = moved && view.edgesAt(last.clientX, last.clientY).some((d) => d !== 0);
      if (near && timer === 0) { ticks = 0; timer = win.setInterval(scroll, 100); }
      if (!near) { win.clearInterval(timer); timer = 0; }
    };
    const move = (m: MouseEvent) => {
      // it was let go where nobody could hear it
      if ((m.buttons & 1) === 0) { stop(m); return; }
      last = m;
      if (!moved) {
        if (Math.max(Math.abs(m.clientX - e.clientX), Math.abs(m.clientY - e.clientY)) < threshold) return;
        grid.emit('dragStarted', { target: e.target });
      }
      step(m);
      edges();
    };
    const stop = (m: MouseEvent | null) => {
      this.endDrag = null;
      win.clearInterval(timer);
      win.removeEventListener('mousemove', move, true);
      win.removeEventListener('mouseup', stop, true);
      doc.removeEventListener('selectstart', no, true);
      if (grid.destroyed) return;
      on.end(moved, m);
      if (moved) grid.emit('dragStopped', { target: e.target });
    };
    const no = (s: Event) => s.preventDefault();
    this.endDrag = () => stop(null);
    win.addEventListener('mousemove', move, true);
    win.addEventListener('mouseup', stop, true);
    doc.addEventListener('selectstart', no, true);
  }

  // ── keys ─────────────────────────────────────────────────────────────────────────────────────

  /** Shift and an arrow key stretch the last range by a cell, or as far as it goes that way. */
  stretch(key: string, far: boolean): void {
    const r = this.list[this.list.length - 1];
    if (!r?.start || !r.end) return;
    const { view } = this;
    const from = this.origin !== null && this.origin.column.index >= 0 ? this.origin : { ...r.start, column: r.from };
    // it ends at the other side than the cell it goes out from, which may have been taken out of it
    const at: CellPosition<T> = { ...r.end, column: r.columns[0] === from.column ? r.columns[r.columns.length - 1] : r.columns[0] };
    let to: CellPosition<T> | null;
    if (!far) to = view.focus.next(key, at);
    else if (key === 'ArrowUp' || key === 'ArrowDown') {
      const { body, top, bottom } = this.counts;
      const count = at.rowPinned === null ? body : at.rowPinned === 'top' ? top : bottom;
      to = { ...at, rowIndex: key === 'ArrowUp' ? 0 : count - 1 };
    } else to = { ...at, column: view.columns[key === 'ArrowLeft' ? 0 : view.columns.length - 1] };
    if (to === null || (!far && same(to, at) && to.column === at.column)) return;
    this.set([this.make(from, from.column, to, to.column)], false, true);
    if (key === 'ArrowLeft' || key === 'ArrowRight') view.showColumn(to.column);
    else if (to.rowPinned === null) view.showRow(to.rowIndex, null);
  }

  all(): void {
    this.origin = null;
    const { columns } = this.view;
    const { all } = this.counts;
    if (all > 0 && columns.length > 0) this.set([this.block({ top: 0, bottom: all - 1, left: 0, right: columns.length - 1 })], false, true);
  }

  // ── headers ──────────────────────────────────────────────────────────────────────────────────

  /** Selects columns by their header: more of them with Ctrl, and all from the last one to this with Shift. */
  columns(cols: Column<T>[], e: MouseEvent | KeyboardEvent): void {
    const { all } = this.counts;
    if (all === 0 || cols.length === 0) return;
    const start = this.placeOf(0);
    const end = this.placeOf(all - 1);
    const whole = (columns: Column<T>[], from = columns[0]): Range<T> => ({ start, end, columns, from, to: from === columns[0] ? columns[columns.length - 1] : columns[0], head: true });
    // however it was made
    const entire = (r: Range<T> | undefined) => r?.start !== undefined && r.end !== undefined && this.numberOf(r.start) === 0 && this.numberOf(r.end) === all - 1;
    if (e.shiftKey) {
      if (this.headAnchor === null || this.headAnchor.index < 0) return;
      const last = this.list[this.list.length - 1];
      const old = this.list.find((r) => r.head) ?? (entire(last) ? last : undefined);
      const from = entire(old) ? old!.from : this.headAnchor;
      const ends = [from.index, ...cols.map((c) => c.index)];
      const range = whole(this.view.columns.slice(Math.min(...ends), Math.max(...ends) + 1), entire(old) ? from : undefined);
      if (entire(old) && old!.columns.length === range.columns.length && old!.columns.every((c) => range.columns.includes(c))) return;
      this.set(old ? this.list.map((r) => (r === old ? range : r)) : [...this.list, range], old !== undefined, true);
      return;
    }
    for (const r of this.list) r.head = false;
    this.origin = null;
    this.headAnchor = cols[0];
    if (!(e.ctrlKey || e.metaKey) || !this.rules.multi) { this.set([whole(cols, cols[0])], false, true); return; }
    const taken = (c: Column<T>) => this.list.some((r) => entire(r) && r.columns.includes(c));
    if (!cols.every(taken)) { this.set([...this.list, whole(cols, cols[0])], false, true); return; }
    this.set(this.list.flatMap((r) => {
      if (!entire(r)) return [r];
      const left = r.columns.filter((c) => !cols.includes(c));
      return left.length === 0 ? [] : [{ ...whole(left, left.includes(r.from) ? r.from : left[0]), head: false }];
    }), true, true);
  }

  // ── how it looks ─────────────────────────────────────────────────────────────────────────────

  /** Works out what the ranges look like now. Called before rows are drawn. */
  prepare(): void {
    const { shapes: s, view } = this;
    if (this.list.length === 0 && s.list.length === 0) { s.at = this.version; return; }
    const { all, top } = this.counts;
    if (s.at === this.version && s.last === all - 1 && s.first === top) return;
    if (s.at === this.version) this.version++;
    const { columns } = view;
    this.shapes = {
      at: this.version, first: top, last: all - 1,
      list: this.list.map((r) => {
        const has = new Set(r.columns);
        const [a, b] = this.span(r);
        return { top: a, bottom: b, has, first: new Set(r.columns.filter((c) => !has.has(columns[c.index - 1]))), last: new Set(r.columns.filter((c) => !has.has(columns[c.index + 1]))) };
      }),
    };
  }

  /** Marks the cells of a row that are in ranges. */
  shade(r: Row<T>): void {
    if (r.shade === this.version && r.shadedAt === r.pos) return;
    r.shade = this.version;
    r.shadedAt = r.pos;
    const { list } = this.shapes;
    if (list.length === 0 && this.marks === null && !r.shaded) return;
    const n = this.numberOf({ rowIndex: r.pos, rowPinned: r.node?.rowPinned ?? null });
    const here = list.filter((s) => n >= s.top && n <= s.bottom);
    const single = this.list.length === 1 && !this.several;
    r.shaded = false;
    for (const c of r.cells) {
      let bits = 0;
      for (const s of here) {
        if (!s.has.has(c.col)) continue;
        bits += COUNT;
        if (single) bits |= SINGLE;
        else bits |= (n === s.top ? TOP : 0) | (n === s.bottom ? BOTTOM : 0) | (s.first.has(c.col) ? LEFT : 0) | (s.last.has(c.col) ? RIGHT : 0);
      }
      bits |= this.marked(n, c.col.index) * FILL;
      if (bits > 0) r.shaded = true;
      if (bits !== c.shade) this.draw(c, bits);
    }
  }

  private marked(n: number, column: number): number {
    if (this.marks === null) return 0;
    const { block: b, sides } = this.marks;
    if (n < b.top || n > b.bottom || column < b.left || column > b.right) return 0;
    return sides & ((n === b.top ? TOP : 0) | (n === b.bottom ? BOTTOM : 0) | (column === b.left ? LEFT : 0) | (column === b.right ? RIGHT : 0));
  }

  private draw(c: Cell<T>, bits: number): void {
    const { classList: on } = c.el;
    const was = c.shade;
    c.shade = bits;
    const [now, before] = [Math.min(4, Math.floor(bits / COUNT)), Math.min(4, Math.floor(was / COUNT))];
    if (now !== before) {
      if (before > 0) on.remove(`ag-cell-range-selected-${before}`);
      if (now > 0) on.add(`ag-cell-range-selected-${now}`);
      on.toggle('ag-cell-range-selected', now > 0);
      if (now > 0) c.el.setAttribute('aria-selected', 'true');
      else c.el.removeAttribute('aria-selected');
    }
    const other = bits ^ was;
    if (other & SINGLE) on.toggle('ag-cell-range-single-cell', (bits & SINGLE) !== 0);
    for (const [bit, name] of SIDES) {
      if (other & bit) on.toggle(`ag-cell-range-${name}`, (bits & bit) !== 0);
      if (other & (bit * FILL)) on.toggle(`ag-selection-fill-${name}`, (bits & (bit * FILL)) !== 0);
    }
  }

  /** Marks the headers of columns with cells in ranges. */
  markHeads(): void {
    const { highlight, columns } = this.on ? this.rules : { highlight: false, columns: false };
    const hit = new Set(highlight ? this.list.flatMap((r) => r.columns) : []);
    for (const h of this.view.heads) {
      if (h.floating) continue;
      h.el.classList.toggle('ag-header-range-highlight', h.column ? hit.has(h.column) : h.group!.columns.every((c) => hit.has(c)));
      if (h.group) h.el.classList.toggle('ag-header-group-cell-selectable', columns);
    }
  }
}
