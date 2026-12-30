/**
 * The incremental grid core: which rows show, in what order, in which groups, with what totals.
 * It knows rows as small integers and reads their values through accessors, only for the columns
 * that sort, group or total. Nothing here touches the DOM.
 *
 * Index: a blocked sorted list of the rows that pass the filter, ordered by (leaf group, key, sort
 * chain, source order). A changed row costs two binary searches and two short memmoves. Rows are
 * always looked up under the values they were filed with, never under their current ones.
 *
 * Groups: a tree whose nodes keep a row count, running totals and the number of lines they show. A
 * node's number is always higher than its parent's, and siblings are created in first-seen order.
 *
 * Pivoting: rows are filed by cell, where a leaf group meets a path of pivot keys, instead of by leaf
 * group. A cell links to the one with a key less and to the same one a group up, so a changed value
 * follows the links and adds itself to each total it is part of, without looking anything up.
 */

/** Rows per index block, and how full a rebuild packs them. */
const B = 512;
const FILL = 256;
/** How many rows a block starts out with, which leaves some room for more. */
const PACKED = 448;
const MERGE_BELOW = 64;

const STAY = 1;
const MOVE = 2;

export type Compare = (a: any, b: any, rowA: number, rowB: number) => number;

export interface SortSpec {
  value(row: number): any;
  dir: 1 | -1;
  /** Custom order, ascending. For groups the rows are -1. */
  compare: Compare | null;
  /** Which total orders group rows, or -1. */
  agg: number;
  /** The pivot column that total is in, or -1 for all of the group. */
  column?: number;
  /** Reads what orders a group row, where that is not one of the engine's own totals. */
  total?(node: number): any;
  /** Group levels whose own key this sorts. */
  levels: number[];
  /** What a group in a tree has there itself. */
  own?(node: number): any;
}

/** Totals a group from its rows' values in source order, or from its child groups' totals; in one pivot column, or -1. */
export type AggFunc = (values: any[], node: number, children: number[], column: any) => any;

export interface AggSpec {
  kind: 'sum' | 'avg' | 'min' | 'max' | 'count' | AggFunc;
  value(row: number): any;
}

export interface GroupSpec {
  value(row: number): any;
  key(value: any, row: number): string;
}

/** Where a row is in a tree, or what others are in without being a row. */
export interface TreePlace {
  /** No other place has or had it. */
  readonly name: string;
  readonly key: string;
  /** Null for the root, which is no place itself. */
  readonly parent: TreePlace | null;
  /** Whether anything is in it. A row there is the head of a group then. */
  readonly filled: boolean;
  /** Its place in source order. */
  readonly rank: number;
}
/** Groups made by the rows themselves, as deep as these like. */
export interface TreeSpec {
  /** Null for a row that is not to be seen. */
  at(row: number): TreePlace | null;
  /** Places that got another rank since the last flush. */
  readonly moved: ReadonlySet<TreePlace>;
}

/** What is shown of groups besides their rows and headers. */
export interface GroupLayout {
  /** Where a group has its total row: 1 first, 2 last, 0 nowhere. The root's is the grand total. */
  foot(node: number): number;
  /** Open groups have no header of their own. */
  hideOpen: boolean;
  /** Which groups give way to their only child: 0 none, 1 any, 2 only the lowest ones. */
  solo: number;
  /** Rows without a key skip that level instead of making a group. */
  loose: boolean;
  /** Whether to total up all rows as well, which pivot mode does in any case. */
  root: boolean;
  /** The grand total shows without rows too. */
  always: boolean;
  /** The order of groups that nothing sorts, in place of the one they came in. */
  order: ((a: number, b: number) => number) | null;
  /** Whether a group keeps its header whatever `hideOpen` and `solo` say. */
  keeps?: ((node: number) => boolean) | null;
}
export const PLAIN: GroupLayout = { foot: () => 0, hideOpen: false, solo: 0, loose: false, root: false, always: false, order: null };

/** The line of a group's total row is this less the group's number. */
const FOOT = -(2 ** 30);
export const isFoot = (line: number): boolean => line <= FOOT;
/** The line of the detail below a row, which the engine knows nothing of, is this more than the row's. */
const DETAIL = 2 ** 30;
export const isDetail = (line: number): boolean => line >= DETAIL;
export const detailOf = (row: number): number => row + DETAIL;
export const footOf = (node: number): number => FOOT - node;
/** The group that a header or total line is of. */
export const nodeOf = (line: number): number => (line <= FOOT ? FOOT : -1) - line;

/** `keys` is empty as long as there are none. */
interface Block { rows: Int32Array; keys: Float64Array; n: number }
const NONE = new Float64Array(0);

/** Ascending; missing values first. */
export function compareValues(a: any, b: any): number {
  if (a === b) return 0;
  if (a == null) return b == null ? 0 : -1;
  if (b == null) return 1;
  if (typeof a === 'object' && typeof a.toNumber === 'function') a = a.toNumber();
  if (typeof b === 'object' && typeof b.toNumber === 'function') b = b.toNumber();
  return a < b ? -1 : a > b ? 1 : 0;
}

/** A number that never disagrees with `compareValues`; equal keys still need it. */
function keyOf(v: any): number {
  switch (typeof v) {
    case 'number': return Number.isNaN(v) ? -Infinity : v;
    case 'string': return ((v.charCodeAt(0) || 0) * 65536 + (v.charCodeAt(1) || 0)) * 65536 + (v.charCodeAt(2) || 0);
    case 'boolean': return v ? 1 : 0;
    case 'bigint': return Number(v);
  }
  if (v == null) return -Infinity;
  if (v instanceof Date) { const t = v.getTime(); return Number.isNaN(t) ? -Infinity : t; }
  return 0;
}

const grown = <T extends Uint8Array | Uint16Array | Uint32Array | Int32Array | Float64Array>(old: T, len: number): T => {
  const xs = new (old.constructor as new (len: number) => T)(len);
  xs.set(old as any);
  return xs;
};
/** Stands for a value that is NaN itself, where NaN stands for no value. Sums and averages with one in them are NaN, extremes pass over it. */
const BAD = -Number.MAX_VALUE;
const toNum = (v: any): number => (typeof v === 'number' ? (v === v ? v : BAD) : v instanceof Date ? v.getTime() : typeof v === 'bigint' ? Number(v) : NaN);

/** Running totals for things numbered from 0: how many rows each has, and a value per aggregate. */
class Totals {
  size = new Uint32Array(0);
  /** Totals to read again, as number * aggregates + aggregate. */
  readonly rescan: number[] = [];
  private aggs: AggSpec[] = [];
  private cap = 0;
  /** Per total: sum or extreme, the sum's lost low-order bits, and how many values are in it. */
  private acc = new Float64Array(0);
  private low = new Float64Array(0);
  private cnt = new Uint32Array(0);
  private flag = new Uint8Array(0);
  private custom: any[] = [];

  /** Other aggregates; everything has to be cleared afterwards. */
  setAggs(aggs: AggSpec[]): void { this.aggs = aggs; this.fit(this.cap); }

  fit(cap: number): void {
    const n = cap * this.aggs.length;
    this.cap = cap;
    if (this.size.length < cap) this.size = grown(this.size, cap);
    if (this.acc.length >= n) return;
    this.acc = grown(this.acc, n);
    this.low = grown(this.low, n);
    this.cnt = grown(this.cnt, n);
    this.flag = grown(this.flag, n);
  }

  clear(id: number): void {
    this.size[id] = 0;
    for (let a = 0; a < this.aggs.length; a++) {
      this.clearAgg(id, a);
      this.flag[id * this.aggs.length + a] = 0;
    }
  }

  clearAgg(id: number, a: number): void {
    const at = id * this.aggs.length + a;
    const { kind } = this.aggs[a];
    this.acc[at] = kind === 'min' ? Infinity : kind === 'max' ? -Infinity : 0;
    this.low[at] = 0;
    this.cnt[at] = 0;
    if (typeof kind === 'function') this.custom[at] = undefined;
  }

  /** Hands over the totals to read again, sources before what is made of them. */
  takeRescans(read: (id: number, a: number) => void): void {
    const { rescan, flag } = this;
    if (rescan.length === 0) return;
    rescan.sort((x, y) => y - x);
    const w = this.aggs.length;
    for (const at of rescan) {
      flag[at] = 0;
      read(Math.floor(at / w), at % w);
    }
    rescan.length = 0;
  }

  private again(at: number): void {
    if (this.flag[at] !== 0) return;
    this.flag[at] = 1;
    this.rescan.push(at);
  }

  /** Has totals made anew that a function makes, which may look at more than the values. */
  remake(id: number): void { this.aggs.forEach(({ kind }, a) => { if (typeof kind === 'function') this.again(id * this.aggs.length + a); }); }

  /** Neumaier summation: adding and later subtracting a value leaves no drift behind. */
  private addTo(at: number, v: number): void {
    const s = this.acc[at];
    const t = s + v;
    this.low[at] += Math.abs(s) >= Math.abs(v) ? s - t + v : v - t + s;
    this.acc[at] = t;
  }

  private include(at: number, kind: AggSpec['kind'], v: number): void {
    if (v === BAD && (kind === 'min' || kind === 'max')) return;
    this.cnt[at]++;
    if (kind === 'sum' || kind === 'avg') {
      if (v !== BAD && Number.isFinite(v)) this.addTo(at, v);
      else this.again(at);
    } else if (kind === 'min') { if (v < this.acc[at]) this.acc[at] = v; }
    else if (kind === 'max') { if (v > this.acc[at]) this.acc[at] = v; }
  }

  private exclude(at: number, kind: AggSpec['kind'], v: number): void {
    if (v === BAD && (kind === 'min' || kind === 'max')) return;
    this.cnt[at]--;
    if (kind === 'sum' || kind === 'avg') {
      // an infinity cannot be subtracted back out
      if (v !== BAD && Number.isFinite(v)) this.addTo(at, -v);
      else this.again(at);
    } else if ((kind === 'min' || kind === 'max') && v === this.acc[at]) this.again(at);
  }

  change(id: number, a: number, old: number, v: number): void {
    const at = id * this.aggs.length + a;
    const { kind } = this.aggs[a];
    if (v === v) this.include(at, kind, v);
    if (old === old) this.exclude(at, kind, old);
    if (typeof kind === 'function') this.again(at);
  }

  join(id: number, row: number, filed: Float64Array[]): void {
    const { aggs } = this;
    this.size[id]++;
    for (let a = 0; a < aggs.length; a++) {
      const at = id * aggs.length + a;
      const v = filed[a][row];
      if (typeof aggs[a].kind === 'function') this.again(at);
      else if (v === v) this.include(at, aggs[a].kind, v);
    }
  }

  leave(id: number, row: number, filed: Float64Array[]): void {
    const { aggs } = this;
    this.size[id]--;
    for (let a = 0; a < aggs.length; a++) {
      const at = id * aggs.length + a;
      const v = filed[a][row];
      if (typeof aggs[a].kind === 'function') this.again(at);
      else if (v === v) this.exclude(at, aggs[a].kind, v);
    }
  }

  /** Adds a value during a full count; NaN is no value. */
  collect(id: number, a: number, v: number): void {
    if (v !== v) return;
    const at = id * this.aggs.length + a;
    const { kind } = this.aggs[a];
    if (v === BAD && (kind === 'min' || kind === 'max')) return;
    this.cnt[at]++;
    if (kind === 'sum' || kind === 'avg') {
      if (v === BAD) this.low[at] = NaN;
      else if (Number.isFinite(v)) this.addTo(at, v);
      else this.low[at] += v;
    } else if (kind === 'min') { if (v < this.acc[at]) this.acc[at] = v; }
    else if (kind === 'max') { if (v > this.acc[at]) this.acc[at] = v; }
  }

  /** Adds another total, of this store or one with the same aggregates. */
  absorb(id: number, a: number, other: Totals, from: number): void {
    const at = id * this.aggs.length + a;
    const src = from * this.aggs.length + a;
    if (other.cnt[src] === 0) return;
    const { kind } = this.aggs[a];
    const v = other.acc[src];
    this.cnt[at] += other.cnt[src];
    if (kind === 'sum' || kind === 'avg') {
      this.addTo(at, v);
      this.low[at] += other.low[src];
    } else if (kind === 'min') { if (v < this.acc[at]) this.acc[at] = v; }
    else if (kind === 'max') { if (v > this.acc[at]) this.acc[at] = v; }
  }

  setCustom(id: number, a: number, value: any): void { this.custom[id * this.aggs.length + a] = value; }

  value(id: number, a: number): any {
    const { kind } = this.aggs[a];
    const at = id * this.aggs.length + a;
    if (typeof kind === 'function') return this.custom[at];
    if (kind === 'count') return this.size[id];
    if (this.cnt[at] === 0) return null;
    const v = this.acc[at] + this.low[at];
    return kind === 'avg' ? v / this.cnt[at] : v;
  }

  count(id: number, a: number): number { return this.cnt[id * this.aggs.length + a]; }
}

const JUDGED = 4;
const PASSES = 1;
const PASSES_ALSO = 2;

