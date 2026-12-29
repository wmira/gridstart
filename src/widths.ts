import type { Column } from './columns';
import type { Grid } from './grid';
import type { ColumnGroup, HeaderGroup } from './groups';
import type { AutoSizeColumnsParams, SizeColumnsToFitParams } from './types';
import type { Head } from './view';
import { warnOnce } from './warn';

/** How much room pinned columns leave the others at least. */
export const MIN_CENTRE = 50;

export const total = (cols: Column<any>[]): number => cols.reduce((w, c) => w + c.width, 0);
const between = (x: number, min: number, max: number) => Math.min(Math.max(x, min), max);

/** Shares the space that columns without a flex leave among those that have one, from the column at `from` on. Returns these. */
export function flexColumns<T>(cols: Column<T>[], space: number, from: number): Column<T>[] {
  const items = cols.slice(from).filter((c) => (c.flex ?? 0) > 0);
  if (items.length === 0 || space === 0) return [];
  const open = new Set(items);
  let left = space - total(cols.filter((c) => !open.has(c)));
  let flex = items.reduce((f, c) => f + c.flex!, 0);
  while (open.size > 0) {
    const fill = Math.round(flex < 1 ? left * flex : left);
    // rounding goes by where columns end, so that errors do not add up
    let at = 0;
    let end = 0;
    const wanted = new Map<Column<T>, number>();
    let last: Column<T> | null = null;
    for (const c of open) {
      end += fill * (c.flex! / flex);
      const w = Math.round(end - at);
      wanted.set(c, w);
      at += w;
      last = c;
    }
    wanted.set(last!, wanted.get(last!)! + fill - at);
    // columns that hit a limit keep it, and the rest share again
    let off = 0;
    for (const [c, w] of wanted) off += c.clamp(w) - w;
    for (const [c, w] of wanted) {
      const width = c.clamp(w);
      if (off !== 0 && (off > 0 ? width <= w : width >= w)) continue;
      c.width = width;
      left -= width;
      flex -= c.flex!;
      open.delete(c);
    }
  }
  return items;
}

// ── measuring ──────────────────────────────────────────────────────────────────────────────────

/** How wide each list of cells and headers would be if nothing held them, all measured in one go. */
function measure<T>(grid: Grid<T>, lists: HTMLElement[][]): number[] {
  const { scroller } = grid.view;
  const pad = grid.options.autoSizePadding ?? 20;
  const forms = lists.map((els) => {
    const form = document.createElement('form');
    form.style.position = 'fixed';
    for (const el of els) {
      const copy = el.cloneNode(true) as HTMLElement;
      Object.assign(copy.style, { width: '', position: 'static', left: '', right: '' });
      copy.removeAttribute('id');
      // the line after a group is drawn within its columns
      if (copy.matches('.ag-header-group-cell')) copy.style.borderInlineWidth = '0';
      const row = document.createElement('div');
      const own = el.closest('.ag-row,.ag-header-row');
      row.className = `${own?.className ?? ''}${own?.classList.contains('ag-header-row') ? ' ag-header' : ''}`;
      row.style.cssText = 'position:static;display:block;width:auto;height:auto;min-width:0;min-height:0;contain:none;transform:none';
      row.append(copy);
      form.append(row);
    }
    return form;
  });
  scroller.append(...forms);
  const widths = forms.map((f) => f.offsetWidth + pad);
  for (const f of forms) f.remove();
  return widths;
}

