/** Random editing on one grid and then the other, with real keys and clicks: cells and whole rows, all editors, invalid values, undo. */
import { input } from './focus';
import { dice } from './layout';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
export interface Side { api: any; host: HTMLElement; events: string[] }
export type Step = { name: string; run: (s: Side) => any };
const frame = () => new Promise((ok) => requestAnimationFrame(ok));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const IDS = ['text', 'num', 'live', 'day', 'iso', 'pick', 'long', 'own', 'parsed', 'odd', 'fixed'];
const WIDTH = 760, HEIGHT = 330;

const CODES: Record<string, number> = { Tab: 9, Enter: 13, Escape: 27, ' ': 32, PageUp: 33, PageDown: 34, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Backspace: 8, Delete: 46, F2: 113, '-': 189, '.': 190 };
interface Held { shift?: boolean; ctrl?: boolean }
export async function press(key: string, { shift, ctrl }: Held = {}): Promise<void> {
  if (document.activeElement === document.body || /viewport/.test(document.activeElement?.className ?? '')) return;
  const char = key.length === 1 && !ctrl;
  const code = /^\d$/.test(key) ? `Digit${key}` : key === ' ' ? 'Space' : key.length === 1 ? `Key${key.toUpperCase()}` : key;
  const all = { key, code, windowsVirtualKeyCode: CODES[key] ?? key.toUpperCase().charCodeAt(0), modifiers: (ctrl ? 2 : 0) + (shift ? 8 : 0) };
  await input('Input.dispatchKeyEvent', { type: char || key === 'Enter' ? 'keyDown' : 'rawKeyDown', ...all, ...(char ? { text: key } : key === 'Enter' ? { text: '\r' } : {}) });
  await input('Input.dispatchKeyEvent', { type: 'keyUp', ...all });
  await frame(); await wait(12);
}
export async function clickOn(el: Element | null | undefined, times = 1, held: Held = {}): Promise<void> {
  if (!el) return;
  const p = el.getBoundingClientRect();
  if (p.left < 0 || p.left + 60 > WIDTH || p.bottom > HEIGHT) return;
  const at = { x: p.left + Math.min(p.width / 2, 30), y: p.top + p.height / 2, button: 'left', modifiers: (held.ctrl ? 2 : 0) + (held.shift ? 8 : 0) };
  // not one beneath the header or the pinned rows
  const hit = document.elementFromPoint(at.x, at.y);
  if (!hit || !(el.contains(hit) || hit.closest('.ag-popup'))) return;
  for (let n = 1; n <= times; n++) { if (n > 1) await wait(12); for (const type of ['mousePressed', 'mouseReleased']) await input('Input.dispatchMouseEvent', { type, ...at, clickCount: n }); }
  // out of the way of lists that open there
  await input('Input.dispatchMouseEvent', { type: 'mouseMoved', x: WIDTH + 90, y: 5 });
  await frame(); await wait(12);
}

/** An editor as a page would write one. */
class Upper {
  el = document.createElement('input');
  p: any;
  init(p: any) {
    this.p = p;
    this.el.className = 'upper';
    this.el.value = p.eventKey?.length === 1 ? p.eventKey : p.eventKey === 'Backspace' ? '' : p.value ?? '';
  }
  getGui() { return this.el; }
  afterGuiAttached() { if (this.p.cellStartedEdit) this.el.focus(); }
  focusIn() { this.el.focus(); }
  getValue() { return this.el.value.toUpperCase(); }
  isCancelBeforeStart() { return this.p.eventKey === '5' && this.p.api.getGridOption('editType') !== 'fullRow'; }
  isCancelAfterEnd() { return this.el.value.startsWith('x'); }
}

