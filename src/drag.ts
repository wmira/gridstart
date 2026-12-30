import type { Column } from './columns';
import { moved, type Grid } from './grid';
import type { ColumnGroup } from './groups';
import { icon } from './inputs';
import { div, type Head, type View } from './view';
import { autoSize, growToName, sizing, takesNext, total } from './widths';

type Lane = 'left' | 'right' | null;

/** How far the mouse has to go before a header comes along. */
const THRESHOLD = 4;
/** Near the edges the columns scroll by, faster and faster, and after some tries at the very end get pinned there. */
const EDGE = 50, SCROLL_EVERY = 100, SCROLL_MOST = 100, TRIES = 7;

/** What is dragged: headers, lines of a list of columns, or what a zone for them holds. */
export interface Load<T = any> {
  kind: 'header' | 'list' | 'pill';
  cols: Column<T>[];
  /** Those under this very header, of a group in several parts. */
  part: Column<T>[];
  name: string;
  /** The zone it is dragged out of. */
  from?: Zone<T>;
  /** Who is told to have hidden columns that were dragged out of the grid. */
  source?: string;
  /** Whether it may be put among the headers, which these always may. */
  onRows?: boolean;
}
/** Somewhere to drop columns, besides on the rows. */
export interface Zone<T = any> {
  readonly el: HTMLElement;
  /** The sign to show with what is dragged, or null if it cannot go there. */
  enter(load: Load<T>, e: PointerEvent): string | null;
  over(load: Load<T>, e: PointerEvent): void;
  leave(load: Load<T>): void;
  drop(load: Load<T>): void;
  /** The drag was called off. */
  cancel(load: Load<T>): void;
}

/** Headers on the move. */
interface Moving<T> extends Load<T> {
  /** The zone it is over, if any, and whether it is over the grid at all. */
  zone: Zone<T> | null;
  within: boolean;
  /** Which were visible to begin with. */
  shown: Set<Column<T>>;
  lane: Lane;
  inside: boolean;
  /** The last move that did something, which is told of again when the header is dropped. */
  last: { cols: Column<T>[]; to: number } | null;
  /** Where they would go when they only move on being dropped. */
  mark: { col: Column<T>; after: boolean } | null;
  event: PointerEvent;
  /** Which way it went last: left, right or only up and down. */
  way: -1 | 0 | 1;
  /** The edge it was last near while between the pinned columns. */
  near: Lane;
  timer: number;
  ticks: number;
  tries: number;
  ghost: HTMLElement;
}

/** Dragging headers: their right edge to resize, the rest of them to move. */
export class Drag<T = any> {
  private moving: Moving<T> | null = null;
  /** Ends whatever drag there is, without its last step. */
  private cancel: (() => void) | null = null;
  private resizing: Column<T> | ColumnGroup<T> | null = null;
  readonly zones = new Set<Zone<T>>();

  constructor(private grid: Grid<T>, private view: View<T>) {}

  stop(): void { this.cancel?.(); }

