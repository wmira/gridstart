/** Random selecting on two grids side by side: clicks, keys, checkboxes and API calls while rows come, go, tick and get filtered. */
type Lib = { createGrid: (host: HTMLElement, options: any) => any };
const frame = () => new Promise((ok) => requestAnimationFrame(ok));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const settle = async () => { await wait(40); await frame(); await frame(); await wait(15); await frame(); };

const WATCH = new Set(['rowDataUpdated', 'modelUpdated', 'cellClicked', 'rowClicked', 'rowSelected', 'selectionChanged', 'cellValueChanged', 'columnHeaderClicked', 'sortChanged']);
const SELECTION = 'ag-Grid-SelectionColumn';

function dice(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (n: number) => Math.floor(next() * n);
  return { int, chance: (p: number) => next() < p, pick: <X>(xs: readonly X[]): X => xs[int(xs.length)] };
}
type Dice = ReturnType<typeof dice>;
type Data = { id: string; a: string; b: string; n: number };
const data = (r: Dice, id: string): Data => ({ id, a: r.pick(['x', 'y', 'z']), b: r.pick(['p', 'q']), n: r.int(20) });

/** The options for one run. `isRowSelectable` functions are shared, so that a change of options does not always change them. */
const canA = (node: any) => node.group || node.data.n % 4 !== 0;
const canB = (node: any) => node.group || node.data.n > 5;
function options(r: Dice, grouped: boolean, strings = false): any {
  const isRowSelectable = r.pick([undefined, undefined, canA, canB]);
  if (r.chance(0.25) || strings) {
    return {
      rowSelection: r.pick(['multiple', 'multiple', 'single']), isRowSelectable, rowMultiSelectWithClick: r.chance(0.3), suppressRowClickSelection: r.chance(0.3), suppressRowDeselection: r.chance(0.3),
      ...(grouped ? { groupSelectsChildren: r.chance(0.5), groupSelectsFiltered: r.chance(0.5) } : {}),
    };
  }
  const common = {
    isRowSelectable, enableClickSelection: r.pick([true, true, false, 'enableSelection', 'enableDeselection']), enableSelectionWithoutKeys: r.chance(0.3), hideDisabledCheckboxes: r.chance(0.4),
    checkboxes: r.pick([undefined, undefined, true, false, (p: any) => p.node.group || p.data.n % 3 !== 0]), ...(grouped ? { checkboxLocation: r.pick([undefined, 'autoGroupColumn']) } : {}),
  };
  if (r.chance(0.2)) return { rowSelection: { mode: 'singleRow', ...common } };
  return { rowSelection: { mode: 'multiRow', ...common, selectAll: r.pick([undefined, 'all', 'filtered', 'currentPage']), headerCheckbox: r.pick([undefined, true, false]), ...(grouped ? { groupSelects: r.pick(['self', 'descendants', 'filteredDescendants']) } : {}) } };
}
const LEGACY = { rowSelection: undefined, isRowSelectable: undefined, rowMultiSelectWithClick: false, suppressRowClickSelection: false, suppressRowDeselection: false, groupSelectsChildren: false, groupSelectsFiltered: false };

interface Side { api: any; host: HTMLElement; events: string[] }
type Step = { name: string; run: (s: Side) => any };
const VIEW = 9;

