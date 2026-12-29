/**
 * Selected cells, the handle, the clipboard and the status bar on two grids, one after the other, with real mouse and keys.
 * Each grid plays the whole run by itself, as there is only one mouse and one focus.
 */
import { dice } from './layout';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
type Dice = ReturnType<typeof dice>;
const frame = () => new Promise((ok) => requestAnimationFrame(ok));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

// ── real input ───────────────────────────────────────────────────────────────────────────────────

const waiting = new Map<number, () => void>();
let asked = 100_000;
/** The other suites have an `inputDone` of their own. */
const before = (globalThis as any).inputDone;
(globalThis as any).inputDone = (id: number) => { const ok = waiting.get(id); if (ok) { waiting.delete(id); ok(); } else before?.(id); };
const input = (method: string, params: object) => new Promise<void>((ok) => { waiting.set(++asked, ok); (globalThis as any).askInput(JSON.stringify({ id: asked, method, params })); });
interface Held { ctrl?: boolean; shift?: boolean; alt?: boolean }
const bits = (h: Held) => (h.alt ? 1 : 0) | (h.ctrl ? 2 : 0) | (h.shift ? 8 : 0);
const mouse = (type: string, x: number, y: number, h: Held = {}, extra = {}) => input('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, modifiers: bits(h), ...extra });
const CODES: Record<string, number> = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Delete: 46, Tab: 9, Home: 36, End: 35, a: 65, c: 67, d: 68, v: 86, x: 88 };
async function press(key: string, h: Held = {}): Promise<void> {
  const all = { key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key, windowsVirtualKeyCode: CODES[key], modifiers: bits(h) };
  await input('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...all });
  await input('Input.dispatchKeyEvent', { type: 'keyUp', ...all });
}

let clip = '';
export const setClip = (text: string) => { clip = text; };
Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => clip, writeText: async (t: string) => { clip = t; } } });

// ── one grid ─────────────────────────────────────────────────────────────────────────────────────

const COLS = ['a', 'e', 'b', 'd', 'f', 'c', 'h'];
const NUMBERS = ['b', 'd', 'f'];
const defs = (grouped: boolean): any[] => [
  { field: 'a', editable: true }, { field: 'e' }, { field: 'b', editable: true, filter: 'agNumberColumnFilter', aggFunc: grouped ? 'sum' : undefined },
  { field: 'd', editable: true, valueFormatter: (p: any) => (p.value == null ? '' : `$${p.value}`), valueParser: (p: any) => (p.newValue === '' || p.newValue == null ? null : Number(String(p.newValue).replace('$', ''))) },
  { field: 'f', editable: (p: any) => !p.data?.id.endsWith('7'), suppressPaste: (p: any) => p.data?.id.endsWith('4') === true },
  { field: 'c', editable: true }, { field: 'h', editable: true, cellDataType: 'dateString' },
  ...(grouped ? [{ field: 'g', rowGroup: true, hide: true }] : []),
].map((c) => ({ colId: c.field, width: grouped ? 76 : 90, ...c }));
const data = (n: number, p = 'r') => Array.from({ length: n }, (_, i) => ({ id: p + i, a: `a${i}`, e: `e${i}`, b: i * 3 % 17, d: (i * 7 % 40) / 4, f: i % 6 === 5 ? null : i, c: `c${i % 4}`, h: `2024-0${1 + i % 9}-1${i % 10}`, g: `g${i % 3}` }));

const WATCH = ['cellSelectionChanged', 'cellFocused', 'cellSelectionDeleteStart', 'cellSelectionDeleteEnd', 'cellValueChanged', 'cutStart', 'cutEnd', 'pasteStart', 'pasteEnd', 'fillStart', 'fillEnd', 'cellEditRequest'];
const say = (v: any): string => (typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : JSON.stringify(v) ?? 'undefined');
const place = (r: any) => (r ? `${r.rowPinned ?? ''}${r.rowIndex}` : 'all');
const range = (r: any) => `${place(r.startRow)}>${place(r.endRow)} ${r.columns.map((c: any) => c.getColId())} from ${r.columns.includes(r.startColumn) ? r.startColumn.getColId() : '?'}`;

