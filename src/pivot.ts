import { Column } from './columns';
import { compareValues, type Engine } from './engine';
import type { Grid } from './grid';
import { ColumnGroup } from './groups';
import type { ColDef, ColGroupDef } from './types';

/** The columns a pivot makes out of the data, in display order and in that of their keys (`made`), and the groups they are under. `ids` and `owners` say which keys have which id. */
export interface PivotResult<T = any> {
  /** As shown, and as defined. */
  columns: Column<T>[]; made: Column<T>[];
  byId: Map<string, Column<T>>; groups: Map<string, ColumnGroup<T>>; ids: Map<string, string>; owners: Map<string, string>;
  prefix: string; values: Column<T>[];
  /** Only row totals, made for other pivot columns while there were no keys: the first keys settle their place. */
  unplaced: boolean;
}

/** What a value column's definition says about the value column itself, not about what is made from it. */
const OWN: (keyof ColDef)[] = ['field', 'valueGetter', 'valueSetter', 'hide', 'initialHide',
  'rowGroup', 'initialRowGroup', 'rowGroupIndex', 'initialRowGroupIndex', 'aggFunc', 'initialAggFunc',
  'pivot', 'initialPivot', 'pivotIndex', 'initialPivotIndex', 'pivotComparator', 'pivotSort', 'initialPivotSort', 'columnGroupShow'];

/** A full set of keys, and its number in the engine. */
interface Leaf { x: number; keys: string[] }

/**
 * Columns for the pivot keys that have rows now. Columns that were there before stay the same objects,
 * with their width, sort and place; `redefine` gives them their definitions again. Null when there
 * would be more than `pivotMaxGeneratedColumns`.
 */
