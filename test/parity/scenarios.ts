/** Page code written once and run on both grids; everything it logs must be the same. */
type Lib = { createGrid: (host: HTMLElement, options: any) => any };
interface Ctx { create: (options: any, size?: string) => any; host: HTMLElement; log: (...x: any[]) => void; settle: () => Promise<void> }
const frame = () => new Promise((ok) => requestAnimationFrame(ok));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const settle = async () => { await wait(80); await frame(); await frame(); await wait(30); };

const rows = () => [{ id: 'a', n: 3, s: 'x' }, { id: 'b', n: 1, s: 'y' }, { id: 'c', n: 2, s: 'x' }];
const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, n: (i * 7919) % 1000, s: 'xyz'[i % 3] }));
const byId = { getRowId: (p: any) => p.data.id, theme: 'legacy' };
const cell = (host: HTMLElement, row: number, col: string) => host.querySelector<HTMLElement>(`.ag-row[row-index="${row}"] .ag-cell[col-id="${col}"]`);
const row = (host: HTMLElement, i: number) => host.querySelector<HTMLElement>(`.ag-row[row-index="${i}"]`);
const widths = (api: any) => api.getAllDisplayedColumns().map((c: any) => `${c.getColId()} ${c.getActualWidth()}`);
const order = (api: any) => { const ids: string[] = []; api.forEachNodeAfterFilterAndSort((n: any) => ids.push(n.id)); return ids.join(); };

