import type { Column } from './columns';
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
  get onTotals(): boolean { return (this.grid.pivotMode || this.grid.totalsPass) && !this.grid.options.applyQuickFilterBeforePivotOrAgg; }

  private columns(): Column<T>[] {
    const { grid, onTotals } = this;
    const all = onTotals && grid.pivotMode ? grid.pivotColumnsMade : grid.columns;
    const auto = [...all, ...grid.autoColumns.filter((c) => onTotals || c.ownValues || grid.tree !== null)];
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
  rowTest(totals = false): ((node: RowNode<T>) => boolean) | null {
    if (!this.on || (this.onTotals !== totals && this.grid.tree === null)) return null;
    const cols = this.columns();
    const read = (node: RowNode<T>) => cols.map((c) => this.say(c, node, this.filters.value(c, node)));
    if (!this.grid.options.cacheQuickFilter) return (node) => this.passes(() => read(node));
    return (node) => {
      let text = this.cache.get(node);
      if (text === undefined) this.cache.set(node, text = read(node).filter((t) => t !== null).join('\n'));
      return this.passes(() => [text!]);
    };
  }
  /** The same for a group of a tree, whose totals count when filters look at these at all. */
  groupTest(total: (node: RowNode<T>, c: Column<T>) => any): ((node: RowNode<T>) => boolean) | null {
    if (!this.on) return null;
    const cols = this.columns().filter((c) => c.aggFunc === null || this.onTotals);
    return (node) => this.passes(() => cols.map((c) => this.say(c, node, c.aggFunc !== null ? total(node, c) : this.filters.value(c, node))));
  }
  totalTest(total: (n: number, c: Column<T>) => any): ((n: number) => boolean) | null {
    if (!this.on || !this.onTotals) return null;
    const cols = this.columns();
    // a group goes by its own key, also where a column repeats that of the group around it
    const key = (node: RowNode<T>, c: Column<T>) => (this.grid.groupIn(node, c)?.node.tree === node.tree ? c.value(node) : null);
    return (n) => { const node = this.grid.groupNode(n); return this.passes(() => cols.map((c) => this.say(c, node, c.auto ? key(node, c) : total(n, c)))); };
  }
}
