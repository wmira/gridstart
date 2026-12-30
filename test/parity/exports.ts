/** What is exported from both grids after random changes, with random params. */
import { dice } from './layout';
import { workbook } from './workbook';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** Where two texts part, with what is around it. */
export function parts(a: string, b: string): string {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const from = Math.max(0, a.lastIndexOf('\n', i - 1) - 200);
  return `\n    ag:  ${JSON.stringify(a.slice(from, i + 260))}\n    own: ${JSON.stringify(b.slice(from, i + 260))}`;
}

async function run(libs: Lib[], seed: number, steps: number, grouped: boolean, excel: boolean): Promise<string | null> {
  const r = dice(seed + (excel ? 219000 : 191000));
  let next = 0;
  const text = () => r.pick(['plain', 'a "quoted" one', 'one, two', ' spaces ', 'line\nbreak', '12', '007', '-3.5', '', '=1+2', 'é ✓', null, undefined]);
  const row = () => ({ id: `r${next++}`, a: r.pick(['x', 'y', 'z']), b: r.pick(['p', 'q']), y: r.pick([2020, 2021]), t: text(), v: r.pick([1, 2.5, -4, 1e21, null, undefined, 0]), ok: r.pick([true, false, null]) });
  const data = Array.from({ length: r.pick([0, 1, 5, 12, 30]) }, row);
  const group = grouped ? r.pick([[], ['a'], ['a', 'b'], ['a', 'b'], ['b', 'a']]) : [];
  const pivot = grouped && r.chance(0.25);
  const field = (f: string, more: any = {}) => ({ field: f, width: 60 + r.int(120), ...(r.chance(0.15) && { hide: true }), ...(r.chance(0.15) && { pinned: r.pick(['left', 'right']) }), ...(grouped && { rowGroup: group.includes(f), rowGroupIndex: group.includes(f) ? group.indexOf(f) : null }), ...more });
  const fmt = r.pick([0, 0, 1, 2]);
  const side = () => ({ color: r.pick(['#ff0000', '#00AA00', '#123456']), lineStyle: r.pick(['None', 'Continuous', 'Dash', 'Dot', 'DashDot', 'DashDotDot', 'SlantDashDot', 'Double']), weight: r.pick([0, 1, 2, 3]) });
  const anyStyle = (id: string): any => ({
    id, ...(r.chance(0.4) && { font: { ...(r.chance(0.5) && { bold: true }), ...(r.chance(0.3) && { italic: true }), ...(r.chance(0.4) && { color: '#e0ffc1' }), ...(r.chance(0.3) && { size: 15 }), ...(r.chance(0.3) && { fontName: 'Arial', family: r.pick(['Roman', 'Swiss', 'Modern']) }), ...(r.chance(0.3) && { underline: r.pick(['Single', 'Double']) }), ...(r.chance(0.2) && { strikeThrough: true, verticalAlign: 'Subscript' }) } }),
    ...(r.chance(0.4) && { interior: { pattern: r.pick(['Solid', 'Gray25', 'HorzStripe', 'ThinDiagCross', 'None']), color: '#aabbcc', ...(r.chance(0.5) && { patternColor: '#010203' }) } }),
    ...(r.chance(0.3) && { borders: { borderBottom: side(), borderLeft: side(), ...(r.chance(0.5) && { borderTop: side(), borderRight: side() }) } }),
    ...(r.chance(0.3) && { alignment: { horizontal: r.pick(['Left', 'Center', 'Right', 'Fill', 'Justify', 'CenterAcrossSelection', 'Automatic']), vertical: r.pick(['Top', 'Bottom', 'Center']), ...(r.chance(0.3) && { indent: 2 }), ...(r.chance(0.3) && { rotate: r.pick([45, 90]) }), ...(r.chance(0.3) && { wrapText: true }), ...(r.chance(0.2) && { readingOrder: 'RightToLeft' }) } }),
    ...(r.chance(0.3) && { numberFormat: { format: r.pick(['0.00', '#,##0', '#,##0.00 €', 'yyyy-mm-dd', '0%']) } }), ...(r.chance(0.2) && { protection: { protected: r.chance(0.5), hideFormula: r.chance(0.5) } }),
    ...(r.chance(0.3) && { dataType: r.pick(['String', 'Number', 'Boolean', 'Error']) }),
  });
  const defs: any[] = [
    field('id'), field('a', r.chance(0.3) ? { headerName: 'The "A"', fmtA: true } : {}), field('b'), field('y', pivot ? { pivot: true } : {}),
    field('t', r.chance(0.2) ? { useValueFormatterForExport: false, fmtT: true } : r.chance(0.3) ? { fmtT: true } : {}), field('v', { ...(grouped && { aggFunc: 'sum' }), ...(fmt && { fmtV: true, useValueFormatterForExport: fmt === 1 }) }), field('ok', { named: true }),
  ];
  const shape = r.int(4);
  const tree = shape === 0 ? defs : shape === 1 ? [{ headerName: 'G', groupId: 'g', children: defs.slice(0, 3) }, ...defs.slice(3)]
    : shape === 2 ? [defs[0], { headerName: 'Out, er', groupId: 'g', children: [defs[1], { headerName: 'In', groupId: 'h', openByDefault: r.chance(0.5), children: [defs[2], { ...defs[3], columnGroupShow: 'open' }] }] }, defs[4], { headerName: 'Last', groupId: 'k', children: defs.slice(5) }]
      : [{ headerName: 'G', groupId: 'g', children: [defs[0], { ...defs[4], columnGroupShow: 'closed' }, { ...defs[5], columnGroupShow: 'open' }] }, ...defs.slice(1, 4), defs[6]];
  const real = (d: any): any => {
    if (d.children) return { ...d, children: d.children.map(real) };
    const { fmtA, fmtT, fmtV, named, rules, ...c } = d;
    return { ...c, ...(rules && { cellClassRules: { four: (p: any) => p.value != null && String(p.value).length % 2 === 0, one: (p: any) => p.value === 'x' } }), ...(fmtA && { valueFormatter: (p: any) => `<${p.value}>` }), ...(fmtT && { valueFormatter: (p: any) => `t:${p.value}` }), ...(fmtV && { valueFormatter: (p: any) => (p.value == null ? 'none' : `$${p.value}`) }), ...(named && { headerValueGetter: (p: any) => `at ${p.location}` }) };
  };
  const options = {
    ...(r.chance(0.3) && { pinnedTopRowData: [{ id: 't1', t: 'top', v: 3 }] }), ...(r.chance(0.3) && { pinnedBottomRowData: [{ id: 'b1', t: 'bottom', v: 3 }, { id: 'b2' }] }),
    ...(r.chance(0.2) && { hidePaddedHeaderRows: true }), ...(r.chance(0.2) && { suppressAggFuncInHeader: true }),
    ...(grouped && { groupDefaultExpanded: r.pick([-1, 0, 1]), pivotMode: pivot, ...(r.chance(0.5) && { groupDisplayType: r.pick(['multipleColumns', 'groupRows', 'singleColumn', 'custom']) }), ...(r.chance(0.35) && { groupTotalRow: r.pick(['top', 'bottom']) }), ...(r.chance(0.35) && { grandTotalRow: r.pick(['top', 'bottom', 'pinnedTop', 'pinnedBottom']) }),
      ...(r.chance(0.2) && { groupHideOpenParents: true }), ...(r.chance(0.2) && { showOpenedGroup: true }), ...(r.chance(0.2) && { groupHideParentOfSingleChild: r.pick([true, 'leafGroupsOnly']) }), ...(r.chance(0.3) && { autoGroupColumnDef: r.pick<any>([{ field: 'id' }, { headerName: 'Tree', width: 111 }]) }) }),
  } as any;
  if (excel) {
    const styles = ['one', 'two', 'three', 'four'].map(anyStyle);
    // a type makes no sense for a title
    for (const id of ['h1', 'h2', 'h3']) styles.push({ ...anyStyle(id), dataType: undefined });
    if (r.chance(0.4)) styles.push({ ...anyStyle('header'), dataType: undefined });
    if (r.chance(0.3)) styles.push({ ...anyStyle('headerGroup'), dataType: undefined });
    if (r.chance(0.3)) styles.push({ ...anyStyle('cell'), dataType: undefined });
    options.excelStyles = styles;
    if (r.chance(0.2)) options.defaultExcelExportParams = { fontSize: 9, rowHeight: 21 };
    for (const d of defs) {
      if (r.chance(0.4)) d.cellClass = r.pick<any>(['one', ['two', 'one'], ['one', 'three'], 'other']);
      if (r.chance(0.3)) d.rules = true;
      if (r.chance(0.3)) d.headerClass = r.pick<any>(['h1', ['h2', 'h3']]);
    }
  }
  // AG Grid has either pinned rows from the page or a pinned total, ours has both
  if (/pinned/.test(options.grandTotalRow)) { delete options.pinnedTopRowData; delete options.pinnedBottomRowData; }
  const box = document.createElement('div');
  box.style.cssText = 'display:flex';
  document.body.append(box);
  const apis = libs.map(({ createGrid }) => {
    const host = document.createElement('div');
    host.className = 'ag-theme-alpine';
    host.style.cssText = 'width:800px;height:300px;flex:none';
    box.append(host);
    return createGrid(host, { theme: 'legacy', animateRows: false, columnDefs: tree.map(real), rowData: structuredClone(data), getRowId: (p: any) => p.data.id, rowSelection: { mode: 'multiRow' }, ...structuredClone(options) });
  });
  const history = [`options ${JSON.stringify({ group, rows: data.length, shape, ...options, defs })}`];
  let failed: string | null = null;
  await wait(120);
  for (let k = 0; k < steps && failed === null; k++) {
    const kind = r.int(9);
    let name = '';
    let act = (_api: any): void => {};
    if (kind === 0) { const sort = r.pick(['asc', 'desc', null]); let colId = r.pick(['v', 'id', 'a']);
      // AG Grid only sorts groups by a column that is on display
      if (colId === 'a' && options.groupDisplayType === 'custom') colId = 'id';
      name = `sort ${colId} ${sort}`; act = (api) => api.applyColumnState({ state: [{ colId, sort }], defaultState: { sort: null } }); }
    else if (kind === 1) { const q = r.pick(['x', '1', 'quoted', '', '']); name = `filter ${q}`; act = (api) => api.setGridOption('quickFilterText', q); }
    else if (kind === 2 || kind === 3) { const ids = data.filter(() => r.chance(0.3)).map((d) => d.id); name = `select ${ids}`; act = (api) => { api.deselectAll(); for (const id of ids) api.getRowNode(id)?.setSelected(true); }; }
    else if (kind === 4 && !pivot) { const cols = [r.pick(['a', 'v', 't', 'y'])]; const on = r.chance(0.5); name = `show ${cols} ${on}`; act = (api) => api.setColumnsVisible(cols, on); }
    else if (kind === 5) { const i = r.int(20); name = `open ${i}`; act = (api) => { const n = api.getDisplayedRowAtIndex(i); if (n?.group && !n.footer) n.setExpanded(!n.expanded); }; }
    else if (kind === 6) { const from = r.pick(['id', 'b', 't']); const to = r.int(5); name = `move ${from} ${to}`; act = (api) => { if (!pivot) api.moveColumns([from], to); }; }
    const spots = Array.from({ length: 4 }, () => ({ rowIndex: r.int(6), rowPinned: r.pick([null, null, null, 'top', 'bottom']) }))
      // AG Grid fails when there is no such pinned row
      .filter((p) => p.rowPinned === null || p.rowIndex < (options[p.rowPinned === 'top' ? 'pinnedTopRowData' : 'pinnedBottomRowData']?.length ?? 0));
    const params: any = {
      ...(r.chance(0.25) && { allColumns: true }), ...(r.chance(0.15) && { columnKeys: r.pick([['v', 'id'], ['b', 'zz', 't'], []]) }), ...(r.chance(0.12) && { rowPositions: spots }), ...(r.chance(0.2) && { exportedRows: r.pick(['all', 'filteredAndSorted']) }),
      ...(r.chance(0.2) && { onlySelected: true }), ...(r.chance(0.15) && { onlySelectedAllPages: true }), ...(r.chance(0.2) && { skipColumnGroupHeaders: true }), ...(r.chance(0.15) && { skipColumnHeaders: true }), ...(r.chance(0.2) && { skipRowGroups: true }),
      ...(r.chance(0.2) && { skipPinnedTop: true }), ...(r.chance(0.2) && { skipPinnedBottom: true }), ...(r.chance(0.15) && { columnSeparator: r.pick([';', '\t']) }), ...(r.chance(0.15) && { suppressQuotes: true }),
      ...(r.chance(0.2) && { prependContent: r.pick<any>(['above', '\nabove\n', [[{ data: { value: 'x "y"' }, mergeAcross: 2 }, { data: { value: null } }], []]]) }), ...(r.chance(0.2) && { appendContent: r.pick<any>(['below\nit', '\n', [[{ data: { value: 'end' } }]]]) }),
    };
    if (excel) {
      const cells = () => Array.from({ length: r.int(3) }, () => (r.chance(0.1) ? {} : { data: r.pick([{ type: 'Number', value: '1' }, { type: 'String', value: 'text' }, { type: 's', value: '=A1' }, { type: 'n', value: '-2.5' }, { type: 'String', value: '' }]), ...(r.chance(0.3) && { mergeAcross: r.int(2) }), ...(r.chance(0.4) && { styleId: r.pick<any>(['h1', ['h2', 'h3'], 'none']) }) }));
      const content = () => Array.from({ length: 1 + r.int(2) }, () => ({ cells: cells(), ...(r.chance(0.2) && { height: 33 }), ...(r.chance(0.1) && { hidden: true }) }));
      delete params.columnSeparator; delete params.suppressQuotes;
      if (params.prependContent) params.prependContent = content();
      if (params.appendContent) params.appendContent = content();
      Object.assign(params, {
        ...(r.chance(0.2) && { columnWidth: 80 + r.int(100) }), ...(r.chance(0.2) && { rowHeight: 18 }), ...(r.chance(0.2) && { headerRowHeight: 40 }), ...(r.chance(0.2) && { freezeRows: r.pick(['headers', 'headersAndPinnedRows']) }), ...(r.chance(0.2) && { freezeColumns: 'pinned' }),
        ...(r.chance(0.4) && { rowGroupExpandState: r.pick(['expanded', 'collapsed', 'match']) }), ...(r.chance(0.15) && { suppressRowOutline: true }), ...(r.chance(0.15) && { suppressColumnOutline: true }), ...(r.chance(0.2) && { autoConvertFormulas: true }), ...(r.chance(0.15) && { fontSize: 14 }),
        ...(r.chance(0.15) && { rightToLeft: true }), ...(r.chance(0.2) && { sheetName: 'My sheet' }), ...(r.chance(0.2) && { protectSheet: r.pick<any>([true, { insertRows: true, formatCells: true, selectLockedCells: false }, { password: 'secret', autoFilter: true }]) }),
        ...(r.chance(0.15) && { margins: r.pick([{ left: 1 }, { top: 0, header: 0.5 }]) }), ...(r.chance(0.15) && { pageSetup: { orientation: r.pick(['Portrait', 'Landscape']), pageSize: r.pick(['A4', 'Letter', 'A3', 'Legal']) } }),
        ...(r.chance(0.15) && { headerFooterConfig: r.pick<any>([{ all: { header: [{ value: 'Head &[Page]', position: 'Center' }], footer: [{ value: 'x' }, { value: '&[Date]', position: 'Right', font: { bold: true, size: 9, color: '#ff0000' } }] } }, { first: { header: [{ value: 'First' }] }, even: { footer: [{ value: 'Even', font: { fontName: 'Arial', italic: true, underline: 'Single' } }] } }]) }),
        ...(r.chance(0.15) && { exportAsExcelTable: r.pick<any>([true, { name: 'Mine', showFilterButton: true, showRowStripes: false, highlightLastColumn: true }]) }), ...(r.chance(0.15) && { customMetadata: { a: 'b & c', n: 3 } }),
      });
    }
    if (excel) {
      // AG Grid takes the rows above the header for the header
      if (params.prependContent) delete params.freezeRows;
      if (params.rightToLeft) delete params.freezeColumns;
      // total rows of closed groups stay on show there
      // and so does a row nobody can open, where its group is not shown
      if (options.groupTotalRow || options.groupHideParentOfSingleChild) delete params.rowGroupExpandState;
      // it counts the cells of such rows, not the columns they take
      if (params.columnWidth) { delete params.prependContent; delete params.appendContent; }
      delete params.onlySelectedAllPages;
      // of groups that a filter hides it has totals from before, or none
      if (pivot) delete params.exportedRows;
      // and fails where merged ones are wider than the grid
      if (pivot || params.columnKeys) for (const row of [...params.prependContent ?? [], ...params.appendContent ?? []]) for (const c of row.cells) delete c.mergeAcross;
      // and writes tables that Excel does not open: without a header, or with the same name twice
      if (params.skipColumnHeaders || pivot) delete params.exportAsExcelTable;
    }
    // AG Grid has no row at all then, not even for the totals
    if (pivot && group.length === 0 && options.groupHideParentOfSingleChild) delete params.rowPositions;
    // columns of a table need names of their own, ours sees to that
    const calls = params.exportAsExcelTable ? 1 : r.chance(0.3) ? r.int(6) : -1;
    const asked: string[] = [];
    const more = {
      ...(calls === 0 && { processCellCallback: (p: any) => {
        const id = p.column.getColId();
        // where a group column has nothing it may be null or undefined
        const v = id.startsWith('ag-Grid-Auto') || p.node.group ? p.value ?? null : p.value;
        asked.push(`${id} ${p.node.id} ${v} ${p.type} ${p.accumulatedRowIndex}`);
        return `${v}|${p.formatValue(v)}`;
      } }),
      ...(calls === 1 && { processHeaderCallback: (p: any) => `H ${p.column.getColId()}` }), ...(calls === 2 && { processGroupHeaderCallback: (p: any) => (p.columnGroup.isPadding() ? '' : `G ${p.columnGroup.getGroupId()}`) }),
      ...(calls === 3 && { processRowGroupCallback: (p: any) => `R ${p.node.key} ${p.column?.getColId()}` }), ...(calls === 4 && { shouldRowBeSkipped: (p: any) => String(p.node.id).length % 2 === 0 }), ...(calls === 5 && { getCustomContentBelowRow: (p: any) => (p.node.id === 'r2' ? (excel ? [{ cells: [{ data: { type: 'String', value: 'after r2' }, mergeAcross: 1 }] }] : 'after r2') : p.node.id === 'r1' && !excel ? [[{ data: { value: 'after r1' } }]] : undefined) }),
    };
    history.push(name, `export ${JSON.stringify(params)} calls ${calls}`);
    for (const api of apis) act(api);
    // AG Grid opens and closes groups a while later
    await wait(100);
    const out: string[] = [];
    for (const api of apis) {
      asked.length = 0;
      let s: string;
      try { s = excel ? await workbook(api.getDataAsExcel({ ...params, ...more }), true) : api.getDataAsCsv({ ...params, ...more }); } catch (e) { s = `threw ${(e as Error).message} ${(globalThis as any).ONLY && api === apis[1] ? (e as Error).stack : ''}`; }
      out.push(`${s}\n~~\n${asked.join('\n')}`);
    }
    // rows in closed groups come in the order they were selected in, ours has them as they are in the grid
    if (grouped && params.onlySelectedAllPages) for (let i = 0; i < 2; i++) out[i] = out[i].split(/\r?\n/).sort().join('\n');
    // the sheet then stays in what it writes next
    if (excel && out[0].startsWith('threw')) break;
    // a table without a row, which it leaves out and yet refers to
    if (/^tableParts/m.test(out[0]) && !/^table /m.test(out[0])) continue;
    if (out[0] !== out[1]) failed = `step ${k}: ${parts(out[0], out[1])}`;
  }
  for (const api of apis) api.destroy();
  box.remove();
  return failed && `${failed}\n    ${history.filter(Boolean).slice(0, 1)}\n    ${history.filter(Boolean).slice(-6).join('\n    ')}`;
}

export async function exports(libs: Lib[], from: number, runs: number, steps: number, grouped = false, excel = false) {
  return Promise.all(Array.from({ length: runs }, async (_, i) => ({ name: `run ${from + i}`, failed: await run(libs, from + i, steps, grouped, excel)
    // that is AG Grid falling over, with a pinned total row
    .catch((e) => (/rowHeightEstimated/.test(e.message) ? null : `threw ${e.stack}`)) })));
}
