import type { Column } from './columns';
import type { Grid } from './grid';
import { icon } from './inputs';
import type { RowNode } from './node';
import type { IsRowValidDropPositionResult, RowDragEvent, RowDraggingEvent, RowDragItem, RowDropPosition, RowDropZoneEvents, RowDropZoneParams, RowsDrop } from './types';
import { div, type Cell, type Row, type View } from './view';
import { warnOnce } from './warn';

/** How far the mouse has to go before a row comes along. */
const THRESHOLD = 4;
/** So near to the edge the rows scroll by, a step at a time, and further after the first ten and twenty steps. */
const EDGE = 20, SCROLL_EVERY = 100, STEPS = [40, 80, 200];
/** The part of a row at its top and at its bottom that is not its middle. */
const BRIM = 0.25;

type Phase = 'Enter' | 'Move' | 'Leave' | 'End' | 'Cancel';
/** Somewhere rows can go: this grid, another one, or any element of the page. */
interface Zone {
  getContainer: () => HTMLElement;
  onDragEnter?: (d: RowDraggingEvent) => void;
  onDragLeave?: (d: RowDraggingEvent) => void;
  onDragging?: (d: RowDraggingEvent) => void;
  onDragStop?: (d: RowDraggingEvent) => void;
  onDragCancel?: (d: RowDraggingEvent) => void;
  icon: (d: RowDraggingEvent | null) => string;
}
/** What rows are dragged by. */
interface Handle<T> { node: RowNode<T>; col: Column<T> | null; value: () => any; pixels: number }
/** Rows on the move. */
interface Run<T> {
  handle: Handle<T>;
  item: RowDragItem<T>;
  /** Where the mouse was, relative to what it took. */
  off: { x: number; y: number };
  source: RowDraggingEvent<T>['dragSource'];
  mouse: PointerEvent;
  event: RowDraggingEvent<T> | null;
  zone: Zone | null;
  ghost: HTMLElement;
  sign: string;
}

/** Presses that something was already done about, by this grid or by one that is in it or around it. */
const taken = new WeakSet<Event>();
let grids = 0;

/** Dragging rows: within the grid, to another one, or to somewhere else on the page. */
export class RowDrag<T = any> {
  /** Tells whose rows are dragged. */
  private readonly key = `gridstart-rows-${++grids}`;
  private run: Run<T> | null = null;
  private readonly own: Zone;
  private zones: Zone[] = [];
  /** What the rows on their way over this grid were last told to do there. */
  private last: RowDraggingEvent | null = null;
  private lifted = new Set<RowNode<T>>();
  /** The row that shows where others would go, and whether a drag had it do so. */
  private marked: { row: RowNode<T>; position: RowDropPosition; dragged: boolean } | null = null;
  private line = div('gridstart-drop-line', 'presentation');
  private painted = false;
  private handles = new WeakMap<Element, Handle<T>>();
  private seen = '';
  private scroll = { timer: 0, ticks: 0, by: 0, at: null as number | null, moved: false, settled: false };

  constructor(private grid: Grid<T>, private view: View<T>) {
    this.own = {
      getContainer: () => view.body,
      onDragEnter: (d) => this.over(d, true), onDragging: (d) => this.over(d, false), onDragLeave: (d) => this.leave(d), onDragStop: (d) => this.drop(d), onDragCancel: (d) => this.cancel(d),
      icon: (d) => (d?.dropTarget?.allowed === false || this.visibility !== 'visible' ? 'not-allowed' : 'arrows'),
    };
    for (const el of view.areas) el.addEventListener('pointerdown', (e) => {
      if (this.grid.options.rowDragEntireRow !== true || view.ranges.on) return;
      const r = view.rowOf(e.target as Element);
      if (r?.node) this.press(e, r.el, { node: r.node, col: null, value: () => `1 ${this.grid.say('rowDragRow', 'row')}`, pixels: THRESHOLD });
    });
  }
  destroy(): void { this.still(); }

  // ── handles ──────────────────────────────────────────────────────────────────

  /** Whether rows can be dragged now: not when there is an order the grid keeps, or groups, and it is to move them itself. */
  get visibility(): 'visible' | 'disabled' | 'hidden' | 'suppress' {
    const { grid, grid: { options: o } } = this;
    if (o.suppressRowDrag) return 'suppress';
    if (!o.rowDragManaged) return 'visible';
    if ((grid.pivotMode || grid.groupColumns.length > 0) && !o.refreshAfterGroupEdit) return 'hidden';
    if (grid.pivotMode) return 'disabled';
    return grid.anyFilter() || grid.columns.some((c) => c.sort !== null) ? 'disabled' : 'visible';
  }
  /** Whether the grid could move its rows itself, should it be asked to. */
  private get orders(): boolean { return this.grid.server === null && !this.grid.pages.on; }

