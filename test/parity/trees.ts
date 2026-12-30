/** Tree data in both grids after random changes, in all three ways to say what is in what: which rows there are, what they say, what is open and selected, and exports of it. */
import { dice } from './layout';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
interface Side { api: any; host: HTMLElement; events: string[] }
interface Row { id: string; path?: string[]; up?: string | null; kids?: Row[]; n: string; v: number | null; w: number }
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const KEYS = ['A', 'B', 'C', 'D', 'E'];
const FORMS = ['paths', 'paths', 'paths', 'children', 'parents'] as const;

const plain = (v: any): any => (v === null || v === undefined ? null : typeof v === 'object' ? plain(v.toNumber?.() ?? v.value ?? null) : typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);
/** A row's own class for open or closed is left out: AG Grid does not follow when a row becomes a group that is open. */
const cellsOf = (host: HTMLElement) => {
  const by = new Map<string, string>();
  for (const row of host.querySelectorAll<HTMLElement>('.ag-row')) {
    const texts = [...row.querySelectorAll<HTMLElement>('.ag-cell')].map((c) => {
      const sign = [...c.querySelectorAll<HTMLElement>('.ag-group-contracted:not(.ag-hidden),.ag-group-expanded:not(.ag-hidden)')].find((e) => e.offsetWidth > 0 && getComputedStyle(e).visibility !== 'hidden');
      const text = [...c.querySelectorAll('.ag-group-value,.ag-group-child-count')].map((e) => e.textContent!.trim()).join('') || c.textContent!.trim();
      return `${c.getAttribute('col-id')}=${sign ? (sign.className.includes('expanded') ? '-' : '+') : ''}${text}`;
    });
    const id = row.getAttribute('row-id')!;
    by.set(id, [by.get(id) ?? '', [...row.classList].filter((c) => /^ag-row-(level|group$|footer)/.test(c)).sort().join(' '), ...texts].filter(Boolean).join(' | '));
  }
  return by;
};

function look({ api, host }: Side) {
  const cells = cellsOf(host);
  const mark = (n: any) => { const s = n.isSelected(); return s === undefined ? '?' : s ? '*' : ''; };
  const say = (n: any) => n.detail ? `${n.id} detail of ${n.data?.id}` : `${n.id}${mark(n)}${n.footer ? ' foot' : ''} ${n.key} ${n.footer ? '' : n.level} ${n.group ? `group ${n.footer ? '' : n.expanded}` : 'row'} ${n.data?.id ?? '-'} ${n.footer ? '' : `in ${n.parent?.id} ${n.allChildrenCount}`} ${(n.childrenAfterGroup ?? []).length}`;
  const all = (method: string) => { const out: string[] = []; api[method]((n: any) => out.push(n.id)); return out.join(' '); };
  const shown = Array.from({ length: api.getDisplayedRowCount() }, (_, i) => api.getDisplayedRowAtIndex(i));
  // AG Grid's total rows keep the level their group had when it was first open
  const every: any[] = [];
  api.forEachNode((n: any) => every.push(n));
  // AG Grid asks a hidden row whether it starts open once somebody looks
  for (const n of every) void n.expanded;
  return {
    shown: shown.map((n: any) => `${say(n)}${n.footer ? '' : ` at ${n.uiLevel}`} ${n.group && n.aggData ? JSON.stringify(plain(n.aggData.v)) : ''}`),
    cells: shown.map((n: any) => `${n.id}: ${(cells.get(n.id) ?? '').replace(n.footer ? / ag-row-level-\d+/ : '', '')}`),
    nodes: every.map(say),
    routes: every.map((n) => (n.getRoute?.() ?? []).join('/')).join(' '),
    after: all('forEachNodeAfterFilter'), sorted: all('forEachNodeAfterFilterAndSort'), leafs: all('forEachLeafNode'),
    under: every.filter((n) => n.group).map((n) => `${n.id}: ${n.allLeafChildren.map((x: any) => x.id)} / ${(n.childrenAfterSort ?? []).map((x: any) => x.id)}`),
    selected: [api.getSelectedNodes().map((n: any) => n.id).sort().join(' '), api.getSelectedRows().map((d: any) => d.id).sort().join(' ')],
    root: `${plain(api.getDisplayedRowAtIndex(0)?.parent && every[0]?.parent?.aggData?.v)}`,
  };
}

