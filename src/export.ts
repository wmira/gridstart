import { SELECTION_COLUMN, type Column } from './columns';
import type { Grid } from './grid';
import type { ColumnGroup } from './groups';
import type { RowNode } from './node';
import type { BaseExportParams, CsvCell, CsvExportParams, ExportParams } from './types';
import { warnOnce } from './warn';

/** What a header cell shows: a column, a group over some, room beside a group, or a place that a header from above reaches into. */
export interface HeadCell { column: Column | null; group: ColumnGroup | null; at: number; across: number; down: number; covered: boolean }
/** What a cell is, and what is shown of it. */
export interface Value { value: any; text: string | null }

/** Where rows go, one after another. */
export interface Writer<C> {
  /** Whether the headers of columns reach up into the room beside groups. */
  readonly tall: boolean;
  /** Whether there are only as many header rows as its columns need, where the grid hides the others. */
  readonly low?: boolean;
  start(columns: Column[]): void;
  custom(content: C): void;
  head(cells: HeadCell[], grouping: boolean): void;
  row(node: RowNode): { cell(column: Column, at: number): void; end?(): void };
}

/** Reads what an export wants to know of a grid, the same way for every kind of file. */
export class Reader {
  constructor(readonly grid: Grid, readonly params: BaseExportParams, private type: string) {}

  private get common(): { api: any; context: any } { const { api, options: { context } } = this.grid; return { api, context }; }

  title(column: Column): string {
    const { processHeaderCallback: ask } = this.params;
    return (ask ? ask({ ...this.common, column }) : column.title('csv')) ?? '';
  }
  groupTitle(columnGroup: ColumnGroup): string {
    const { processGroupHeaderCallback: ask } = this.params;
    return (ask ? ask({ ...this.common, columnGroup }) : columnGroup.nameAt('header')) ?? '';
  }

  cell(node: RowNode, column: Column, at: number, accumulatedRowIndex: number): Value {
    const { grid, params: { processRowGroupCallback, processCellCallback, valueFrom = 'data' } } = this;
    const wide = at === 0 && grid.groupRows && node.group && !node.footer;
    if (processRowGroupCallback && node.group && (wide || column.isRowGroupDisplayed(node.rowGroupColumn?.colId ?? ''))) return { value: processRowGroupCallback({ ...this.common, column, node }) ?? '', text: null };
    const shown = grid.groupIn(node, column);
    const total = node.footer && node.tree === 0;
    const value = () => (shown !== null ? (total ? null : grid.tree !== null ? column.treeValue(node) : shown.node.groupValue) : grid.view.editing.valueFor(node, column, valueFrom));
    if (processCellCallback) {
      const format = (v: any) => column.formatted(v, node) ?? v;
      return { value: processCellCallback({ ...this.common, accumulatedRowIndex, column, node, value: value(), type: this.type, parseValue: (v) => column.parse(node, v), formatValue: format }) ?? '', text: null };
    }
    if ((node.group || (grid.tree !== null && node.rowPinned === null)) && !total && (wide || column.colDef.showRowGroup === true)) {
      let path = '';
      for (let n: RowNode | null = node; n !== null && n.tree !== 0; n = n.parent) path = ` -> ${grid.titleOf(n)}${path}`;
      return { value: path, text: path };
    }
    if (column.showsGroups && shown === null && (node.group || !column.ownValues) && (grid.tree === null || node.rowPinned !== null)) return { value: '', text: null };
    const v = value();
    if (shown !== null) return { value: v ?? '', text: grid.titleOf(grid.tree !== null ? node : shown.node) };
    return { value: v ?? '', text: column.colDef.useValueFormatterForExport === false ? null : column.formatted(v, node) };
  }
}

/** Writes the columns and rows that the params ask for. */
export function write<C>(grid: Grid, params: ExportParams<C>, to: Writer<C>): void {
  const columns = columnsOf(grid, params);
  to.start(columns);
  if (params.prependContent) to.custom(params.prependContent);
  heads(grid, params, columns, to);
  const { rowPositions: at } = params;
  const pinned = (where: 'top' | 'bottom') => {
    const rows = grid.pinnedRows[where];
    return at ? at.filter((p) => p.rowPinned === where).sort((a, b) => a.rowIndex - b.rowIndex).map((p) => rows[p.rowIndex]).filter(Boolean) : rows;
  };
  const row = (node: RowNode) => {
    if (left(grid, params, node)) return;
    const line = to.row(node);
    columns.forEach((c, i) => line.cell(c, i));
    line.end?.();
    const { getCustomContentBelowRow: below } = params;
    const content = below?.({ api: grid.api, context: grid.options.context, node });
    if (content) to.custom(content);
  };
  pinned('top').forEach(row);
  rowsOf(grid, params, row);
  pinned('bottom').forEach(row);
  if (params.appendContent) to.custom(params.appendContent);
}

