import type { Grid } from './grid';

/** The names of what the page registered. gridstart is one piece, so all it is good for is what a column gets with `filter: true`. */
const all = new Set<string>();
const BRING = ['AllEnterprise', 'SetFilter'];
const names = (modules: any): string[] => (Array.isArray(modules) ? modules : []).map((m) => m?.moduleName).filter(Boolean);
export const ModuleRegistry = { registerModules(modules: unknown[]): void { for (const n of names(modules)) all.add(n); } };
export const AllCommunityModule = { moduleName: 'AllCommunity' };
export const AllEnterpriseModule = { moduleName: 'AllEnterprise' };
export const SetFilterModule = { moduleName: 'SetFilter' };
/** Whether a column that does not say which filter it wants gets the set filter, as it does with AG Grid Enterprise. */
export const registered = (grid: Grid<any>): boolean => BRING.some((n) => all.has(n)) || names(grid.modules).some((n) => BRING.includes(n));