/** Makes columns as wide as what is drawn of them needs, and wider still for the names of their groups. */
export function autoSize<T>(grid: Grid<T>, cols: Column<T>[], params: AutoSizeColumnsParams, source = 'api', stopAt: ColumnGroup<T> | null = null): void {
  const { view, options } = grid;
  const { skipHeader = options.skipHeaderOnAutoSize === true, defaultMinWidth, defaultMaxWidth, columnLimits = [] } = params;
  const skipGroups = params.skipHeaderGroups ?? skipHeader;
  // by hand they stop where the columns between them would get too narrow
  const limited = source === 'uiColumnResized';
  const sized = new Set<Column<T>>();
  let reflexed: Column<T>[] = [];
  view.paint();
  // narrower columns bring others into view, which can be measured then
  for (;;) {
    const batch = cols.filter((c) => !sized.has(c) && !c.colDef.suppressAutoSize && c !== grid.selectionColumn).flatMap((c) => {
      const head = view.heads.find((h) => h.column === c);
      return head ? [{ c, els: [...view.cellsOf(c), ...(skipHeader ? [] : [head.el])] }] : [];
    });
    if (batch.length === 0) break;
    const widths = measure(grid, batch.map((b) => b.els)).map((w, i) => {
      const own = columnLimits.find((l) => l.colId === batch[i].c.colId);
      const min = own?.minWidth ?? defaultMinWidth ?? batch[i].c.getMinWidth();
      const max = own?.maxWidth ?? defaultMaxWidth ?? batch[i].c.getMaxWidth();
      return batch[i].c.clamp(Math.min(Math.max(w, min), max));
    });
    const before = batch.map(({ c }) => c.width);
    const grown: number[] = [];
    batch.forEach(({ c }, i) => {
      sized.add(c);
      if (limited && c.pinned !== null && widths[i] > c.width) grown.push(i);
      else c.resize(widths[i]);
    });
    let room = grown.length === 0 ? 0 : pinnedRoom(grid);
    for (const i of grown) {
      const { c } = batch[i];
      const more = Math.min(widths[i] - c.width, room);
      c.resize(c.width + more);
      room -= more;
    }
    if (batch.every(({ c }, i) => c.width === before[i])) continue;
    grid.relayout([]);
    ({ reflexed } = view);
    view.paint();
  }
  for (const c of reflexed) sized.add(c);
  if (!skipGroups) for (const g of groupsOver(grid, cols, stopAt)) growToName(grid, g, source);
  if (params.scaleUpToFitGridWidth) {
    const free = cols.filter((c) => !c.colDef.suppressAutoSize && (c.index < 0 || c.pinned === null));
    fit(grid, view.width, { defaultMinWidth, defaultMaxWidth, columnLimits: columnLimits.map(({ colId, ...l }) => ({ key: colId, ...l })) }, null, free, true);
  }
  // pinned ones may leave no room for the others now
  if (!limited) grid.narrowPinned();
  // told of after what the page does next, as measuring may take a while in AG Grid
  if (sized.size > 0) queueMicrotask(() => grid.emit('columnResized', { columns: [...sized], column: sized.size === 1 ? [...sized][0] : null, flexColumns: null, finished: true, source: 'autosizeColumns' }));
}

/** The headers of the groups some columns are in, innermost first. */
function groupsOver<T>(grid: Grid<T>, cols: Column<T>[], stopAt: ColumnGroup<T> | null): HeaderGroup<T>[] {
  const out = new Set<HeaderGroup<T>>();
  for (const c of cols) for (let g = c.group; g !== null && g !== stopAt; g = g.parent) {
    const header = grid.view.groupRows[g.level]?.find((h) => h.columns.includes(c));
    if (header) out.add(header);
  }
  return [...out];
}

/** Makes a group's columns wide enough for its name. */
export function growToName<T>(grid: Grid<T>, group: HeaderGroup<T>, source: string): void {
  const head = grid.view.heads.find((h) => h.group?.group === group.group && h.group.part === group.part);
  if (!head) return;
  const now = total(head.group!.columns);
  let more = measure(grid, [[head.el]])[0] - now;
  if (source === 'uiColumnResized' && group.columns[0].pinned !== null) more = Math.min(more, pinnedRoom(grid));
  const size = more > 0 ? sizing(grid, head, false) : null;
  size?.to(size.width + more, true, source, true);
}

// ── fitting them all in ────────────────────────────────────────────────────────────────────────

