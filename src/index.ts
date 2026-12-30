import type { GridApi } from './api';
import { Grid } from './grid';
import type { GridOptions } from './types';

/** Puts a grid into `host` and returns its API. */
export function createGrid<T = any>(host: HTMLElement, options: GridOptions<T>, params?: { modules?: unknown[] }): GridApi<T> {
  if (!host) throw new Error('gridstart: createGrid needs an element to draw into');
  return new Grid<T>(host, options ?? {}, params?.modules).api;
}

export { GridApi } from './api';
export { Column } from './columns';
export { distributeGroupValue } from './groupedit';
export { ColumnGroup } from './groups';
export { AllCommunityModule, AllEnterpriseModule, ColumnMenuModule, ContextMenuModule, CsvExportModule, ExcelExportModule, ModuleRegistry, ServerSideRowModelApiModule, ServerSideRowModelModule, SetFilterModule, TreeDataModule } from './modules';
export { RowNode } from './node';
export {
  buttonStyleAlpine, buttonStyleBalham, buttonStyleBase, buttonStyleQuartz, checkboxStyleDefault, colorSchemeDark, colorSchemeDarkBlue, colorSchemeDarkWarm, colorSchemeLight, colorSchemeLightCold,
  colorSchemeLightWarm, colorSchemeVariable, columnDropStyleBordered, columnDropStylePlain, createPart, createTheme, iconOverrides, iconSetAlpine, iconSetBalham, iconSetMaterial, iconSetQuartz, iconSetQuartzBold,
  iconSetQuartzLight, iconSetQuartzRegular, inputStyleBase, inputStyleBordered, inputStyleUnderlined, styleMaterial, tabStyleAlpine, tabStyleBase, tabStyleMaterial, tabStyleQuartz, tabStyleRolodex, themeAlpine,
  themeBalham, themeMaterial, themeQuartz, type Part, type Theme, type ThemeParams, type ThemeValue,
} from './theme';
export type * from './types';
