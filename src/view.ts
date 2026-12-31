import { Clipboard } from './clipboard';
import { Drag } from './drag';
import { changeRenderers, Flash } from './flash';
import { Focus } from './focus';
import { Column, sameValue } from './columns';
import { CSS } from './css';
import { Editing, type Open } from './editing';
import { isDetail, nodeOf } from './engine';
import { icon } from './inputs';
import type { Grid } from './grid';
import type { HeaderGroup } from './groups';
import type { DetailNode, RowNode } from './node';
import type { Popups } from './popup';
import { Ranges } from './ranges';
import { DropPanels } from './droppanels';
import { SideBar } from './sidebar';
import { PagingPanel } from './pages';
import { StatusBar } from './statusbar';
import { across, nearEnd, TALLEST } from './tall';
import { Look } from './theme';
import { Undo } from './undo';
import type { CellPosition, CellStyle, CheckboxCallback, ColDef, ColGroupDef, CellRendererSelectorResult, FlashCellsParams, ICellRendererComp, ICellRendererParams, SelectAllMode } from './types';
import { RowDrag } from './rowdrag';
import { Tooltips } from './tooltip';
import { warnOnce } from './warn';
import { flexColumns } from './widths';

const BUILT_IN = new Set(['agGroupCellRenderer', 'agTextCellRenderer']);
/** Stands for the grid's own checkbox where a renderer is asked for. */
const CHECKBOX = (): void => {};

/** How far outside the view columns still get cells, so that small scrolls need none. */
const SPARE_WIDTH = 200;

/** A checkbox for selecting: the part of the page and the input in it. */
interface Box { el: HTMLElement; input: HTMLInputElement }
export interface Cell<T = any> {
  el: HTMLElement;
  /** Where the value goes: the cell itself, or next to its checkbox. */
  into: HTMLElement;
  box: Box | null;
  /** What all of that is in: the cell itself, or beside the handles to drag the row by. */
  hold: HTMLElement;
  grip: HTMLElement | null;
  source: HTMLElement | null;
  /** What a renderer has the row dragged by. */
  own: { el: HTMLElement; always: boolean } | null;
  wide: boolean;
  /** What the column said about checkboxes when the cell was made. */
  boxed: boolean | CheckboxCallback<T>;
  /** Whether the row is to be as high as what is in it. Then that is in a wrapper, which is watched and measured. */
  auto: boolean;
  watched: Element | null;
  col: Column<T>;
  value: any;
  /** What the cell currently holds: plain text, a renderer's output, or a built-in widget. */
  text: Text | null;
  comp: ICellRendererComp<T> | null;
  /** What a formatter made of the value, where something else shows it. */
  said?: string;
  /** What its renderer wants for a tooltip. */
  tip?: { value: any; shows?: () => boolean } | null;
  /** What made that. */
  by: any;
  /** What a group cell shows, to leave it alone while that stays the same. */
  group: string;
  classes: string[];
  rules: Set<string>;
  styles: string[];
  /** Not drawn yet. */
  fresh: boolean;
  /** What it was last marked with for the ranges it is in. */
  shade: number;
  /** The editor that is on it, and whether its value waits for a batch to end. */
  edit: Open<T> | null;
  waits: boolean;
}
export interface Row<T = any> {
  el: HTMLElement;
  /** Where the cells of pinned columns go, while there are any. */
  left: HTMLElement | null;
  right: HTMLElement | null;
  cells: Cell<T>[];
  node: RowNode<T> | null;
  version: number;
  /** Whether it was last drawn as selected and selectable, -1 when that has to be looked at. */
  mark: number;
  pos: number;
  /** How far down it is in what it is in, and what lets it cover others there. */
  y: number;
  z: string;
  /** Its number for screen readers. */
  aria: number;
  /** 1 when it is the first of its page or of those pinned, plus 2 when it is the last. */
  ends: number;
  height: number;
  /** The height of a line of its text. */
  line: number;
  classes: string[];
  rules: Set<string>;
  styles: string[];
  /** Whether any cell is. */
  fresh: boolean;
  /** For which state of the ranges and at which place its cells were last marked, and whether any is. */
  shade: number;
  shadedAt: number;
  shaded: boolean;
  /** Whether it was last marked as being edited. */
  edited: boolean;
  /** What is in it in place of cells, when one renderer has all of the row. */
  wide: Cell<T> | null;
  level: number;
  /** Where it was when its `title`s were written. */
  told: number;
}

/** A header on display. */
/** Whether something happened between the paddings at an element's sides. */
const inside = (el: HTMLElement, { clientX }: MouseEvent): boolean => {
  const { left, right } = el.getBoundingClientRect(), { paddingLeft, paddingRight } = getComputedStyle(el);
  return clientX >= left + parseFloat(paddingLeft) && clientX < right - parseFloat(paddingRight);
};

export interface Head<T = any> {
  el: HTMLElement;
  /** The header row it belongs to; one that reaches up into others belongs to the lowest. */
  level: number;
  /** A column, or a group with the columns under this header of it. */
  column: Column<T> | null;
  group: HeaderGroup<T> | null;
  /** What Enter does, and Space. */
  press: (e: KeyboardEvent) => void;
  tick: (() => void) | null;
  /** The place for a floating filter, under the column's own header. */
  floating?: boolean;
}
/** Makes these the children of an element, and moves none that is in its place already. */
function settle(parent: HTMLElement, wanted: HTMLElement[]): void {
  for (const x of [...parent.children]) if (!wanted.includes(x as HTMLElement)) x.remove();
  wanted.forEach((x, i) => { if (parent.children[i] !== x) parent.insertBefore(x, parent.children[i] ?? null); });
}

export const list = (c: string | string[] | null | undefined): string[] => (c == null ? [] : (Array.isArray(c) ? c : [c]).flatMap((s) => String(s).split(/\s+/)).filter(Boolean));
export function div(className: string, role?: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  if (role) el.setAttribute('role', role);
  return el;
}

/** Whether a group column may have something in it on other lines than those of its groups. */
const hasInner = (params: any): boolean => typeof params === 'function' || (params != null && (params.innerRenderer != null || params.innerRendererSelector != null));