export function setup(r: ReturnType<typeof dice>) {
  const limit = r.chance(0.5);
  const cols = IDS.map((field) => ({ field, colId: field, width: 90 + r.int(50), popup: field === 'long' ? r.chance(0.7) : r.chance(0.08), under: r.chance(0.5), single: r.chance(0.08) }));
  const flags = {
    limit, fullRow: r.chance(0.3), singleClickEdit: r.chance(0.2), suppressClickEdit: r.chance(0.08), suppressStartEditOnTab: r.chance(0.12), stopEditingWhenCellsLoseFocus: r.chance(0.3),
    enterNavigatesVertically: r.chance(0.12), enterNavigatesVerticallyAfterEdit: r.chance(0.35), block: limit && r.chance(0.4), rowErrors: r.chance(0.15), undo: r.chance(0.6), limitUndo: r.chance(0.2) ? 2 : null, readOnly: r.chance(0.08),
    top: r.chance(0.3) ? 1 : 0, select: r.chance(0.3), sort: r.chance(0.2),
  };
  return { cols, flags };
}
const WORDS = ['Tom', 'ann', 'x1', 'Bo', 'cy', ''];
const data = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({
  id: `r${from + i}`, text: i % 5 === 4 ? null : WORDS[i % 4], num: i % 6 === 5 ? null : (i * 7) % 23, live: [true, false][i % 2], day: i % 4 === 3 ? null : new Date(2024, i % 12, 1 + i), iso: i % 5 === 3 ? null : `2024-0${1 + (i % 9)}-1${i % 10}`,
  pick: ['red', 'green', 'blue', 'odd one'][i % 4], long: `line ${i}`, own: `o${i}`, parsed: i, odd: `v${i}`, fixed: `f${i}`,
}));

export function options({ cols, flags }: ReturnType<typeof setup>): any {
  const more: Record<string, any> = {
    text: { cellEditorParams: flags.limit ? { maxLength: 5 } : undefined }, num: { cellEditorParams: flags.limit ? { min: 0, max: 100 } : undefined }, pick: { cellEditor: 'agSelectCellEditor', cellEditorParams: { values: ['red', 'green', 'blue'] } },
    long: { cellEditor: 'agLargeTextCellEditor' }, own: { cellEditor: Upper }, parsed: { cellDataType: false, valueParser: (p: any) => (p.newValue === '' ? p.oldValue : Number(p.newValue) * 2), valueSetter: (p: any) => { if (p.newValue > 1000 || Number.isNaN(p.newValue)) return false; p.data.parsed = p.newValue; return true; } },
    odd: { editable: (p: any) => p.node.rowIndex % 2 === 1 }, fixed: { editable: false },
  };
  return {
    theme: 'legacy', suppressColumnVirtualisation: true, rowHeight: 30, headerHeight: 40, animateRows: false, getRowId: (p: any) => p.data.id, rowData: data(30), pinnedTopRowData: data(flags.top, 100),
    columnDefs: cols.map(({ popup, under, single, ...c }) => ({ ...c, editable: true, ...more[c.field], ...(popup ? { cellEditorPopup: true, ...(under ? { cellEditorPopupPosition: 'under' } : {}) } : {}), ...(single ? { singleClickEdit: true } : {}), ...(flags.sort && c.field === 'num' ? { sort: 'asc' } : {}) })),
    ...(flags.fullRow ? { editType: 'fullRow' } : {}), ...(flags.block ? { invalidEditValueMode: 'block' } : {}), ...(flags.readOnly ? { readOnlyEdit: true } : {}),
    ...Object.fromEntries(['singleClickEdit', 'suppressClickEdit', 'suppressStartEditOnTab', 'stopEditingWhenCellsLoseFocus', 'enterNavigatesVertically', 'enterNavigatesVerticallyAfterEdit'].filter((k) => (flags as any)[k]).map((k) => [k, true])),
    ...(flags.undo ? { undoRedoCellEditing: true, ...(flags.limitUndo ? { undoRedoCellEditingLimit: flags.limitUndo } : {}) } : {}), ...(flags.select ? { rowSelection: { mode: 'multiRow', checkboxes: false, headerCheckbox: false, enableClickSelection: false } } : {}),
    ...(flags.fullRow && flags.rowErrors ? { getFullRowEditValidationErrors: ({ editorsState }: any) => (editorsState.some((s: any) => s.colId === 'text' && s.newValue === 'bad') ? ['no bad rows'] : null) } : {}),
  };
}