const SCENARIOS: Record<string, (c: Ctx) => Promise<void>> = {
  'flex and size limits': async ({ create, log, settle }) => {
    const api = create({ columnDefs: [{ field: 'id', flex: 1 }, { field: 'n', flex: 2, maxWidth: 300 }, { field: 's', width: 100 }, { colId: 'x', field: 's', flex: 1, minWidth: 250 }], rowData: rows() });
    await settle();
    log(widths(api).map((w: string) => w.replace(/\d+$/, (n) => String(Math.round(+n / 10)))));
    api.setColumnWidths([{ key: 's', newWidth: 150 }]);
    await settle();
    log(widths(api).map((w: string) => w.replace(/\d+$/, (n) => String(Math.round(+n / 10)))));
  },
  'default and typed columns': async ({ create, log, settle, host }) => {
    const api = create({
      defaultColDef: { width: 120, valueFormatter: (p: any) => `<${p.value}>`, headerClass: 'dflt' }, columnTypes: { money: { width: 77, valueFormatter: (p: any) => `$${p.value}`, cellClass: 'money' } },
      columnDefs: [{ field: 'id' }, { field: 'n', type: 'money' }, { colId: 'm2', field: 'n', type: ['money'], width: 90 }, { colId: 'r', field: 'n', type: 'rightAligned' }, { colId: 'plain', field: 'n' }], rowData: rows(),
    });
    await settle();
    log(widths(api), [0, 1].map((i) => ['id', 'n', 'm2', 'r', 'plain'].map((c) => `${cell(host, i, c)!.textContent} ${cell(host, i, c)!.classList.contains('money')} ${cell(host, i, c)!.classList.contains('ag-right-aligned-cell')}`)));
    log([...host.querySelectorAll('.ag-header-cell')].map((h) => h.classList.contains('dflt') || h.classList.contains('ag-right-aligned-header')));
  },
  'row and cell classes follow the data': async ({ create, log, settle, host }) => {
    const api = create({
      rowClass: 'base', getRowClass: (p: any) => (p.data.n > 2 ? ['big', 'hot'] : undefined), rowClassRules: { odd: (p: any) => p.data.n % 2 === 1 }, getRowStyle: (p: any) => (p.data.s === 'x' ? { fontWeight: '700' } : undefined),
      columnDefs: [{ field: 'id' }, { field: 'n', cellClassRules: { low: (p: any) => p.value < 2, 'two words': (p: any) => p.data.s === 'x' }, cellStyle: (p: any) => ({ color: p.value > 2 ? 'red' : 'green' }) }], rowData: rows(),
    });
    const look = () => [0, 1, 2].map((i) => [row(host, i)!.classList.contains('base'), row(host, i)!.classList.contains('odd'), row(host, i)!.style.fontWeight, ['low', 'two', 'words'].map((c) => cell(host, i, 'n')!.classList.contains(c)), cell(host, i, 'n')!.style.color]);
    await settle();
    log(look(), [0, 1, 2].map((i) => row(host, i)!.classList.contains('big')));
    api.applyTransaction({ update: [{ id: 'a', n: 0, s: 'y' }, { id: 'b', n: 5, s: 'x' }] });
    await settle();
    log([0, 1, 2].map((i) => [cell(host, i, 'n')!.textContent, row(host, i)!.classList.contains('odd'), ['low', 'two', 'words'].map((c) => cell(host, i, 'n')!.classList.contains(c)), cell(host, i, 'n')!.style.color]));
  },
  'component renderers live and die with their cells': async ({ create, log, settle, host }) => {
    const calls: string[] = [];
    class Bar {
      el = document.createElement('b');
      init(p: any) { calls.push(`init ${p.data.id}`); this.el.textContent = `[${p.value}]`; }
      getGui() { return this.el; }
      refresh(p: any) { calls.push(`refresh ${p.data.id} ${p.value}`); if (p.value > 50) return false; this.el.textContent = `(${p.value})`; return true; }
      destroy() { calls.push('destroy'); }
    }
    const take = () => calls.splice(0).sort();
    const api = create({ columnDefs: [{ field: 'id' }, { field: 'n', cellRenderer: 'bar' }, { colId: 'f', field: 's', cellRenderer: (p: any) => { const e = document.createElement('em'); e.textContent = p.value + p.node.id; return e; } }], components: { bar: Bar }, rowData: rows() });
    await settle();
    log(take(), [0, 1, 2].map((i) => [cell(host, i, 'n')!.innerHTML.includes('<b>'), cell(host, i, 'n')!.textContent, cell(host, i, 'f')!.textContent, !!cell(host, i, 'f')!.querySelector('em')]));
    api.applyTransaction({ update: [{ id: 'a', n: 9, s: 'x' }] });
    await settle();
    log(take(), cell(host, 0, 'n')!.textContent);
    api.applyTransaction({ update: [{ id: 'a', n: 99, s: 'x' }] });
    await settle();
    log(take(), cell(host, 0, 'n')!.textContent);
    api.applyTransaction({ update: [{ id: 'b', n: 1, s: 'changed' }] });
    await settle();
    log(take(), cell(host, 1, 'f')!.textContent);
    api.refreshCells({ force: true, columns: ['n'], rowNodes: [api.getRowNode('b')] });
    await settle();
    log(take());
    api.destroy();
    log(take());
  },
  'refreshCells shows data changed behind the grid': async ({ create, log, settle, host }) => {
    const data = rows();
    const api = create({ columnDefs: [{ field: 'id' }, { field: 'n' }], rowData: data });
    await settle();
    data[0].n = 42;
    await settle();
    log(cell(host, 0, 'n')!.textContent);
    api.refreshCells();
    await settle();
    log(cell(host, 0, 'n')!.textContent);
    data[1].n = 43;
    api.redrawRows();
    await settle();
    log(cell(host, 1, 'n')!.textContent);
  },
  'external filter': async ({ create, log, settle }) => {
    let min = 0;
    const api = create({ columnDefs: [{ field: 'id' }, { field: 'n', filter: true }], rowData: rows(), isExternalFilterPresent: () => min > 0, doesExternalFilterPass: (n: any) => n.data.n >= min });
    await settle();
    log(order(api), api.isAnyFilterPresent());
    min = 2;
    api.onFilterChanged();
    log(order(api), api.isAnyFilterPresent(), api.isColumnFilterPresent());
    await api.setColumnFilterModel('n', { filterType: 'number', type: 'equals', filter: 3 });
    api.onFilterChanged();
    log(order(api), api.getColumnFilterModel('n'), api.getColumnFilterModel('id'));
    api.applyTransaction({ update: [{ id: 'b', n: 3, s: 'q' }] });
    log(order(api));
  },
  'sort orders, keys and options': async ({ create, log, settle, host }) => {
    const api = create({ alwaysMultiSort: true, sortingOrder: ['desc', 'asc'], columnDefs: [{ field: 'id' }, { field: 's', sort: 'asc', sortingOrder: ['asc', null] }, { field: 'n', sortable: false }], rowData: rows() });
    await settle();
    const state = () => api.getColumnState().map((c: any) => `${c.colId} ${c.sort} ${c.sortIndex}`);
    const click = (col: string, init = {}) => host.querySelector(`.ag-header-cell[col-id="${col}"] .ag-header-cell-label`)!.dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
    log(state(), order(api));
    for (const col of ['id', 'id', 's', 's', 'n', 'id']) { click(col); await settle(); log(col, state(), order(api)); }
    api.updateGridOptions({ alwaysMultiSort: false, multiSortKey: 'ctrl' });
    for (const init of [{ ctrlKey: true }, { shiftKey: true }]) { click('s', init); await settle(); log(state(), order(api)); }
    log([...host.querySelectorAll('.ag-header-cell')].map((h) => h.getAttribute('aria-sort')));
  },
  'comparator gets nodes and direction': async ({ create, log, settle }) => {
    const seen = new Set<string>();
    const api = create({ columnDefs: [{ field: 'n', comparator: (a: any, b: any, x: any, y: any, desc: boolean) => { seen.add(`${typeof x.data.id} ${typeof y.data.id} ${desc}`); return x.data.s < y.data.s ? -1 : x.data.s > y.data.s ? 1 : a - b; } }], rowData: rows() });
    await settle();
    for (const sort of ['asc', 'desc']) { api.applyColumnState({ state: [{ colId: 'n', sort }] }); log(order(api)); }
    log([...seen].sort());
    // the sorted value stays the same and only what the comparator looks up changes
    api.applyTransaction({ update: [{ id: 'c', n: 2, s: 'z' }] });
    log(order(api));
  },
  'heights, scrolling and rendered rows': async ({ create, log, settle, host }) => {
    const api = create({ rowHeight: 25, headerHeight: 30, rowBuffer: 4, columnDefs: [{ field: 'id' }, { field: 'n' }], rowData: many(500) }, '600px;height:331px');
    const seen = () => [...host.querySelectorAll('.ag-row')].filter((r) => { const a = r.getBoundingClientRect(); const b = host.getBoundingClientRect(); return a.height > 0 && a.bottom > b.top + 33 && a.top < b.bottom - 3; }).map((r) => +r.getAttribute('row-index')!).sort((a, b) => a - b);
    await settle();
    log(seen()[0], seen().length, api.getRowNode('r7').rowTop);
    for (const [i, where] of [[250, 'top'], [100, 'bottom'], [300, 'middle'], [301, null], [499, null], [0, null]] as const) { api.ensureIndexVisible(i, where); await settle(); log(i, where, Math.round(seen()[0] / 2), seen().includes(i)); }
    api.ensureNodeVisible(api.getRowNode('r321'), 'middle');
    await settle();
    log(seen().includes(321), api.getDisplayedRowAtIndex(321).id);
    api.setGridOption('rowHeight', 50);
    api.resetRowHeights?.();
  },
  'auto height shows every row': async ({ create, log, settle, host }) => {
    const api = create({ domLayout: 'autoHeight', rowHeight: 20, columnDefs: [{ field: 'id' }], rowData: many(60) }, '600px');
    await settle();
    log(host.querySelectorAll('.ag-row[row-index]').length, Math.abs(host.clientHeight - 60 * 20 - 49) < 6);
    api.applyTransaction({ add: many(3).map((r) => ({ ...r, id: `new ${r.id}` })) });
    await settle();
    log(host.querySelectorAll('.ag-row[row-index]').length);
  },
  'async batches land once per wait': async ({ create, log, settle }) => {
    const api = create({ asyncTransactionWaitMillis: 50, columnDefs: [{ field: 'n' }], rowData: rows() });
    await settle();
    let updates = 0;
    api.addEventListener('modelUpdated', () => updates++);
    const got: any[] = [];
    for (let i = 0; i < 20; i++) api.applyTransactionAsync({ update: [{ id: 'abc'[i % 3], n: i, s: 'x' }] }, (r: any) => got.push(r.update[0].data.n));
    log(api.getRowNode('a').data.n);
    await wait(150);
    // on a busy machine the batch may have landed only just now, with its callbacks still to come
    await settle();
    log(api.getRowNode('a').data.n, updates, got);
  },
  'events carry what pages read from them': async ({ create, log, settle, host }) => {
    const got: any[] = [];
    const api = create({
      context: { tag: 7 }, columnDefs: [{ field: 'id', onCellClicked: (e: any) => got.push(['own', e.value]) }, { field: 'n', onCellValueChanged: (e: any) => got.push(['changed', e.oldValue, e.newValue]) }], rowData: rows(),
      onCellClicked: (e: any) => got.push([e.type, e.data.id, e.value, e.column.getColId(), e.colDef.field, e.rowIndex, e.node.id, e.context.tag, e.event instanceof MouseEvent]),
      onRowClicked: (e: any) => got.push([e.type, e.data.id, e.rowIndex]), onCellValueChanged: (e: any) => got.push([e.type, e.oldValue, e.newValue, e.value, e.data.id, e.column.getColId()]),
      onSortChanged: (e: any) => got.push([e.type, e.source, e.columns.map((c: any) => c.getColId())]), onColumnVisible: (e: any) => got.push([e.type, e.visible, e.column?.getColId(), e.columns.length]),
      onAsyncTransactionsFlushed: (e: any) => got.push([e.type, e.results.map((r: any) => r.update.length)]), onFilterChanged: (e: any) => got.push([e.type]),
    });
    await settle();
    for (const act of [
      () => cell(host, 1, 'id')!.dispatchEvent(new MouseEvent('click', { bubbles: true })),
      () => api.getRowNode('b').setDataValue('n', 11),
      () => host.querySelector('.ag-header-cell[col-id="n"] .ag-header-cell-label')!.dispatchEvent(new MouseEvent('click', { bubbles: true })),
      () => api.applyColumnState({ state: [{ colId: 'id', sort: 'desc' }], defaultState: { sort: null } }),
      () => api.setColumnsVisible(['n'], false), () => api.setColumnsVisible(['n'], false),
      () => { api.applyTransactionAsync({ update: [{ id: 'a', n: 1 }] }); api.applyTransactionAsync({ update: [{ id: 'b', n: 1 }, { id: 'c', n: 1 }] }); api.flushAsyncTransactions(); },
    ]) { act(); await settle(); log(got.splice(0)); }
  },
  'a listener hears what happened while it was registered': async ({ create, log, settle }) => {
    const got: string[] = [];
    const api = create({ columnDefs: [{ field: 'n' }], rowData: rows() });
    const early = () => got.push('early');
    const drawn = () => got.push('drawn');
    api.addEventListener('firstDataRendered', drawn);
    await settle();
    await wait(400);
    api.addEventListener('modelUpdated', early);
    api.applyTransaction({ remove: [{ id: 'a' }] });
    api.removeEventListener('modelUpdated', early);
    api.addEventListener('modelUpdated', () => got.push('late'));
    api.setGridOption('onModelUpdated', () => got.push('option'));
    await settle();
    log(got.splice(0));
    api.applyTransaction({ remove: [{ id: 'b' }] });
    await settle();
    log(got);
  },
  'empty, loading and late data': async ({ create, log, settle, host }) => {
    const api = create({ columnDefs: [{ field: 'id' }, { field: 'n' }] });
    // AG Grid's hidden announcements for screen readers keep the last message
    const text = () => [...host.querySelectorAll('.ag-aria-description-container')].reduce((t, e) => t.replace(e.textContent!, ''), host.innerText);
    const says = () => /Loading/.test(text()) ? 'loading' : /No Rows/.test(text()) ? 'empty' : 'rows';
    await settle();
    log(says(), api.getDisplayedRowCount());
    api.setGridOption('rowData', []);
    await settle();
    log(says());
    api.applyTransaction({ add: rows() });
    await settle();
    await wait(500);
    log(says(), order(api), cell(host, 1, 'n')!.textContent);
    api.setGridOption('loading', true);
    await settle();
    log(says());
    api.setGridOption('loading', false);
    api.setGridOption('rowData', null);
    await settle();
    log(says(), api.getDisplayedRowCount());
  },
  'values of every shape': async ({ create, log, settle, host }) => {
    const api = create({
      columnDefs: [{ field: 'v' }, { field: 'when' }, { field: 'ref', refData: { a: 'Apple', b: 'Pear' } }, { field: 'my.deep.value' }, { field: 'yes' }, { field: 'HTMLThing_name' }, { field: 'v2x' }],
      rowData: [{ id: '1', v: 1.50, when: new Date(2024, 1, 3, 4, 5), ref: 'a', my: { deep: { value: 0 } }, yes: true }, { id: '2', v: 0, when: null, ref: 'zz', my: null, yes: false }, { id: '3', v: -0.1, ref: null }],
    });
    await settle();
    for (const i of [0, 1, 2]) log(['v', 'when', 'ref', 'my.deep.value'].map((c) => cell(host, i, c)!.textContent));
    log([...host.querySelectorAll('.ag-header-cell-text')].map((h) => h.textContent));
    log(api.getCellValue({ rowNode: api.getRowNode('1'), colKey: 'ref', useFormatter: true }));
  },
  ...Object.fromEntries(Array.from({ length: 24 }, (_, i) => i + 1).map((seed) => [`column groups ${seed}`, async ({ create, log, settle, host }: Ctx) => {
    let s = seed * 7919;
    const int = (n: number) => (s = (s * 48271) % 2147483647) % n;
    const fields = ['id', 'n', 's'];
    const make = (depth: number): any[] => Array.from({ length: 1 + int(3) }, () => {
      const show = depth > 0 && int(2) ? { columnGroupShow: ['open', 'closed'][int(2)] } : {};
      if (depth < 3 && int(5) < 3) return { headerName: `G${int(9)}`, ...(!redefined && int(3) ? {} : { groupId: `g${named++}` }), ...(int(3) ? {} : { openByDefault: true }), ...show, children: make(depth + 1) };
      return { field: fields[int(3)], ...(int(4) ? {} : { headerName: 'Named' }), ...(int(6) ? {} : { hide: true }), ...show };
    });
    // AG Grid gives unnamed groups each other's numbers when the definitions change, so then all have names
    const redefined = seed % 2 === 1;
    let named = 0;
    const defs = () => (named = 0, [...make(0), { headerName: 'Top', ...(redefined && { groupId: 'top' }), children: [...make(1), { field: 'n' }] }, { field: 's' }]);
    const api = create({ columnDefs: defs(), defaultColDef: { width: 80 }, rowData: rows(), headerHeight: 30, groupHeaderHeight: 24, suppressColumnVirtualisation: true, suppressColumnMoveAnimation: true, hidePaddedHeaderRows: seed % 3 === 0 }, '1600px;height:400px');
    const events: any[] = [];
    // AG Grid also lists the unnamed groups it fills its header up with
    const state = () => api.getColumnGroupState().filter((g: any) => api.getProvidedColumnGroup(g.groupId)?.isPadding() === false);
    api.addEventListener('columnGroupOpened', (e: any) => events.push([e.columnGroup?.getGroupId(), e.columnGroups.map((g: any) => g.getGroupId())]));
    const look = () => {
      const zero = host.getBoundingClientRect();
      const box = (el: Element) => { const b = el.getBoundingClientRect(); return [b.left - zero.left, b.top - zero.top, b.width, b.height].map(Math.round); };
      const heads = (what: string, text: string) => [...host.querySelectorAll(what)].map((el) => [el.getAttribute('col-id'), el.querySelector(text)?.textContent ?? '', el.getAttribute('aria-expanded'), box(el)] as const)
        .sort((a, b) => a[3][1] - b[3][1] || a[3][0] - b[3][0]).map((x) => JSON.stringify(x));
      log(widths(api), api.getColumnState().map((c: any) => `${c.colId} ${c.hide}`), state().map((g: any) => `${g.groupId} ${g.open}`).sort());
      log(heads('.ag-header-group-cell-with-group', '.ag-header-group-text'));
      log(heads('.ag-header-cell', '.ag-header-cell-text'));
      log(events.splice(0), row(host, 0)!.getAttribute('aria-rowindex'));
    };
    await settle();
    look();
    for (let i = 0; i < 14; i++) {
      const groups = state();
      const cols = api.getColumnState();
      const what = int(redefined ? 10 : 9);
      if (what < 5) { const g = groups[int(groups.length)]; log(`toggle ${g.groupId}`); api.setColumnGroupOpened(g.groupId, !g.open); }
      else if (what === 5) { const from = int(cols.length); const to = int(cols.length); log(`move ${from} ${to}`); api.moveColumnByIndex(from, to); }
      else if (what === 6) { const c = cols[int(cols.length)]; log(`hide ${c.colId}`); api.setColumnsVisible([c.colId], !!c.hide); }
      else if (what === 7) { const some = groups.filter(() => int(2)).map((g: any) => ({ ...g, open: int(2) === 0 })); log('state'); api.setColumnGroupState(some); }
      else if (what === 8) { log('reset'); api.resetColumnGroupState(); }
      else { log('columnDefs'); api.setGridOption('columnDefs', defs()); }
      await settle();
      look();
    }
  }])),
  'after destroy the api is quiet': async ({ create, log, settle, host }) => {
    const got: string[] = [];
    const api = create({ columnDefs: [{ field: 'id' }], rowData: rows(), onGridPreDestroyed: () => got.push('bye') });
    await settle();
    api.destroy();
    log(got, api.isDestroyed(), host.querySelectorAll('.ag-row').length);
    for (const call of [() => api.applyTransaction({ add: [{ id: 'z' }] }), () => api.setGridOption('rowData', []), () => api.getDisplayedRowCount(), () => api.destroy()]) log(call());
  },
};

