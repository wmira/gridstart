/** The page of test/options.mjs: small options, each on AG Grid Community and on gridstart. */
import { AllCommunityModule, createGrid as createAg, ModuleRegistry } from 'ag-grid-community';
import { createGrid } from '../src/index';

ModuleRegistry.registerModules([AllCommunityModule]);
const frame = () => new Promise((ok) => requestAnimationFrame(ok));
/** Until both have drawn, however slow the frames are. */
const wait = async (ms: number) => { await new Promise((ok) => setTimeout(ok, ms)); for (let i = 0; i < 3; i++) await frame(); };
const bad: string[] = [], warned: string[] = [], warn = console.warn;
let checks = 0;
console.warn = (...a: any[]) => { if (String(a[0]).startsWith('gridstart:')) warned.push(String(a[0])); else warn(...a); };
const rows = () => Array.from({ length: 300 }, (_, i) => ({ id: `R${i}`, v: (i * 37) % 101 }));
const columnDefs = [{ field: 'id' }, { field: 'v' }];

interface Grids { hosts: HTMLElement[]; apis: any[]; end(): void }
async function both(options: any): Promise<Grids> {
  const hosts = [0, 1].map(() => { const el = document.createElement('div'); el.style.cssText = 'width:600px;height:320px'; document.body.append(el); return el; });
  const apis = [createAg, createGrid].map((make: any, i) => make(hosts[i], { rowData: rows(), getRowId: (p: any) => p.data.id, columnDefs, animateRows: false, ...options }));
  await wait(250);
  return { hosts, apis, end() { apis.forEach((a) => a.destroy()); hosts.forEach((h) => h.remove()); } };
}
function same(what: string, { hosts }: Grids, look: (host: HTMLElement) => unknown, want?: unknown): void {
  const [theirs, ours] = hosts.map((h) => JSON.stringify(look(h)));
  checks++;
  if (ours !== theirs) bad.push(`${what}: ${ours}, but in AG Grid ${theirs}`);
  if (want !== undefined && ours !== JSON.stringify(want)) bad.push(`${what}: ${ours}, not ${JSON.stringify(want)}`);
}
const seen = (e: Element) => (e as HTMLElement).offsetWidth > 0;
const icons = (h: HTMLElement) => [...h.querySelectorAll('.ag-header-cell[col-id]')].map((c) => ['none', 'ascending', 'descending'].filter((k) => [...c.querySelectorAll(`.ag-sort-${k}-icon`)].some(seen)).join());
const overlay = (h: HTMLElement) => [...h.querySelectorAll('.ag-overlay')].filter(seen).map((e) => e.textContent!.trim()).join() || 'none';
/** Whether rows follow each other in the page as they do on screen. */
const inOrder = (h: HTMLElement) => { const at = [...h.querySelectorAll('.ag-row[row-index]')].map((e) => Number(e.getAttribute('row-index'))); return at.length > 5 && at.every((x, i) => i === 0 || x > at[i - 1]); };