  /** Makes a new header one that can be dragged. */
  attach(head: Head<T>): void {
    const { grid } = this;
    const { el } = head;
    const what = head.column ?? head.group!.group;
    const cols = head.column ? [head.column] : head.group!.group.getLeafColumns();
    el.classList.toggle('ag-header-cell-moving', this.moving !== null && cols.some((c) => this.moving!.cols.includes(c)));
    el.classList.toggle('ag-column-resizing', this.resizing === what);
    const { mark } = this.moving ?? {};
    if (mark && head.column === mark.col) el.classList.add(mark.after ? 'ag-header-highlight-after' : 'ag-header-highlight-before');
    if (what.isResizable()) {
      const handle = div('ag-header-cell-resize', 'presentation');
      handle.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.resize(e, head); });
      handle.addEventListener('click', (e) => e.stopPropagation());
      handle.addEventListener('dblclick', (e) => { e.stopPropagation(); this.fitHeader(head); });
      el.append(handle);
    }
    if (((head.column ? cols : head.group!.columns).every((c) => c.isMovable()) && !grid.options.suppressMovableColumns) || (head.column && this.goesInZones(head.column))) {
      el.addEventListener('pointerdown', (e) => {
        // fingers scroll the header instead
        if (e.pointerType !== 'touch' && !(e.target as Element).closest('input,button')) this.move(e, head, cols);
      });
    }
  }

  /** Calls back as the pointer moves until it is let go. */
  track(e: PointerEvent, threshold: number, on: { start: () => void; move: (e: PointerEvent) => void; end: (e: PointerEvent) => void; cancel: () => void }, target = e.target): void {
    if (e.button !== 0) return;
    this.stop();
    const doc = this.view.root.ownerDocument;
    const win = doc.defaultView!;
    let started = false;
    const off = () => {
      this.cancel = null;
      win.removeEventListener('pointermove', move, true);
      win.removeEventListener('pointerup', up, true);
      win.removeEventListener('pointercancel', stop, true);
      win.removeEventListener('keydown', key, true);
      doc.removeEventListener('selectstart', no, true);
    };
    const told = (type: 'dragStarted' | 'dragStopped' | 'dragCancelled') => this.grid.emit(type, { target });
    const begin = () => {
      started = true;
      told('dragStarted');
      on.start();
      on.move(e);
    };
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      if (!started) {
        if (Math.max(Math.abs(m.clientX - e.clientX), Math.abs(m.clientY - e.clientY)) <= threshold) return;
        begin();
      }
      on.move(m);
    };
    const up = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      off();
      if (!started) return;
      // the click that comes with letting go is not one on the header
      const swallow = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault(); };
      win.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => win.removeEventListener('click', swallow, true), 0);
      on.end(m);
      told('dragStopped');
    };
    const stop = () => { off(); if (started) { told('dragCancelled'); on.cancel(); } };
    const key = (k: KeyboardEvent) => { if (k.key === 'Escape' && started) { k.stopPropagation(); stop(); } };
    const no = (s: Event) => s.preventDefault();
    this.cancel = stop;
    win.addEventListener('pointermove', move, true);
    win.addEventListener('pointerup', up, true);
    win.addEventListener('pointercancel', stop, true);
    win.addEventListener('keydown', key, true);
    doc.addEventListener('selectstart', no, true);
    if (threshold === 0) begin();
  }

  // ── resizing ─────────────────────────────────────────────────────────────────────────────────

  private resize(e: PointerEvent, head: Head<T>): void {
    const size = sizing(this.grid, head, takesNext(this.grid, e.shiftKey));
    if (!size) return;
    const by = (m: PointerEvent, finished: boolean) => size.by(Math.round(m.clientX - e.clientX) * size.sign, finished);
    const done = () => { this.resizing = null; this.view.headerChanged(); };
    this.track(e, 0, {
      start: () => { this.resizing = head.column ?? head.group!.group; },
      move: (m) => by(m, false),
      end: (m) => { by(m, true); done(); },
      cancel: () => { size.to(size.width, true); done(); },
    });
  }

  /** A double click on the edge makes the column as wide as what is in it. */
  private fitHeader(head: Head<T>): void {
    const { grid } = this;
    if (grid.options.suppressAutoSize) return;
    if (head.column) {
      if (!head.column.colDef.suppressAutoSize) autoSize(grid, [head.column], { skipHeaderGroups: true }, 'uiColumnResized');
      return;
    }
    const cols = head.group!.columns.filter((c) => !c.colDef.suppressAutoSize);
    if (cols.length > 0) autoSize(grid, cols, {}, 'uiColumnResized', head.group!.group);
    growToName(grid, head.group!, 'uiColumnResized');
  }

  // ── moving ───────────────────────────────────────────────────────────────────────────────────

  private move(e: PointerEvent, head: Head<T>, all: Column<T>[]): void {
    const { view } = this;
    // in the order they are on display, and then the rest
    const cols = [...view.columns.filter((c) => all.includes(c)), ...all.filter((c) => c.index < 0)];
    this.carry(e, { kind: 'header', cols, part: head.column ? cols : head.group!.columns, name: head.column ? head.column.title() : head.group!.group.def.headerName ?? '', source: 'uiColumnMoved' });
  }

  /** Whether a column that stays where it is can still be dragged somewhere to group by it. */
  private goesInZones({ colDef: d }: Column<T>): boolean {
    const { rowGroupPanelShow: rows, pivotPanelShow: pivots } = this.grid.options;
    return (d.enableRowGroup === true && !!rows && rows !== 'never') || (d.enablePivot === true && !!pivots && pivots !== 'never');
  }

  /** What goes along with the mouse, with room for a sign and a name. */
  ghost(): HTMLElement {
    const { grid, view } = this;
    const ghost = div('ag-dnd-ghost gridstart-ghost');
    const sign = document.createElement('span');
    sign.className = 'ag-dnd-ghost-icon';
    ghost.append(sign, div('ag-dnd-ghost-label'));
    const at = view.root.getRootNode();
    (at instanceof ShadowRoot ? at : view.root.ownerDocument.body).append(grid.look.dress(ghost));
    return ghost;
  }

  /** Has columns come along with the pointer once that moves. */
  carry(e: PointerEvent, load: Load<T>): void {
    const { grid, view } = this;
    const { options } = grid;
    const { cols, part } = load;
    const finish = () => {
      const m = this.moving!;
      clearInterval(m.timer);
      m.ghost.parentElement?.remove();
      this.moving = null;
      view.headerChanged();
    };
    this.track(e, THRESHOLD, {
      start: () => {
        const ghost = this.ghost();
        ghost.lastElementChild!.textContent = load.name;
        this.moving = { ...load, zone: null, within: true, shown: new Set(cols.filter((c) => c.isVisible())), lane: part[0].pinned, inside: false, last: null, mark: null, event: e, way: 0, near: null, timer: 0, ticks: 0, tries: 0, ghost };
      },
      move: (m) => this.moveTo(m),
      end: () => {
        const m = this.moving!;
        if (m.zone) m.zone.drop(m);
        else if (m.inside && options.suppressMoveWhenColumnDragging) this.drop(m);
        else if (m.last) grid.moveColumns(m.last.cols, m.last.to, 'uiColumnMoved', true);
        finish();
      },
      cancel: () => { const m = this.moving!; m.zone?.cancel(m); finish(); },
    });
  }

  private sign(name: string): void { this.moving!.ghost.firstElementChild!.replaceChildren(icon(name)); }
  /** Whether what is dragged may be put among the rows' own headers. */
  private onRows(m: Moving<T>): boolean { return m.kind === 'header' || m.onRows === true; }

  private moveTo(e: PointerEvent): void {
    const { grid, view } = this;
    const m = this.moving!;
    const dx = e.clientX - m.event.clientX;
    m.event = e;
    Object.assign(m.ghost.style, { left: `${e.clientX + 10}px`, top: `${e.clientY + 14}px` });
    const box = view.scroller.getBoundingClientRect();
    // beside the grid too, as far as the header goes on out of view, with room for the scrollbar
    const bar = view.scroller.offsetWidth - view.scroller.clientWidth;
    const inside = [box, view.header.getBoundingClientRect()].some((b, i) => e.clientX >= b.left && e.clientX < b.right + i * bar && e.clientY >= b.top && e.clientY < b.bottom);
    const hides = !grid.options.suppressDragLeaveHidesColumns && this.onRows(m);
    const hit = (view.root.getRootNode() as Document | ShadowRoot).elementFromPoint(e.clientX, e.clientY);
    const zone = [...this.zones].find((z) => z.el.contains(hit)) ?? null;
    const floats = view.popups.has(hit);
    const all = view.root.getBoundingClientRect();
    const within = inside || floats || zone !== null || (e.clientX >= all.left && e.clientX < all.right && e.clientY >= all.top && e.clientY < all.bottom);
    const elsewhere = !inside || zone !== null || floats || !this.onRows(m);
    if (elsewhere && m.inside) {
      m.inside = false;
      m.last = null;
      this.still(m);
      this.unmark(m);
    }
    if (m.zone !== zone) m.zone?.leave(m);
    if (within !== m.within) {
      m.within = within;
      m.ghost.classList.toggle('gridstart-ghost-hides', hides && !within);
      if (hides && !within) grid.showColumns(m.cols.filter((c) => !c.colDef.lockVisible), false, m.source);
      else if (hides) grid.showColumns(m.cols.filter((c) => m.shown.has(c)), true, m.source);
    }
    if (elsewhere) {
      if (zone === null) { m.zone = null; this.sign(within || !hides ? 'not-allowed' : 'eye-slash'); return; }
      if (m.zone !== zone) { m.zone = zone; this.sign(zone.enter(m, e) ?? 'not-allowed'); }
      zone.over(m, e);
      return;
    }
    m.zone = null;
    const x = e.clientX - box.left;
    const back = !m.inside;
    if (back) {
      this.sign('arrows');
      // one from a list may have been hidden before
      if (m.kind === 'list') grid.showColumns(m.cols, true, 'uiColumnDragged');
    }
    // only now, as those that are back may have made the pinned sections wider
    const lane = this.laneAt(e);
    m.way = dx > 0 ? 1 : dx < 0 ? -1 : 0;
    if (back || lane !== m.lane) {
      m.inside = true;
      m.lane = lane;
      m.last = null;
      this.still(m);
      if (!grid.options.suppressMoveWhenColumnDragging) this.pin(m, lane);
      if (m.way !== 0) this.step(m, true);
      if (back) return;
    }
    if (m.way !== 0) {
      this.atEdge(m, x);
      this.step(m, false);
    }
  }

  private laneAt(e: PointerEvent): Lane {
    const { left, right } = this.view.widths;
    const box = this.view.scroller.getBoundingClientRect();
    const x = e.clientX - box.left;
    return x < left ? 'left' : x > box.width - right ? 'right' : null;
  }

  /** Where the pointer is in its section. */
  private place(m: Moving<T>): number {
    const { view } = this;
    const { left, width } = view.scroller.getBoundingClientRect();
    const x = m.event.clientX - left;
    if (m.lane === 'left') return x;
    return m.lane === 'right' ? x - (Math.min(width, view.scroller.clientWidth) - view.widths.right) : x - view.widths.left + view.scroller.scrollLeft;
  }

  private step(m: Moving<T>, enters: boolean): void {
    const free = (cols: Column<T>[]) => cols.filter((c) => !c.colDef.lockPinned || c.pinned === m.lane);
    if (this.grid.options.suppressMoveWhenColumnDragging) { this.highlight(m, free(m.part)); return; }
    const to = this.target(free(m.cols), m.way > 0, this.place(m), m.lane, !enters);
    if (!to) return;
    m.last = to;
    this.grid.moveColumns(to.cols, to.to, 'uiColumnMoved', false);
  }

  private pin(m: Moving<T>, lane: Lane): void {
    this.grid.pinColumns(m.cols.filter((c) => !c.colDef.lockPinned), lane, 'uiColumnDragged');
  }

  private atEdge(m: Moving<T>, x: number): void {
    const { view } = this;
    if (m.lane !== null) return;
    const edge: Lane = x < view.widths.left + EDGE ? 'left' : x > view.scroller.offsetWidth - view.widths.right - EDGE ? 'right' : null;
    m.near = edge;
    if (edge === null) { this.still(m); return; }
    if (m.timer !== 0) return;
    m.ticks = m.tries = 0;
    m.timer = setInterval(() => this.scroll(m), SCROLL_EVERY) as unknown as number;
  }

  private still(m: Moving<T>): void {
    clearInterval(m.timer);
    m.timer = m.tries = 0;
  }

  private scroll(m: Moving<T>): void {
    const { scroller } = this.view;
    const before = scroller.scrollLeft;
    const by = Math.min(10 + ++m.ticks * 5, SCROLL_MOST);
    scroller.scrollLeft += m.near === 'left' ? -by : by;
    if (scroller.scrollLeft !== before) { m.tries = 0; if (m.way !== 0) this.step(m, false); return; }
    if (++m.tries <= TRIES + 1 || this.grid.options.suppressMoveWhenColumnDragging || !m.cols.some((c) => !c.colDef.lockPinned)) return;
    // on from the very edge it gets pinned there
    this.pin(m, m.near);
    this.moveTo(m.event);
  }

  /** The place among all columns that a drag to `x` means, if it is one they may go to. */
  private target(from: Column<T>[], right: boolean, x: number, lane: Lane, oneWay: boolean): { cols: Column<T>[]; to: number } | null {
    const { grid, view } = this;
    const all = grid.ordered();
    const wanted = new Set(from.flatMap((c) => this.withGroup(c)));
    const cols = all.filter((c) => wanted.has(c));
    if (cols.length === 0 || grid.options.suppressMovableColumns || cols.some((c) => c.colDef.suppressMovable)) return null;
    const section = view[lane ?? 'centre'];
    const others = section.filter((c) => !wanted.has(c));
    const rest = all.filter((c) => !wanted.has(c));
    let at = 0;
    let room = x - (right ? total(section.filter((c) => wanted.has(c))) : 0);
    if (room > 0) {
      for (const c of others) { room -= c.width; if (room < 0) break; at++; }
      if (right) at++;
    }
    const first = at > 0 ? rest.indexOf(others[at - 1]) + 1 : Math.max(0, rest.indexOf(others[0]));
    const here = cols.every((c, i) => i === 0 || all[all.indexOf(cols[0]) + i] === c) ? all.indexOf(cols[0]) : null;
    // hidden columns leave several places that look the same
    const places = [first];
    if (right) for (let i = first + 1; i < all.length; i++) places.push(i);
    else {
      for (let i = first; i < all.length && (all[i].index < 0 || all[i].pinned !== lane); i++) places.push(i + 1);
      for (let i = first - 1; i >= 0; i--) places.push(i);
      places.sort((a, b) => b - a);
    }
    if (oneWay && here !== null && (right ? places[0] <= here : places[0] >= here)) return null;
    let best: { to: number; splits: number } | null = null;
    let looks: Column<T>[] | null = null;
    for (const to of places) {
      const next = moved(all, cols, to);
      if (!grid.mayOrder(next)) continue;
      const seen = next.filter((c) => c.index >= 0);
      if (looks === null) looks = seen;
      else if (seen.some((c, i) => c !== looks![i])) break;
      const splits = splitsOf(next);
      if (best === null || splits < best.splits) best = { to, splits };
    }
    return best === null || best.to > all.length - cols.length ? null : { cols, to: best.to };
  }

  /** A column that is all there is to see of its group takes that along. */
  private withGroup(c: Column<T>): Column<T>[] {
    let over: ColumnGroup<T> | null = null;
    for (let g = c.group; g !== null; g = g.parent) {
      if (this.view.groupRows[g.level]?.find((h) => h.columns.includes(c))?.columns.length !== 1) break;
      over = g;
    }
    if (over === null) return [c];
    return [c, ...over.getLeafColumns().filter((x) => x !== c && (over!.def.marryChildren || (!x.hide && x.index < 0 && x.pinned === c.pinned)))];
  }

  // ── moving only on being dropped ─────────────────────────────────────────────────────────────

  private highlight(m: Moving<T>, cols: Column<T>[]): void {
    const section = this.view[m.lane ?? 'centre'];
    const x = this.place(m);
    let i = section.findIndex((c) => x >= c.left && x <= c.left + c.width);
    if (i < 0) i = section.length - 1;
    else if (cols.includes(section[i])) { this.unmark(m); return; }
    if (i < 0) { this.unmark(m); return; }
    const c = section[i];
    const mark = x - c.left >= c.width / 2 ? { col: c, after: true } : i === 0 ? { col: c, after: false } : { col: section[i - 1], after: true };
    if (m.mark?.col === mark.col && m.mark.after === mark.after) return;
    m.mark = mark;
    this.view.headerChanged();
  }

  private unmark(m: Moving<T>): void {
    if (m.mark === null) return;
    m.mark = null;
    this.view.headerChanged();
  }

  private drop(m: Moving<T>): void {
    const { grid, view } = this;
    const { lane } = m;
    const cols = m.part.filter((c) => !c.colDef.lockPinned || c.pinned === lane);
    const pins = m.tries > TRIES || cols.some((c) => c.pinned !== lane);
    const edge = lane ?? m.near;
    if (pins) {
      this.pin({ ...m, cols }, edge);
      // what was under the mouse may have moved on
      if (lane === null && this.laneAt(m.event) !== null) m.mark = null;
    }
    const shown = cols.filter((c) => c.index >= 0);
    const [first] = shown;
    if (!first || (m.mark === null && !pins)) return;
    const { col, after } = m.mark ?? (edge === 'left' ? { col: first, after: true } : { col: shown[shown.length - 1], after: false });
    const right = first.index < col.index || (first.index === col.index && after === true);
    const shift = after ? (right ? 0 : 1) : right ? -1 : 0;
    if (col.index + shift === first.index) return;
    const next = view.columns[col.index + shift];
    const to = next && this.target(cols, right, next.left + 20, lane, false);
    if (to) grid.moveColumns(to.cols, to.to, 'uiColumnMoved', true);
  }

  // ── by key ───────────────────────────────────────────────────────────────────────────────────

  moveByKey(head: Head<T>, way: 'left' | 'right'): void {
    const cols = head.column ? [head.column] : head.group!.columns;
    const { left, pinned } = cols[0];
    const to = this.target(cols, way === 'right', way === 'left' ? left - 20 : left + total(cols) + 20, pinned, true);
    if (!to) return;
    this.grid.moveColumns(to.cols, to.to, 'uiColumnMoved', true);
    this.view.showColumn(cols[way === 'left' ? 0 : cols.length - 1]);
  }
}

/**
 * How far an order breaks groups up: neighbours that share fewer of them cost more. Every column counts
 * as equally deep, those outside groups too.
 */
function splitsOf<T>(cols: Column<T>[]): number {
  const over = (c: Column<T> | undefined) => { const out: ColumnGroup<T>[] = []; for (let g = c?.group ?? null; g !== null; g = g.parent) out.push(g); return out; };
  let shared = 0;
  let a = over(cols[0]);
  for (const c of cols.slice(1)) {
    const b = over(c);
    for (const g of b) if (a.includes(g)) shared++;
    a = b;
  }
  return -shared;
}