function step(r: Dice, rows: Map<string, Data>, fresh: () => string, grouped: boolean, strings: boolean): Step {
  const kind = r.int(25);
  const at = r.int(VIEW);
  const keys = r.pick([{}, {}, {}, { ctrlKey: true }, { ctrlKey: true }, { shiftKey: true }, { shiftKey: true }, { shiftKey: true, ctrlKey: true }, { metaKey: true }]);
  const says = Object.keys(keys).join('+');
  const click = (el: Element | null | undefined) => { el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...keys })); };
  const row = (s: Side) => s.host.querySelector(`.ag-row[row-index="${at}"]`);
  const some = (n: number) => { const ids = [...rows.keys()]; return [...new Set(Array.from({ length: Math.min(n, ids.length) }, () => r.pick(ids)))]; };
  if (kind < 6) { const col = r.pick(['n', 'n', SELECTION]); return { name: `click row ${at} in ${col} ${says}`, run: (s) => {
    // a click on a partly selected group leaves AG Grid with nothing selected when the filter has a say in it
    if (grouped && !says && s.api.getDisplayedRowAtIndex(at)?.isSelected() === undefined && (s.api.getGridOption('groupSelectsFiltered') || s.api.getGridOption('rowSelection')?.groupSelects === 'filteredDescendants')) return;
    click(row(s)?.querySelector(`.ag-cell[col-id="${col}"]`));
  } }; }
  if (kind < 9) return { name: `click checkbox of row ${at} ${says}`, run: (s) => click(row(s)?.querySelector('.ag-selection-checkbox input')) };
  if (kind === 9) return { name: 'click header checkbox', run: (s) => click([...s.host.querySelectorAll('.ag-header-select-all input')].find((el) => !el.closest('.ag-hidden'))) };
  if (kind === 10) return { name: `space on row ${at} ${says}`, run: (s) => { row(s)?.querySelector('.ag-cell[col-id="n"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true, ...keys } as any)); } };
  if (kind === 11) {
    if (r.chance(0.3)) return { name: 'ctrl+a', run: (s) => { row(s)?.querySelector('.ag-cell[col-id="n"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', keyCode: 65, ctrlKey: true, bubbles: true, cancelable: true } as any)); } };
    const mode = r.pick([undefined, 'all', 'filtered', 'currentPage']);
    const what = r.pick(['selectAll', 'deselectAll', 'deselectAll']);
    return r.pick<Step>([{ name: `${what} ${mode}`, run: ({ api }) => api[what](mode) }, { name: `${what}Filtered`, run: ({ api }) => api[`${what}Filtered`]() }, { name: `${what}OnCurrentPage`, run: ({ api }) => api[`${what}OnCurrentPage`]() }]);
  }
  if (kind === 12 || kind === 13) {
    const on = r.chance(0.7);
    const clear = r.chance(0.3);
    if (r.chance(0.5)) return { name: `line ${at} setSelected ${on} ${clear}`, run: ({ api }) => {
      const node = api.getDisplayedRowAtIndex(at);
      // with groups standing for their rows, AG Grid's own rows of the group are cleared too, so nothing is left
      node?.setSelected(on, clear && !(node.group && (api.getGridOption('groupSelectsChildren') || /escendants/.test(api.getGridOption('rowSelection')?.groupSelects))));
    } };
    const ids = some(1 + r.int(5));
    return { name: `setNodesSelected ${ids} ${on}`, run: ({ api }) => api.setNodesSelected({ nodes: ids.map((id) => api.getRowNode(id)), newValue: on }) };
  }
  if (kind < 18) {
    const t: any = {};
    const gone = r.chance(0.5) ? some(r.int(4)) : [];
    if (gone.length > 0) t.remove = gone.map((id) => ({ id }));
    for (const id of gone) rows.delete(id);
    const upd = r.chance(0.7) ? some(1 + r.int(6)) : [];
    if (upd.length > 0) t.update = upd.map((id) => { const d = r.chance(0.5) ? { ...rows.get(id)!, n: r.int(20) } : data(r, id); rows.set(id, d); return d; });
    if (r.chance(0.5)) t.add = Array.from({ length: 1 + r.int(3) }, () => { const d = data(r, fresh()); rows.set(d.id, d); return d; });
    const own = () => ({ ...t, update: t.update?.map((d: Data) => ({ ...d })), add: t.add?.map((d: Data) => ({ ...d })) });
    return kind < 17 ? { name: `transaction ${JSON.stringify(t)}`, run: ({ api }) => { api.applyTransaction(own()); } }
      : { name: `async transaction ${JSON.stringify(t)}`, run: ({ api }) => { api.applyTransactionAsync(own()); api.flushAsyncTransactions(); } };
  }
  if (kind === 18) {
    const [id] = some(1);
    if (id === undefined) return { name: 'nothing', run: () => {} };
    const n = r.int(20);
    rows.set(id, { ...rows.get(id)!, n });
    return { name: `${id} setDataValue ${n}`, run: ({ api }) => {
      // AG Grid's groups miss an edit that changes whether a row can be selected
      if (grouped && (api.getGridOption('isRowSelectable') ?? api.getGridOption('rowSelection')?.isRowSelectable)) api.applyTransaction({ update: [{ ...rows.get(id)! }] });
      else api.getRowNode(id).setDataValue('n', n);
    } };
  }
  if (kind === 19) {
    const kept = [...rows.values()].filter(() => r.chance(0.85)).map((d) => (r.chance(0.3) ? { ...d, n: r.int(20) } : d));
    if (r.chance(0.5)) kept.push(data(r, fresh()));
    rows.clear();
    for (const d of kept) rows.set(d.id, d);
    return { name: `rowData ${kept.length}`, run: ({ api }) => api.setGridOption('rowData', kept.map((d) => ({ ...d }))) };
  }
  if (kind === 20) { const m = r.chance(0.3) ? null : { n: { filterType: 'number', type: 'greaterThan', filter: r.int(14) } }; return { name: `filter ${JSON.stringify(m)}`, run: ({ api }) => api.setFilterModel(m) }; }
  if (kind === 21) { const colId = r.pick(['n', 'id', SELECTION]); const state = [{ /* gridstart leaves groups where they are */ colId: grouped && colId === SELECTION ? 'n' : colId, sort: r.pick(['asc', 'desc', null]) }]; return { name: `sort ${JSON.stringify(state)}`, /* AG Grid sorts without looking at edited cells' filters again */ run: ({ api }) => { api.refreshClientSideRowModel('filter'); api.applyColumnState({ state, defaultState: { sort: null } }); } }; }
  if (kind === 22) { const o = { ...LEGACY, ...options(r, grouped, strings) }; return { name: `options ${show(o)}`, run: ({ api }) => { api.updateGridOptions(o); /* AG Grid's checkboxes miss some changes until then */ if (strings) for (const on of [false, true]) api.setColumnsVisible(['a'], on); /* or what a switch from groups for rows to groups for themselves does to those */ if (grouped) api.refreshClientSideRowModel('group'); api.redrawRows(); } }; }
  if (grouped && kind === 23) { const open = r.chance(0.6); return r.chance(0.3) ? { name: `expandAll ${open}`, run: ({ api }) => (open ? api.expandAll() : api.collapseAll()) } : { name: `line ${at} expand ${open}`, run: ({ api }) => { const node = api.getDisplayedRowAtIndex(at); if (node?.group) node.setExpanded(open); } }; }
  if (grouped && kind === 24) { const cols = r.pick([['a'], ['a', 'b'], ['b', 'a'], []]); return { name: `group by ${cols}`, run: ({ api }) => {
    // AG Grid never lets go of selected groups when the last grouping goes
    if (cols.length === 0) for (const node of api.getSelectedNodes()) if (node.group) node.setSelected(false);
    api.setRowGroupColumns(cols);
  } }; }
  return { name: 'nothing', run: () => {} };
}