/** Spreads the columns over a width, from the widths in their definitions. No `source` keeps it quiet. */
export function fit<T>(grid: Grid<T>, width: number, params: SizeColumnsToFitParams, source: string | null, only: Column<T>[] | null = null, upOnly = false): void {
  const all = grid.displayedColumns;
  if (width <= 0 || all.length === 0) return;
  const now = total(all);
  const { defaultMinWidth, defaultMaxWidth, columnLimits = [] } = params;
  const limits = new Map(columnLimits.map((l) => [typeof l.key === 'string' ? l.key : l.key.getColId(), l]));
  const min = (c: Column<T>) => limits.get(c.colId)?.minWidth ?? defaultMinWidth;
  const max = (c: Column<T>) => limits.get(c.colId)?.maxWidth ?? defaultMaxWidth;
  if (upOnly && now > width) return;
  if (now === width && all.every((c) => c.colDef.suppressSizeToFit || (c.width >= (min(c) ?? -Infinity) && c.width <= (max(c) ?? Infinity)))) return;
  let spread = all.filter((c) => !c.colDef.suppressSizeToFit && (only === null || only.includes(c)));
  const told = spread;
  const before = new Map(spread.map((c) => [c, c.width]));
  for (const c of spread) {
    const own = c.clamp(c.colDef.width ?? c.colDef.initialWidth ?? 200);
    c.resize(own);
    c.resize(c.clamp(between(own, min(c) ?? -Infinity, max(c) ?? Infinity)));
  }
  for (let done = false; !done; ) {
    done = true;
    const free = width - total(all.filter((c) => !spread.includes(c)));
    if (free <= 0) {
      for (const c of spread) c.resize(c.clamp(min(c) ?? c.getMinWidth()));
      break;
    }
    const scale = free / total(spread);
    let rest = free;
    const next = spread.slice();
    for (let i = spread.length - 1; i >= 0; i--) {
      const c = spread[i];
      const low = Math.max(min(c) ?? (upOnly ? before.get(c)! : -Infinity), c.getMinWidth());
      const high = Math.min(max(c) ?? Infinity, c.getMaxWidth());
      let w = Math.round(c.width * scale);
      if (w < low || w > high) {
        // held at its limit, and the others try again without it
        w = w < low ? low : high;
        next.splice(next.indexOf(c), 1);
        done = false;
      } else if (i === 0) w = rest;
      c.resize(c.clamp(w));
      rest -= c.width;
    }
    spread = next;
  }
  // columns with a flex do not fill up what this leaves
  grid.relayout('held');
  if (source !== null) grid.emit('columnResized', { columns: told, column: told.length === 1 ? told[0] : null, flexColumns: null, finished: true, source });
}

/** The same for the width of the grid, which may not have one yet. */
export function fitGrid<T>(grid: Grid<T>, params: SizeColumnsToFitParams = {}, waits = [0, 100, 500]): void {
  if (grid.destroyed) return;
  const { view } = grid;
  let { width } = view;
  if (width > 0 && grid.arranged().centre.length === 0) width = Math.max(width - MIN_CENTRE, 0);
  if (width > 0) fit(grid, width, params, 'sizeColumnsToFit');
  else if (waits.length > 0) setTimeout(() => fitGrid(grid, params, waits.slice(1)), waits[0]);
  else warnOnce('sizeColumnsToFit was called on a grid without a width, for instance because it is hidden');
}

// ── making one wider or narrower ───────────────────────────────────────────────────────────────

/** How much wider pinned columns can get before those between them have too little room. */
export function pinnedRoom<T>(grid: Grid<T>, freed = 0): number {
  const { left, right } = grid.arranged();
  return Math.max(grid.view.width - MIN_CENTRE - total(left) - total(right) + freed, 0);
}

/** Columns that get wider and narrower together: one, or those of a group. */
interface Run<T> { cols: Column<T>[]; start: number[]; width: number; min: number; max: number }
function runOf<T>(cols: Column<T>[]): Run<T> {
  const sum = (f: (c: Column<T>) => number) => cols.reduce((n, c) => n + f(c), 0);
  return { cols, start: cols.map((c) => c.width), width: total(cols), min: sum((c) => Math.min(c.getMinWidth(), c.getMaxWidth())), max: sum((c) => c.getMaxWidth()) };
}

/** Shares a width out in proportion to what the columns had. Those that hit a limit keep it, and the rest share again. */
function share<T>({ cols, start }: Run<T>, width: number): number[] {
  const out = cols.map(() => 0);
  let open = cols.map((_, i) => i);
  let left = width;
  while (open.length > 0) {
    const parts = open.reduce((n, i) => n + start[i], 0);
    let rest = left;
    let off = 0;
    const held = open.map((i, k) => {
      const w = k === open.length - 1 ? rest : Math.round(parts > 0 ? (start[i] * left) / parts : left / open.length);
      rest -= w;
      out[i] = cols[i].clamp(w);
      off += out[i] - w;
      return out[i] - w;
    });
    if (off === 0) break;
    open = open.filter((i, k) => {
      if (off > 0 ? held[k] <= 0 : held[k] >= 0) return true;
      left -= out[i];
      return false;
    });
  }
  return out;
}