export function buildPivot<T>(grid: Grid<T>, engine: Engine, before: PivotResult<T> | null, values: Column<T>[], redefine: boolean, reorder: boolean, back: boolean): PivotResult<T> | null {
  const { options, pivotColumns } = grid;
  const { pivotColumnGroupTotals: totalsAt, pivotRowTotals: rowTotalsAt, pivotMaxGeneratedColumns: max = -1, pivotDefaultExpanded: open = 0 } = options;
  const depth = pivotColumns.length;
  const prefix = pivotColumns.map((c) => c.colId).join('-');
  // fixed groups show everything, so there is nothing for a closed group's total to stand in for
  const expandable = !options.suppressExpandablePivotGroups;
  const single = options.removePivotHeaderRowWhenSingleValueColumn === true && values.length === 1;
  const columns: Column<T>[] = [];
  const byId = new Map<string, Column<T>>();
  const groups = new Map<string, ColumnGroup<T>>();
  const ids = new Map<string, string>();
  const owners = new Map<string, string>();
  /** Keys may hold dashes, so different paths can spell the same id. Whoever has it keeps it. */
  const claim = (want: string, keys: string[]): string => {
    const path = [want, ...keys].join('\0');
    let id = ids.get(path) ?? before?.ids.get(path);
    for (let i = 0; id === undefined; i++) {
      const free = i === 0 ? want : `${want}_${i}`;
      if (!owners.has(free) && !before?.owners.has(free)) id = free;
    }
    ids.set(path, id);
    owners.set(id, path);
    return id;
  };

  const group = (want: string, def: ColGroupDef<T>, parent: ColumnGroup<T> | null, opened: boolean): ColumnGroup<T> => {
    const id = claim(want, def.pivotKeys!);
    let g = before?.groups.get(id);
    if (!g || redefine) {
      def.groupId = id;
      options.processPivotResultColGroupDef?.(def);
      if (g) g.def = def;
      else {
        g = new ColumnGroup<T>(id, def, grid);
        g.expanded = def.openByDefault ?? opened;
      }
    }
    g.children = [];
    g.parent = parent;
    parent?.children.push(g);
    groups.set(id, g);
    return g;
  };

  const column = (want: string, keys: string[], value: Column<T> | null, at: number, parent: ColumnGroup<T> | null, total: '' | 'group' | 'row', show?: 'open' | 'closed', title?: string, over: Leaf[] = [], of: Column<T>[] = value ? [value] : []): Column<T> => {
    const id = claim(want, keys);
    let c = before?.byId.get(id);
    const totalled = total === '' ? undefined : over.flatMap((leaf) => of.map((v) => claim(leafId(leaf.keys, v), leaf.keys)));
    if (!c || redefine) {
      const def: ColDef<T> = { ...value?.colDef };
      for (const k of OWN) delete def[k];
      def.colId = id;
      def.headerName = title ?? value?.name ?? '-';
      def.pivotKeys = keys;
      if (value) {
        def.pivotValueColumn = value;
        def.valueFormatter = value.formatter;
        // pinned rows have what is in their data by the name of the column, as it is
        const field = def.field = id.replace(/^PivotRowTotal_/, '');
        def.valueGetter = ({ data }) => (data as any)?.[field];
      }
      if (show) def.columnGroupShow = show;
      if (totalled) def.pivotTotalColumnIds = totalled;
      options.processPivotResultColDef?.(def);
      if (c) c.redefine(null, def);
      else c = new Column<T>(grid, id, null, def);
      c.pivotKeys = keys;
      c.valueColumn = value;
      c.total = total;
      c.aggInTitle = title === undefined || total === 'group';
      c.dataType = value?.dataType ?? null;
    }
    else if (totalled) c.colDef.pivotTotalColumnIds = totalled;
    c.parts = over.map((leaf) => leaf.x);
    c.over = of;
    c.at = at;
    c.group = parent;
    parent?.children.push(c);
    byId.set(id, c);
    columns.push(c);
    return c;
  };

  const sorted = (level: number, xs: number[]): number[] => {
    const by = pivotColumns[level];
    const dir = by.pivotSort === undefined ? 'asc' : by.pivotSort;
    if (dir === null) return xs;
    const compare = by.colDef.pivotComparator;
    const way = dir === 'desc' ? -1 : 1;
    return xs.sort((a, b) => way * (compare ? Number(compare(engine.keyOfColumn(a), engine.keyOfColumn(b))) || 0 : compareValues(engine.keyOfColumn(a), engine.keyOfColumn(b))));
  };

  const tooMany = () => max >= 0 && columns.length > max;
  const leafId = (keys: string[], v: Column<T> | null) => `pivot_${prefix}_${keys.join('-')}_${v?.colId ?? ''}`;
  const leavesOf = (inside: number, level: number, above: string[]): Leaf[] => sorted(level, engine.columnsIn(inside)).flatMap((x) => {
    const keys = [...above, engine.keyOfColumn(x)];
    return level === depth - 1 ? [{ x, keys }] : leavesOf(x, level + 1, keys);
  });
  // one total for all values only makes sense when they are totalled the same way
  const alike = values.length > 0 && values.every((v) => v.aggFunc === values[0].aggFunc);
  /** The total of a group next to what is in it, where it says something that doesn't. */
  const groupTotal = (inside: number, over: Leaf[], above: string[], parent: ColumnGroup<T>, inIt: number) => {
    if (alike && inIt > 1) column(`pivot_${prefix}_${above.join('-')}_`, above, values[0], inside, parent, 'group', expandable ? undefined : 'open', 'Total', over, values);
  };
  const visit = (inside: number, level: number, above: string[], parent: ColumnGroup<T> | null): void => {
    const totals = () => {
      if (parent === null || (!expandable && !totalsAt)) return;
      const over = leavesOf(inside, level, above);
      if (totalsAt) groupTotal(inside, over, above, parent, engine.columnsIn(inside).length);
      else for (const v of values) column(`pivot_${prefix}_${above.join('-')}_${v.colId}`, above, v, inside, parent, 'group', 'closed', undefined, over);
    };
    const show = 'open';
    if (totalsAt === 'before') totals();
    for (const x of sorted(level, engine.columnsIn(inside))) {
      if (tooMany()) return;
      const keys = [...above, engine.keyOfColumn(x)];
      const path = keys.join('-');
      const headerName = engine.keyOfColumn(x);
      const leaf = level === depth - 1;
      if (leaf && single) { column(leafId(keys, values[0]), keys, values[0], x, parent, '', show, headerName); continue; }
      const g = group(`pivotGroup_${prefix}_${path}`, { headerName, pivotKeys: keys, children: [], columnGroupShow: show }, parent, open < 0 || level < open);
      if (!leaf) visit(x, level + 1, keys, g);
      // without a value column the keys still show, over an empty column each
      else {
        const total = () => groupTotal(x, [{ x, keys }], keys, g, values.length);
        if (totalsAt === 'before') total();
        for (const v of values.length > 0 ? values : [null]) column(leafId(keys, v), keys, v, x, g, '', show);
        if (totalsAt && totalsAt !== 'before') total();
      }
    }
    if (totalsAt !== 'before') totals();
  };
  const rowTotals = () => {
    const over = leavesOf(-1, 0, []);
    for (const v of values) {
      const g = single ? null : group(`PivotRowTotal__pivotGroup_${v.colId}`, { headerName: '', pivotKeys: [], children: [] }, null, false);
      column(`PivotRowTotal_pivot_${prefix}__${v.colId}`, [], v, -1, g, 'row', undefined, undefined, over);
    }
  };
  if (rowTotalsAt === 'before') rowTotals();
  visit(-1, 0, [], null);
  if (rowTotalsAt === 'after') rowTotals();
  if (tooMany()) return null;

  // row totals that came to be while there were no keys have no place of their own yet
  const keyless = (r: PivotResult<T>) => r.made.every((c) => c.total === 'row');
  const unplaced = before !== null && keyless(before) && columns.every((c) => c.total === 'row') && values.length === before.values.length && values.every((v, i) => v === before.values[i]) && (before.unplaced || before.prefix !== prefix);
  // a strict order is made anew with each change, but columns that come back are where they were
  const stay = before === null || before.unplaced || (options.enableStrictPivotColumnOrder && (reorder || !back)) ? [] : before.columns.filter((c) => byId.get(c.colId) === c);
  if (reorder && stay.length > 0) return { columns: sortKeys(join(stay, columns), columns), made: columns, byId, groups, ids, owners, prefix, values, unplaced };
  return { columns: stay.length > 0 ? join(stay, columns) : columns, made: columns, byId, groups, ids, owners, prefix, values, unplaced };
}