  /** What a column has in front of its values to drag by, as far as that can be told without a row. */
  wanted(col: Column<T>): [boolean, boolean] {
    const { rowDrag, dndSource } = col.colDef;
    return [Boolean(rowDrag) && (this.grid.options.rowDragManaged !== true || this.orders), Boolean(dndSource)];
  }
  /** A handle for the row that a cell is in. */
  grip(c: Cell<T>): HTMLElement {
    const el = div('ag-drag-handle ag-row-drag');
    el.setAttribute('aria-hidden', 'true');
    el.append(icon('grip'));
    el.addEventListener('pointerdown', (e) => {
      const node = this.view.rowOf(el)?.node;
      if (node) this.press(e, el, { node, col: c.wide ? null : c.col, value: () => c.value, pixels: THRESHOLD });
    });
    return el;
  }
  /** One that the browser drags, so that the data can go to other pages. */
  source(c: Cell<T>): HTMLElement {
    const el = div('ag-drag-handle ag-row-drag');
    el.draggable = true;
    el.append(icon('grip'));
    el.addEventListener('mousedown', (e) => e.stopPropagation());
    el.addEventListener('dragstart', (e) => {
      const node = this.view.rowOf(el)?.node;
      const to = e.dataTransfer;
      if (!node || !to) return;
      to.setDragImage(c.el, 0, 0);
      const { dndSourceOnRowDrag: own } = c.col.colDef;
      const { api, options: { context } } = this.grid;
      if (own) { own({ api, context, rowNode: node, dragEvent: e }); return; }
      const json = JSON.stringify(node.data);
      if (json === undefined) return;
      to.setData('application/json', json);
      to.setData('text/plain', json);
    });
    return el;
  }
  /** Something of a renderer's that the row is to be dragged by as well. */
  register(c: Cell<T>, handle: Omit<Handle<T>, 'pixels'>, el: HTMLElement, pixels = THRESHOLD, always = false): void {
    if (handle.col !== null && this.grid.options.rowDragManaged && !this.orders) return;
    if (!this.handles.has(el)) {
      el.style.touchAction = 'none';
      el.addEventListener('pointerdown', (e) => this.press(e, el, this.handles.get(el)!));
    }
    this.handles.set(el, { ...handle, pixels });
    c.own = { el, always };
    this.dress(c, handle.node);
  }

  /** Shows the handles in a cell as far as its row can be dragged. */
  dress(c: Cell<T>, node: RowNode<T>): void {
    const { visibility } = this;
    const elsewhere = this.zones.length > 0;
    const hide = visibility === 'suppress' || (visibility === 'hidden' && !elsewhere);
    const show = (el: HTMLElement, displayed: boolean, visible: boolean) => {
      visible &&= displayed;
      // the grid cannot put total rows anywhere
      if (visible && node.footer && this.grid.options.rowDragManaged) visible = false;
      el.classList.toggle('ag-hidden', !displayed);
      el.classList.toggle('ag-invisible', !visible);
      el.classList.toggle('ag-drag-handle-disabled', !visible || (visibility === 'disabled' && !elsewhere));
    };
    if (c.own && !c.own.always) show(c.own.el, !hide, !hide);
    if (c.grip) {
      const { rowDrag } = c.col.colDef;
      const may = c.wide || (typeof rowDrag === 'function' ? Boolean(rowDrag({ ...c.col.params(node), node })) : rowDrag === true);
      show(c.grip, node.rowPinned === null && !hide && (may || typeof rowDrag === 'function'), may);
    }
    if (c.source) {
      const { dndSource } = c.col.colDef;
      c.source.classList.toggle('ag-hidden', node.rowPinned !== null || !(typeof dndSource === 'function' ? dndSource({ ...c.col.params(node), node }) : dndSource));
    }
  }

  /** Brings the rows drawn up to date with what goes on. */
  paint(): void {
    const { view, marked, lifted } = this;
    const now = `${this.visibility} ${this.zones.length > 0}`;
    if (now !== this.seen) {
      this.seen = now;
      for (const r of view.everyRow()) if (r.node) for (const c of r.wide ? [r.wide] : r.cells) if (c.grip || c.own) this.dress(c, r.node);
    }
    if (marked !== null && marked.row.rowIndex === null) { this.marked = null; this.mark(null, 'none'); }
    if (lifted.size === 0 && marked === null && !this.painted) return;
    this.painted = lifted.size > 0 || this.marked !== null;
    let at: Row<T> | null = null;
    for (const r of view.everyRow()) {
      if (r.node === null) continue;
      r.el.classList.toggle('ag-row-dragging', lifted.has(r.node));
      const where = r.node === this.marked?.row ? this.marked.position : 'none';
      if (where !== 'none') at = r;
      for (const p of ['above', 'inside', 'below']) r.el.classList.toggle(`ag-row-highlight-${p}`, p === where);
      r.el.classList.toggle('ag-row-highlight-indent', where !== 'none' && where !== 'inside' && r.node.uiLevel > 0);
    }
    if (at === null) { this.line.remove(); return; }
    // beside the names of those on the same level
    const name = at.el.matches('.ag-row-highlight-indent') ? at.el.querySelector('.ag-group-value') : null;
    this.line.style.left = name ? `${Math.max(0, name.getBoundingClientRect().left - at.el.getBoundingClientRect().left)}px` : '0';
    if (this.line.parentNode !== at.el) at.el.append(this.line);
  }

