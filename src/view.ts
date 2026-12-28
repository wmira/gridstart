import type { Column } from './columns';
import { AUTO_COLUMN, sameValue } from './columns';
import { CSS } from './css';
import type { Grid } from './grid';
import type { HeaderGroup } from './groups';
import type { RowNode } from './node';
import type { CellStyle, CheckboxCallback, ColDef, ColGroupDef, ICellRendererComp, ICellRendererParams, SelectAllMode } from './types';
import { warnOnce } from './warn';

const BUILT_IN = new Set(['agGroupCellRenderer', 'agTextCellRenderer', 'agCheckboxCellRenderer']);

/** How far outside the view columns still get cells, so that small scrolls need none. */
const SPARE_WIDTH = 240;

/** A checkbox for selecting: the part of the page and the input in it. */
interface Box { el: HTMLElement; input: HTMLInputElement }
interface Cell<T> {
  el: HTMLElement;
  /** Where the value goes: the cell itself, or next to its checkbox. */
  into: HTMLElement;
  box: Box | null;
  /** What the column said about checkboxes when the cell was made. */
  boxed: boolean | CheckboxCallback<T>;
  col: Column<T>;
  value: any;
  /** What the cell currently holds: plain text, a renderer's output, or a built-in widget. */
  text: Text | null;
  comp: ICellRendererComp<T> | null;
  /** What a group cell shows, to leave it alone while that stays the same. */
  group: string;
  classes: string[];
  rules: Set<string>;
  styles: string[];
  /** Not drawn yet. */
  fresh: boolean;
}
interface Row<T> {
  el: HTMLElement;
  cells: Cell<T>[];
  node: RowNode<T> | null;
  version: number;
  /** Whether it was last drawn as selected and selectable, -1 when that has to be looked at. */
  mark: number;
  pos: number;
  height: number;
  classes: string[];
  rules: Set<string>;
  styles: string[];
  /** Whether any cell is. */
  fresh: boolean;
}

const list = (c: string | string[] | null | undefined): string[] => (c == null ? [] : (Array.isArray(c) ? c : [c]).flatMap((s) => String(s).split(/\s+/)).filter(Boolean));
function div(className: string, role?: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  if (role) el.setAttribute('role', role);
  return el;
}

function checkbox(className: string): Box {
  const el = div(className, 'presentation');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.className = 'ag-checkbox-input';
  el.append(input);
  return { el, input };
}
function check({ input }: Box, checked: boolean | undefined, disabled: boolean, label: string): void {
  if (input.checked !== (checked === true)) input.checked = checked === true;
  if (input.indeterminate !== (checked === undefined)) input.indeterminate = checked === undefined;
  if (input.disabled !== disabled) input.disabled = disabled;
  if (input.getAttribute('aria-label') !== label) input.setAttribute('aria-label', label);
}

/** Draws the lines in view into recycled row elements, touching only what changed. */
export class View<T = any> {
  readonly root = div('ag-root-wrapper ag-root gridstart', 'grid');
  private scroller = div('ag-body-viewport', 'presentation');
  private header = div('ag-header', 'rowgroup');
  private body = div('ag-center-cols-container', 'rowgroup');
  private overlay = div('ag-overlay');
  private style = document.createElement('style');
  private columns: Column<T>[] = [];
  private groupRows: HeaderGroup<T>[][] = [];
  /** The headers' own checkboxes and what they select. */
  private allBoxes: { box: Box; which: SelectAllMode }[] = [];
  /** The columns that have cells. */
  private from = 0;
  private to = 0;
  private dirty = false;
  private rows: (Row<T> | undefined)[] = [];
  private spare: Row<T>[] = [];
  private byNode = new Map<RowNode<T>, Row<T>>();
  private first = 0;
  private count = 0;
  private frame = 0;
  private painted = false;
  private laidOut = -1;
  private seen = '';
  private size = '';
  private observer: ResizeObserver;

  constructor(private grid: Grid<T>, host: HTMLElement) {
    const { root, scroller, header, body, overlay, style } = this;
    root.setAttribute('grid-id', grid.id);
    if (grid.options.styleNonce) style.nonce = grid.options.styleNonce;
    style.textContent = CSS;
    overlay.setAttribute('role', 'status');
    scroller.append(header, body);
    root.append(style, scroller, overlay);
    host.append(root);
    scroller.addEventListener('scroll', () => {
      this.paint();
      grid.emit('bodyScroll', { left: scroller.scrollLeft, top: scroller.scrollTop, direction: 'vertical' });
    }, { passive: true });
    body.addEventListener('click', (e) => this.clicked(e, 'Clicked'));
    body.addEventListener('dblclick', (e) => this.clicked(e, 'DoubleClicked'));
    body.addEventListener('keydown', (e) => this.pressed(e));
    this.observer = new ResizeObserver(() => {
      // the scroller's own size also changes when its scrollbar comes or goes
      if (scroller.clientWidth !== this.laidOut && this.columns.some((c) => c.flex)) this.columnsChanged();
      this.schedule();
      const size = `${root.clientWidth} ${root.clientHeight}`;
      if (size === this.size) return;
      this.size = size;
      grid.emit('gridSizeChanged', { clientWidth: root.clientWidth, clientHeight: root.clientHeight });
    });
    this.observer.observe(scroller);
    this.optionsChanged();
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    for (const r of this.rows) if (r) this.empty(r);
    this.root.remove();
  }