/** See `Engine.either`. */
export interface Either {
  row(row: number): boolean;
  group(node: number): boolean;
  /** Groups that pass show, but what is in them has to pass by itself. */
  alone?: boolean;
  /** Has to be passed as well, by the same row or group or by another one around it. */
  also?: { row(row: number): boolean; group(node: number): boolean };
}

/** Up to which step rows edited in place are looked at again. */
export type Settling = 'sort' | 'pivot' | 'filter' | 'group';

export class Engine {
  /** Lines on display: rows in open groups, plus group rows. */
  get displayed(): number { return this.onDisplay; }
  private onDisplay = 0;
  /** Goes up whenever a row's data or a group's totals changed. */
  rowVersion = new Uint32Array(0);
  nodeVersion = new Uint32Array(0);
  /** Goes up whenever pivot columns may have come or gone. */
  columnsVersion = 0;
  /** Groups that lost their last row, for whoever keeps something about them to look at and empty. */
  readonly gone: number[] = [];
  /** Asked about every new group: whether it is open, or undefined to go by its level. */
  onGroup: ((node: number) => boolean | undefined) | null = null;
  /** For rows of a tree that can be open without being groups: whether one was before it became one, and whether it was as a group once it is none any more. */
  leafOpen: ((row: number) => boolean | undefined) | null = null;
  onLeaf: ((row: number, open: boolean) => void) | null = null;

  private sorts: SortSpec[] = [];
  /** What the index is sorted by. Rows nobody sees stay in source order. */
  private rowSorts: SortSpec[] = [];
  private groups: GroupSpec[] = [];
  private aggs: AggSpec[] = [];
  private pivots: GroupSpec[] = [];
  /** Pivot mode: groups are the lowest lines there are, and without groups the grand total is the only one. */
  private rowsHidden = false;
  private pass: ((row: number) => boolean) | null = null;
  /** Which of the lowest groups show, going by their totals. What it hides still counts in the totals above. */
  private passTotals: ((node: number) => boolean) | null = null;
  /** A second test for rows, which one of its groups can pass for all that is in it, going by totals no filter touches. */
  private either: Either | null = null;
  /** What groups made of that test: 0 not asked, 1 no, 2 yes. */
  private verdict: number[] = [];
  /** The same rows without a filter, for totals that are to ignore it. It is only there while they are asked for. */
  private whole: Engine | null = null;
  /** Groups here by their number there and the other way round, and the versions of their totals that were last seen. */
  private twins: number[] = [];
  private backs: number[] = [];
  private seen: number[] = [];
  private tree: TreeSpec | null = null;
  private placeOf: (TreePlace | null)[] = [];
  private nodeBy = new Map<string, number>();
  /** The row at the head of a group, plus one, and the group a row is at the head of. */
  private owner = new Uint32Array(0);
  private headOf = new Uint32Array(0);
  /** With groups that can pass a filter without what is in them: how many of these there are in a group, itself included. */
  private lone = new Uint32Array(0);
  private loneIn = new Uint32Array(0);
  /** How many rows and groups are in a group, on all levels, and what it adds to the one around it. */
  private full = new Uint32Array(0);
  private fullIn = new Uint32Array(0);
  /** Without groups in pivot mode, whether to show the grand total, which there is even without rows. */
  showRoot = false;
  private openLevels = 0;
  private stale = false;
  private staleTree = true;
  private staleCells = false;
  /** Rows edited in place that keep their pivot cell too. */
  private celled = new Set<number>();
  /** Only the order of the groups is out of date. */
  private staleOrder = false;
  /** Groups are to be numbered as their first rows come in source order, not as they came to be. */
  private recount = false;

  // per row: whether it exists, is in the index, and what it was filed under
  private cap = 0;
  private top = 0;
  private freeRows: number[] = [];
  private nRows = 0;
  private live = new Uint8Array(0);
  private inIndex = new Uint8Array(0);
  /** Whole numbers for as long as they will do. */
  private ord: Int32Array | Float64Array = new Int32Array(0);
  /** The bucket a row is in: its leaf group, or while pivoting its cell. */
  private rowLeaf = new Uint32Array(0);
  /** Whether a row counts as one of its group's, which it does even when the filter hides it. */
  private member = new Uint8Array(0);
  private filed: any[][] = [];
  private filedAgg: Float64Array[] = [];
  private dirtyFlag = new Uint8Array(0);
  private dirty: number[] = [];
  private nMoving = 0;

  /** Whether rows sort by a number made of their first sort value. */
  private keyed = false;
  private blocks: Block[] = [];
  private pool: Block[] = [];

  // group tree; node 0 is the root
  private nNodes = 0;
  private nodeCap = 0;
  private parent = new Uint32Array(0);
  private level = new Uint16Array(0);
  private open = new Uint8Array(0);
  private nodes = new Totals();
  /** Lines below the node's own when open, and lines it shows in all. */
  /** Rows of a group that are left after `passTotals`. */
  private kept = new Uint32Array(0);
  private layout = PLAIN;
  /** Whether a group shows a header, and where its total row is. */
  private head = new Uint8Array(0);
  private foot = new Uint8Array(0);
  /** Holds the rows that skipped levels, without being a group to anyone outside. */
  private bucket = new Uint8Array(0);
  private inner = new Uint32Array(0);
  private lines = new Uint32Array(0);
  private groupKey: string[] = [];
  private groupValue: any[] = [];
  private filedNode: any[][] = [];
  private kids: number[][] = [];
  private kidOf: Map<string, number>[] = [];
  /** A group whose rows have all gone stays in the tree, dead, until its key comes back. */
  private alive = new Uint8Array(0);
  /** Which of its siblings came first; 0 is not known yet. */
  private born = new Float64Array(0);
  private births = 0;
  private nameless = 0;
  /** How many live groups, or on the lowest level rows, a group has. */
  /** Rows edited in place, with the group each stays in until it is updated or all rows are grouped again. */
  private home = new Map<number, number>();
  /** Those of them that are still as good to the filter as they were. */
  private fixed = new Set<number>();
  /** What the filter said of rows at the head of groups before they were edited in place, which holds for what is in the groups too. */
  private stood = new Map<number, number>();
  /** Groups that rows were removed from since the last flush. */
  private quit = new Set<number>();
  private held = new Uint32Array(0);
  private emptied: number[] = [];
  /** Whether a row left since the last flush, shown or not. */
  private left = false;
  private touchedFlag = new Uint8Array(0);
  private touched: number[] = [];
  private movedFlag = new Uint8Array(0);
  /** Groups whose totals changed by edits made in place, which wait with their rows to be sorted. */
  private late = new Set<number>();
  private resortFlag = new Uint8Array(0);
  private resort: number[] = [];

  // pivot cells: the group, the cell with one key less, the same cell a group up, and the pivot column
  private nCells = 0;
  private cellCap = 0;
  private cells = new Totals();
  private cellGroup = new Uint32Array(0);
  private cellIn = new Int32Array(0);
  private cellUp = new Int32Array(0);
  private cellColumn = new Uint32Array(0);
  private groupCells: (Map<string, number> | undefined)[] = [];
  private cellCells: Map<string, number>[] = [];
  private cellKey: string[] = [];
  private cellValues: any[] = [];

  private win = new Int32Array(64);
  private nWin = 0;
  private want = 0;
  private skip = 0;

  // ── rows ─────────────────────────────────────────────────────────────────────────────────────

  get rowCount(): number { return this.nRows; }

  /** A new row at a position in source order; its number may be a removed row's. */
  addRow(order: number): number {
    this.whole?.addRow(order);
    const row = this.freeRows.pop() ?? this.top++;
    if (row >= this.cap) this.widen(Math.max(1024, this.cap * 2));
    this.live[row] = 1;
    this.rank(row, order);
    this.nRows++;
    this.touchRow(row);
    return row;
  }

  private widen(cap: number): void {
    this.cap = cap;
    this.live = grown(this.live, cap);
    this.inIndex = grown(this.inIndex, cap);
    this.ord = grown(this.ord, cap);
    this.rowLeaf = grown(this.rowLeaf, cap);
    this.member = grown(this.member, cap);
    if (this.tree !== null) this.headOf = grown(this.headOf, cap);
    this.dirtyFlag = grown(this.dirtyFlag, cap);
    this.rowVersion = grown(this.rowVersion, cap);
    this.filedAgg = this.filedAgg.map((xs) => grown(xs, cap));
  }
  /** How many numbers of rows that are gone wait to be used again. */
  get vacant(): number { return this.freeRows.length; }
  /** Makes room for so many more rows at once. */
  reserve(n: number): void {
    this.whole?.reserve(n);
    const cap = this.top + n;
    if (cap > this.cap) this.widen(cap + (cap >> 5) + 64);
  }

  removeRow(row: number): void {
    this.whole?.removeRow(row);
    this.fixed.delete(row);
    this.home.delete(row);
    this.celled.delete(row);
    if (this.member[row] === 1 && !this.stale && this.waits) this.quit.add(this.groupOf(this.rowLeaf[row]));
    if (this.inIndex[row] === 1 && !this.stale) {
      this.unfile(row);
      if (!this.stale) this.leave(this.rowLeaf[row], row);
    } else if (this.member[row] === 1 && !this.stale) this.unseen(this.rowLeaf[row]);
    if (this.member[row] === 1 && !this.stale) this.lose(this.groupOf(this.rowLeaf[row]));
    this.unhead(row, false);
    this.left = true;
    this.member[row] = 0;
    this.inIndex[row] = 0;
    this.live[row] = 0;
    for (const xs of this.filed) xs[row] = undefined;
    this.nRows--;
    this.rowVersion[row]++;
    this.freeRows.push(row);
  }

  /**
   * The row's data changed. With `stay` it keeps its place, group and filter result, and only
   * totals follow. It is filtered and sorted again when another row of its group comes, goes or
   * changes, and gets another group with its next plain `touchRow`.
   */
  touchRow(row: number, stay = false): void {
    this.whole?.touchRow(row, stay);
    const flag = this.dirtyFlag[row];
    if (!stay) this.stood.delete(row);
    else if (this.either !== null && !this.stood.has(row) && this.verdict[this.headOf[row]]) this.stood.set(row, this.verdict[this.headOf[row]]);
    if (!stay) {
      this.fixed.delete(row);
      this.home.delete(row);
      this.celled.delete(row);
    } else if (flag !== MOVE || this.home.has(row)) {
      this.fixed.add(row);
      this.park(row);
      if (this.pivots.length > 0 && !this.staleCells && this.home.has(row)) this.celled.add(row);
    }
    this.mark(row, stay);
  }
  private mark(row: number, stay = false): void {
    this.rowVersion[row]++;
    const flag = this.dirtyFlag[row];
    if (flag === 0) this.dirty.push(row);
    if (!stay && flag !== MOVE) this.nMoving++;
    this.dirtyFlag[row] = stay && flag !== MOVE ? STAY : MOVE;
  }

  /** The row's place may have changed, though not its data. */
  park(row: number): void {
    if (!this.home.has(row) && this.member[row] === 1 && !this.staleTree) this.home.set(row, this.groupOf(this.rowLeaf[row]));
  }

  /** A transaction, even one without rows, has everything on the top level looked at. */
  arrive(): void {
    this.whole?.arrive();
    // and is pivoted again
    for (const row of this.celled) this.mark(row);
    this.celled.clear();
    if (!this.stale && this.waits) this.quit.add(0);
  }

  /** Rows edited in place are sorted by their new values, or pivoted, filtered or even grouped as well. */
  settle(how: Settling): void {
    this.whole?.settle(how);
    for (const row of [...this.home.keys()]) {
      if (how === 'group') this.home.delete(row);
      if (how !== 'sort') this.celled.delete(row);
      if (how !== 'sort' && how !== 'pivot') this.fixed.delete(row);
      this.mark(row);
    }
    if (how !== 'sort' && how !== 'pivot' && this.stood.size > 0) {
      for (const row of this.stood.keys()) this.verdict[this.headOf[row]] = 0;
      this.stood.clear();
      this.stale = true;
    }
    // so do groups whose totals changed with them
    for (const node of this.late) if (node < this.nNodes) this.touch(node);
    this.late.clear();
  }

  /** Whether anything is not where it belongs, or may come to be filtered by its totals. */
  private get waits(): boolean { return this.home.size > 0 || this.late.size > 0 || this.either !== null; }

  /** The groups that rows came to, left or changed in since the last flush, with all groups around them. */
  private reached(): Set<number> {
    const near = new Set<number>();
    const add = (from: number) => {
      for (let node = from; !near.has(node); node = this.parent[node]) {
        near.add(node);
        if (node === 0) break;
      }
    };
    for (const node of this.quit) add(node);
    for (const row of this.inTurn(this.dirty)) {
      if (this.live[row] === 0 || this.dirtyFlag[row] !== MOVE || this.fixed.has(row)) continue;
      if (this.member[row] === 1) add(this.groupOf(this.rowLeaf[row]));
      const head = this.headed(row);
      add(head < 0 ? this.groupFor(row) : head);
    }
    return near;
  }