const cellOf = (host: HTMLElement, row: string | number, id: string) => host.querySelector(`.ag-row[row-index="${row}"] .ag-cell[col-id="${id}"]`);
const TYPED = ['Z', 'q', '7', '5', '42', '-3', '250', 'bad', 'longer than five', '2.5'];
const VALUES: Record<string, any[]> = { text: ['api', null, 'way too long'], num: [3, 55, null], live: [true, false], pick: ['red', 'blue'], long: ['new'], own: ['new', 'x'], parsed: [4, 2000], odd: ['set'], fixed: ['set'] };

export function step(r: ReturnType<typeof dice>): Step {
  const id = r.pick(IDS);
  const row = r.int(8);
  const kind = r.int(40);
  if (kind < 6) return { name: `double click ${row} ${id}`, run: ({ host }) => clickOn(cellOf(host, row, id), 2) };
  if (kind < 9) return { name: `click ${row} ${id}`, run: ({ host }) => clickOn(cellOf(host, row, id)) };
  if (kind < 14) { const shift = r.chance(0.2); return { name: `${shift ? 'shift ' : ''}Enter`, run: () => press('Enter', { shift }) }; }
  if (kind < 19) { const shift = r.chance(0.35); return { name: `${shift ? 'shift ' : ''}Tab`, run: ({ host }) => (host.contains(document.activeElement) || document.activeElement?.closest('.ag-popup') ? press('Tab', { shift }) : undefined) }; }
  if (kind < 26) { const text = r.pick(TYPED); return { name: `type ${text}`, run: async () => { if (document.activeElement instanceof HTMLInputElement && /date/.test(document.activeElement.type)) return; for (const c of text) await press(c); } }; }
  if (kind === 26) return { name: 'F2', run: () => press('F2') };
  if (kind === 27 || kind === 28) return { name: 'Escape', run: () => press('Escape') };
  if (kind === 29) { const key = r.pick(['Backspace', 'Delete']); return { name: key, run: () => press(key) }; }
  if (kind === 30) { const key = r.pick(['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft']); return { name: key, run: () => (document.activeElement instanceof HTMLInputElement && /date|number/.test(document.activeElement.type) ? undefined : press(key)) }; }
  if (kind === 31) return { name: 'Space', run: () => (document.activeElement instanceof HTMLInputElement && /date/.test(document.activeElement.type) ? undefined : press(' ')) };
  if (kind === 32 || kind === 33) { const key = r.pick(['z', 'z', 'y']); return { name: `ctrl ${key}`, run: () => (document.activeElement?.matches('.ag-cell') ? press(key, { ctrl: true }) : undefined) }; }
  if (kind === 34) { const key = r.pick([undefined, 'a', 'Backspace', 'F2', 'Enter']); const top = r.chance(0.1); return { name: `startEditingCell ${row} ${id} ${key} ${top}`, run: ({ api }) => { if ((top && !api.getPinnedTopRowCount()) || !api.getColumn(id).isVisible()) return; const at = [top ? 0 : row, id, top ? 'top' : undefined]; api.setFocusedCell(...at); api.startEditingCell({ rowIndex: at[0], colKey: id, rowPinned: at[2], key }); } }; }
  if (kind === 35) { const cancel = r.chance(0.4); return { name: `stopEditing ${cancel}`, run: ({ api }) => api.stopEditing(cancel) }; }
  if (kind === 36) { const value = r.pick(VALUES[id] ?? [null]); return { name: `setDataValue ${row} ${id} ${value}`, run: ({ api, events }) => { events.push(`set ${api.getDisplayedRowAtIndex(row)?.setDataValue(id, value)}`); } }; }
  if (kind === 37) return { name: 'button after', run: ({ host }) => { if (!document.querySelector('.ag-list')) (host.nextElementSibling as HTMLElement).focus(); } };
  if (kind === 38) return r.pick<Step>([
    // AG Grid's select takes the focus back when that is what closes its list
    { name: 'undoCellEditing', run: ({ api }) => { if (!document.querySelector('.ag-list')) api.undoCellEditing(); } }, { name: 'redoCellEditing', run: ({ api }) => { if (!document.querySelector('.ag-list')) api.redoCellEditing(); } },
    { name: `sort ${id}`, run: ({ api }) => api.applyColumnState({ state: [{ colId: id, sort: 'asc' }], defaultState: { sort: null } }) },
  ]);
  return r.pick<Step>([
    { name: `remove row ${row}`, run: ({ api }) => { const x = api.getDisplayedRowAtIndex(row); if (x) api.applyTransaction({ remove: [x.data] }); } },
    { name: `update row ${row}`, run: ({ api }) => { const x = api.getDisplayedRowAtIndex(row); if (x) api.applyTransaction({ update: [{ ...x.data, text: 'upd', num: 1 }] }); } },
    { name: `hide ${id}`, run: ({ api }) => api.setColumnsVisible([id], false) }, { name: `show ${id}`, run: ({ api }) => api.setColumnsVisible([id], true) },
  ]);
}