function columnsOf(grid: Grid, { columnKeys, allColumns, skipRowGroups }: BaseExportParams): Column[] {
  const list = columnKeys?.length ? columnKeys.map((k) => grid.column(k)).filter((c) => c !== null)
    : (allColumns && !grid.pivotMode ? grid.ordered() : grid.view.columns).filter((c) => !skipRowGroups || !c.auto || grid.tree !== null);
  return list.filter((c) => c.colId !== SELECTION_COLUMN);
}

/** Whether a group is not shown since there is only one row in it. */
export function lonely(grid: Grid, node: RowNode): boolean {
  const { groupHideParentOfSingleChild: hide, groupRemoveSingleChildren: all, groupRemoveLowestSingleChildren: lowest } = grid.options;
  const which = hide === true || all === true || ((hide === 'leafGroupsOnly' || lowest === true) && node.leafGroup === true);
  return which && node.allChildrenCount === 1 && grid.membersOf(node.tree).length === 1;
}

/** Whether a row is left out. */
function left(grid: Grid, params: BaseExportParams, node: RowNode): boolean {
  const { options: o, pivotMode } = grid;
  const chosen = params.rowPositions !== undefined || params.onlySelected === true;
  const leaf = pivotMode ? node.leafGroup === true : !node.group;
  if (!leaf && !node.footer && (params.skipRowGroups || (o.groupHideOpenParents && !chosen) || lonely(grid, node) || node.tree === 0)) return true;
  if (params.onlySelected && !node.isSelected()) return true;
  if ((params.skipPinnedTop && node.rowPinned === 'top') || (params.skipPinnedBottom && node.rowPinned === 'bottom')) return true;
  return params.shouldRowBeSkipped?.({ api: grid.api, context: o.context, node }) === true;
}

function rowsOf(grid: Grid, params: BaseExportParams, visit: (node: RowNode) => void): void {
  const { rowPositions: at, onlySelectedAllPages, exportedRows } = params;
  const { api, pivotMode } = grid;
  if (at) {
    for (const p of at.filter((p) => p.rowPinned == null).sort((a, b) => a.rowIndex - b.rowIndex)) { const n = api.getDisplayedRowAtIndex(p.rowIndex); if (n) visit(n); }
    return;
  }
  const all = exportedRows === 'all';
  if (grid.server !== null) {
    // what was loaded, whatever is open
    const chosen = params.onlySelected || onlySelectedAllPages ? new Set(grid.selection.nodes()) : null;
    const { grandRow, grandAt } = grid.server;
    if (chosen === null && grandRow !== null && grandAt === 1) visit(grandRow);
    grid.server.each((n) => { if (chosen === null || chosen.has(n)) visit(n); }, false, chosen === null);
    if (chosen === null && grandRow !== null && grandAt === 2) visit(grandRow);
    return;
  }
  if (pivotMode && grid.groupColumns.length === 0) { visit(grid.nodeAt(-1)); return; }
  if (!pivotMode && onlySelectedAllPages) {
    selected(grid, visit);
    return;
  }
  walk(grid, all, pivotMode, visit, !all || pivotMode);
}

/** What is selected, in the order it has or would have in the grid, whatever is open and also what a filter hides. */
function selected(grid: Grid, visit: (node: RowNode) => void): void {
  const e = grid.synced();
  const chosen = new Set(grid.selection.nodes());
  const into = (of: number) => {
    const lines = e.childrenOf(of);
    const seen = new Set(lines);
    for (const line of grid.membersOf(of)) {
      if (seen.has(line) || (line >= 0 && !chosen.has(grid.nodeAt(line)))) continue;
      // next to its equals it comes first
      const at = line < 0 ? 0 : lines.findIndex((l) => l >= 0 && e.compareRows(line, l) <= (seen.has(l) ? 0 : -1));
      lines.splice(at < 0 ? lines.length : at, 0, line);
    }
    for (const line of lines) {
      const node = grid.nodeAt(line);
      if (chosen.has(node)) visit(node);
      if (line < 0) into(-1 - line);
    }
  };
  if (chosen.size > 0) into(0);
}

/** All rows from top to bottom, whatever is open: those a filter lets through in their order, or all as they came. Down to groups of rows while pivoting. */
function walk(grid: Grid, all: boolean, groups: boolean, visit: (node: RowNode) => void, feet = false): void {
  const e = grid.synced();
  const into = (of: number) => {
    const foot = feet ? e.footOpen(of) : 0;
    if (foot === 1) visit(grid.footNode(of));
    for (const line of all ? grid.membersOf(of) : e.childrenOf(of)) {
      if (line >= 0) { visit(grid.nodeAt(line)); continue; }
      const node = grid.nodeAt(line);
      visit(node);
      if (!groups || !node.leafGroup) into(-1 - line);
    }
    if (foot === 2) visit(grid.footNode(of));
  };
  into(0);
}