  /** The header with its bottom border, which comes on top of the height asked for. */
  private get headerHeight(): number { const h = this.leafRowHeight + this.groupRows.length * this.groupRowHeight; return h > 0 ? h + 1 : 0; }
  private get leafRowHeight(): number {
    const { headerHeight = 48, pivotHeaderHeight } = this.grid.options;
    return this.grid.pivotMode ? pivotHeaderHeight ?? headerHeight : headerHeight;
  }
  private get groupRowHeight(): number {
    const { headerHeight = 48, groupHeaderHeight, pivotGroupHeaderHeight } = this.grid.options;
    return (this.grid.pivotMode ? pivotGroupHeaderHeight : undefined) ?? groupHeaderHeight ?? headerHeight;
  }
  private get auto(): boolean { return this.grid.options.domLayout === 'autoHeight'; }

  optionsChanged(): void {
    this.root.classList.toggle('ag-layout-auto-height', this.auto);
    this.root.classList.toggle('ag-selectable', this.grid.options.enableCellTextSelection === true);
    this.root.setAttribute('aria-multiselectable', String(this.grid.selection.rules.mode === 'multi'));
    this.sizeHeader();
    this.showColumns(true);
    this.redraw();
  }

  private sizeHeader(): void {
    this.header.style.height = `${this.headerHeight}px`;
    this.header.hidden = this.headerHeight === 0;
  }

  scrollToTop(): void { this.scroller.scrollTop = 0; }

  /** Paints on the next frame, however often it is asked. */
  schedule(): void {
    if (this.frame === 0) this.frame = requestAnimationFrame(() => { this.frame = 0; this.paint(); });
  }

  paintNow(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.paint();
  }

  // ── columns and header ───────────────────────────────────────────────────────────────────────

  /** The columns are other ones now. They are looked at again on the next paint. */
  columnsStale(): void { this.dirty = true; this.schedule(); }

  /** Lays the columns out again and rebuilds what depends on them. True if they are other ones now. */
  columnsChanged(flexFrom = 0): boolean {
    const changed = this.takeColumns(flexFrom);
    this.schedule();
    return changed;
  }

  private takeColumns(flexFrom: number): boolean {
    const { columns, rows } = this.grid.arranged();
    this.dirty = false;
    const same = columns.length === this.columns.length && columns.every((c, i) => c === this.columns[i]);
    // rows are numbered from below the header
    if (rows.length !== this.groupRows.length) for (const r of this.rows) if (r) r.height = 0;
    this.columns = columns;
    this.groupRows = rows;
    this.sizeHeader();
    this.layout(flexFrom);
    this.showColumns(true);
    for (const r of this.rows) if (r) r.version = -1;
    return !same;
  }

  /** Gives every row cells for the columns in view, and a few on either side. */
  private showColumns(force: boolean): void {
    const { columns, scroller } = this;
    let from = 0;
    let to = columns.length;
    if (!this.grid.options.suppressColumnVirtualisation) {
      const left = scroller.scrollLeft - SPARE_WIDTH;
      const right = scroller.scrollLeft + scroller.clientWidth + SPARE_WIDTH;
      while (from < to && columns[from].left + columns[from].width <= left) from++;
      while (to > from && columns[to - 1].left >= right) to--;
    }
    if (!force && from === this.from && to === this.to) return;
    this.from = from;
    this.to = to;
    this.drawHeader();
    for (const r of this.rows) if (r) this.fitCells(r);
  }

  private layout(flexFrom: number): void {
    const { columns, scroller, body, header } = this;
    this.laidOut = scroller.clientWidth;
    const flexed = new Set(columns.slice(flexFrom).filter((c) => c.flex));
    let room = this.laidOut - columns.reduce((w, c) => w + (flexed.has(c) ? 0 : c.width), 0);
    // a column that hits its limit gives the rest back to the others
    for (let again = true; again && flexed.size > 0; ) {
      again = false;
      const total = [...flexed].reduce((n, c) => n + c.flex!, 0);
      for (const c of flexed) {
        const want = (room * c.flex!) / total;
        c.width = Math.floor(c.clamp(want));
        if (c.clamp(want) === want) continue;
        flexed.delete(c);
        room -= c.width;
        again = true;
        break;
      }
    }
    let left = 0;
    for (const c of columns) { c.left = left; left += c.width; }
    header.style.width = body.style.width = `${left}px`;
  }

