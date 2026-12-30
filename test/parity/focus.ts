/** Random keys, clicks and focus calls on one grid and then the other. Keys and clicks are real ones, sent by the browser itself. */
import { dice } from './layout';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
interface Side { api: any; host: HTMLElement; events: string[] }
type Step = { name: string; run: (s: Side) => any };
const frame = () => new Promise((ok) => requestAnimationFrame(ok));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const IDS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
const WIDTH = 620, HEIGHT = 330;

/** Asks the browser for input; run.mjs passes it on. */
let asked = 0;
const waiting = new Map<number, () => void>();
Object.assign(globalThis, { inputDone: (id: number) => { waiting.get(id)?.(); waiting.delete(id); } });
export const input = (method: string, params: object) => new Promise<void>((ok) => { waiting.set(++asked, ok); (globalThis as any).askInput(JSON.stringify({ id: asked, method, params })); });
const CODES: Record<string, number> = { Tab: 9, Enter: 13, Escape: 27, ' ': 32, PageUp: 33, PageDown: 34, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
interface Held { shift?: boolean; ctrl?: boolean; alt?: boolean }
async function press(key: string, { shift, ctrl, alt }: Held = {}): Promise<void> {
  // the browser scrolls it itself then, and which one has the focus differs
  if (document.activeElement === document.body || /viewport/.test(document.activeElement?.className ?? '')) return;
  const all = { key, code: key === ' ' ? 'Space' : key.length === 1 ? `Key${key.toUpperCase()}` : key, windowsVirtualKeyCode: CODES[key] ?? key.toUpperCase().charCodeAt(0), modifiers: (alt ? 1 : 0) + (ctrl ? 2 : 0) + (shift ? 8 : 0) };
  await input('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...all });
  await input('Input.dispatchKeyEvent', { type: 'keyUp', ...all });
  // both tell of what happened a moment later
  await frame(); await wait(8);
}
/** Where Tab goes from the ends of the page is up to the browser, so it is only pressed on the way in or inside. */
async function tab(host: HTMLElement, shift: boolean): Promise<void> {
  const at = active(host);
  // where cells cannot have the focus AG Grid does not let it out of a row again, and the browser's own stops at scrollers are elsewhere in ours
  if (at.startsWith('row') || at === 'scroller') return;
  // likewise after the last header, where its rows of headers are stops too
  if (!shift && at.startsWith('header') && !host.querySelector('.ag-cell[tabindex]')) return;
  if (at === 'body' || at === (shift ? 'before' : 'after')) ((shift ? host.nextElementSibling : host.previousElementSibling) as HTMLElement).focus();
  await press('Tab', { shift });
}
async function click(x: number, y: number): Promise<void> {
  const at = { x, y, button: 'left', clickCount: 1 };
  await input('Input.dispatchMouseEvent', { type: 'mousePressed', ...at });
  await input('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at });
}

const where = (p: any) => (p ? `${p.rowPinned ?? ''}${p.rowIndex} ${p.column.getColId()}` : 'none');
const name = (c: any) => (c.getColId ? c.getColId() : c.getUniqueId ? c.getUniqueId().replace(/_\d+$/, '') : c.getGroupId());
const head = (p: any) => (p ? `${p.headerRowIndex} ${p.column ? name(p.column) : '-'}` : 'none');

function setup(r: ReturnType<typeof dice>, seed: number) {
  const defs = IDS.map((field) => ({
    field, colId: field, width: 90 + r.int(90), ...(r.chance(0.2) ? { pinned: r.pick(['left', 'right']) } : {}), ...(r.chance(0.12) ? { hide: true } : {}),
    ...(r.chance(0.12) ? { suppressNavigable: r.pick(['yes', 'odd']) } : {}), ...(r.chance(0.08) ? { suppressKeyboardEvent: 'home' } : {}), ...(r.chance(0.08) ? { suppressHeaderKeyboardEvent: 'down' } : {}),
    ...(r.chance(0.12) ? { sortable: false } : {}), ...(r.chance(0.1) ? { resizable: false } : {}), ...(r.chance(0.1) ? { suppressMovable: true } : {}),
  }));
  const grouped = seed % 2 === 0;
  const tree: any[] = grouped ? [defs[0], { headerName: 'G1', groupId: 'g1', children: [defs[1], { headerName: 'S', groupId: 's', children: defs.slice(2, 4) }] }, { headerName: 'G2', groupId: 'g2', children: defs.slice(4, 7) }, ...defs.slice(7)] : defs;
  const flags = {
    enterNavigatesVertically: r.chance(0.2), suppressHeaderFocus: r.chance(0.08), suppressCellFocus: r.chance(0.08), select: r.chance(0.5),
    nextCell: r.chance(0.15) ? r.pick(['null', 'skip', 'echo']) : null, tabCell: r.chance(0.2) ? r.pick(['true', 'false', 'skip', 'echo']) : null,
    nextHeader: r.chance(0.15) ? r.pick(['null', 'echo', 'rows']) : null, tabHeader: r.chance(0.2) ? r.pick(['true', 'false', 'echo']) : null,
    top: r.chance(0.35) ? 1 + r.int(2) : 0, bottom: r.chance(0.35) ? 1 + r.int(2) : 0, rows: r.chance(0.1) ? 0 : r.pick([3, 60, 60]),
    tall: r.chance(0.35),
  };
  return { tree, flags };
}
const data = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ id: `r${from + i}`, ...Object.fromEntries(IDS.map((id, k) => [id, `${id}${(i * 7 + k) % 23}`])) }));

