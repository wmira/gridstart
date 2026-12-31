import type { Column } from './columns';
import type { Grid } from './grid';
import type { ColumnGroup } from './groups';
import type { RowNode } from './node';
import type { CellPosition, HeaderPosition } from './types';
import { div, type Head, type Row, type View } from './view';
import { sizing, takesNext } from './widths';

const MAC = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '');
const ARROWS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
/** How often holding Page Up or Page Down turns the page. */
const PAGE_EVERY = 100;

function guard(): HTMLElement {
  const el = div('ag-tab-guard', 'presentation');
  el.tabIndex = 0;
  return el;
}

/**
 * Which cell or header has the focus, and where keys take it. A cell has it by its place: when rows
 * move, the one that gets there has it. Tab reaches the grid through a guard at either end.
 */
export class Focus<T = any> {
  cell: CellPosition<T> | null = null;
  header: HeaderPosition<T> | null = null;
  readonly before = guard();
  readonly after = guard();

  /** The browser's focus is on a cell or a row, or was before they were drawn again. */
  private had = false;
  private told: object | undefined;
  /** The header row that sideways moves go along, also when a tall header of a lower one is on the way. */
  private along = -1;
  /** The focus is being moved for the grid's own reasons, which is not to be taken for a user's doing. */
  quiet = false;
  hush(run: () => void): void { this.quiet = true; try { run(); } finally { this.quiet = false; } }
  private paged = { up: 0, down: 0 };
  /** How much the next key press resizes by, and the timer that ends it. */
  private step = 1;

  constructor(private grid: Grid<T>, private view: View<T>) {
    for (const el of view.areas) {
      el.addEventListener('keydown', (e) => this.onCellKey(e));
      el.addEventListener('mousedown', (e) => this.onMouseDown(e));
    }
    const { header } = view;
    header.addEventListener('keydown', (e) => this.onHeaderKey(e));
    header.addEventListener('keyup', () => { this.step = 1; });
    view.root.addEventListener('mousedown', () => { this.along = -1; }, true);
    // keys go on from a tall header along the topmost row it reaches
    header.addEventListener('click', (e) => { const c = this.headOf(e.target)?.column; if (c && (c.group?.level ?? -1) + 1 < view.groupRows.length) this.along = (c.group?.level ?? -1) + 1; }, true);
    header.addEventListener('focusin', (e) => this.onHeaderFocus(e));
    header.addEventListener('focusout', (e) => { if (!this.quiet && !header.contains(e.relatedTarget as Node | null)) this.header = null; });
    this.before.addEventListener('focus', (e) => { if (!this.quiet && !this.inside(e) && !this.enter()) this.leave(false); });
    this.after.addEventListener('focus', (e) => { if (!this.quiet && !this.inside(e) && !this.enterBackwards()) this.leave(true); });
  }

  /** Takes the focus as if it came in by Tab. False if there is nothing to have it. */
  come(backwards: boolean): boolean { return backwards ? this.enterBackwards() : this.enter(); }

  /** The focus is on its way out rather than in. */
  private inside(e: FocusEvent): boolean { return e.relatedTarget !== this.before && e.relatedTarget !== this.after && this.view.root.contains(e.relatedTarget as Node | null); }
  private get active(): Element | null { return (this.view.root.getRootNode() as Document | ShadowRoot).activeElement; }
  /** The first and the last row there is to go to, which are those of the page. */
  private get firstRow(): number { return this.grid.lines.begin; }
  private get lastRow(): number { return this.grid.lines.end - 1; }
  private pinned(where: 'top' | 'bottom'): RowNode<T>[] { return this.grid.pinnedRows[where]; }

  // ── cells ────────────────────────────────────────────────────────────────────────────────────

  /** Called before anything is drawn again, which may take the element with the focus away. */
  note(): boolean {
    if (this.cell !== null && !this.had) this.had = this.active !== null && this.marked[0]?.contains(this.active) === true && !this.elsewhere(this.active);
    return this.had;
  }

  /** Whether something is in a grid inside this one. */
  elsewhere(el: Element): boolean { return el.closest('.gridstart') !== this.view.root; }
  private inRows(el: Element | null): boolean { return el !== null && !this.view.header.contains(el) && this.view.root.contains(el) && el.closest('.ag-row') !== null; }

  /** A row is about to show another node, which the focus on it was not for. */
  drop(row: HTMLElement): void { if (row.contains(this.active)) (this.active as HTMLElement).blur(); }

  /** Rows went away, and with them maybe the one with the focus: then the nearest one above has it, or the header. */
  settle(): void {
    const { cell } = this;
    if (!this.had || cell === null || this.taking || !this.placed) return;
    const { column } = cell;
    let { rowIndex, rowPinned } = cell;
    const counts = { top: this.pinned('top').length, bottom: this.pinned('bottom').length };
    const { firstRow, lastRow, grid: { pages, lines } } = this;
    if (rowPinned === null ? lines.shows(rowIndex) : rowIndex < counts[rowPinned]) return;
    if (rowPinned === null) rowIndex = lastRow < firstRow ? -1 : pages.on ? firstRow : lastRow;
    else rowIndex = counts[rowPinned] - 1;
    if (rowIndex < 0 && rowPinned === 'bottom') { rowPinned = null; rowIndex = lastRow; }
    if (rowIndex < 0 && rowPinned === null) { rowPinned = 'top'; rowIndex = counts.top - 1; }
    if (rowIndex < 0) {
      this.had = this.placed = false;
      this.goHeader({ headerRowIndex: this.headerRows - 1, column });
      return;
    }
    this.cell = { rowIndex, rowPinned, column };
    this.tell(true, undefined, true);
  }