const show = (x: any): string => JSON.stringify(x, (_, v) => (v === undefined ? '<undefined>' : typeof v === 'function' ? `<${v.name || 'function'}>` : v)) ?? 'undefined';
const state = (el: HTMLInputElement | null | undefined) => (!el || el.closest('.ag-invisible,.ag-hidden,[hidden]') ? '-' : `${el.indeterminate ? '?' : el.checked ? 'x' : 'o'}${el.disabled ? ' off' : ''} ${/* AG Grid does not always reword it */ el.getAttribute('aria-label')?.replace('Row Selection is disabled for this row', 'Press Space to toggle row selection')}`);

function look({ api, host, events }: Side, grouped: boolean): Record<string, any> {
  const nodes: any[] = [];
  const add = (n: any) => nodes.push(`${n.id} ${n.isSelected()} ${n.selectable}`);
  api.forEachNodeAfterFilter(add);
  const lines = Array.from({ length: VIEW }, (_, i) => host.querySelector(`.ag-row[row-index="${i}"]`));
  return {
    // expanding everything updates AG Grid's model twice
    events: events.splice(0).filter((e, i, all) => e !== 'modelUpdated' || all[i - 1] !== e),
    selected: api.getSelectedNodes().map((n: any) => n.id).join(), rows: api.getSelectedRows().map((d: any) => d.id).join(),
    nodes: nodes.sort(), columns: api.getAllDisplayedColumns().map((c: any) => `${c.getColId()} ${c.getActualWidth()}`).join(),
    lines: lines.map((el) => el && `${el.getAttribute('row-id')} ${el.classList.contains('ag-row-selected')} ${el.getAttribute('aria-selected') === 'true'} ${state(el.querySelector<HTMLInputElement>('.ag-selection-checkbox input'))}`),
    header: [...host.querySelectorAll<HTMLInputElement>('.ag-header-select-all input')].map(state).filter((x) => x !== '-').join(),
    ...(grouped ? { best: api.getBestCostNodeSelection()?.map((n: any) => n.id).join() } : {}),
  };
}