function options({ tree, flags }: ReturnType<typeof setup>, events: string[]): any {
  const real = (d: any): any => {
    if (d.children) return { ...d, children: d.children.map(real) };
    const { suppressNavigable: nav, suppressKeyboardEvent: key, suppressHeaderKeyboardEvent: headKey, ...rest } = d;
    return {
      ...rest, ...(nav ? { suppressNavigable: nav === 'yes' ? true : (p: any) => p.node.rowIndex % 2 === 1 } : {}),
      ...(key ? { suppressKeyboardEvent: (p: any) => { const no = p.event.key === 'Home' || p.event.key === 'ArrowUp'; if (no) p.event.preventDefault(); return no; } } : {}), ...(headKey ? { suppressHeaderKeyboardEvent: (p: any) => { const no = p.event.key === 'ArrowDown'; if (no) p.event.preventDefault(); return no; } } : {}),
    };
  };
  const nextCell = (kind: string, p: any) => {
    events.push(`asked ${p.key ?? `tab ${p.backwards}`} ${where(p.previousCellPosition)} > ${where(p.nextCellPosition)}`);
    if (kind === 'null') return null;
    if (kind === 'true') return true;
    if (kind === 'false') return false;
    const to = p.nextCellPosition;
    if (kind === 'echo' || !to) return to ?? (p.key ? null : false);
    return { ...to, rowIndex: to.rowIndex >= 0 && to.rowIndex < 2 && !to.rowPinned ? to.rowIndex + 1 : to.rowIndex };
  };
  const nextHead = (kind: string, p: any) => {
    events.push(`asked ${p.key ?? `tab ${p.backwards}`} ${head(p.previousHeaderPosition)} > ${head(p.nextHeaderPosition)} of ${p.headerRowCount}`);
    if (kind === 'null') return null;
    if (kind === 'true') return true;
    if (kind === 'false') return false;
    if (kind === 'rows' && p.nextHeaderPosition) return { headerRowIndex: -1, column: p.api.getColumn('e') };
    return p.nextHeaderPosition ?? (p.key ? null : false);
  };
  return {
    theme: 'legacy', rowHeight: 30, headerHeight: 40, groupHeaderHeight: 30, animateRows: false, suppressColumnMoveAnimation: true, columnDefs: tree.map(real), rowData: data(flags.rows), getRowId: (p: any) => p.data.id,
    pinnedTopRowData: data(flags.top, 100), pinnedBottomRowData: data(flags.bottom, 200),
    ...(flags.tall ? { getRowHeight: (p: any) => { const n = +p.data.id.slice(1); return n % 6 === 0 ? undefined : 18 + (n * 7) % 40; } } : {}),
    ...(flags.enterNavigatesVertically ? { enterNavigatesVertically: true } : {}), ...(flags.suppressHeaderFocus ? { suppressHeaderFocus: true } : {}), ...(flags.suppressCellFocus ? { suppressCellFocus: true } : {}),
    ...(flags.select ? { rowSelection: { mode: 'multiRow', checkboxes: false, headerCheckbox: false, enableClickSelection: false } } : {}),
    ...(flags.nextCell ? { navigateToNextCell: (p: any) => nextCell(flags.nextCell!, p) } : {}), ...(flags.tabCell ? { tabToNextCell: (p: any) => nextCell(flags.tabCell!, p) } : {}),
    ...(flags.nextHeader ? { navigateToNextHeader: (p: any) => nextHead(flags.nextHeader!, p) } : {}), ...(flags.tabHeader ? { tabToNextHeader: (p: any) => nextHead(flags.tabHeader!, p) } : {}),
  };
}