  /** Called after drawing: the focus goes to the element that shows its cell now. */
  follow(): void {
    this.mark();
    if (!this.had) return;
    this.had = false;
    const { active } = this;
    // someone else has it by now, or something in a cell does
    if (!this.taking && active !== null && active !== active.ownerDocument.body && !(this.inRows(active) && active.matches('.ag-cell,.ag-row'))) return;
    let el = this.element();
    // into the editor that is there
    if (this.taking && el?.matches('.ag-cell-inline-editing')) el = [...el.querySelectorAll<HTMLElement>('input,select,textarea,button,[tabindex]')].find((x) => x.tabIndex >= 0) ?? el;
    if (el !== null && el !== active) el.focus({ preventScroll: true });
  }

  /** The cell's element, or its row's while its column is out of view. */
  private element(): HTMLElement | null {
    if (this.cell === null || this.cell.column.index < 0 || this.grid.options.suppressCellFocus) return null;
    const { rowIndex, rowPinned, column } = this.cell;
    const r = this.view.rowAt(rowIndex, rowPinned);
    return r ? r.cells.find((c) => c.col === column)?.el ?? r.el : null;
  }

  /** The cell has been there to be seen. */
  private placed = false;
  private marked: HTMLElement[] = [];
  private mark(): void {
    const el = this.element();
    const row = el?.closest<HTMLElement>('.ag-row') ?? null;
    if (el !== null) this.placed = true;
    if (this.marked[0] === el && this.marked[1] === row) return;
    this.marked[0]?.classList.remove('ag-cell-focus', 'ag-full-width-focus');
    this.marked[1]?.classList.remove('ag-row-focus');
    this.marked = [];
    if (el === null || row === null) return;
    if (el !== row) el.classList.add('ag-cell-focus');
    else if (row.matches('.ag-full-width-row')) row.classList.add('ag-full-width-focus');
    row.classList.add('ag-row-focus');
    this.marked = [el, row];
  }

  /** `browser` moves the browser's focus there too, and unless told to be still scrolls to it. */
  set(to: CellPosition<T>, browser: boolean, sourceEvent?: Event, still = false): void {
    if (!to.column) { this.cell = null; this.mark(); return; }
    const { rowIndex, rowPinned, column } = to;
    this.cell = { rowIndex, rowPinned: rowPinned ?? null, column };
    this.placed = false;
    this.tell(browser, sourceEvent);
    if (!browser) { this.mark(); return; }
    this.had = this.taking = true;
    this.view.paint();
    this.taking = false;
    if (!still) this.bring(this.cell);
  }
  /** A row was moved: the focus goes along with it, or away if it was not in view. */
  ride(node: RowNode<T> | null, quiet = false): void {
    const { cell } = this;
    if (cell === null) return;
    const rowIndex = node?.rowIndex ?? null;
    if (node === null || rowIndex === null) { this.clear(); return; }
    this.cell = { ...cell, rowIndex };
    this.tell(!quiet, undefined, !quiet);
    this.had = this.taking = true;
    this.view.paint();
    this.taking = false;
  }
  tell(forceBrowserFocus: boolean, sourceEvent?: Event, preventScrollOnBrowserFocus = false): void {
    const told = { ...this.cell!, isFullWidthCell: this.wideAt(this.cell!) };
    this.grid.emit('cellFocused', { ...told, ...(this.told ? { previousParams: this.told } : {}), forceBrowserFocus, preventScrollOnBrowserFocus, sourceEvent });
    const from = this.told as CellPosition<T> | undefined;
    this.told = told;
    if (forceBrowserFocus) this.view.hint();
    this.view.editing.moved(from ?? null, told, sourceEvent ?? null);
  }
  /** The focus comes here from wherever it is. */
  private taking = false;

  /** Scrolls a cell that is out of view to the middle, and one that is partly so just into view. */
  private bring({ rowIndex, rowPinned, column }: CellPosition<T>): void {
    const { grid: { lines: places }, view, view: { scroller, widths } } = this;
    if (this.element() === null || column.index < 0) return;
    if (rowPinned === null && !view.isStuck(rowIndex)) {
      const y = view.header.offsetHeight + view.penHeight('top') + places.top(rowIndex);
      const h = places.height(rowIndex);
      const { clientHeight } = scroller, { top } = view;
      if (y + h <= top || y >= top + clientHeight) view.top = y + h / 2 - clientHeight / 2;
      else view.showRow(rowIndex, null);
    }
    // a browser leaves a cell of which there is this much to see where it is
    const ENOUGH = 32;
    if (column.pinned === null) {
      const x = widths.left + column.left;
      const { scrollLeft: left, offsetWidth } = scroller;
      if (x + column.width <= left || x >= left + offsetWidth) scroller.scrollLeft = x + column.width / 2 - offsetWidth / 2;
      else if (Math.min(x + column.width, left + offsetWidth) - Math.max(x, left) < Math.min(ENOUGH, column.width)) view.showColumn(column);
    }
    view.paint();
  }

  clear(): void {
    if (this.cell === null) return;
    const { rowIndex, rowPinned, column } = this.cell;
    this.cell = null;
    this.had = false;
    this.mark();
    this.grid.emit('cellFocusCleared', { rowIndex, rowPinned, column, isFullWidthCell: false });
    this.view.editing.moved(null, null, null);
  }

