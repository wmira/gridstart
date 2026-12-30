/** What is exported from both grids after random changes, with random params. */
import { dice } from './layout';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** Where two texts part, with what is around it. */
export function parts(a: string, b: string): string {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const from = Math.max(0, a.lastIndexOf('\n', i - 1) - 200);
  return `\n    ag:  ${JSON.stringify(a.slice(from, i + 260))}\n    own: ${JSON.stringify(b.slice(from, i + 260))}`;
}

async function run(libs: Lib[], seed: number, steps: number, grouped: boolean): Promise<string | null> {
  const r = dice(seed + 191000);
  let next = 0;
  const text = () => r.pick(['plain', 'a "quoted" one', 'one, two', ' spaces ', 'line\nbreak', '12', '007', '-3.5', '', '=1+2', 'é ✓', null, undefined]);
  const row = () => ({ id: `r${next++}`, a: r.pick(['x', 'y', 'z']), b: r.pick(['p', 'q']), y: r.pick([2020, 2021]), t: text(), v: r.pick([1, 2.5, -4, 1e21, null, undefined, 0]), ok: r.pick([true, false, null]) });
  const data = Array.from({ length: r.pick([0, 1, 5, 12, 30]) }, row);
  const group = grouped ? r.pick([[], ['a'], ['a', 'b'], ['a', 'b'], ['b', 'a']]) : [];
  const pivot = grouped && r.chance(0.25);
  const field = (f: string, more: any = {}) => ({ field: f, width: 60 + r.int(120), ...(r.chance(0.15) && { hide: true }), ...(r.chance(0.15) && { pinned: r.pick(['left', 'right']) }), ...(grouped && { rowGroup: group.includes(f), rowGroupIndex: group.includes(f) ? group.indexOf(f) : null }), ...more });
  const fmt = r.pick([0, 0, 1, 2]);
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
    const { fmtA, fmtT, fmtV, named, ...c } = d;
    return { ...c, ...(fmtA && { valueFormatter: (p: any) => `<${p.value}>` }), ...(fmtT && { valueFormatter: (p: any) => `t:${p.value}` }), ...(fmtV && { valueFormatter: (p: any) => (p.value == null ? 'none' : `$${p.value}`) }), ...(named && { headerValueGetter: (p: any) => `at ${p.location}` }) };
  };
  const options = {
    ...(r.chance(0.3) && { pinnedTopRowData: [{ id: 't1', t: 'top', v: 3 }] }), ...(r.chance(0.3) && { pinnedBottomRowData: [{ id: 'b1', t: 'bottom', v: 3 }, { id: 'b2' }] }),
    ...(r.chance(0.2) && { hidePaddedHeaderRows: true }), ...(r.chance(0.2) && { suppressAggFuncInHeader: true }),
    ...(grouped && { groupDefaultExpanded: r.pick([-1, 0, 1]), pivotMode: pivot, ...(r.chance(0.5) && { groupDisplayType: r.pick(['multipleColumns', 'groupRows', 'singleColumn', 'custom']) }), ...(r.chance(0.35) && { groupTotalRow: r.pick(['top', 'bottom']) }), ...(r.chance(0.35) && { grandTotalRow: r.pick(['top', 'bottom', 'pinnedTop', 'pinnedBottom']) }),
      ...(r.chance(0.2) && { groupHideOpenParents: true }), ...(r.chance(0.2) && { showOpenedGroup: true }), ...(r.chance(0.2) && { groupHideParentOfSingleChild: r.pick([true, 'leafGroupsOnly']) }), ...(r.chance(0.3) && { autoGroupColumnDef: r.pick<any>([{ field: 'id' }, { headerName: 'Tree', width: 111 }]) }) }),
  } as any;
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
    // AG Grid has no row at all then, not even for the totals
    if (pivot && group.length === 0 && options.groupHideParentOfSingleChild) delete params.rowPositions;
    const calls = r.chance(0.3) ? r.int(6) : -1;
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
      ...(calls === 3 && { processRowGroupCallback: (p: any) => `R ${p.node.key} ${p.column?.getColId()}` }), ...(calls === 4 && { shouldRowBeSkipped: (p: any) => String(p.node.id).length % 2 === 0 }), ...(calls === 5 && { getCustomContentBelowRow: (p: any) => (p.node.id === 'r2' ? 'after r2' : p.node.id === 'r1' ? [[{ data: { value: 'after r1' } }]] : undefined) }),
    };
    history.push(name, `export ${JSON.stringify(params)} calls ${calls}`);
    for (const api of apis) act(api);
    // AG Grid opens and closes groups a while later
    await wait(100);
    const out = apis.map((api) => { asked.length = 0; let s: string; try { s = api.getDataAsCsv({ ...params, ...more }); } catch (e) { s = `threw ${(e as Error).message}`; } return `${s}\n~~\n${asked.join('\n')}`; });
    // rows in closed groups come in the order they were selected in, ours has them as they are in the grid
    if (grouped && params.onlySelectedAllPages) for (let i = 0; i < 2; i++) out[i] = out[i].split(/\r?\n/).sort().join('\n');
    if (out[0] !== out[1]) failed = `step ${k}: ${parts(out[0], out[1])}`;
  }
  for (const api of apis) api.destroy();
  box.remove();
  return failed && `${failed}\n    ${history.filter(Boolean).slice(0, 1)}\n    ${history.filter(Boolean).slice(-6).join('\n    ')}`;
}

export async function exports(libs: Lib[], from: number, runs: number, steps: number, grouped = false) {
  return Promise.all(Array.from({ length: runs }, async (_, i) => ({ name: `run ${from + i}`, failed: await run(libs, from + i, steps, grouped)
    // that is AG Grid falling over, with a pinned total row
    .catch((e) => (/rowHeightEstimated/.test(e.message) ? null : `threw ${e.stack}`)) })));
}