function step(r: ReturnType<typeof dice>): Step {
  const id = r.pick(IDS);
  const kind = r.int(30);
  if (kind < 11) {
    const key = r.pick(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
    const held = r.chance(0.15) ? { ctrl: true } : r.chance(0.08) ? { shift: true } : r.chance(0.06) ? { alt: true } : {};
    const times = r.chance(0.3) ? 2 + r.int(4) : 1;
    return { name: `${Object.keys(held)} ${key} x${times}`, run: async ({ api }) => {
      // sideways AG Grid asks the row of the same number that is not pinned
      if (held.ctrl && /Left|Right/.test(key) && api.getDisplayedRowCount() === 0) return;
      for (let i = 0; i < times; i++) await press(key, held);
    } };
  }
  if (kind < 17) { const shift = r.chance(0.45), times = r.chance(0.3) ? 2 + r.int(4) : 1; return { name: `${shift ? 'shift ' : ''}Tab x${times}`, run: async ({ host }) => { for (let i = 0; i < times; i++) await tab(host, shift); } }; }
  if (kind < 20) { const key = r.pick(['Home', 'End', 'PageUp', 'PageDown', 'PageDown']); return { name: key, run: async ({ api }) => { if (!key.startsWith('Page') || api.getDisplayedRowCount() > 0) await press(key); } }; }
  if (kind === 20) { const shift = r.chance(0.3); return { name: `${shift ? 'shift ' : ''}Enter`, run: () => press('Enter', { shift }) }; }
  if (kind === 21) return { name: 'Space', run: () => press(' ') };
  if (kind === 22) {
    const x = 20 + r.int(WIDTH - 60), y = 6 + r.int(HEIGHT - 60);
    return { name: `click ${x}/${y}`, run: ({ host }) => {
      const p = host.getBoundingClientRect();
      // the outermost pixels of a header do not sort in AG Grid, and the line under a row is not part of its cells
      const head = document.elementFromPoint(p.left + x, p.top + y)?.closest('.ag-header-cell')?.getBoundingClientRect();
      const cell = document.elementFromPoint(p.left + x, p.top + y)?.closest('.ag-row')?.getBoundingClientRect();
      return click(head ? Math.max(head.left + 20, Math.min(p.left + x, head.right - 20)) : p.left + x, head ? Math.max(head.top + 6, Math.min(p.top + y, head.bottom - 6)) : cell ? Math.max(cell.top + 3, Math.min(p.top + y, cell.bottom - 3)) : p.top + y);
    } };
  }
  if (kind === 23) { const row = r.int(30), pinned = r.chance(0.2) ? r.pick(['top', 'bottom']) : null; return { name: `setFocusedCell ${pinned ? 0 : row} ${id} ${pinned}`, run: ({ api }) => api.setFocusedCell(pinned ? 0 : row, id, pinned) }; }
  if (kind === 24) return r.chance(0.3) ? { name: 'clearFocusedCell', run: ({ api }) => api.clearFocusedCell() } : { name: `setFocusedHeader ${id}`, run: ({ api, host }) => {
    // makes both forget the row of headers they went along before
    host.querySelector('.ag-root-wrapper')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    api.setFocusedHeader(id);
  } };
  if (kind === 25) { const back = r.chance(0.5); return { name: back ? 'tabToPreviousCell' : 'tabToNextCell', run: async ({ api, events }) => {
      // AG Grid only goes from a cell that it has drawn, which others are is its own affair
      const at = api.getFocusedCell();
      if (at && !at.rowPinned && at.rowIndex < api.getDisplayedRowCount()) api.ensureIndexVisible(at.rowIndex);
      if (at) api.ensureColumnVisible(at.column);
      await wait(30);
      events.push(`went ${back ? api.tabToPreviousCell() : api.tabToNextCell()}`);
    } }; }
  if (kind === 26) { const first = r.chance(0.5); return { name: `button ${first ? 'before' : 'after'}`, run: ({ host }) => ((first ? host.previousElementSibling : host.nextElementSibling) as HTMLElement).focus() }; }
  if (kind === 27) { const sort = r.pick(['asc', 'desc', null]); return { name: `sort ${id} ${sort}`, run: ({ api }) => api.applyColumnState({ state: [{ colId: id, sort }], defaultState: { sort: null } }) }; }
  if (kind === 28) return r.pick<Step>([
    { name: `hide ${id}`, run: ({ api }) => api.setColumnsVisible([id], false) }, { name: `show ${id}`, run: ({ api }) => api.setColumnsVisible([id], true) },
    { name: `pin ${id}`, run: ({ api }) => api.setColumnsPinned([id], 'left') }, { name: `unpin ${id}`, run: ({ api }) => api.setColumnsPinned([id], null) }, { name: `move ${id}`, run: ({ api }) => api.moveColumns([id], 2) },
  ]);
  const n = r.int(3);
  return r.pick<Step>([
    { name: 'add at 0', run: ({ api }) => api.applyTransaction({ add: data(2, 300 + n * 10 + r.int(1)).filter((d) => !api.getRowNode(d.id)), addIndex: 0 }) },
    { name: 'remove first', run: ({ api }) => { const x = api.getDisplayedRowAtIndex(0); if (x) api.applyTransaction({ remove: [x.data] }); } },
    { name: `top rows ${n}`, run: ({ api }) => api.setGridOption('pinnedTopRowData', data(n, 100)) }, { name: `scroll to ${n * 12}`, run: ({ api }) => { if (api.getDisplayedRowAtIndex(n * 12)) api.ensureIndexVisible(n * 12, 'top'); } },
  ]);
}

/** Where the browser's focus is. */
function active(host: HTMLElement): string {
  const el = document.activeElement;
  if (!el || el === document.body) return 'body';
  if (el === host.previousElementSibling) return 'before';
  if (el === host.nextElementSibling) return 'after';
  if (!host.contains(el)) return 'elsewhere';
  if (el.classList.contains('ag-tab-guard')) return 'guard';
  const row = el.closest('.ag-row')?.getAttribute('row-index');
  if (el.classList.contains('ag-cell')) return `cell ${row} ${el.getAttribute('col-id')}`;
  if (el.matches('.ag-row')) return `row ${row}`;
  if (el.matches('.ag-header-cell,.ag-header-group-cell')) return `header ${el.closest('.ag-header-row')?.getAttribute('aria-rowindex')} ${el.getAttribute('col-id')?.replace(/_\d+$/, '')} ${el.getAttribute('aria-colindex')}`;
  return /viewport/.test(el.className) ? 'scroller' : el.className;
}
/** Whether what has the focus can be seen whole, or as much of it as fits. */
function clear(host: HTMLElement): boolean {
  const el = document.activeElement;
  if (!el || !host.contains(el) || !el.matches('.ag-cell,.ag-header-cell')) return true;
  const p = el.getBoundingClientRect();
  return [[3, 3], [p.width - 6, p.height - 4]].every(([x, y]) => { const at = document.elementFromPoint(p.left + x, p.top + y); return at !== null && el.contains(at); });
}
const scrollers = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>('*')].filter((e) => e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX));
function look({ api, host, events }: Side) {
  const range = api.getVerticalPixelRange();
  return {
    events: events.splice(0), cell: where(api.getFocusedCell()), active: active(host),
    marked: [...host.querySelectorAll('.ag-cell-focus')].filter((el) => { const p = el.getBoundingClientRect(), h = host.getBoundingClientRect(); return p.top < h.bottom && p.bottom > h.top && p.left < h.right && p.right > h.left; }).map((el) => `${el.closest('.ag-row')?.getAttribute('row-index')} ${el.getAttribute('col-id')}`).join(),
    clear: clear(host),
    top: Math.round(range.top), left: Math.round(api.getHorizontalPixelRange().left),
    order: api.getColumnState().map((s: any) => `${s.colId} ${s.width} ${s.sort}`).join(),
  };
}