  /** The row that shows where others would go. */
  get spot(): { row: RowNode<T> | null; dropIndicatorPosition: RowDropPosition } {
    const m = this.marked !== null && this.marked.row.rowIndex !== null ? this.marked : null;
    return { row: m?.row ?? null, dropIndicatorPosition: m?.position ?? 'none' };
  }
  mark(row: RowNode<T> | null | undefined, position: RowDropPosition | undefined, dragged = false): void {
    const on = row != null && row.rowIndex !== null && (position === 'above' || position === 'below' || position === 'inside');
    if (!on && this.marked === null) return;
    this.marked = on ? { row, position, dragged } : null;
    this.paint();
  }

  // ── zones ────────────────────────────────────────────────────────────────────

  addZone(params: RowDropZoneParams): void {
    const el = params.getContainer();
    if (!el) { warnOnce('addRowDropZone needs a getContainer that gives an element'); return; }
    if (this.zones.some((z) => z.getContainer() === el)) { warnOnce('addRowDropZone: that element is a drop zone already'); return; }
    const by = (own: ((e: any) => void) | undefined, phase: Phase) => own && ((d: RowDraggingEvent) => own(this.about(phase, d)));
    const p = params as RowDropZoneParams & Partial<Zone> & { fromGrid?: boolean };
    // those of another grid know what to do by themselves
    this.zones.push(p.fromGrid ? { ...(p as unknown as Zone), icon: () => 'arrows' } : {
      getContainer: params.getContainer, icon: () => 'arrows',
      onDragEnter: by(params.onDragEnter, 'Enter'), onDragLeave: by(params.onDragLeave, 'Leave'), onDragging: by(params.onDragging, 'Move'), onDragStop: by(params.onDragStop, 'End'), onDragCancel: by(params.onDragCancel, 'Cancel'),
    });
    this.paint();
  }
  removeZone(params: RowDropZoneParams): void {
    const el = params.getContainer();
    this.zones = this.zones.filter((z) => z.getContainer() !== el);
    this.paint();
  }
  /** What another grid needs for its rows to be dropped here. */
  zone(events?: RowDropZoneEvents): RowDropZoneParams {
    const { own } = this;
    const both = (run: ((d: RowDraggingEvent) => void) | undefined, then: ((e: any) => void) | undefined, phase: Phase) => (d: any) => { run?.(d); then?.(this.about(phase, d)); };
    return {
      getContainer: own.getContainer, fromGrid: true,
      onDragEnter: both(own.onDragEnter, events?.onDragEnter, 'Enter'), onDragLeave: both(own.onDragLeave, events?.onDragLeave, 'Leave'), onDragging: both(own.onDragging, events?.onDragging, 'Move'),
      onDragStop: both(own.onDragStop, events?.onDragStop, 'End'), onDragCancel: both(own.onDragCancel, events?.onDragCancel, 'Cancel'),
    } as RowDropZoneParams;
  }
  private zoneAt({ clientX: x, clientY: y }: MouseEvent): Zone | null {
    const hit = [this.own, ...this.zones].filter((z) => {
      const b = z.getContainer().getBoundingClientRect();
      return b.width > 0 && b.height > 0 && x >= b.left && x < b.right && y >= b.top && y < b.bottom;
    });
    if (hit.length < 2) return hit[0] ?? null;
    // the topmost of several that are on top of each other
    for (const el of (this.view.root.getRootNode() as Document | ShadowRoot).elementsFromPoint(x, y)) {
      const z = hit.find((h) => h.getContainer() === el);
      if (z) return z;
    }
    return null;
  }

  // ── the drag ─────────────────────────────────────────────────────────────────

  private press(e: PointerEvent, el: HTMLElement, handle: Handle<T>): void {
    const { grid, view } = this;
    if (e.button !== 0 || !e.isPrimary || taken.has(e)) return;
    if (e.pointerType === 'touch' && (grid.options.suppressTouch || (e.target as Element).closest('input,textarea,select,button'))) return;
    if (grid.options.rowDragManaged && handle.node.footer) return;
    taken.add(e);
    const doc = el.ownerDocument;
    // what is under the mouse changes as the page scrolls
    const scrolled = () => { if (this.run) this.move(this.run.mouse); };
    const finish = () => {
      doc.removeEventListener('scroll', scrolled, true);
      this.run!.ghost.parentElement?.remove();
      this.run = null;
    };
    view.drag.track(e, handle.pixels, {
      start: () => { this.start(e, el, handle); doc.addEventListener('scroll', scrolled, true); if (handle.pixels === 0) this.move(e); },
      move: (m) => this.move(m),
      end: (m) => { const { zone } = this.run!; zone?.onDragStop?.(this.tell(zone, m)); finish(); },
      cancel: () => { const { zone, mouse } = this.run!; zone?.onDragCancel?.(this.tell(zone, mouse)); finish(); },
    }, el);
  }