async function play(lib: Lib, seed: number, steps: number, trace: string[] | null, cuts: boolean): Promise<{ name: string; state: string }[]> {
  const r = dice(seed);
  const host = document.createElement('div');
  host.className = 'ag-theme-alpine';
  host.style.cssText = 'position:fixed;left:0;top:0;width:760px;height:420px;background:#fff';
  const style = document.createElement('style');
  // both show as many rows
  style.textContent = '.ag-status-bar{box-sizing:border-box!important;height:30px!important;min-height:0!important}';
  document.body.replaceChildren(style, host);
  const grouped = r.chance(0.3);
  const pinned = r.chance(0.4);
  const handle = r.pick([undefined, { mode: 'range' }, { mode: 'fill' }, { mode: 'fill' }, { mode: 'fill', direction: 'y' }, { mode: 'fill', suppressClearOnFillReduction: true }]);
  const cellSelection = { suppressMultiRanges: r.chance(0.15), enableHeaderHighlight: r.chance(0.5), enableColumnSelection: r.chance(0.4), handle };
  const events: string[] = [];
  const copied: string[] = [];
  const api = lib.createGrid(host, {
    theme: 'legacy', rowHeight: 28, headerHeight: 32, columnDefs: defs(grouped), rowData: data(40), getRowId: (p: any) => p.data.id, cellSelection, groupDefaultExpanded: -1, animateRows: false, suppressGroupRowsSticky: true,
    ...(pinned ? { pinnedTopRowData: data(2, 't'), pinnedBottomRowData: data(1, 'z') } : {}), ...(r.chance(0.1) ? { readOnlyEdit: true } : {}), ...(r.chance(0.2) ? { copyHeadersToClipboard: true } : {}),
    ...(r.chance(0.2) ? { suppressLastEmptyLineOnPaste: true } : {}), sendToClipboard: (p: any) => copied.push(p.data),
    statusBar: { statusPanels: ['agTotalAndFilteredRowCountComponent', 'agFilteredRowCountComponent', 'agSelectedRowCountComponent', 'agAggregationComponent'].map((statusPanel) => ({ statusPanel })) },
  });
  for (const type of WATCH) api.addEventListener(type, (e: any) => {
    const cell = `${place(e)} ${e.column?.getColId?.()}`;
    if (type === 'cellSelectionChanged') { if (e.started || e.finished) events.push(`${type} ${e.started}/${e.finished}`); }
    else if (type === 'cellFocused') events.push(`${type} ${cell}`);
    else if (type === 'cellValueChanged' || type === 'cellEditRequest') events.push(`${type} ${cell} ${say(e.oldValue)}>${say(e.newValue)} ${e.source}`);
    else events.push(`${type} ${type === 'fillEnd' ? `${range(e.initialRange)} to ${range(e.finalRange)}` : e.source ?? ''}`);
  });
  const settle = async () => { await wait(45); await frame(); await frame(); await wait(15); };
  // the first grid on a page takes longer to get its size
  for (let i = 0, last = 0, same = 0; i < 40 && same < 3; i++) { await wait(40); const n = host.querySelectorAll('.ag-cell').length; same = n > 0 && n === last ? same + 1 : 0; last = n; }
  let crashed = false;
  let lost = false;
  window.onerror = window.onunhandledrejection = (e: any) => { if (cuts) crashed = true; else events.push(`ERROR ${e?.reason?.message ?? e?.message ?? e}`); };

  const mid = (el: Element): [number, number] => { const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; };
  const cells = () => {
    const box = { top: host.querySelector('.ag-header')!.getBoundingClientRect().bottom, bottom: host.querySelector('.ag-status-bar')!.getBoundingClientRect().top };
    return [...host.querySelectorAll('.ag-row')].flatMap((row) => {
      const at = row.getAttribute('row-index')!;
      const y = mid(row)[1];
      const inside = /^[tb]-/.test(at) || (y > box.top + 14 && y < box.bottom - 14 && !covered(row));
      return inside ? [...row.querySelectorAll('.ag-cell')].map((el) => ({ at, col: el.getAttribute('col-id')!, el })) : [];
    });
  };
  // rows may be under those that are pinned
  const covered = (row: Element) => { const [, y] = mid(row); const el = document.elementFromPoint(300, y); return !el || el.closest('.ag-row') !== row; };
  /** Rows to point at stay clear of the edges, where a drag would scroll. */
  const rows = () => {
    const at = [...new Set(cells().map((c) => c.at))];
    const body = at.filter((x) => !/^[tb]-/.test(x)).map(Number).sort((x, y) => x - y).slice(1, -2).map(String);
    return { body, all: [...at.filter((x) => /^[tb]-/.test(x)).sort(), ...body] };
  };
  const cellAt = (at: string, col: string) => { const c = cells().find((x) => x.at === at && x.col === col); if (!c) throw new Error(`no cell ${at}${col} after ${out.slice(-3).map((s) => s.name)}, there are ${[...new Set(cells().map((x) => x.at))]} ${columns()}`); return c.el; };
  const columns = () => api.getAllDisplayedColumns().map((c: any) => c.getColId()) as string[];
  const some = () => ({ at: r.chance(0.85) ? r.pick(rows().body) : r.pick(rows().all), col: r.pick(columns()) });
  const held = (): Held => r.pick<Held>([{}, {}, {}, { shift: true }, { ctrl: true }, { ctrl: true }]);
  // after a pull at a handle Shift would go on from what AG Grid remembers of it
  let pulled = false;
  // and so it would, with the keys too, after a paste that gave the range another size
  let resized = false;
  const fresh = (h: Held): Held => { const { shift, ...other } = h; if (!shift) pulled = resized = false; return pulled || resized ? other : h; };
  const drag = async ([x, y]: [number, number], [u, v]: [number, number], h: Held) => {
    await mouse('mousePressed', x, y, h);
    await mouse('mouseMoved', x + (u < x ? -6 : 6), y + 1, h); await wait(35);
    await mouse('mouseMoved', (x + u) / 2, (y + v) / 2, h); await wait(35);
    await mouse('mouseMoved', u - 2, v - 1, h); await wait(35);
    await mouse('mouseMoved', u, v, h); await wait(50);
    await mouse('mouseReleased', u, v, h);
  };
  const focused = () => host.contains(document.activeElement) && document.activeElement !== document.body;
  const key = async (k: string, h: Held = {}) => { if (focused()) await press(k, h); };
  const paste = async (text: string) => {
    clip = text;
    if (!focused()) return;
    if (host.querySelector('.gridstart') || host.matches('.gridstart')) {
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', text);
      document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    } else await press('v', { ctrl: true });
    await wait(30);
  };
  const click = async (el: Element, h: Held) => { const [x, y] = mid(el); await mouse('mousePressed', x, y, h); await mouse('mouseReleased', x, y, h); };
  const name = (h: Held) => Object.keys(h).join('+');

  const out: { name: string; state: string }[] = [];
  const look = (step: string) => {
    const shown = cells();
    const marks = shown.map(({ at, col, el }) => `${at}${col} ${[...el.classList].filter((c) => /range/.test(c) && !/-single-cell|-handle/.test(c)).map((c) => c.replace('ag-cell-range-', '')).sort().join(' ')}`).filter((x) => !/ $/.test(x)).sort();
    const grip = host.querySelector('.ag-fill-handle,.ag-range-handle');
    const values: string[] = [];
    const lines = [...Array.from({ length: api.getDisplayedRowCount() }, (_, i) => api.getDisplayedRowAtIndex(i)), ...(pinned ? [api.getPinnedTopRow(0), api.getPinnedTopRow(1), api.getPinnedBottomRow(0)] : [])];
    for (const n of lines) if (n.data) values.push(`${n.id} ${COLS.map((c) => say(n.data[c]))}`);
    const cell = api.getFocusedCell();
    out.push({
      name: step,
      state: [
        `ranges ${(api.getCellRanges() ?? []).map(range).join(' + ')}`, `focus ${cell ? `${place(cell)} ${cell.column.getColId()}` : 'none'}`,
        // AG Grid may say the same twice when one step takes out several columns
        ...events.splice(0).filter((e, i, all) => e !== all[i - 1] && !e.includes('NaN>NaN')), ...copied.splice(0).map((t) => `copied ${JSON.stringify(t)}`),
        `keys ${focused() ? `${document.activeElement!.closest('.ag-row')?.getAttribute('row-index') ?? 'head'} ${document.activeElement!.getAttribute('col-id')}` : 'elsewhere'}`, `first ${(() => { const h = host.querySelector('.ag-header')!.getBoundingClientRect().bottom; return [...host.querySelectorAll('.ag-row')].filter((q) => /^\d+$/.test(q.getAttribute('row-index')!)).map((q) => [+q.getAttribute('row-index')!, Math.round(q.getBoundingClientRect().top - h)]).filter((q) => q[1] > -28).sort((p, q) => p[0] - q[0])[0]; })()}`, `columns ${columns()}`, `handle ${grip && shown.some((c) => c.el.contains(grip)) ? grip.className : ''}`, `heads ${[...host.querySelectorAll('.ag-header-range-highlight')].map((h) => h.getAttribute('col-id')).sort()}`,
        `bar ${[...host.querySelectorAll('.ag-status-name-value:not(.ag-hidden)')].map((e) => e.textContent!.replace(/\s+/g, ' ').trim().replace(/ ?: /, ' ')).join(', ')}`,
        ...marks, ...values,
      ].join('\n'),
    });
    trace?.push(`${step}\n  ${out[out.length - 1].state.split('\n').filter((l) => !/^[rtz]\d+ /.test(l)).slice(0, 24).join('\n  ')}`);
  };
  look('start');

  // with cells taken out of a range, or one made by the API, AG Grid mixes up columns when it resizes it for a paste
  let whole = true;
  // nothing is in order next to NaN
  const odd = () => Array.from({ length: api.getDisplayedRowCount() }, (_, i) => api.getDisplayedRowAtIndex(i)).some((n: any) => n.data && NUMBERS.some((c) => Number.isNaN(n.data[c])));
  for (let i = 0; i < steps; i++) {
    let step = '';
    const had = api.getCellRanges().length;
    const kind = r.int(100);
    if ((kind < 36 || (kind >= 76 && kind < 88)) && rows().body.length === 0) step = 'no rows to point at';
    else if (kind < 16) { const to = some(); const h = fresh(held()); step = `${name(h)} click ${to.at}${to.col}`; await click(cellAt(to.at, to.col), h); if (!h.shift) whole = !h.ctrl; }
    else if (kind < 36) {
      const from = some(); const to = some(); const h = fresh(held());
      step = `${name(h)} drag ${from.at}${from.col} to ${to.at}${to.col}`;
      if (!h.shift) whole = !h.ctrl;
      // a drag that never leaves its cell is a click to one and a drag to the other
      if (from.at === to.at && from.col === to.col) await click(cellAt(from.at, from.col), h);
      else {
        // on its way between pinned rows and others the pointer may scroll, each grid by its own clock
        const scroller = host.querySelector('.ag-body-viewport,.ag-grid-viewport')!;
        const top = scroller.scrollTop;
        await drag(mid(cellAt(from.at, from.col)), mid(cellAt(to.at, to.col)), h);
        if (/^[tb]-/.test(from.at) || /^[tb]-/.test(to.at)) { await settle(); scroller.scrollTop = top; }
      }
    } else if (kind < 47) {
      const k = r.pick(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']); const h: Held = { ...r.pick<Held>([{}, { shift: true }, { shift: true }, { shift: true }, { shift: true, ctrl: true }]) };
      const n = 1 + r.int(3);
      if (resized && h.shift) { delete h.shift; delete h.ctrl; }
      if (!h.shift) resized = false;
      step = `${name(h)} ${k} ${n}`;
      // on a header these move the column, and then AG Grid takes its time to give it the focus back
      for (let j = 0; j < (document.activeElement?.closest('.ag-header') ? 1 : n); j++) await key(k, h);
    } else if (kind < 49) { const h = r.pick<Held>([{}, { shift: true }]); step = `${name(h)} Tab`; await key('Tab', h); }
    else if (kind < 51) { step = 'select all'; await key('a', { ctrl: true }); }
    else if (kind < 55) { step = 'delete'; await key('Delete'); }
    else if (kind < 61) { step = 'copy'; await key('c', { ctrl: true }); }
    else if (kind < 63) { step = 'cut'; await key('x', { ctrl: true }); }
    else if (kind < 66) { step = 'copy down'; await key('d', { ctrl: true }); }
    else if (kind < 76) {
      const word = () => r.pick(['x', '5', '1.5', '', '$7', '2024-02-03', '-3', '1e2', 'q r', '"s\tt"']);
      const block = Array.from({ length: r.pick([1, 1, 2, 3]) }, () => Array.from({ length: r.pick([1, 1, 2, 3]) }, word).join('\t')).join(r.pick(['\n', '\r\n'])) + (r.chance(0.3) ? '\n' : '');
      const text = whole ? block : 'one';
      step = `paste ${JSON.stringify(text)}`;
      if (/[\t\n]./.test(text)) resized = true;
      await paste(text);
    } else if (kind < 88) {
      whole = false;
      const grip = host.querySelector('.ag-fill-handle,.ag-range-handle');
      const [first] = api.getCellRanges() ?? [];
      const at = grip?.closest('.ag-row')?.getAttribute('row-index');
      const { body } = rows();
      // AG Grid gets lost in ranges that go on into pinned rows
      if (!grip || !at || !first || !first.startRow || first.startRow.rowPinned || first.endRow.rowPinned || !cells().some((c) => c.el.contains(grip))) { r.int(9); r.int(9); step = 'no handle'; }
      else {
        const last = grip.closest('.ag-cell')!.getAttribute('col-id')!;
        const fills = grip.matches('.ag-fill-handle');
        const taken = first.columns.map((c: any) => c.getColId()) as string[];
        const target = r.pick(columns());
        const numbers = [...taken, target].every((c) => NUMBERS.includes(c));
        // between columns of other types AG Grid goes on from texts it kept
        const col = fills && !(numbers && r.chance(0.4)) ? last : target;
        const row = col === last ? r.pick(body) : body.includes(at) ? at : r.pick(body);
        const alt = fills && r.chance(0.25);
        step = `${alt ? 'alt ' : ''}pull ${grip.className} to ${row}${col}`;
        const [x, y] = mid(grip);
        const [u, v] = mid(cellAt(row, col));
        await wait(450);
        // straight up or down, or straight sideways
        await drag([x, y], fills ? (col === last ? [x - 4, v] : [u, y - 3]) : [u, v], { alt });
        // under load AG Grid sometimes misses that a drag began
        await settle();
        lost = !events.some((e) => /^cellSelectionChanged|^fill/.test(e));
        pulled = true;
        // in AG Grid the browser's focus went to the cell with the handle
        const cell = api.getFocusedCell();
        if (cell) api.setFocusedCell(cell.rowIndex, cell.column, cell.rowPinned);
        // and a range turned around by its handle still counts from its old side when something is pasted into it
        await wait(30);
        const [now] = api.getCellRanges();
        if (now && api.getCellRanges().length === 1) { api.clearCellSelection(); api.addCellRange({ rowStartIndex: now.startRow.rowIndex, rowEndIndex: now.endRow.rowIndex, columns: now.columns }); }
      }
    } else if (kind < 92) {
      const col = r.pick(columns()); const h = held();
      step = `${name(h)} header ${col}`;
      if (odd()) step = 'no header';
      else await click(host.querySelector(`.ag-header-cell[col-id="${col}"] .ag-header-cell-text`)!, h);
      await wait(30);
    } else if (kind < 95) {
      const n = api.getDisplayedRowCount(); const all = columns(); const a = r.int(all.length); const b = r.int(all.length);
      const p = r.chance(0.2) ? { rowStartIndex: null, rowEndIndex: null } : { rowStartIndex: r.int(n), rowEndIndex: r.int(n) };
      step = `add ${p.rowStartIndex}>${p.rowEndIndex} ${all[a]}>${all[b]}`;
      whole = false;
      api.addCellRange({ ...p, columnStart: all[a], columnEnd: all[b] });
    } else if (kind === 95) { step = 'clear'; api.clearCellSelection(); }
    else if (kind === 96) { step = 'copy with headers'; api.copySelectedRangeToClipboard({ includeHeaders: true }); }
    else if (kind === 97) {
      const picked = r.pick(['asc', 'desc', null]);
      const sort = odd() ? null : picked;
      step = `sort ${sort}`; api.applyColumnState({ state: [{ colId: 'b', sort }], defaultState: { sort: null } }); }
    else if (kind === 98) { const on = r.chance(0.5); step = `filter ${on}`; api.setFilterModel(on ? { b: { filterType: 'number', type: 'lessThan', filter: 12 } } : null); }
    else { const col = r.pick(['a', 'c', 'e']); const on = api.getColumn(col).isVisible(); step = `${on ? 'hide' : 'show'} ${col}`; api.setColumnsVisible([col], !on); }
    await settle();
    // with cells taken out of a range, Shift goes on from some of each
    if (/ctrl/.test(step) && api.getCellRanges().length !== had + 1) pulled = true;
    // edits do not reach AG Grid's status bar before the rows are looked at again
    api.refreshClientSideRowModel('map');
    await settle();
    // or it lost hold of a drag it had begun
    // or it left the browser's focus on a row
    if (crashed || (cuts && (lost || document.activeElement?.matches('.ag-row'))) || (cuts && / drag /.test(step) && events.filter((e) => /^cellSelectionChanged/.test(e)).pop()?.endsWith('true/false'))) return out;
    look(step);
  }
  api.destroy();
  return out;
}

export async function ranges(libs: Lib[], from: number, runs: number, steps: number): Promise<any[]> {
  const results: any[] = [];
  const trace: string[] | null = (globalThis as any).TRACE ?? null;
  for (let seed = from; seed < from + runs; seed++) {
    const name = `seed ${seed}`;
    try {
      const [a, b] = [await play(libs[0], seed, steps, null, true), await play(libs[1], seed, steps, trace, false)];
      let failed: string | undefined;
      for (let i = 0; i < a.length && !failed; i++) {
        // AG Grid's may start in a column that is gone from it
        const sure = a[i].state.split(/ from ([\w-]+|\?)/).filter((_, k) => k % 2 === 1);
        if (sure.includes('?')) { let k = 0; b[i].state = b[i].state.replace(/ from ([\w-]+|\?)/g, (x) => (sure[k++] === '?' ? ' from ?' : x)); }
        if (a[i].name === b[i].name && a[i].state === b[i].state) continue;
        const [x, y] = [a[i].state.split('\n'), b[i].state.split('\n')];
        const only = (p: string[], q: string[]) => p.filter((l) => !q.includes(l)).slice(0, 14).join('\n      ');
        failed = `step ${i}, ${a[i].name}${a[i].name === b[i].name ? '' : ` / ${b[i].name}`} (after ${a.slice(Math.max(0, i - 3), i).map((s) => s.name).join(', ')})\n    before: ${a[Math.max(0, i - 1)].state.split('\n').slice(0, 2).join(', ')}\n    ag:  ${only(x, y)}\n    own: ${only(y, x)}${only(x, y) === only(y, x) ? `in another order:\n${x.slice(0, 20).join('\n')}\n--\n${y.slice(0, 20).join('\n')}` : ''}`;
        const events = (l: string[]) => l.filter((e) => /^(cell|paste|fill|cut|copied)/.test(e)).join('\n      ');
        if ((globalThis as any).ONLY) failed += `\n    all of ag:\n      ${events(x)}\n    all of own:\n      ${events(y)}`;
      }
      results.push({ name, failed, cut: a.length <= steps });
    } catch (e: any) { results.push({ name, failed: String(e.stack ?? e).slice(0, 900) }); }
  }
  return results;
}
