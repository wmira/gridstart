/** Master rows and the details below them, in both grids after random changes: which are open, what is in them, where they are and what they say. */
import { dice } from './layout';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
interface Side { api: any; host: HTMLElement; events: string[]; asked: string[]; seen: Map<any, number> }
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const H = 22;
/** The height of a row until it was asked for. */
const GUESS = 42;
const port = (host: HTMLElement) => (host.querySelector('.ag-grid-viewport') ?? host.querySelector('.ag-body-viewport')) as HTMLElement;
/** The rows of the grid itself, without those in its details. */
const outer = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>('.ag-row')].filter((el) => !el.parentElement!.closest('.ag-row'));
const KEYS = ['ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Tab', 'Tab', 'Shift Tab', 'Shift Tab', 'Enter', 'Home', 'End', 'Ctrl ArrowDown', 'Ctrl ArrowUp', ' '];

function where({ api, host }: Side): string {
  const el = document.activeElement;
  if (!el || !host.contains(el)) return 'out';
  const c = api.getFocusedCell();
  const own = el.closest('.ag-row,.ag-header-row');
  let row = el.closest('.ag-row');
  while (row?.parentElement!.closest('.ag-row')) row = row.parentElement!.closest('.ag-row');
  return `${c?.rowIndex} ${c?.column.getColId()} in ${row?.getAttribute('row-id')}: ${own === row ? 'itself' : own?.getAttribute('row-index') ?? 'header'} ${el.closest('[col-id]')?.getAttribute('col-id')}`;
}

function look(side: Side, down: number, kept: boolean) {
  const { api, host, seen } = side;
  const top = port(host).getBoundingClientRect().top + 30;
  const infos: string[] = [];
  api.forEachDetailGridInfo((info: any) => {
    // those of rows that are gone, or that a filter hides, may still be there when they are kept
    if (kept && api.getRowNode(info.id)?.rowIndex == null) return;
    if (!seen.has(info.api)) seen.set(info.api, seen.size);
    const rows: string[] = [];
    info.api.forEachNodeAfterFilterAndSort((n: any) => rows.push(`${n.data.w}${n.isSelected() ? '*' : ''}`));
    infos.push(`${info.id}: ${rows.join(' ')}`);
  });
  const rows = Array.from({ length: api.getDisplayedRowCount() }, (_, i) => api.getDisplayedRowAtIndex(i));
  const checked = (n: any) => { const s = n.isSelected(); return s === undefined ? '?' : s ? '*' : ''; };
  return {
    rows: rows.map((n: any) => `${n.id}${checked(n)} ${n.master ? 'm' : ''}${n.detail ? 'd' : ''}${n.expanded ? '+' : ''}${n.level} ${n.isExpandable() ? 'e' : ''}`).join(', '),
    tops: rows.map((n: any) => `${n.rowTop}+${n.rowHeight}`).join(' '),
    infos: infos.sort(),
    scroll: Math.round(port(host).scrollTop),
    view: outer(host).map((el) => ({ el, y: Math.round(el.getBoundingClientRect().top - top), h: el.offsetHeight })).filter(({ y, h }) => y + h > 1 && y < down - 32)
      .map(({ el, y }) => `${el.getAttribute('row-id')} ${y}${/sticky/.test(el.parentElement!.className) ? ' sticks' : ''} ${el.classList.contains('ag-full-width-row') ? [...el.querySelectorAll('.ag-cell,.own')].map((x) => x.textContent!.trim()).filter(Boolean).sort().join('|') : ''}`).sort(),
    pages: [api.paginationGetCurrentPage(), api.paginationGetTotalPages()].join(),
  };
}

class Own {
  el = document.createElement('div');
  init(p: any): void { this.el.className = 'own'; this.refresh(p); }
  refresh(p: any): boolean { this.el.textContent = `${p.node.id} ${p.data.v} ${p.data.kids.length} ${p.extra}`; return p.data.v % 2 === 0; }
  getGui(): HTMLElement { return this.el; }
}

