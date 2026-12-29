import type { Column } from './columns';
import type { Grid } from './grid';
import type { ColGroupDef, HeaderLocation } from './types';

/** A group of columns as defined, or as made for a pivot key. Neighbouring columns of it share a header. */
export class ColumnGroup<T = any> {
  readonly isColumn = false;
  children: (Column<T> | ColumnGroup<T>)[] = [];
  parent: ColumnGroup<T> | null = null;
  expanded: boolean;

  constructor(readonly groupId: string, public def: ColGroupDef<T>, private grid?: Grid<T>) { this.expanded = def.openByDefault === true; }

  get level(): number { return this.parent === null ? 0 : this.parent.level + 1; }

  /** Whether opening it changes anything: some child shows only when open or closed, and either way something shows. */
  get expandable(): boolean {
    let open = false;
    let closed = false;
    let changes = false;
    for (const c of this.children) {
      if (!c.isVisible()) continue;
      const show = showOf(c);
      if (show !== 'closed') open = true;
      if (show !== 'open') closed = true;
      if (show !== undefined) changes = true;
    }
    return open && closed && changes;
  }

  /** What it is called in some place, for definitions that make a difference. */
  nameAt(location: HeaderLocation): string {
    const { headerValueGetter: f, headerName = '' } = this.def;
    return typeof f === 'function' ? String(f({ colDef: this.def, columnGroup: this, providedColumnGroup: this, column: null, location, api: this.grid?.api, context: this.grid?.options.context } as any) ?? '') : headerName;
  }

  getGroupId(): string { return this.groupId; }
  getId(): string { return this.groupId; }
  getColGroupDef(): ColGroupDef<T> { return this.def; }
  getChildren(): (Column<T> | ColumnGroup<T>)[] { return this.children; }
  getLeafColumns(): Column<T>[] { return this.children.flatMap((c) => (c.isColumn ? [c as Column<T>] : (c as ColumnGroup<T>).getLeafColumns())); }
  getOriginalParent(): ColumnGroup<T> | null { return this.parent; }
  getLevel(): number { return this.level; }
  getColumnGroupShow(): 'open' | 'closed' | undefined { return this.def.columnGroupShow; }
  isExpandable(): boolean { return this.expandable; }
  isExpanded(): boolean { return this.expanded; }
  isVisible(): boolean { return this.children.some((c) => c.isVisible()); }
  isPadding(): boolean { return false; }
  isResizable(): boolean { return this.getLeafColumns().some((c) => c.isResizable()); }
}

/** Whether every group that wants its columns side by side has them so in this order. */
export function married<T>(order: Column<T>[], groups: Iterable<ColumnGroup<T>>): boolean {
  let at: Map<Column<T>, number> | null = null;
  for (const g of groups) {
    if (!g.def.marryChildren) continue;
    at ??= new Map(order.map((c, i) => [c, i]));
    const places = g.getLeafColumns().map((c) => at!.get(c) ?? -1);
    if (Math.max(...places) - Math.min(...places) > places.length - 1) return false;
  }
  return true;
}

/** Groups with those inside them first. */
export function inner<T>(groups: ColumnGroup<T>[]): ColumnGroup<T>[] {
  const under = new Map<ColumnGroup<T> | null, ColumnGroup<T>[]>();
  for (const g of groups) under.set(g.parent, [...(under.get(g.parent) ?? []), g]);
  const visit = (g: ColumnGroup<T>): ColumnGroup<T>[] => [...(under.get(g) ?? []).flatMap(visit), g];
  return (under.get(null) ?? []).flatMap(visit);
}

const showOf = (c: Column | ColumnGroup) => (c.isColumn ? (c as Column).colDef : (c as ColumnGroup).def).columnGroupShow;

/** A run of neighbouring columns of one group. A group split by other columns has several, told apart by `part`. */
export interface HeaderGroup<T = any> { group: ColumnGroup<T>; part: number; columns: Column<T>[] }

/** Leaves out what closed groups hide, and puts the rest under group headers, one list per level. Several calls for one header share `rows` and `parts`. */
export function arrange<T>(cols: Column<T>[], rows: HeaderGroup<T>[][], parts: Map<ColumnGroup<T>, number>): Column<T>[] {
  const columns: Column<T>[] = [];
  if (cols.every((c) => c.group === null)) return cols;
  const expandable = new Map<ColumnGroup<T>, boolean>();
  let run: HeaderGroup<T>[] = [];
  for (const c of cols) {
    const chain: ColumnGroup<T>[] = [];
    for (let g = c.group; g !== null; g = g.parent) chain.unshift(g);
    let shared = 0;
    while (shared < chain.length && run[shared]?.group === chain[shared]) shared++;
    run = run.slice(0, shared);
    for (const group of chain.slice(shared)) {
      const part = parts.get(group) ?? 0;
      parts.set(group, part + 1);
      run.push({ group, part, columns: [] });
    }
    const shown = chain.every((g, i) => {
      const show = showOf(chain[i + 1] ?? c);
      if (show === undefined) return true;
      if (!expandable.has(g)) expandable.set(g, g.expandable);
      return !expandable.get(g) || (show === 'open') === g.expanded;
    });
    if (!shown) continue;
    columns.push(c);
    run.forEach((h, level) => {
      if (h.columns.length === 0) (rows[level] ??= []).push(h);
      h.columns.push(c);
    });
  }
  return columns;
}
