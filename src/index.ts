import type { GridApi } from './api';
import { Grid } from './grid';
import type { GridOptions } from './types';

/** Puts a grid into `host` and returns its API. */
export function createGrid<T = any>(host: HTMLElement, options: GridOptions<T>, _params?: unknown): GridApi<T> {
  if (!host) throw new Error('gridstart: createGrid needs an element to draw into');
  return new Grid<T>(host, options ?? {}).api;
}

/** AG Grid asks for its modules to be registered; gridstart is one piece, so this does nothing. */
export const ModuleRegistry = { registerModules(_modules: unknown[]): void {} };
export const AllCommunityModule = { moduleName: 'AllCommunity' };

export { GridApi } from './api';
export { Column } from './columns';
export { ColumnGroup } from './groups';
export { RowNode } from './node';
export type * from './types';