function heads<C>(grid: Grid, params: BaseExportParams, columns: Column[], to: Writer<C>): void {
  const chains = columns.map((c) => { const chain: ColumnGroup[] = []; for (let g = c.group; g !== null; g = g.parent) chain.unshift(g); return chain; });
  let levels = 0;
  const there = grid.ordered();
  // there may be columns that a pivot has others in place of
  const trees = to.low && grid.options.hidePaddedHeaderRows ? columns : [...(columns.some((c) => there.includes(c)) ? there : []), ...(columns.some((c) => !there.includes(c)) ? grid.columns : [])];
  if (!params.skipColumnGroupHeaders) for (const c of trees) levels = Math.max(levels, c.group === null ? 0 : c.group.level + 1);
  const named = !params.skipColumnHeaders;
  // the row that the header of a column begins in
  const from = columns.map((c, i) => (to.tall && named && c.colDef.suppressSpanHeaderHeight !== true ? Math.min(chains[i].length, levels) : levels));
  for (let level = 0; level < levels; level++) {
    const cells: HeadCell[] = [];
    for (let i = 0; i < columns.length;) {
      const group = chains[i][level] ?? null;
      let across = 1;
      if (group !== null) while (chains[i + across]?.[level] === group) across++;
      const column = from[i] === level ? columns[i] : null;
      cells.push({ column, group, at: i, across, down: column === null ? 1 : levels - level + 1, covered: from[i] < level });
      i += across;
    }
    to.head(cells, true);
  }
  if (named) to.head(columns.map((c, at) => ({ column: from[at] === levels ? c : null, group: null, at, across: 1, down: 1, covered: from[at] < levels })), false);
}

/** The name of a file, with an ending if it has none. */
export function fileName(grid: Grid, { fileName: name }: Pick<BaseExportParams, 'fileName'>, ending: string): string {
  const given = typeof name === 'function' ? name({ api: grid.api, context: grid.options.context }) : name;
  return !given ? `export.${ending}` : given.includes('.') ? given : `${given}.${ending}`;
}

export function saveCsv(grid: Grid, given?: CsvExportParams): void {
  const { defaultCsvExportParams, suppressCsvExport } = grid.options;
  if (suppressCsvExport) { warnOnce('exporting to CSV is switched off by suppressCsvExport'); return; }
  const params = { ...defaultCsvExportParams, ...given };
  // the mark at the start has Excel read it as UTF-8
  download(grid, fileName(grid, params, 'csv'), new Blob(['\uFEFF', csv(grid, params)], { type: 'text/plain' }));
}

/** Has the browser save a file. */
export function download(grid: Grid, name: string, file: Blob): void {
  const doc = grid.view.root.ownerDocument;
  const win = doc.defaultView as Window & typeof globalThis;
  const url = win.URL.createObjectURL(file);
  const a = doc.createElement('a');
  a.href = url;
  a.download = name;
  doc.body.append(a);
  a.dispatchEvent(new win.MouseEvent('click', { bubbles: false, cancelable: true, view: win }));
  a.remove();
  win.setTimeout(() => win.URL.revokeObjectURL(url), 0);
}

const LINE = '\r\n';

export function csv(grid: Grid, params: CsvExportParams): string {
  const { suppressQuotes: bare, columnSeparator: split = ',' } = params;
  const reader = new Reader(grid, params, 'csv');
  const quote = (v: any): string => (bare ? String(v) : v == null ? '""' : `"${String(v).replace(/"/g, '""')}"`);
  let out = '';
  let begun = false;
  const next = () => { if (begun) out += LINE; begun = true; };
  const blank = (n: number) => { for (let i = 0; i < n; i++) out += split + quote(''); };
  write<CsvCell[][] | string>(grid, params, {
    tall: false,
    start() {},
    custom(content) {
      if (typeof content !== 'string') {
        for (const row of content) {
          next();
          row.forEach((c, i) => { out += (i > 0 ? split : '') + quote(c.data.value || ''); blank(c.mergeAcross ?? 0); });
        }
        return;
      }
      // text may bring a line break of its own
      if (!/^\s*\n/.test(content)) next();
      out += content.replace(/\r?\n/g, LINE);
    },
    head(cells) {
      next();
      for (const { column, group, at, across } of cells) {
        out += (at > 0 ? split : '') + quote(column !== null ? reader.title(column) : group !== null ? reader.groupTitle(group) : '');
        blank(across - 1);
      }
    },
    row(node) {
      next();
      return {
        cell(column, at) {
          const { value, text } = reader.cell(node, column, at, at);
          out += (at > 0 ? split : '') + quote(text ?? value);
        },
      };
    },
  });
  return out;
}