  fitColumns(): void {
    const cols = this.columns.filter((c) => !c.colDef.suppressSizeToFit);
    const fixed = this.columns.filter((c) => c.colDef.suppressSizeToFit).reduce((w, c) => w + c.width, 0);
    const scale = (this.scroller.clientWidth - fixed) / cols.reduce((w, c) => w + c.width, 0);
    if (Number.isFinite(scale) && scale > 0) this.grid.resizeColumns(cols.map((col) => ({ col, width: Math.floor(col.width * scale) })), 'sizeColumnsToFit');
  }

  headerChanged(): void { this.drawHeader(); }

  /** Draws the headers of the columns in view, and of the groups over them. */
  private drawHeader(): void {
    const { grid, header, columns, groupRows, groupRowHeight: gh, from, to } = this;
    const focused = document.activeElement?.closest?.('.ag-header-cell,.ag-header-group-cell');
    const focusId = focused && header.contains(focused) ? focused.getAttribute('col-id') : null;
    const focusClass = focused?.classList.contains('ag-header-cell') ? 'ag-header-cell' : 'ag-header-group-cell';
    const sorted = grid.sortOrder();
    this.allBoxes = [];
    const at = new Map(columns.map((c, i) => [c, i]));
    const rows = groupRows.map((groups, level) => {
      const row = div('ag-header-row ag-header-row-column-group', 'row');
      row.style.height = `${gh}px`;
      row.setAttribute('aria-rowindex', String(level + 1));
      for (const g of groups) {
        const first = at.get(g.columns[0])!;
        if (first < to && first + g.columns.length > from) row.append(this.groupHeader(g, first));
      }
      return row;
    });
    const leaf = div('ag-header-row ag-header-row-column', 'row');
    leaf.style.height = `${this.leafRowHeight}px`;
    leaf.setAttribute('aria-rowindex', String(rows.length + 1));
    leaf.append(...columns.slice(from, to).map((c, i) => this.columnHeader(c, from + i, rows.length - (c.group === null ? 0 : c.group.level + 1), sorted)));
    header.replaceChildren(...rows, leaf);
    this.markHeader();
    // the clicked header was just replaced by its successor
    if (focusId === null) return;
    const next = header.querySelector(`.${focusClass}[col-id="${CSS_ESCAPE(focusId)}"]`) as HTMLElement | null;
    (next?.querySelector<HTMLElement>('.ag-header-expand-icon') ?? next)?.focus({ preventScroll: true });
  }

  private headerCell(className: string, id: string, index: number, left: number, width: number, own: ColDef<T>['headerClass'] | ColGroupDef<T>['headerClass'], params: object, tooltip?: string): HTMLDivElement {
    const el = div(className, 'columnheader');
    el.classList.add(...list(typeof own === 'function' ? own({ ...params, floatingFilter: false } as any) : own));
    el.setAttribute('col-id', id);
    el.setAttribute('aria-colindex', String(index + 1));
    el.style.left = `${left}px`;
    el.style.width = `${width}px`;
    if (tooltip) el.title = tooltip;
    return el;
  }

  private groupHeader({ group: g, part, columns }: HeaderGroup<T>, index: number): HTMLElement {
    const { grid } = this;
    const { def } = g;
    const params = { api: grid.api, context: grid.options.context, columnGroup: g, colDef: def };
    const el = this.headerCell('ag-header-group-cell ag-header-group-cell-with-group', `${g.groupId}_${part}`, index, columns[0].left, columns.reduce((w, c) => w + c.width, 0), def.headerClass, params, def.headerTooltip);
    el.setAttribute('aria-colspan', String(columns.length));
    const label = div('ag-header-group-cell-label', 'presentation');
    const text = document.createElement('span');
    text.className = 'ag-header-group-text';
    text.textContent = def.headerName ?? '';
    label.append(text);
    if (g.expandable) {
      const toggle = () => grid.openGroups([{ groupId: g.groupId, open: !g.expanded }]);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `ag-header-icon ag-header-expand-icon ag-header-expand-icon-${g.expanded ? 'expanded' : 'collapsed'}`;
      button.textContent = g.expanded ? '‹' : '›';
      button.setAttribute('aria-expanded', String(g.expanded));
      button.setAttribute('aria-label', `${g.expanded ? 'Close' : 'Open'} ${def.headerName ?? 'group'}`);
      button.onclick = toggle;
      el.ondblclick = (e) => { if (!button.contains(e.target as Element)) toggle(); };
      el.setAttribute('aria-expanded', String(g.expanded));
      label.append(button);
    }
    el.append(label);
    return el;
  }