/** Where they are known to part ways; see "Different on purpose" in the README. */
type Skip = (what: string, a: any, b: any) => boolean;

export async function play(libs: Lib[], from: number, runs: number, steps: number, grouped: boolean, skip: Skip = () => false): Promise<{ name: string; failed: string | null }[]> {
  return Promise.all(Array.from({ length: runs }, async (_, i) => {
    const seed = from + i;
    const r = dice(seed);
    let n = 0;
    const fresh = () => `r${n++}`;
    const rows = new Map(Array.from({ length: [6, 14, 40][seed % 3] }, () => { const d = data(r, fresh()); return [d.id, d] as const; }));
    // columns with checkboxes of their own belong to the older options
    const strings = seed % 7 === 0;
    const own = options(r, grouped, strings);
    const byId = seed % 5 !== 0;
    const selectionColumnDef = r.pick([undefined, { sortable: true, width: 60 }]);
    const group = r.pick([['a'], ['a', 'b']]);
    const open = r.pick([0, 1, -1]);
    const columnDefs = () => [
      { field: 'id', filter: true, ...(strings ? { checkboxSelection: true, headerCheckboxSelection: true, headerCheckboxSelectionFilteredOnly: seed % 2 === 0, showDisabledCheckboxes: seed % 3 === 0 } : {}) },
      { field: 'n', filter: 'agNumberColumnFilter' },
      ...(grouped ? ['a', 'b'].map((field) => ({ field, rowGroup: group.includes(field), hide: true })) : [{ field: 'a' }]),
    ];
    const box = document.createElement('div');
    box.style.cssText = 'display:flex;gap:8px';
    document.body.append(box);
    const sides = libs.map(({ createGrid }): Side => {
      const host = document.createElement('div');
      host.style.cssText = 'width:700px;height:420px;flex:none';
      box.append(host);
      const events: string[] = [];
      const api = createGrid(host, {
        theme: 'legacy', rowHeight: 30, headerHeight: 40, animateRows: false, columnDefs: columnDefs(), rowData: [...rows.values()].map((d) => ({ ...d })), selectionColumnDef, ...(grouped ? { groupDefaultExpanded: open } : {}),
        ...(byId ? { getRowId: (p: any) => p.data.id } : {}), ...own,
      });
      api.addGlobalListener((type: string, e: any) => {
        // clicking in a group may have AG Grid tell of its nameless root
        if (!WATCH.has(type) || (type === 'rowSelected' && e.node.id === 'ROOT_NODE_ID')) return;
        events.push(type === 'rowSelected' ? `${type} ${e.node.id} ${e.node.isSelected()} ${/* where it was or where it is now */ e.source === 'selectableChanged' || e.source === 'rowGroupChanged' ? '' : e.rowIndex} ${e.source} ${e.event?.type}` : type === 'selectionChanged' ? `${type} ${e.source} ${e.selectedNodes.map((x: any) => x.id)}` : type);
      });
      return { api, host, events };
    });
    await wait(500);
    for (const s of sides) s.events.length = 0;
    const history = [`options ${show(own)}${byId ? '' : ', rows without ids'}`];
    let failed: string | null = null;
    let unheard = false;
    const compare = (what: string) => {
      const [a, b] = sides.map((s) => look(s, grouped));
      if (grouped) {
        const last = history[history.length - 1];
        // regrouping where a function says what can be selected: AG Grid gives another source, and no `selectionChanged`
        if (last.startsWith('group by') && a.events.some((e: string) => /^rowSelected row-group.*selectableChanged/.test(e))) {
          a.events = a.events.map((e: string) => (e.startsWith('rowSelected row-group') ? e.replace('selectableChanged', 'rowGroupChanged') : e));
          if (!a.events.some((e: string) => e.startsWith('selectionChanged'))) b.events = b.events.filter((e: string) => !e.startsWith('selectionChanged rowGroupChanged'));
        }
        // the order AG Grid gets to changed groups in follows from its bookkeeping
        const loose = (e: string) => /^rowSelected .*(selectableChanged|rowGroupChanged)/.test(e);
        for (const x of [a, b]) {
          const sorted = x.events.filter(loose).sort();
          x.events = x.events.map((e: string) => (loose(e) ? sorted.shift() : e));
        }
      }
      // a Shift-click that ends with nothing selected goes without an event in AG Grid
      const quiet = b.events.findIndex((e: string, j: number) => /^selectionChanged (rowClicked|checkboxSelected|spaceKey) $/.test(e) && a.events[j] !== e);
      if (a.events.some((e: string) => /^(selectionChanged|modelUpdated)/.test(e))) unheard = false;
      if (quiet >= 0 && history[history.length - 1].includes('shiftKey')) {
        b.events.splice(quiet, 1);
        b.events = b.events.filter((e: string) => !/^rowSelected row-group\S* false/.test(e) || a.events.includes(e));
        unheard = true;
      }
      // and so its header checkbox does not hear of it, nor do its groups
      if (unheard) {
        b.header = a.header;
        for (const k of ['nodes', 'lines']) b[k] = b[k].map((x: any, j: number) => (typeof x === 'string' && x.startsWith('row-group') ? a[k][j] : x));
      }
      // AG Grid's header checkbox misses a cell edit that changes whether a row can be selected
      if (/^[?x]/.test(a.header) && /^[?x]/.test(b.header) && history.slice(-6).some((x) => x.includes('setDataValue'))) b.header = a.header;
      for (const k of Object.keys(a)) {
        if (show(a[k]) === show(b[k]) || skip(k, a, b)) continue;
        const at = Array.isArray(a[k]) ? a[k].findIndex((x: any, j: number) => show(x) !== show(b[k][j])) : -1;
        return `${what}: ${k}\n    ag:  ${show(at < 0 ? a[k] : a[k].slice(at, at + 6)).slice(0, 700)}\n    own: ${show(at < 0 ? b[k] : b[k].slice(at, at + 6)).slice(0, 700)}\n  after: ${history.slice(-Number((globalThis as any).STEPS ?? 7)).join('\n         ')}`;
      }
      return null;
    };
    failed = compare('at first');
    let regrouped = false;
    for (let k = 0; k < steps && failed === null; k++) {
      const s = step(r, byId ? rows : new Map(), fresh, grouped, strings);
      history.push(s.name);
      for (const side of sides) try {
        s.run(side);
        // see enterprise.ts: AG Grid's groups change places once a row joins one of them, gridstart's do not
        if (regrouped && /^(async )?(transaction|rowData)| setDataValue /.test(s.name)) side.api.refreshClientSideRowModel('group');
      } catch (e) { side.events.push(`threw ${(e as Error).message}`); }
      regrouped ||= /^(group by|options)/.test(s.name);
      // what a page reads straight after the call
      const now = sides.map(({ api }) => api.getSelectedNodes().map((x: any) => x.id).join());
      if (now[0] !== now[1] && !skip('now', now[0], now[1])) failed = `step ${k}, right after ${s.name}: ${now.join(' | ')}\n  after: ${history.slice(-Number((globalThis as any).STEPS ?? 7)).join('\n         ')}`;
      await settle();
      failed ??= compare(`step ${k}`);
      // those groups stay behind in AG Grid until something else changes them
      if (unheard && grouped) break;
    }
    for (const { api } of sides) api.destroy();
    box.remove();
    return { name: `run ${seed}`, failed };
  }));
}
