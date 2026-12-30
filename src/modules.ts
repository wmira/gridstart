import type { Grid } from './grid';

/** The names of what the page registered. gridstart is one piece, so all it is good for is what there is without being asked for: menus, and what a column gets with `filter: true`. */
const all = new Set<string>();
const names = (modules: any): string[] => (Array.isArray(modules) ? modules : []).map((m) => m?.moduleName).filter(Boolean);
export const ModuleRegistry = { registerModules(modules: unknown[]): void { for (const n of names(modules)) all.add(n); } };
export const AllCommunityModule = { moduleName: 'AllCommunity' };
export const AllEnterpriseModule = { moduleName: 'AllEnterprise' };
export const SetFilterModule = { moduleName: 'SetFilter' };
export const ColumnMenuModule = { moduleName: 'ColumnMenu' };
export const ContextMenuModule = { moduleName: 'ContextMenu' };
export const ServerSideRowModelModule = { moduleName: 'ServerSideRowModel' };
export const ServerSideRowModelApiModule = { moduleName: 'ServerSideRowModelApi' };
export const TreeDataModule = { moduleName: 'TreeData' };
export const CsvExportModule = { moduleName: 'CsvExport' };
export const ExcelExportModule = { moduleName: 'ExcelExport' };
/** Whether the page registered one of AG Grid Enterprise's modules, or all of them, which bring things nobody has to ask for. */
export const enterprise = (grid: Grid<any>, module: string): boolean => [...all, ...names(grid.modules)].some((n) => n === module || n === 'AllEnterprise');