  /** `up` is how many group rows the header reaches into, for want of a group there. */
  private columnHeader(c: Column<T>, index: number, up: number, sorted: Column<T>[]): HTMLElement {
    const { grid } = this;
    const el = this.headerCell('ag-header-cell', c.colId, index, c.left, c.width, c.colDef.headerClass, c.params(null), c.colDef.headerTooltip);
    if (up > 0) {
      el.classList.add('ag-header-span-height');
      el.style.top = `${-up * this.groupRowHeight}px`;
      el.style.height = `${this.leafRowHeight + up * this.groupRowHeight}px`;
    }
    const which = grid.selection.headerBox(c);
    if (which !== null) {
      const box = checkbox('ag-header-select-all');
      box.el.onclick = (e) => {
        e.stopPropagation();
        if (!box.input.disabled) grid.selection.toggleAll(which);
        this.markHeader();
        grid.emit('columnHeaderClicked', { column: c });
      };
      this.allBoxes.push({ box, which });
      el.append(box.el);
    }
    const label = div('ag-header-cell-label', 'presentation');
    const text = document.createElement('span');
    text.className = 'ag-header-cell-text';
    text.textContent = c.title();
    label.append(text);
    if (c.isSortable()) {
      el.classList.add('ag-header-cell-sortable');
      el.tabIndex = 0;
      const sort = grid.shownSort(c);
      el.setAttribute('aria-sort', sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : sort === 'mixed' ? 'other' : 'none');
      if (sort) {
        const mark = document.createElement('span');
        mark.className = 'ag-sort-indicator-container';
        mark.setAttribute('aria-hidden', 'true');
        mark.textContent = `${sort === 'asc' ? '↑' : sort === 'desc' ? '↓' : '↕'}${sorted.length > 1 && sorted.includes(c) ? sorted.indexOf(c) + 1 : ''}`;
        label.append(mark);
      }
    }
    el.classList.toggle('ag-header-cell-filtered', c.isFilterActive());
    el.append(label);
    const press = (e: MouseEvent | KeyboardEvent) => {
      const { alwaysMultiSort, suppressMultiSort, multiSortKey } = grid.options;
      const add = !suppressMultiSort && (alwaysMultiSort === true || (multiSortKey === 'ctrl' ? e.ctrlKey || e.metaKey : e.shiftKey));
      grid.clickSort(c, add);
      grid.emit('columnHeaderClicked', { column: c });
    };
    el.onclick = press;
    el.onkeydown = (e) => { if (e.key === 'Enter') press(e); };
    return el;
  }

  /** The header's checkboxes follow the selection. */
  private markHeader(): void {
    for (const { box, which } of this.allBoxes) {
      const { checked, enabled } = this.grid.selection.allState(which);
      check(box, checked, !enabled, 'Column with Header Selection');
    }
  }

  /** The row's highlight and checkboxes follow the selection. */
  private markRow(r: Row<T>): void {
    const { selection } = this.grid;
    const n = r.node!;
    const { mode } = selection.rules;
    const boxed = r.cells.some((c) => c.box !== null);
    const selected = selection.isSelected(n);
    const can = mode !== null && selection.isSelectable(n);
    const mark = mode === null && !boxed ? 0 : 1 + (selected === undefined ? 4 : selected ? 2 : 0) + (can ? 1 : 0);
    if (mark === r.mark) return;
    r.mark = mark;
    r.el.classList.toggle('ag-row-selected', selected === true);
    // without the attribute a row counts as one that cannot be selected
    if (!can) r.el.removeAttribute('aria-selected');
    else r.el.setAttribute('aria-selected', String(selected === true));
    for (const c of r.cells) {
      if (c.box === null) continue;
      const looks = selection.box(c.col, n);
      c.box.el.hidden = looks === null;
      if (looks === null) c.box.input.disabled = true;
      else check(c.box, looks.checked, looks.disabled, `${looks.disabled ? 'Row Selection is disabled for this row' : 'Press Space to toggle row selection'} (${looks.checked === undefined ? 'indeterminate' : looks.checked ? 'checked' : 'unchecked'})`);
    }
  }

  // ── rows ─────────────────────────────────────────────────────────────────────────────────────

  /** First and last line in view, -1 when there are none. */
  range(): [number, number] {
    this.paint();
    return this.count === 0 ? [this.grid.synced().displayed === 0 ? -1 : this.first, -1] : [this.first, this.first + this.count - 1];
  }

  renderedNodes(): RowNode<T>[] {
    this.paint();
    return this.rows.filter((r): r is Row<T> => r !== undefined && r.pos >= 0).sort((a, b) => a.pos - b.pos).map((r) => r.node!);
  }

  redraw(nodes?: RowNode<T>[]): void {
    for (const r of this.rows) if (r && (!nodes || nodes.includes(r.node!))) r.version = -1;
    this.schedule();
  }

  refreshCells(nodes: RowNode<T>[] | undefined, cols: Column<T>[] | undefined, force: boolean): void {
    this.paint();
    for (const r of this.rows) {
      if (!r || !r.node || (nodes && !nodes.includes(r.node))) continue;
      for (const c of r.cells) if (!cols || cols.includes(c.col)) this.drawCell(c, r.node, r.pos, force, false);
    }
  }