export interface Sizing {
  /** What it measured at the start. */
  width: number;
  /** Which way a drag to the right goes. */
  sign: 1 | -1;
  /** Brings it to a width, or as near as the limits allow. */
  to(width: number, finished: boolean, source?: string, reflexAll?: boolean): void;
  /** The same for a change of its width by hand, which also leaves the columns between the pinned ones some room. */
  by(change: number, finished: boolean): void;
}

/** Starts to change the width of a column or group, at the cost of the one after it if `take` says so. */
export function sizing<T>(grid: Grid<T>, head: Head<T>, take: boolean): Sizing | null {
  const { view } = grid;
  const own = head.column ? [head.column] : head.group!.columns.filter((c) => c.isResizable());
  if (own.length === 0) return null;
  const last = head.column ?? head.group!.columns[head.group!.columns.length - 1];
  const after = take ? view.columns[last.index + 1] : undefined;
  let next = after === undefined ? [] : [after];
  // next to a group comes what is at the same level: a group, or columns that are all their group has
  if (after && head.group) {
    const over = after.group;
    const level = over !== null && over.level < head.level && over.children.every((c) => c.isColumn) ? over.level : head.level;
    next = view.groupRows[level]?.find((h) => h.columns.includes(after))?.columns ?? next;
  }
  next = next.filter((c) => c.isResizable());
  const a = runOf(own);
  const b = next.length > 0 ? runOf(next) : null;
  const all = b ? a.width + b.width : 0;
  const { pinned } = last;
  const nextPinned = b !== null && b.cols[0].pinned !== null;
  const to: Sizing['to'] = (width, finished, source = 'uiColumnResized', reflexAll = false) => {
    const max = b ? Math.min(a.max, all - b.min) : a.max;
    const min = b ? Math.max(a.min, all - b.max) : a.min;
    const w = between(width, min, max);
    if (min > max) {
      if (finished) grid.resizeColumns(own.map((col) => ({ col, width: col.width })), source, true);
      return;
    }
    const widths = [...share(a, w).map((x, i) => ({ col: own[i], width: x })), ...(b ? share(b, all - w).map((x, i) => ({ col: b.cols[i], width: x })) : [])];
    grid.resizeColumns(widths, source, finished, reflexAll);
  };
  return {
    width: a.width, sign: pinned === 'right' ? -1 : 1, to,
    by(change, finished) {
      const grown = total(own) - a.width;
      let by = change;
      if (pinned === null) { if (change < 0 && nextPinned) by = Math.max(change, -pinnedRoom(grid, -grown)); }
      else if (change > 0 && !nextPinned) by = Math.min(change, pinnedRoom(grid, grown));
      to(a.width + by, finished);
    },
  };
}

/** Whether a resize is at the cost of the next column: with Shift, or without if that is the default. */
export const takesNext = (grid: Grid<any>, shift: boolean): boolean => shift !== (grid.options.colResizeDefault === 'shift');

/** Widths asked for in code: all of them, or none when one is outside its column's limits. */
export function setWidths<T>(grid: Grid<T>, wanted: { col: Column<T>; width: number }[], finished: boolean, source: string): void {
  let widths = wanted;
  if (takesNext(grid, false)) {
    // the column after each run of named ones makes up for them
    const named = new Map(wanted.map(({ col, width }) => [col, width]));
    const { displayedColumns: all } = grid;
    widths = [];
    for (const col of named.keys()) {
      if (named.has(all[col.index - 1])) continue;
      let change = 0;
      let at: Column<T> | undefined = col;
      for (; at !== undefined && named.has(at); at = at.index < 0 ? undefined : all[at.index + 1]) {
        widths.push({ col: at, width: named.get(at)! });
        change += named.get(at)! - at.width;
      }
      if (at?.isResizable()) widths.push({ col: at, width: at.width - change });
    }
  }
  if (widths.every(({ col, width }) => col.clamp(width) === width)) { grid.resizeColumns(widths, source, finished); return; }
  if (finished) grid.emit('columnResized', { columns: widths.map((w) => w.col), column: widths.length === 1 ? widths[0].col : null, flexColumns: [], finished, source });
}
