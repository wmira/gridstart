import { AUTO_COLUMN, type Column } from './columns';
import type { Filters } from './filtering';
import type { Grid } from './grid';
import type { RowNode } from './node';
import { warnOnce } from './warn';

/** Rows with every word of a text somewhere in their columns. */
export class QuickFilter<T = any> {
  private text: string | null = null;
  private parts: string[] = [];
  private parser: any;
  private matcher: any;
  /** What the rows say, when they are to be read only once. */
  private cache = new WeakMap<RowNode<T>, string>();

  constructor(private grid: Grid<T>, private filters: Filters<T>) { this.take(); }

  get on(): boolean { return this.text !== null; }
  /** Takes over the options. True if that makes it another filter. */
  take(): boolean {
    const { quickFilterText, quickFilterParser, quickFilterMatcher } = this.grid.options;
    const { parser, matcher } = this;
    const before = this.text;
    if (quickFilterText != null && typeof quickFilterText !== 'string') warnOnce('quickFilterText takes only text');
    else this.text = quickFilterText ? quickFilterText.toUpperCase() : null;
    this.parser = quickFilterParser;
    this.matcher = quickFilterMatcher;
    const other = parser !== quickFilterParser || matcher !== quickFilterMatcher;
    if (before === this.text && !other) return false;
    this.parts = this.text === null ? [] : quickFilterParser ? quickFilterParser(this.text) : this.text.split(' ');
    return true;
  }
  forget(node?: RowNode<T>): void { if (node) this.cache.delete(node); else this.cache = new WeakMap(); }

  /** Whether it goes by totals: what there is to see in pivot mode. */
  get onTotals(): boolean { return this.grid.pivotMode && !this.grid.options.applyQuickFilterBeforePivotOrAgg; }

  private columns(): Column<T>[] {
    const { grid, onTotals } = this;
    const all = onTotals ? grid.pivotColumnsMade : grid.columns;
    const auto = grid.groupColumns.length > 0 && grid.autoColumn && (onTotals || grid.autoColumn.ownValues) ? [...all, grid.autoColumn] : all;
    return grid.options.includeHiddenColumnsInQuickFilter ? auto : auto.filter((c) => !c.hide || c.rowGroup);
  }
  private say(col: Column<T>, node: RowNode<T>, value: any): string | null {
    const { getQuickFilterText } = col.colDef;
    const v = getQuickFilterText ? getQuickFilterText({ ...col.params(node), value } as any) : value;
    return v == null || v === '' ? null : String(v).toUpperCase();
  }
  private passes(texts: () => (string | null)[]): boolean {
    const { parts, matcher } = this;
    const all = texts().filter((t): t is string => t !== null);
    return matcher ? matcher(parts, all.join('\n')) === true : parts.every((p) => all.some((t) => t.includes(p)));
  }
  rowTest(): ((node: RowNode<T>) => boolean) | null {
    if (!this.on || this.onTotals) return null;
    const cols = this.columns();
    const read = (node: RowNode<T>) => cols.map((c) => this.say(c, node, this.filters.value(c, node)));
    if (!this.grid.options.cacheQuickFilter) return (node) => this.passes(() => read(node));
    return (node) => {
      let text = this.cache.get(node);
      if (text === undefined) this.cache.set(node, text = read(node).filter((t) => t !== null).join('\n'));
      return this.passes(() => [text!]);
    };
  }
  totalTest(total: (n: number, c: Column<T>) => any): ((n: number) => boolean) | null {
    if (!this.on || !this.onTotals) return null;
    const cols = this.columns();
    return (n) => { const node = this.grid.groupNode(n); return this.passes(() => cols.map((c) => this.say(c, node, c.colId === AUTO_COLUMN ? node.groupValue : total(n, c)))); };
  }
}