  /** In these groups rows and groups that were left where they were go where they belong. */
  private tidy(near: Set<number>): boolean {
    let left = false;
    for (const [row, group] of this.home) {
      if (!near.has(group)) { left ||= this.fixed.has(row); continue; }
      if (this.dirtyFlag[row] !== MOVE) this.mark(row);
      this.fixed.delete(row);
    }
    for (const [row, was] of this.stood) {
      const head = this.headOf[row];
      if (head > 0 && !near.has(this.parent[head])) continue;
      this.stood.delete(row);
      if (head === 0) continue;
      this.verdict[head] = 0;
      if (this.judge(head) !== was) this.stale = true;
    }
    for (const node of this.late) {
      if (node >= this.nNodes || near.has(this.parent[node])) { this.late.delete(node); if (node < this.nNodes) this.touch(node); } else left = true;
    }
    return left;
  }

  private passes(row: number, leaf: number): boolean {
    if (this.fixed.size > 0 && this.fixed.has(row)) return this.inIndex[row] === 1;
    if (this.pass !== null && !this.pass(row)) return false;
    const { either } = this;
    if (either === null) return true;
    let need = (either.row(row) ? 0 : PASSES) | (either.also === undefined || either.also.row(row) ? 0 : PASSES_ALSO);
    if (either.alone === true && (need & PASSES) !== 0) return false;
    for (let node = leaf; need !== 0 && node !== 0; node = this.parent[node]) need &= ~this.judge(node);
    return need === 0;
  }
  /** What a group passes for all that is in it. */
  private judge(node: number): number {
    if (this.bucket[node] === 1) return JUDGED;
    const stood = this.stood.size > 0 ? this.stood.get(this.owner[node] - 1) : undefined;
    if (stood !== undefined) return stood;
    const { group, also } = this.either!;
    return (this.verdict[node] ||= JUDGED | (group(node) ? PASSES : 0) | (also?.group(node) === true ? PASSES_ALSO : 0));
  }
  /** Whether anything in a group shows, or the group itself. */
  private holdsAny(node: number): boolean {
    if (this.nodes.size[node] > 0) return true;
    if (this.either?.alone !== true || this.bucket[node] === 1) return false;
    return this.standsAlone(node) || this.kids[node].some((kid) => this.holdsAny(kid));
  }
  /** Whether a group shows even without anything in it. */
  private standsAlone(node: number): boolean {
    if (node === 0 || this.either?.alone !== true || this.alive[node] === 0 || (this.judge(node) & PASSES) === 0) return false;
    if (this.either.also === undefined) return true;
    for (let at = node; at !== 0; at = this.parent[at]) if ((this.judge(at) & PASSES_ALSO) !== 0) return true;
    return false;
  }

  orderOf(row: number): number { return this.ord[row]; }
  private rank(row: number, order: number): void {
    if ((order | 0) !== order && this.ord instanceof Int32Array) this.ord = Float64Array.from(this.ord);
    this.ord[row] = order;
  }

  /** Moves a row in source order. */
  setOrder(row: number, order: number): void {
    this.whole?.setOrder(row, order);
    if (this.ord[row] === order) return;
    this.rank(row, order);
    this.stale = true;
  }

  // ── configuration ────────────────────────────────────────────────────────────────────────────

  setSorts(sorts: SortSpec[]): void {
    this.sorts = sorts;
    if (this.rowsHidden) this.staleOrder = true;
    else this.stale = true;
  }

  /** Call again when the filter would answer differently for unchanged rows. */
  setFilter(pass: ((row: number) => boolean) | null, passTotals: ((node: number) => boolean) | null = null, either: Either | null = null, partly = false): void {
    const { whole } = this;
    // a function that makes all totals of a group only gets the rows that pass on their own
    const some = partly ? pass : null;
    if (whole !== null && whole.pass !== some) whole.setFilter(some);
    this.either = either;
    this.verdict = [];
    this.pass = pass;
    this.passTotals = passTotals;
    this.stale = true;
  }

  /** Groups above `openLevels` start expanded. Existing groups survive unless `reset`. */
  setGroups(groups: GroupSpec[], aggs: AggSpec[], openLevels: number, reset: boolean): void {
    this.groups = groups;
    this.openLevels = openLevels;
    this.aggs = aggs;
    if (this.whole !== null) {
      const back = (node: number) => this.backOf(node);
      this.whole.setGroups(groups, aggs.map((a) => {
        const { kind } = a;
        return typeof kind !== 'function' ? a : { ...a, kind: (values, node, lines, at) => kind(values, back(node), lines.map((line) => (line >= 0 ? line : -1 - back(-1 - line))), at) };
      }), 0, reset);
      this.orderWhole();
      // nothing asks for the totals here then
      this.aggs = aggs.map(() => ({ kind: 'count', value: () => 0 }));
    }
    if (reset) this.staleTree = true;
    this.stale = true;
  }

  /** Has the rows make their own groups, or not. Takes a `setLayout` with `loose` and a `setGroups` with `reset` afterwards. */
  setTree(tree: TreeSpec | null): void {
    this.whole?.setTree(tree);
    this.tree = tree;
    if (tree !== null && this.headOf.length < this.cap) this.headOf = grown(this.headOf, this.cap);
    this.staleTree = this.stale = true;
  }

  /** Changing `loose` takes a `setGroups` with `reset` as well. */
  setLayout(layout: GroupLayout): void {
    this.layout = layout;
    this.stale = true;
    const { loose, root } = layout;
    this.whole?.setLayout({ ...PLAIN, loose, root });
    this.orderWhole();
  }

  /** Nothing sees the order of the groups without a filter, but for functions that make totals of them. */
  private orderWhole(): void {
    const { whole, layout: { order } } = this;
    if (whole === null) return;
    const told = whole.aggs.some((a) => typeof a.kind === 'function');
    whole.layout.order = order !== null && told ? (a, b) => { const x = this.backOf(a), y = this.backOf(b); return x < 0 || y < 0 ? 0 : order(x, y); } : null;
  }

  /** Has totals ignore the filter, or not. Takes a `setLayout` and `setGroups` afterwards. */
  setWhole(on: boolean): void {
    if (on === (this.whole !== null)) return;
    this.twins = [];
    this.backs = [];
    this.seen = [];
    if (!on) { this.whole = null; return; }
    const all = (this.whole = new Engine());
    const { cap } = this;
    all.cap = cap;
    all.top = this.top;
    all.nRows = this.nRows;
    all.freeRows = this.freeRows.slice();
    all.live = this.live.slice();
    all.ord = this.ord.slice();
    all.rowLeaf = new Uint32Array(cap);
    all.rowVersion = new Uint32Array(cap);
    all.inIndex = new Uint8Array(cap);
    all.member = this.member.slice();
    all.dirtyFlag = this.dirtyFlag.slice();
    all.dirty = this.dirty.slice();
    all.stale = true;
    all.recount = this.recount;
    all.tree = this.tree;
    all.headOf = this.headOf.slice();
    if (this.staleTree) return;
    // from the same groups on, both have them in the same order
    all.staleTree = false;
    all.home = new Map(this.home);
    all.nNodes = this.nNodes;
    all.growTo(this.nodeCap);
    for (const k of ['parent', 'level', 'alive', 'held', 'born', 'bucket', 'owner'] as const) all[k].set(this[k].subarray(0, this.nNodes));
    all.births = this.births;
    all.placeOf = this.placeOf.slice();
    all.nodeBy = new Map(this.nodeBy);
    all.groupKey = this.groupKey.slice();
    all.groupValue = this.groupValue.slice();
    all.kids = this.kids.map((xs) => xs.slice());
    all.kidOf = this.kidOf.map((m) => new Map(m));
  }

  /** The group with the same keys in another engine, or -1. */
  private pathIn(to: Engine, node: number, known: number[]): number {
    if (node === 0) return 0;
    if (known[node] !== undefined) return known[node];
    const up = this.pathIn(to, this.parent[node], known);
    if (up < 0) return -1;
    const key = this.groupKey[node];
    const there = to.kidOf[up]?.get(this.bucket[node] === 1 ? '' : this.tree !== null ? this.placeOf[node]!.name : this.layout.loose ? `${this.level[node]} ${key}` : key);
    return there === undefined ? -1 : (known[node] = there);
  }
  private twinOf(node: number): number { this.matchUp(); return this.pathIn(this.whole!, node, this.twins); }
  private backOf(node: number): number { this.matchUp(); return this.whole!.pathIn(this, node, this.backs); }
  /** How often the groups were numbered anew, and how often those of the other engine had been when they were last matched. */
  private resets = 0;
  private matched = 0;
  private matchUp(): void {
    if (this.matched === this.whole!.resets) return;
    this.matched = this.whole!.resets;
    this.twins = [];
    this.backs = [];
    this.seen = [];
  }

  /** Brings the unfiltered totals up to date, and has groups looked at whose totals changed. */
  /** While the totals over all rows are made, which is before rows are filed here. */
  ahead = false;
  /** Where a row is about to be filed, and whether the filter on rows lets it through. */
  homeSoon(row: number): number { const node = this.groupOf(this.groupFor(row)); return this.bucket[node] === 1 ? this.parent[node] : node; }
  lets(row: number): boolean { return this.pass === null || this.pass(row); }

  private followWhole(near: Set<number> | null): void {
    const whole = this.whole!;
    const { live, ord } = this;
    // functions of the page are told about groups, so these have to be here first
    if (whole.aggs.some((a) => typeof a.kind === 'function')) {
      if (this.staleTree) {
        this.resetTree();
        this.staleTree = false;
        this.recount = this.staleCells = this.stale = true;
      }
      for (const row of this.inTurn(this.dirty)) if (live[row] === 1 && this.dirtyFlag[row] !== STAY && this.headed(row) < 0) this.groupFor(row);
      if (this.stale) {
        const all: number[] = [];
        for (let row = 0; row < this.top; row++) if (live[row] === 1) all.push(row);
        for (const row of all.sort((a, b) => ord[a] - ord[b])) if (this.headed(row) < 0) this.groupFor(row);
      }
    }
    this.ahead = true;
    try { whole.flush(); } finally { this.ahead = false; }
    whole.gone.length = 0;
    if (this.staleTree) return;
    for (let node = 0; node < this.nNodes; node++) {
      if (this.alive[node] === 0) continue;
      const twin = this.twinOf(node);
      if (twin < 0 || whole.nodeVersion[twin] === this.seen[node]) continue;
      this.seen[node] = whole.nodeVersion[twin];
      this.touch(node);
      const was = this.verdict[node];
      if (this.either === null || !was || (near !== null && !near.has(node))) continue;
      this.verdict[node] = 0;
      if (this.judge(node) !== was) this.stale = true;
    }
  }

  /** Pivot columns by these keys. With `rowsHidden`, rows only show up in totals. Groups stay as they are. */
  setPivots(pivots: GroupSpec[], rowsHidden: boolean): void {
    this.pivots = pivots;
    this.rowsHidden = rowsHidden;
    this.staleCells = this.stale = true;
  }

  /** Reads every value again. With `recount` groups without a sort go by where their first row is. */
  invalidate(recount = false): void {
    this.whole?.invalidate(recount);
    this.stale = true;
    if (recount) this.recount = true;
  }

  // ── bringing it up to date ───────────────────────────────────────────────────────────────────

  get pending(): boolean { return this.stale || this.quit.size > 0 || this.staleOrder || this.left || this.dirty.length > 0 || this.touched.length > 0; }

  flush(): void {
    const editsOnly = !this.stale && !this.staleOrder && !this.left && this.nMoving === 0 && this.dirty.length > 0;
    this.left = false;
    const near = !this.stale && this.waits ? this.reached() : null;
    this.quit.clear();
    // elsewhere what was edited in place stays there
    const waiting = near !== null && this.tidy(near);
    if (this.whole !== null) this.followWhole(near);
    if (!this.stale && !waiting && this.nMoving * 4 > this.nRows) this.stale = true;
    if (!this.stale && this.staleOrder) this.reorder();
    if (!this.stale) this.refile();
    // refiling gives up when a comparator contradicts itself
    if (this.stale) this.rebuild();
    if (this.onLeaf !== null) for (const [row, open] of this.wasOpen) if (this.headOf[row] === 0 && this.live[row] === 1) this.onLeaf(row, open === 1);
    this.wasOpen.clear();
    this.fresh.clear();
    this.bury();
    this.settleGroups(editsOnly);
    // for when these are edited in place
    if (this.tree !== null && this.either !== null) for (let node = 1; node < this.nNodes; node++) if (this.owner[node] !== 0 && this.alive[node] === 1 && !this.verdict[node]) this.verdict[node] = this.judge(node);
    this.woven.clear();
    this.countLines();
  }

  /** Whether all rows together have totals. */
  private get rooted(): boolean { return this.rowsHidden || this.layout.root; }
  /** Whether the totals of all rows can have a row, which without other ones to show they have only on request. */
  get hasGrand(): boolean { return !this.rootOnly && (this.inner[0] > 0 || this.layout.always); }
  private get rootOnly(): boolean { return this.rowsHidden && this.flat; }
  /** Whether there are no groups at all. */
  private get flat(): boolean { return this.groups.length === 0 && this.tree === null; }
  private countLines(): void {
    // without groups to show, pivot mode shows the grand total
    this.onDisplay = this.rootOnly ? Number(this.showRoot) : this.inner[0];
    this.foot[0] = this.hasGrand ? this.layout.foot(0) : 0;
    if (this.foot[0] !== 0) this.onDisplay++;
  }