  private start(e: PointerEvent, el: HTMLElement, handle: Handle<T>): void {
    const { node, col } = handle;
    const { grid } = this;
    const { selection, options: o } = grid;
    let rowNodes = [node];
    if (o.rowDragMultiRow && node.isSelected()) {
      const picked = grid.tree !== null && grid.server === null ? selection.shortest() : [];
      const all = picked.length > 0 ? picked : selection.nodes();
      if (all.length > 0) rowNodes = all;
    }
    this.groups = new Map(rowNodes.filter((n) => n.bare).map((n) => [n, { leaves: n.allLeafChildren!, parent: n.parent }]));
    const item: RowDragItem<T> = { rowNode: node, rowNodes, columns: col ? [col] : undefined, defaultTextValue: handle.value() };
    const box = el.getBoundingClientRect();
    const ghost = this.view.drag.ghost();
    ghost.classList.add('ag-dnd-ghost-rows');
    this.run = {
      handle, item, ghost, off: { x: e.clientX - box.left, y: e.clientY - box.top }, mouse: e, event: null, zone: null, sign: '',
      source: { type: 2, eElement: el, dragSourceDomDataKey: this.key, dragStartPixels: handle.pixels, getDragItem: () => item, dragItemName: () => this.nameOf(handle, item) },
    };
    this.put(e);
    this.show();
  }
  private put(e: MouseEvent): void { Object.assign(this.run!.ghost.style, { left: `${e.clientX + 10}px`, top: `${e.clientY + 14}px` }); }

  private nameOf({ node, col, value }: Handle<T>, item: RowDragItem<T>): string {
    const { grid, run } = this;
    const count = (run?.event?.dropTarget?.rows.length ?? item.rowNodes?.length) || 1;
    const own = col?.colDef.rowDragText ?? grid.options.rowDragText;
    if (own) return own(item, count);
    // a group is gone once all its rows went to others
    const said = count !== 1 ? null : node.destroyed ? item.defaultTextValue : value();
    return said ? String(said) : count === 1 ? `1 ${grid.say('rowDragRow', 'row')}` : `${count} ${grid.say('rowDragRows', 'rows')}`;
  }
  /** The sign and the words beside the mouse. */
  private show(): void {
    const { ghost, zone, event, handle, item } = this.run!;
    const sign = zone?.icon(event) ?? 'not-allowed';
    if (sign !== this.run!.sign) {
      this.run!.sign = sign;
      ghost.firstElementChild!.replaceChildren(icon(sign));
      ghost.classList.toggle('ag-dnd-ghost-not-allowed', sign === 'not-allowed');
    }
    const name = this.nameOf(handle, item) || '';
    if (ghost.lastElementChild!.textContent !== name) ghost.lastElementChild!.textContent = name;
  }

  /** Has the mouse, or with `still` only what is under it, be somewhere else. */
  private move(e: PointerEvent, still = false): void {
    const { run } = this;
    if (run === null) return;
    this.put(e);
    const zone = this.zoneAt(e);
    const before = run.zone;
    let news = zone !== before;
    if (news) {
      if (before) before.onDragLeave?.(this.tell(before, e, still));
      if (zone) zone.onDragEnter?.(this.tell(zone, e, still));
      run.zone = zone;
    } else if (zone) {
      const d = this.tell(zone, e, still);
      zone.onDragging?.(d);
      news = d.changed;
    }
    run.mouse = e;
    if (news && this.run === run) this.show();
  }

  private tell(zone: Zone, e: PointerEvent, fromNudge = false): RowDraggingEvent<T> {
    const { run, grid: { api, options: { context } } } = this;
    const { mouse, off, item, source, event } = run!;
    const dropZoneTarget = zone.getContainer();
    const box = dropZoneTarget.getBoundingClientRect();
    const dx = e.clientX - mouse.clientX, dy = e.clientY - mouse.clientY;
    return (run!.event = {
      api, context, event: e, x: e.clientX - box.left, y: e.clientY - box.top, vDirection: dy > 0 ? 'down' : dy < 0 ? 'up' : null, hDirection: dx < 0 ? 'left' : dx > 0 ? 'right' : null,
      initialSourcePointerOffsetX: off.x, initialSourcePointerOffsetY: off.y, dragSource: source, dragItem: item, fromNudge, dropZoneTarget, dropTarget: event?.dropTarget ?? null, changed: event?.changed ?? false,
    });
  }

  // ── over this grid ───────────────────────────────────────────────────────────

  private mine(d: RowDraggingEvent): boolean { return d.dragSource.dragSourceDomDataKey === this.key; }