  nodeAt({ rowIndex, rowPinned }: CellPosition<T>): RowNode<T> | undefined {
    return rowPinned !== null ? this.pinned(rowPinned)[rowIndex] : this.grid.api.getDisplayedRowAtIndex(rowIndex);
  }
  /** Whether a row is one renderer's, with no cells to go to. */
  private wideAt(at: CellPosition<T>): boolean { const node = this.nodeAt(at); return node !== undefined && this.grid.isFullWidth(node); }
  private open(at: CellPosition<T>): boolean {
    const node = this.nodeAt(at);
    return node !== undefined && (this.grid.isFullWidth(node) || !at.column.isSuppressNavigable(node));
  }

  private get parts(): { rowPinned: 'top' | 'bottom' | null; first: number; last: number }[] {
    return [
      { rowPinned: 'top', first: 0, last: this.pinned('top').length - 1 },
      { rowPinned: null, first: this.firstRow, last: this.lastRow },
      { rowPinned: 'bottom', first: 0, last: this.pinned('bottom').length - 1 },
    ];
  }
  /** The row above or below, on from the pinned ones into the others and back. */
  private beside(at: CellPosition<T>, by: 1 | -1): Pick<CellPosition<T>, 'rowIndex' | 'rowPinned'> | null {
    const { parts } = this;
    let part = parts.findIndex((p) => p.rowPinned === at.rowPinned);
    const rowIndex = at.rowIndex + by;
    if (rowIndex >= parts[part].first && rowIndex <= parts[part].last) return { rowIndex, rowPinned: at.rowPinned };
    for (part += by; parts[part]; part += by) if (parts[part].last >= parts[part].first) return { rowIndex: by > 0 ? parts[part].first : parts[part].last, rowPinned: parts[part].rowPinned };
    return null;
  }

  next(key: string, from: CellPosition<T>): CellPosition<T> | null {
    let at: CellPosition<T> | null = from;
    do {
      if (key === 'ArrowUp' || key === 'ArrowDown') {
        const row: ReturnType<Focus<T>['beside']> = this.beside(at, key === 'ArrowDown' ? 1 : -1);
        at = row && { ...row, column: at.column };
      } else {
        const column: Column<T> | undefined = this.sideways(at.column, key === 'ArrowRight' ? 1 : -1);
        at = column ? { ...at, column } : null;
      }
    } while (at !== null && !this.open(at));
    return at;
  }

  private sideways(c: Column<T>, by: 1 | -1): Column<T> | undefined { return c.index < 0 ? undefined : this.view.columns[c.index + by]; }

  /** Takes the browser's focus back to the cell, from a header or from outside. */
  take(): void {
    const el = this.there ? this.element() : null;
    if (el !== null && el !== this.active) { this.header = null; this.quiet = true; el.focus({ preventScroll: true }); this.quiet = false; }
  }

  /** Tells of the focus once more, without moving it. */
  again(e: Event): void { if (this.there) this.set(this.cell!, true, e, true); }

  private reveal(at: CellPosition<T>, far = false): void {
    if (at.rowPinned === null && (far || !this.view.isStuck(at.rowIndex))) this.view.showRow(at.rowIndex, null);
    this.view.showColumn(at.column);
  }

  /** Goes to a cell, or to the header for a row above the first. `far` scrolls to where its row is even if that sticks in view. */
  private go(to: CellPosition<T>, tabbed = false, far = false): boolean {
    if (to.rowIndex < 0) return this.goHeader({ headerRowIndex: this.headerRows + to.rowIndex, column: to.column }, -1);
    const { ranges } = this.view;
    const from = this.cell;
    this.reveal(to, far);
    if (tabbed) ranges.only(to);
    this.set(to, true);
    if (!tabbed) ranges.only(to);
    const node = this.nodeAt(to);
    // the keys that go far only go to the row
    if (node?.detail && !far) this.grid.details.enter(node, from !== null && from.rowPinned === to.rowPinned && from.rowIndex > to.rowIndex);
    return true;
  }

  private onMouseDown(e: MouseEvent): void {
    const r = this.view.rowOf(e.target as Element);
    const cell = r?.cells.find((c) => c.el.contains(e.target as Node));
    if (!r?.node || r.node.detail) return;
    const { ranges, editing } = this.view;
    if (r.wide !== null && this.view.columns.length > 0) {
      if (ranges.on) ranges.clear();
      this.set({ rowIndex: r.pos, rowPinned: r.node.rowPinned, column: this.view.columns[0] }, false, e);
      return;
    }
    if (!cell) return;
    const at = { rowIndex: r.pos, rowPinned: r.node.rowPinned, column: cell.col };
    const stretch = e.shiftKey && ranges.on && ranges.list.length > 0;
    const other = !this.there || this.cell!.column !== at.column || this.cell!.rowIndex !== at.rowIndex || this.cell!.rowPinned !== at.rowPinned;
    // marking text in an editor is no selecting of cells
    if (cell.edit && !(stretch && other)) {
      if (stretch) { ranges.reach(at); return; }
      this.set(at, false, e);
      if (ranges.on) ranges.only(at);
      return;
    }
    if (ranges.on && (e.target as Element).closest('.ag-drag-handle')) { if (!stretch) this.set(at, false, e); }
    else if (ranges.on) {
      // a range is about to grow
      if (stretch && this.there && editing.anyOpen) editing.stop();
      ranges.down(e, at);
    } else this.set(at, false, e);
  }