  paint(): void {
    const { grid, scroller, body } = this;
    if (grid.destroyed) return;
    const e = grid.synced();
    if (this.dirty) this.takeColumns(0);
    else this.showColumns(false);
    const h = grid.rowHeight;
    const buffer = grid.options.rowBuffer ?? 10;
    body.style.height = `${e.displayed * h}px`;
    const top = scroller.scrollTop;
    const view = scroller.clientHeight - this.headerHeight;
    const first = this.auto ? 0 : Math.max(0, Math.min(Math.floor(top / h), e.displayed - 1) - buffer);
    const last = this.auto ? e.displayed : Math.ceil((top + view) / h) + buffer;
    const lines = e.window(first, Math.max(0, last - first)).slice();
    this.first = first;
    this.count = lines.length;

    // rows that stay keep their element; the rest are handed to the rows coming in
    const stay = new Set<Row<T>>();
    const nodes = Array.from(lines, (line) => grid.nodeAt(line));
    for (const n of nodes) { const r = this.byNode.get(n); if (r) stay.add(r); }
    const focused = document.activeElement;
    for (const r of this.rows) {
      if (!r || stay.has(r) || r.node === null) continue;
      this.byNode.delete(r.node);
      r.node = null;
      // the focus must not pass to the row that takes over the element
      if (focused !== null && r.el.contains(focused)) (focused as HTMLElement).blur();
      this.spare.push(r);
    }
    nodes.forEach((n, i) => {
      let r = this.byNode.get(n);
      const line = lines[i];
      const version = line >= 0 ? e.rowVersion[line] : e.nodeVersion[-1 - line];
      const fresh = r === undefined;
      if (r === undefined) {
        r = this.spare.pop() ?? this.newRow();
        r.node = n;
        this.byNode.set(n, r);
        r.el.setAttribute('row-id', n.id);
        r.version = -1;
      }
      const moved = r.pos !== first + i || r.height !== h;
      if (r.pos === -1) body.append(r.el);
      if (moved) this.placeRow(r, first + i, h, e.displayed);
      if (r.version === version && !fresh && !r.fresh) { this.markRow(r); return; }
      const full = fresh || r.version === -1;
      const changed = r.version !== version;
      r.version = version;
      r.fresh = false;
      if (changed) this.styleRow(r, n);
      for (const c of r.cells) {
        if (changed || c.fresh) this.drawCell(c, n, r.pos, full || c.fresh, true);
        c.fresh = false;
      }
      r.mark = -1;
      this.markRow(r);
    });
    this.markHeader();
    // out of the page, so nobody finds a row that is not there
    for (const r of this.spare) if (r.pos !== -1) { r.pos = -1; r.el.remove(); }

    this.root.setAttribute('aria-rowcount', String(e.displayed + this.groupRows.length + 1));
    this.root.setAttribute('aria-colcount', String(this.columns.length));
    this.showOverlay(e.displayed);
    const seen = `${first} ${lines.length}`;
    if (seen !== this.seen) {
      this.seen = seen;
      grid.emit('viewportChanged', { firstRow: first, lastRow: first + lines.length - 1 });
    }
    if (!this.painted && lines.length > 0) {
      this.painted = true;
      // raised a moment later, so listeners added right after createGrid hear it
      setTimeout(() => grid.emit('firstDataRendered', { firstRow: first, lastRow: first + lines.length - 1 }), 0);
    }
  }

  private showOverlay(displayed: number): void {
    const { options } = this.grid;
    const text = options.loading === true || (options.loading === undefined && options.rowData == null && displayed === 0 && this.grid.rowCount === 0) ? 'Loading...'
      : displayed === 0 && this.grid.rowCount === 0 && !options.suppressNoRowsOverlay ? 'No Rows To Show' : '';
    if (this.overlay.textContent !== text) this.overlay.textContent = text;
    this.overlay.hidden = text === '';
  }

  private newRow(): Row<T> {
    const el = div('ag-row', 'row');
    const r: Row<T> = { el, cells: [], node: null, version: -1, mark: -1, pos: -1, height: 0, classes: [], rules: new Set(), styles: [], fresh: false };
    this.fitCells(r);
    this.rows.push(r);
    return r;
  }

