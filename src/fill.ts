import type { Column } from './columns';
import type { Grid } from './grid';
import type { RowNode } from './node';
import { BOTTOM, LEFT, RIGHT, TOP, type Block, type Marks, type Range, type Ranges } from './ranges';
import type { FillHandleOptions, FillOperationParams } from './types';
import { div, type View } from './view';

type Way = 'up' | 'down' | 'left' | 'right';
/** What a drag of the fill handle has come to: cells to fill, or cells at the end of the range to clear. */
interface Plan { way: Way; clear: boolean; cells: Block; result: Block }

/** Said by a callback in place of a value. */
const SKIP = Symbol('skip');
const USUAL = Symbol('usual');

const numeric = (v: any): boolean => Number.isFinite(v) || (typeof v === 'string' && /^\s*[+-]?\d+(\.\d+)?\s*$/.test(v));
const places = (v: any): number => { const [, s = '', e = '0'] = /^-?\d*\.?(\d*)(?:e([+-]?\d+))?$/i.exec(String(v)) ?? []; return Math.max(0, s.length - Number(e)); };

/** The next value on the straight line that fits the ones so far best, with as many decimals as they have. */
function trend(values: number[]): number {
  const n = values.length;
  const mx = (n - 1) / 2;
  const my = values.reduce((s, v) => s + v, 0) / n;
  let up = 0;
  let down = 0;
  values.forEach((v, x) => { up += (x - mx) * (v - my); down += (x - mx) ** 2; });
  const next = my + (n - mx) * (up / down);
  return Number(next.toFixed(Math.min(20, Math.max(...values.map(places)))));
}

/** The little square at the end of the selected range, which stretches the range or fills cells from it. */
export class Handle<T = any> {
  private el = div('ag-fill-handle', 'presentation');
  private in: HTMLElement | null = null;

  constructor(private grid: Grid<T>, private view: View<T>, private ranges: Ranges<T>) {
    this.el.addEventListener('mousedown', (e) => this.down(e));
    this.el.addEventListener('click', (e) => e.stopPropagation());
    this.el.addEventListener('dblclick', (e) => { e.stopPropagation(); this.toTheEnd(e); });
  }

  /** Puts it into the last cell of the only range there is. Called after drawing, which may have taken it out of there. */
  place(): void {
    const cell = this.home();
    if (cell !== this.in) {
      this.in?.classList.remove('ag-cell-range-handle');
      cell?.classList.add('ag-cell-range-handle');
      this.in = cell;
      if (cell === null) this.el.remove();
    }
    if (cell !== null && this.el.parentNode !== cell) cell.append(this.el);
  }

  private home(): HTMLElement | null {
    const { ranges } = this;
    if (ranges.list.length !== 1 || !ranges.on) return null;
    const { handle } = ranges.rules;
    const [r] = ranges.list;
    if (!handle || !r.start || !r.end) return null;
    const last = r.columns.reduce((a, b) => (a.index > b.index ? a : b));
    if (Math.max(...r.columns.map((c) => c.index)) - Math.min(...r.columns.map((c) => c.index)) >= r.columns.length) return null;
    if (handle.mode === 'fill' && last.colDef.suppressFillHandle) return null;
    const { body } = ranges.counts;
    if ([r.start, r.end].some((p) => p.rowPinned === null && p.rowIndex >= body)) return null;
    const { rowIndex, rowPinned } = ranges.placeOf(ranges.span(r)[1]);
    this.el.className = handle.mode === 'fill' ? 'ag-fill-handle' : 'ag-range-handle';
    const cell = this.view.rowAt(rowIndex, rowPinned)?.cells.find((c) => c.col === last);
    // there is an editor where it would be
    return cell && !cell.edit ? cell.el : null;
  }

  private get from(): Block | null {
    const [r] = this.ranges.list;
    if (!r) return null;
    const [top, bottom] = this.ranges.span(r);
    const at = r.columns.map((c) => c.index);
    return { top, bottom, left: Math.min(...at), right: Math.max(...at) };
  }