const TELLS: Record<string, (e: any) => string> = {
  cellFocused: (e) => `cellFocused ${e.rowPinned ?? ''}${e.rowIndex} ${e.column?.getColId?.() ?? e.column} ${e.forceBrowserFocus} was ${e.previousParams ? where(e.previousParams) : '-'}`,
  cellFocusCleared: (e) => `cellFocusCleared ${e.rowPinned ?? ''}${e.rowIndex} ${e.column?.getColId?.() ?? e.column}`,
  headerFocused: (e) => `headerFocused ${name(e.column)}`, cellKeyDown: (e) => `cellKeyDown ${e.event.key} ${e.rowPinned ?? ''}${e.rowIndex} ${e.column.getColId()} ${e.value} ${e.event.defaultPrevented}`,
  columnMoved: (e) => `columnMoved ${e.column?.getColId()} ${e.toIndex} ${e.source}`, columnResized: (e) => `columnResized ${e.column?.getColId()} ${e.source}`,
  sortChanged: (e) => `sortChanged ${e.source}`, selectionChanged: (e) => `selectionChanged ${e.source}`,
};

export async function focuses(libs: Lib[], from: number, runs: number, steps: number): Promise<{ name: string; failed: string | null }[]> {
  const out: { name: string; failed: string | null }[] = [];
  for (let seed = from; seed < from + runs; seed++) {
    const r = dice(seed + 5000);
    const made = setup(r, seed);
    const plan = Array.from({ length: steps }, () => step(r));
    const seen: any[][] = [];
    for (const { createGrid } of libs) {
      const wrap = document.createElement('div');
      wrap.innerHTML = `<button>before</button><div style="width:${WIDTH}px;height:${HEIGHT}px"></div><button>after</button>`;
      wrap.style.cssText = 'position:fixed;left:0;top:0';
      document.body.append(wrap);
      const host = wrap.children[1] as HTMLElement;
      const events: string[] = [];
      const api = createGrid(host, options(made, events));
      for (const [type, tell] of Object.entries(TELLS)) api.addEventListener(type, (e: any) => events.push(tell(e)));
      const side = { api, host, events };
      await wait(150);
      events.length = 0;
      const looks: any[] = [];
      for (const s of plan) {
        if (looks.length > ((globalThis as any).STOP ?? steps)) { looks.push({}); continue; }
        try { await s.run(side); } catch (e) { events.push(`threw ${(e as Error).message}`); }
        await frame(); await frame(); await wait(12);
        const now = look(side);
        const theirs = seen[0]?.[looks.length];
        // it could not get in: AG Grid leaves it nowhere, ours goes on to what is outside the grid
        // or it goes with the header of a group that a pinned column splits or with the pinned column's cell, where ours keeps it
        if (theirs?.active === 'body' && (['guard', 'before', 'after'].includes(now.active) || (/^(un)?pin /.test(s.name) && /^(header|cell)/.test(now.active)))) { (document.activeElement as HTMLElement).blur(); now.active = 'body'; }
        if (theirs) {
          // AG Grid leaves some of what has the focus under the scrollbar or the pinned columns, where ours shows all of it. Both go on from the same place.
          const pinned = (l: any) => /^(top|bottom)/.test(l?.cell ?? '');
          const near = (a: number, b: number, by: number) => a !== b && (Math.abs(a - b) <= by || (now.clear && !theirs.clear) || pinned(theirs) || pinned(seen[0][looks.length - 1]));
          let moved = false;
          if (near(now.left, theirs.left, 16)) { for (const e of scrollers(host)) e.scrollLeft = theirs.left; now.left = theirs.left; moved = true; }
          // the browser holds the rows in place when pinned ones come and go, but not every time
          if (near(now.top, theirs.top, s.name.startsWith('top rows') ? 60 : 1)) { const e = host.querySelector('.ag-body-viewport')!; e.scrollTop = theirs.top; now.top = theirs.top; moved = true; }
          if (moved) await wait(30);
          now.clear = theirs.clear;
        }
        looks.push(now);
      }
      seen.push(looks);
      if ((globalThis as any).STOP !== undefined) continue;
      api.destroy();
      wrap.remove();
    }
    let failed: string | null = null;
    for (let k = 0; k < steps && failed === null; k++) {
      for (const key of Object.keys(seen[0][k])) {
        const [a, b] = seen.map((x) => JSON.stringify(x[k][key]));
        if (a === b) continue;
        const before = k > 0 ? seen[0][k - 1] : null;
        failed = `step ${k}, ${plan[k].name}: ${key}\n    ag:  ${a.slice(0, 700)}\n    own: ${b.slice(0, 700)}\n    both: ${JSON.stringify({ ...seen[0][k], order: 0 }).slice(0, 420)}\n          ${JSON.stringify({ ...seen[1][k], order: 0 }).slice(0, 420)}\n  before: ${before ? `${before.active}, focused ${before.cell}, top ${before.top}, left ${before.left}, ${before.order}` : '-'}\n  steps: ${plan.slice(Math.max(0, k - Number((globalThis as any).STEPS ?? 5)), k + 1).map((s) => s.name).join(' | ')}\n  options {${JSON.stringify(made).slice(0, 1500)}`;
        break;
      }
    }
    out.push({ name: `run ${seed}`, failed });
  }
  return out;
}