async function run(libs: Lib[], seed: number, steps: number): Promise<string | null> {
  const r = dice(seed + 230000);
  const form = r.pick(FORMS);
  let next = 0;
  const values = () => ({ n: `${r.pick(['x', 'y', 'z'])}${r.int(6)}`, v: r.chance(0.1) ? null : r.int(40), w: r.int(6) });
  const path = () => Array.from({ length: 1 + r.int(4) }, () => r.pick(KEYS));
  /** What the page has, as a list; for children in their parents it is put together from `up`. */
  let have: Row[] = [];
  const taken = () => new Set(have.map((d) => d.path!.join('/')));
  const make = (): Row | null => {
    const id = `r${next++}`;
    if (form === 'paths') {
      // which of two rows with the same path shows is looked at by itself
      const used = taken();
      for (let i = 0; i < 9; i++) { const p = path(); if (!used.has(p.join('/'))) return { id, path: p, ...values() }; }
      return null;
    }
    return { id, up: have.length > 0 && r.chance(0.7) ? r.pick(have).id : null, ...values() };
  };
  const grow = (n: number) => { const out: Row[] = []; for (let i = 0; i < n; i++) { const d = make(); if (d) { have.push(d); out.push(d); } } return out; };
  const nested = (): Row[] => {
    const at = new Map(have.map((d) => [d.id, { ...d, kids: [] as Row[] }]));
    const top: Row[] = [];
    for (const d of at.values()) (d.up == null ? top : at.get(d.up)?.kids ?? top).push(d);
    return top;
  };
  const rowsNow = () => structuredClone(form === 'children' ? nested() : have);
  const under = (id: string): string[] => have.filter((d) => d.up === id).flatMap((d) => [d.id, ...under(d.id)]);
  grow(r.pick([0, 4, 10, 18, 30]));

  const groupSelects = r.pick([undefined, 'self', 'descendants', 'descendants']);
  const aggFunc = r.pick(['sum', 'sum', 'avg', 'min', 'max', 'count', 'first', 'last', null]);
  const options: any = {
    treeData: true, groupDefaultExpanded: r.pick([-1, -1, -1, 0, 1, 2]),
    ...(r.chance(0.25) && { groupTotalRow: r.pick(['top', 'bottom']) }), ...(r.chance(0.2) && { grandTotalRow: r.pick(['top', 'bottom']) }),
    ...(r.chance(0.2) && { groupHideParentOfSingleChild: r.pick([true, 'leafGroupsOnly']) }), ...(r.chance(0.15) && { groupSuppressBlankHeader: true }),
    ...(r.chance(0.25) && { excludeChildrenWhenTreeDataFiltering: true }), ...(r.chance(0.2) && { suppressAggFilteredOnly: true }), ...(r.chance(0.2) && { groupAggFiltering: true }),
    ...(r.chance(0.1) && { groupDisplayType: 'multipleColumns' }), ...(r.chance(0.15) && { groupMaintainOrder: true }), ...(r.chance(0.15) && { alwaysAggregateAtRootLevel: true }),
    ...(groupSelects && { rowSelection: { mode: 'multiRow', groupSelects } }),
  };
  const byDefault = r.chance(0.2) ? ({ key, level }: any) => (key.charCodeAt(key.length - 1) + level) % 2 === 0 : null;
  const auto = r.pick([null, null, { field: 'n' }, { valueGetter: (p: any) => `${p.data?.n ?? p.node.key}!` }, { valueFormatter: (p: any) => `<${p.value}>` }]);
  const sums = r.chance(0.1) ? (p: any) => p.values.map((v: any) => (v == null ? '-' : v)).join('+').slice(-12) : null;
  const says = form === 'paths' ? { getDataPath: (d: any) => d.path } : form === 'children' ? { treeDataChildrenField: 'kids' } : { treeDataParentIdField: 'up' };
  // it is only then that totals are the same as they were before a filter, which AG Grid looks at with those of the filter before
  const whole = options.groupAggFiltering || options.suppressAggFilteredOnly;

  // rows that open to show something about them, groups or not; with dice of their own, so that the runs stay as they were
  const more = dice(seed + 990000);
  let details: any = null;
  if (more.chance(0.25) && !options.groupHideParentOfSingleChild) {
    details = { masterDetail: true, detailRowHeight: 50, detailCellRenderer: () => 'detail', ...(more.chance(0.5) && { masterDefaultExpanded: more.pick([-1, 0, 1]) }), ...(more.chance(0.3) && { isRowMaster: (row: any) => row != null && Number(row.id.slice(1)) % 3 > 0 }) };
  }

  // the group column may have a list of the tree to choose from
  const lists = more.chance(0.3);
  const listed = { filter: 'agSetColumnFilter', filterParams: { treeList: true, caseSensitive: true, keyCreator: (p: any) => p.value?.join('/') ?? null } };

  const box = document.createElement('div');
  box.style.cssText = 'display:flex;gap:8px';
  document.body.append(box);
  const sides: Side[] = libs.map(({ createGrid }) => {
    const host = document.createElement('div');
    host.className = 'ag-theme-alpine';
    host.style.cssText = 'width:600px;height:1500px;flex:none';
    box.append(host);
    const events: string[] = [];
    const tell = (e: any) => events.push([e.type, e.node?.id, e.type === 'rowGroupOpened' ? e.expanded : '', e.type === 'rowSelected' ? String(e.node.isSelected()) : '', e.source].filter((x) => x !== undefined && x !== '').join(' '));
    const api = createGrid(host, {
      theme: 'legacy', rowHeight: 20, headerHeight: 30, animateRows: false, suppressRowVirtualisation: true, rowBuffer: 100, getRowId: (p: any) => p.data.id, rowData: rowsNow(), ...says,
      columnDefs: [{ field: 'n', width: 100, filter: 'agTextColumnFilter', editable: true }, { field: 'v', width: 100, aggFunc: sums ?? aggFunc, filter: 'agNumberColumnFilter' }, { field: 'w', width: 100, filter: 'agNumberColumnFilter' }],
      autoGroupColumnDef: { width: 200, filter: 'agTextColumnFilter', ...auto, ...(lists && listed) }, ...structuredClone(options), ...details, ...(byDefault && { isGroupOpenByDefault: byDefault }),
      onRowGroupOpened: tell, onExpandOrCollapseAll: tell, onRowSelected: tell, onSelectionChanged: tell,
    });
    return { host, api, events };
  });
  const history = [`options ${JSON.stringify({ form, aggFunc: sums ? 'own' : aggFunc, byDefault: !!byDefault, auto: auto && Object.keys(auto)[0], ...options, ...details, isRowMaster: !!details?.isRowMaster, lists })}\n    rows ${JSON.stringify(have.map((d) => [d.id, d.path?.join('/') ?? d.up, d.n, d.v, d.w].join(' ')))}`];
  let failed: string | null = null;
  let edited = false;
  for (let k = 0; k <= steps && failed === null; k++) {
    let name = 'at first';
    let act: (s: Side) => void = () => {};
    let kind = k === 0 ? -1 : r.int(24);
    const lines = sides[0].api.getDisplayedRowCount();
    const at = r.int(Math.max(1, lines));
    const id = sides[0].api.getDisplayedRowAtIndex(at)?.id;
    const change = (t: { add?: Row[]; update?: Row[]; remove?: string[]; addIndex?: number }) => {
      name = JSON.stringify(t);
      const rows = rowsNow();
      act = ({ api }) => {
        if (form === 'children') api.setGridOption('rowData', structuredClone(rows));
        else api.applyTransaction({ add: structuredClone(t.add), addIndex: t.addIndex, update: structuredClone(t.update), remove: t.remove?.map((x) => ({ id: x })) });
      };
    };
    if (kind < 0) { /* as it comes */ }
    else if (kind < 5) { name = `open or close ${id}`; act = ({ api }) => { const n = api.getDisplayedRowAtIndex(at); if (n?.isExpandable()) n.setExpanded(!n.expanded); }; }
    else if (kind === 5) { const on = r.chance(0.6); name = `all ${on}`; act = ({ api }) => { if (on) api.expandAll(); else api.collapseAll(); }; }
    else if (kind < 9) {
      const n = 1 + r.int(4);
      const index = form !== 'children' && r.chance(0.25) ? r.int(have.length + 1) : undefined;
      const add = grow(n);
      if (index !== undefined) { have.splice(have.length - add.length, add.length); have.splice(index, 0, ...add); }
      change({ add, addIndex: index });
    } else if (kind < 13 && have.length > 0) {
      const update: Row[] = [];
      for (const d of new Set(Array.from({ length: 1 + r.int(3) }, () => r.pick(have)))) {
        const now: Row = { ...d, ...values() };
        if (r.chance(0.5)) {
          if (form === 'paths') { const p = path(); if (!taken().has(p.join('/'))) now.path = p; }
          else { const no = new Set([d.id, ...under(d.id)]); const to = have.filter((x) => !no.has(x.id)); now.up = to.length > 0 && r.chance(0.7) ? r.pick(to).id : null; }
        }
        have = have.map((x) => (x.id === d.id ? now : x));
        update.push(now);
      }
      change({ update });
    } else if (kind < 15 && have.length > 0) {
      const gone = [...new Set(Array.from({ length: 1 + r.int(3) }, () => r.pick(have).id))];
      have = have.filter((d) => !gone.includes(d.id));
      // rows whose parent is gone go to the top, where the next list has them too
      if (form !== 'paths') for (const d of have) if (gone.includes(d.up!)) d.up = form === 'children' ? null : d.up;
      change({ remove: gone });
    } else if (kind === 15) {
      const some = have.filter(() => r.chance(0.8)).map((d) => ({ ...d, ...(r.chance(0.3) && values()) }));
      if (r.chance(0.5)) some.reverse();
      have = some;
      grow(r.int(3));
      const rows = rowsNow();
      name = `rowData ${JSON.stringify(have.map((d) => [d.id, d.path?.join('/') ?? d.up, d.n, d.v, d.w].join(' ')))}`;
      act = ({ api }) => api.setGridOption('rowData', structuredClone(rows));
    } else if (kind < 18) {
      const state = [...new Set(Array.from({ length: r.int(3) }, () => r.pick(['n', 'v', 'w', 'ag-Grid-AutoColumn'])))].map((colId) => ({ colId, sort: r.pick(['asc', 'desc']) }));
      // texts among numbers have no order that holds together
      if (sums) state.splice(0, state.length, ...state.filter((s) => s.colId !== 'v'));
      name = `sort ${JSON.stringify(state)}`;
      act = ({ api }) => api.applyColumnState({ state: state.map((s, i) => ({ ...s, sortIndex: i })), defaultState: { sort: null } });
    } else if (kind === 18 || kind === 19) {
      const model: any = {};
      if (r.chance(0.4)) model.n = { filterType: 'text', type: 'contains', filter: r.pick(['x', 'y', '1', 'z2']) };
      if (r.chance(0.3)) model.w = { filterType: 'number', type: 'greaterThan', filter: r.int(5) };
      if (r.chance(0.25) && (whole || (aggFunc === null && !sums))) {
        model.v = { filterType: 'number', type: 'lessThan', filter: r.int(60) };
        // AG Grid compares these as objects: 4 is not equal to 4, and an average of nothing is less than anything
        if (aggFunc === 'count' || aggFunc === 'avg') Object.assign(model.v, { type: 'greaterThan', filter: model.v.filter % 20 + 0.5 });
      }
      if (r.chance(0.25)) model['ag-Grid-AutoColumn'] = { filterType: 'text', type: 'contains', filter: r.pick(['A', 'B', 'r1', 'x']) };
      if (lists && model['ag-Grid-AutoColumn']) {
        const ends: string[] = [];
        sides[0].api.forEachNode((n: any) => { if (!n.group) ends.push(n.getRoute().join('/')); });
        model['ag-Grid-AutoColumn'] = { filterType: 'set', values: [...ends.filter(() => more.chance(0.4)), 'gone'] };
      }
      name = `filter ${JSON.stringify(model)}`;
      act = ({ api }) => api.setFilterModel(model);
    } else if (kind === 20) { const text = r.pick(['x', 'a', 'b', 'x1', 'z', '', '', '']); name = `quick filter "${text}"`; act = ({ api }) => api.setGridOption('quickFilterText', text); }
    else if (kind === 21 || kind === 22) {
      const on = r.chance(0.65);
      const everything = r.chance(0.2);
      name = `select ${everything ? 'all' : id} ${on}`;
      act = ({ api }) => { if (!groupSelects) return; if (everything) { if (on) api.selectAll(); else api.deselectAll(); return; } const n = api.getDisplayedRowAtIndex(at); if (n && !n.footer && !n.detail) n.setSelected(on); };
    } else if (kind === 23) {
      const to = `x${r.int(6)}`;
      name = `edit ${id} ${to}`;
      const row = sides[0].api.getDisplayedRowAtIndex(at);
      const d = row && !row.footer && !row.detail && have.find((x) => x.id === row.data?.id);
      if (d) { d.n = to; edited = true; }
      act = ({ api }) => { if (d) api.getDisplayedRowAtIndex(at).setDataValue('n', to); };
    }
    history.push(name);
    // after rows changed AG Grid leaves some as they were filtered, also when the group they are in passes now and did not before,
    // or the other way round: it is asked to filter all of them again, and ours is not
    if (kind >= 6 && kind <= 15) {
      const change = act;
      act = (s) => {
        change(s);
        const { api } = s;
        const model = api.getFilterModel();
        const text = api.getGridOption('quickFilterText');
        if (Object.keys(model).length === 0 && !text) return;
        // with that it finds out about rows edited since then too
        if (s !== sides[0]) { if (edited) api.onFilterChanged(); edited = false; return; }
        api.setFilterModel(null); api.setGridOption('quickFilterText', '');
        api.setGridOption('quickFilterText', text); api.setFilterModel(model);
      };
    }
    for (const s of sides) try { act(s); } catch (e) { failed = `step ${k} ${name}: ${sides.indexOf(s)} threw ${(e as Error).stack}`; }
    if (failed) break;
    // what is a group is known at once, whatever is still to be drawn
    const now = sides.map(({ api }) => { const out: string[] = []; api.forEachNode((n: any) => out.push(`${n.id} ${n.group} ${n.key} ${n.level}`)); return out.join(', '); });
    if (now[0] !== now[1]) { failed = `step ${k} ${name}: at once\n    ag:  ${now[0]}\n    own: ${now[1]}`; break; }
    await wait(k === 0 ? 300 : 70);
    const [a, b] = sides.map(look) as [any, any];
    if (lists) for (const [i, side] of [a, b].entries()) {
      const { api } = sides[i];
      side.list = (await api.getColumnFilterInstance('ag-Grid-AutoColumn')).getFilterKeys().slice().sort().join(' ');
      side.model = JSON.stringify(Object.entries(api.getFilterModel()).sort());
    }
    // AG Grid leaves cells as they are when a row becomes a group, and its total rows where their groups were at first
    if (a.cells.join() !== b.cells.join()) { sides[0].api.redrawRows(); await wait(40); a.cells = look(sides[0]).cells; }
    let files = k % 6 === 0 ? sides.map(({ api }) => [{}, { skipRowGroups: true }, ...(options.groupTotalRow ? [] : [{ exportedRows: 'all' }])].map((p) => api.getDataAsCsv(p)).join('\n\n').replace(/^" -> .*(?= -> Total )/gm, '"')) : ['', ''];
    // AG Grid's headers in closed groups leave their totals to a total row only if they were seen open before
    if (files[0] !== files[1] && options.groupTotalRow) {
      const hidden = (n: any) => { for (let p = n.parent; p && p.level >= 0; p = p.parent) if (!p.expanded) return true; return false; };
      files = sides.map(({ api }) => api.getDataAsCsv({ processCellCallback: ({ column, node, value }: any) => (column.getColId() === 'v' && node?.group && !node.footer && hidden(node) ? '-' : value) }));
    }
    // the order in which groups and the rows in them are said to be selected is up to each
    const said = sides.map((s) => s.events.splice(0).sort().join('; '));
    (globalThis as any).TRACE?.push(`${k} ${name}\n   ag  ${a.shown.join(', ')}\n   own ${b.shown.join(', ')}`);
    const bad = Object.keys(a).filter((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]));
    if (bad.length === 0 && said[0] === said[1] && files[0] === files[1]) continue;
    const apart = (x: any, y: any) => (Array.isArray(x) ? [x.filter((l: string) => !y.includes(l)).slice(0, 6), y.filter((l: string) => !x.includes(l)).slice(0, 6)] : [x, y]).map((l) => JSON.stringify(l));
    failed = `step ${k} ${name}: ${bad.map((key) => { const [x, y] = apart(a[key], b[key]); return `${key}\n    ag:  ${x}\n    own: ${y}`; }).join('\n    ')}`;
    if (said[0] !== said[1]) failed += `\n    ag told:  ${said[0]}\n    own told: ${said[1]}`;
    if (files[0] !== files[1]) { const [x, y] = apart(files[0].split('\n'), files[1].split('\n')); failed += `\n    ag wrote:  ${x}\n    own wrote: ${y}`; }
  }
  for (const { api } of sides) api.destroy();
  box.remove();
  return failed && `${failed}\n    ${history.join('\n    ')}`;
}

export async function trees(libs: Lib[], from: number, runs: number, steps: number) {
  const out: { name: string; failed: string | null }[] = [];
  for (let i = 0; i < runs; i++) out.push({ name: `run ${from + i}`, failed: await run(libs, from + i, steps).catch((e) => `threw ${e.stack}`) });
  return out;
}