  private down(e: MouseEvent): void {
    if (e.button !== 0) return;
    // the focus stays where it is
    e.preventDefault();
    e.stopPropagation();
    const { ranges } = this;
    const { handle } = ranges.rules;
    const from = this.from;
    if (!handle || !from) return;
    this.view.focus.take();
    if (handle.mode !== 'fill') {
      let at = `${from.bottom} ${from.right}`;
      ranges.drag(e, 1, {
        move: (to) => {
          const n = ranges.numberOf(to);
          const c = to.column.index;
          if (at === `${n} ${c}`) return;
          at = `${n} ${c}`;
          ranges.origin = null;
          ranges.set([ranges.block({ top: Math.min(from.top, n), bottom: Math.max(from.top, n), left: Math.min(from.left, c), right: Math.max(from.left, c) })], true, true);
        },
        end: () => {},
      });
      return;
    }
    let plan: Plan | null = null;
    ranges.drag(e, 1, {
      move: (to, _first, m) => {
        plan = this.plan(handle, from, ranges.numberOf(to), to.column.index, m.clientX - e.clientX, m.clientY - e.clientY);
        this.mark(plan);
      },
      end: (_moved, m) => {
        this.mark(null);
        if (plan !== null && m !== null) this.fill(handle, plan, m, true);
      },
    });
  }

  private plan({ direction = 'xy' }: FillHandleOptions<T>, from: Block, n: number, c: number, dx: number, dy: number): Plan | null {
    const across = direction === 'x' || (direction !== 'y' && Math.abs(dx) > Math.abs(dy));
    const [a, b, to] = across ? [from.left, from.right, c] : [from.top, from.bottom, n];
    if (to === b) return null;
    const part = (lo: number, hi: number): Block => (across ? { ...from, left: lo, right: hi } : { ...from, top: lo, bottom: hi });
    const way: Way = to < a ? (across ? 'left' : 'up') : across ? 'right' : 'down';
    if (to > b) return { way, clear: false, cells: part(b + 1, to), result: part(a, to) };
    if (to < a) return { way, clear: false, cells: part(to, a - 1), result: part(to, b) };
    return { way, clear: true, cells: part(to + 1, b), result: part(a, to) };
  }

  private mark(plan: Plan | null): void {
    const { ranges } = this;
    const next: Marks | null = plan === null ? null : plan.clear
      ? { block: plan.result, sides: plan.way === 'right' ? RIGHT : BOTTOM }
      : { block: plan.cells, sides: { up: TOP | LEFT | RIGHT, down: BOTTOM | LEFT | RIGHT, left: TOP | BOTTOM | LEFT, right: TOP | BOTTOM | RIGHT }[plan.way] };
    if (JSON.stringify(next) === JSON.stringify(ranges.marks)) return;
    ranges.marks = next;
    ranges.version++;
    this.view.schedule();
  }

  /** A double click fills as far as there are rows, or columns when it only goes sideways. */
  private toTheEnd(e: MouseEvent): void {
    const { handle } = this.ranges.rules;
    const from = this.from;
    if (handle?.mode !== 'fill' || !from) return;
    const across = handle.direction === 'x';
    const end = across ? this.view.columns.length - 1 : this.ranges.counts.top + this.ranges.counts.body - 1;
    if ((across ? from.right : from.bottom) >= end) return;
    this.fill(handle, { way: across ? 'right' : 'down', clear: false, cells: across ? { ...from, left: from.right + 1, right: end } : { ...from, top: from.bottom + 1, bottom: end }, result: across ? { ...from, right: end } : { ...from, bottom: end } }, e, false);
  }