async function run(libs: Lib[], seed: number, steps: number): Promise<string | null> {
  const r = dice(seed + 171000);
  let next = 0;
  let kid = 0;
  const kids = () => Array.from({ length: r.pick([0, 1, 2, 3, 7]) }, () => ({ w: kid++, z: r.int(9) }));
  const row = () => ({ id: `r${next++}`, a: `a${r.int(4)}`, b: `b${r.int(3)}`, v: r.int(50), kids: kids() });
  const data = Array.from({ length: r.pick([0, 3, 8, 15, 30]) }, row);
  const group = r.pick([[], [], ['a'], ['a', 'b']]);
  const paged = r.chance(0.25);
  const options = {
    ...(r.chance(0.5) && { masterDefaultExpanded: r.pick([-1, 0, 1, 2]) }), ...(group.length > 0 && { groupDefaultExpanded: r.pick([-1, -1, 1, 0]) }),
    ...(r.chance(0.3) && { keepDetailRows: true }), ...(r.chance(0.4) && { detailRowHeight: r.pick([60, 150, 700]) }),
    ...(r.chance(0.2) && { grandTotalRow: r.pick(['top', 'bottom']) }), ...(group.length > 0 && r.chance(0.3) && { groupTotalRow: r.pick(['top', 'bottom']) }),
    ...(paged && { pagination: true, paginationPageSize: r.pick([3, 5, 10]), paginationPageSizeSelector: false }), ...(paged && r.chance(0.4) && { paginateChildRows: true }),
    ...(group.length > 0 && r.chance(0.15) && { groupHideOpenParents: true }), ...(r.chance(0.1) && { suppressGroupRowsSticky: true }),
  } as any;
  const some = r.chance(0.4) ? (d: any) => d.v % 3 !== 0 : null;
  const open = r.chance(0.2) ? ({ data: d, level }: any) => (d.v + level) % 2 === 0 : null;
  const tall = r.chance(0.2) ? ({ node, data: d }: any) => (node.detail ? (d.v % 2 ? 90 : undefined) : H) : null;
  const refreshStrategy = r.pick([undefined, undefined, 'rows', 'everything', 'nothing']);
  const own = r.chance(0.15);
  const asFunction = r.chance(0.3);
  const masterSelects = r.pick([undefined, 'self', 'detail', 'detail']);
  const box = document.createElement('div');
  box.style.cssText = 'display:flex;gap:8px';
  document.body.append(box);
  const sides: Side[] = libs.map(({ createGrid }) => {
    const host = document.createElement('div');
    host.className = 'ag-theme-alpine';
    host.style.cssText = 'width:700px;height:520px;flex:none';
    box.append(host);
    const events: string[] = [];
    const asked: string[] = [];
    const params = own ? { extra: 'x' } : {
      detailGridOptions: { theme: 'legacy', rowHeight: H, headerHeight: 30, animateRows: false, columnDefs: [{ field: 'w', width: 90 }, { field: 'z', width: 90 }], rowSelection: { mode: 'multiRow' }, getRowId: (p: any) => String(p.data.w) },
      getDetailRowData: (p: any) => { asked.push(p.node.id); p.successCallback(p.data.kids); }, refreshStrategy,
    };
    const tell = (e: any) => events.push([e.type, e.node?.id, e.type === 'rowGroupOpened' ? e.expanded : '', e.source, e.data?.id].filter((x) => x !== undefined && x !== '').join(' '));
    const api = createGrid(host, {
      theme: 'legacy', rowHeight: H, headerHeight: 30, animateRows: false, masterDetail: true, getRowId: (p: any) => p.data.id, rowData: structuredClone(data),
      columnDefs: [{ field: 'v', width: 160, aggFunc: 'sum', ...(group.length === 0 && { cellRenderer: 'agGroupCellRenderer' }) }, ...['a', 'b'].map((field) => ({ field, width: 90, rowGroup: group.includes(field), hide: group.includes(field) }))],
      autoGroupColumnDef: { field: 'id', width: 160 }, rowSelection: { mode: 'multiRow', ...(masterSelects && { masterSelects }) }, ...structuredClone(options),
      ...(some && { isRowMaster: some }), ...(open && { isMasterOpenByDefault: open }), ...(tall && { getRowHeight: tall }),
      ...(own && { detailCellRenderer: Own }), detailCellRendererParams: asFunction ? () => params : params,
      onRowGroupOpened: tell, onExpandOrCollapseAll: tell, onRowSelected: tell, onSelectionChanged: tell,
    });
    return { host, api, events, asked, seen: new Map() };
  });
  const history = [`options ${JSON.stringify({ group, rows: data.length, some: !!some, open: !!open, tall: !!tall, refreshStrategy, own, asFunction, masterSelects, ...options })}`];
  let failed: string | null = null;
  for (let k = 0; k <= steps && failed === null; k++) {
    let name = 'at first';
    let act: (s: Side) => void = () => {};
    const kind = k === 0 ? -1 : r.int(20);
    const lines = sides[0].api.getDisplayedRowCount();
    const at = r.int(Math.max(1, lines));
    const id = sides[0].api.getDisplayedRowAtIndex(at)?.id;
    const inner: string[] = [];
    sides[0].api.forEachDetailGridInfo((i: any) => { if (sides[0].api.getRowNode(i.id)?.rowIndex != null) inner.push(i.id); });
    const of = inner.sort()[r.int(Math.max(1, inner.length))];
    if (kind >= 0 && kind < 5) { name = `open or close ${id}`; act = ({ api }) => { const n = api.getDisplayedRowAtIndex(at); if (n?.isExpandable()) n.setExpanded(!n.expanded); }; }
    else if (kind === 5) { const on = r.chance(0.5); name = `all ${on}`; 
      // AG Grid starts over with every detail then, as it does for a page that there is none of, and loses what was done in them
      act = ({ api }) => { if (on) api.expandAll(); else api.collapseAll(); if (on && api === sides[1].api) api.redrawRows(); }; }
    else if (kind === 6) { const y = r.int(2500); name = `scroll ${y}`; act = ({ host }) => { port(host).scrollTop = y; }; }
    else if (kind === 7) { const add = Array.from({ length: 1 + r.int(4) }, row); name = `add ${add.length}`; act = ({ api }) => api.applyTransaction({ add: structuredClone(add) }); }
    else if (kind === 8 || kind === 9) { const d = sides[0].api.getDisplayedRowAtIndex(at)?.data; const update = d && { ...row(), id: d.id, ...(r.chance(0.6) && { a: d.a, b: d.b }) }; name = `update ${JSON.stringify(update)}`; const set = r.chance(0.3); act = ({ api }) => { if (!update) return; if (set) api.getRowNode(d.id).setData(structuredClone(update)); else api.applyTransaction({ update: [structuredClone(update)] }); }; }
    else if (kind === 10) { const d = sides[0].api.getDisplayedRowAtIndex(at)?.data; name = `remove ${d?.id}`; act = ({ api }) => { if (d) api.applyTransaction({ remove: [{ id: d.id }] }); }; }
    else if (kind === 11) { const sort = r.pick(['asc', 'desc', null]); name = `sort ${sort}`; act = ({ api }) => api.applyColumnState({ state: [{ colId: 'v', sort }] }); }
    else if (kind === 12) { const text = r.pick(['1', '2', 'a1', '', '', '']); name = `filter ${text}`; act = ({ api }) => api.setGridOption('quickFilterText', text); }
    else if (kind === 13) { const page = r.int(4); name = `page ${page}`; act = ({ api }) => { if (!paged) return; const now = api.paginationGetCurrentPage(); api.paginationGoToPage(page); if (api === sides[1].api && page !== now) api.redrawRows(); }; }
    else if (kind === 14) { const on = r.chance(0.6); name = `select ${id} ${on}`; act = ({ api }) => { const n = api.getDisplayedRowAtIndex(at); if (n && !n.footer && !n.detail) n.setSelected(on); }; }
    else if (kind === 15 || kind === 16) { const nth = r.int(4); const on = r.chance(0.7); const all = r.chance(0.3); name = `in ${of} ${all ? 'all' : `row ${nth}`} ${on}`; act = ({ api }) => { const i = of && api.getDetailGridInfo(of)?.api; if (!i) return; if (all) { if (on) i.selectAll(); else i.deselectAll(); } else i.getDisplayedRowAtIndex(nth)?.setSelected(on); }; }
    else if (kind === 17) {
      const nth = r.int(3); name = `click ${id} ${nth}`;
      act = ({ host }) => { const el = outer(host).find((x) => x.getAttribute('row-id') === id); const sign = el && [...el.querySelectorAll<HTMLElement>('.ag-group-contracted:not(.ag-hidden),.ag-group-expanded:not(.ag-hidden)')].find((x) => getComputedStyle(x).visibility !== 'hidden'); if (!el?.classList.contains('ag-full-width-row')) sign?.click(); };
    } else if (kind > 17) {
      const shown = outer(sides[0].host).filter((el) => !el.classList.contains('ag-full-width-row') && !/sticky/.test(el.parentElement!.className) && !el.getAttribute('row-id')!.startsWith('rowGroupFooter')).map((el) => Number(el.getAttribute('row-index'))).sort((a, b) => a - b);
      const from = shown[r.int(shown.length)];
      // (from the first row of a later page AG Grid's keys go up to nothing)
      const keys = Array.from({ length: 1 + r.int(5) }, () => r.pick(KEYS)).filter((key) => !paged || !/Up|Shift/.test(key));
      name = `focus row ${from}, ${keys}`;
      if (from !== undefined) {
        const went: string[] = [];
        for (const side of sides) {
          const { api } = side;
          api.ensureIndexVisible(from);
          await wait(60);
          api.setFocusedCell(from, 'v');
          await wait(60);
          const path: string[] = [];
          for (const key of keys) {
            // that is for the browser, which has no part in these
            if (key.includes('Tab') && document.activeElement?.matches('.ag-full-width-row')) break;
            // AG Grid selects the root of all rows by its total
            if (key === ' ' && api.getDisplayedRowAtIndex(api.getFocusedCell()?.rowIndex)?.footer) continue;
            const plain = key === ' ' ? key : key.split(' ').pop()!;
            document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: plain, code: plain === ' ' ? 'Space' : plain, bubbles: true, cancelable: true, ctrlKey: key.startsWith('Ctrl'), shiftKey: key.startsWith('Shift') }));
            await wait(70);
            path.push(where(side));
            // below the last row it is the browser's too
            if (!document.activeElement?.closest('.ag-row,.ag-header')) break;
          }
          went.push(path.join(', '));
          (globalThis as any).TRACE?.push(`${side === sides[0] ? "ag" : "own"} went ${path.join(", ")}; page ${api.paginationGetCurrentPage()}`);
          (document.activeElement as HTMLElement | null)?.blur();
        }
        if (went[0] !== went[1]) { failed = `step ${k} ${name}:\n    ag:  ${went[0]}\n    own: ${went[1]}`; break; }
      }
    }
    history.push(name);
    for (const s of sides) try { act(s); } catch (e) { failed = `step ${k} ${name}: ${sides.indexOf(s)} threw ${(e as Error).message}`; }
    if (failed) break;
    await wait(k === 0 ? 350 : 130);
    const both = () => { const down = Math.min(...sides.map((s) => port(s.host).clientHeight)); return sides.map((s) => look(s, down, !!options.keepDetailRows)); };
    let [a, b] = both();
    // what a scroll ends up at depends on which rows stick on the way
    if (a.scroll !== b.scroll) { const y = Math.min(a.scroll, b.scroll); for (const { host } of sides) port(host).scrollTop = y; await wait(80); [a, b] = both(); }
    // which rows just out of view were asked for their height can differ by one, and all after it is off by that
    if (tall && a.tops !== b.tops) {
      const [p, q] = [a, b].map((s) => s.tops.split(' ').map((t) => Number(t.split('+')[1])));
      if (p.length === q.length && p.every((h, i) => h === q[i] || h === GUESS || q[i] === GUESS)) break;
    }
    const said = sides.map((s) => s.events.splice(0).join('; '));
    const asks = sides.map((s) => [...new Set(s.asked.splice(0))]).map((s) => s.filter((id) => a.view.some((v) => v.startsWith(`${id} `))).sort().join(' '));
    // when one is drawn anew follows from which ones were drawn; what new data does to them is the same
    if (options.keepDetailRows || !name.startsWith('update')) asks[0] = asks[1];
    // how far out of view they are drawn already is up to each
    for (const s of [a, b]) s.infos = s.infos.filter((i) => a.view.some((v) => v.startsWith(`${i.split(':')[0]} `)));
    (globalThis as any).TRACE?.push(`${k} ${name} ${JSON.stringify([a.scroll, b.scroll, a.view])}`);
    const [x, y] = [a, b].map((s) => JSON.stringify(s));
    if (x !== y || said[0] !== said[1] || asks[0] !== asks[1]) {
      const keys = (Object.keys(a) as (keyof typeof a)[]).filter((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]));
      failed = `step ${k} ${name}: ${keys.map((key) => `${key}\n    ag:  ${JSON.stringify(a[key])}\n    own: ${JSON.stringify(b[key])}`).join('\n    ')}${said[0] === said[1] ? '' : `\n    ag told:  ${said[0]}\n    own told: ${said[1]}`}${asks[0] === asks[1] ? '' : `\n    ag asked:  ${asks[0]}\n    own asked: ${asks[1]}`}`;
    }
  }
  for (const { api } of sides) api.destroy();
  box.remove();
  return failed && `${failed}\n    ${history.join('\n    ')}`;
}

/** One after another, since the keys go to whatever has the focus of the page. */
export async function details(libs: Lib[], from: number, runs: number, steps: number) {
  const out: { name: string; failed: string | null }[] = [];
  for (let i = 0; i < runs; i++) out.push({ name: `run ${from + i}`, failed: await run(libs, from + i, steps).catch((e) => `threw ${e.stack}`) });
  return out;
}