  private over(d: RowDraggingEvent, enter: boolean): void {
    if (enter) {
      const nodes = d.dragItem.rowNodes ?? [];
      const { engine } = this.grid;
      d.dragItem.rowNodes = this.mine(d) && nodes.length > 1 ? nodes.map((n) => ({ n, at: n.rowIndex ?? Infinity })).sort((a, b) => (a.at === b.at ? (a.n.row >= 0 && b.n.row >= 0 ? engine.orderOf(a.n.row) - engine.orderOf(b.n.row) : 0) : a.at - b.at)).map(({ n }) => n) : nodes;
      this.lift(d.dragItem.rowNodes);
    }
    const before = this.last;
    this.last = d;
    const drop = this.plan(d, before, false);
    this.point(drop);
    if (enter) this.emit('Enter', d);
    this.emit('Move', d);
    const { scroll } = this;
    // rows would flicker if they moved while others scroll by
    if (drop?.rowDragManaged && drop.moved && drop.allowed && drop.sameGrid && !drop.suppressMoveWhenRowDragging && ((!d.fromNudge && scroll.timer === 0) || scroll.settled)) this.carryOut(drop);
    this.atEdge(d.event);
  }
  private leave(d: RowDraggingEvent): void { this.emit('Leave', d); this.finish(); }
  private cancel(d: RowDraggingEvent): void { this.emit('Cancel', d); this.finish(); }
  private drop(d: RowDraggingEvent): void {
    const before = this.last?.dropTarget ?? null;
    const drop = this.plan(d, this.last, true);
    this.emit('End', d);
    if (drop?.allowed && drop.rowDragManaged && (!before?.droppedManaged || differ(before, drop))) this.carryOut(drop);
    this.finish();
  }
  private finish(): void {
    this.still();
    this.moveOn();
    if (this.marked?.dragged) this.mark(null, 'none');
    this.lift([], this.last?.dragItem.rowNodes);
    this.last = null;
  }
  /** Has rows look dragged, which may be another grid's. */
  private lift(nodes: RowNode<T>[], before: RowNode<T>[] = []): void {
    for (const { view } of new Set([...nodes, ...before].map((n) => n.grid))) { view.rowDrag.lifted = new Set(nodes); view.rowDrag.paint(); }
  }
  private point(drop: RowsDrop<T> | null): void {
    if (drop?.highlight && drop.target && drop.position !== 'none') this.mark(drop.target, drop.position, true);
    else if (this.marked?.dragged) this.mark(null, 'none');
  }

  /** How far down among the rows something is, with those of earlier pages above them. */
  private yOf(d: RowDraggingEvent): number {
    const { view, grid: { lines } } = this;
    const { scroller, body } = view;
    // over an element that is below where the rows begin, as far as it is into that
    const off = body.getBoundingClientRect().top - (d.dropZoneTarget ?? scroller).getBoundingClientRect().top + scroller.scrollTop;
    return d.y - Math.max(0, off) + scroller.scrollTop - lines.lead + lines.skipped;
  }
  private rowOn(y: number): RowNode<T> | undefined {
    const { lines } = this.grid;
    const i = y > lines.skipped + lines.foot - lines.lead ? -1 : lines.atDepth(y);
    return i < 0 ? undefined : this.grid.api.getDisplayedRowAtIndex(i);
  }
  /** The next row that is neither a total nor a detail. */
  private beside(node: RowNode<T>, by: 1 | -1): RowNode<T> | null {
    const { api } = this.grid;
    const from = node.rowIndex;
    if (from === null) return null;
    for (let i = from + by, n = api.getDisplayedRowCount(); i >= 0 && i < n; i += by) {
      const row = api.getDisplayedRowAtIndex(i);
      if (row && !row.footer && !row.detail) return row;
    }
    return null;
  }

  /** Works out where the rows would go. */
  private plan(d: RowDraggingEvent, before: RowDraggingEvent | null, dropping: boolean): RowsDrop<T> | null {
    const drop = this.look(d, dropping);
    const deep = drop !== null && this.deep(drop);
    d.dropTarget = drop;
    d.changed = false;
    if (drop === null) return null;
    const { api, server } = this.grid;
    const { source, sameGrid } = drop;
    let { target } = drop;
    target ??= api.getDisplayedRowAtIndex(api.getDisplayedRowCount() - 1) ?? null;
    let newParent: RowNode<T> | null = null;
    if (target?.footer) {
      if (deep) newParent = this.grid.groupNode(target.tree);
      target = this.beside(target, -1) ?? this.beside(target, 1);
    }
    if (target?.detail) target = target.parent;
    // rows may have moved from under the mouse by the time a group opens
    if (sameGrid && this.stay.opened) target = this.stay.opened;
    const over = target;
    drop.moved &&= source !== target;
    const sideOf = (to: RowNode<T>) => ((source.rowIndex ?? 0) > (to.rowIndex ?? 0) ? -0.5 : 0.5);
    let delta = 0.5;
    if (target) delta = sameGrid && drop.moved && (newParent || !deep) ? sideOf(target) : (drop.y - (target.rowTop ?? 0) - target.rowHeight / 2) / target.rowHeight || 0;
    if (!deep && sameGrid && target && drop.moved && server === null) {
      const past = this.past(drop, target);
      if (past) { target = past; delta = sideOf(past); drop.moved = source !== past; }
    }
    drop.target = target;
    drop.newParent = newParent;
    drop.pointerPos = partOf(target, drop.y);
    drop.yDelta = delta;
    if (deep) this.enter(drop, d.fromNudge);
    else if (sameGrid && over && server === null) this.linger(over, d.fromNudge);
    this.judge(drop, dropping, deep);
    d.changed ||= differ(before?.dropTarget, drop);
    return drop;
  }

