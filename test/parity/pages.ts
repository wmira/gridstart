/** Pages of rows: which rows are on them, what the panel says and does, and where the keys go, in both grids after random changes. */
import { dice } from './layout';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
interface Side { api: any; host: HTMLElement; events: string[] }
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const H = 22;
const port = (host: HTMLElement) => (host.querySelector('.ag-grid-viewport') ?? host.querySelector('.ag-body-viewport')) as HTMLElement;
const KEYS = ['ArrowUp', 'ArrowDown', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', 'Ctrl ArrowUp', 'Ctrl ArrowDown', 'Tab', 'Shift Tab'];

/** Which rows stick is another suite's; here only that none does where a group can go on on the next page. */
const stuck = (el: Element) => /sticky-(top|bottom)/.test(el.parentElement!.className);

/** The height of a row until it was asked for. */
const GUESS = 42;
const stuckIn = (sides: Side[]) => new Set(sides.flatMap(({ host }) => [...host.querySelectorAll('.ag-row')].filter(stuck).map((el) => el.getAttribute('row-index'))));

function look({ api, host }: Side, down: number, held: boolean, stuckRows: Set<string | null>) {
  const box = port(host).getBoundingClientRect();
  const head = host.querySelector('.ag-header')!.getBoundingClientRect().height;
  const count = api.getDisplayedRowCount();
  const paging = host.querySelector<HTMLElement>('.ag-paging-panel');
  const shown = (el: Element) => el.getClientRects().length > 0;
  const at = api.getFocusedCell();
  return {
    numbers: [api.paginationGetPageSize(), api.paginationGetCurrentPage(), api.paginationGetTotalPages(), ...(api.getGridOption('pagination') ? [api.paginationGetRowCount()] : []), api.paginationIsLastPageFound()].join(' '),
    sticks: api.getGridOption('paginateChildRows') ? [...host.querySelectorAll('.ag-row')].filter(stuck).length : null,
    rows: [...host.querySelectorAll<HTMLElement>('.ag-row')].filter((el) => !stuckRows.has(el.getAttribute('row-index'))).map((el) => ({ id: el.getAttribute('row-id'), i: el.getAttribute('row-index')!, y: Math.round(el.getBoundingClientRect().top - box.top), looks: ['ag-row-first', 'ag-row-last', 'ag-row-odd'].filter((c) => el.classList.contains(c)).join() }))
      // (AG Grid leaves a row pinned above behind the header when there are no others)
      .filter(({ i, y }) => !/^b/.test(i) && (count > 0 || !/^t/.test(i)) && y + H > head + 2 && y < down - 2).sort((a, b) => a.y - b.y || (a.i < b.i ? -1 : 1)).map(({ id, i, y, looks }) => `${i} ${id} ${y} ${looks}`),
    scroll: Math.round(port(host).scrollTop), high: port(host).scrollHeight - port(host).clientHeight,
    tops: Array.from({ length: Math.min(count, 60) }, (_, i) => api.getDisplayedRowAtIndex(i).rowTop).join(' '),
    panel: paging && shown(paging) ? [...paging.querySelectorAll<HTMLElement>('.ag-paging-row-summary-content,.ag-paging-description,.ag-paging-button,.ag-paging-page-number,.ag-paging-page-number-ellipsis,.ag-picker-field-display')].filter(shown)
      .map((el) => `${el.innerText.replace(/\s+/g, ' ').trim()}${el.querySelector('input') ? `[${el.querySelector('input')!.value} ${el.querySelector('input')!.getAttribute('aria-label')} ${el.querySelector('input')!.min}-${el.querySelector('input')!.max}]` : ''}${el.getAttribute('aria-label') ?? ''}${el.classList.contains('ag-disabled') ? '-off' : ''}${el.classList.contains('ag-paging-page-number-current') ? '*' : ''}`).join('|') : null,
    selected: api.getSelectedNodes().map((n: any) => n.id).filter((id: string) => id !== 'ROOT_NODE_ID').sort().join(' '),
    focus: held && at ? `${at.rowIndex} ${at.rowPinned ?? ''} ${at.column.getColId()} ${document.activeElement?.closest('.ag-row')?.getAttribute('row-index')}` : null,
  };
}

async function run(libs: Lib[], seed: number, steps: number, grouped: boolean): Promise<string | null> {
  const r = dice(seed + 131000);
  let next = 0;
  const row = () => ({ id: `r${next++}`, a: `a${r.int(14)}`, b: `b${r.int(4)}`, v: r.int(100) });
  const data = Array.from({ length: r.pick([0, 7, 60, 150, 400, 1300]) }, row);
  const group = !grouped ? [] : r.pick([['a'], ['a', 'b'], ['a', 'b'], []]);
  const panel = () => r.pick<any>(['pageSize', 'rowSummary', 'pageSummary', 'pageNumbers', { type: 'pageSummary', suppressPageInput: true }, { type: 'pageSize', paginationPageSizeSelector: [5, 10, 40] }]);
  const options = {
    pagination: !r.chance(0.08), paginationPageSizeSelector: r.pick([[5, 10, 20, 50], [5, 10, 20, 50], true, false]),
    ...(r.chance(0.85) && { paginationPageSize: r.pick([5, 10, 20, 50]) }), ...(r.chance(0.15) && { paginationAutoPageSize: true }), ...(r.chance(0.35) && { paginationPanels: Array.from({ length: r.int(5) }, panel) }),
    ...(r.chance(0.08) && { suppressPaginationPanel: true }), ...(r.chance(0.15) && { suppressScrollOnNewData: true }),
    ...(r.chance(0.2) && { pinnedTopRowData: [{ id: 'p', v: 1 }] }), ...(r.chance(0.2) && { pinnedBottomRowData: [{ id: 'q', v: 1 }] }),
    ...(grouped && { groupDefaultExpanded: r.pick([-1, -1, 1, 0]), ...(r.chance(0.35) && { paginateChildRows: true }), ...(r.chance(0.35) && { groupTotalRow: r.pick(['top', 'bottom']) }), ...(r.chance(0.35) && { grandTotalRow: r.pick(['top', 'bottom']) }),
      // on its own that too makes pages of all rows, but then AG Grid shows the header of a group from an earlier page above its rows
      ...(r.chance(0.1) && { groupHideParentOfSingleChild: true, paginateChildRows: true }), ...(r.chance(0.1) && { groupHideOpenParents: true }), ...(r.chance(0.2) && { groupAllowUnbalanced: true }) }),
  } as any;
  if (!options.pagination) delete options.paginationAutoPageSize;
  if (options.groupAllowUnbalanced) for (const d of data) if (r.chance(0.2)) (d as any).a = null;
  const formats = r.chance(0.2);
  const tall = r.chance(0.3) ? (n: any) => (n.rowPinned ? H : 14 + ([...String(n.id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 5) * 6) : null;
  const height = 260 + r.int(8) * 20;
  const box = document.createElement('div');
  box.style.cssText = 'display:flex;gap:8px';
  document.body.append(box);
  const sides: Side[] = libs.map(({ createGrid }) => {
    const host = document.createElement('div');
    host.className = 'ag-theme-alpine';
    host.style.cssText = `width:900px;height:${height}px;flex:none`;
    box.append(host);
    const events: string[] = [];
    const columnDefs = [...['a', 'b'].map((field) => ({ field, width: 100, rowGroup: group.includes(field), hide: group.includes(field) })), { field: 'id', colId: 'id', width: 90, filter: true }, { field: 'v', width: 90, ...(grouped && { aggFunc: 'sum' }) }];
    const api = createGrid(host, {
      theme: 'legacy', rowHeight: H, headerHeight: 30, animateRows: false, columnDefs, rowData: structuredClone(data), getRowId: (p: any) => p.data.id, rowSelection: { mode: 'multiRow', selectAll: 'currentPage' }, ...structuredClone(options),
      ...(formats && { paginationNumberFormatter: (p: any) => `<${p.value}>` }), ...(tall && { getRowHeight: (p: any) => tall(p.node) }),
      onPaginationChanged: (e: any) => events.push(`${e.type} ${e.newPage} ${e.newPageSize}`),
    });
    return { host, api, events };
  });
  const history = [`options ${JSON.stringify({ height, group, rows: data.length, formats, tall: tall !== null, ...options })}`];
  let failed: string | null = null;
  let held = false;
  for (let k = 0; k <= steps && failed === null; k++) {
    let name = 'at first';
    let act: (s: Side) => void = () => {};
    const kind = k === 0 ? -1 : r.int(24);
    const lines = sides[0].api.getDisplayedRowCount();
    const at = r.int(Math.max(1, lines));
    const total = sides[0].api.paginationGetTotalPages();
    if (kind >= 0 && kind < 4) { const to = r.int(Math.max(1, total) + 1); name = `go to ${to}`; act = ({ api }) => api.paginationGoToPage(to); }
    else if (kind < 7 && kind >= 0) { const how = r.pick(['Next', 'Previous', 'First', 'Last', 'Next']); name = `go to ${how}`; act = ({ api }) => api[`paginationGoTo${how}Page`](); }
    else if (kind === 7) { const n = r.pick([5, 10, 20, 50, undefined]); name = `page size ${n}`; act = ({ api }) => api.setGridOption('paginationPageSize', n); }
    else if (kind === 8) { const [key, value] = r.pick<[string, any]>([['paginationAutoPageSize', true], ['paginationAutoPageSize', false], ['pagination', false], ['pagination', true], ['pagination', true], ['suppressPaginationPanel', false], ['suppressPaginationPanel', true], ['paginationPanels', [panel(), panel(), panel()]], ['paginationPanels', undefined]]); name = `${key} ${JSON.stringify(value)}`; 
      // with pagination off AG Grid finds a size time and again, without ever using it
      act = ({ api }) => { if (key === 'pagination' ? value || !api.getGridOption('paginationAutoPageSize') : key !== 'paginationAutoPageSize' || api.getGridOption('pagination')) api.setGridOption(key, structuredClone(value)); }; }
    else if (kind < 11 && kind >= 0) { const b = r.pick(['First Page', 'Previous Page', 'Next Page', 'Last Page', 'number']); const nth = r.int(8); name = `press ${b} ${nth}`; act = ({ host }) => { const all = [...host.querySelectorAll<HTMLElement>('.ag-paging-page-number')].filter((el) => el.getClientRects().length > 0); const el = b === 'number' ? all[nth % Math.max(1, all.length)] : host.querySelector<HTMLElement>(`.ag-paging-button[aria-label="${b}"]`); el?.click(); }; }
    else if (kind === 11) { const nth = r.int(4); name = `pick size ${nth}`; act = ({ host }) => {
      const field = host.querySelector<HTMLElement>('.ag-paging-page-size .ag-picker-field-wrapper');
      if (!field || field.getClientRects().length === 0) return;
      field.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); field.click();
      // AG Grid may go on offering an empty one
      const items = [...document.querySelectorAll<HTMLElement>('.ag-select-list .ag-list-item')].filter((el) => el.textContent!.trim() !== '');
      const el = items[nth % Math.max(1, items.length)];
      for (const type of ['mouseover', 'mousedown', 'mouseup', 'click']) el?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
    }; }
    else if (kind === 12) { const text = String(r.int(total + 3)); const key = r.pick(['Enter', 'ArrowUp', 'ArrowDown', 'Escape']); name = `type ${text} ${key}`; act = ({ host }) => { const el = host.querySelector<HTMLInputElement>('.ag-paging-number input'); if (!el || el.getClientRects().length === 0) return; el.focus(); el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true })); el.blur(); }; }
    else if (kind === 13) { const y = r.int(1500); name = `scroll ${y}`; act = ({ host }) => { port(host).scrollTop = y; }; }
    else if (kind === 14) { const where = r.pick([null, 'top', 'bottom', 'middle']); name = `show ${at} ${where}`; act = ({ api }) => { if (lines > 0) api.ensureIndexVisible(at, where); }; }
    else if (kind === 15) { const add = Array.from({ length: 1 + r.int(30) }, row); name = `add ${add.length}`; act = ({ api }) => api.applyTransaction({ add: structuredClone(add) }); }
    else if (kind === 16) { const n = r.int(80); name = `remove ${n} from ${at}`; act = ({ api }) => { const gone = new Map(); for (let i = at; i < Math.min(at + n, lines); i++) { const node = api.getDisplayedRowAtIndex(i); if (node.data && !node.footer && !node.group) gone.set(node.id, node.data); } api.applyTransaction({ remove: [...gone.values()] }); }; }
    else if (kind === 17) { const text = r.pick(['1', '2', 'r1', 'none', '', '']); name = `filter ${text}`; act = ({ api }) => api.setGridOption('quickFilterText', text); }
    else if (kind === 18) { const sort = r.pick(['asc', 'desc', null]); name = `sort ${sort}`; act = ({ api }) => api.applyColumnState({ state: [{ colId: 'v', sort }] }); }
    else if (kind === 19) { const on = r.chance(0.7); name = `${on ? '' : 'de'}select page`; act = ({ api }) => (on ? api.selectAll('currentPage') : api.deselectAll('currentPage')); }
    else if (kind === 20 && grouped) { name = `open or close ${at}`; act = ({ api }) => { const n = api.getDisplayedRowAtIndex(at); if (n?.isExpandable()) n.setExpanded(!n.expanded); }; }
    else if (kind === 20) { const rows = Array.from({ length: r.pick([0, 3, 90]) }, row); name = `${rows.length} other rows`; act = ({ api }) => api.setGridOption('rowData', structuredClone(rows)); }
    else if (kind > 20) {
      const from = lines;
      const nth = r.int(6);
      const keys = Array.from({ length: 1 + r.int(4) }, () => r.pick(KEYS));
      name = `focus row ${nth} in view, ${keys} (${from})`;
      act = () => {};
      history.push(name);
      const went: string[] = [];
      // From the first row of a later page AG Grid's keys go up to nothing: neither to the rows pinned above nor to the header.
      let stop = keys.length;
      const first = sides[0].host;
      const pick = (() => {
        const shown = [...first.querySelectorAll('.ag-row')].filter((el) => !stuck(el)).map((el) => Number(el.getAttribute('row-index'))).filter((n) => Number.isInteger(n)).sort((a, b) => a - b);
        // the first or last few of the page
        return shown.length === 0 ? null : nth < 3 ? shown[0] + nth : shown[shown.length - 1] - (nth - 3);
      })();
      for (const { api, host } of pick === null ? [] : sides) {
        api.ensureIndexVisible(pick);
        api.setFocusedCell(pick, 'id');
        const path = [];
        for (const [j, key] of keys.entries()) {
          const was = api.getFocusedCell();
          if (host === sides[0].host && (key === 'ArrowUp' || key === 'Shift Tab') && api.paginationGetCurrentPage() > 0 && !was?.rowPinned && document.activeElement?.closest('.ag-row')?.classList.contains('ag-row-first')) stop = j;
          if (j >= stop) break;
          const name = key.split(' ').pop()!;
          document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: name, code: name, bubbles: true, cancelable: true, ctrlKey: key.startsWith('Ctrl'), shiftKey: key.startsWith('Shift') }));
          await wait(110);
          const c = api.getFocusedCell();
          path.push(c && host.contains(document.activeElement) && document.activeElement?.closest('.ag-row') ? `${c.rowIndex} ${c.rowPinned ?? ''} ${c.column.getColId()}` : 'out');
        }
        went.push(path.join(', '));
        (document.activeElement as HTMLElement | null)?.blur();
      }
      if (went[0] !== went[1]) failed = `step ${k} ${name}:\n    ag:  ${went[0]}\n    own: ${went[1]}`;
      if (failed) break;
      name = '';
    }
    if (name) history.push(name);
    for (const s of sides) try { act(s); } catch (e) { failed = `step ${k} ${name}: ${sides.indexOf(s)} threw ${(e as Error).message}`; }
    if (failed) break;
    await wait(k === 0 ? 350 : 110);
    const both = () => { const down = Math.min(...sides.map((s) => port(s.host).clientHeight)); const stuckRows = stuckIn(sides); return sides.map((s) => look(s, down, held, stuckRows)); };
    let [a, b] = both();
    if (a.scroll !== b.scroll && Math.abs(a.scroll - b.scroll) < (tall ? 400 : 3)) { port(sides[1].host).scrollTop = a.scroll; await wait(60); [a, b] = both(); }
    // AG Grid's own scrollbar takes a pixel more than the browser's in ours
    // A grand total from an earlier page takes the room of a row in both. Without groups AG Grid leaves the same again empty
    // at the end, and on a page with a single row it does not show that total.
    if (options.grandTotalRow === 'top' && sides[0].api.paginationGetCurrentPage() > 0) {
      if (a.rows.length <= 1) { for (const s of sides) s.events.length = 0; continue; }
      if (a.high > b.high) { if (a.scroll !== b.scroll) { for (const { host } of sides) port(host).scrollTop = Math.min(a.scroll, b.scroll); await wait(60); [a, b] = both(); } a.high = b.high; }
    }
    // closing a group, or another page where that should keep its place, sometimes takes AG Grid back to the top
    if ((name.startsWith('open') || options.suppressScrollOnNewData) && a.scroll === 0 && b.scroll > 0) { port(sides[1].host).scrollTop = 0; await wait(60); [a, b] = both(); }
    // which rows just out of view were asked for their height can differ by one, and all after it is off by that
    if (tall && a.tops !== b.tops) {
      const [p, q] = [a, b].map((s) => s.tops.split(' ').map(Number)).map((t) => t.slice(1).map((n, i) => n - t[i]));
      if (p.length === q.length && p.every((h, i) => h === q[i] || h === GUESS || q[i] === GUESS)) break;
    }
    // at the very end AG Grid may lose the height of a grand total from another page when rows change, as if that was gone for a moment
    if (options.grandTotalRow === 'bottom' && b.scroll >= b.high - 1 && Math.abs(b.scroll - a.scroll - H) <= 1) { port(sides[1].host).scrollTop = a.scroll; await wait(60); [a, b] = both(); }
    if (Math.abs(a.scroll - b.scroll) === 1) { const y = Math.min(a.scroll, b.scroll); for (const { host } of sides) port(host).scrollTop = y; await wait(60); [a, b] = both(); }
    // (and one that is on another page need not have been asked for its height)
    if (tall && options.grandTotalRow && a.high !== b.high && Math.abs(a.high - b.high) <= GUESS) break;
    if (Math.abs(a.high - b.high) <= 2) b.high = a.high;
    // at first AG Grid tells of the page size once more after the rows came
    const said = sides.map((s) => { const all = s.events.splice(0); return (k === 0 ? [...new Set(all)] : all).join('; '); });
    (globalThis as any).TRACE?.push(`${k} ${name} ${JSON.stringify([a, b].map((s) => [s.scroll, s.high, s.rows[0], s.numbers]))}`);
    const [x, y] = [a, b].map((s) => JSON.stringify(s));
    if (x !== y || said[0] !== said[1]) {
      const keys = (Object.keys(a) as (keyof typeof a)[]).filter((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]));
      failed = `step ${k} ${name}: ${keys.map((key) => `${key}\n    ag:  ${JSON.stringify(a[key])}\n    own: ${JSON.stringify(b[key])}`).join('\n    ')}${said[0] === said[1] ? '' : `\n    ag told:  ${said[0]}\n    own told: ${said[1]}`}`;
    }
  }
  for (const { api } of sides) api.destroy();
  box.remove();
  return failed && `${failed}\n    ${history.join('\n    ')}`;
}

/** One after another, since the keys go to whatever has the focus of the page. */
export async function pages(libs: Lib[], from: number, runs: number, steps: number, grouped = false) {
  const out: { name: string; failed: string | null }[] = [];
  for (let i = 0; i < runs; i++) out.push({ name: `run ${from + i}`, failed: await run(libs, from + i, steps, grouped).catch((e) => `threw ${e.stack}`) });
  return out;
}