/** Columns for fields that a server made, named by the pivot keys and the value column with a separator in between. */
export function pivotFromFields<T>(grid: Grid<T>, fields: string[], before: PivotResult<T> | null, redefine: boolean): PivotResult<T> {
  const { options, valueColumns } = grid;
  const by = options.serverSidePivotResultFieldSeparator ?? '_';
  const open = options.pivotDefaultExpanded ?? 0;
  const columns: Column<T>[] = [];
  const byId = new Map<string, Column<T>>();
  const groups = new Map<string, ColumnGroup<T>>();
  for (const field of fields) {
    // a value column may have the separator in its own name
    const value = valueColumns.filter((v) => field === v.colId || field.endsWith(by + v.colId)).sort((a, b) => b.colId.length - a.colId.length)[0] ?? null;
    const parts = (value === null ? field : field.slice(0, -(value.colId.length + by.length))).split(by);
    const keys = value === null ? parts.slice(0, -1) : parts;
    let parent: ColumnGroup<T> | null = null;
    keys.forEach((key, i) => {
      const id = `pivotGroup_${keys.slice(0, i + 1).join(by)}`;
      let g = groups.get(id);
      if (g === undefined) {
        g = before?.groups.get(id);
        if (g === undefined || redefine) {
          const def: ColGroupDef<T> = { headerName: key, groupId: id, pivotKeys: keys.slice(0, i + 1), children: [] };
          options.processPivotResultColGroupDef?.(def);
          if (g) g.def = def; else { g = new ColumnGroup<T>(id, def, grid); g.expanded = def.openByDefault ?? (open < 0 || i < open); }
        }
        g.children = [];
        g.parent = parent;
        parent?.children.push(g);
        groups.set(id, g);
      }
      parent = g;
    });
    let c = before?.byId.get(field);
    if (c === undefined || redefine) {
      const def: ColDef<T> = { ...value?.colDef };
      for (const k of OWN) delete def[k];
      Object.assign(def, { colId: field, headerName: value?.name ?? parts[parts.length - 1], pivotKeys: keys, field });
      def.valueGetter = ({ data }) => (data as any)?.[field];
      if (value) { def.pivotValueColumn = value; def.valueFormatter = value.formatter; }
      options.processPivotResultColDef?.(def);
      if (c) c.redefine(null, def); else c = new Column<T>(grid, field, null, def);
      c.pivotKeys = keys;
      c.valueColumn = value;
      c.aggInTitle = true;
      c.dataType = value?.dataType ?? null;
    }
    c.group = parent;
    (parent as ColumnGroup<T> | null)?.children.push(c);
    byId.set(field, c);
    columns.push(c);
  }
  // those that were there stay where they are
  const stay = before === null || options.enableStrictPivotColumnOrder ? [] : before.columns.filter((c) => byId.get(c.colId) === c);
  return { columns: stay.length > 0 ? join(stay, columns) : columns, made: columns, byId, groups, ids: new Map(), owners: new Map(), prefix: '', values: valueColumns, unplaced: false };
}

/** Puts the pivot keys in their new order, and leaves the columns under one key in the order they had. */
function sortKeys<T>(had: Column<T>[], all: Column<T>[]): Column<T>[] {
  const under = new Map<string, Column<T>[]>();
  const keyOf = (c: Column<T>) => c.total === 'row' ? c.colId : JSON.stringify(c.pivotKeys);
  for (const c of had) { const list = under.get(keyOf(c)); if (list) list.push(c); else under.set(keyOf(c), [c]); }
  return all.map((c) => under.get(keyOf(c))!.shift()!);
}

/**
 * Leaves columns where they were, and adds each new one behind the last of them in the closest group
 * they share, or at the very end. New ones with the same place keep their own order.
 */
function join<T>(stay: Column<T>[], all: Column<T>[]): Column<T>[] {
  const known = new Set(stay);
  const lastIn = new Map<ColumnGroup<T>, Column<T>>();
  for (const c of stay) for (let g = c.group; g !== null; g = g.parent) lastIn.set(g, c);
  const behind = new Map<Column<T> | null, Column<T>[]>();
  for (const c of all) {
    if (known.has(c)) continue;
    let g = c.group;
    while (g !== null && !lastIn.has(g)) g = g.parent;
    const at = g === null ? null : lastIn.get(g)!;
    const list = behind.get(at);
    if (list) list.push(c); else behind.set(at, [c]);
  }
  return [...stay.flatMap((c) => [c, ...(behind.get(c) ?? [])]), ...(behind.get(null) ?? [])];
}
