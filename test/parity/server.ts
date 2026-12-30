/** Rows from a server in both grids after random changes: what is asked for, which rows are there, what they say, what is open and selected. */
import { dice } from './layout';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
interface Side { api: any; host: HTMLElement; events: string[]; asks: string[] }
interface Row { id: string; c: string; s: string; n: string; v: number }
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

const port = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>('*')].filter((e) => ['auto', 'scroll'].includes(getComputedStyle(e).overflowY) && e.scrollHeight > 0).sort((a, b) => b.scrollHeight - a.scrollHeight)[0] ?? host;

/** What a server would make of a request. */
function answer(q: any, all: Row[]): any[] {
  let xs: any[] = all.filter((d: any) => q.groupKeys.every((k: string, i: number) => d[q.rowGroupCols[i].field] === k));
  for (const [k, f] of Object.entries<any>(q.filterModel ?? {})) xs = xs.filter((d) => (f.filterType === 'number' ? d[k] > f.filter : String(d[k]).includes(f.filter)));
  const at = q.groupKeys.length;
  if (at < q.rowGroupCols.length) {
    const field = q.rowGroupCols[at].field;
    const by = new Map<string, any[]>();
    for (const d of xs) by.set(d[field], [...(by.get(d[field]) ?? []), d]);
    const sum = (ds: any[]) => ds.reduce((a, d) => a + d.v, 0);
    xs = [...by].map(([k, ds]) => ({
      id: `g${k}`, ...Object.fromEntries(q.groupKeys.map((key: string, i: number) => [q.rowGroupCols[i].field, key])), [field]: k, v: sum(ds), kids: ds.length,
      ...(q.pivotMode && q.pivotCols.length > 0 && Object.fromEntries([...new Set(all.map((d: any) => d[q.pivotCols[0].field]))].sort().map((p) => [`${p}_v`, sum(ds.filter((d) => d[q.pivotCols[0].field] === p))]))),
    }));
  }
  for (const { colId, sort } of [...q.sortModel].reverse()) xs = [...xs].sort((a, b) => (a[colId] < b[colId] ? -1 : a[colId] > b[colId] ? 1 : 0) * (sort === 'desc' ? -1 : 1));
  return xs;
}
const asked = (q: any) => `${q.startRow}-${q.endRow} [${q.groupKeys}] ${q.rowGroupCols.map((c: any) => c.id)}/${q.valueCols.map((c: any) => `${c.id} ${c.aggFunc}`)}/${q.pivotMode ? q.pivotCols.map((c: any) => c.id) : ''} ${q.sortModel.map((s: any) => `${s.colId} ${s.sort}`)} ${JSON.stringify(Object.entries(q.filterModel ?? {}).sort())}`;