  private look(d: RowDraggingEvent, dropping: boolean): RowsDrop<T> | null {
    const { grid, view } = this;
    const { api, options: o } = grid;
    const rowDragManaged = grid.server === null && o.rowDragManaged === true;
    const suppressMoveWhenRowDragging = o.suppressMoveWhenRowDragging === true;
    const sameGrid = this.mine(d);
    const { rowNode, rowNodes } = d.dragItem;
    const rows = rowNodes ?? (rowNode ? [rowNode] : []);
    const source = rowNode ?? rows[0];
    if (!source) return null;
    const withinGrid = view.main.contains(d.dropZoneTarget);
    const y = this.yOf(d);
    const overNode = this.rowOn(y);
    return {
      api, context: o.context, draggingEvent: d, rowDragManaged, suppressMoveWhenRowDragging, sameGrid, withinGrid, treeData: grid.tree !== null, rootNode: grid.groupNode(0), moved: source !== overNode, y,
      overNode, overIndex: overNode?.rowIndex ?? -1, pointerPos: 'none', position: 'none', source, target: overNode ?? null, newParent: null, rows,
      allowed: !(rowDragManaged && (rows.length === 0 || this.visibility !== 'visible' || ((suppressMoveWhenRowDragging || !sameGrid) && !withinGrid))),
      highlight: !dropping && rowDragManaged && suppressMoveWhenRowDragging && (withinGrid || !sameGrid), yDelta: 0, inside: false, droppedManaged: false,
    };
  }

  // ── groups and trees ─────────────────────────────────────────────────────────

  /** What groups had in them, and what they were in, when the drag began: they may be gone since. */
  private groups = new Map<RowNode<T>, { leaves: RowNode<T>[]; parent: RowNode<T> | null }>();
  /** The row the mouse stays over, and whether it did so for long enough to go into it. */
  private stay = { over: null as RowNode<T> | null, timer: 0, ready: false, opened: null as RowNode<T> | null };

  /** Whether rows can go from one parent to another. */
  private deep({ sameGrid, rowDragManaged }: RowsDrop<T>): boolean {
    const { grid } = this;
    return sameGrid && grid.server === null && (grid.tree !== null || (grid.groupColumns.length > 0 && (!rowDragManaged || grid.options.refreshAfterGroupEdit === true)));
  }
  private parentOf(node: RowNode<T>): RowNode<T> | null { return node.destroyed ? this.groups.get(node)?.parent ?? null : node.parent; }
  private leavesOf(node: RowNode<T>): RowNode<T>[] {
    if (node.row >= 0) return [node];
    return ((node.destroyed ? this.groups.get(node)?.leaves : node.allLeafChildren) ?? []).filter((n) => !n.destroyed);
  }

  /** Finds the parent the rows would get. Over an open group they go before all that is in it. */
  private enter(drop: RowsDrop<T>, nudged: boolean): void {
    const { grid } = this;
    const { rootNode, source, pointerPos: at } = drop;
    let { target } = drop;
    if (target === null) return;
    const last = drop.newParent === rootNode;
    if (drop.newParent !== null && drop.newParent !== rootNode) return;
    drop.newParent = null;
    // below all rows is after the last one that is in nothing
    if (drop.overNode === undefined && !last && !this.stay.opened) {
      for (let up = target.parent; up !== null && up !== rootNode; up = up.parent) target = up;
      drop.target = target;
      drop.newParent = rootNode;
      this.linger(target, nudged);
      return;
    }
    const tree = grid.tree !== null;
    const over = target;
    this.linger(over, nudged);
    if (over !== source) {
      if (over.group && !over.expanded) drop.inside = tree ? at === 'inside' : at !== 'above' || !source.group;
      else if (over.group && at !== 'above') {
        const kids = over.childrenAfterSort ?? [], first = kids[0];
        // all that is in it goes out of it that way
        if (first && !(tree && at === 'below' && kids.every((n) => drop.rows.includes(n)))) { drop.target = first; drop.yDelta = -0.5; drop.newParent = over; return; }
      } else if (tree && !over.group) drop.inside = this.stay.ready && at === 'inside';
    }
    drop.newParent = drop.inside ? over : over.parent;
    if (drop.inside) this.reveal(over);
  }

  /** Waits for the mouse to stay over a row that has to open first, or could have others in it. */
  private linger(over: RowNode<T>, nudged: boolean): void {
    const { stay, grid } = this;
    if (stay.over !== over) { this.moveOn(); stay.over = over; }
    if (grid.tree === null) this.reveal(over);
    if (nudged || stay.timer !== 0 || (over.group ? over.expanded : grid.tree === null)) return;
    this.await(over, grid.options.rowDragInsertDelay ?? 500);
  }
  /** Once there is nothing left to scroll to, what is in a group can be shown at once. */
  private reveal(over: RowNode<T>): void { if (this.scroll.settled && over.group && !over.expanded) this.await(over, 0); }
  private await(over: RowNode<T>, ms: number): void {
    const { stay } = this;
    clearTimeout(stay.timer);
    stay.timer = setTimeout(() => {
      stay.timer = 0;
      stay.ready = true;
      if (over.group && !over.expanded && !over.destroyed) { over.setExpanded(true); stay.opened = over; }
      if (this.run) this.move(this.run.mouse, true);
      stay.opened = null;
    }, ms) as unknown as number;
  }
  private moveOn(): void { clearTimeout(this.stay.timer); this.stay = Object.assign(this.stay, { over: null, timer: 0, ready: false }); }