export async function scenarios(libs: Lib[], show: (x: any) => string): Promise<{ name: string; failed: string | null; cut: boolean }[]> {
  return Promise.all(Object.entries(SCENARIOS).map(async ([name, run]) => {
    const logs = await Promise.all(libs.map(async ({ createGrid }) => {
      const host = document.createElement('div');
      document.body.append(host);
      const out: string[] = [];
      let api: any;
      const ctx: Ctx = {
        host, settle, log: (...x) => out.push(show(x)),
        create: (options, size = '1000px;height:300px') => { host.style.cssText = `width:${size}`; return (api = createGrid(host, { ...byId, ...options })); },
      };
      try { await run(ctx); } catch (e) { out.push(`threw ${(e as Error).stack}`); }
      if (api && !api.isDestroyed()) api.destroy();
      host.remove();
      return out;
    }));
    // AG Grid's own crash, when new columnDefs reuse the number of a group it made up: what came before still counts
    const crash = logs[0].findIndex((l) => l.startsWith('threw') && l.includes("reading 'buildToken'"));
    if (crash >= 0) for (const l of logs) l.length = crash;
    const at = logs[0].findIndex((l, i) => l !== logs[1][i]);
    const failed = at >= 0 || logs[0].length !== logs[1].length ? `line ${at}\n    ag:  ${logs[0][at]?.slice(0, 700)}\n    own: ${logs[1][at]?.slice(0, 700)}` : null;
    return { name, failed, cut: crash >= 0 };
  }));
}