function look({ api, host }: Side, chosen: boolean) {
  const mark = (n: any) => { const s = n.isSelected(); return s === undefined ? '?' : s ? '*' : ''; };
  const say = (n: any) => (n.stub ? `stub l${n.level}${n.failedLoad ? ' failed' : ''}` : `${n.id}${n.footer ? ' foot' : mark(n)} ${n.key} l${n.level} u${n.uiLevel} ${n.group ? 'group' : 'row'} ${n.expanded} ${n.isExpandable()} ${n.field} ${JSON.stringify(n.data?.v ?? null)} p${n.parent?.id ?? ''} ${(n.getRoute?.() ?? []).join('/')}`);
  const shown: string[] = [];
  // asking for a row that is not there makes both have something in its place
  for (let i = 0, n = api.getDisplayedRowCount(); i < n; i++) shown.push(say(api.getDisplayedRowAtIndex(i)));
  const every: any[] = [];
  api.forEachNode((n: any) => { if (!n.stub) every.push(n.id); });
  const box = host.getBoundingClientRect();
  const cells = [...host.querySelectorAll<HTMLElement>('.ag-row')].filter((e) => { const b = e.getBoundingClientRect(); return b.bottom > box.top + 31 && b.top < box.bottom - 18; }).map((row) => {
    const texts = [...row.querySelectorAll<HTMLElement>('.ag-cell')].map((c) => `${c.getAttribute('col-id')}=${[...c.querySelectorAll('.ag-group-value,.ag-group-child-count')].map((e) => e.textContent!.trim()).join('') || c.textContent!.replace(/[▸▾]/g, '').trim()}`);
    // where there are checkboxes AG Grid writes that a row did not load as well
    if (row.classList.contains('ag-row-loading')) texts.splice(0, texts.length, ...texts.filter((t) => !t.startsWith('ag-Grid-SelectionColumn')));
    return `${row.getAttribute('row-index')} ${[...row.classList].filter((c) => /^ag-row-(level|group|footer|loading)|full-width/.test(c)).sort().join(' ')}: ${texts.sort().join(' | ') || row.textContent!.trim()}`;
  });
  return {
    shown, cells: [...new Set(cells)].sort(), every: every.sort().join(' '),
    // but for groups that were never open: AG Grid has some that a refresh or transaction was for, and forgets them again
    levels: api.getServerSideGroupLevelState().filter((s: any) => s.route.length === 0 || s.lastRowIndexKnown || s.rowCount > 2).map((s: any) => JSON.stringify([s.route, s.rowCount, s.lastRowIndexKnown, s.cacheBlockSize, s.maxBlocksInCache])).sort(),
    known: `${api.isLastRowIndexKnown()} ${api.getPinnedBottomRow(0)?.id ?? ''}`,
    columns: api.getAllDisplayedColumns().map((c: any) => c.getColId()).join(' '),
    selection: chosen ? JSON.stringify(api.getServerSideSelectionState(), (k, v) => (k === 'toggledNodes' ? [...v].sort((a: any, b: any) => ((a.nodeId ?? a) < (b.nodeId ?? b) ? -1 : 1)) : v)) : '',
  };
}