  /** Whether a row can go into that parent, which it cannot when that is in it, or when it would no longer be in all the groups it has to be in. */
  private fits(row: RowNode<T>, { newParent, target, rootNode }: RowsDrop<T>): boolean {
    const { grid } = this;
    if (newParent === null) return this.parentOf(row) === rootNode;
    for (let up: RowNode<T> | null = newParent; up !== null; up = up.parent) if (up === row) return false;
    if (grid.tree !== null) return true;
    if (row.bare && row === target) return false;
    if (newParent === rootNode) return this.parentOf(row) === rootNode;
    return true;
  }
  /** Rows that stay where they are get no other parent. */
  private settled(drop: RowsDrop<T>): void { if (drop.newParent && drop.rows.every((n) => this.parentOf(n) === drop.newParent)) drop.newParent = null; }

  /** Gives rows another parent: in a tree as such, in groups by what makes them belong there. */
  private adopt(rows: RowNode<T>[], leaves: RowNode<T>[], parent: RowNode<T>): boolean {
    const { grid } = this;
    const { tree } = grid;
    if (tree !== null) return rows.filter((n) => { const own = grid.placeOf(n); return own !== null && tree.carry(own, grid.placeOf(parent)); }).length > 0;
    const way: { col: Column<T>; key: string | null; value: any }[] = [];
    for (let up: RowNode<T> | null = parent; up?.rowGroupColumn; up = up.parent) way.unshift({ col: up.rowGroupColumn, key: up.key, value: up.groupValue });
    const moved = leaves.filter((n) => way.filter(({ col, key, value }) => col.key(col.dataValue(n), n) !== key && grid.editCell(n, col, value, 'rowDrag')).length > 0);
    grid.refile(moved);
    return moved.length > 0;
  }

  /** Over one of the very rows that are dragged: the row beyond them that they would go past next. */
  private past({ rows, source, suppressMoveWhenRowDragging }: RowsDrop<T>, target: RowNode<T>): RowNode<T> | null {
    if (!rows.includes(target)) return null;
    const way = (target.rowIndex ?? 0) - (source.rowIndex ?? 0);
    const by = way < 0 ? -1 : 1;
    const own = new Set(rows);
    let left = suppressMoveWhenRowDragging ? Math.abs(way) : 1;
    let found: RowNode<T> | null = null;
    let at: RowNode<T> | null = target;
    do {
      at = this.beside(at, by);
      if (at === null) break;
      if (!own.has(at)) { found = at; left--; }
    } while (left > 0);
    return found;
  }

  /** Finds out whether the rows may go there, for which the page may be asked. */
  private judge(drop: RowsDrop<T>, dropping: boolean, deep: boolean): void {
    const { moved, yDelta, inside, rowDragManaged, suppressMoveWhenRowDragging: waits } = drop;
    this.told = false;
    drop.moved &&= drop.source !== drop.target;
    const beside = yDelta < 0 ? 'above' : 'below';
    drop.position = !moved ? 'none' : inside ? 'inside' : beside;
    if (waits && !drop.moved) drop.allowed = false;
    const ask = this.grid.options.isRowValidDropPosition;
    if (ask && (!rowDragManaged || drop.allowed)) {
      if (deep) this.settled(drop);
      this.follow(drop, ask(drop), dropping, deep);
    }
    if (rowDragManaged) {
      // it can only be told now where they are not going after all
      const to = deep && drop.newParent === null && drop.target && !this.told ? { ...drop, newParent: drop.position === 'inside' ? drop.target : drop.target.parent } : drop;
      drop.rows = drop.rows.filter((n) => n && !n.footer && !(drop.sameGrid && n.destroyed && !n.group) && (deep ? this.leavesOf(n).length > 0 && this.fits(n, to) : leafOf(n) !== null && (!drop.sameGrid || this.grid.groupColumns.length === 0 || (this.parentOf(n) === drop.target?.parent && !(n.bare && n === drop.target)))));
    }
    if (deep) this.settled(drop);
    if (waits && (drop.rows.length === 0 || drop.position === 'none')) drop.allowed = false;
    if (drop.position === 'inside' && (!drop.allowed || !drop.newParent)) drop.position = beside;
  }
  /** Whether the page chose the parent. */
  private told = false;
  private follow(drop: RowsDrop<T>, says: IsRowValidDropPositionResult<T> | boolean | null | undefined, dropping: boolean, deep: boolean): void {
    this.told = false;
    if (!says) { drop.allowed = false; return; }
    if (typeof says !== 'object') return;
    if (says.rows !== undefined) drop.rows = says.rows ?? [];
    if (deep && says.newParent !== undefined) { this.told = true; drop.newParent = says.newParent; }
    if (says.target !== undefined) drop.target = says.target;
    if (says.position) drop.position = says.position;
    if (says.allowed !== undefined) drop.allowed = says.allowed;
    else if (!drop.rowDragManaged) drop.allowed = true;
    if (says.changed && drop.draggingEvent) drop.draggingEvent.changed = true;
    if (!dropping && says.highlight !== undefined) drop.highlight = says.highlight;
  }