  private reorder(): void {
    this.staleOrder = false;
    this.late.clear();
    this.filedNode = this.sorts.map(() => []);
    for (let node = 1; node < this.nNodes; node++) this.fileNode(node);
    for (let node = 0; node < this.nNodes; node++) if (this.kids[node].length > 1) this.kids[node].sort((a, b) => this.before(a, b));
  }

  private refile(): void {
    const { dirtyFlag, live, inIndex, rowLeaf, member, filed, filedAgg, rowSorts: sorts, aggs } = this;
    for (const row of this.inTurn(this.dirty)) {
      const stay = dirtyFlag[row] === STAY;
      dirtyFlag[row] = 0;
      if (live[row] === 0) continue;
      const was = inIndex[row] === 1;
      if (this.tree !== null) {
        if (stay && member[row] === 0) {
          // it goes where its new values say when the others do
          if (this.headOf[row] > 0) { this.touch(this.headOf[row]); this.late.add(this.headOf[row]); }
          continue;
        }
        const head = stay ? -1 : this.headed(row);
        if (head >= 0) {
          this.behead(row, head);
          if (this.stale) return;
          continue;
        }
        if (!stay) this.unhead(row);
        if (this.stale) return;
      }
      if (stay) {
        if (was) this.retotal(rowLeaf[row], row);
        else this.unseen(rowLeaf[row]);
        continue;
      }
      const old = rowLeaf[row];
      const leaf = this.bucketFor(row);
      const pass = this.passes(row, leaf);
      if (member[row] === 0 || this.groupOf(old) !== this.groupOf(leaf)) {
        this.held[this.groupOf(leaf)]++;
        this.heldOther(this.groupOf(leaf));
        if (member[row] === 1) {
          this.lose(this.groupOf(old));
          if (!was) this.unseen(old);
        }
        member[row] = 1;
      }
      if (!pass) {
        if (was) {
          this.unfile(row);
          if (this.stale) return;
          this.leave(old, row);
          inIndex[row] = 0;
        }
        rowLeaf[row] = leaf;
        this.unseen(leaf);
        continue;
      }
      const stays = was && leaf === old;
      let moved = !stays;
      for (let j = 0; j < sorts.length && !moved; j++) moved = filed[j][row] !== sorts[j].value(row);
      if (moved) {
        if (was) this.unfile(row);
        if (this.stale) return;
        if (was && !stays) this.leave(old, row);
        for (let j = 0; j < sorts.length; j++) filed[j][row] = sorts[j].value(row);
        rowLeaf[row] = leaf;
        this.insert(leaf, this.primary(row), row);
        inIndex[row] = 1;
      }
      if (stays) this.retotal(leaf, row);
      else {
        for (let a = 0; a < aggs.length; a++) filedAgg[a][row] = toNum(aggs[a].value(row));
        this.join(leaf, row);
      }
    }
    this.dirty.length = 0;
    this.nMoving = 0;
    if (this.tree !== null)
      for (const place of this.tree.moved) { const node = this.nodeBy.get(place.name); if (node !== undefined && this.alive[node] === 1) { this.markMoved(node); this.touchUp(this.parent[node]); } }
  }

  // ── rows at the head of groups ───────────────────────────────────────────────────────────────

  /** In a tree, the group a row is at the head of, 0 when it is not to be seen, or -1 when it is a row like any other. */
  private headed(row: number): number {
    if (this.tree === null) return -1;
    const place = this.tree.at(row);
    return place === null ? 0 : place.filled ? this.nodeFor(place) : -1;
  }
  private nodeFor(place: TreePlace): number {
    if (place.parent === null) return 0;
    const up = this.nodeFor(place.parent);
    const known = this.nodeBy.get(place.name);
    if (known !== undefined && this.parent[known] === up && this.alive[known] === 1) return known;
    const level = up === 0 ? 0 : this.level[up] + 1;
    return this.kid(up, place.name, place.key, place.key, level, level, place);
  }
  /** Has a row head a group, or with 0 none, instead of being filed itself. */
  private behead(row: number, node: number): void {
    const { member, inIndex, rowLeaf, headOf, owner, verdict } = this;
    if (member[row] === 1) {
      const old = rowLeaf[row];
      if (inIndex[row] === 1) {
        this.unfile(row);
        if (this.stale) return;
        this.leave(old, row);
        inIndex[row] = 0;
      } else this.unseen(old);
      this.lose(this.groupOf(old));
      member[row] = 0;
    }
    if (headOf[row] !== node) {
      this.unhead(row);
      this.switched.push(row);
      headOf[row] = node;
      if (node !== 0) {
        if (owner[node] !== 0) this.wasOpen.set(owner[node] - 1, this.open[node]);
        owner[node] = row + 1;
        this.open[node] = this.openBefore(row) ?? (this.fresh.has(node) ? this.open[node] : this.opensAtFirst(node, this.level[node]));
      }
    }
    if (node === 0) return;
    this.touchUp(node);
    if (this.either === null || !verdict[node]) return;
    const was = verdict[node];
    verdict[node] = 0;
    if (this.judge(node) !== was) this.stale = true;
  }
  /** Whether groups were open whose rows left them in this flush, by row. It takes that along to where it heads one next. */
  private readonly wasOpen = new Map<number, number>();
  private openBefore(row: number): number | undefined {
    const leaf = this.wasOpen.get(row);
    if (leaf !== undefined || this.leafOpen === null) return leaf;
    const open = this.leafOpen(row);
    return open === undefined ? undefined : Number(open);
  }
  /** Groups of a tree that came in this flush, which are open or not as they should be at first. */
  private readonly fresh = new Set<number>();
  /** A group stays the way it is without its row, unless that lives on somewhere else. */
  private unhead(row: number, on = true): void {
    const node = this.headOf[row];
    // outside of trees there are none at all
    if (!node) return;
    this.headOf[row] = 0;
    this.switched.push(row);
    if (node >= this.nNodes || this.owner[node] !== row + 1) return;
    this.owner[node] = 0;
    if (on) { this.wasOpen.set(row, this.open[node]); this.open[node] = this.opensAtFirst(node, this.level[node]); }
    if (this.stale) return;
    this.touchUp(node);
    // what is in it may have passed the filter only because of the row
    if (this.either !== null) this.stale = true;
  }
  private touchUp(node: number): void {
    for (let at = node; at !== 0; at = this.parent[at]) { this.touch(at); this.nodes.remake(at); }
    this.touch(0);
    this.nodes.remake(0);
  }
  /** The row at the head of a group, or -1. */
  ownerOf(node: number): number { return this.owner[node] - 1; }
  /** Rows that came to the head of a group or are not there any more, for whoever keeps something about them to look at and empty. */
  readonly switched: number[] = [];
  /** The group made of a place, or 0. */
  nodeAt(place: TreePlace): number { return this.nodeBy.get(place.name) ?? 0; }
  /** The group that a row is at the head of, or 0. */
  headAt(row: number): number { return this.headOf[row] ?? 0; }
  placeAt(node: number): TreePlace | null { return this.placeOf[node] ?? null; }

  /** Changed rows with the new ones last, which is how groups come to be in one go. */
  private inTurn(rows: number[]): number[] {
    const { member } = this;
    if (this.flat || !rows.some((row) => member[row] === 0)) return rows;
    return [...rows.filter((row) => member[row] === 1), ...rows.filter((row) => member[row] === 0)];
  }

  /** Hands a row's new values to the totals of the group it stays in. */
  private retotal(leaf: number, row: number): void {
    const { aggs, filedAgg } = this;
    for (let a = 0; a < aggs.length; a++) {
      const v = toNum(aggs[a].value(row));
      const o = filedAgg[a][row];
      if (typeof aggs[a].kind !== 'function' && (v === o || (v !== v && o !== o))) continue;
      filedAgg[a][row] = v;
      this.change(leaf, a, o, v);
    }
  }

  /** Everything from scratch: first load, a new sort, filter or grouping, or most rows changed. */
  private rebuild(): void {
    const { live, inIndex, rowLeaf, ord, aggs, dirtyFlag, dirty } = this;
    const sorts = (this.rowSorts = this.rowsHidden ? [] : this.sorts);
    const keyed = sorts.length > 0 && sorts[0].compare === null;
    if (keyed !== this.keyed) { this.keyed = keyed; this.blocks.length = this.pool.length = 0; }
    const key = keyed ? new Float64Array(this.top) : NONE;
    this.nodes.setAggs(aggs);
    this.cells.setAggs(aggs);
    if (this.staleTree) this.resetTree();
    if (this.staleTree || this.staleCells) this.resetCells();
    const recount = this.recount || this.staleTree;
    const news = recount || this.flat ? [] : this.inTurn(dirty).slice();
    if (recount) this.born.fill(0);
    this.nameless = 0;
    this.staleTree = this.staleCells = this.staleOrder = this.recount = false;
    this.late.clear();
    this.stale = false;
    for (const row of dirty) dirtyFlag[row] = 0;
    dirty.length = 0;
    this.nMoving = 0;
    this.filed.length = 0;
    for (const s of sorts) {
      const xs = new Array(this.top);
      for (let row = 0; row < this.top; row++) xs[row] = live[row] === 1 ? s.value(row) : undefined;
      this.filed.push(xs);
    }
    this.filedAgg = aggs.map((a) => {
      const xs = new Float64Array(this.cap);
      for (let row = 0; row < this.top; row++) if (live[row] === 1) xs[row] = toNum(a.value(row));
      return xs;
    });
    // groups are numbered as they are first seen, so walk the rows in source order
    let inOrder = true;
    let all = new Int32Array(this.nRows);
    for (let row = 0, m = 0; row < this.top; row++) {
      if (live[row] === 0) continue;
      if (m > 0 && ord[row] < ord[all[m - 1]]) inOrder = false;
      all[m++] = row;
    }
    if (!inOrder) all.sort((a, b) => ord[a] - ord[b]);
    this.clearTotals();
    const rows = new Int32Array(this.nRows);
    let m = 0;
    this.naming = false;
    if (this.tree !== null) {
      const before = recount ? new Int32Array(this.nNodes) : this.owner.slice(0, this.nNodes);
      const met: number[] = [];
      this.owner.fill(0);
      this.verdict = [];
      // the filter asks about these for the rows in their groups
      all = all.filter((row) => {
        const head = this.headed(row);
        const was = this.headOf[row];
        if (was !== Math.max(head, 0)) {
          this.switched.push(row);
          if (was !== 0 && before[was] === row + 1) this.wasOpen.set(row, this.open[was]);
          if (head > 0) met.push(head);
        }
        this.headOf[row] = Math.max(head, 0);
        if (head < 0) return true;
        if (head > 0) this.owner[head] = row + 1;
        this.member[row] = inIndex[row] = 0;
        return false;
      });
      for (const node of met) this.open[node] = this.openBefore(this.owner[node] - 1) ?? (this.fresh.has(node) ? this.open[node] : this.opensAtFirst(node, this.level[node]));
      for (let node = 1; node < before.length; node++) if (before[node] !== 0 && this.owner[node] === 0) this.open[node] = this.opensAtFirst(node, this.level[node]);
    }
    for (const row of all) {
      const leaf = this.bucketFor(row);
      if (recount) this.name(this.groupOf(leaf));
      const pass = this.passes(row, leaf);
      inIndex[row] = pass ? 1 : 0;
      rowLeaf[row] = leaf;
      if (!pass) continue;
      if (keyed) key[row] = this.primary(row);
      rows[m++] = row;
    }
    this.naming = true;
    if (this.nameless > 0 && !recount) for (const xs of [news, all]) for (const row of xs) if (live[row] === 1 && !this.headOf[row]) this.name(this.groupOf(rowLeaf[row]));
    this.recountMembers(all);
    let sorted = rows.subarray(0, m);
    if (sorts.length === 0) sorted = this.byBucket(sorted);
    else if (!keyed) sorted.sort((a, b) => rowLeaf[a] - rowLeaf[b] || this.tie(a, b) || ord[a] - ord[b]);
    else sorted.sort((a, b) => rowLeaf[a] - rowLeaf[b] || (key[a] < key[b] ? -1 : key[a] > key[b] ? 1 : this.tie(a, b) || ord[a] - ord[b]));
    this.pack(sorted, key);
    this.totalUp(sorted);
  }

  /** Rows in source order, put together by bucket. */
  private byBucket(rows: Int32Array) {
    const { rowLeaf } = this;
    const at = new Uint32Array((this.pivots.length > 0 ? this.nCells : this.nNodes) + 1);
    for (const row of rows) at[rowLeaf[row] + 1]++;
    for (let i = 1; i < at.length; i++) at[i] += at[i - 1];
    const out = new Int32Array(rows.length);
    for (const row of rows) out[at[rowLeaf[row]]++] = row;
    return out;
  }

  /** The first sort value as a number, 0 when only a comparator can order it. */
  private primary(row: number): number { return this.keyed ? this.rowSorts[0].dir * keyOf(this.filed[0][row]) : 0; }

  /** Which of two rows the sorting puts first, also where a filter hides one. */
  compareRows(a: number, b: number): number {
    for (const { value, compare, dir } of this.rowSorts) {
      const [x, y] = [value(a), value(b)];
      const c = compare === null ? compareValues(x, y) : Number(compare(x, y, a, b)) || 0;
      if (c !== 0) return c * dir;
    }
    return 0;
  }