  /** Adds and removes cells until they are those of the columns in view; the others stay as they are. */
  private fitCells(r: Row<T>): void {
    const { selection } = this.grid;
    const old = new Map(r.cells.map((c) => [c.col, c]));
    r.cells = this.columns.slice(this.from, this.to).map((col, i) => {
      let c = old.get(col);
      const boxed = selection.boxIn(col);
      if (c && c.boxed === boxed) old.delete(col);
      else {
        const el = div('ag-cell ag-cell-value', 'gridcell');
        el.setAttribute('col-id', col.colId);
        // a click on a cell leaves the focus there, for the keys that follow
        if (!this.grid.options.suppressCellFocus) el.tabIndex = -1;
        const box = boxed ? checkbox('ag-selection-checkbox') : null;
        c = { el, into: box ? document.createElement('span') : el, box, boxed, col, value: undefined, text: null, comp: null, group: '', classes: [], rules: new Set(), styles: [], fresh: true };
        r.fresh = true;
      }
      c.el.setAttribute('aria-colindex', String(this.from + i + 1));
      this.placeCell(c);
      return c;
    });
    for (const c of old.values()) {
      this.dropComp(c);
      c.el.remove();
    }
    let at = r.el.firstChild;
    for (const c of r.cells) {
      if (c.el === at) at = at.nextSibling;
      else r.el.insertBefore(c.el, at);
    }
  }

  private empty(r: Row<T>): void { for (const c of r.cells) this.dropComp(c); }

  private placeCell(c: Cell<T>): void {
    c.el.style.left = `${c.col.left}px`;
    c.el.style.width = `${c.col.width}px`;
    c.el.style.lineHeight = `${this.grid.rowHeight - 1}px`;
  }

  private placeRow(r: Row<T>, pos: number, h: number, _total: number): void {
    const { el } = r;
    if (r.height !== h) { r.height = h; el.style.height = `${h}px`; for (const c of r.cells) this.placeCell(c); }
    if (r.pos === -1 || (r.pos ^ pos) & 1) {
      el.classList.toggle('ag-row-even', pos % 2 === 0);
      el.classList.toggle('ag-row-odd', pos % 2 === 1);
    }
    r.pos = pos;
    el.style.transform = `translateY(${pos * h}px)`;
    el.setAttribute('row-index', String(pos));
    el.setAttribute('aria-rowindex', String(pos + this.groupRows.length + 2));
  }

  private styleRow(r: Row<T>, n: RowNode<T>): void {
    const { options, api } = this.grid;
    const { el } = r;
    el.classList.toggle('ag-row-group', n.isExpandable());
    if (n.isExpandable()) el.setAttribute('aria-expanded', String(n.expanded));
    else el.removeAttribute('aria-expanded');
    if (!options.rowClass && !options.getRowClass && !options.rowClassRules && !options.rowStyle && !options.getRowStyle) return;
    const params = { api, context: options.context, node: n, data: n.data, rowIndex: r.pos };
    r.classes = swapClasses(el, r.classes, [...list(options.rowClass), ...list(options.getRowClass?.(params))]);
    applyRules(el, r.rules, options.rowClassRules, params);
    r.styles = swapStyles(el, r.styles, { ...options.rowStyle, ...options.getRowStyle?.(params) });
  }

  // ── cells ────────────────────────────────────────────────────────────────────────────────────

  /** `force` draws even an unchanged value; `remake` then also replaces a component instead of asking it to refresh. */
  private drawCell(c: Cell<T>, node: RowNode<T>, pos: number, force: boolean, remake: boolean): void {
    const { col, el } = c;
    const d = col.colDef;
    const auto = col.colId === AUTO_COLUMN && node.group;
    // a group row says where it is in the group column and shows totals elsewhere
    const value = auto ? node.groupValue : col.value(node);
    const changed = force || auto || !(d.equals && c.value != null && value != null ? d.equals(c.value, value) : sameValue(c.value, value));
    c.value = value;
    if (!auto && c.box !== null && c.into.parentElement?.parentElement !== el) this.makeRoom(c, node, c.box);
    if (changed) {
      if (auto) this.drawGroup(c, node);
      else this.drawValue(c, node, value, force && remake);
    }
    if (!changed && !d.cellClassRules && typeof d.cellClass !== 'function' && typeof d.cellStyle !== 'function') return;
    if (!d.cellClass && !d.cellClassRules && !d.cellStyle) return;
    const params = { ...col.params(node), value, rowIndex: pos };
    c.classes = swapClasses(el, c.classes, list(typeof d.cellClass === 'function' ? d.cellClass(params) : d.cellClass));
    applyRules(el, c.rules, d.cellClassRules, params);
    c.styles = swapStyles(el, c.styles, (typeof d.cellStyle === 'function' ? d.cellStyle(params) : d.cellStyle) ?? {});
  }

  /** Puts the checkbox in front of where the value goes. */
  private makeRoom(c: Cell<T>, node: RowNode<T>, box: Box): void {
    const wrap = div('ag-cell-wrapper', 'presentation');
    // below their groups' checkboxes
    if (c.col.colId === AUTO_COLUMN) wrap.style.paddingLeft = `${node.level * 24 + 24}px`;
    c.into.className = 'ag-group-value';
    c.group = '';
    wrap.append(box.el, c.into);
    c.el.replaceChildren(wrap);
  }

