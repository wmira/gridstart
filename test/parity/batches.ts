/** Editing together with ranges: batches, one value for many cells, and undo of what the clipboard and the fill handle did. */
import { clickOn, options, press, say, setup, step as editing, type Side, type Step } from './edits';
import { input } from './focus';
import type { dice } from './layout';
import { setClip } from './ranges';

type Dice = ReturnType<typeof dice>;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
// AG Grid makes a date nothing when it is what goes into many cells, so there is no column with those
const IDS = ['text', 'num', 'live', 'iso', 'pick', 'long', 'own', 'parsed', 'odd', 'fixed'];
const cellOf = (host: HTMLElement, row: number, id: string) => host.querySelector(`.ag-row[row-index="${row}"] .ag-cell[col-id="${id}"]`);
/** With an editor open these keys are for what is typed in it. */
/** Not when it is under a popup, or while a list is open that this would close. */
const bare = (el: Element | null) => {
  const b = el?.getBoundingClientRect();
  return b && !document.querySelector('.ag-popup .ag-list') && el!.contains(document.elementFromPoint(b.left + Math.min(b.width / 2, 30), b.top + b.height / 2)) ? el : null;
};
const inCell = () => document.activeElement?.matches('.ag-cell') === true;

async function paste(host: HTMLElement, text: string): Promise<void> {
  setClip(text);
  if (host.querySelector('.gridstart')) {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', text);
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, bubbles: true, cancelable: true }));
    document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  } else await press('v', { ctrl: true });
  await wait(40);
}

async function fill(host: HTMLElement, rows: number): Promise<void> {
  const grip = host.querySelector('.ag-fill-handle');
  if (!grip) return;
  const b = grip.getBoundingClientRect();
  const [x, y] = [b.left + b.width / 2, b.top + b.height / 2];
  const to = y - 2 + rows * 30;
  if (to > 300 || to < 90) return;
  const mouse = (type: string, u: number, v: number) => input('Input.dispatchMouseEvent', { type, x: u, y: v, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  await wait(450);
  await mouse('mousePressed', x, y);
  for (const at of [0.2, 0.6, 1]) { await mouse('mouseMoved', x - 3, y + (to - y) * at); await wait(35); }
  await mouse('mouseReleased', x - 3, to);
  await wait(60);
}

function step(r: Dice): Step {
  const row = r.int(8);
  const id = r.pick(IDS);
  const kind = r.int(40);
  if (kind < 5) return { name: `shift click ${row} ${id}`, run: ({ host }) => clickOn(bare(cellOf(host, row, id)), 1, { shift: true }) };
  if (kind < 6) return { name: `ctrl click ${row} ${id}`, run: ({ host }) => clickOn(bare(cellOf(host, row, id)), 1, { ctrl: true }) };
  if (kind < 9) { const key = r.pick(['ArrowDown', 'ArrowRight', 'ArrowUp']); return { name: `shift ${key}`, run: async () => { if (inCell()) { await press(key, { shift: true }); await press(key, { shift: true }); } } }; }
  if (kind < 13) return { name: 'ctrl Enter', run: ({ api }) => {
    // from a cell without an edit next to ones that have one, AG Grid makes the whole range nothing
    const at = api.getFocusedCell();
    const edits = api.getEditingCells() ?? [];
    return api.isBatchEditing() && edits.length > 0 && !edits.some((c: any) => c.rowIndex === at?.rowIndex && c.column === at?.column) ? undefined : press('Enter', { ctrl: true });
  } };
  if (kind < 15) return { name: 'startBatchEdit', run: ({ api }) => api.startBatchEdit() };
  if (kind < 16) return { name: 'commitBatchEdit', run: ({ api }) => api.commitBatchEdit() };
  if (kind < 17) return { name: 'cancelBatchEdit', run: ({ api }) => api.cancelBatchEdit() };
  if (kind < 19) return { name: 'delete', run: () => (inCell() ? press('Delete') : undefined) };
  if (kind < 20) return { name: 'copy down', run: () => (inCell() ? press('d', { ctrl: true }) : undefined) };
  if (kind < 22) { const text = r.pick(['7', 'q\tr', '1\n2', 'zz']); return { name: `paste ${JSON.stringify(text)}`, run: ({ host }) => (inCell() ? paste(host, text) : undefined) }; }
  if (kind < 23) { const rows = r.pick([-1, 1, 2]); return { name: `fill ${rows}`, run: async ({ host, api }) => {
    if (!inCell()) return;
    await fill(host, rows);
    // AG Grid's focus went to the cell with the handle
    const at = api.getFocusedCell();
    if (at) api.setFocusedCell(at.rowIndex, at.column, at.rowPinned);
  } }; }
  if (kind < 26) { const key = r.pick(['z', 'z', 'y']); return { name: `ctrl ${key}`, run: () => (inCell() ? press(key, { ctrl: true }) : undefined) }; }
  // rows and columns that come and go are for the suite without ranges
  for (;;) {
    const s = editing(r);
    if (/^(remove|update|sort|hide|show|button)| day/.test(s.name)) continue;
    // AG Grid's range goes on where an invalid value keeps the focus, and of a row in a batch it opens one editor
    if (/^(shift )?Tab$/.test(s.name)) return { ...s, run: (side) => ((side.api.getEditValidationErrors() ?? []).length > 0 || (side.api.isBatchEditing() && side.api.getGridOption('editType') === 'fullRow' && inCell()) ? undefined : s.run(side)) };
    // in a batch an editor that says no to a key stays half open in AG Grid
    return /^type -?\d/.test(s.name) ? { ...s, run: (side) => (side.api.isBatchEditing() && side.api.getFocusedCell()?.column.getColId() === 'own' ? undefined : s.run(side)) } : s;
  }
}

const place = (p: any) => (p ? `${p.rowPinned ?? ''}${p.rowIndex}` : 'all');
export const batches = {
  setup(r: Dice) {
    const m = setup(r);
    Object.assign(m.flags, { fullRow: r.chance(0.2), undo: r.chance(0.8), top: 0, sort: false, select: false, readOnly: false, stopEditingWhenCellsLoseFocus: false });
    m.cols = m.cols.filter((c) => c.field !== 'day');
    return m;
  },
  options: (m: any) => ({ ...options(m), cellSelection: { handle: { mode: 'fill' } } }),
  step,
  tells: Object.fromEntries(['pasteStart', 'pasteEnd', 'fillStart', 'fillEnd', 'cellSelectionDeleteStart', 'cellSelectionDeleteEnd'].map((type) => [type, () => type])),
  more: ({ api }: Side) => ({
    batch: api.isBatchEditing(),
    ranges: (api.getCellRanges() ?? []).map((x: any) => `${place(x.startRow)}>${place(x.endRow)} ${x.columns.map((c: any) => c.getColId())}`),
    waiting: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const rowNode = api.getDisplayedRowAtIndex(i); return ['text', 'num', 'pick', 'parsed'].map((colKey) => ['batch', 'data'].map((from) => say(api.getCellValue({ rowNode, colKey, from }))).join('/')).join(' '); }),
  }),
};