  /** Orders two rows whose primary keys are equal by the values they were filed with. */
  private tie(a: number, b: number, sorts = this.rowSorts, filed = this.filed): number {
    for (let j = 0; j < sorts.length; j++) {
      const { compare, dir } = sorts[j];
      const x = filed[j][a];
      const y = filed[j][b];
      const c = compare === null ? compareValues(x, y) : Number(compare(x, y, a, b)) || 0;
      if (c !== 0) return c * dir;
    }
    return 0;
  }

  // ── blocked sorted list ──────────────────────────────────────────────────────────────────────

  private block(): Block {
    const b = this.pool.pop() ?? { rows: new Int32Array(B), keys: this.keyed ? new Float64Array(B) : NONE, n: 0 };
    b.n = 0;
    return b;
  }

  private pack(sorted: Int32Array, key: Float64Array): void {
    this.pool.push(...this.blocks.splice(0));
    for (let i = 0; i < sorted.length; i += PACKED) {
      const b = this.block();
      b.n = Math.min(PACKED, sorted.length - i);
      for (let j = 0; j < b.n; j++) {
        const row = sorted[i + j];
        b.rows[j] = row;
        if (this.keyed) b.keys[j] = key[row];
      }
      this.blocks.push(b);
    }
    if (this.pool.length > this.blocks.length + 16) this.pool.length = this.blocks.length + 16;
  }

  /** Whether the entry sorts before (leaf, k, row), or is that row. */
  private atOrBefore(b: Block, j: number, leaf: number, k: number, row: number): boolean {
    const r = b.rows[j];
    const g = this.rowLeaf[r];
    if (g !== leaf) return g < leaf;
    if (this.keyed) {
      const mk = b.keys[j];
      if (mk !== k) return mk < k;
    }
    if (r === row) return true;
    const t = this.tie(r, row);
    return t !== 0 ? t < 0 : this.ord[r] < this.ord[row];
  }

