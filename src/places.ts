import type { Grid } from './grid';
import type { RowNode } from './node';
import { warnOnce } from './warn';

/** What a row is taken to be high until `getRowHeight` is asked, which goes by the theme and not by `rowHeight`, as in AG Grid. */
const GUESS = 42;
/** The most that a line of text is high, whatever the row is: in a higher one it stays at the top. */
const LINE = 39;

/** Where the lines on display are: which there are, how high each is, and how far down. */
export class Places<T = any> {
  /** How far down each line starts and, last, where the final one ends. Null while all are of one height, which needs no list. */
  private tops: Float64Array | null = null;
  /** Whether any row may have a height of its own. */
  private varied = false;
  private seen = -1;
  private stale = true;

  constructor(private grid: Grid<T>) {}

  /** The heights have to be looked at again. `ask` also asks the page for them again, once the rows are in view. */
  changed(ask = false): void {
    this.varied ||= this.asks;
    this.stale = true;
    // until then they stay as they are
    if (ask && this.varied) for (const n of this.grid.everyNode()) if (n.sized) { if (this.asks) n.tall ??= this.grid.rowHeight; n.sized = false; }
  }
  private get asks(): boolean { return typeof this.grid.options.getRowHeight === 'function'; }
  /** How high a row is, as far as that is known. */
  of(n: RowNode<T> | undefined): number { return Math.max(n?.content ?? 0, n?.tall ?? (n?.sized || !this.asks ? this.grid.rowHeight : GUESS)); }
  /** The height of a line of text in a row. */
  lineOf(n: RowNode<T>): number { return Math.min(LINE, this.asks ? (n.tall ?? GUESS) - 2 : this.grid.rowHeight); }
  /** Rows are no longer as high as what is in them. */
  release(): void { for (const n of this.grid.everyNode()) n.content = 0; this.grid.heightsChanged(); }
  /** A row got a height of its own. */
  vary(): void { this.varied = true; }

  /** Whether they are not all of the usual height. */
  get uneven(): boolean { this.follow(); return this.tops !== null; }

  private follow(): void {
    const { grid } = this;
    const e = grid.synced();
    if (!this.varied && !(this.varied = this.asks)) { this.tops = null; return; }
    if (this.tops !== null && !this.stale && this.seen === grid.flushes) return;
    this.seen = grid.flushes;
    this.stale = false;
    const n = e.displayed;
    if (this.tops === null || this.tops.length <= n) this.tops = new Float64Array(n + 1 + (n >> 2));
    const { tops } = this;
    const usual = grid.rowHeight;
    const guess = this.asks ? GUESS : usual;
    const lines = e.window(0, n);
    let y = 0;
    for (let i = 0; i < n; i++) {
      tops[i] = y;
      const n = grid.made(lines[i]);
      const h = n?.tall ?? (n?.sized ? usual : guess);
      y += n !== undefined && n.content > h ? n.content : h;
    }
    tops[n] = y;
  }

  get count(): number { return this.grid.synced().displayed; }
  window(first: number, count: number): Int32Array { return this.grid.synced().window(first, count); }
  lineAt(i: number): number { return this.window(i, 1)[0]; }
  positionOf(line: number): number { return this.grid.synced().positionOf(line); }

  top(i: number): number { this.follow(); return this.tops === null ? i * this.grid.rowHeight : this.tops[i]; }
  height(i: number): number { this.follow(); return this.tops === null ? this.grid.rowHeight : this.tops[i + 1] - this.tops[i]; }
  get whole(): number { return this.top(this.count); }
  /** The line at a height, or the nearest; -1 when there are none. */
  at(y: number): number {
    this.follow();
    const n = this.count;
    if (this.tops === null) return Math.min(Math.max(0, Math.floor(y / this.grid.rowHeight)), n - 1);
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.tops[mid] <= y) lo = mid; else hi = mid - 1;
    }
    return n === 0 ? -1 : lo;
  }

  /** Asks for the heights of the lines from one place to another that were not asked for yet. True if any changed. */
  settle(from: number, to: number): boolean {
    this.follow();
    if (this.tops === null || this.count === 0) return false;
    let news = false;
    for (;;) {
      const first = this.at(from);
      let more = false;
      for (const line of this.window(first, this.at(to) - first + 1).slice()) more = this.size(this.grid.nodeAt(line)) || more;
      if (!more) return news;
      news = this.stale = true;
      this.follow();
    }
  }
  /** Asks for the height of one line, if that was not done yet. True if it changed. */
  settleLine(i: number): boolean { return this.tops !== null && this.size(this.grid.nodeAt(this.lineAt(i))) && (this.stale = true); }

  /** Finds out how high a row is, once. True if that is another height than it was taken for. */
  size(n: RowNode<T>): boolean {
    if (n.sized) return false;
    const before = n.rowHeight;
    n.sized = true;
    n.tall = this.asked(n);
    return n.rowHeight !== before;
  }
  private asked(node: RowNode<T>): number | null {
    const { options: { getRowHeight, context }, api } = this.grid;
    const h = getRowHeight?.({ node, data: node.data, api, context });
    if (typeof h !== 'number' || !Number.isFinite(h)) return null;
    if (h === 0) warnOnce('getRowHeight cannot give 0; use a filter to hide rows');
    return Math.max(1, h);
  }
}
