import type { Column } from './columns';
import type { Grid } from './grid';
import type { ColumnGroup } from './groups';
import type { ColDef, ColGroupDef, HeaderLocation } from './types';

/** A column, or neighbouring columns of a group. A group that others split has several lines. */
export interface Line<T> {
  id: string;
  column: Column<T> | null;
  group: ColumnGroup<T> | null;
  /** What the lines of a group open and close by. */
  key: string;
  name: string;
  level: number;
  children: Line<T>[] | null;
}

export const leaves = <T>(line: Line<T>): Column<T>[] => (line.column ? [line.column] : line.children!.flatMap(leaves));
export const groupsOf = <T>(lines: Line<T>[]): Line<T>[] => lines.flatMap((l) => (l.children ? [l, ...groupsOf(l.children)] : []));

const leaf = <T>(column: Column<T>, level: number, where: HeaderLocation): Line<T> => ({ id: `c ${column.colId}`, key: column.colId, column, group: null, name: column.nameAt(where), level, children: null });

const withoutEmpty = <T>(lines: Line<T>[]): Line<T>[] => lines.filter((l) => l.children === null || (l.children = withoutEmpty(l.children)).length > 0);

/** The columns under their groups, but for those that are left out themselves or with a group. */
export function treeOf<T>(columns: Column<T>[], where: HeaderLocation, skips: (column: Column<T>, chain: ColumnGroup<T>[]) => boolean): Line<T>[] {
  const top: Line<T>[] = [];
  const parts = new Map<ColumnGroup<T>, number>();
  let run: Line<T>[] = [];
  for (const column of columns) {
    const chain: ColumnGroup<T>[] = [];
    for (let g = column.group; g !== null; g = g.parent) chain.unshift(g);
    let shared = 0;
    while (shared < chain.length && run[shared]?.group === chain[shared]) shared++;
    run = run.slice(0, shared);
    for (const group of chain.slice(shared)) {
      const part = parts.get(group) ?? 0;
      parts.set(group, part + 1);
      const line: Line<T> = { id: `g ${part} ${group.groupId}`, key: group.groupId, column: null, group, name: group.nameAt(where), level: run.length, children: [] };
      (run[run.length - 1]?.children ?? top).push(line);
      run.push(line);
    }
    // one that is left out still comes between those of a group
    if (!skips(column, chain)) (run[run.length - 1]?.children ?? top).push(leaf(column, run.length, where));
  }
  return withoutEmpty(top);
}

/** The columns the way the page lays them out. */
export function laidOut<T>(grid: Grid<T>, defs: (ColDef<T> | ColGroupDef<T>)[], where: HeaderLocation, skips: (column: Column<T>) => boolean, level = 0, under = ''): Line<T>[] {
  return defs.flatMap((def, i): Line<T>[] => {
    if ('children' in def) {
      const key = def.groupId ?? `${under}${i}`;
      const children = laidOut(grid, def.children, where, skips, level + 1, `${key} `);
      return children.length === 0 ? [] : [{ id: `g ${level} ${i} ${key}`, key, column: null, group: grid.columnGroup(key), name: def.headerName ?? '', level, children }];
    }
    const c = grid.column(def.colId ?? (def.field as string));
    return c && c.isPrimary() && !skips(c) ? [leaf(c, level, where)] : [];
  });
}

/** What has some text in its name. All of a group does if the group has. */
export function matching<T>(lines: Line<T>[], text: string): Line<T>[] {
  if (text === '') return lines;
  return lines.flatMap((l) => {
    if (l.name.toLowerCase().includes(text)) return [l];
    const children = l.children && matching(l.children, text);
    return children?.length ? [{ ...l, children }] : [];
  });
}