(globalThis as any).ready = true;
Object.assign(globalThis, {
  async run() {
    let g = await both({ columnDefs: [{ field: 'id', unSortIcon: true }, { field: 'v' }] });
    same('unSortIcon', g, icons, ['none', '']);
    for (const sort of ['asc', 'desc', null]) { g.apis.forEach((a) => a.applyColumnState({ state: [{ colId: 'id', sort }] })); await wait(80); same(`unSortIcon, sorted ${sort}`, g, icons, [sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : 'none', '']); }
    g.end();
    g = await both({ unSortIcon: true, columnDefs: [{ field: 'id' }, { field: 'v', sortable: false }] });
    same('unSortIcon of the grid', g, icons, ['none', '']);
    g.end();
    for (const more of [{}, { suppressLoadingOverlay: true }, { suppressLoadingOverlay: true, loading: true }, { loading: false }, { suppressLoadingOverlay: true, suppressNoRowsOverlay: true }]) {
      g = await both({ rowData: undefined, ...more });
      same(`no rows yet, with ${JSON.stringify(more)}`, g, overlay);
      g.apis.forEach((a) => a.setGridOption('rowData', [])); await wait(80); same(`no rows, with ${JSON.stringify(more)}`, g, overlay);
      g.apis.forEach((a) => a.setGridOption('rowData', rows())); await wait(80); same(`rows, with ${JSON.stringify(more)}`, g, overlay);
      g.end();
    }
    g = await both({ ensureDomOrder: true });
    same('ensureDomOrder', g, inOrder, true);
    g.apis.forEach((a) => a.setFocusedCell(3, 'v')); await wait(50);
    const steps: [string, (a: any, h: HTMLElement) => void][] = [
      ['sorted', (a) => a.applyColumnState({ state: [{ colId: 'v', sort: 'desc' }] })], ['scrolled down', (a) => a.ensureIndexVisible(150, 'top')], ['a little up', (a) => a.ensureIndexVisible(143, 'top')],
      ['back to the top', (a) => a.ensureIndexVisible(0, 'top')], ['a row more', (a) => a.applyTransaction({ add: [{ id: 'new', v: 1000 }] })], ['filtered', (a) => a.setFilterModel({ v: { filterType: 'number', type: 'greaterThan', filter: 40 } })], ['not sorted', (a) => a.applyColumnState({ defaultState: { sort: null } })]];
    for (const [name, step] of steps) { g.apis.forEach((a, i) => step(a, g.hosts[i])); await wait(150); same(`ensureDomOrder, ${name}`, g, inOrder, true); }
    g.end();
    // what is being typed in goes on when its row moves in the page
    const host = document.createElement('div'); host.style.cssText = 'width:600px;height:320px'; document.body.append(host);
    const api: any = createGrid(host, { rowData: rows(), getRowId: (p: any) => p.data.id, ensureDomOrder: true, columnDefs: [{ field: 'id' }, { field: 'v', editable: true, sort: 'asc' }] } as any);
    await wait(150);
    api.startEditingCell({ rowIndex: 2, colKey: 'v' }); await wait(80);
    const input = host.querySelector<HTMLInputElement>('.ag-cell input')!, node = api.getDisplayedRowAtIndex(6);
    input.value = '77';
    api.applyTransaction({ update: [{ ...node.data, v: -5 }] }); await wait(100);
    checks += 2;
    if (document.activeElement !== input || input.value !== '77') bad.push('ensureDomOrder: the editor lost the focus or what was typed');
    if (!inOrder(host)) bad.push('ensureDomOrder: not in order while editing');
    api.destroy(); host.remove();
    // what screen readers are told
    g = await both({});
    const told = (h: HTMLElement) => { const e = h.querySelector('[role=grid],[role=treegrid]')!; return [e.getAttribute('role'), e.getAttribute('aria-label'), e.getAttribute('aria-describedby')]; };
    same('as it is', g, told, ['grid', null, null]);
    for (const a of g.apis) { a.setGridAriaProperty('label', 'Prices'); a.setGridAriaProperty('describedby', 'x'); a.setGridAriaProperty('describedby', null); }
    same('setGridAriaProperty', g, told, ['grid', 'Prices', null]);
    g.end();
    // and what is said to them
    g = await both({ rowSelection: { mode: 'multiRow' }, defaultColDef: { filter: true } });
    const said = (h: HTMLElement) => h.querySelector('.ag-aria-description-container')!.textContent!.replace('\u200b', '');
    const go = async (what: string, act: (api: any, host: HTMLElement) => void, want: string) => { for (const i of [0, 1]) { act(g.apis[i], g.hosts[i]); await wait(400); } same(`said, ${what}`, g, said, want); };
    await go('on a cell', (a) => a.setFocusedCell(1, 'v'), 'Press SPACE to select this row');
    const pick = (on: boolean) => (a: any) => { a.setFocusedCell(1, 'v'); a.getDisplayedRowAtIndex(1).setSelected(on); };
    await go('selected', pick(true), 'Press SPACE to deselect this row');
    await go('not any more', pick(false), 'Press SPACE to select this row');
    checks++;
    const hint = g.hosts[1].querySelector('.ag-header-cell[col-id=v]')!.getAttribute('aria-description');
    if (hint !== 'Press ENTER to sort. Press CTRL ENTER to open filter') bad.push(`a header says ${hint}`);
    g.end();
    g = await both({});
    g.apis[1].applyColumnState({ state: [{ colId: 'v', rowGroup: true }] }); await wait(80);
    checks += 2;
    const role = () => JSON.stringify([told(g.hosts[1])[0], g.hosts[1].querySelector('.ag-row')!.getAttribute('aria-expanded')]);
    if (role() !== '["treegrid","false"]') bad.push(`grouped: ${role()}`);
    g.apis[1].setFocusedCell(0, 'ag-Grid-AutoColumn'); await wait(50);
    for (const [on, want] of [[true, 'Expanded'], [false, 'Collapsed']] as const) { g.apis[1].getDisplayedRowAtIndex(0).setExpanded(on); await wait(100); checks++; if (said(g.hosts[1]) !== want) bad.push(`said of a group: ${said(g.hosts[1])}, not ${want}`); }
    g.apis[1].applyColumnState({ state: [{ colId: 'v', rowGroup: false }] }); await wait(80);
    if (role() !== '["grid",null]') bad.push(`not grouped any more: ${role()}`);
    g.end();
    warned.length = 0;
    (await both({ animateRows: true })).end();
    checks++;
    if (warned.length !== 1 || !warned[0].includes('animateRows')) bad.push(`animateRows: warned with ${JSON.stringify(warned)}`);
  },
  /** Grids for the mouse to go over. */
  async hover(suppressRowHoverHighlight: boolean) { document.body.replaceChildren(); (globalThis as any).g = await both({ suppressRowHoverHighlight }); return (globalThis as any).g.hosts.map((h: HTMLElement) => { const r = h.querySelector('.ag-row[row-index="3"]')!.getBoundingClientRect(); return { x: r.x + 60, y: r.y + r.height / 2 }; }); },
  look: () => { const r = (globalThis as any).g.hosts[1].querySelector('.ag-row[row-index="3"]')!; return getComputedStyle(r).backgroundImage !== 'none'; },
  theirs: () => (globalThis as any).g.hosts[0].querySelector('.ag-row[row-index="3"]')!.classList.contains('ag-row-hover'),
  see(what: string, got: unknown, want: unknown) { checks++; if (got !== want) bad.push(`${what}: ${got}, not ${want}`); },
  result: () => ({ bad, checks }),
});