function checkbox(className: string): Box {
  const el = div(className, 'presentation');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.className = 'ag-checkbox-input';
  input.tabIndex = -1;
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
  readonly root = div('ag-root-wrapper gridstart', 'presentation');
  /** Where the headers and rows are, beside the side bar. */
  readonly main = div('ag-root', 'grid');
  aria(name: string, value: string | null): void { if (!name) return; if (value === null) this.main.removeAttribute(`aria-${name}`); else this.main.setAttribute(`aria-${name}`, value); }
  readonly side: SideBar<T>;
  readonly drops: DropPanels<T>;
  readonly scroller = div('ag-body-viewport', 'presentation');
  readonly header = div('ag-header', 'rowgroup');
  readonly body = div('ag-center-cols-container', 'rowgroup');
  /** Where pinned rows go. */
  readonly pens = { top: div('ag-grid-pinned-top-rows-container', 'rowgroup'), bottom: div('ag-grid-pinned-bottom-rows-container', 'rowgroup') };
  private fixed: Record<'top' | 'bottom', Row<T>[]> = { top: [], bottom: [] };
  /** Where rows go that stay in view while those of their group scroll by. They are without height, so rows in them only cover others. */
  private sticky = { top: div('ag-grid-sticky-top-rows-container', 'rowgroup'), bottom: div('ag-grid-sticky-bottom-rows-container', 'rowgroup') };
  /** How much of the view those rows take. */
  private stuck = { top: 0, bottom: 0 };
  readonly focus: Focus<T>;
  readonly drag: Drag<T>;
  readonly rowDrag: RowDrag<T>;
  readonly ranges: Ranges<T>;
  readonly clipboard: Clipboard<T>;
  readonly editing: Editing<T>;
  get popups(): Popups { return this.editing.popups; }
  readonly undo: Undo<T>;
  readonly flash: Flash;
  readonly tips: Tooltips<T>;
  /** Rows whose data was replaced by other data, which is no change to light up for, and whether nothing is because it was filtered. */
  readonly replaced = new Set<RowNode<T>>();
  filtered = false;
  private readonly renderers: Record<string, any>;
  readonly status: StatusBar<T>;
  readonly paging: PagingPanel<T>;
  /** The state of the ranges that the headers were last marked for. */
  private headsAt = -1;
  private overlay = div('ag-overlay');
  private style = document.createElement('style');
  /** The columns on display, and those of each section with its width. */
  columns: Column<T>[] = [];
  left: Column<T>[] = [];
  centre: Column<T>[] = [];
  right: Column<T>[] = [];
  widths = { left: 0, centre: 0, right: 0 };
  /** The columns whose widths came from their flex the last time they were laid out. */
  reflexed: Column<T>[] = [];
  groupRows: HeaderGroup<T>[][] = [];
  /** Whether there is a row for floating filters. It stays the same element, for the sake of what is being typed there. */
  floats = false;
  private floatRow = { el: div('ag-header-row ag-header-row-filter', 'row'), left: div('ag-grid-pinned-left-cells', 'presentation'), right: div('ag-grid-pinned-right-cells', 'presentation') };
  heads: Head<T>[] = [];
  /** The headers' own checkboxes and what they select. */
  private allBoxes: { box: Box; which: SelectAllMode }[] = [];
  /** The columns that have cells: those pinned, and between them as many as are in view. */
  private drawn: Column<T>[] = [];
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
  /** Until when the pinned cells are sticky, as a timer, or 0 while they are not. */
  private holding = 0;
  private seen = '';
  private size = '';
  private observer: ResizeObserver;

  constructor(private grid: Grid<T>, host: HTMLElement) {
    const { root, scroller, header, body, overlay, style, pens } = this;
    this.focus = new Focus(grid, this);
    this.drag = new Drag(grid, this);
    this.flash = new Flash(grid);
    this.renderers = changeRenderers(() => this.filtered && !grid.options.allowShowChangeAfterFilter);
    this.ranges = new Ranges(grid, this);
    this.clipboard = new Clipboard(grid, this);
    this.editing = new Editing(grid, this);
    this.undo = new Undo(grid);
    this.rowDrag = new RowDrag(grid, this);
    this.tips = this.popups.tips = new Tooltips(grid, this);
    this.status = new StatusBar(grid, this);
    this.paging = new PagingPanel(grid, grid.pages);
    this.side = new SideBar(grid);
    this.drops = new DropPanels(grid);
    root.setAttribute('grid-id', grid.id);
    if (grid.options.styleNonce) style.nonce = grid.options.styleNonce;
    style.textContent = grid.options.themeCssLayer ? `@layer ${grid.options.themeCssLayer}{${CSS}}` : CSS;
    overlay.setAttribute('role', 'status');
    this.said.setAttribute('aria-live', 'polite');
    scroller.append(header, this.sticky.top, pens.top, body, this.sticky.bottom, pens.bottom);
    this.main.append(this.focus.before, scroller, this.focus.after, overlay);
    const middle = div('ag-root-wrapper-body', 'presentation');
    middle.append(this.main, this.side.el);
    root.append(style, this.drops.el, this.said, middle, this.status.el, this.paging.el);
    host.append(root);
    grid.look = new Look(root, host, () => grid.themeChanged());
    grid.look.use(grid.options);
    const at = { left: 0 };
    scroller.addEventListener('scroll', () => {
      if (scroller.scrollLeft !== at.left) this.loosen();
      this.paint();
      this.popups.follow();
      this.tips.scrolled();
      const { scrollLeft: left } = scroller, { top } = this;
      grid.emit('bodyScroll', { left, top, direction: left !== at.left ? 'horizontal' : 'vertical' });
      at.left = left;
    }, { passive: true });
    // the browser scrolls before it tells: these say a little earlier that it will go sideways
    scroller.addEventListener('wheel', (e) => { if (e.deltaX !== 0 || e.shiftKey) this.loosen(); }, { passive: true });
    scroller.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' || (e.target === scroller && e.offsetY >= scroller.clientHeight)) this.loosen(); }, { passive: true });
    for (const el of this.areas) {
      el.addEventListener('click', (e) => this.clicked(e, 'Clicked'));
      el.addEventListener('dblclick', (e) => this.clicked(e, 'DoubleClicked'));
    }
    scroller.addEventListener('contextmenu', (e) => this.rightClicked(e));
    this.observer = new ResizeObserver(() => {
      // the scroller's own size also changes when its scrollbar comes or goes
      if (scroller.clientWidth !== this.laidOut) {
        grid.narrowPinned();
        grid.reflex();
      }
      if (this.holding === 0) this.hold();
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
    clearTimeout(this.hinting);
    cancelAnimationFrame(this.frame);
    clearTimeout(this.holding);
    this.grid.look.destroy();
    this.observer.disconnect();
    this.growing.disconnect();
    this.drag.stop();
    this.rowDrag.destroy();
    this.ranges.destroy();
    this.flash.destroy();
    this.tips.destroy();
    this.editing.destroy();
    this.status.destroy();
    this.paging.destroy();
    this.side.destroy();
    this.drops.destroy();
    for (const r of this.everyRow()) this.empty(r);
    this.root.remove();
  }

  /** The header with its bottom border, which comes on top of the height asked for. */
  get headerHeight(): number { const h = this.leafRowHeight + this.groupRowsHeight() + (this.floats ? this.floatRowHeight : 0); return h > 0 ? h + this.grid.look.sizes.headerRowBorder : 0; }
  private get leafRowHeight(): number {
    const { headerHeight = this.grid.look.sizes.headerHeight, pivotHeaderHeight } = this.grid.options;
    return this.columns.reduce((h, c) => (c.colDef.autoHeaderHeight ? Math.max(h, this.needs.get(c) ?? 0) : h), this.grid.pivotMode ? pivotHeaderHeight ?? headerHeight : headerHeight);
  }
  /** How high the headers of columns and groups with `autoHeaderHeight` are to be, as last seen. */
  private needs = new WeakMap<object, number>();
  /** The rows of group headers from one on, or those down to the columns that a header without a group there reaches over. */
  private groupRowsHeight(from = 0): number { let h = 0; for (let i = from; i < this.groupRows.length; i++) h += this.groupRowHeightAt(i); return h; }
  private groupRowHeightAt(level: number): number { return (this.groupRows[level] ?? []).reduce((h, { group: g }) => (g.def.autoHeaderHeight ? Math.max(h, this.needs.get(g) ?? 0) : h), this.groupRowHeight); }
  /** Finds out how high headers need to be. True if that makes the header another height. */
  private measureHeader(): boolean {
    if (this.scroller.clientWidth === 0) return false;
    const before = this.headerHeight;
    for (const { el, level, column, group, floating } of this.heads) {
      const def = column?.colDef ?? group?.group.def;
      if (floating || !def?.autoHeaderHeight) continue;
      const label = el.querySelector('.ag-header-cell-label,.ag-header-group-cell-label');
      if (label === null) continue;
      // with a line above it below another
      const line = level > 0 && !el.classList.contains('ag-header-span-height') ? 1 : 0;
      this.needs.set(column ?? group!.group, Math.max(...[...label.children].map((x) => (x as HTMLElement).offsetHeight)) + 10 + line);
    }
    return this.headerHeight !== before;
  }
  private get floatRowHeight(): number { const { floatingFiltersHeight, headerHeight = this.grid.look.sizes.headerHeight } = this.grid.options; return floatingFiltersHeight ?? headerHeight; }
  private get groupRowHeight(): number {
    const { headerHeight = this.grid.look.sizes.headerHeight, groupHeaderHeight, pivotGroupHeaderHeight } = this.grid.options;
    return (this.grid.pivotMode ? pivotGroupHeaderHeight : undefined) ?? groupHeaderHeight ?? headerHeight;
  }
  /** The width columns have to share. */
  get width(): number { return this.scroller.clientWidth; }
  /** Everything that rows can be in. */
  get areas(): HTMLElement[] { return [this.pens.top, this.sticky.top, this.body, this.sticky.bottom, this.pens.bottom]; }
  /** Rows of all three kinds. */
  *everyRow(): Generator<Row<T>> {
    for (const r of this.rows) if (r) yield r;
    yield* this.fixed.top;
    yield* this.fixed.bottom;
  }
  private get auto(): boolean { return this.grid.options.domLayout === 'autoHeight'; }

  /** With `redraw`, all cells are made anew. */
  optionsChanged(redraw = true): void {
    this.tellPanels();
    this.root.classList.toggle('ag-layout-auto-height', this.auto);
    this.root.classList.toggle('gs-hover', !this.grid.options.suppressRowHoverHighlight);
    this.root.classList.toggle('ag-selectable', this.grid.options.enableCellTextSelection === true);
    this.main.setAttribute('aria-multiselectable', String(this.grid.selection.rules.mode === 'multi'));
    this.sizeHeader();
    // before there is a header this would bring up a scrollbar, and pinned columns would have less room
    if (this.laidOut > 0) this.sizeBody();
    this.showColumns(true);
    if (redraw) this.redraw(); else this.schedule();
  }

  private sizeHeader(): void {
    this.header.style.height = `${this.headerHeight}px`;
    this.header.hidden = this.headerHeight === 0;
    this.pens.top.style.top = `${this.headerHeight}px`;
    this.seat();
  }
  /** A grid as high as its rows still has room for a few. */
  private sizeBody(): void { this.body.style.minHeight = this.auto ? 'var(--ag-auto-height-min-body-height)' : `calc(100% - ${this.headerHeight + this.penHeight('top') + this.penHeight('bottom')}px)`; }
  private seat(): void {
    this.sticky.top.style.top = `${this.headerHeight + this.penHeight('top')}px`;
    this.sticky.bottom.style.bottom = `${this.penHeight('bottom')}px`;
  }

  scrollToTop(): void { this.top = 0; }

  // ── how far down it is ───────────────────────────────────────────────────────────────────────

  /** How much further down the rows are than the scrollbar, which is 0 unless there are more than a browser makes room for. */
  private shift = 0;
  /** Where the scrollbar was when `shift` was last seen to. */
  private bar = 0;
  /** How high the rows are now, all of them and what there is of it in the page. */
  private high = { rows: -1, body: -1 };
  private get tall(): boolean { return this.high.rows > this.high.body; }

  /** How many pixels of rows are above those in view. */
  get top(): number { return this.scroller.scrollTop + this.shift; }
  set top(to: number) {
    const { scroller, high, viewHeight: view } = this;
    if (this.tall) {
      to = Math.max(0, Math.min(to, high.rows - view));
      this.shift = Math.round(to - across(to, high.rows - view, high.body - view));
    } else this.shift = 0;
    scroller.scrollTop = to - this.shift;
    this.bar = scroller.scrollTop;
  }
  /** The furthest down it goes. */
  get deepest(): number { return this.scroller.scrollHeight - this.scroller.clientHeight + this.high.rows - this.high.body; }

  /** Gives the page as much of the height of the rows as it takes, and stays at the same ones. */
  private heighten(): void {
    const { body, high } = this, rows = this.grid.lines.whole, room = this.auto ? rows : Math.min(rows, TALLEST);
    if (rows === high.rows && room === high.body) return;
    const { top, tall } = this;
    high.rows = rows;
    high.body = room;
    body.style.height = `${room}px`;
    if (tall || this.tall) this.top = top;
  }
  /**
   * The scrollbar moved. By a little it takes the rows along as they are, as with the wheel or a finger. A jump, which is
   * what the smallest step with the mouse on the scrollbar is, goes to that part of all rows.
   */
  private follow(): void {
    if (!this.tall) return;
    const { scroller, high, viewHeight: view } = this, { scrollTop: at } = scroller, by = Math.abs(at - this.bar);
    if (by === 0) return;
    this.bar = at;
    const rows = high.rows - view, bar = high.body - view;
    if (by > high.body / scroller.clientHeight / 2) this.shift = Math.round(across(at, bar, rows) - at);
    // many little moves in the middle leave the scrollbar where it does not belong, which matters at the ends
    const off = Math.abs(across(Math.max(0, Math.min(this.top, rows)), rows, bar) - at);
    if (off > 1 && (nearEnd(this.top, rows) || nearEnd(at, bar))) this.top = this.top;
  }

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
  columnsChanged(resized: Column<T>[] | 'held' | null = null): boolean {
    const changed = this.takeColumns(resized);
    this.schedule();
    return changed;
  }

  private telling = false;
  /** The columns changed, or something about them, which the panels show too. They are told once for all of it. */
  tellPanels(): void {
    if (this.telling) return;
    this.telling = true;
    queueMicrotask(() => {
      this.telling = false;
      if (this.grid.destroyed) return;
      this.drops.refresh();
      this.side.changed();
      this.grid.menus.changed();
    });
  }

  /** With null whatever is known of them may have changed, and all cells are made anew. */
  private takeColumns(resized: Column<T>[] | 'held' | null): boolean {
    this.tellPanels();
    this.focus.note();
    const { left, centre, right, rows } = this.grid.arranged();
    const columns = [...left, ...centre, ...right];
    this.dirty = false;
    const same = columns.length === this.columns.length && columns.every((c, i) => c === this.columns[i]);
    Object.assign(this, { columns, left, centre, right });
    if (!same) this.editing.hidden();
    this.groupRows = rows;
    this.floats = this.grid.floats();
    this.sizeHeader();
    this.layout(resized ?? []);
    this.showColumns(true);
    if (!same || resized === null) for (const r of this.everyRow()) r.version = -1;
    return !same;
  }

  drawnColumns(): Column<T>[] { this.paint(); return this.drawn.slice(); }

  /** How many columns there are that make rows as high as they need, and what watches their cells. */
  private autos = 0;
  private known = new WeakMap<Element, number>();
  private growing = new ResizeObserver((all) => { if (all.some(({ target }) => target.isConnected && this.known.get(target) !== (target as HTMLElement).offsetHeight)) this.schedule(); });
  /** Finds out how high what is in the rows on display is. True if that makes any of another height. */
  private measure(): boolean {
    if (this.autos === 0 || this.scroller.clientWidth === 0) return false;
    let news = false;
    for (const r of this.everyRow()) {
      if (r.node === null || r.pos === -1 || r.wide !== null) continue;
      let most = 0;
      let count = 0;
      for (const c of r.cells) {
        if (!c.auto) continue;
        const wrap = c.el.firstElementChild as HTMLElement | null;
        // an editor in it says nothing about the value
        if (wrap === null || (c.edit !== null && !c.edit.popup)) break;
        if (c.watched !== wrap) { if (c.watched) this.growing.unobserve(c.watched); this.growing.observe(c.watched = wrap); }
        const h = wrap.offsetHeight;
        this.known.set(wrap, h);
        const s = getComputedStyle(c.el);
        most = Math.max(most, h + parseFloat(s.paddingTop) + parseFloat(s.paddingBottom) + parseFloat(s.borderTopWidth) + parseFloat(s.borderBottomWidth));
        count++;
      }
      if (count < this.autos || r.node.content === most) continue;
      const before = r.node.rowHeight;
      r.node.content = most;
      news ||= r.node.rowHeight !== before;
    }
    if (news) this.grid.heightsChanged();
    return news;
  }

  /** Gives every row cells for the columns in view, and a few on either side. */
  private showColumns(force: boolean): void {
    const { centre, scroller, widths } = this;
    let from = 0;
    let to = centre.length;
    if (!this.grid.options.suppressColumnVirtualisation) {
      const left = scroller.scrollLeft - SPARE_WIDTH;
      const right = scroller.scrollLeft + scroller.clientWidth - widths.left - widths.right + SPARE_WIDTH;
      while (from < to && centre[from].left + centre[from].width < left) from++;
      while (to > from && centre[to - 1].left > right) to--;
    }
    if (!force && from === this.from && to === this.to) return;
    this.focus.note();
    const other = from !== this.from || to !== this.to;
    this.from = from;
    this.to = to;
    // those that make rows as high as they need are there wherever they are
    this.drawn = [...this.left, ...centre.filter((c, i) => (i >= from && i < to) || c.colDef.autoHeight), ...this.right];
    const autos = this.drawn.filter((c) => c.colDef.autoHeight).length;
    if (autos > 0) this.grid.lines.vary();
    if (this.autos > 0 && autos === 0) this.grid.lines.release();
    this.autos = autos;
    this.drawHeader();
    for (const r of this.everyRow()) this.fitCells(r);
    if (other) this.grid.emit('virtualColumnsChanged', { afterScroll: !force });
  }

  private layout(resized: Column<T>[] | 'held'): void {
    const { left, centre, right, scroller, header, root } = this;
    const place = (cols: Column<T>[]) => { let at = 0; for (const c of cols) { c.left = at; at += c.width; } return at; };
    this.laidOut = scroller.clientWidth;
    root.style.setProperty('--gs-view', `${this.laidOut}px`);
    this.widths.left = place(left);
    this.widths.right = place(right);
    this.reflexed = resized === 'held' ? [] : flexColumns(centre, this.laidOut - this.widths.left - this.widths.right, Math.max(-1, ...resized.map((c) => centre.indexOf(c))) + 1);
    this.widths.centre = place(centre);
    const width = `${this.widths.left + this.widths.centre + this.widths.right}px`;
    for (const el of [header, ...this.areas]) el.style.width = width;
    root.style.setProperty('--gs-left', `${this.widths.left}px`);
    this.padScroll();
    if (this.holding === 0) this.hold();
    this.ranges.follow();
  }
  /**
   * Keeps the pinned cells of the rows where they are without making them sticky. Where columns go out of view, browsers
   * draw every sticky cell as a layer of its own, and see to all of them in each frame, even while the rows only go up and down.
   */
  private hold(): void {
    const { body, scroller, widths } = this, x = scroller.scrollLeft;
    this.holding = 0;
    body.style.setProperty('--gs-from', `${x}px`);
    body.style.setProperty('--gs-to', `${Math.max(0, widths.left + widths.centre + widths.right - scroller.clientWidth) - x}px`);
    body.classList.add('gridstart-held');
  }
  /** Has them sticky for as long as the rows go sideways, which the browser does by itself. */
  private loosen(): void {
    clearTimeout(this.holding);
    this.body.classList.remove('gridstart-held');
    this.holding = window.setTimeout(() => this.hold(), 200);
  }
  /** Tells the browser what covers the rows, for when it scrolls to something itself. */
  private padScroll(): void {
    const { left, right } = this.widths;
    this.scroller.style.scrollPadding = `${this.headerHeight + this.penHeight('top')}px ${right}px ${this.penHeight('bottom')}px ${left}px`;
  }

  headerChanged(): void { this.drawHeader(); this.tellPanels(); }

  /** Draws the headers of the columns in view, and of the groups over them. */
  private drawHeader(): void {
    this.putHeader();
    if (!this.measureHeader()) return;
    this.sizeHeader();
    this.padScroll();
    this.sizeBody();
    this.putHeader();
    this.schedule();
  }
  private putHeader(): void {
    const { grid, header, left, groupRows, from, to } = this;
    const focused = this.focus.header;
    const inside = focused !== null && this.focus.inHeader();
    const sorted = grid.sortOrder();
    this.allBoxes = [];
    this.heads = [];
    const rows = groupRows.map((groups, level) => {
      const row = this.headerRow('ag-header-row-column-group', this.groupRowHeightAt(level), level);
      for (const g of groups) {
        const first = g.columns[0];
        const at = first.index - left.length;
        if (first.pinned !== null || (at < to && at + g.columns.length > from)) row.put(this.groupHeader(g, level), first.pinned);
      }
      return row.el;
    });
    const leaf = this.headerRow('ag-header-row-column', this.leafRowHeight, rows.length);
    for (const c of this.drawn) leaf.put(this.columnHeader(c, rows.length - (c.group === null ? 0 : c.group.level + 1), sorted, rows.length), c.pinned);
    this.focus.hush(() => settle(header, [...rows, leaf.el, ...(this.floats ? [this.drawFloats(rows.length + 1)] : [])]));
    grid.filters.redrawn();
    grid.menus.redrawn();
    this.tips.heads();
    this.markHeader();
    this.ranges.markHeads();
    // the headers are other elements now
    this.focus.restoreHeader(focused, inside);
  }

  /** A header row, with places of their own for the headers of pinned columns. */
  private headerRow(className: string, height: number, level: number): { el: HTMLElement; put: (h: HTMLElement, pinned: 'left' | 'right' | null) => void } {
    const el = div(`ag-header-row ${className}`, 'row');
    el.style.height = `${height}px`;
    el.setAttribute('aria-rowindex', String(level + 1));
    const pens = { left: this.pen('left'), right: this.pen('right') };
    if (pens.left) el.append(pens.left);
    if (pens.right) el.append(pens.right);
    return { el, put: (h, pinned) => { if (pinned !== null) pens[pinned]!.append(h); else el.insertBefore(h, pens.right); } };
  }

  private drawFloats(level: number): HTMLElement {
    const { el, left, right } = this.floatRow;
    el.style.height = `${this.floatRowHeight}px`;
    el.setAttribute('aria-rowindex', String(level + 1));
    const cells: Record<'left' | 'right' | 'centre', HTMLElement[]> = { left: [], right: [], centre: [] };
    for (const c of this.drawn) {
      const cell = this.grid.filters.floating(c);
      this.dressHeader(cell.el, 'ag-header-cell ag-floating-filter', c.colId, c, c, c.width, c.colDef.headerClass, { ...c.params(null), floatingFilter: true });
      this.heads.push({ el: cell.el, level, column: c, group: null, floating: true, press: () => {}, tick: null });
      cells[c.pinned ?? 'centre'].push(cell.el);
    }
    for (const [pen, side] of [[left, 'left'], [right, 'right']] as const) { pen.style.width = `${this.widths[side]}px`; settle(pen, cells[side]); }
    settle(el, [...(this.left.length > 0 ? [left] : []), ...cells.centre, ...(this.right.length > 0 ? [right] : [])]);
    return el;
  }

  private pen(side: 'left' | 'right'): HTMLElement | null {
    if (this[side].length === 0) return null;
    const el = div(`ag-grid-pinned-${side}-cells`, 'presentation');
    el.style.width = `${this.widths[side]}px`;
    return el;
  }

  private headerCell(className: string, id: string, first: Column<T>, last: Column<T>, width: number, own: ColDef<T>['headerClass'] | ColGroupDef<T>['headerClass'], params: object): HTMLDivElement {
    const el = div(className, 'columnheader');
    this.dressHeader(el, className, id, first, last, width, own, { ...params, floatingFilter: false });
    return el;
  }
  private dressHeader(el: HTMLElement, className: string, id: string, first: Column<T>, last: Column<T>, width: number, own: ColDef<T>['headerClass'] | ColGroupDef<T>['headerClass'], params: object): void {
    el.className = className;
    el.classList.add(...list(typeof own === 'function' ? own(params as any) : own));
    const { floatingFilter, colDef } = params as any;
    const { autoHeaderHeight, wrapHeaderText } = (floatingFilter ? null : colDef) ?? {};
    el.classList.toggle('ag-header-cell-auto-height', autoHeaderHeight === true);
    el.classList.toggle('ag-header-cell-wrap-text', wrapHeaderText === true);
    el.setAttribute('col-id', id);
    el.setAttribute('aria-colindex', String(first.ariaIndex));
    this.markEnds(el, first, last, className.includes('ag-header-group-cell') ? null : 'ag-header-cell');
    if (!this.grid.options.suppressHeaderFocus) el.tabIndex = -1;
    el.style.left = `${this.offset(first)}px`;
    el.style.width = `${width}px`;
  }

  /** Where a column starts in its row, or in the row's place for pinned ones. */
  private offset(c: Column<T>): number { return c.pinned === null ? this.widths.left + c.left : c.left; }

  /** Classes for what is at the very start and end, and next to the columns that scroll. */
  private markEnds(el: HTMLElement, first: Column<T>, last: Column<T>, name: string | null): void {
    const { left, right, columns } = this;
    const { classList: on } = el;
    on.toggle('ag-column-first', first.index === 0);
    on.toggle('ag-column-last', last.index === columns.length - 1);
    // AG Grid leaves these off the headers of groups
    if (name === null) return;
    on.toggle(`${name}-last-left-pinned`, last === left[left.length - 1]);
    on.toggle(`${name}-first-right-pinned`, first === right[0]);
  }

  private groupHeader(header: HeaderGroup<T>, level: number): HTMLElement {
    const { group: g, part, columns } = header;
    const { grid } = this;
    const { def } = g;
    const params = { api: grid.api, context: grid.options.context, columnGroup: g, colDef: def };
    const el = this.headerCell('ag-header-group-cell ag-header-group-cell-with-group', `${g.groupId}_${part}`, columns[0], columns[columns.length - 1], columns.reduce((w, c) => w + c.width, 0), def.headerClass, params);
    el.setAttribute('aria-colspan', String(columns.length));
    const label = div('ag-header-group-cell-label', 'presentation');
    const text = document.createElement('span');
    text.className = 'ag-header-group-text';
    text.textContent = g.nameAt('header');
    label.append(text);
    if (this.ranges.on) el.addEventListener('click', (e) => { if (this.ranges.rules.columns && !(e.target as Element).closest('button')) this.ranges.columns(columns, e); });
    const toggle = () => { if (g.expandable) grid.openGroups([{ groupId: g.groupId, open: !g.expanded }]); };
    const head: Head<T> = { el, level, column: null, group: header, press: (e) => { if (this.ranges.on && this.ranges.rules.columns && !e.altKey) this.ranges.columns(columns, e); else toggle(); }, tick: null };
    this.heads.push(head);
    if (g.expandable) {
      const button = document.createElement('button');
      button.type = 'button';
      button.tabIndex = -1;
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
    this.drag.attach(head);
    return el;
  }

  /** `up` is how many group rows the header reaches into, for want of a group there. */
  private columnHeader(c: Column<T>, up: number, sorted: Column<T>[], level: number): HTMLElement {
    const { grid } = this;
    const el = this.headerCell('ag-header-cell', c.colId, c, c, c.width, c.colDef.headerClass, c.params(null));
    if (up > 0) {
      el.classList.add('ag-header-span-height');
      const over = this.groupRowsHeight(this.groupRows.length - up);
      el.style.top = `${-over}px`;
      el.style.height = `${this.leafRowHeight + over}px`;
    }
    const which = grid.selection.headerBox(c);
    let tick: Head<T>['tick'] = null;
    if (which !== null) {
      const box = checkbox('ag-header-select-all');
      box.el.onclick = (e) => {
        e.stopPropagation();
        tick!();
        grid.emit('columnHeaderClicked', { column: c });
      };
      tick = () => { if (!box.input.disabled) grid.selection.toggleAll(which); this.markHeader(); };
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
      const sort = grid.shownSort(c);
      el.setAttribute('aria-sort', sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : sort === 'mixed' ? 'other' : 'none');
      const none = !sort && (c.colDef.unSortIcon ?? grid.options.unSortIcon) === true;
      if (sort || none) {
        const mark = document.createElement('span');
        mark.className = 'ag-sort-indicator-container';
        mark.setAttribute('aria-hidden', 'true');
        const sign = (name: string, what: Node | string) => {
          const s = document.createElement('span');
          s.className = `ag-sort-indicator-icon ag-sort-${name}`;
          s.append(what);
          mark.append(s);
        };
        if (sorted.length > 1 && sorted.includes(c)) sign('order', String(sorted.indexOf(c) + 1));
        if (none) sign('none-icon', icon('none'));
        else sign(sort === 'asc' ? 'ascending-icon' : sort === 'desc' ? 'descending-icon' : 'mixed-icon', icon(sort === 'mixed' ? 'none' : sort!));
        label.append(mark);
      }
    }
    const filtered = c.isFilterActive();
    const funnel = grid.filters.mark(c);
    if (funnel) label.append(funnel);
    el.classList.toggle('ag-header-cell-filtered', filtered);
    el.append(label);
    const filter = grid.filters.headerButton(c);
    if (filter) el.append(filter);
    const menu = grid.menus.headerButton(c);
    if (menu) el.append(menu);
    const sorts = c.colDef.sortable === false ? [] : [this.ranges.on && this.ranges.rules.columns ? grid.say('ariaSortableColumnWithCellSelection', 'Press ALT ENTER to sort') : grid.say('ariaSortableColumn', 'Press ENTER to sort')];
    const told = [...sorts, ...(!grid.filters.allows(c) ? [] : [...(filtered ? [grid.say('ariaColumnFiltered', 'Column Filtered')] : []), ...(grid.menus.legacy || c.colDef.suppressHeaderFilterButton ? [] : [grid.say('ariaFilterColumn', 'Press CTRL ENTER to open filter')])])].join('. ');
    if (told) el.setAttribute('aria-description', told);
    const selects = (e: MouseEvent | KeyboardEvent) => this.ranges.on && this.ranges.rules.columns && !e.altKey;
    const press = (e: MouseEvent) => {
      const { alwaysMultiSort, suppressMultiSort, multiSortKey } = grid.options;
      const add = !suppressMultiSort && (alwaysMultiSort === true || (multiSortKey === 'ctrl' ? e.ctrlKey || e.metaKey : e.shiftKey));
      // the space around what is in a header is for moving it only
      if (e.target === el && !inside(el, e)) { /* nothing but the event */ }
      else if (selects(e)) this.ranges.columns([c], e);
      else grid.clickSort(c, add);
      grid.emit('columnHeaderClicked', { column: c });
    };
    el.onclick = press;
    const head: Head<T> = { el, level, column: c, group: null, press: (e) => { if (selects(e)) this.ranges.columns([c], e); else grid.clickSort(c, e.shiftKey); }, tick };
    this.heads.push(head);
    this.drag.attach(head);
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
    const was = r.el.getAttribute('aria-selected'), now = can ? String(selected === true) : null;
    if (now === null) r.el.removeAttribute('aria-selected'); else r.el.setAttribute('aria-selected', now);
    if (was !== null && was !== now && r.el.classList.contains('ag-row-focus')) this.hint();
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
    return this.count === 0 ? [this.grid.lines.count === 0 ? -1 : this.first, -1] : [this.first, this.first + this.count - 1];
  }

  renderedNodes(): RowNode<T>[] {
    this.paint();
    return this.rows.filter((r): r is Row<T> => r !== undefined && r.pos >= 0).sort((a, b) => a.pos - b.pos).map((r) => r.node!);
  }

  /** Rows became groups or the other way round. */
  turned(nodes: Set<RowNode<T>>): void { for (const r of this.everyRow()) if (nodes.has(r.node!)) r.version = -1; }
  redraw(nodes?: RowNode<T>[]): void {
    for (const r of this.everyRow()) if (!nodes || nodes.includes(r.node!)) r.version = -1;
    this.schedule();
  }

  refreshCells(nodes: RowNode<T>[] | undefined, cols: Column<T>[] | undefined, force: boolean, quiet = false): void {
    this.paint();
    for (const r of this.everyRow()) {
      if (!r.node || (nodes && !nodes.includes(r.node))) continue;
      for (const c of r.cells) if (!cols || cols.includes(c.col)) this.drawCell(c, r.node, r.pos, force, false, quiet ? 'never' : force ? 'always' : 'changed');
    }
    this.ranges.handle.place();
  }
  /** Lights up what was copied. */
  copied(parts: { nodes: RowNode<T>[]; columns: Column<T>[] }[]): void {
    for (const r of this.everyRow()) if (r.node && r.pos >= 0) for (const c of r.cells) if (parts.some((p) => p.columns.includes(c.col) && p.nodes.includes(r.node!))) this.flash.light(c, 'highlight');
  }
  flashCells({ rowNodes, columns, flashDuration, fadeDuration }: FlashCellsParams<T>, cols = columns?.map((c) => this.grid.column(c))): void {
    this.paint();
    for (const r of this.everyRow())
      if (r.node && r.pos >= 0 && (!rowNodes || rowNodes.includes(r.node))) for (const c of r.cells) if (!cols || cols.includes(c.col)) this.flash.light(c, 'data-changed', flashDuration, fadeDuration);
  }

  /** The height left for rows that scroll. */
  get viewHeight(): number {
    return this.scroller.clientHeight - this.headerHeight - this.penHeight('top') - this.penHeight('bottom');
  }

  paint(round = 0): void {
    const { grid, body, focus } = this;
    if (grid.destroyed) return;
    this.follow();
    const e = grid.synced();
    if (this.dirty) this.takeColumns(null);
    else this.showColumns(false);
    focus.note();
    grid.pages.fit(this.viewHeight);
    const { lines: places } = grid;
    this.makeWay();
    focus.settle();
    focus.note();
    this.ranges.prepare();
    const h = grid.rowHeight;
    const buffer = grid.options.rowBuffer ?? 10;
    this.drawPinned('top');
    this.drawPinned('bottom');
    const view = this.viewHeight;
    let top: number;
    let stick: ReturnType<View<T>['stickAt']>;
    do {
      this.heighten();
      top = this.top;
      if (this.auto ? places.settle(0, Infinity) : places.settle(top - buffer * h, top + view + buffer * h)) { stick = new Map(); continue; }
      stick = this.stickAt(top, view);
      if (![...stick.keys()].some((i) => places.settleLine(i))) break;
    } while (true);
    const above = this.groupRows.length + 2 + grid.pinnedRows.top.length;
    const by = places.uneven ? [buffer * h, 0] : [0, buffer];
    const first = this.auto ? places.begin : Math.max(places.begin, places.at(top - by[0]) - by[1]);
    const last = this.auto ? places.end : Math.min(places.end, places.at(top + view + by[0] - 0.01) + 1 + by[1]);
    const lines = Array.from(places.window(first, Math.max(0, last - first)));
    this.first = first;
    this.count = lines.length;

    // rows that stay keep their element; the rest are handed to the rows coming in
    const stay = new Set<Row<T>>();
    const at = lines.map((_, i) => first + i);
    // the row with the focus stays, however far away it gets, and so do those with editors
    const far = new Set<number>();
    if (focus.cell !== null && focus.cell.rowPinned === null) far.add(focus.cell.rowIndex);
    if (this.editing.busy) for (const n of this.editing.kept().keys()) if (n.rowPinned === null && !n.destroyed) far.add(places.positionOf(n.line));
    const seen = lines.length;
    for (const i of stick.keys()) far.add(i);
    for (const n of grid.details.drawn()) { const i = n.rowIndex; if (i !== null) far.add(i); }
    for (const i of far) if (places.shows(i) && (i < first || i >= first + seen)) {
      lines.push(places.lineAt(i));
      at.push(i);
    }
    const nodes = lines.map((line) => grid.nodeAt(line));
    for (const n of nodes) { const r = this.byNode.get(n); if (r) stay.add(r); }
    for (const r of this.rows) {
      if (!r || stay.has(r) || r.node === null) continue;
      this.byNode.delete(r.node);
      for (const c of r.cells) if (c.edit) this.editing.detach(c);
      focus.drop(r.el);
      r.node = null;
      this.spare.push(r);
    }
    nodes.forEach((n, i) => {
      let r = this.byNode.get(n);
      const line = lines[i];
      // a detail goes in and out with its master
      const version = isDetail(line) ? (n as DetailNode<T>).version * 1000 + n.level : line >= 0 ? e.rowVersion[line] : e.nodeVersion[nodeOf(line)];
      const fresh = r === undefined;
      if (r === undefined) {
        r = this.spare.pop();
        if (r === undefined) this.rows.push((r = this.newRow()));
        r.node = n;
        this.byNode.set(n, r);
        if (n.id === undefined) r.el.removeAttribute('row-id'); else r.el.setAttribute('row-id', n.id);
        r.version = -1;
      }
      const place = stick.get(at[i]);
      const into = place ? this.sticky[place.where] : body;
      if (r.pos === -1) into.append(r.el);
      else if (r.el.parentNode !== into) this.rehouse(r.el, into);
      const z = place ? place.z : '';
      if (r.z !== z) r.el.style.zIndex = r.z = z;
      this.placeRow(r, at[i], places.height(at[i]), above, '', place?.y ?? this.yOf(at[i]), places.begin, places.end - 1);
      this.drawRow(r, n, version, fresh);
    });
    // what is in them may make them higher, and so bring others into view
    if (round < 10 && this.measure()) { this.paint(round + 1); return; }
    this.filtered = false;
    this.replaced.clear();
    this.markHeader();
    grid.details.sweep();
    // out of the page, so nobody finds a row that is not there
    for (const r of this.spare) if (r.pos !== -1) { r.pos = -1; r.el.remove(); this.tips.left(r.el); if (this.flash.any) for (const c of r.cells) this.flash.drop(c); }
    if (grid.options.ensureDomOrder) for (const pen of [body, ...Object.values(this.sticky)]) this.inOrder(pen);
    this.keepFocused();
    this.rowDrag.paint();
    this.editing.follow();
    focus.follow();
    this.ranges.handle.place();
    if (this.headsAt !== this.ranges.version) { this.headsAt = this.ranges.version; this.ranges.markHeads(); }
    this.status.update();
    this.paging.update();

    this.main.setAttribute('aria-rowcount', String(places.count + this.groupRows.length + 1 + grid.pinnedRows.top.length + grid.pinnedRows.bottom.length));
    this.main.setAttribute('aria-colcount', String(this.columns.length));
    // screen readers only say of rows whether they are open in one of these
    this.main.setAttribute('role', grid.tree !== null || grid.groupColumns.length > (grid.pivotMode ? 1 : 0) || grid.details.on ? 'treegrid' : 'grid');
    this.showOverlay(places.count);
    grid.server?.look();
    const range = `${first} ${this.count}`;
    if (range !== this.seen) {
      this.seen = range;
      grid.emit('viewportChanged', { firstRow: first, lastRow: first + this.count - 1 });
    }
    if (!this.painted && lines.length > 0) {
      this.painted = true;
      // raised a moment later, so listeners added right after createGrid hear it
      setTimeout(() => grid.emit('firstDataRendered', { firstRow: first, lastRow: first + this.count - 1 }), 0);
    }
  }

  /** Where in the page a row goes. One that is only kept for its focus does not make the page any higher. */
  private yOf(index: number): number {
    const y = this.grid.lines.top(index) - this.shift;
    return this.tall ? Math.min(y, this.high.body - this.grid.lines.height(index)) : y;
  }

  /** Moves a row to another part of the page, focus and all. */
  private rehouse(el: HTMLElement, into: HTMLElement & { moveBefore?(el: Node, before: Node | null): void }, before: Node | null = null): void {
    if (into.moveBefore) { into.moveBefore(el, before); return; }
    const { activeElement } = this.root.getRootNode() as Document | ShadowRoot;
    this.focus.hush(() => {
      into.insertBefore(el, before);
      if (activeElement instanceof HTMLElement && el.contains(activeElement)) activeElement.focus({ preventScroll: true });
    });
  }

  /** Has rows follow each other in the page as they do on screen. */
  private inOrder(pen: HTMLElement): void {
    let next = pen.firstChild;
    for (const r of this.rows.filter((x): x is Row<T> => !!x && x.node !== null && x.el.parentNode === pen).sort((a, b) => a.pos - b.pos)) {
      if (r.el === next) next = next.nextSibling;
      else this.rehouse(r.el, pen, next);
    }
  }

  /** Whether nothing sticks, however it scrolls. */
  private get loose(): boolean { const { options: o } = this.grid; return this.auto || o.groupHideOpenParents === true || o.paginateChildRows === true; }
  /** How much of the view may be rows that stick. */
  private get most(): number { return this.viewHeight * Math.max(0, Math.min(this.grid.options.stickyRowsMaxViewportRatio ?? 0.5, 1)); }
  /** Where the grand total sticks. With rows from a server it does so only at the bottom, as in AG Grid. */
  private grandAt(e: { footAt(node: number): number }): number { const at = e.footAt(0); return at === 1 && this.grid.server ? 0 : at; }
  /** On pages without it the grand total sticks from one end to the other, and takes room of its own. */
  private makeWay(): void {
    const { lines: places, options: { suppressStickyTotalRow: off } } = this.grid;
    const e = this.grid.synced();
    const grand = this.loose || off === true || off === 'grand' || e.displayed === 0 ? 0 : this.grandAt(e);
    const line = grand === 1 ? 0 : places.count - 1;
    const h = grand === 0 || (line >= places.begin && line < places.end) || places.height(line) > this.most ? 0 : places.height(line);
    places.lead = grand === 1 ? h : 0;
    places.tail = grand === 2 ? h : 0;
  }

  /**
   * The lines that stay in view although they would have scrolled out of it, and where in it: at the top the groups that the
   * rows there are in, and at the bottom the total rows of those that the rows there are in. The end of a group pushes its
   * header out, and its start its total row.
   */
  private stickAt(top: number, view: number): Map<number, { where: 'top' | 'bottom'; y: number; z: string }> {
    const out: ReturnType<View<T>['stickAt']> = new Map();
    const { grid, stuck } = this;
    const { options, lines: places } = grid;
    const e = grid.synced();
    stuck.top = stuck.bottom = 0;
    if (this.loose || view <= 0 || e.displayed === 0) return out;
    const heads = !options.suppressGroupRowsSticky;
    const { suppressStickyTotalRow: off } = options;
    const feet = off !== true && off !== 'group';
    const grand = this.grandAt(e);
    const { most } = this;
    const slots = { top: 0, bottom: 0 };
    // the outermost cover those inside them
    const add = (where: 'top' | 'bottom', line: number, y: number) => {
      const h = places.height(line);
      slots[where] += h;
      stuck[where] = where === 'top' ? y + h : view - y;
      out.set(line, { where, y: where === 'top' ? y : y - view, z: String(100 - out.size) });
    };
    // what the engine is asked is in its own places, which leave out details
    const inside = Number(e.footAt(0) === 1);
    // below the last there is none
    const under = (px: number) => places.inner(px >= places.foot ? places.end : places.at(px));
    const topOf = (at: number) => places.top(places.outer(at));

    // where what sticks so far ends: one that ends no lower is wholly behind it
    let last = -Infinity;
    let full = false;
    let end = Infinity;
    const push = (line: number): void => {
      const h = places.height(line);
      const y = Math.min(slots.top, end - h);
      if (places.top(line) >= top + slots.top) return;
      if (slots.top + h > most || y + h <= last) { full = true; return; }
      add('top', line, y);
      last = y + h;
    };
    if (grand === 1 && off !== true && off !== 'grand' && (top > 0 || places.lead > 0) && places.height(0) <= most) { add('top', 0, 0); last = places.height(0); }
    for (let node = 0, at = inside; ; ) {
      const px = top + slots.top;
      const hit = e.groupWith(node, at, under(px));
      if (hit === null || topOf(hit[1]) >= px || e.linesOf(hit[0]) <= Number(e.hasHead(hit[0]))) break;
      [node, at] = hit;
      end = topOf(at + e.linesOf(node)) - top;
      const head = e.hasHead(node);
      if (head) { if (heads) push(places.outer(at)); at++; }
      // where the header gives way to an only child, so does this
      if (e.footAt(node) === 1) { if (feet && head && !full) push(places.outer(at)); at++; }
      if (full) break;
    }
    // an open master stays above its detail as a group does above its rows
    if (heads && !full && top + slots.top < places.foot) {
      const master = places.masterAt(places.at(top + slots.top));
      if (master >= 0) { end = places.top(master + 2) - top; push(master); }
    }

    last = view;
    const final = places.count - 1;
    if (grand === 2 && off !== true && off !== 'grand' && (places.whole > top + view || places.tail > 0) && places.height(final) <= most) add('bottom', final, last = view - places.height(final));
    for (let node = 0, at = inside; feet; ) {
      const px = top + view - slots.bottom;
      const hit = e.groupWith(node, at, under(px));
      if (hit === null || topOf(hit[1]) >= px || e.linesOf(hit[0]) <= Number(e.hasHead(hit[0]))) break;
      [node, at] = hit;
      const head = Number(e.hasHead(node));
      const foot = e.footAt(node);
      const line = places.outer(at + e.linesOf(node) - 1);
      if (foot === 2) {
        if (!head) break;
        // over the line below the header, as in AG Grid: which rows stick, and so where showing a row scrolls to, turns on it
        const h = places.height(line);
        const y = Math.max(view - slots.bottom - h, topOf(at + head) - top - 1);
        if (slots.bottom + h > most || y >= last) break;
        add('bottom', line, y);
        last = y;
      }
      at += head + Number(foot === 1);
    }
    return out;
  }
  /** Whether a row is in view because it sticks there. */
  isStuck(index: number): boolean { const el = this.rowAt(index, null)?.el.parentNode; return el === this.sticky.top || el === this.sticky.bottom; }
  /** The row next to one that sticks, among those that do. */
  stuckBeside(index: number, by: 1 | -1): number | null {
    const el = this.rowAt(index, null)?.el.parentNode;
    // towards the rows that scroll
    if (el !== (by > 0 ? this.sticky.top : this.sticky.bottom)) return null;
    const all = this.rows.filter((r): r is Row<T> => r !== undefined && r.pos >= 0 && r.el.parentNode === el).map((r) => r.pos).sort((a, b) => a - b);
    return all[all.indexOf(index) + by] ?? null;
  }

  /** The row that has the focused cell although that column is out of view. */
  private stretched: Row<T> | null = null;
  private keepFocused(): void {
    const { cell } = this.focus;
    if (cell === null && this.stretched === null) return;
    const out = cell !== null && cell.column.index >= 0 && this.columns[cell.column.index] === cell.column && !this.drawn.includes(cell.column) && !this.grid.options.suppressCellFocus;
    const r = (out && this.rowAt(cell.rowIndex, cell.rowPinned)) || null;
    const was = this.stretched;
    if (r === was && (r === null || r.wide !== null || r.cells.some((c) => c.col === cell!.column))) return;
    this.stretched = r;
    for (const x of new Set([was, r])) if (x) { this.fitCells(x); if (x.node) this.drawRow(x, x.node, x.version, false); }
  }

  /** Writes into a row what is new about it since it was last drawn. */
  private drawRow(r: Row<T>, n: RowNode<T>, version: number, fresh: boolean): void {
    if (r.version !== version || fresh) this.widen(r, n);
    this.ranges.shade(r);
    if (r.version === version && !fresh && !r.fresh) {
      // which groups a row names depends on rows and groups around it
      if (this.renames) for (const c of r.cells) if (c.col.showsGroups) this.drawCell(c, n, r.pos, false, true);
      this.markRow(r);
      if (this.tips.browser && r.told !== r.pos) this.tips.titleRow(r);
      return;
    }
    const full = fresh || r.version === -1 || this.replaced.has(n);
    const quiet = full || (this.filtered && !this.grid.options.allowShowChangeAfterFilter);
    if (fresh) this.tips.left(r.el);
    if (fresh && this.flash.any) for (const c of r.cells) this.flash.drop(c);
    const changed = r.version !== version;
    r.version = version;
    r.fresh = false;
    if (changed) this.styleRow(r, n);
    if (r.edited || this.editing.busy || fresh) this.editing.dress(r);
    if (r.wide !== null && changed) this.drawWide(r, r.wide, n, full);
    for (const c of r.cells) {
      if (changed || c.fresh) this.drawCell(c, n, r.pos, full || c.fresh, true, quiet || c.fresh ? 'never' : 'changed');
      c.fresh = false;
    }
    r.mark = -1;
    this.markRow(r);
    if (this.tips.browser) this.tips.titleRow(r);
  }

  private get renames(): boolean {
    const { options } = this.grid;
    return options.groupHideOpenParents === true || options.showOpenedGroup === true || options.groupHideParentOfSingleChild !== undefined || options.groupRemoveSingleChildren === true || options.groupRemoveLowestSingleChildren === true;
  }

  /** Gives a row the one renderer that is to have all of it, or its cells back. */
  private widen(r: Row<T>, n: RowNode<T>): void {
    const wide = this.grid.isFullWidth(n);
    if (wide === (r.wide !== null)) return;
    r.el.classList.toggle('ag-full-width-row', wide);
    if (wide) {
      const el = div('ag-full-width-anchor', 'presentation');
      const col = (this.wideColumn ??= new Column<T>(this.grid, 'gridstart-full-width', null, {}));
      r.wide = { el, into: el, hold: el, grip: null, source: null, own: null, wide: true, box: null, boxed: false, auto: false, watched: null, col, value: undefined, text: null, comp: null, by: null, group: '', classes: [], rules: new Set(), styles: [], fresh: true, shade: 0, edit: null, waits: false };
    } else {
      this.dropComp(r.wide!);
      r.wide!.el.remove();
      r.wide = null;
    }
    this.fitCells(r);
    if (r.wide) r.el.append(r.wide.el);
  }
  private wideColumn: Column<T> | null = null;

  private drawWide(r: Row<T>, c: Cell<T>, n: RowNode<T>, remake: boolean): void {
    const { grid } = this;
    if (n.stub) { this.drawLoading(c, n, remake); return; }
    if (n.detail) { this.dropComp(c); grid.details.draw(n as DetailNode<T>, c.into, r.el, (tip, shows) => this.tip(c, tip, shows)); return; }
    const { api, options: o } = grid;
    const group = n.group && !n.footer && grid.groupRows;
    const extra = group ? o.groupRowRendererParams : o.fullWidthCellRendererParams;
    const params: any = {
      api, context: o.context, fullWidth: true, data: n.data, node: n, value: group ? n.groupValue ?? null : n.key, valueFormatted: group ? grid.titleOf(n) : n.key,
      eGridCell: r.el, eParentOfValue: r.el, pinned: null, setTooltip: (tip: any, shows?: () => boolean) => this.tip(c, tip, shows),
      registerRowDragger: (el: HTMLElement, pixels?: number, value = '', always?: boolean) => this.registerWide(n, el, pixels, value, always),
    };
    Object.assign(params, typeof extra === 'function' ? extra(params) : extra);
    const renderer = this.rendererOf(group ? o.groupRowRenderer : o.fullWidthCellRenderer);
    if (renderer) this.make(c, c.into, renderer, params, remake);
    else if (group) {
      if ((c.grip !== null) !== (params.rowDrag === true)) { this.dropComp(c); this.handle(c, params.rowDrag === true, false); }
      c.value = params.value;
      if (c.grip) this.rowDrag.dress(c, n);
      this.drawGroup(c, n, { node: n, whole: true }, params, remake);
    }
    else warnOnce('isFullWidthRow needs a fullWidthCellRenderer');
  }

  registerWide(node: RowNode<T>, el: HTMLElement, pixels: number | undefined, value: string, always: boolean | undefined): void {
    const c = this.rowFor(node)?.wide;
    if (c) this.rowDrag.register(c, { node, col: null, value: () => value }, el, pixels, always);
  }
  /** Puts handles in front of all that a cell shows, or takes them away. */
  private handle(c: Cell<T>, grip: boolean, source: boolean): void {
    c.el.replaceChildren();
    c.group = '';
    c.text = null;
    c.grip = grip ? this.rowDrag.grip(c) : null;
    c.source = source ? this.rowDrag.source(c) : null;
    c.hold = c.el;
    if (grip || source) {
      const wrap = div('ag-cell-wrapper gridstart-held', 'presentation');
      c.hold = div('ag-cell-value gridstart-hold', 'presentation');
      wrap.append(...[c.grip, c.source].filter((x) => x !== null), c.hold);
      c.el.append(wrap);
    }
    if (c.box === null && !c.auto) c.into = c.hold;
  }

  /** The same for a single cell: what its column has for that, or a bar where the value will be. */
  private drawWaiting(c: Cell<T>, n: RowNode<T>, remake: boolean): void {
    const { colDef: { loadingCellRenderer, loadingCellRendererParams: extra, loadingCellRendererSelector: select } } = c.col;
    const params = this.rendererParams(c, n, undefined);
    Object.assign(params, typeof extra === 'function' ? extra(params) : extra);
    const picked = select?.(params);
    const renderer = this.rendererOf(picked?.component ?? loadingCellRenderer);
    c.value = undefined;
    c.text = null;
    c.group = '';
    c.fresh = true;
    if (renderer) { this.make(c, c.into, renderer, Object.assign(params, picked?.params), remake); return; }
    this.dropComp(c);
    const bar = div('ag-skeleton-container');
    bar.append(div('ag-skeleton-effect'));
    c.into.replaceChildren(n.failedLoad ? document.createTextNode(this.grid.say('loadingError', 'ERR')) : bar);
  }

  /** What there is to see of a row until a server has sent it. */
  private drawLoading(c: Cell<T>, n: RowNode<T>, remake: boolean): void {
    const { api, options: { loadingCellRenderer, loadingCellRendererParams: extra, context } } = this.grid;
    const params: any = { api, context, node: n, data: undefined, value: undefined, fullWidth: true };
    Object.assign(params, typeof extra === 'function' ? extra(params) : extra);
    const renderer = this.rendererOf(loadingCellRenderer);
    if (renderer) { this.make(c, c.into, renderer, params, remake); return; }
    this.dropComp(c);
    const el = div('ag-loading');
    const sign = div('ag-loading-icon');
    sign.append(icon('loading'));
    const text = div('ag-loading-text');
    text.textContent = n.failedLoad ? this.grid.say('loadingError', 'ERR') : this.grid.say('loadingOoo', 'Loading...');
    el.append(...(n.failedLoad ? [text] : [sign, text]));
    c.into.replaceChildren(el);
  }

  /** Pinned rows and the line between them and the others. */
  penHeight(where: 'top' | 'bottom'): number { const rows = this.grid.pinnedRows[where]; return rows.length > 0 ? rows.reduce((y, n) => y + n.rowHeight, this.grid.look.sizes.pinnedRowBorder) : 0; }

  private drawPinned(where: 'top' | 'bottom'): void {
    const nodes = this.grid.pinnedRows[where];
    for (const n of nodes) this.grid.lines.size(n);
    const rows = this.fixed[where];
    const pen = this.pens[where];
    const height = `${this.penHeight(where)}px`;
    if (pen.style.height !== height) {
      const { top } = this;
      const more = this.penHeight(where) - (parseFloat(pen.style.height) || 0);
      pen.style.height = height;
      pen.hidden = nodes.length === 0;
      this.sizeBody();
      this.padScroll();
      this.seat();
      // the rows stay where they are on the screen, unless the first ones are in view
      if (where === 'top' && top > 0) this.top = top + more;
    }
    const above = this.groupRows.length + 2 + (where === 'top' ? 0 : this.grid.pinnedRows.top.length + this.grid.lines.count);
    let y = 0;
    for (const r of rows.splice(nodes.length)) { this.empty(r); r.el.remove(); }
    nodes.forEach((n, i) => {
      const r = rows[i] ?? (rows[i] = this.newRow());
      const fresh = r.node !== n;
      if (fresh) {
        r.node = n;
        r.version = -1;
        r.el.setAttribute('row-id', n.id);
        r.el.classList.add('ag-row-pinned');
        pen.append(r.el);
      }
      this.placeRow(r, i, n.rowHeight, above, `${where[0]}-`, y, 0, nodes.length - 1);
      y += n.rowHeight;
      this.drawRow(r, n, n.group ? this.grid.synced().nodeVersion[0] : n.version, fresh);
    });
  }

  private showOverlay(displayed: number): void {
    const { options } = this.grid;
    const text = options.loading === true || (options.loading === undefined && !options.suppressLoadingOverlay && options.rowData == null && this.grid.server === null && displayed === 0 && this.grid.rowCount === 0) ? 'Loading...'
      : displayed === 0 && this.grid.rowCount === 0 && !options.suppressNoRowsOverlay ? (this.grid.server !== null && this.grid.anyFilter() ? 'No Matching Rows' : 'No Rows To Show') : '';
    if (this.overlay.textContent !== text) this.overlay.textContent = text;
    this.overlay.hidden = text === '';
  }

  private newRow(): Row<T> {
    const el = div('ag-row', 'row');
    el.tabIndex = -1;
    const r: Row<T> = { el, left: null, right: null, cells: [], node: null, version: -1, mark: -1, pos: -1, y: -1, z: '', aria: 0, ends: 0, height: 0, line: 0, classes: [], rules: new Set(), styles: [], fresh: false, shade: -1, shadedAt: -1, shaded: false, edited: false, wide: null, level: NaN, told: NaN };
    this.fitCells(r);
    return r;
  }

  /** Adds and removes cells until they are those of the columns in view; the others stay as they are. */
  private fitCells(r: Row<T>): void {
    r.shade = -1;
    const { selection } = this.grid;
    const old = new Map(r.cells.map((c) => [c.col, c]));
    for (const side of ['left', 'right'] as const) {
      if (this[side].length === 0 || r.wide !== null) { r[side]?.remove(); r[side] = null; continue; }
      const pen = (r[side] ??= this.pen(side)!);
      pen.style.width = `${this.widths[side]}px`;
      if (pen.parentNode === null) r.el.insertBefore(pen, side === 'left' ? r.el.firstChild : null);
    }
    const cols = r.wide !== null ? [] : this.drawn.slice();
    const stay = r.wide !== null ? [] : r === this.stretched ? [this.focus.cell?.column] : [];
    for (const c of r.cells) if (c.edit && this.columns[c.col.index] === c.col) stay.push(c.col);
    for (const column of stay) if (column && column.index >= 0 && !cols.includes(column)) {
      const i = cols.findIndex((c) => c.index > column.index);
      cols.splice(i < 0 ? cols.length : i, 0, column);
    }
    r.cells = cols.map((col) => {
      let c = old.get(col);
      const boxed = selection.boxIn(col);
      const auto = col.colDef.autoHeight === true;
      const [grip, source] = this.rowDrag.wanted(col);
      if (c && c.boxed === boxed && c.auto === auto && (c.grip !== null) === grip && (c.source !== null) === source) old.delete(col);
      else {
        const el = div(`ag-cell ${auto ? 'ag-cell-auto-height' : grip || source ? 'ag-cell-normal-height' : 'ag-cell-value ag-cell-normal-height'} ag-cell-not-inline-editing`, 'gridcell');
        el.setAttribute('col-id', col.colId);
        // a click on a cell leaves the focus there, for the keys that follow
        if (!this.grid.options.suppressCellFocus) el.tabIndex = -1;
        const box = boxed ? checkbox('ag-selection-checkbox') : null;
        c = { el, into: box || auto ? document.createElement('span') : el, hold: el, grip: null, source: null, own: null, wide: false, box, boxed, auto, watched: null, col, value: undefined, text: null, comp: null, by: null, group: '', classes: [], rules: new Set(), styles: [], fresh: true, shade: 0, edit: null, waits: false };
        if (grip || source) this.handle(c, grip, source);
        r.fresh = true;
      }
      c.el.setAttribute('aria-colindex', String(col.ariaIndex));
      this.markEnds(c.el, col, col, 'ag-cell');
      c.el.classList.toggle('ag-cell-wrap-text', col.colDef.wrapText === true);
      this.placeCell(c, r.line);
      return c;
    });
    for (const c of old.values()) {
      if (c.edit) this.editing.detach(c);
      this.dropComp(c);
      if (c.watched) this.growing.unobserve(c.watched);
      c.el.remove();
    }
    const fill = (into: HTMLElement, cells: Cell<T>[], at: ChildNode | null) => {
      for (const c of cells) {
        if (c.el === at) at = at.nextSibling;
        else into.insertBefore(c.el, at);
      }
    };
    if (r.wide !== null) return;
    const l = this.left.length;
    const n = r.cells.length - this.right.length;
    if (r.left) fill(r.left, r.cells.slice(0, l), r.left.firstChild);
    if (r.right) fill(r.right, r.cells.slice(n), r.right.firstChild);
    fill(r.el, r.cells.slice(l, n), r.left ? r.left.nextSibling : r.el.firstChild);
  }

  private empty(r: Row<T>): void { for (const c of r.cells) { if (c.edit && !this.grid.destroyed) this.editing.detach(c); this.dropComp(c); } if (r.wide) this.dropComp(r.wide); }

  private placeCell(c: Cell<T>, line: number): void {
    c.el.style.left = `${this.offset(c.col)}px`;
    c.el.style.width = `${c.col.width}px`;
    c.el.style.lineHeight = `${line}px`;
  }

  /** `above` is the number the first row of its kind has for screen readers. */
  /** `first` and `last` are where the rows it is among begin and end. */
  private placeRow(r: Row<T>, pos: number, h: number, above: number, prefix: string, y: number, first: number, last: number): void {
    const { el } = r;
    const ends = Number(pos === first) + 2 * Number(pos === last);
    if (r.ends !== ends) {
      r.ends = ends;
      el.classList.toggle('ag-row-first', pos === first);
      el.classList.toggle('ag-row-last', pos === last);
    }
    if (r.aria !== above + pos) el.setAttribute('aria-rowindex', String((r.aria = above + pos)));
    if (r.y !== y) el.style.transform = `translateY(${(r.y = y)}px)`;
    const line = this.grid.lines.lineOf(r.node!);
    if (r.line !== line) { r.line = line; for (const c of r.cells) c.el.style.lineHeight = `${line}px`; }
    if (r.pos === pos && r.height === h) return;
    if (r.height !== h) el.style.height = `${(r.height = h)}px`;
    if (r.pos === -1 || (r.pos ^ pos) & 1) {
      el.classList.toggle('ag-row-even', pos % 2 === 0);
      el.classList.toggle('ag-row-odd', pos % 2 === 1);
    }
    r.pos = pos;
    el.setAttribute('row-index', `${prefix}${pos}`);
  }

  private styleRow(r: Row<T>, n: RowNode<T>): void {
    const { options, api } = this.grid;
    const { el } = r;
    const { level } = n;
    if (level !== r.level) {
      // only the grand total is above all levels, and with rows from a server it does not look it
      const named = (l: number) => `ag-row-level-${this.grid.server ? Math.max(0, l) : l}`;
      el.classList.remove(named(r.level));
      el.classList.add(named(level));
      el.setAttribute('aria-level', String(level + 1));
      r.level = level;
    }
    el.classList.toggle('ag-row-loading', n.stub);
    el.classList.toggle('ag-row-footer', n.footer);
    el.classList.toggle('ag-row-grand-total', n.footer && level === -1);
    el.classList.toggle('ag-row-group', n.isExpandable());
    el.classList.toggle('ag-row-group-expanded', n.isExpandable() && n.expanded);
    el.classList.toggle('ag-row-group-contracted', n.isExpandable() && !n.expanded);
    const open = n.isExpandable() ? String(n.expanded) : null, was = el.getAttribute('aria-expanded');
    if (open === null) el.removeAttribute('aria-expanded'); else el.setAttribute('aria-expanded', open);
    // screen readers follow the cell with the focus, and this is on its row
    if (was !== null && open !== null && was !== open && r.pos === this.focus.cell?.rowIndex && this.focused) this.tell(n.expanded ? this.grid.say('ariaRowExpanded', 'Expanded') : this.grid.say('ariaRowCollapsed', 'Collapsed'));
    if (!options.rowClass && !options.getRowClass && !options.rowClassRules && !options.rowStyle && !options.getRowStyle) return;
    const params = { api, context: options.context, node: n, data: n.data, rowIndex: r.pos };
    r.classes = swapClasses(el, r.classes, [...list(options.rowClass), ...list(options.getRowClass?.(params))]);
    applyRules(el, r.rules, options.rowClassRules, params);
    r.styles = swapStyles(el, r.styles, { ...options.rowStyle, ...options.getRowStyle?.(params) });
  }

  // ── cells ────────────────────────────────────────────────────────────────────────────────────

  /** `force` draws even an unchanged value; `remake` then also replaces a component instead of asking it to refresh. */
  private drawCell(c: Cell<T>, node: RowNode<T>, pos: number, force: boolean, remake: boolean, flash: 'never' | 'changed' | 'always' = 'never'): void {
    const { col, el } = c;
    // what is typed in it is not to be drawn over
    if (c.edit !== null && !c.edit.popup) return;
    const d = col.colDef;
    if (c.grip || c.own || c.source) this.rowDrag.dress(c, node);
    if (node.stub) { this.drawWaiting(c, node, remake); return; }
    // a group row says where it is in its group column and shows totals elsewhere
    const shown = col.showsGroups ? this.grid.shownIn(node, col) : null;
    const { editing } = this;
    const value = editing.batch ? editing.shown(node, col) : col.value(node);
    const picked = d.cellRendererSelector?.(this.rendererParams(c, node, value));
    const auto = this.showsAsGroup(col, picked) && (!col.showsGroups ? !node.group : shown !== null ? node.group || !col.ownValues || shown.whole : this.mastersIn(node, col) || c.group !== '' || (!node.group && (col.ownValues || this.grid.tree !== null)) || hasInner(d.cellRendererParams));
    this.markWaiting(c, node);
    // a column without values may show anything of the row
    let differs = col.valueless || !(d.equals && c.value != null && value != null ? d.equals(c.value, value) : sameValue(c.value, value));
    // and what is made of a value may depend on others
    if (!differs && !col.showsGroups && (d.valueFormatter !== undefined || d.equals !== undefined)) differs = (c.text?.data ?? c.said) !== col.format(value, node);
    const changed = force || auto || differs;
    if (d.enableCellChangeFlash && (flash === 'always' || (flash === 'changed' && differs))) this.flash.light(c, 'data-changed');
    c.value = value;
    if (!auto && (c.box !== null || c.auto) && c.into.parentElement?.parentElement !== c.hold) this.makeRoom(c, node);
    if (changed) {
      if (auto) this.drawGroup(c, node, shown, this.groupParams(c, node, value, picked), force && remake);
      else this.drawValue(c, node, value, force && remake, picked);
      if (c.text === null && (d.valueFormatter !== undefined || d.equals !== undefined)) c.said = col.format(value, node);
      if (this.tips.browser) this.tips.titleCell(this.rowFor(node)!, c); else this.tips.stale(el);
    }
    if (!changed && !d.cellClassRules && typeof d.cellClass !== 'function' && typeof d.cellStyle !== 'function') return;
    if (!d.cellClass && !d.cellClassRules && !d.cellStyle) return;
    const params = { ...col.params(node), value, rowIndex: pos };
    c.classes = swapClasses(el, c.classes, list(typeof d.cellClass === 'function' ? d.cellClass(params) : d.cellClass));
    applyRules(el, c.rules, d.cellClassRules, params);
    c.styles = swapStyles(el, c.styles, (typeof d.cellStyle === 'function' ? d.cellStyle(params) : d.cellStyle) ?? {});
  }

  /** Puts the checkbox in front of where the value goes, and both in what is measured. */
  private makeRoom(c: Cell<T>, node: RowNode<T>): void {
    const wrap = div('ag-cell-wrapper', 'presentation');
    // below their groups' checkboxes
    if (c.col.auto && c.box !== null) wrap.style.paddingLeft = `calc(var(--ag-row-group-indent-size)*${node.uiLevel + 1})`;
    c.into.className = c.box ? 'ag-group-value' : 'ag-cell-value';
    c.group = '';
    if (c.box) wrap.append(c.box.el);
    wrap.append(c.into);
    c.hold.replaceChildren(wrap);
  }

  private drawValue(c: Cell<T>, node: RowNode<T>, value: any, remake: boolean, picked?: CellRendererSelectorResult): void {
    const { col } = c;
    const renderer = this.rendererOf(picked?.component ?? col.renderer);
    if (renderer === CHECKBOX && col.colDef.cellRendererParams === undefined && !picked?.params) { this.drawCheckbox(c, c.into, node, value); return; }
    if (renderer) { this.make(c, c.into, renderer, Object.assign(this.rendererParams(c, node, value), picked?.params), remake); return; }
    const shown = col.showsGroups ? this.grid.shownIn(node, col) : null;
    this.setText(c, shown !== null && (node.group || !col.ownValues) ? this.grid.titleOf(shown.node) : col.format(value, node));
  }

  /** A component by its name, undefined for one of the grid's own. */
  rendererOf(renderer: any): any {
    if (typeof renderer !== 'string') return renderer;
    const found = this.grid.options.components?.[renderer] ?? this.renderers[renderer];
    if (!found && renderer === 'agCheckboxCellRenderer') return CHECKBOX;
    if (!found && !BUILT_IN.has(renderer)) warnOnce(`cell renderer "${renderer}" is not registered; showing the value instead`);
    return found;
  }

  private setText(c: Cell<T>, text: string): void {
    if (c.text === null) {
      this.dropComp(c);
      c.text = document.createTextNode('');
      c.into.replaceChildren(c.text);
    }
    if (c.text.data !== text) c.text.data = text;
  }

  /** The lines of the checkboxes that can be clicked. */
  private boxes = new WeakMap<Element, RowNode<T>>();
  private drawCheckbox(c: Cell<T>, into: HTMLElement, node: RowNode<T>, value: any, disabled: boolean = !c.col.isCellEditable(node)): void {
    this.dropComp(c);
    c.text = null;
    // a group has one only where it has a value
    if (node.group && !c.col.auto && typeof value !== 'boolean' && node.aggData?.[c.col.colId] === undefined) { into.replaceChildren(); return; }
    // and only the names of groups may say it in words
    const on = typeof value === 'boolean' ? value : node.group && c.col.auto && value != null && value !== '' ? value === 'true' : undefined;
    // the one that was clicked stays, and with it the focus
    const last = into.firstElementChild as HTMLInputElement | null;
    const kept = last !== null && this.boxes.get(last) === node && last.disabled === disabled && !disabled;
    const box = kept ? last : document.createElement('input');
    box.type = 'checkbox';
    box.disabled = disabled;
    box.checked = on === true;
    box.indeterminate = on === undefined;
    box.className = 'ag-checkbox-input';
    box.tabIndex = -1;
    const state = on === undefined ? 'indeterminate' : on ? 'checked' : 'unchecked';
    box.setAttribute('aria-label', box.disabled ? c.col.title() : `Press SPACE to toggle cell value (${state})`);
    if (kept) return;
    if (!box.disabled) {
      this.boxes.set(box, node);
      // these are about the box alone
      for (const type of ['click', 'dblclick']) box.addEventListener(type, (e) => e.stopPropagation());
      box.addEventListener('change', () => this.editing.toggle(node, c.col, box.checked));
    }
    into.replaceChildren(box);
  }

  /** Whether a column shows groups the grid's own way, with a sign to open them. */
  private showsAsGroup(col: Column<T>, picked?: CellRendererSelectorResult): boolean {
    const renderer = picked?.component ?? col.renderer;
    if (!col.showsGroups) return renderer === 'agGroupCellRenderer' && this.grid.details.on;
    return (renderer === undefined ? col.auto && !col.colDef.cellRendererSelector : renderer === 'agGroupCellRenderer');
  }

  /** What a renderer wants for a tooltip of its cell or row. */
  tip(c: Cell<T>, value: any, shows?: () => boolean): void {
    c.tip = value == null ? null : { value, shows };
    const el = c.el.closest<HTMLElement>('.ag-cell,.ag-row') ?? c.el;
    this.tips.stale(el);
    const r = this.tips.browser ? this.rowOf(el) : undefined;
    if (r && !r.wide) this.tips.titleCell(r, c);
  }
  /** What a formatter makes of what a cell shows. */
  saidOf(node: RowNode<T>, col: Column<T>, value: any): string | null {
    const { grid } = this;
    const shown = col.showsGroups ? grid.shownIn(node, col) : null;
    return shown !== null && (node.group || !col.ownValues) ? shown.node.footer ? grid.titleOf(shown.node) : grid.nameOf(shown.node) : col.formatted(value, node);
  }
  private rendererParams(c: Cell<T>, node: RowNode<T>, value: any): ICellRendererParams<T> {
    const { col, el, into } = c;
    const { grid } = this;
    const extra = col.colDef.cellRendererParams;
    const params: ICellRendererParams<T> = {
      ...col.params(node), node, value, valueFormatted: this.saidOf(node, col, value), eGridCell: el, eParentOfValue: into, pinned: col.pinned,
      getValue: () => col.value(node), setValue: (v) => { grid.editCell(node, col, v); }, formatValue: (v) => col.format(v, node),
      refreshCell: () => this.refreshCells([node], [col], true), setTooltip: (tip, shows) => this.tip(c, tip, shows),
      registerRowDragger: (own, pixels, _value, always) => this.rowDrag.register(c, { node, col, value: () => col.value(node) }, own, pixels, always),
    };
    return Object.assign(params, typeof extra === 'function' ? extra(params) : extra);
  }

  /** Has a renderer fill an element. */
  private make(c: Cell<T>, into: HTMLElement, renderer: any, params: any, remake: boolean): void {
    if (c.comp && !remake && c.by === renderer && c.comp.refresh(params)) return;
    this.dropComp(c);
    c.by = renderer;
    c.text = null;
    if (renderer === CHECKBOX) { this.drawCheckbox(c, into, params.node, params.value, params.disabled); return; }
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
    if (c.tip) this.tip(c, null);
    c.own = null;
  }

  markWaiting(c: Cell<T>, node: RowNode<T>): void {
    const { editing } = this;
    if (!editing.batch && !c.waits) return;
    c.waits = editing.waits(node, c.col);
    for (const name of ['ag-cell-editing', 'ag-cell-batch-edit']) c.el.classList.toggle(name, c.waits);
  }
  /** Has an editor in place of the value, until it is given back. */
  lend(c: Cell<T>, gui: HTMLElement): void {
    this.dropComp(c);
    c.text = null;
    c.group = '';
    c.into.replaceChildren(gui);
    this.ranges.handle.place();
  }
  giveBack(c: Cell<T>, node: RowNode<T>): void {
    const r = this.rowFor(node);
    if (!r || !r.cells.includes(c)) return;
    this.drawCell(c, node, r.pos, true, true, 'changed');
    this.ranges.handle.place();
  }

  private groupParams(c: Cell<T>, node: RowNode<T>, value: any, picked?: CellRendererSelectorResult): any {
    return c.col.colDef.cellRendererParams === undefined && picked?.params === undefined ? null : Object.assign(this.rendererParams(c, node, value), picked?.params);
  }

  /** Draws the sign that opens a group, its name and its count. `params` are what a renderer would get, or null for none that are special. */
  private drawGroup(c: Cell<T>, node: RowNode<T>, shown: { node: RowNode<T>; whole: boolean } | null, params: any, remake: boolean): void {
    const { grid } = this;
    const of = shown?.node ?? node;
    const whole = shown !== null && shown.whole && !of.footer;
    const label = shown === null ? (node.group ? '' : c.col.format(c.value, node))
      : of.footer && params?.totalValueGetter ? String(params.totalValueGetter(params) ?? '') : grid.titleOf(grid.tree !== null && !node.group ? node : of);
    // a master opens where it says nothing about its groups
    const master = shown === null && this.mastersIn(node, c.col);
    const open = (whole || master) && of.expanded;
    const expandable = master || (whole && of.isExpandable());
    const count = whole && !params?.suppressCount && !(node.served && of.allChildrenCount === null) && !(grid.tree !== null && (of.allChildrenCount === null || (shown !== null && c.col.treeValue(of) === undefined))) ? `(${of.allChildrenCount})` : '';
    const level = params?.suppressPadding ? 0 : node.uiLevel;
    // what cannot be opened starts where the names of those that can do
    const leaf = !whole && !node.group && !master;
    const looks = `${level} ${leaf} ${of.id} ${open} ${expandable} ${count} ${label}`;
    const picked = params?.innerRendererSelector?.(params);
    let inner = this.rendererOf(picked?.component ?? params?.innerRenderer);
    let own: any;
    // without one for the group column, groups look as the values they are made of do
    const by = shown === null || c.col === this.wideColumn ? null : of.rowGroupColumn;
    if (!inner && by !== null && (by.renderer !== undefined || by.colDef.cellRendererSelector)) {
      params ??= this.rendererParams(c, node, c.value);
      const its = by.colDef.cellRendererSelector?.(params);
      const chosen = its?.component ?? by.renderer;
      if (chosen !== 'agGroupCellRenderer') inner = this.rendererOf(chosen);
      const given = by.colDef.cellRendererParams;
      own = { ...(typeof given === 'function' ? given(params) : given), ...its?.params };
    }
    const there = c.hold.firstElementChild?.classList.contains('ag-cell-wrapper') === true && c.hold.querySelector(':scope > .ag-cell-wrapper > .ag-group-toggle') !== null;
    if (there && looks === c.group && (!inner || !remake)) return;
    c.group = looks;
    let wrap = c.hold.firstElementChild as HTMLElement;
    if (!there) {
      this.dropComp(c);
      wrap = document.createElement('span');
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.tabIndex = -1;
      toggle.append(document.createElement('span'));
      const value = document.createElement('span');
      value.className = 'ag-group-value';
      const counter = document.createElement('span');
      counter.className = 'ag-group-child-count';
      wrap.append(toggle, ...(c.box ? [c.box.el] : []), value, counter);
      c.hold.replaceChildren(wrap);
    }
    c.text = null;
    const toggle = wrap.firstElementChild as HTMLButtonElement;
    const [value, counter] = [...wrap.children].slice(-2) as HTMLElement[];
    wrap.className = `ag-cell-wrapper${expandable ? ' ag-cell-expandable ag-row-group' : ''}${leaf ? ' ag-row-group-leaf-indent' : ''} ag-row-group-indent-${level}`;
    wrap.style.paddingLeft = `calc(var(--ag-row-group-indent-size)*${level})`;
    toggle.className = `ag-group-toggle ${open ? 'ag-group-expanded' : 'ag-group-contracted'}`;
    toggle.style.display = whole || leaf || master ? '' : 'none';
    toggle.style.visibility = expandable ? '' : 'hidden';
    toggle.firstElementChild!.className = `ag-icon ag-icon-tree-${open ? 'open' : 'closed'}`;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', `${open ? 'Collapse' : 'Expand'} ${label}`);
    counter.textContent = count;
    if (!inner) { this.dropComp(c); value.textContent = label; return; }
    const extra = own ?? picked?.params ?? params.innerRendererParams;
    const told = { ...params, value: c.col === this.wideColumn ? params.value : grid.tree !== null ? params.value : shown !== null ? of.groupValue ?? null : node.group ? null : params.value, valueFormatted: shown === null ? params.valueFormatted : of.footer ? label : grid.nameOf(of) };
    this.make(c, value, inner, Object.assign(told, typeof extra === 'function' ? extra(told) : extra), remake);
  }

  // ── input ────────────────────────────────────────────────────────────────────────────────────

  private clicked(e: MouseEvent, what: 'Clicked' | 'DoubleClicked'): void {
    const target = e.target as Element;
    const r = this.rowOf(target);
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
    const group = cell ? this.opens(node, cell.col) : r.wide && node.isExpandable() ? node : null;
    if (group !== null && (what === 'Clicked' ? onToggle : !onToggle && !this.groupSetting(cell?.col ?? null, 'suppressDoubleClickExpand'))) group.setExpanded(!group.expanded, e);
    const common = { node, data: node.data, rowIndex: r.pos, rowPinned: node.rowPinned, event: e, eventPath: e.composedPath(), isEventHandlingSuppressed: false };
    if (cell) {
      const { col } = cell;
      const extra = { ...common, column: col, colDef: col.colDef, value: col.value(node) };
      grid.emit(`cell${what}`, extra);
      const own = what === 'Clicked' ? col.colDef.onCellClicked : col.colDef.onCellDoubleClicked;
      if (own) setTimeout(() => own(grid.event(`cell${what}`, extra)), 0);
      this.editing.clicked(node, col, e, what === 'DoubleClicked');
    }
    grid.emit(`row${what}`, common);
    if (what === 'Clicked' && !onToggle && !node.detail) grid.selection.act(node, e, 'rowClicked');
  }

  private rightClicked(e: MouseEvent): void {
    const target = e.target as Element;
    const { grid } = this;
    // a grid in a detail has menus of its own
    if (this.focus.elsewhere(target)) return;
    if (this.header.contains(target)) {
      const head = this.heads.find((h) => h.el.contains(target));
      if (!head?.floating) grid.menus.onHeader(e, head?.column ?? null, head?.group?.group ?? null);
      return;
    }
    // an editor has what the browser offers
    if (target.closest('input,textarea,select,[contenteditable]') && !target.matches('[type=checkbox]')) return;
    const r = this.rowOf(target);
    const node = r?.node ?? null;
    const column = r?.cells.find((c) => c.el.contains(target))?.col ?? null;
    const value = node && column ? column.value(node) : null;
    if (node && column) {
      const extra = { node, data: node.data, rowIndex: r!.pos, rowPinned: node.rowPinned, event: e, column, colDef: column.colDef, value };
      grid.emit('cellContextMenu', extra);
      const own = column.colDef.onCellContextMenu;
      if (own) setTimeout(() => own(grid.event('cellContextMenu', extra)), 0);
    }
    grid.menus.onCells(e, { node, column, value, group: null });
  }

  /** Whether a column can open the detail of a master. One that shows the groups of one column only does not. */
  private mastersIn(node: RowNode<T>, col: Column<T>): boolean { return node.master && (!col.showsGroups || col.colDef.showRowGroup === true); }

  /** The group that a cell opens and closes. */
  opens(node: RowNode<T>, col: Column<T>): RowNode<T> | null {
    const shown = this.showsAsGroup(col) || (col.auto && node.group) ? this.grid.shownIn(node, col) : null;
    if (shown === null && this.mastersIn(node, col) && this.showsAsGroup(col)) return node;
    return shown !== null && shown.whole && shown.node.isExpandable() ? shown.node : null;
  }
  groupSetting(col: Column<T> | null, key: 'suppressDoubleClickExpand' | 'suppressEnterExpand'): boolean {
    const params = col ? col.colDef.cellRendererParams : this.grid.options.groupRowRendererParams;
    return typeof params === 'object' && params?.[key] === true;
  }

  /** The row of the detail something is in, whatever rows are in there. */
  detailOf(target: Element): Row<T> | undefined {
    if (this.grid.details.drawn().next().done) return undefined;
    for (const r of this.rows) if (r?.node?.detail && r.el.contains(target)) return r;
    return undefined;
  }
  /** The row and the cell an element of the page is in. */
  rowOf(target: Element): Row<T> | undefined {
    const el = target.closest('.ag-row');
    for (const r of this.everyRow()) if (r.el === el) return r;
    return undefined;
  }
  /** A row by its place, if it is drawn. */
  rowAt(pos: number, rowPinned: 'top' | 'bottom' | null): Row<T> | undefined {
    return rowPinned !== null ? this.fixed[rowPinned][pos] : this.rows.find((r) => r?.pos === pos);
  }
  rowFor(node: RowNode<T>): Row<T> | undefined { return node.rowPinned === null ? this.byNode.get(node) : this.fixed[node.rowPinned].find((r) => r.node === node); }
  cellAt(node: RowNode<T>, col: Column<T>): Cell<T> | undefined { return this.rowFor(node)?.cells.find((c) => c.col === col); }
  /** The elements that show a column now. */
  cellsOf(col: Column<T>): HTMLElement[] {
    const out: HTMLElement[] = [];
    for (const r of this.everyRow()) if (r.pos >= 0) for (const c of r.cells) if (c.col === col) out.push(c.el);
    return out;
  }

  /** The cell at a place on the screen, or the nearest one when that is outside. */
  cellUnder(x: number, y: number): CellPosition<T> | null {
    const { scroller, widths, body, root, centre, columns } = this;
    const box = scroller.getBoundingClientRect();
    const left = box.left + scroller.clientLeft;
    const top = box.top + scroller.clientTop;
    const within = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));
    const px = within(x, left + 1, left + Math.min(scroller.clientWidth, widths.left + widths.centre + widths.right) - 1);
    let py = within(y, top + this.headerHeight + 1, top + scroller.clientHeight - 1);
    if (this.grid.pinnedRows.bottom.length === 0) py = Math.min(py, body.getBoundingClientRect().top + this.grid.lines.foot - 1);
    const el = (root.getRootNode() as Document | ShadowRoot).elementFromPoint(px, py);
    const r = el && root.contains(el) ? this.rowOf(el) : undefined;
    if (!r?.node) return null;
    const column = r.cells.find((c) => c.el.contains(el))?.col ?? centre[centre.length - 1] ?? columns[columns.length - 1];
    return { rowIndex: r.pos, rowPinned: r.node.rowPinned, column };
  }

  /** Which edges of the scrolling rows a place on the screen is near, or beyond: sideways and up or down, -1, 0 or 1. */
  edgesAt(x: number, y: number): [number, number] {
    const { scroller, widths } = this;
    const box = scroller.getBoundingClientRect();
    const at = (v: number, lo: number, hi: number) => (v < lo + 20 ? -1 : v > hi - 20 ? 1 : 0);
    return [at(x, box.left + widths.left, box.left + scroller.clientWidth - widths.right), at(y, box.top + this.headerHeight + this.penHeight('top'), box.top + scroller.clientHeight - this.penHeight('bottom'))];
  }

  /** Scrolls by so much when a drag is at an edge of the rows. True if that moved anything. */
  scrollBeside(x: number, y: number, by: number): boolean {
    const { scroller } = this;
    const { scrollLeft } = scroller, { top } = this;
    const [across, down] = this.edgesAt(x, y);
    scroller.scrollLeft += across * by;
    this.top += down * by;
    if (scroller.scrollLeft === scrollLeft && this.top === top) return false;
    this.paint();
    return true;
  }

  /** What screen readers are told, apart from what they find in the page. */
  private readonly said = div('ag-aria-description-container');
  private hinting = 0;
  /** The same words again would not be read. */
  private tell(text: string): void { this.said.textContent = this.said.textContent === text ? `${text}\u200b` : text; }
  /** A cell or a row has the browser's focus itself. */
  private get focused(): boolean { const el = (this.root.getRootNode() as Document | ShadowRoot).activeElement; return el !== null && el.matches('.ag-cell,.ag-row') && this.root.contains(el); }
  /** Tells them what Space does to the row with the focus, and so whether it is selected. Only of the last row while the focus moves on. */
  hint(): void {
    clearTimeout(this.hinting);
    this.hinting = window.setTimeout(() => {
      const { cell } = this.focus, { selection } = this.grid, node = cell && cell.rowPinned === null ? this.rowAt(cell.rowIndex, null)?.node : null;
      if (!node || selection.rules.mode === null || !selection.isSelectable(node) || !this.focused) return;
      this.tell(selection.isSelected(node) ? this.grid.say('ariaRowDeselect', 'Press SPACE to deselect this row') : this.grid.say('ariaRowSelect', 'Press SPACE to select this row'));
    }, 200);
  }

  /** Keys for the clipboard and Delete; Space on a cell selects its row, Ctrl+A selects all cells or rows. */
  pressed(e: KeyboardEvent): void {
    const target = e.target as HTMLElement;
    const { selection } = this.grid;
    const { mode, all, byColumn } = selection.rules;
    // it would scroll the rows
    if (e.key === ' ' && target.matches('.ag-cell,.ag-row')) e.preventDefault();
    if (target.isContentEditable || /^(TEXTAREA|SELECT)$/.test(target.tagName) || (target instanceof HTMLInputElement && target.type !== 'checkbox')) return;
    if (this.clipboard.pressed(e)) { e.preventDefault(); return; }
    const held = e.ctrlKey || e.metaKey;
    const every = held && !e.altKey && e.key.toLowerCase() === 'a';
    if (every && this.ranges.on && !(mode === 'multi' && selection.rules.ctrlA)) { this.ranges.all(); e.preventDefault(); return; }
    if (mode === null) return;
    if (e.key === ' ' && !held && !e.altKey && target.classList.contains('ag-cell')) {
      e.preventDefault();
      const r = this.rowOf(target);
      if (r?.node) selection.act(r.node, e, 'spaceKey');
    } else if (every && (mode === 'multi' || byColumn)) selection.selectAll(all, 'keyboardSelectAll');
    else return;
    e.preventDefault();
  }

  showRow(index: number, position: 'top' | 'bottom' | 'middle' | null): void {
    const { lines: places } = this.grid;
    const view = this.viewHeight;
    this.makeWay();
    this.heighten();
    // which rows stick depends on where it scrolls to, and where to scroll on what sticks there
    for (let i = 0; i < 10; i++) {
      const before = { ...this.stuck };
      const top = places.top(index);
      const h = places.height(index);
      if (position === 'top') this.top = top - before.top;
      else if (position === 'bottom') this.top = top + h - view + before.bottom;
      else if (position === 'middle') this.top = top + h / 2 - view / 2;
      else if (top < this.top + before.top || h > view) this.top = top - before.top;
      else if (top + h > this.top + view - before.bottom) this.top = top + h - view + before.bottom;
      this.paint();
      if (this.stuck.top === before.top && this.stuck.bottom === before.bottom && places.top(index) === top && places.height(index) === h) break;
    }
  }

  showColumn(c: Column<T>, position: 'auto' | 'start' | 'middle' | 'end' = 'auto'): void {
    const { scroller, widths } = this;
    if (c.pinned !== null || c.index < 0) return;
    const view = scroller.clientWidth - widths.left - widths.right;
    const end = c.left + c.width - view;
    if (position === 'middle') scroller.scrollLeft = c.left + c.width / 2 - view / 2;
    else if (position === 'start' || (position === 'auto' && (c.left < scroller.scrollLeft || c.width > view))) scroller.scrollLeft = c.left;
    else if (position === 'end' || end > scroller.scrollLeft) scroller.scrollLeft = end;
    this.paint();
  }
}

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