  private drawValue(c: Cell<T>, node: RowNode<T>, value: any, remake: boolean): void {
    const { col } = c;
    let renderer = col.colDef.cellRenderer as any;
    if (typeof renderer === 'string') {
      const found = this.grid.options.components?.[renderer];
      if (!found && !BUILT_IN.has(renderer)) warnOnce(`cell renderer "${renderer}" is not registered; showing the value instead`);
      renderer = found;
    }
    if (renderer) { this.render(c, node, value, renderer, remake); return; }
    if (col.dataType === 'boolean' && !col.formatter && !node.group) { this.drawCheckbox(c, value); return; }
    this.setText(c, col.format(value, node));
  }

  private setText(c: Cell<T>, text: string): void {
    if (c.text === null) {
      this.dropComp(c);
      c.text = document.createTextNode('');
      c.into.replaceChildren(c.text);
    }
    if (c.text.data !== text) c.text.data = text;
  }

  private drawCheckbox(c: Cell<T>, value: any): void {
    this.dropComp(c);
    c.text = null;
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.disabled = true;
    box.checked = value === true;
    box.indeterminate = value == null;
    box.className = 'ag-checkbox-input';
    box.setAttribute('aria-label', c.col.title());
    c.into.replaceChildren(box);
  }

  private render(c: Cell<T>, node: RowNode<T>, value: any, renderer: any, remake: boolean): void {
    const { col, el, into } = c;
    const { grid } = this;
    const extra = col.colDef.cellRendererParams;
    const params: ICellRendererParams<T> = {
      ...col.params(node), node, value, valueFormatted: col.formats ? col.format(value, node) : null, eGridCell: el, eParentOfValue: into,
      getValue: () => col.value(node), setValue: (v) => { grid.editCell(node, col, v); }, formatValue: (v) => col.format(v, node),
      refreshCell: () => this.refreshCells([node], [col], true),
    };
    Object.assign(params, typeof extra === 'function' ? extra(params) : extra);
    if (c.comp && !remake && c.comp.refresh(params)) return;
    this.dropComp(c);
    c.text = null;
    if (typeof renderer.prototype?.getGui === 'function') {
      c.comp = new renderer() as ICellRendererComp<T>;
      c.comp.init?.(params);
      into.replaceChildren(c.comp.getGui());
      return;
    }
    const out = renderer(params);
    if (out instanceof Node) into.replaceChildren(out);
    // a renderer's string is markup, as in AG Grid
    else into.innerHTML = out == null ? '' : String(out);
  }

  private dropComp(c: Cell<T>): void {
    c.comp?.destroy?.();
    c.comp = null;
  }

  private drawGroup(c: Cell<T>, node: RowNode<T>): void {
    const { col, el } = c;
    const params = col.colDef.cellRendererParams;
    if (typeof col.colDef.cellRenderer === 'function') {
      if (c.box !== null && c.into.parentElement?.parentElement !== el) this.makeRoom(c, node, c.box);
      this.render(c, node, node.groupValue, col.colDef.cellRenderer, true);
      return;
    }
    const group = node.rowGroupColumn!;
    const label = node.key === '' ? '(Blanks)' : group.colDef.keyCreator ? node.key! : group.format(node.groupValue, node);
    const open = node.expanded;
    const expandable = node.isExpandable();
    const count = params?.suppressCount ? '' : `(${node.allChildrenCount})`;
    const shown = `${node.level} ${open} ${expandable} ${count} ${label}`;
    if (shown === c.group && el.firstElementChild?.classList.contains('ag-cell-wrapper')) return;
    c.group = shown;
    this.dropComp(c);
    c.text = null;
    let toggle = el.querySelector<HTMLButtonElement>(':scope > .ag-row-group > .ag-group-toggle');
    let wrap = toggle?.parentElement as HTMLElement | null;
    if (!toggle || !wrap) {
      wrap = document.createElement('span');
      toggle = document.createElement('button');
      toggle.type = 'button';
      const value = document.createElement('span');
      value.className = 'ag-group-value';
      const counter = document.createElement('span');
      counter.className = 'ag-group-child-count';
      wrap.append(toggle, ...(c.box ? [c.box.el] : []), value, counter);
      el.replaceChildren(wrap);
    }
    wrap.className = `ag-cell-wrapper ag-row-group ag-row-group-indent-${node.level}`;
    wrap.style.paddingLeft = `${node.level * 24}px`;
    toggle.className = `ag-group-toggle ${open ? 'ag-group-expanded' : 'ag-group-contracted'}`;
    toggle.style.visibility = expandable ? '' : 'hidden';
    toggle.textContent = open ? '▾' : '▸';
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', `${open ? 'Collapse' : 'Expand'} ${label}`);
    const last = wrap.children.length - 1;
    wrap.children[last - 1].textContent = label;
    wrap.children[last].textContent = count;
  }

  // ── input ────────────────────────────────────────────────────────────────────────────────────