/** Where the browser's focus is, and within a cell on what. */
export function active(host: HTMLElement): string {
  const el = document.activeElement as HTMLElement | null;
  if (!el || el === document.body) return 'body';
  if (el === host.previousElementSibling) return 'before';
  if (el === host.nextElementSibling) return 'after';
  if (el.classList.contains('ag-tab-guard')) return 'guard';
  if (el.closest('.ag-header')) return 'header';
  const cell = el.closest('.ag-cell');
  const what = el === cell ? 'cell' : el.matches('[role=combobox]') ? 'select' : el instanceof HTMLInputElement ? `input ${el.type}` : el.localName;
  return `${what} ${el.closest('.ag-row')?.getAttribute('row-index') ?? (el.closest('.ag-popup') ? 'popup' : '-')} ${cell?.getAttribute('col-id') ?? ''}`;
}
// AG Grid's cells lose ag-cell-popup-editing when they are drawn again
const CLASSES = ['ag-cell-inline-editing', 'ag-cell-editing', 'ag-cell-batch-edit', 'ag-cell-editing-error'];
const ROW_CLASSES = ['ag-row-inline-editing', 'ag-row-editing', 'ag-row-batch-edit', 'ag-row-editing-invalid'];
export const say = (v: any): string => (v instanceof Date ? `D${v.getFullYear()}-${v.getMonth()}-${v.getDate()}` : v === undefined ? 'undefined' : JSON.stringify(v));
const editorText = (el: Element) => [...el.querySelectorAll<HTMLInputElement>('input,textarea,.ag-picker-field-display')].map((i) => (i.type === 'checkbox' ? `box ${i.indeterminate ? '-' : i.checked}` : i.value ?? i.textContent)).join();
const scrollers = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>('*')].filter((e) => !e.closest('.ag-cell,.ag-popup') && /auto|scroll/.test(getComputedStyle(e).overflow) && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1));
/** How far the rows are scrolled, whichever elements do that. */
const scrolled = (host: HTMLElement): [number, number] => [Math.max(0, ...scrollers(host).map((e) => e.scrollLeft)), Math.max(0, ...scrollers(host).map((e) => e.scrollTop))];
export function look({ api, host, events }: Side) {
  const cell = api.getFocusedCell();
  const rows: string[] = [];
  api.forEachNode((n: any) => { if (rows.length < 12) rows.push(IDS.map((id) => say(n.data?.[id])).join(' ')); });
  const marks = (sel: string, names: string[]) => [...host.querySelectorAll(sel)].map((el) => ({ el, on: names.filter((c) => el.classList.contains(c)) })).filter(({ on }) => on.length > 0 && String(on) !== 'ag-cell-editing-error')
    .map(({ el, on }) => `${el.closest('.ag-row')?.getAttribute('row-index')} ${el.getAttribute('col-id') ?? ''} ${on.map((c) => c.slice(3)).join('.')}${sel === '.ag-cell' ? ` [${editorText(el)}]` : ''}`.replace('cell-inline-editing.cell-editing.cell-batch-edit []', 'cell-inline-editing []')).sort();
  // rows edited as a whole of which more than one is, after Tab to a row that is not
  const several = new Set((api.getEditingCells() ?? []).map((c: any) => `${c.rowPinned} ${c.rowIndex}`)).size > 1 && api.getGridOption('editType') === 'fullRow';
  const twice = events.some((e, i) => /^stopped/.test(e) && events.indexOf(`row started ${e.split(' ')[1]} `) > i);
  // what is typed after an e into a number is not looked at
  const power = [...document.querySelectorAll<HTMLInputElement>('input[type=number]')].some((i) => i.value.includes('e'));
  // a cell that has its own value again in a batch still looks edited
  const stale = [...host.querySelectorAll('.ag-cell-batch-edit')].some((el) => !(api.getEditingCells() ?? []).some((c: any) => c.colId === el.getAttribute('col-id') && String(c.rowIndex) === el.closest('.ag-row')!.getAttribute('row-index') && !(c.state === 'changed' && c.newValue === undefined)));
  // and one that is edited outside of the ranges starts once more on its way out
  const again = events.some((e, i) => e.startsWith('started ') && events.slice(0, i).some((x) => x.startsWith(`stopped ${e.split(' ', 3).slice(1).join(' ')} `)) && events.slice(i).some((x) => x.startsWith(`stopped ${e.split(' ', 3).slice(1).join(' ')} `)));
  // in which order the cells of a row stop depends on what waited there before
  const whole = api.isBatchEditing?.() && api.getGridOption('editType') === 'fullRow';
  if (whole) for (let i = 1; i < events.length; i++) for (let k = i; k > 0 && /^stopped/.test(events[k]) && /^stopped/.test(events[k - 1]) && events[k] < events[k - 1]; k--) [events[k], events[k - 1]] = [events[k - 1], events[k]];
  return {
    // an edit that AG Grid forgot to end or an error of its own, which stays in the way of what follows
    left: twice || power || stale || again || (events.includes('pasteStart') && !events.includes('pasteEnd')) || !api.isBatchEditing?.() && (several || events.some((e) => /^error/.test(e)) || (api.getEditingCells() ?? []).some((c: any) => c.state !== 'editing') || events.some((e) => /^changed .* null>undefined/.test(e))),
    // told of the same cell again within a step is told once
    // a paste comes to ours without its key
    events: events.splice(0).filter((e, i, all) => !e.startsWith('key v ') && !(e.startsWith('focused') && e === all.slice(0, i).findLast((x) => x.startsWith('focused')))), focused: cell ? `${cell.rowPinned ?? ''}${cell.rowIndex} ${cell.column.getColId()}` : 'none', active: active(host),
    editing: (api.getEditingCells() ?? []).filter((c: any) => c.state === 'editing' || c.newValue !== undefined).map((c: any) => `${c.rowPinned ?? ''}${c.rowIndex} ${c.colId} ${say(c.oldValue)}>${say(c.newValue)} ${c.state}`).map((l: string) => (/^\S+ own/.test(l) ? l.toUpperCase().replace(/EDITING$/, 'editing') : l)).sort(),
    cells: marks('.ag-cell', CLASSES), rows: marks('.ag-row', ROW_CLASSES), popups: [...document.querySelectorAll('.ag-popup-child')].map((el) => (el.matches('.ag-list') ? `list ${el.querySelector('.ag-active-item')?.textContent?.trim()}` : editorText(el))),
    placed: [...document.querySelectorAll('.ag-popup-child')].map((el) => { const r = el.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)}`; }),
    wrong: (api.getEditValidationErrors() ?? []).map((e: any) => `${e.rowIndex} ${e.column.getColId()} ${e.messages}`).filter((e: string) => !e.startsWith('null ')).sort(), undo: [api.getCurrentUndoSize(), api.getCurrentRedoSize()], data: rows, scroll: scrolled(host), order: Array.from({ length: 10 }, (_, i) => api.getDisplayedRowAtIndex(i)?.id).join(),
  };
}

const place = (e: any) => `${e.rowPinned ?? ''}${e.rowIndex} ${e.column?.getColId?.() ?? ''}`;
const changes = (e: any) => JSON.stringify(e.changes.map((c: any) => ({ ...c, rowPinned: c.rowPinned ?? undefined })), Object.keys({ rowIndex: 0, rowPinned: 0, columnId: 0, newValue: 0, oldValue: 0 }));
// AG Grid can take an empty cell that nobody touched for a changed one
export const TELLS: Record<string, (e: any) => string> = {
  cellEditingStarted: (e) => `started ${place(e)} ${say(e.value ?? null)}`, cellEditingStopped: (e) => `stopped ${place(e)} ${say(e.oldValue)}>${say(e.oldValue === null && !e.valueChanged ? undefined : e.newValue)} ${e.valueChanged && !(e.oldValue === null && e.newValue === undefined)}${e.newValue === undefined || (e.oldValue === null && !e.valueChanged) ? '' : ` now ${say(e.value)}`}`,
  rowEditingStarted: (e) => `row started ${place(e)}`, rowEditingStopped: (e) => `row stopped ${place(e)}`, rowValueChanged: (e) => `row changed ${place(e)}`,
  cellValueChanged: (e) => `changed ${place(e)} ${say(e.oldValue)}>${say(e.newValue)} ${e.source}`, cellEditRequest: (e) => `request ${place(e)} ${say(e.oldValue)}>${say(e.newValue)} ${e.source}`,
  cellFocused: (e) => `focused ${place(e)}`, cellFocusCleared: (e) => `cleared ${place(e)}`, cellKeyDown: (e) => `key ${e.event.key} ${place(e)}`,
  cellClicked: (e) => `clicked ${place(e)}`, cellDoubleClicked: (e) => `double ${place(e)}`, selectionChanged: (e) => `selected ${e.source}`, sortChanged: () => 'sorted',
  undoStarted: (e) => `undo ${e.source}`, undoEnded: (e) => `undone ${e.source} ${e.operationPerformed}`, redoStarted: (e) => `redo ${e.source}`, redoEnded: (e) => `redone ${e.source} ${e.operationPerformed}`,
  batchEditingStarted: () => 'batch', batchEditingStopped: (e) => `batch done ${changes(e)}`, bulkEditingStarted: () => 'bulk', bulkEditingStopped: (e) => `bulk done ${changes(e)}`,
};

export async function edits(libs: Lib[], from: number, runs: number, steps: number, made: { setup: (r: any) => any; options: (m: any) => any; step: (r: any) => Step; tells?: Record<string, (e: any) => string>; more?: (s: Side) => object } = { setup, options, step }): Promise<{ name: string; failed: string | null; cut: boolean }[]> {
  const out: { name: string; failed: string | null; cut: boolean }[] = [];
  for (let seed = from; seed < from + runs; seed++) {
    const r = dice(seed + 9000);
    const m = made.setup(r);
    const plan = Array.from({ length: steps }, () => made.step(r));
    const seen: any[][] = [];
    for (const { createGrid } of libs) {
      const wrap = document.createElement('div');
      wrap.innerHTML = `<button>before</button><div style="width:${WIDTH}px;height:${HEIGHT}px"></div><button>after</button>`;
      wrap.style.cssText = 'position:fixed;left:0;top:0';
      // a click on a big popup is to land on the same thing in both
      const plain = document.createElement('style');
      plain.textContent = '.ag-popup-editor textarea{padding:0!important;border:0!important;font:12px monospace!important}.ag-popup-editor{overflow:hidden!important}.ag-popup-child{border:0!important;padding:0!important}.ag-popup-editor .ag-cell-edit-wrapper,.ag-popup-editor .upper{box-sizing:border-box!important;width:120px!important;height:24px!important;padding:0!important;margin:0!important;border:0!important;display:block!important}.ag-list-item{min-height:0!important;box-sizing:border-box!important;height:20px!important;padding:0!important;line-height:18px!important}.ag-large-text,.ag-large-text *{padding:0!important;margin:0!important;border:0!important;display:block!important;box-shadow:none!important}.ag-large-text textarea{width:300px!important;height:100px!important}';
      wrap.append(plain);
      document.body.append(wrap);
      const host = wrap.children[1] as HTMLElement;
      const events: string[] = [];
      const api = createGrid(host, made.options(m));
      for (const [type, tell] of Object.entries({ ...TELLS, ...made.tells })) api.addEventListener(type, (e: any) => events.push(tell(e)));
      const side = { api, host, events };
      const failed = (e: ErrorEvent) => { if (seen.length > 0) return; events.push(`error ${e.message}`); e.preventDefault(); };
      window.addEventListener('error', failed);
      await wait(120);
      events.length = 0;
      const looks: any[] = [];
      for (const s of plan) {
        if (looks.length > ((globalThis as any).STOP ?? steps)) { looks.push({}); continue; }
        try { await s.run(side); } catch (e) { events.push(`threw ${(e as Error).message}`); }
        await frame(); await frame(); await wait(12);
        // AG Grid's popups only follow their cell now and then, and its columns slide into place
        if (/^(hide|show)/.test(s.name) || (/^(remove|update|sort)/.test(s.name) && document.querySelector('.ag-popup'))) await wait(230);
        const now: any = look(side);
        if (made.more) Object.assign(now, made.more(side));
        // AG Grid takes the focus out of an editor when its row moves, in the middle of typing, and Tab does not get to a textarea. Ours has it there.
        // AG Grid takes Tab to a textarea for a focus that has nothing to do with a key, which ends the row
        if (seen.length === 0 && /Tab/.test(s.name) && m.flags?.fullRow && / long$/.test(now.focused) && now.events.some((e: string) => /^row stopped/.test(e))) now.left = true;
        // which row it is that is being edited AG Grid only knows by where it was
        if (seen.length === 0 && now.editing.length > 0 && (/^(remove|update|sort)/.test(s.name) && (m.flags?.undo || !now.editing.some((e: string) => e.startsWith(`${now.focused} `))) || (/^hide/.test(s.name) && m.flags?.fullRow && now.events.some((e: string) => /^stopped top/.test(e))))) now.left = true;
        // the select took the focus back from the cell that got it, which closed its list
        if (seen.length === 0 && /^(select|cell) .* pick$/.test(now.active) && now.focused !== now.active.replace(/^\w+ /, '')) now.left = true;
        const [what, row, id] = seen[0]?.[looks.length].active?.split(' ') ?? [];
        if (what === 'cell' && now.active !== seen[0][looks.length].active && (/^(remove|update|sort|hide|show)/.test(s.name) || id === 'long')) { (cellOf(host, row, id) as HTMLElement | null)?.focus(); await wait(12); Object.assign(now, look(side), { events: now.events }); }
        // and out of a select whose list was open when it went
        if (what === 'body' && now.active !== 'body' && (/^(remove|update|sort|hide|show)/.test(s.name) || /^cell .* pick$/.test(now.active))) { (document.activeElement as HTMLElement | null)?.blur(); await wait(12); Object.assign(now, look(side), { events: now.events }); }
        // what was emptied after Tab still has its old value here in AG Grid
        now.editing = now.editing.map((e: string, i: number) => (e.endsWith('>undefined editing') && seen[0]?.[looks.length].editing?.[i]?.startsWith(e.slice(0, e.lastIndexOf('>') + 1)) ? seen[0][looks.length].editing[i] : e));
        now.events = now.events.map((e: string, i: number) => { const v = /^stopped \S+ \S+ (.*)>undefined false$/.exec(e)?.[1]; return v !== undefined && seen[0]?.[looks.length].events[i] === e.replace(/>undefined false$/, `>${v} false now ${v}`) ? seen[0][looks.length].events[i] : e; });
        // how far it scrolls to show a cell is for the keys suite
        const theirs = seen[0]?.[looks.length];
        const near = (a: string, b: string) => a.split(',').every((v, i) => Math.abs(Number(v) - Number(b.split(',')[i])) <= 1);
        if (theirs?.placed.length === now.placed.length && now.placed.every((p: any, i: number) => near(p, theirs.placed[i]))) now.placed = theirs.placed;
        if (theirs?.scroll && String(now.scroll) !== String(theirs.scroll)) { for (const el of scrollers(host)) [el.scrollLeft, el.scrollTop] = theirs.scroll; now.scroll = theirs.scroll; await wait(30); }
        looks.push(now);
      }
      window.removeEventListener('error', failed);
      if (seen.length > 0) for (const l of looks) l.left = false;
      seen.push(looks);
      api.destroy();
      wrap.remove();
      for (const el of document.querySelectorAll('.ag-popup')) el.remove();
    }
    // AG Grid moves a popup that is up against the edge as far as its cell moves, also when there is no need
    const drifts = (i: number) => String(seen[0][i].placed) !== String(seen[1][i].placed) && (i === 0 ? String(seen[0][0].scroll) !== '0,0' : [0, 1, 2, 3, 4].map((n) => i - n).some((j) => j > 0 && (/^(hide|show)/.test(plan[j].name) || String(seen[0][j].scroll) !== String(seen[0][j - 1].scroll))));
    // AG Grid does not look again at a select when someone picks what it showed already in place of an invalid value
    const unseen = (i: number) => seen[0][i].editing?.some((e: string, n: number) => / pick (?:(.+)>\1|null>undefined) editing$/.test(e) && e.replace(/>.*/, '') === seen[1][i].editing[n]?.replace(/>.*/, '') && seen[1][i].editing[n].endsWith('>"red" editing') && !e.endsWith('>"red" editing'));
    // Backspace in an editor makes what was set with the API meanwhile a step of its own
    const split = (i: number) => /^(Backspace|Delete)$/.test(plan[i].name) && seen[0][i].editing.length > 0 && String(seen[0][i].undo) !== String(seen[1][i].undo);
    // nor does it read an editor whose column is hidden
    const unread = (i: number) => /^hide/.test(plan[i].name) && String(seen[0][i].editing) !== String(seen[1][i].editing) && seen[0][i].editing.length === seen[1][i].editing.length;
    // undo brings back the ranges of then, which in AG Grid have changed with what was selected since
    const same = (i: number) => /^(ctrl [zy]|undo|redo)/.test(plan[i].name) && seen[0][i].ranges !== undefined && String(seen[0][i].ranges) === String(seen[0][i - 1]?.ranges) && String(seen[0][i].ranges) !== String(seen[1][i].ranges);
    let failed: string | null = null;
    const cut = seen[0].findIndex((x, i) => x.left || drifts(i) || unseen(i) || unread(i) || split(i) || same(i));
    for (let k = 0; k < (cut < 0 ? steps : cut) && failed === null; k++) {
      for (const key of Object.keys(seen[0][k])) {
        if (key === 'left') continue;
        const [a, b] = seen.map((x) => JSON.stringify(x[k][key]));
        if (a === b) continue;
        const short = (l: any) => l && JSON.stringify({ ...l, data: 0 }).slice(0, (globalThis as any).WIDE ?? 700);
        failed = `step ${k}, ${plan[k].name}: ${key}\n    ag:  ${a.slice(0, 900)}\n    own: ${b.slice(0, 900)}\n    all: ${short(seen[0][k])}\n         ${short(seen[1][k])}\n  before: ${short(seen[0][k - 1])}\n  steps: ${plan.slice(Math.max(0, k - Number((globalThis as any).STEPS ?? 5)), k + 1).map((s) => s.name).join(' | ')}\n  options ${JSON.stringify(m.flags)}`;
        break;
      }
    }
    out.push({ name: `run ${seed}`, failed, cut: cut >= 0 });
  }
  return out;
}