async function run(libs: Lib[], seed: number, steps: number): Promise<string | null> {
  const r = dice(seed + 770000);
  let next = 0;
  const make = (): Row => ({ id: `r${next++}`, c: r.pick(['A', 'B', 'C', 'D', 'E']), s: r.pick(['x', 'y', 'z']), n: `n${r.int(300)}`, v: r.int(100) });
  let have: Row[] = Array.from({ length: r.pick([0, 3, 40, 130, 260]) }, make);
  const groups = r.pick([[], [], ['c'], ['c', 's'], ['c', 's']]);
  const pivot = groups.length > 0 && r.chance(0.2);
  const groupSelects = r.pick([undefined, 'self', 'self', 'descendants']);
  // most sums are lists of blocks in view, for which both have to show the same rows
  const options: any = {
    cacheBlockSize: r.pick([10, 20, 50, 100]), ...(r.chance(0.2) && { serverSideInitialRowCount: 1 + r.int(30) }), ...(r.chance(0.2) && { maxConcurrentDatasourceRequests: r.pick([1, 3, -1]) }),
    ...(r.chance(0.2) && { serverSideSortAllLevels: true }), ...(r.chance(0.2) && { serverSideOnlyRefreshFilteredGroups: true }), ...(r.chance(0.2) && { purgeClosedRowNodes: true }),
    ...(r.chance(0.2) && { ssrmExpandAllAffectsAllRows: true }), ...(r.chance(0.25) && { groupTotalRow: r.pick(['top', 'bottom']) }), ...(r.chance(0.25) && { grandTotalRow: r.pick(['top', 'bottom', 'pinnedBottom']) }),
    ...(r.chance(0.1) && { groupDisplayType: 'multipleColumns' }), ...(r.chance(0.1) && { suppressServerSideFullWidthLoadingRow: true }),
    ...(groupSelects && { rowSelection: { mode: 'multiRow', groupSelects } }),
  };
  const byDefault = r.chance(0.2) ? ({ rowNode }: any) => ['A', 'D', 'y'].includes(rowNode.key) : undefined;
  const sizes = r.chance(0.15) ? ({ level }: any) => ({ cacheBlockSize: [7, 5, 30][level] }) : undefined;
  const counts = r.chance(0.8);
  const kids = r.chance(0.5);
  let broken = 0;

  const box = document.createElement('div');
  box.style.cssText = 'display:flex;gap:8px';
  document.body.append(box);
  const sides: Side[] = libs.map(({ createGrid }) => {
    const host = document.createElement('div');
    host.className = 'ag-theme-alpine';
    host.style.cssText = 'width:700px;height:330px;flex:none';
    box.append(host);
    const [events, asks]: string[][] = [[], []];
    const tell = (e: any) => events.push([e.type, e.node?.id, e.type === 'rowGroupOpened' ? e.expanded : '', e.type === 'rowSelected' ? String(e.node.isSelected()) : '', e.type === 'storeRefreshed' ? e.route?.join('/') : '', /elect/.test(e.type) ? e.source : ''].filter((x) => x !== undefined && x !== '').join(' '));
    const datasource = {
      getRows({ request: q, success, fail, needsGrandTotal }: any) {
        asks.push(`${asked(q)}${needsGrandTotal ? ' total' : ''}`);
        const xs = answer(q, have);
        const bad = broken > 0 && q.startRow % broken === 0;
        const rowData = structuredClone(xs.slice(q.startRow, q.endRow));
        setTimeout(() => (bad ? fail() : success({
          rowData, ...(counts && { rowCount: xs.length }), ...(q.pivotMode && q.pivotCols.length > 0 && { pivotResultFields: [...new Set(have.map((d: any) => d[q.pivotCols[0].field]))].sort().map((p) => `${p}_v`) }),
          ...(options.grandTotalRow && q.groupKeys.length === 0 && { grandTotalData: { n: 'all', v: have.reduce((a, d) => a + d.v, 0) } }),
        })), 3);
      },
    };
    const api = createGrid(host, {
      theme: 'legacy', rowModelType: 'serverSide', serverSideDatasource: datasource, rowHeight: 20, headerHeight: 30, animateRows: false, rowBuffer: 0, suppressColumnVirtualisation: true,
      getRowId: (p: any) => [...(p.parentKeys ?? []), p.data.id].join('-'), ...(kids && { getChildCount: (d: any) => d.kids }),
      columnDefs: [
        { field: 'c', width: 90, filter: 'agTextColumnFilter', enableRowGroup: true, ...(groups.includes('c') && { rowGroup: true, hide: true }) }, { field: 's', width: 90, filter: 'agTextColumnFilter', enableRowGroup: true, ...(groups.includes('s') && { rowGroup: true, hide: true }), ...(pivot && !groups.includes('s') && { pivot: true }) },
        { field: 'n', width: 90, filter: 'agTextColumnFilter' }, { field: 'v', width: 90, filter: 'agNumberColumnFilter', aggFunc: 'sum' },
      ],
      autoGroupColumnDef: { width: 180 }, pivotMode: pivot, ...structuredClone(options), ...(byDefault && { isServerSideGroupOpenByDefault: byDefault }), ...(sizes && { getServerSideGroupLevelParams: sizes }),
      onRowGroupOpened: tell, onStoreRefreshed: tell, onRowSelected: tell, onSelectionChanged: tell,
    });
    return { host, api, events, asks };
  });
  const history = [`options ${JSON.stringify({ rows: have.length, groups, pivot, counts, kids, byDefault: !!byDefault, sizes: !!sizes, ...options })}`];
  let failed: string | null = null;
  // which of the rows that were chosen by a state are said to be is for each to say
  let given = false;
  let changed = false;
  /** Until there is nothing more to come. */
  const settle = async () => {
    let [quiet, last] = [0, -1];
    for (let i = 0; i < 60 && quiet < 4; i++) {
      await wait(12);
      const now = sides.reduce((a, s) => a + s.asks.length, 0);
      quiet = now === last ? quiet + 1 : 0;
      last = now;
    }
  };
  /** Which rows are loaded as groups open one after another is a matter of when: this has both load all of them. */
  const all = async () => {
    for (let round = 0; round < 12; round++) {
      for (const s of sides) for (let y = 0; y < port(s.host).scrollHeight; y += 200) { port(s.host).scrollTop = y; await wait(20); }
      await settle();
      if (sides.every(({ api }) => { for (let i = 0; i < api.getDisplayedRowCount(); i++) { const n = api.getDisplayedRowAtIndex(i); if (n.stub && !n.failedLoad) return false; } return true; })) break;
    }
    for (const s of sides) port(s.host).scrollTop = 0;
    await wait(40);
  };
  for (let k = 0; k <= steps && failed === null; k++) {
    let name = 'at first';
    let act: (s: Side) => void = () => {};
    const kind = k === 0 ? -1 : r.int(24);
    const lines = sides[0].api.getDisplayedRowCount();
    const at = r.int(Math.max(1, lines));
    const node = sides[0].api.getDisplayedRowAtIndex(at);
    const id = node?.id;
    // where closed groups are emptied, AG Grid forgets what was put into one only when the next is opened or closed
    const route = r.chance(0.5) || options.purgeClosedRowNodes || (pivot && groups.length === 1) ? [] : groups.slice(0, 1 + r.int(groups.length - Number(pivot) || 1)).map((g) => r.pick(g === 'c' ? ['A', 'B', 'C', 'D', 'E'] : ['x', 'y', 'z']));
    broken = 0;
    if (kind < 0) { /* as it comes */ }
    else if (kind < 5) {
      // one that can be opened, if there is any
      const some: number[] = [];
      for (let i = 0; i < lines; i++) if (sides[0].api.getDisplayedRowAtIndex(i).isExpandable()) some.push(i);
      const which = some.length > 0 ? r.pick(some) : -1;
      name = `open or close ${sides[0].api.getDisplayedRowAtIndex(which)?.id}`;
      act = ({ api }) => { const n = api.getDisplayedRowAtIndex(which); if (n?.isExpandable()) n.setExpanded(!n.expanded); };
    } else if (kind === 5) { const on = r.chance(0.6); name = `all ${on}`; act = ({ api }) => { if (on) api.expandAll(); else api.collapseAll(); }; }
    else if (kind < 10) { const where = r.pick(['top', 'bottom', 'middle']); name = `scroll to ${at} ${where}`; act = ({ api }) => { if (at < api.getDisplayedRowCount()) api.ensureIndexVisible(at, where); }; }
    else if (kind < 13) {
      const state = [...new Set(Array.from({ length: r.int(3) }, () => r.pick(['c', 's', 'n', 'v'])))].map((colId, sortIndex) => ({ colId, sort: r.pick(['asc', 'desc']), sortIndex }));
      name = `sort ${JSON.stringify(state)}`;
      act = ({ api }) => api.applyColumnState({ state, defaultState: { sort: null } });
    } else if (kind < 15) {
      const model: any = {};
      if (r.chance(0.4)) model.n = { filterType: 'text', type: 'contains', filter: r.pick(['1', '2', '7', '99']) };
      if (r.chance(0.3) && !pivot) model.v = { filterType: 'number', type: 'greaterThan', filter: r.int(110) };
      if (r.chance(0.3)) model.c = { filterType: 'text', type: 'contains', filter: r.pick(['A', 'B', 'Q']) };
      name = `filter ${JSON.stringify(model)}`;
      act = ({ api }) => api.setFilterModel(model);
    } else if (kind < 17) {
      const purge = r.chance(0.5);
      for (let i = r.int(6); i > 0; i--) { if (r.chance(0.5)) have.push(make()); else if (have.length > 0) have = have.map((d, j) => (j === have.length >> 1 ? { ...d, v: r.int(100) } : d)); }
      if (r.chance(0.3)) have = have.filter(() => r.chance(0.8));
      name = `refresh ${route.join('/')} ${purge ? 'purge' : ''} of ${have.length}`;
      act = ({ api }) => api.refreshServerSide({ route, purge });
    } else if (kind < 19) {
      // rows where the server has them too, if it were asked
      const base = groups.length === 0 ? {} : { c: route[0], s: route[1] };
      const deep = groups.length === 0 || route.length === groups.length;
      const add = deep ? Array.from({ length: r.int(3) }, () => ({ ...make(), ...(route.length > 0 && Object.fromEntries(Object.entries(base).filter(([, x]) => x !== undefined))) }) as Row) : [];
      const here = deep ? have.filter((d: any) => route.every((x, i) => d[groups[i]] === x)) : [];
      const update = here.length > 0 && r.chance(0.5) ? [{ ...r.pick(here), v: 500 + r.int(9) }] : [];
      const remove = here.length > 0 && r.chance(0.4) ? [r.pick(here)].filter((d: any) => d.id !== update[0]?.id) : [];
      const addIndex = r.chance(0.6) ? r.int(5) : undefined;
      name = `transaction ${route.join('/')} ${JSON.stringify({ add: add.map((d) => d.id), addIndex, update: update.map((d) => d.id), remove: remove.map((d) => d.id) })}`;
      const results: string[] = [];
      act = ({ api }) => {
        const res = api.applyServerSideTransaction({ route: deep && groups.length > 0 ? route : [], add: structuredClone(add), addIndex, update: structuredClone(update), remove: structuredClone(remove) });
        results.push(JSON.stringify([res.status, ...['add', 'update', 'remove'].map((x) => (res[x] ?? []).map((n: any) => n.id))]));
        if (results.length === 2 && results[0] !== results[1]) throw new Error(`transaction: ag ${results[0]} own ${results[1]}`);
      };
      have = [...have.filter((d) => !remove.includes(d)).map((d) => update.find((u) => u.id === d.id) ?? d), ...add];
    } else if (kind < 22 && groupSelects) {
      const on = r.chance(0.65);
      const whole = r.chance(0.2);
      name = `select ${whole ? 'all' : id} ${on}`;
      act = ({ api }) => { if (whole) { if (on) api.selectAll(); else api.deselectAll(); return; } const n = api.getDisplayedRowAtIndex(at); if (n && !n.stub && !n.footer) n.setSelected(on); };
    } else if (kind === 22) {
      broken = r.pick([1, 20]);
      const purge = r.chance(0.5);
      name = `refresh that fails ${broken} ${purge ? 'purge' : ''}`;
      act = ({ api }) => api.refreshServerSide({ purge });
    } else if (kind === 23) { name = 'retry'; act = ({ api }) => api.retryServerSideLoads(); }
    else name = 'nothing';
    history.push(name);
    for (const s of sides) try { act(s); } catch (e) { failed = `step ${k} ${name}: ${sides.indexOf(s)} threw ${(e as Error).stack}`; }
    if (failed) break;
    await settle();
    let [a, b] = sides.map((s) => look(s, !!groupSelects)) as [any, any];
    let caught = false;
    changed ||= kind >= 17 && kind < 19;
    // rows that a transaction put elsewhere than the server has them are at times asked for again by AG Grid when they come into view
    if (kind >= 6 && kind < 10 && changed && sides[0].asks.length > sides[1].asks.length) { caught = true; changed = false; for (const { api } of sides) api.refreshServerSide(); await settle(); await all(); for (const { events } of sides) events.length = 0; [a, b] = sides.map((s) => look(s, !!groupSelects)) as [any, any]; }
    // where the page is after all rows went and others came is not always the same in AG Grid
    const tops = sides.map(({ host }) => port(host).scrollTop);
    // so is what it asks for on the way there, or for the row just below the last one in view; but in ours nothing in view may be left waiting
    if (b.cells.some((l: string) => l.includes('ag-row-loading') && !l.includes('ERR'))) { failed = `step ${k} ${name}: own left ${b.cells}`; break; }
    const purged = kind === 22 || (kind >= 6 && kind < 15 && a.every !== b.every) || (kind >= 15 && kind < 17);
    if (Math.abs(tops[0] - tops[1]) > 1 || (purged && a.every !== b.every)) { caught = true; await all(); [a, b] = sides.map((s) => look(s, !!groupSelects)) as [any, any]; }
    if (groups.length > 0 && JSON.stringify([a.shown, a.levels]) !== JSON.stringify([b.shown, b.levels])) { caught = true; await all(); [a, b] = sides.map((s) => look(s, !!groupSelects)) as [any, any]; }
    // AG Grid leaves the names of groups out until it draws them again
    if (a.cells.join() !== b.cells.join()) { sides[0].api.refreshCells({ force: true }); await wait(40); a.cells = look(sides[0], false).cells; }
    for (const [i, side] of [a, b].entries()) {
      const [asks, told] = [sides[i].asks.splice(0).sort(), sides[i].events.splice(0).sort()];
      // blocks past the new end have nothing in them, and which of them were under way when that became known is chance;
      // so is whether the grand total was known when the second block was asked for
      side.asked = caught ? [] : asks.filter((q) => groups.length > 0 || parseInt(q) === 0 || parseInt(q) < have.length).map((q) => (q.startsWith('0-') ? q : q.replace(/ total$/, '')));
      side.told = told;
      side.top = String(Math.round(port(sides[i].host).scrollTop));
      if (groupSelects && !given && !a.selection.includes('"selectAll":true')) side.selected = sides[i].api.getSelectedNodes().map((n: any) => n.id).sort().join(' ');
      if (k % 6 === 0) side.file = sides[i].api.getDataAsCsv();
    }
    (globalThis as any).TRACE?.push(`${k} ${name}\n   ag  ${a.shown.join(', ')}\n       ${a.asked.join('; ')}\n   own ${b.shown.join(', ')}\n       ${b.asked.join('; ')}`);
    // AG Grid's own scrollbar is a pixel higher than the browser's in ours
    if (Math.abs(a.top - b.top) <= 1) { if (a.top !== b.top) a.asked = b.asked = []; b.top = a.top; }
    // AG Grid may say that all in a group is selected, and of the group that only some of it is
    for (const [, id] of a.selection.matchAll(/\{"nodeId":"([^"]+)","selectAllChildren":true\}/g)) if (a.shown.some((l: string) => l.startsWith(`${id}? `))) for (const side of [a, b]) {
      side.shown = side.shown.map((l: string) => (l.startsWith(`${id}? `) || l.startsWith(`${id}* `) ? l.slice(id.length + 1) : l));
      delete side.selected;
    }
    // the same columns in another order, where the groups' own order wins, make AG Grid ask for the same rows again
    if (kind >= 10 && kind < 13 && b.asked.length === 0) a.asked = [];
    // rows that a pixel more or less would show, and AG Grid's total row that is pinned keeps what it was first given
    const rows = ([a, b] as any[]).map((side) => new Set(side.cells.map((l: string) => l.split(' ')[0])));
    a.cells = a.cells.filter((l: string) => rows[1].has(l.split(' ')[0]) && !l.startsWith('b-'));
    b.cells = b.cells.filter((l: string) => rows[0].has(l.split(' ')[0]) && !l.startsWith('b-'));
    const bad = Object.keys(a).filter((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]));
    if (bad.length === 0) continue;
    const apart = (x: any, y: any) => (Array.isArray(x) ? [x.filter((l: string) => !y.includes(l)).slice(0, 6), y.filter((l: string) => !x.includes(l)).slice(0, 6), x.length, y.length] : [x, y]).map((l) => JSON.stringify(l));
    failed = `step ${k} ${name}: ${bad.map((key) => { const [x, y, n = '', m = ''] = apart(a[key], b[key]); return `${key}\n    ag:  ${n} ${x}\n    own: ${m} ${y}`; }).join('\n    ')}`;
  }
  for (const { api } of sides) api.destroy();
  box.remove();
  return failed && `${failed}\n    ${history.join('\n    ')}`;
}

export async function servers(libs: Lib[], from: number, runs: number, steps: number) {
  const out: { name: string; failed: string | null }[] = [];
  for (let i = 0; i < runs; i++) out.push({ name: `run ${from + i}`, failed: await run(libs, from + i, steps).catch((e) => `threw ${e.stack}`) });
  return out;
}