  private onCellKey(e: KeyboardEvent): void {
    if (e.defaultPrevented) return;
    const { grid } = this;
    const target = e.target as Element;
    const detail = this.view.detailOf(target);
    if (detail) { this.detailKey(e, detail); return; }
    const r = this.view.rowOf(target);
    const col = r?.cells.find((c) => c.el.contains(target))?.col;
    if (!r?.node) return;
    if (r.wide !== null && this.there) { this.wideKey(e, r.node, { rowIndex: r.pos, rowPinned: r.node.rowPinned, column: this.cell!.column }, target === r.el); return; }
    if (!col) {
      // cells cannot have the focus, so there is nothing more in here for Tab
      if (e.key === 'Tab') this.pass(e.shiftKey);
      return;
    }
    const { node } = r;
    const at: CellPosition<T> = { rowIndex: r.pos, rowPinned: node.rowPinned, column: col };
    const { editing } = this.view;
    const open = editing.isOpen(node, col);
    const left = this.leaves(e, node, col, open);
    this.view.clipboard.mute = left;
    const box = e.key === ' ' && !open ? target.querySelector<HTMLInputElement>(':scope > .ag-checkbox-input') : null;
    if (box && !box.disabled && target.matches('.ag-cell')) {
      e.preventDefault();
      editing.toggle(node, col, !box.checked);
      return;
    }
    if (!left) {
      const took = this.cellKey(e, at, node, open);
      if (took) e.preventDefault();
      else if (took === false && !open) this.view.pressed(e);
      if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.altKey && !e.metaKey && !open && target.matches('.ag-cell')) editing.typed(e, node, col);
    }
    grid.emit('cellKeyDown', { node, data: node.data, rowIndex: at.rowIndex, rowPinned: at.rowPinned, column: col, colDef: col.colDef, value: col.value(node), event: e });
  }

  /** A key pressed in a row without cells. What is in it keeps the ones that are for the row alone. */
  private wideKey(e: KeyboardEvent, node: RowNode<T>, at: CellPosition<T>, onRow: boolean): void {
    const { grid, view } = this;
    const { key } = e;
    const { column } = at;
    if (!this.leaves(e, node, column, false)) {
      let took = false;
      if (key === 'Tab') took = onRow && this.tabbed(e, at);
      else if (!onRow) took = false;
      else if (key === 'Enter') { took = node.isExpandable() && !view.groupSetting(null, 'suppressEnterExpand'); if (took) node.setExpanded(!node.expanded, e); }
      else if (key !== 'ArrowLeft' && key !== 'ArrowRight' && (ARROWS.has(key) || /^(Home|End|PageUp|PageDown)$/.test(key))) took = this.cellKey(e, at, node, false) === true;
      else if (key === ' ') { view.pressed(e); took = true; }
      if (took) e.preventDefault();
    }
    grid.emit('cellKeyDown', { node, data: node.data, rowIndex: at.rowIndex, rowPinned: at.rowPinned, event: e });
  }

  /** A key pressed in a detail, which only has Tab to go on to the next row when there is nothing left in it. */
  private detailKey(e: KeyboardEvent, r: Row<T>): void {
    const node = r.node!;
    const { grid } = this;
    if (e.target === r.el) {
      if (e.key === 'Tab' && !e.shiftKey && grid.details.enter(node, false)) { e.preventDefault(); return; }
      this.wideKey(e, node, { rowIndex: r.pos, rowPinned: null, column: this.cell?.column ?? this.view.columns[0] }, true);
      return;
    }
    if (e.key !== 'Tab' || grid.details.beyond(node, this.active ?? r.el, e.shiftKey)) return;
    if (this.tabbed(e, { rowIndex: r.pos, rowPinned: null, column: this.view.columns[0] })) e.preventDefault();
  }

  /** Whether the page keeps a key press from the grid. */
  leaves(event: KeyboardEvent, node: RowNode<T>, col: Column<T>, editing: boolean): boolean {
    const { suppressKeyboardEvent: ask } = col.colDef;
    if (ask) return ask({ ...col.params(node), event, editing } as any) === true;
    // Space is for the checkbox
    return col.dataType === 'boolean' && event.key === ' ' && col.isCellEditable(node);
  }
  /** A key pressed in an editor that is not inside its cell, or that the editor hands on. */
  fromEditor(e: KeyboardEvent, node: RowNode<T>, column: Column<T>): void {
    if (this.cellKey(e, { rowIndex: node.rowIndex!, rowPinned: node.rowPinned, column }, node, this.view.editing.isOpen(node, column))) e.preventDefault();
  }

  /** True when the key was one of the grid's own, null when it was but the page still gets to use it. */
  private cellKey(e: KeyboardEvent, at: CellPosition<T>, node: RowNode<T>, open: boolean): boolean | null {
    const { grid, view, view: { editing } } = this;
    const { key } = e;
    const held = e.ctrlKey || e.metaKey;
    const plain = !held && !e.altKey;
    if (key === 'Tab') return this.tabbed(e, at);
    if (key === 'Escape') { editing.escape(e, node, at.column); return null; }
    if (key === 'F2') { editing.f2(e, node, at.column); return null; }
    if (key === 'Backspace' && !open && (grid.options.enableCellEditingOnBackspace || !MAC)) { view.undo.key(() => editing.start(node, at.column, { event: e })); return null; }
    // the others move within what is typed
    if (open && key !== 'Enter') return null;
    if (ARROWS.has(key)) {
      if (e.shiftKey && !e.altKey && view.ranges.on) { view.ranges.stretch(key, held); return true; }
      if (held && !e.altKey) this.jump(key, at);
      else this.arrow(key, at, e);
      return true;
    }
    if (plain && (key === 'Home' || key === 'End')) {
      const rowIndex = key === 'Home' ? this.firstRow : this.lastRow;
      const n = grid.api.getDisplayedRowAtIndex(rowIndex);
      const column = n && (key === 'Home' ? view.columns : [...view.columns].reverse()).find((c) => !c.isSuppressNavigable(n));
      if (column) this.go({ rowIndex, rowPinned: null, column }, false, true);
      return true;
    }
    if (plain && (key === 'PageUp' || key === 'PageDown')) { this.page(key === 'PageUp', at); return true; }
    if (key === 'Enter') {
      const group = open || grid.options.enterNavigatesVertically || view.groupSetting(at.column, 'suppressEnterExpand') ? null : view.opens(node, at.column);
      if (group !== null) { group.setExpanded(!group.expanded, e); return true; }
      if (editing.enter(e, node, at.column)) return null;
      if (grid.options.enterNavigatesVertically) { const to = this.next(e.shiftKey ? 'ArrowUp' : 'ArrowDown', at); if (to) this.go(to); return null; }
    }
    return false;
  }

  /** On to the next cell as an arrow key would, once an edit has ended. */
  goOn(key: 'ArrowUp' | 'ArrowDown', at: CellPosition<T>): void { this.arrow(key, at, null); }

  /** Without an event it is not the key itself that goes there, and so not on to the header either. */
  private arrow(key: string, at: CellPosition<T>, event: KeyboardEvent | null): void {
    const { navigateToNextCell, context } = this.grid.options;
    let to = this.next(key, at);
    if (to === null && event?.key === 'ArrowUp') to = { rowIndex: -1, rowPinned: null, column: at.column };
    if (navigateToNextCell) to = navigateToNextCell({ key, previousCellPosition: at, nextCellPosition: to, event, api: this.grid.api, context }) ?? null;
    if (to !== null) this.go({ rowIndex: to.rowIndex, rowPinned: to.rowPinned ?? null, column: to.column });
  }

  /** With Ctrl to the first or last cell that way, among the rows of the same kind. */
  private jump(key: string, at: CellPosition<T>): void {
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      const to = { ...at, rowIndex: this.farthest(key, at) };
      this.go(to, false, to.rowIndex !== at.rowIndex);
      return;
    }
    const column = (key === 'ArrowLeft' ? this.view.columns : [...this.view.columns].reverse()).find((c) => this.open({ ...at, column: c }));
    if (column) this.go({ ...at, column }, false, true);
  }

  /** The first or last row among those of the same kind. */
  farthest(key: string, at: Pick<CellPosition<T>, 'rowPinned'>): number { const { first, last } = this.parts.find((p) => p.rowPinned === at.rowPinned)!; return key === 'ArrowUp' ? first : last; }

  private page(up: boolean, at: CellPosition<T>): void {
    const now = performance.now();
    const way = up ? 'up' : 'down';
    if (now - this.paged[way] < PAGE_EVERY || this.lastRow < this.firstRow) return;
    this.paged[way] = now;
    const { view, firstRow, lastRow, grid: { lines: places } } = this;
    const h = places.height(at.rowIndex);
    // a scrollbar less than there is to see, as in AG Grid
    const height = view.viewHeight - (view.scroller.offsetHeight - view.scroller.clientHeight);
    const keep = (i: number) => Math.max(firstRow, Math.min(i, lastRow));
    const rowAt = (px: number) => places.at(px);
    const top = places.top(at.rowIndex);
    let edge = rowAt(view.top + (up ? 0 : height));
    let to = rowAt(up ? top + h - height : top + height);
    if (to === at.rowIndex) edge = to = keep(to + (up ? -1 : 1));
    if (h > height) edge = to;
    view.showRow(edge, up && h <= height ? 'bottom' : 'top');
    this.go({ rowIndex: to, rowPinned: null, column: at.column }, false, true);
  }

  // ── Tab ──────────────────────────────────────────────────────────────────────────────────────

  /** Whether its cell is one that shows. */
  get there(): boolean { return this.cell !== null && this.cell.column.index >= 0 && this.nodeAt(this.cell) !== undefined; }

  /** True when it went to a cell, null when the page says to leave it to the browser. */
  tab(backwards: boolean, event?: KeyboardEvent, from = this.cell): boolean | null {
    if (from === null) return false;
    const { editing } = this.view;
    if (editing.has()) {
      const went = editing.tab(from, backwards, event, event ? 'ui' : 'api');
      if (went !== false || editing.has()) return went;
    }
    const to = this.seek(from, backwards, false);
    if (to === null || to === false) return to === null ? false : null;
    return to === true ? true : this.go(to, true);
  }

  /** The cell Tab goes to from another one: null when there is none, false when the page leaves it to the browser, true when it went to a header. While editing, on to one that can be edited. */
  seek(from: CellPosition<T>, backwards: boolean, editing: boolean): CellPosition<T> | boolean | null {
    const { tabToNextCell, context, editType } = this.grid.options;
    const { view } = this;
    let at = from;
    for (;;) {
      let to: CellPosition<T> | null;
      const column = this.wideAt(at) ? undefined : this.sideways(at.column, backwards ? -1 : 1);
      if (column) to = { ...at, column };
      else {
        const row = this.beside(at, backwards ? -1 : 1);
        to = row && { ...row, column: view.columns[backwards ? view.columns.length - 1 : 0] };
      }
      if (tabToNextCell) {
        const said = tabToNextCell({ backwards, editing, previousCellPosition: at, nextCellPosition: to, api: this.grid.api, context });
        if (said === false) return false;
        to = said === true ? at : { rowIndex: said.rowIndex, rowPinned: said.rowPinned ?? null, column: said.column };
      }
      if (to === null) return null;
      if (to.rowIndex < 0) return this.go(to);
      this.reveal(to);
      // told to stay on a cell that cannot have it
      const fits = (editing && editType !== 'fullRow' && !this.wideAt(to) ? to.column.isCellEditable(this.nodeAt(to)!) : true) && this.open(to);
      if (!fits && to === at) return null;
      at = to;
      if (fits) return at;
    }
  }

  private tabbed(e: KeyboardEvent, at: CellPosition<T>): boolean {
    const backwards = e.shiftKey;
    const went = this.tab(backwards, e, at);
    if (went === true) return true;
    if (went === false && backwards && this.headerRows > 0) {
      this.along = -1;
      return this.goHeader({ headerRowIndex: this.headerRows - 1, column: this.view.columns[this.view.columns.length - 1] });
    }
    this.pass(backwards);
    return false;
  }

  /** Puts the focus at an end of the grid, from where the browser goes on by itself. */
  private pass(backwards: boolean): void {
    this.quiet = true;
    (backwards ? this.before : this.after).focus({ preventScroll: true });
    this.quiet = false;
    this.header = null;
  }

  /** There is nothing in here for it, so on to what comes after the grid, or before it. */
  private leave(backwards: boolean): void {
    this.pass(backwards);
    const { root } = this.view;
    const stops = [...root.ownerDocument.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,summary,iframe,[tabindex],[contenteditable]')]
      .filter((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length > 0 && !root.contains(el));
    const side = backwards ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
    if (backwards) stops.reverse();
    stops.find((el) => root.compareDocumentPosition(el) & side)?.focus();
  }

  private enter(): boolean {
    const [column] = this.view.columns;
    if (!column) return false;
    if (this.headerRows > 0) { this.along = 0; if (this.goHeader(this.headerOver(column, 0))) return true; }
    return this.goRows(column, false, null);
  }
  private enterBackwards(): boolean {
    const column = this.view.columns[this.view.columns.length - 1];
    if (!column) return false;
    const rows = this.parts.some((p) => p.last >= p.first);
    if (rows && !this.grid.options.suppressCellFocus) return this.goRows(column, true, null);
    return this.headerRows > 0 && this.goHeader({ headerRowIndex: this.headerRows - 1, column }, -1);
  }

  /** To the first or last row of all, and on from there the way of the key if that cell cannot have it. Without a key only to that cell. */
  private goRows(column: Column<T>, last: boolean, e: KeyboardEvent | null): boolean {
    if (this.grid.options.suppressCellFocus) return false;
    const ends = this.parts;
    const end = (last ? ends.reverse() : ends).find((x) => x.last >= x.first);
    if (end === undefined) return false;
    const at = { rowIndex: last ? end.last : end.first, rowPinned: end.rowPinned, column };
    if (this.open(at)) return this.go(at);
    if (e === null) return false;
    this.arrow(e.key === 'Tab' ? 'ArrowRight' : e.key, at, null);
    return true;
  }

  // ── headers ──────────────────────────────────────────────────────────────────────────────────

  private get headerRows(): number { return this.grid.options.suppressHeaderFocus || this.view.header.hidden ? 0 : this.view.groupRows.length + (this.view.floats ? 2 : 1); }

  private headAt({ headerRowIndex, column }: HeaderPosition<T>, near?: Column<T>): Head<T> | undefined {
    const hits = this.view.heads.filter((h) => h.level === headerRowIndex && (h.column ?? h.group!.group) === column);
    return hits.find((h) => h.group && near && h.group.columns.includes(near)) ?? hits[0];
  }

  /** What is over a column in a header row: a group, or its own header where that reaches up. */
  private headerOver(c: Column<T>, level: number): HeaderPosition<T> & { near: Column<T> } {
    const g = this.view.groupRows[level]?.find((h) => h.columns.includes(c));
    return g ? { headerRowIndex: level, column: g.group, near: c } : { headerRowIndex: Math.max(level, this.view.groupRows.length), column: c, near: c };
  }

  private goHeader(to: HeaderPosition<T> & { near?: Column<T> }, along = this.along): boolean {
    const { view } = this;
    if (this.headerRows === 0) return false;
    // it is there already
    if (this.header !== null && this.header.column === to.column && this.header.headerRowIndex === to.headerRowIndex && (!to.near || to.near === this.near || to.column.isColumn)) return false;
    const leaf = to.near ?? (to.column.isColumn ? to.column as Column<T> : view.groupRows[to.headerRowIndex]?.find((h) => h.group === to.column)?.columns[0]);
    if (!leaf) return false;
    view.showColumn(leaf);
    const head = this.headAt(to, leaf);
    if (!head) return false;
    this.along = along;
    this.near = leaf;
    head.el.focus({ preventScroll: true });
    return true;
  }
  /** Tells apart the headers of a group in several parts. */
  private near: Column<T> | undefined;

  setHeader(key: string | Column<T> | ColumnGroup<T>, floating = false): void {
    const column = typeof key !== 'string' ? key : this.grid.column(key) ?? this.grid.columnGroup(key);
    if (column) this.goHeader({ headerRowIndex: column.isColumn ? this.view.groupRows.length + (floating && this.view.floats ? 1 : 0) : (column as ColumnGroup<T>).level, column });
  }

  /** The headers were drawn again while one of them had the focus. */
  restoreHeader(was: HeaderPosition<T> | null, inside: boolean): void {
    if (was === null) return;
    const head = this.headAt(was, this.near);
    this.header = head ? was : null;
    // a floating filter is where it was all along
    if (!head || (head.floating && head.el.contains(this.active))) return;
    this.quiet = true;
    ((inside && head.el.querySelector<HTMLElement>('button,input')) || head.el).focus({ preventScroll: true });
    this.quiet = false;
  }
  /** The focus is on a button or checkbox in a header rather than on the header. */
  inHeader(): boolean { return this.active !== null && this.active.matches('button,input'); }

  private headOf(target: EventTarget | null): Head<T> | undefined {
    const el = (target as Element | null)?.closest('.ag-header-cell,.ag-header-group-cell');
    return el ? this.view.heads.find((h) => h.el === el) : undefined;
  }

  private onHeaderFocus(e: FocusEvent): void {
    const head = this.headOf(e.target);
    if (!head || this.quiet) return;
    const column = head.column ?? head.group!.group;
    this.near = head.column ?? head.group!.columns[0];
    // Tab from one floating filter to the next goes into it at once
    const into = head.floating && e.target === head.el && this.tabbing !== null && (e.relatedTarget as Element | null)?.closest('.ag-floating-filter') != null && !(e.relatedTarget as Element).matches('.ag-floating-filter');
    if (into) this.into(head.el, this.tabbing!);
    this.header = { headerRowIndex: head.level, column };
    if (e.target === head.el) this.grid.emit('headerFocused', { column });
  }

  private onHeaderKey(e: KeyboardEvent): void {
    const { view, grid } = this;
    const head = this.headOf(e.target);
    if (!head || e.defaultPrevented) return;
    const { key } = e;
    const column = head.column ?? head.group!.group;
    const def: any = head.column ? head.column.colDef : head.group!.group.def;
    if (def.suppressHeaderKeyboardEvent?.({ api: grid.api, context: grid.options.context, event: e, column, colDef: def, headerRowIndex: head.level })) return;
    const own = this.active === head.el;
    if (head.floating && this.floatingKey(head, e, own)) return;
    if (own && view.clipboard.copies(e)) { e.preventDefault(); return; }
    const sideways = key === 'ArrowLeft' || key === 'ArrowRight';
    if (own && sideways && (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (!e.altKey) view.drag.moveByKey(head, key === 'ArrowLeft' ? 'left' : 'right');
      else {
        const size = (head.column ?? head.group!.group).isResizable() ? sizing(grid, head, takesNext(grid, e.shiftKey)) : null;
        // the longer the key is held, the bigger the steps
        this.step++;
        size?.by((key === 'ArrowRight' ? 1 : -1) * size.sign * this.step, true);
      }
      return;
    }
    if (key === 'Tab') {
      if (this.headerTab(head, e.shiftKey, e)) e.preventDefault();
      else this.pass(e.shiftKey);
    } else if (sideways) {
      if (this.headerTo(e, this.beside2(head, key === 'ArrowLeft' ? -1 : 1))) e.preventDefault();
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      if (key === 'ArrowDown' && own && e.altKey && head.column && grid.menus.byKey(head.column)) e.preventDefault();
      else if (this.vertical(head, key === 'ArrowDown', e)) e.preventDefault();
    } else if (key === 'Enter') {
      if (own && (e.ctrlKey || e.metaKey) && head.column && grid.menus.legacy) { if (grid.menus.byKey(head.column)) e.preventDefault(); } else if (own && (e.ctrlKey || e.metaKey) && head.column && !head.column.colDef.suppressHeaderFilterButton && grid.filters.allows(head.column)) { e.preventDefault(); grid.filters.showFor(head.column); } else if (own) head.press(e);
    }
    else if (own && [' ', 'PageUp', 'PageDown', 'Home', 'End'].includes(key)) {
      e.preventDefault();
      if (key === ' ') head.tick?.();
    }
  }

  /** Goes into a floating filter, to the first or last thing in it that takes the focus. */
  private into(cell: HTMLElement, last = false): boolean {
    const stops = this.stops(cell);
    const to = last ? stops[stops.length - 1] : stops[0];
    to?.focus({ preventScroll: true });
    return to !== undefined;
  }
  /** The button that opens the filter is one too, though Tab does not find it from elsewhere. */
  private stops(cell: HTMLElement): HTMLElement[] {
    return [...cell.querySelectorAll<HTMLElement>('input,button,select,textarea,a[href],[tabindex]')].filter((x) => !x.matches(':disabled') && x.getClientRects().length > 0);
  }
  /** Whether Tab is on its way from one header to another, and backwards at that. */
  private tabbing: boolean | null = null;

  /** Keys in the floating filter row. True when there is nothing more to do about one. */
  private floatingKey(head: Head<T>, e: KeyboardEvent, own: boolean): boolean {
    const { key } = e;
    if (own) {
      if (key === 'Enter') { if (this.into(head.el)) e.preventDefault(); return true; }
      return false;
    }
    if (key === 'Escape') { head.el.focus({ preventScroll: true }); return true; }
    if (key !== 'Tab') {
      if (ARROWS.has(key) && !(e.target as Element).matches('input:not([type=checkbox],[type=button]),textarea,select')) e.preventDefault();
      return true;
    }
    const stops = this.stops(head.el);
    const next = stops[stops.indexOf(this.active as HTMLElement) + (e.shiftKey ? -1 : 1)];
    if (next) { e.preventDefault(); next.focus(); return true; }
    let column: Column<T> | undefined = head.column!;
    do column = this.sideways(column, e.shiftKey ? -1 : 1); while (column && !(column.colDef.filter && column.colDef.floatingFilter));
    if (!column) return false;
    e.preventDefault();
    this.tabbing = e.shiftKey;
    try { this.goHeader({ headerRowIndex: head.level, column }); } finally { this.tabbing = null; }
    return true;
  }

  /** The header next to one, in the row the moves go along. */
  private beside2(head: Head<T>, by: 1 | -1): (HeaderPosition<T> & { near: Column<T> }) | null {
    if (this.along === -1) this.along = head.level;
    const edge = head.column ?? head.group!.columns[by < 0 ? 0 : head.group!.columns.length - 1];
    const next = this.sideways(edge, by);
    return next ? this.headerOver(next, this.along) : null;
  }

  private headerTo(event: KeyboardEvent, to: (HeaderPosition<T> & { near?: Column<T> }) | null): boolean {
    const { navigateToNextHeader, context } = this.grid.options;
    const { header } = this;
    if (navigateToNextHeader) {
      const said = navigateToNextHeader({ key: event.key, previousHeaderPosition: header, nextHeaderPosition: to && { headerRowIndex: to.headerRowIndex, column: to.column }, headerRowCount: this.headerRows, event, api: this.grid.api, context });
      if (said === null || said === undefined) return false;
      if (said.headerRowIndex !== to?.headerRowIndex || said.column !== to?.column) to = said;
    }
    if (to === null) return false;
    if (to.headerRowIndex === -1 && this.grid.options.suppressCellFocus) { this.pass(false); return true; }
    if (to.headerRowIndex === -1) return this.goRows(to.near ?? (to.column.isColumn ? to.column as Column<T> : (to.column as ColumnGroup<T>).getLeafColumns()[0]), false, event);
    return this.goHeader(to);
  }

  private headerTab(head: Head<T>, backwards: boolean, e: KeyboardEvent): boolean {
    const { tabToNextHeader, context } = this.grid.options;
    const { columns } = this.view;
    let to: (HeaderPosition<T> & { near?: Column<T> }) | null = this.beside2(head, backwards ? -1 : 1);
    if (tabToNextHeader) {
      const said = tabToNextHeader({ backwards, previousHeaderPosition: this.header, nextHeaderPosition: to && { headerRowIndex: to.headerRowIndex, column: to.column }, headerRowCount: this.headerRows, api: this.grid.api, context });
      if (!said || said === true) return false;
      if (said.headerRowIndex !== to?.headerRowIndex || said.column !== to?.column) to = said;
      // from now on along the row it is in
      return to!.headerRowIndex === -1 ? this.goRows(to!.near ?? to!.column as Column<T>, false, e) : this.goHeader(to!, to!.headerRowIndex);
    } else if (to === null) {
      // the end of this row, so on to the next
      const row = this.along + (backwards ? -1 : 1);
      if (row < 0) return false;
      const c = columns[backwards ? columns.length - 1 : 0];
      this.along = row;
      to = row >= this.headerRows ? { headerRowIndex: -1, column: c, near: c } : this.headerOver(c, row);
    }
    if (to === null) return false;
    if (to.headerRowIndex === -1) { this.along = -1; return this.goRows(to.near ?? to.column as Column<T>, false, e); }
    return this.goHeader(to);
  }

  private vertical(head: Head<T>, down: boolean, e: KeyboardEvent): boolean {
    const { groupRows } = this.view;
    const c = head.column ?? head.group!.columns[0];
    let to: (HeaderPosition<T> & { near: Column<T> }) | null = null;
    if (down) {
      if (head.column) to = { headerRowIndex: head.level + 1 < this.headerRows ? head.level + 1 : -1, column: head.column, near: head.column };
      else to = this.headerOver(c, head.level + 1);
      this.along = to.headerRowIndex === -1 ? -1 : head.level + 1;
    } else {
      if (head.floating) { to = { headerRowIndex: groupRows.length, column: c, near: c }; this.along = groupRows.length; }
      for (let level = Math.min(head.level, groupRows.length) - 1; level >= 0 && to === null; level--) {
        const over = this.headerOver(c, level);
        // of a group its start comes into view
        if (over.column !== c) { to = { ...over, near: groupRows[level].find((h) => h.columns.includes(c))!.columns[0] }; this.along = level; }
      }
      // nothing is over it, which the page may see otherwise
      if (to === null) {
        this.along = head.level - 1;
        to = { headerRowIndex: Math.max(0, head.level - 1), column: head.column ?? head.group!.group, near: c };
      }
    }
    return this.headerTo(e, to);
  }
}