  private fill(handle: FillHandleOptions<T>, plan: Plan, e: MouseEvent, select: boolean): void {
    const { grid, ranges, view } = this;
    const initial = this.from!;
    const published = (b: Block) => { const { start, end, columns, from }: Range<T> = ranges.block(b); return { startRow: start, endRow: end, columns, startColumn: from }; };
    const [initialRange] = ranges.published();
    grid.emit('fillStart');
    const { cells } = plan;
    const cols = view.columns.slice(cells.left, cells.right + 1);
    const rows = ranges.rows(cells.top, cells.bottom);
    if (plan.clear) {
      if (!handle.suppressClearOnFillReduction) for (const node of rows) for (const c of cols) {
        // out of a batch go the values that were filled in
        if (view.editing.batch) view.editing.forget(node, c);
        else if (c.isCellEditable(node)) grid.editCell(node, c, c.emptied(node), 'rangeSvc');
      }
    } else {
      const sources = ranges.rows(initial.top, initial.bottom);
      const from = view.columns.slice(initial.left, initial.right + 1);
      const back = plan.way === 'up' || plan.way === 'left';
      const along = <X>(xs: X[]): X[] => (back ? xs.slice().reverse() : xs);
      if (plan.way === 'up' || plan.way === 'down') for (const c of from) this.line(handle, plan.way, e, along(sources).map((node) => ({ node, c })), along(rows).map((node) => ({ node, c })));
      else sources.forEach((node) => this.line(handle, plan.way, e, along(from).map((c) => ({ node, c })), along(cols).map((c) => ({ node, c }))));
    }
    if (select) ranges.origin = null;
    if (select) ranges.set([ranges.block(plan.result)], false, true);
    grid.emit('fillEnd', { initialRange, finalRange: published(plan.result) });
  }

  /** Goes on with the values of one row or column. */
  private line(handle: FillHandleOptions<T>, direction: Way, event: MouseEvent, from: { node: RowNode<T>; c: Column<T> }[], to: { node: RowNode<T>; c: Column<T> }[]): void {
    const { grid } = this;
    const { api, options: { context, fillOperation } } = grid;
    const plain = (v: any) => (typeof v === 'object' && v !== null && typeof v.toNumber === 'function' ? v.toNumber() : v);
    const initialValues = from.map(({ node, c }) => this.view.editing.shown(node, c));
    const initialNonAggregatedValues = from.map(({ node, c }) => (node.group ? undefined : c.dataValue(node)));
    const initialFormattedValues = from.map(({ node, c }, i) => (c.formats && c.colDef.useValueFormatterForExport !== false && typeof plain(initialValues[i]) !== 'number' ? c.format(initialValues[i], node) : null));
    // what there is to go on from: the cells of the range, and then those that were filled in
    const cells: { root: number; value: any }[] = initialValues.map((v, i) => ({ root: i, value: plain(v) }));
    const values: any[] = cells.map((s) => s.value);
    const usual = (i: number): { root: number; value: any } => {
      if (values.every(numeric)) {
        if (from.length === 1 && event.altKey) return { root: -1, value: Number(values[values.length - 1]) + (direction === 'up' || direction === 'left' ? -1 : 1) };
        if (values.length === 1) return { root: 0, value: Number(values[0]) };
        if (!event.altKey) return { root: -1, value: trend(values.map(Number)) };
      }
      return cells[i % cells.length];
    };
    let i = 0;
    for (const { node, c } of to) {
      // most totals are nothing to write to, and the row does not count
      if (node.group && !c.isCellEditable(node)) continue;
      const index = i++;
      let said: any = USUAL;
      const ask = handle.setFillValue;
      if (ask) {
        const currentCellValue = c.held(node);
        const params: FillOperationParams<T> = {
          api, context, event, values: values.slice(), initialValues, initialNonAggregatedValues, initialFormattedValues, currentIndex: index, currentCellValue, direction, column: c, rowNode: node,
          skipCell: () => SKIP, useDefault: () => USUAL, useValue: (v) => v,
        };
        said = ask(params);
        if (said === SKIP || (said !== USUAL && said === currentCellValue)) continue;
        if (said === false && ask === fillOperation) said = USUAL;
      }
      const { root, value: raw } = said === USUAL ? usual(index) : { root: -1, value: said };
      // like a paste, of what the cell that the pattern goes back to shows or else of the value itself
      const text = initialFormattedValues[root] ?? raw;
      const { valueParser, useValueParserForImport } = c.colDef;
      const typed = c.dataType !== null || valueParser !== undefined;
      const value = (useValueParserForImport === false ? text : c.parse(node, typeof text === 'number' && typed ? String(text) : text)) ?? null;
      if (c.isCellEditable(node)) grid.editCell(node, c, value, 'rangeSvc');
      values.push(value);
      cells.push({ root, value });
    }
  }
}