  private clicked(e: MouseEvent, what: 'Clicked' | 'DoubleClicked'): void {
    const target = e.target as Element;
    const rowEl = target.closest('.ag-row');
    const r = this.rows.find((x) => x?.el === rowEl);
    if (!r?.node) return;
    const { node } = r;
    const { grid } = this;
    const cell = r.cells.find((c) => c.el.contains(target));
    if (cell?.box?.el.contains(target)) {
      if (what === 'Clicked' && !cell.box.input.disabled) grid.selection.act(node, e, 'checkboxSelected');
      // the browser has ticked the box by itself, whatever came of the click
      r.mark = -1;
      this.markRow(r);
      return;
    }
    const onToggle = target.closest('.ag-group-toggle') !== null;
    if (cell && node.group && cell.col.colId === AUTO_COLUMN) {
      if (what === 'Clicked' ? onToggle : !onToggle) node.setExpanded(!node.expanded);
    }
    const common = { node, data: node.data, rowIndex: r.pos, rowPinned: null, event: e, eventPath: e.composedPath(), isEventHandlingSuppressed: false };
    if (cell) {
      const { col } = cell;
      const extra = { ...common, column: col, colDef: col.colDef, value: col.value(node) };
      grid.emit(`cell${what}`, extra);
      const own = what === 'Clicked' ? col.colDef.onCellClicked : col.colDef.onCellDoubleClicked;
      if (own) setTimeout(() => own(grid.event(`cell${what}`, extra)), 0);
    }
    grid.emit(`row${what}`, common);
    if (what === 'Clicked' && !onToggle) grid.selection.act(node, e, 'rowClicked');
  }

  /** Space on a cell selects its row, Ctrl+A selects all of them. */
  private pressed(e: KeyboardEvent): void {
    const target = e.target as HTMLElement;
    const { selection } = this.grid;
    const { mode, all, byColumn } = selection.rules;
    if (mode === null || target.isContentEditable || /^(TEXTAREA|SELECT)$/.test(target.tagName) || (target instanceof HTMLInputElement && target.type !== 'checkbox')) return;
    const held = e.ctrlKey || e.metaKey;
    if (e.key === ' ' && !held && !e.altKey && target.classList.contains('ag-cell')) {
      const r = this.rows.find((x) => x?.el === target.parentElement);
      if (r?.node) selection.act(r.node, e, 'spaceKey');
    } else if (held && !e.altKey && e.key.toLowerCase() === 'a' && (mode === 'multi' || byColumn)) selection.selectAll(all, 'keyboardSelectAll');
    else return;
    e.preventDefault();
  }

  showRow(index: number, position: 'top' | 'bottom' | 'middle' | null): void {
    const { scroller } = this;
    const h = this.grid.rowHeight;
    const view = scroller.clientHeight - this.headerHeight;
    this.body.style.height = `${this.grid.synced().displayed * h}px`;
    const top = index * h;
    if (position === 'top') scroller.scrollTop = top;
    else if (position === 'bottom') scroller.scrollTop = top + h - view;
    else if (position === 'middle') scroller.scrollTop = top + h / 2 - view / 2;
    else if (top < scroller.scrollTop) scroller.scrollTop = top;
    else if (top + h > scroller.scrollTop + view) scroller.scrollTop = top + h - view;
    this.paint();
  }

  showColumn(c: Column<T>): void {
    const { scroller } = this;
    if (c.left < scroller.scrollLeft) scroller.scrollLeft = c.left;
    else if (c.left + c.width > scroller.scrollLeft + scroller.clientWidth) scroller.scrollLeft = c.left + c.width - scroller.clientWidth;
  }
}

const CSS_ESCAPE = (s: string): string => globalThis.CSS.escape(s);

function swapClasses(el: HTMLElement, old: string[], next: string[]): string[] {
  for (const c of old) if (!next.includes(c)) el.classList.remove(c);
  if (next.length > 0) el.classList.add(...next);
  return next;
}
function applyRules<P>(el: HTMLElement, on: Set<string>, rules: Record<string, (params: P) => boolean> | undefined, params: P): void {
  for (const [names, rule] of Object.entries(rules ?? {})) {
    if (typeof rule !== 'function') { warnOnce('class rules must be functions; expressions are not supported'); continue; }
    const hit = !!rule(params);
    if (hit === on.has(names)) continue;
    for (const c of list(names)) el.classList.toggle(c, hit);
    if (hit) on.add(names);
    else on.delete(names);
  }
}
function swapStyles(el: HTMLElement, old: string[], next: CellStyle): string[] {
  const set = (k: string, v: string) => (k.includes('-') ? el.style.setProperty(k, v) : ((el.style as any)[k] = v));
  for (const k of old) if (!(k in next)) set(k, '');
  for (const [k, v] of Object.entries(next)) set(k, v == null ? '' : String(v));
  return Object.keys(next);
}