  /** Moves the rows, or takes in those of another grid. */
  private carryOut(drop: RowsDrop<T>): void {
    const { grid } = this;
    const { rows, target, position, sameGrid } = drop;
    drop.droppedManaged = true;
    const above = position === 'above';
    if (sameGrid && this.deep(drop)) {
      const { newParent } = drop;
      const leaves = [...new Set(rows.flatMap((n) => this.leavesOf(n)))];
      // into a group is before all in it, into a row right after that
      const at = position === 'inside' && newParent ? newParent : target;
      const next = at === null ? null : this.leavesOf(at)[0] ?? null;
      grid.moveRows(leaves, next, position === 'inside' ? at!.row < 0 : above, newParent ? () => this.adopt(rows, leaves, newParent) : undefined);
      return;
    }
    const to = target ? leafOf(target) : null;
    if (sameGrid) { grid.moveRows(rows.map(leafOf).filter((n) => n !== null), to, above); return; }
    const add = rows.filter(({ data, rowPinned }) => {
      const id = grid.options.getRowId?.({ api: grid.api, context: grid.options.context, data: data as T, level: 0, rowPinned: rowPinned ?? undefined }) ?? (data as any)?.id;
      return id === undefined || !grid.api.getRowNode(String(id));
    }).map(({ data }) => data as T);
    if (add.length > 0) grid.transact({ add, addIndex: to ? grid.sourceRows().indexOf(to.row) + Number(!above) : undefined });
  }

  private about(phase: Phase, d: RowDraggingEvent): RowDragEvent<T> { return this.grid.event(`rowDrag${phase}`, this.facts(d)) as RowDragEvent<T>; }
  private emit(phase: Phase, d: RowDraggingEvent): void { this.grid.emit(`rowDrag${phase}`, this.facts(d)); }
  private facts(d: RowDraggingEvent) {
    const { dropTarget: drop, dragItem, event, vDirection } = d;
    const here = drop?.api === this.grid.api ? drop : null;
    const y = here ? here.y : this.yOf(d);
    const overNode = here ? here.overNode : this.rowOn(y);
    return { event, node: dragItem.rowNode, nodes: dragItem.rowNodes, overIndex: here ? here.overIndex : overNode?.rowIndex ?? -1, overNode, y, vDirection, rowsDrop: drop };
  }

  // ── scrolling ────────────────────────────────────────────────────────────────

  private atEdge({ clientY: y }: MouseEvent): void {
    const { scroller } = this.view;
    const { scroll } = this;
    const box = scroller.getBoundingClientRect();
    scroll.by = y < box.top + this.view.headerHeight + this.view.penHeight('top') + EDGE ? -1 : y > box.top + scroller.clientTop + scroller.clientHeight - EDGE ? 1 : 0;
    if (scroll.by === 0) { clearInterval(scroll.timer); scroll.timer = 0; return; }
    if (scroll.timer !== 0) return;
    scroll.ticks = 0;
    scroll.timer = setInterval(() => this.tick(), SCROLL_EVERY) as unknown as number;
  }
  private tick(): void {
    const { scroll, view: { scroller } } = this;
    scroll.ticks++;
    scroller.scrollTop += scroll.by * STEPS[scroll.ticks > 20 ? 2 : scroll.ticks > 10 ? 1 : 0];
    const top = scroller.scrollTop;
    if (scroll.at !== top) { scroll.at = top; scroll.moved = true; return; }
    // once it can go no further, the rows go where they are held
    scroll.settled = scroll.moved;
    scroll.moved = false;
    if (scroll.settled) { if (this.run) this.move(this.run.mouse, true); scroll.settled = false; }
  }
  private still(): void {
    clearInterval(this.scroll.timer);
    this.scroll = { timer: 0, ticks: 0, by: 0, at: null, moved: false, settled: false };
  }
}

/** The row in the data that a row stands for: itself, or the first one in a group. */
function leafOf<T>(node: RowNode<T>): RowNode<T> | null {
  if (node.rowPinned !== null || node.detail) return null;
  if (node.row >= 0) return node.destroyed ? null : node;
  for (let kids = node.childrenAfterGroup; kids?.length; kids = kids[0].childrenAfterGroup) if (kids[0].row >= 0) return kids[0];
  return null;
}
/** Which part of a row the mouse is on. */
function partOf(node: RowNode | null, y: number): RowDropPosition {
  const top = node?.rowTop ?? null;
  const height = node?.rowHeight ?? 0;
  if (top === null || !(height > 0)) return 'none';
  return y - top <= height * BRIM ? 'above' : y - top >= height * (1 - BRIM) ? 'below' : 'inside';
}
/** Whether what would come of a drop is something else than before. */
const differ = (a: RowsDrop | null | undefined, b: RowsDrop): boolean => a !== b && (a == null
  || (['sameGrid', 'allowed', 'position', 'target', 'source', 'newParent'] as const).some((k) => a[k] !== b[k]) || a.rows.length !== b.rows.length || a.rows.some((n, i) => n !== b.rows[i]));