  /** The last block that starts at or before the place, or 0. */
  private findBlock(leaf: number, k: number, row: number): number {
    let lo = 0;
    let hi = this.blocks.length;
    while (hi - lo > 1) {
      const mid = (lo + hi) >>> 1;
      if (this.atOrBefore(this.blocks[mid], 0, leaf, k, row)) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  /** How many entries of the block are at or before the place. */
  private rankIn(b: Block, leaf: number, k: number, row: number): number {
    let lo = 0;
    let hi = b.n;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.atOrBefore(b, mid, leaf, k, row)) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  private insert(leaf: number, k: number, row: number): void {
    const { blocks } = this;
    if (blocks.length === 0) blocks.push(this.block());
    let o = this.findBlock(leaf, k, row);
    if (blocks[o].n === B) {
      this.split(o);
      o = this.findBlock(leaf, k, row);
    }
    const b = blocks[o];
    const at = this.rankIn(b, leaf, k, row);
    b.rows.copyWithin(at + 1, at, b.n);
    b.rows[at] = row;
    if (this.keyed) { b.keys.copyWithin(at + 1, at, b.n); b.keys[at] = k; }
    b.n++;
  }

  /** Takes a row out of the index. If it is not where its values say, asks for a rebuild instead. */
  private unfile(row: number): void {
    const leaf = this.rowLeaf[row];
    const k = this.primary(row);
    const { blocks } = this;
    const o = blocks.length > 0 ? this.findBlock(leaf, k, row) : -1;
    const at = o < 0 ? -1 : this.rankIn(blocks[o], leaf, k, row) - 1;
    if (at < 0 || blocks[o].rows[at] !== row) {
      this.stale = true;
      return;
    }
    const b = blocks[o];
    b.rows.copyWithin(at, at + 1, b.n);
    if (this.keyed) b.keys.copyWithin(at, at + 1, b.n);
    b.n--;
    if (b.n < MERGE_BELOW) this.shrink(o);
  }

  /** Drops an empty block, or folds a small one into its neighbour when they fit half a block. */
  private shrink(o: number): void {
    const { blocks } = this;
    if (blocks[o].n === 0) {
      this.pool.push(...blocks.splice(o, 1));
      return;
    }
    const left = o + 1 < blocks.length ? o : o - 1;
    if (left < 0) return;
    const a = blocks[left];
    const c = blocks[left + 1];
    if (a.n + c.n > FILL) return;
    a.rows.set(c.rows.subarray(0, c.n), a.n);
    if (this.keyed) a.keys.set(c.keys.subarray(0, c.n), a.n);
    a.n += c.n;
    this.pool.push(...blocks.splice(left + 1, 1));
  }

  private split(o: number): void {
    const b = this.blocks[o];
    const c = this.block();
    const half = B >>> 1;
    c.rows.set(b.rows.subarray(half));
    if (this.keyed) c.keys.set(b.keys.subarray(half));
    c.n = B - half;
    b.n = half;
    this.blocks.splice(o + 1, 0, c);
  }

  /** Where a leaf group's rows start: calls back with each run of them. */
  private eachRun(leaf: number, skip: number, take: number, run: (rows: Int32Array, from: number, to: number) => void): void {
    const { blocks, rowLeaf } = this;
    // a filter may have left nothing
    if (take <= 0 || blocks.length === 0) return;
    let lo = 0;
    let hi = blocks.length;
    while (hi - lo > 1) {
      const mid = (lo + hi) >>> 1;
      if (rowLeaf[blocks[mid].rows[0]] < leaf) lo = mid;
      else hi = mid;
    }
    let o = lo;
    let at = 0;
    for (let end = blocks[o].n; at < end; ) {
      const mid = (at + end) >>> 1;
      if (rowLeaf[blocks[o].rows[mid]] < leaf) at = mid + 1;
      else end = mid;
    }
    at += skip;
    while (o < blocks.length && at >= blocks[o].n) at -= blocks[o++].n;
    for (; take > 0 && o < blocks.length; o++, at = 0) {
      const to = Math.min(blocks[o].n, at + take);
      take -= to - at;
      run(blocks[o].rows, at, to);
    }
  }

  // ── group tree ───────────────────────────────────────────────────────────────────────────────

  private resetTree(): void {
    // their groups are no more, so they are grouped with all the others
    this.home.clear();
    this.resets++;
    this.nNodes = this.dead = 0;
    this.nodeCap = 0;
    this.kids = [];
    this.kidOf = [];
    this.groupKey = [];
    this.groupValue = [];
    this.gone.length = this.emptied.length = 0;
    this.twins = [];
    this.backs = [];
    this.seen = [];
    this.verdict = [];
    this.births = 0;
    this.touched = [];
    this.placeOf = [];
    this.nodeBy.clear();
    for (let row = 0; row < this.top; row++) if (this.headOf[row] !== 0) this.switched.push(row);
    this.headOf.fill(0);
    this.nodes.rescan.length = 0;
    this.resort = [];
    this.addNode(0, '', undefined, 0, 1);
  }

  private addNode(parent: number, key: string, value: any, level: number, open: number): number {
    const id = this.nNodes++;
    if (id === this.nodeCap) this.growNodes();
    this.parent[id] = parent;
    this.level[id] = level;
    this.open[id] = open;
    this.alive[id] = 1;
    this.held[id] = 0;
    this.inner[id] = this.lines[id] = 0;
    this.head[id] = this.foot[id] = this.bucket[id] = this.owner[id] = 0;
    this.lone[id] = this.loneIn[id] = this.full[id] = this.fullIn[id] = 0;
    this.touchedFlag[id] = this.movedFlag[id] = this.resortFlag[id] = 0;
    this.nodeVersion[id]++;
    this.groupKey[id] = key;
    this.groupValue[id] = value;
    this.nodes.clear(id);
    this.kids.push([]);
    this.kidOf.push(new Map());
    return id;
  }

  private growNodes(): void { this.growTo(Math.max(64, this.nodeCap * 2)); }
  private growTo(cap: number): void {
    this.nodeCap = cap;
    const grow = <T extends Uint8Array | Uint16Array | Uint32Array>(old: T): T => (old.length >= cap ? old : grown(old, cap));
    this.nodes.fit(cap);
    this.parent = grow(this.parent);
    this.level = grow(this.level);
    this.open = grow(this.open);
    this.alive = grow(this.alive);
    this.held = grow(this.held);
    if (this.born.length < cap) this.born = grown(this.born, cap);
    this.kept = grow(this.kept);
    this.head = grow(this.head);
    this.foot = grow(this.foot);
    this.bucket = grow(this.bucket);
    this.inner = grow(this.inner);
    this.lines = grow(this.lines);
    this.owner = grow(this.owner);
    this.lone = grow(this.lone);
    this.loneIn = grow(this.loneIn);
    this.full = grow(this.full);
    this.fullIn = grow(this.fullIn);
    this.nodeVersion = grow(this.nodeVersion);
    this.touchedFlag = grow(this.touchedFlag);
    this.movedFlag = grow(this.movedFlag);
    this.resortFlag = grow(this.resortFlag);
  }

  /** The leaf group for a row's current group values, made on first sight. */
  private leafFor(row: number): number {
    const { groups } = this;
    if (this.tree !== null) return this.own(this.nodeFor(this.tree.at(row)!.parent!));
    const { loose } = this.layout;
    let node = 0;
    let depth = -1;
    for (let l = 0; l < groups.length; l++) {
      const value = groups[l].value(row);
      const key = groups[l].key(value, row);
      if (loose && key === '') continue;
      const name = loose ? `${l} ${key}` : key;
      depth++;
      node = this.kid(node, name, key, value, l, depth, null);
    }
    return !loose || this.holdsRows(node) ? node : this.own(node);
  }
  /** A group in another, made on first sight. */
  private kid(node: number, name: string, key: string, value: any, level: number, depth: number, place: TreePlace | null): number {
    let kid = this.kidOf[node].get(name);
    if (kid !== undefined && this.alive[kid] === 1) return kid;
    if (kid === undefined) {
      kid = this.addNode(node, key, value, level, 0);
      this.kidOf[node].set(name, kid);
      this.kids[node].push(kid);
    } else {
      // the same key after a time without: a new group in an old place
      this.alive[kid] = 1;
      this.verdict[kid] = 0;
      this.groupValue[kid] = value;
      this.nodeVersion[kid]++;
    }
    if (place !== null) {
      this.placeOf[kid] = place;
      this.nodeBy.set(name, kid);
      this.fresh.add(kid);
    }
    this.open[kid] = this.opensAtFirst(kid, depth);
    this.held[node]++;
    this.heldOther(node);
    this.born[kid] = this.naming ? ++this.births : 0;
    if (!this.naming) this.nameless++;
    this.fileNode(kid);
    this.markMoved(kid);
    return kid;
  }
  private opensAtFirst(node: number, depth: number): number { return (this.onGroup?.(node) ?? depth < this.openLevels) ? 1 : 0; }
  /** Where the rows go that are right in a group of groups. */
  private own(node: number): number {
    let kid = this.kidOf[node].get('');
    if (kid === undefined) {
      kid = this.addNode(node, '', undefined, this.tree === null ? this.groups.length - 1 : node === 0 ? 0 : this.level[node] + 1, 1);
      this.bucket[kid] = 1;
      this.kidOf[node].set('', kid);
      this.kids[node].push(kid);
    } else if (this.alive[kid] === 1) return kid;
    this.alive[kid] = 1;
    this.held[node]++;
    this.heldOther(node);
    this.born[kid] = this.naming ? ++this.births : 0;
    if (!this.naming) this.nameless++;
    this.fileNode(kid);
    this.markMoved(kid);
    return kid;
  }
  /** Off while walking all rows, where the order of the walk may not be the order groups came in. */
  private naming = true;

  private name(group: number): void {
    for (let node = group; node !== 0 && this.born[node] === 0; node = this.parent[node]) this.born[node] = ++this.births;
  }

  private lose(group: number): void {
    if (group !== 0 && --this.held[group] === 0) this.emptied.push(group);
    this.heldOther(group);
  }

  /** Ends groups that have no rows left, and with them those they were the last of. */
  private bury(): void {
    for (const group of this.emptied)
      for (let node = group; node !== 0 && this.held[node] === 0 && this.alive[node] === 1; node = this.parent[node]) {
        this.alive[node] = 0;
        this.gone.push(node);
        this.held[this.parent[node]]--;
        this.heldOther(this.parent[node]);
        this.uproot(node);
      }
    this.emptied.length = 0;
    this.thin();
  }

  /** Groups of a tree that are no more, whose numbers are not used again. */
  private dead = 0;
  /** Whether it is time to number the groups anew, which no row may be waiting for that was edited in place. */
  get sparse(): boolean { return this.dead > 4096 && this.dead * 3 > this.nNodes && this.home.size === 0 && this.late.size === 0 && this.fixed.size === 0; }
  private readonly thinned = new Set<number>();
  /** A place in a tree does not come back, and without its row it has no order among the others either. */
  private uproot(node: number): void {
    if (this.tree === null || this.bucket[node] === 1) return;
    const { name } = this.placeOf[node]!;
    this.dead++;
    const p = this.parent[node];
    if (this.kidOf[p].get(name) === node) this.kidOf[p].delete(name);
    if (this.nodeBy.get(name) === node) this.nodeBy.delete(name);
    this.thinned.add(p);
  }
  private thin(): void {
    for (const p of this.thinned) this.kids[p] = this.kids[p].filter((kid) => this.alive[kid] === 1 || this.bucket[kid] === 1);
    this.thinned.clear();
  }

  private recountMembers(rows: Int32Array): void {
    const { held, alive, parent, rowLeaf, member } = this;
    held.fill(0);
    this.emptied.length = 0;
    for (const row of rows) {
      member[row] = 1;
      held[this.groupOf(rowLeaf[row])]++;
    }
    // a group's number is always higher than its parent's
    for (let node = this.nNodes - 1; node > 0; node--) {
      if (alive[node] === 0) continue;
      if (held[node] > 0) held[parent[node]]++;
      else {
        alive[node] = 0;
        this.gone.push(node);
        this.uproot(node);
      }
    }
    this.thin();
  }

  /** The order of groups nothing sorts: as they came, those of rows without a value last. */
  private byBirth(a: number, b: number): number {
    if (this.tree !== null) return this.bucket[b] - this.bucket[a] || (this.bucket[a] === 1 ? 0 : this.placeOf[a]!.rank - this.placeOf[b]!.rank);
    const { order } = this.layout;
    if (order !== null && this.bucket[a] === this.bucket[b]) { const c = order(a, b); if (c) return c; }
    return this.bucket[b] - this.bucket[a] || Number(this.groupKey[a] === '') - Number(this.groupKey[b] === '') || this.born[a] - this.born[b];
  }

  /** Whether the node's children are data rows rather than groups. */
  private holdsRows(node: number): boolean {
    if (this.tree !== null) return this.bucket[node] === 1;
    const depth = this.groups.length;
    return depth === 0 || (node !== 0 && this.level[node] === depth - 1);
  }

  private touch(node: number): void {
    if (this.touchedFlag[node] !== 0) return;
    this.touchedFlag[node] = 1;
    this.touched.push(node);
  }

  private markMoved(node: number): void {
    this.movedFlag[node] = 1;
    const p = this.parent[node];
    if (this.resortFlag[p] !== 0) return;
    this.resortFlag[p] = 1;
    this.resort.push(p);
  }

  /** One total's value changed on a row that stays in its bucket; NaN is no value. */
  private change(bucket: number, a: number, old: number, v: number): void {
    const { nodes, cells, cellIn, cellUp } = this;
    let group = bucket;
    if (this.pivots.length > 0) {
      group = this.cellGroup[bucket];
      for (let c = bucket; c >= 0; c = cellIn[c]) for (let d = c; d >= 0; d = cellUp[d]) cells.change(d, a, old, v);
    }
    for (let node = group; node !== 0; node = this.parent[node]) {
      this.touch(node);
      nodes.change(node, a, old, v);
    }
    if (!this.rooted) return;
    this.touch(0);
    nodes.change(0, a, old, v);
  }

  /** A row that the filter hides came, went or changed: no total has it, but functions can look it up. */
  private unseen(bucket: number): void {
    const { aggs, nodes } = this;
    for (let a = 0; a < aggs.length; a++) {
      if (typeof aggs[a].kind !== 'function') continue;
      for (let node = this.groupOf(bucket); node !== 0; node = this.parent[node]) {
        this.touch(node);
        nodes.change(node, a, 0, 0);
      }
      if (!this.rooted) continue;
      this.touch(0);
      nodes.change(0, a, 0, 0);
    }
  }

  private join(bucket: number, row: number): void {
    const { nodes, cells, cellIn, cellUp, filedAgg } = this;
    let group = bucket;
    if (this.pivots.length > 0) {
      group = this.cellGroup[bucket];
      for (let c = bucket; c >= 0; c = cellIn[c])
        for (let d = c; d >= 0; d = cellUp[d]) {
          cells.join(d, row, filedAgg);
          if (cells.size[d] === 1 && this.cellGroup[d] === 0) this.columnsVersion++;
        }
    }
    for (let node = group; node !== 0; node = this.parent[node]) {
      this.touch(node);
      nodes.join(node, row, filedAgg);
    }
    this.touch(0);
    if (this.rooted) nodes.join(0, row, filedAgg);
    else nodes.size[0]++;
  }

  private leave(bucket: number, row: number): void {
    const { nodes, cells, cellIn, cellUp, filedAgg } = this;
    let group = bucket;
    if (this.pivots.length > 0) {
      group = this.cellGroup[bucket];
      for (let c = bucket; c >= 0; c = cellIn[c])
        for (let d = c; d >= 0; d = cellUp[d]) {
          cells.leave(d, row, filedAgg);
          if (cells.size[d] === 0 && this.cellGroup[d] === 0) this.columnsVersion++;
        }
    }
    for (let node = group; node !== 0; node = this.parent[node]) {
      this.touch(node);
      nodes.leave(node, row, filedAgg);
    }
    this.touch(0);
    if (this.rooted) nodes.leave(0, row, filedAgg);
    else nodes.size[0]--;
  }

  /** A group's total: a number, null without values, or whatever a custom function returned. */
  aggValue(node: number, a: number): any {
    if (this.whole === null) return this.nodes.value(node, a);
    const twin = this.twinOf(node);
    return twin < 0 ? null : this.whole.nodes.value(twin, a);
  }
  /** How many values are in the total. */
  aggCount(node: number, a: number): number { return this.whole === null ? this.nodes.count(node, a) : this.whole.nodes.count(this.twinOf(node), a); }

  // ── pivot cells ──────────────────────────────────────────────────────────────────────────────
  // A cell is where a group meets a path of pivot keys. The root's own cells double as the list of
  // pivot columns: a column's number is its root cell's, and it exists while that cell has rows.

  private resetCells(): void {
    this.celled.clear();
    this.nCells = 0;
    this.groupCells = [];
    this.cellCells = [];
    this.cellKey = [];
    this.cellValues = [];
    this.cells.rescan.length = 0;
    this.columnsVersion++;
  }

  private addCell(group: number, inside: number, key: string, value: any): number {
    // the same cell one group up comes first, so that a cell's number is always higher than its sources' targets
    let up = -1;
    if (group !== 0) {
      const p = this.parent[group];
      const above = inside < 0 ? -1 : this.cellUp[inside];
      up = this.cellsIn(p, above).get(key) ?? this.addCell(p, above, key, value);
    }
    const id = this.nCells++;
    if (id === this.cellCap) this.growCells();
    this.cellGroup[id] = group;
    this.cellIn[id] = inside;
    this.cellUp[id] = up;
    this.cellColumn[id] = up < 0 ? id : this.cellColumn[up];
    this.cells.clear(id);
    this.cellCells.push(new Map());
    if (up < 0) {
      this.cellKey[id] = key;
      this.cellValues[id] = value;
    }
    this.cellsIn(group, inside).set(key, id);
    return id;
  }

  private growCells(): void {
    const cap = (this.cellCap = Math.max(64, this.cellCap * 2));
    this.cellGroup = grown(this.cellGroup, cap);
    this.cellColumn = grown(this.cellColumn, cap);
    this.cellIn = grown(this.cellIn, cap);
    this.cellUp = grown(this.cellUp, cap);
    this.cells.fit(cap);
  }

  /** Cells by their last key: a group's first level, or the next level inside a cell. */
  private cellsIn(group: number, inside: number): Map<string, number> {
    return inside < 0 ? (this.groupCells[group] ??= new Map()) : this.cellCells[inside];
  }

  private groupFor(row: number): number { return this.home.get(row) ?? (this.flat ? 0 : this.leafFor(row)); }

  /** Where a row is filed: its leaf group, or while pivoting its cell in that group. */
  private bucketFor(row: number): number {
    const { pivots } = this;
    if (this.celled.size > 0 && this.celled.has(row)) return this.rowLeaf[row];
    const group = this.groupFor(row);
    if (pivots.length === 0) return group;
    let cell = -1;
    for (const p of pivots) {
      const value = p.value(row);
      const key = p.key(value, row);
      cell = this.cellsIn(group, cell).get(key) ?? this.addCell(group, cell, key, value);
    }
    return cell;
  }

  private groupOf(bucket: number): number { return this.pivots.length > 0 ? this.cellGroup[bucket] : bucket; }

  /** A group's cell in a pivot column, or -1 when it never had one. */
  private cellOf(node: number, column: number): number {
    if (node === 0) return column;
    const inside = this.cellIn[column];
    const at = inside < 0 ? -1 : this.cellOf(node, inside);
    if (inside >= 0 && at < 0) return -1;
    return (at < 0 ? this.groupCells[node] : this.cellCells[at])?.get(this.cellKey[column]) ?? -1;
  }

  /** The pivot columns with rows inside another one, or on the first level for -1, as first seen. */
  columnsIn(column: number): number[] {
    return this.pivots.length === 0 ? [] : [...this.cellsIn(0, column).values()].filter((c) => this.cells.size[c] > 0);
  }
  keyOfColumn(column: number): string { return this.cellKey[column]; }
  valueOfColumn(column: number): any { return this.cellValues[column]; }
  /**
   * A group's total in a pivot column. Where they share no rows there is none, unless a custom function
   * says otherwise: those run when asked for, over the child groups' values, empty ones included.
   */
  cellValue(node: number, column: number, a: number): any {
    const { kind } = this.aggs[a];
    if (typeof kind === 'function' && !this.holdsRows(node)) {
      const values: any[] = [];
      const lines: number[] = [];
      for (const kid of this.kids[node].slice().sort((x, y) => this.byBirth(x, y))) {
        if (this.nodes.size[kid] === 0) continue;
        if (this.bucket[kid] === 1) {
          const c = this.cellOf(kid, column);
          if (c >= 0) this.listRows((out) => this.collectCell(c, out), a, values, lines);
          continue;
        }
        values.push(this.cellValue(kid, column, a));
        lines.push(-1 - kid);
      }
      return kind(values, node, lines, column);
    }
    const c = this.cellOf(node, column);
    if (c < 0 || this.cells.size[c] === 0) return typeof kind === 'function' ? kind([], node, [], column) : null;
    let v = this.cells.value(c, a);
    if (v === undefined && typeof kind === 'function') {
      const rows: number[] = [];
      this.collectCell(c, rows);
      rows.sort((x, y) => this.ord[x] - this.ord[y]);
      v = kind(rows.map(this.aggs[a].value), node, rows, column);
      this.cells.setCustom(c, a, v);
    }
    return v;
  }
  /** Runs a custom function over a group's values in several pivot columns. */
  totalOver(node: number, columns: number[], as: number[], total: any): any {
    return (this.aggs[as[0]].kind as AggFunc)(columns.flatMap((column) => as.map((a) => this.cellValue(node, column, a))), node, [], total);
  }
  /** The total of several values under the same keys, all of the same built-in kind. */
  cellAcross(node: number, column: number, as: number[]): any {
    const { kind } = this.aggs[as[0]];
    let v: any = null;
    let n = 0;
    for (const a of as) {
      const x = this.cellValue(node, column, a);
      if (x === null) continue;
      const count = kind === 'avg' ? this.cellCount(node, column, a) : 1;
      if (v === null) v = kind === 'avg' ? x * count : x;
      else if (kind === 'min' || kind === 'max') { if (compareValues(x, v) * (kind === 'min' ? 1 : -1) < 0) v = x; }
      else v += x * count;
      n += count;
    }
    return kind === 'avg' && v !== null ? v / n : v;
  }
  cellCount(node: number, column: number, a: number): number {
    const c = this.cellOf(node, column);
    return c < 0 ? 0 : this.cells.count(c, a);
  }

  // ── rows among groups ────────────────────────────────────────────────────────────────────────

  /** Per group with both, how many of its own rows come before each of its groups. */
  private readonly woven = new Map<number, Int32Array | null>();
  /** Where a group's groups go among the rows that are right below it, by their place in `kids`, or null when it has not got both. */
  private weave(node: number): Int32Array | null {
    if (!this.layout.loose || (this.sorts.length === 0 && this.tree === null) || this.holdsRows(node)) return null;
    let cuts = this.woven.get(node);
    if (cuts !== undefined) return cuts;
    const kids = this.kids[node];
    const own = kids[0];
    // the rows of its own are always the first
    if (own === undefined || this.bucket[own] === 0 || this.lines[own] === 0 || kids.length < 2) cuts = null;
    else {
      const n = this.nodes.size[own];
      const rows = new Int32Array(n);
      let m = 0;
      this.eachRun(own, 0, n, (from, a, b) => { rows.set(from.subarray(a, b), m); m += b - a; });
      cuts = new Int32Array(kids.length);
      for (let i = 1, lo = 0; i < kids.length; i++) {
        for (let hi = n; lo < hi; ) {
          const mid = (lo + hi) >>> 1;
          if (this.rowFirst(rows[mid], kids[i])) lo = mid + 1;
          else hi = mid;
        }
        cuts[i] = lo;
      }
    }
    this.woven.set(node, cuts);
    return cuts;
  }
  private rowFirst(row: number, node: number): boolean {
    for (let j = 0; j < this.sorts.length; j++) {
      const { compare, dir } = this.sorts[j];
      const x = this.filed[j][row];
      const y = this.filedNode[j][node];
      const c = compare === null ? compareValues(x, y) : Number(compare(x, y, row, -1 - node)) || 0;
      if (c !== 0) return c * dir < 0;
    }
    return this.tree === null || this.ord[row] < this.placeOf[node]!.rank;
  }
  /** A group's groups that show anything and the runs of its own rows between them, in order: `from` is the first row of a run. */
  private eachPart(node: number, part: (kid: number, from: number, size: number) => boolean | void): void {
    const kids = this.kids[node];
    const cuts = this.weave(node);
    if (cuts === null) {
      for (const kid of kids) if (this.lines[kid] > 0 && part(kid, 0, this.lines[kid]) === true) return;
      return;
    }
    const [own] = kids;
    let from = 0;
    for (let i = 1; i <= kids.length; i++) {
      const to = i < kids.length ? cuts[i] : this.lines[own];
      if (i < kids.length && this.lines[kids[i]] === 0) continue;
      if (to > from && part(own, from, to - from) === true) return;
      from = to;
      if (i < kids.length && part(kids[i], 0, this.lines[kids[i]]) === true) return;
    }
  }

  // ── group order and totals ───────────────────────────────────────────────────────────────────

  /** Files what a group sorts by among its siblings. True if it changed. */
  private fileNode(node: number): boolean {
    let changed = false;
    this.sorts.forEach((s, j) => {
      const v = s.own !== undefined ? s.own(node) : s.agg >= 0 ? (this.nodes.size[node] === 0 && this.tree === null ? null : s.total ? s.total(node) : (s.column ?? -1) >= 0 ? this.cellValue(node, s.column!, s.agg) : this.aggValue(node, s.agg)) : s.levels.includes(this.level[node]) ? this.groupValue[node] : null;
      const xs = (this.filedNode[j] ??= []);
      if (xs[node] !== v) changed = true;
      xs[node] = v;
    });
    return changed;
  }

  private before(a: number, b: number): number {
    const { sorts, filedNode } = this;
    if (this.bucket[a] !== this.bucket[b]) return this.bucket[b] - this.bucket[a];
    for (let j = 0; j < sorts.length; j++) {
      const { compare, dir } = sorts[j];
      const x = filedNode[j][a];
      const y = filedNode[j][b];
      const c = compare === null ? compareValues(x, y) : x == null && y == null ? 0 : Number(compare(x, y, -1 - a, -1 - b)) || 0;
      if (c !== 0) return c * dir;
    }
    return this.byBirth(a, b);
  }

  private keep(node: number): void {
    let n = 0;
    if (!this.holdsRows(node)) for (const kid of this.kids[node]) n += this.kept[kid];
    else if (node !== 0 && this.nodes.size[node] > 0 && this.passTotals!(node)) n = this.nodes.size[node];
    this.kept[node] = n;
  }

  /** Whether a group's children stand in for it. */
  private givesWay(node: number): boolean {
    if (this.bucket[node] === 1) return true;
    const { solo } = this.layout;
    if (solo === 0 || (solo === 2 && this.tree !== null) || (solo === 2 && this.depthOf(node) !== this.groups.length - 1)) return false;
    // what the filter hides counts too
    const own = this.layout.loose && !this.holdsRows(node) ? this.kidOf[node].get('') : undefined;
    return this.held[node] + (own !== undefined && this.alive[own] === 1 ? this.held[own] - 1 : 0) === 1;
  }

  /** What is in a group changed, which decides whether it gives way to an only child. */
  private heldOther(node: number): void {
    // and with that the lines of all it is in
    if (this.layout.solo !== 0) for (let at = node; at !== 0; at = this.parent[at]) this.touch(at);
  }

  /** Recomputes the lines a node shows and hands the difference to its parent. */
  private recountLines(node: number): void {
    let v = 0;
    this.head[node] = this.foot[node] = 0;
    if (this.sizeOf(node) > 0) {
      const keeps = this.layout.keeps?.(node) === true;
      const solo = !keeps && this.givesWay(node);
      const open = this.isOpen(node);
      if (!solo && (keeps || !(this.layout.hideOpen && open))) this.head[node] = 1;
      // one that gives way shows what is in it even when it is closed
      const shows = open || (solo && !(this.rowsHidden && this.holdsRows(node)));
      if (shows && this.bucket[node] === 0) this.foot[node] = this.layout.foot(node);
      v = this.head[node] + (solo || open ? this.inner[node] + Number(this.foot[node] !== 0) : 0);
    }
    this.inner[this.parent[node]] += v - this.lines[node];
    this.lines[node] = v;
  }

  /** In a tree, counts what is in a group and hands the difference to its parent. */
  private tally(node: number): void {
    const p = this.parent[node];
    const row = this.bucket[node] === 1;
    const lone = this.loneIn[node] + Number(!row && this.standsAlone(node));
    this.loneIn[p] += lone - this.lone[node];
    this.lone[node] = lone;
    const size = this.nodes.size[node];
    const full = row ? size : size + lone > 0 ? 1 + this.fullIn[node] : 0;
    this.fullIn[p] += full - this.full[node];
    this.full[node] = full;
  }

  /** Brings rescanned totals, line counts and sibling order up to date. */
  private settleGroups(stay: boolean): void {
    const { touched, resort, level } = this;
    const depth = this.groups.length;
    this.cells.takeRescans((c, a) => this.rescanCell(c, a));
    this.nodes.takeRescans((node, a) => this.rescanNode(node, a));
    // children before parents, so a parent sees its final `inner`
    const count = (node: number) => {
      this.nodeVersion[node]++;
      if (this.holdsRows(node)) this.inner[node] = this.rowsHidden ? 0 : this.nodes.size[node];
      if (this.passTotals !== null) this.keep(node);
      if (this.tree !== null) this.tally(node);
      this.recountLines(node);
      if (stay) this.late.add(node);
      else if (this.fileNode(node)) this.markMoved(node);
    };
    if (this.tree !== null) { for (const node of touched.sort((a, b) => b - a)) if (node !== 0) count(node); }
    else for (let l = depth - 1; l >= 0; l--) for (const node of touched) if (node !== 0 && level[node] === l) count(node);
    if (this.passTotals !== null) this.keep(0);
    if (this.flat) this.inner[0] = this.nodes.size[0];
    if (this.touchedFlag[0] !== 0) this.nodeVersion[0]++;
    for (const node of touched) this.touchedFlag[node] = 0;
    touched.length = 0;
    for (const node of resort) {
      this.resortKids(node);
      this.resortFlag[node] = 0;
    }
    resort.length = 0;
  }

  /** Takes the moved children out, sorts just those, and merges them back from the end. */
  private resortKids(node: number): void {
    const { movedFlag } = this;
    const kids = this.kids[node];
    const moved: number[] = [];
    let keep = 0;
    for (const kid of kids) {
      if (movedFlag[kid] !== 0) moved.push(kid);
      else kids[keep++] = kid;
    }
    moved.sort((a, b) => this.before(a, b));
    let at = kids.length;
    let m = moved.length;
    while (m > 0) {
      if (keep > 0 && this.before(kids[keep - 1], moved[m - 1]) > 0) kids[--at] = kids[--keep];
      else kids[--at] = moved[--m];
    }
    for (const kid of moved) movedFlag[kid] = 0;
  }

  /** Reads one of a group's totals again from its rows, cells or child groups. */
  private rescanNode(node: number, a: number): void {
    const { nodes, cells } = this;
    nodes.clearAgg(node, a);
    if (!this.holdsAny(node)) return;
    if (typeof this.aggs[a].kind === 'function') nodes.setCustom(node, a, this.runCustom(node, a));
    else if (!this.holdsRows(node)) for (const kid of this.kids[node]) nodes.absorb(node, a, nodes, kid);
    else if (this.pivots.length > 0) for (const c of this.cellsIn(node, -1).values()) nodes.absorb(node, a, cells, c);
    else this.collectRun(nodes, node, a);
  }

  private rescanCell(cell: number, a: number): void {
    const { cells } = this;
    const group = this.cellGroup[cell];
    cells.clearAgg(cell, a);
    if (cells.size[cell] === 0) return;
    if (typeof this.aggs[a].kind === 'function') return;
    if (!this.holdsRows(group)) {
      for (const kid of this.kids[group]) {
        const c = this.cellOf(kid, this.cellColumn[cell]);
        if (c >= 0) cells.absorb(cell, a, cells, c);
      }
    } else if (this.cellCells[cell].size > 0) for (const c of this.cellCells[cell].values()) cells.absorb(cell, a, cells, c);
    else this.collectRun(cells, cell, a);
  }

  private collectRun(store: Totals, bucket: number, a: number): void {
    const xs = this.filedAgg[a];
    this.eachRun(bucket, 0, store.size[bucket], (rows, from, to) => { for (let i = from; i < to; i++) store.collect(bucket, a, xs[rows[i]]); });
  }

  /** Adds rows and their values in source order. */
  private listRows(collect: (out: number[]) => void, a: number, values: any[], lines: number[]): void {
    const rows: number[] = [];
    collect(rows);
    for (const row of rows.sort((x, y) => this.ord[x] - this.ord[y])) { values.push(this.aggs[a].value(row)); lines.push(row); }
  }

  /** Runs a custom function over a group's rows or child groups. */
  private runCustom(group: number, a: number): any {
    const f = this.aggs[a].kind as AggFunc;
    if (this.holdsRows(group)) {
      const rows: number[] = [];
      this.collectRows(group, rows);
      rows.sort((x, y) => this.ord[x] - this.ord[y]);
      return f(rows.map(this.aggs[a].value), group, rows, -1);
    }
    const values: any[] = [];
    const lines: number[] = [];
    if (this.tree !== null) {
      const parts: { rank: number; line: number }[] = [];
      for (const kid of this.kids[group]) {
        if (!this.holdsAny(kid)) continue;
        if (this.bucket[kid] === 0) { parts.push({ rank: this.placeOf[kid]!.rank, line: -1 - kid }); continue; }
        const rows: number[] = [];
        this.collectRows(kid, rows);
        for (const row of rows) parts.push({ rank: this.ord[row], line: row });
      }
      for (const { line } of parts.sort((x, y) => x.rank - y.rank)) {
        values.push(line >= 0 ? this.aggs[a].value(line) : this.nodes.value(-1 - line, a));
        lines.push(line);
      }
      return f(values, group, lines, -1);
    }
    for (const kid of this.kids[group].slice().sort((x, y) => this.byBirth(x, y))) {
      if (this.nodes.size[kid] === 0) continue;
      // rows right in a group of groups count one by one
      if (this.bucket[kid] === 1) { this.listRows((out) => this.collectRows(kid, out), a, values, lines); continue; }
      values.push(this.nodes.value(kid, a));
      lines.push(-1 - kid);
    }
    return f(values, group, lines, -1);
  }

  private clearTotals(): void {
    for (let node = 0; node < this.nNodes; node++) {
      this.nodes.clear(node);
      this.inner[node] = this.lines[node] = 0;
      this.lone[node] = this.loneIn[node] = this.full[node] = this.fullIn[node] = 0;
    }
    for (let c = 0; c < this.nCells; c++) this.cells.clear(c);
    this.nodes.rescan.length = this.cells.rescan.length = 0;
  }

  /** Totals the buckets from their rows, then rolls everything up and sorts the groups. */
  private totalUp(rows: Int32Array): void {
    const { nodes, cells, inner, parent, aggs, filedAgg, rowLeaf, cellIn, cellUp, cellGroup, rowsHidden, rooted } = this;
    const w = aggs.length;
    const store = this.pivots.length > 0 ? cells : nodes;
    this.filedNode = this.sorts.map(() => []);
    for (const row of rows) store.size[rowLeaf[row]]++;
    if (!this.flat || rooted)
      for (let a = 0; a < w; a++) {
        if (typeof aggs[a].kind === 'function' || aggs[a].kind === 'count') continue;
        const xs = filedAgg[a];
        for (let i = 0; i < rows.length; i++) store.collect(rowLeaf[rows[i]], a, xs[rows[i]]);
      }
    for (let c = this.nCells - 1; c >= 0; c--) {
      if (cells.size[c] === 0) continue;
      const g = cellGroup[c];
      // only a leaf group's cells add up to the group; higher ones repeat what is below them
      const owns = this.holdsRows(g);
      if (cellUp[c] >= 0) cells.size[cellUp[c]] += cells.size[c];
      if (owns && cellIn[c] >= 0) cells.size[cellIn[c]] += cells.size[c];
      else if (owns) nodes.size[g] += cells.size[c];
      for (let a = 0; a < w; a++) {
        if (typeof aggs[a].kind === 'function') continue;
        if (cellUp[c] >= 0) cells.absorb(cellUp[c], a, cells, c);
        if (owns && cellIn[c] >= 0) cells.absorb(cellIn[c], a, cells, c);
        else if (owns) nodes.absorb(g, a, cells, c);
      }
    }
    for (let node = this.nNodes - 1; node > 0; node--) {
      const p = parent[node];
      if (this.holdsRows(node)) inner[node] = rowsHidden ? 0 : nodes.size[node];
      nodes.size[p] += nodes.size[node];
      this.nodeVersion[node]++;
      for (let a = 0; a < w; a++) {
        if (typeof aggs[a].kind === 'function') nodes.setCustom(node, a, this.holdsAny(node) ? this.runCustom(node, a) : undefined);
        else if (p !== 0 || rooted) nodes.absorb(p, a, nodes, node);
      }
      if (this.passTotals !== null) this.keep(node);
      if (this.tree !== null) this.tally(node);
      this.recountLines(node);
      this.fileNode(node);
    }
    if (rooted && this.holdsAny(0))
      for (let a = 0; a < w; a++) if (typeof aggs[a].kind === 'function') nodes.setCustom(0, a, this.runCustom(0, a));
    if (this.passTotals !== null) this.keep(0);
    this.nodeVersion[0]++;
    if (this.flat) inner[0] = nodes.size[0];
    for (let node = 0; node < this.nNodes; node++) {
      if (this.kids[node].length > 1) this.kids[node].sort((a, b) => this.before(a, b));
      this.touchedFlag[node] = this.movedFlag[node] = this.resortFlag[node] = 0;
    }
    this.touched.length = nodes.rescan.length = cells.rescan.length = this.resort.length = 0;
    this.columnsVersion++;
  }

  // ── reading it ───────────────────────────────────────────────────────────────────────────────
  // Lines are numbered as `row`, or `-1 - node` for a group row. Call `flush` first.

  get nodeCount(): number { return this.nNodes; }
  isAlive(node: number): boolean { return this.alive[node] === 1; }
  /** A group's groups, whatever the filter hides, before sorting. */
  groupsIn(node: number): number[] { return this.holdsRows(node) ? [] : this.kids[node].filter((kid) => this.alive[kid] === 1 && this.bucket[kid] === 0).sort((a, b) => this.byBirth(a, b)); }
  isLowest(node: number): boolean { return this.holdsRows(node); }
  /** Whether anything may hide rows. */
  get filters(): boolean { return this.pass !== null || this.either !== null; }
  /** Whether rows can be right below any group. */
  get loose(): boolean { return this.layout.loose; }
  /** How many rows a group shows, or would if it were open. */
  sizeOf(node: number): number { return this.passTotals === null ? this.nodes.size[node] + this.lone[node] : this.kept[node]; }
  /** How many rows and groups are in a group of a tree, whatever their level. */
  countOf(node: number): number { return this.fullIn[node]; }
  levelOf(node: number): number { return this.level[node]; }
  /** How many groups a group is in, which is its level unless some were skipped. */
  depthOf(node: number): number {
    if (node === 0) return -1;
    if (!this.layout.loose || this.tree !== null) return this.level[node];
    let n = -1;
    for (let at = node; at !== 0; at = this.parent[at]) n++;
    return n;
  }
  /** Whether it only holds the rows of its parent that are in no group. */
  isBucket(node: number): boolean { return this.bucket[node] === 1; }
  /** Whether it shows a header, and where it shows its total row. */
  hasHead(node: number): boolean { return this.head[node] === 1; }
  footAt(node: number): number { return this.foot[node]; }
  /** The same as if it were open. */
  footOpen(node: number): number { return node === 0 ? this.foot[0] : this.layout.foot(node); }
  /** Whether a line is the first one in a group, total rows aside: that is where the label of a hidden header goes. */
  isFirstIn(node: number, line: number): boolean {
    for (let at = line >= 0 ? this.groupOf(this.rowLeaf[line]) : this.parent[nodeOf(line)], first = line; ; at = this.parent[at]) {
      const own = first >= 0 ? this.firstRow(at) === first : this.firstPart(at) === nodeOf(first);
      if (!own || at === 0) return false;
      if (at === node) return true;
      first = -1 - at;
    }
  }
  private firstPart(node: number): number {
    let first = -1;
    this.eachPart(node, (kid) => { first = kid; return true; });
    return first;
  }
  private firstRow(leaf: number): number {
    let row = -1;
    this.eachRun(leaf, 0, 1, (rows, from) => { row = rows[from]; });
    return row;
  }
  parentOf(node: number): number { return this.parent[node]; }
  keyOfNode(node: number): string { return this.groupKey[node]; }
  valueOfNode(node: number): any { return this.groupValue[node]; }
  /** Whether a group's children show. In pivot mode those of the lowest groups never do. */
  isOpen(node: number, ifShown = false): boolean { return this.open[node] !== 0 && (ifShown || !(this.rowsHidden && this.holdsRows(node))); }
  /** The group a row is shown in, 0 when ungrouped, -1 when the filter hides the row. */
  /** Whether a row has the keys of a pivot column, or of one inside it. */
  isUnder(row: number, column: number): boolean {
    if (this.inIndex[row] !== 1) return false;
    for (let c = this.rowLeaf[row]; c >= 0; c = this.cellIn[c]) if (this.cellColumn[c] === column) return true;
    return false;
  }
  leafOf(row: number): number { return this.inIndex[row] === 1 ? this.groupOf(this.rowLeaf[row]) : -1; }

  /** The group a row belongs to, whether or not the filter shows the row. */
  homeOf(row: number): number {
    const node = this.groupOf(this.rowLeaf[row]);
    return this.bucket[node] === 1 ? this.parent[node] : node;
  }

  setOpen(node: number, open: boolean): void {
    this.open[node] = open ? 1 : 0;
    this.nodeVersion[node]++;
    for (let at = node; at !== 0; at = this.parent[at]) this.recountLines(at);
    this.countLines();
  }

  setAllOpen(open: (level: number) => boolean, lowest = true): void {
    // children first: each hands its difference to a parent that has not been counted yet
    for (let node = this.nNodes - 1; node > 0; node--) {
      if (!lowest && this.holdsRows(node)) continue;
      this.open[node] = open(this.depthOf(node)) ? 1 : 0;
      this.nodeVersion[node]++;
      this.recountLines(node);
    }
    this.countLines();
  }

  /** A group's rows, or every shown row for the root, in source order. */
  rowsOf(node: number): number[] {
    const out: number[] = [];
    this.collectRows(node, out);
    return out.sort((a, b) => this.ord[a] - this.ord[b]);
  }

  private collectRows(node: number, out: number[]): void {
    if (!this.holdsRows(node)) {
      for (const kid of this.kids[node]) this.collectRows(kid, out);
      return;
    }
    if (this.pivots.length > 0) for (const c of this.cellsIn(node, -1).values()) this.collectCell(c, out);
    else this.eachRun(node, 0, this.nodes.size[node], (rows, from, to) => { for (let i = from; i < to; i++) out.push(rows[i]); });
  }

  private collectCell(cell: number, out: number[]): void {
    if (this.cellCells[cell].size > 0) for (const c of this.cellCells[cell].values()) this.collectCell(c, out);
    else this.eachRun(cell, 0, this.cells.size[cell], (rows, from, to) => { for (let i = from; i < to; i++) out.push(rows[i]); });
  }

  /** Child lines of a group in display order, whether or not it is open. */
  childrenOf(node: number): number[] {
    if (!this.holdsRows(node)) {
      const kids = this.kids[node].filter((kid) => this.sizeOf(kid) > 0);
      const cuts = this.weave(node);
      if (cuts === null) return kids.flatMap((kid) => (this.bucket[kid] === 1 ? this.childrenOf(kid) : [-1 - kid]));
      const rows = this.childrenOf(kids[0]);
      const all: number[] = [];
      let from = 0;
      this.kids[node].forEach((kid, i) => {
        if (i === 0 || this.sizeOf(kid) === 0) return;
        while (from < cuts[i]) all.push(rows[from++]);
        all.push(-1 - kid);
      });
      while (from < rows.length) all.push(rows[from++]);
      return all;
    }
    const out: number[] = [];
    this.collectRows(node, out);
    if (!this.rowsHidden) return out;
    // the index does not have these in order
    const filed = this.sorts.map((s) => { const xs: any[] = []; for (const row of out) xs[row] = s.value(row); return xs; });
    out.sort((a, b) => this.tie(a, b, this.sorts, filed) || this.ord[a] - this.ord[b]);
    return out;
  }

  /** The group directly in another that has a line, or a hidden header right above it, with the place of its first line, or of the first of the outer one's own rows that go on without a group. `at` is where the outer one's groups start. */
  groupWith(node: number, at: number, line: number): [node: number, at: number] | null {
    if (this.rootOnly || this.holdsRows(node)) return null;
    let hit: [number, number] | null = null;
    this.eachPart(node, (kid, _, n) => {
      if (line < at + n) { hit = [kid, at]; return true; }
      at += n;
    });
    return hit;
  }
  linesOf(node: number): number { return this.lines[node]; }
  /** Where each group in no other starts, and each row that is in none: null when that is every line. The grand total is one of them. */
  starts(): number[] | null {
    if (this.rootOnly || this.holdsRows(0)) return null;
    const out: number[] = [];
    let at = 0;
    if (this.foot[0] === 1) out.push(at++);
    this.eachPart(0, (kid, _, n) => {
      if (this.bucket[kid] === 1) for (let i = 0; i < n; i++) out.push(at + i);
      else out.push(at);
      at += n;
    });
    if (this.foot[0] === 2) out.push(at);
    return out;
  }

  /** The lines from `first` on, at most `count`; valid until the next call. */
  window(first: number, count: number, _peek = false): Int32Array {
    if (this.rootOnly) return Int32Array.from(first === 0 && count > 0 && this.displayed > 0 ? [-1] : []);
    if (count > this.win.length) this.win = new Int32Array(count * 2);
    this.nWin = 0;
    this.want = count;
    this.skip = first;
    this.walk(0);
    return this.win.subarray(0, this.nWin);
  }

  /** Appends the lines below `node` to the window, after passing over `skip` of them. */
  private walk(node: number): void {
    if (this.foot[node] === 1) this.put(footOf(node));
    this.walkInside(node);
    if (this.foot[node] === 2) this.put(footOf(node));
  }
  private put(line: number): void {
    if (this.skip > 0) this.skip--;
    else if (this.nWin < this.want) this.win[this.nWin++] = line;
  }
  private walkInside(node: number): void {
    if (this.holdsRows(node)) {
      this.putRows(node, 0, this.nodes.size[node]);
      return;
    }
    this.eachPart(node, (kid, from, size) => {
      if (this.nWin >= this.want) return true;
      if (size <= this.skip) this.skip -= size;
      else if (this.bucket[kid] === 1) this.putRows(kid, from, size);
      else {
        if (this.head[kid] === 1) this.put(-1 - kid);
        if (size > this.head[kid]) this.walk(kid);
      }
    });
  }
  /** Some of a lowest group's rows. */
  private putRows(node: number, from: number, size: number): void {
    if (this.skip >= size) {
      this.skip -= size;
      return;
    }
    const { skip } = this;
    this.skip = 0;
    const take = Math.min(size - skip, this.want - this.nWin);
    if (take > 0) this.eachRun(node, from + skip, take, (rows, a, b) => {
      for (let i = a; i < b; i++) this.win[this.nWin++] = rows[i];
    });
  }

  /** Which line shows a row (or `-1 - node`), or -1 when none does. */
  positionOf(id: number): number {
    if (id === -1) return this.rootOnly && this.displayed > 0 ? 0 : -1;
    if (id >= 0 && this.rowsHidden) return -1;
    const top = this.foot[0] === 1 ? 1 : 0;
    let node: number;
    let at = 0;
    if (id >= 0) {
      if (this.inIndex[id] !== 1) return -1;
      node = this.rowLeaf[id];
      const k = this.primary(id);
      let o = this.findBlock(node, k, id);
      const { blocks, rowLeaf } = this;
      at = this.rankIn(blocks[o], node, k, id) - 1;
      // a date may have been changed itself since it was sorted
      if (blocks[o].rows[at] !== id) {
        o = blocks.findIndex((b) => (at = b.rows.subarray(0, b.n).indexOf(id)) >= 0);
        if (o < 0) return -1;
      }
      for (let i = o - 1; i >= 0; i--) {
        const b = blocks[i];
        if (rowLeaf[b.rows[0]] === node) at += b.n;
        else {
          let from = b.n;
          while (from > 0 && rowLeaf[b.rows[from - 1]] === node) from--;
          at += b.n - from;
          break;
        }
      }
      // rows of an earlier group in the same block
      if (node !== 0) {
        let from = 0;
        while (rowLeaf[blocks[o].rows[from]] < node) from++;
        at -= from;
      }
      if (node === 0) return at + top;
      if (this.lines[node] <= this.head[node]) return -1;
      at += this.above(node);
    } else {
      node = nodeOf(id);
      if (isFoot(id)) {
        if (node >= this.nNodes || this.foot[node] === 0) return -1;
        if (node === 0) return top === 1 ? 0 : this.displayed - 1;
        at = this.foot[node] === 1 ? this.head[node] : this.lines[node] - 1;
      } else if (this.sizeOf(node) === 0 || this.head[node] === 0) return -1;
    }
    for (;;) {
      const p = this.parent[node];
      // a run of the rows that are in no group of `p` starts with the row at `from`
      const own = this.bucket[node] === 1 ? at : -1;
      this.eachPart(p, (kid, from, n) => {
        if (kid === node && own < from + n) return true;
        if (kid !== node) at += n;
      });
      if (p === 0) return at + top;
      if (this.lines[p] <= this.head[p]) return -1;
      at += this.above(p);
      node = p;
    }
  }
  /** Lines a group has before those of its children. */
  private above(node: number): number { return this.head[node] + Number(this.foot[node] === 1); }
}
