import type { Column } from './columns';
import { EDITORS, EDITOR_FOR } from './editors';
import type { Grid } from './grid';
import type { RowNode } from './node';
import { Popups } from './popup';
import type { CellPosition, EditingCellPosition, EventName, ICellEditorComp, ICellEditorParams, ICellEditorValidationError } from './types';
import type { Cell, Row, View } from './view';
import { warnOnce } from './warn';

/** Nobody has given the cell a value yet, which is not the same as having emptied it. */
const SAME = Symbol('same');
/** What may write into a cell beneath its editor. */
const KEEPS = new Set(['undo', 'redo', 'paste', 'bulk', 'rangeSvc']);

interface Edit {
  /** What the cell holds until this is written into it. */
  source: any;
  /** What the editor last said, and what is to be written. */
  seen: any;
  next: any;
  /** An editor is on it, though maybe out of view, or else it waits for its batch to end. */
  open: boolean;
  started: boolean;
  stopped: boolean;
  /** The editor asked to have its value dropped. */
  dropped: boolean;
}
/** An editor in the page. */
export interface Open<T = any> {
  node: RowNode<T>;
  col: Column<T>;
  edit: Edit;
  cell: Cell<T>;
  editor: ICellEditorComp;
  gui: HTMLElement;
  params: ICellEditorParams<T>;
  popup: boolean;
  hide: (() => void) | null;
  /** Ends the tooltip that says what is wrong with it. */
  tip?: () => void;
}
interface At<T> { node?: RowNode<T>; col?: Column<T> }
interface Start {
  /** Others are closed after it has started instead of before. */
  late?: boolean; event?: Event | null; source?: string; first?: boolean; ignoreKey?: boolean; silent?: boolean }
interface Stop { event?: Event | null; source?: string; cancel?: boolean; forceCancel?: boolean; forceStop?: boolean; commit?: boolean; stay?: boolean }
interface Close { event?: Event | null; cancel?: boolean; silent?: boolean }

const changed = (e: Edit): boolean => e.next !== SAME && e.next !== e.source;
const keyOf = (e: Event | null | undefined): string | null => (e instanceof KeyboardEvent ? e.key : null);

/**
 * Editors in cells, one at a time or a row of them, and values that wait for their batch to be
 * written. Every value goes into the data through `Grid.editCell`.
 */
export class Editing<T = any> {
  readonly popups: Popups;
  batch = false;
  /** Values are being written, which is not to be taken for someone else's writing. */
  committing = false;

  private edits = new Map<RowNode<T>, Map<Column<T>, Edit>>();
  private opens = new Map<Edit, Open<T>>();
  /** What is being edited: a cell, or a row with `editType: 'fullRow'`. */
  private cell: { node: RowNode<T>; col: Column<T> } | null = null;
  private row: RowNode<T> | null = null;
  private rowsStarted = new Set<RowNode<T>>();
  private batchTold = false;
  private stopping = false;
  /** Whether an invalid value held the last stop up. */
  private held = false;
  private bad = new Map<Edit, { node: RowNode<T>; col: Column<T>; messages: string[] }>();
  private badRows = new Map<RowNode<T>, string[]>();

  constructor(private grid: Grid<T>, private view: View<T>) {
    this.popups = new Popups(view.root, (what) => grid.options.postProcessPopup?.({ ...what, api: grid.api, context: grid.options.context }));
    for (const el of [view.header, ...view.areas]) el.addEventListener('focusout', (e) => this.left(e));
  }

  destroy(): void {
    for (const o of this.opens.values()) { o.hide = null; o.editor.destroy?.(); }
    this.opens.clear();
    this.edits.clear();
    this.popups.destroy();
  }

  private get fullRow(): boolean { return this.grid.options.editType === 'fullRow'; }
  private get blocks(): boolean { return this.grid.options.invalidEditValueMode === 'block'; }

  // ── what is being edited ─────────────────────────────────────────────────────────────────────

  /** Whether there is anything at all, for those who ask once per cell. */
  get busy(): boolean { return this.edits.size > 0; }
  private get(node: RowNode<T>, col: Column<T>): Edit | undefined { return this.edits.get(node)?.get(col); }
  isOpen(node: RowNode<T>, col: Column<T>): boolean { return this.get(node, col)?.open === true; }
  private rowOpen(node: RowNode<T>): boolean { return [...(this.edits.get(node)?.values() ?? [])].some((e) => e.open); }
  get anyOpen(): boolean { return this.all().some(([, , e]) => e.open); }
  has({ node, col }: At<T> = {}): boolean {
    if (!node) return this.edits.size > 0;
    const row = this.edits.get(node);
    return row !== undefined && (col === undefined || row.has(col));
  }
  private all(): [RowNode<T>, Column<T>, Edit][] { return [...this.edits].flatMap(([node, row]) => [...row].map(([col, edit]): [RowNode<T>, Column<T>, Edit] => [node, col, edit])); }

  private ensure(node: RowNode<T>, col: Column<T>, open: boolean): Edit {
    let row = this.edits.get(node);
    if (!row) this.edits.set(node, (row = new Map()));
    let edit = row.get(col);
    if (!edit) row.set(col, (edit = { source: col.held(node), seen: undefined, next: SAME, open, started: false, stopped: false, dropped: false }));
    else if (open && !edit.open) Object.assign(edit, { open, started: false, stopped: false, dropped: false });
    return edit;
  }
  private remove(node: RowNode<T>, col: Column<T>): void {
    const row = this.edits.get(node);
    row?.delete(col);
    if (row?.size === 0) this.edits.delete(node);
  }
  /** Forgets those that would change nothing. */
  private purge(also = false): void { for (const [node, col, e] of this.all()) if ((also || (!e.open && e.next !== SAME)) && !changed(e)) this.remove(node, col); }

  /** Takes back what waits for a cell in the batch. */
  forget(node: RowNode<T>, col: Column<T>): void {
    const e = this.get(node, col);
    if (!e || e.open) return;
    this.remove(node, col);
    this.redraw([[node, col, e]]);
  }

  /** What a cell shows while values wait to be written. */
  shown(node: RowNode<T>, col: Column<T>): any {
    const e = this.batch ? this.get(node, col) : undefined;
    return e && e.next !== SAME ? e.next : col.value(node);
  }
  /** The value as far as it got, with `edit` also what is in an open editor. */
  valueFor(node: RowNode<T>, col: Column<T>, from: 'edit' | 'batch' | 'data'): any {
    const e = from === 'data' ? undefined : this.get(node, col);
    if (!e || (from === 'batch' && !this.batch)) return col.value(node);
    if (from === 'edit' && e.seen != null) return e.seen;
    return e.next !== SAME ? e.next : col.value(node);
  }
  waits(node: RowNode<T>, col: Column<T>): boolean { const e = this.batch ? this.get(node, col) : undefined; return e !== undefined && changed(e); }

  /** The columns of a row that have an editor in the page, which are to stay however far they scroll. */
  kept(): Map<RowNode<T>, Column<T>[]> {
    const out = new Map<RowNode<T>, Column<T>[]>();
    for (const { node, col } of this.opens.values()) out.set(node, [...(out.get(node) ?? []), col]);
    return out;
  }

  /** Where a row is, or was before the sort or filter that ends its editing. */
  indexOf(node: RowNode<T>): number | null { return (this.settling ? this.view.rowFor(node)?.pos : undefined) ?? node.rowIndex; }
  private settling = false;

  // ── events ───────────────────────────────────────────────────────────────────────────────────

  private tell(type: EventName, node: RowNode<T>, col: Column<T>, event: Event | null | undefined, extra: object): void {
    const { rowPinned, data } = node;
    this.grid.emit(type, { node, data, rowIndex: this.indexOf(node), rowPinned, column: col, colDef: col.colDef, value: this.shown(node, col), event: event ?? null, ...extra });
  }
  tellRow(type: EventName, node: RowNode<T>): void {
    const { rowPinned, data } = node;
    this.grid.emit(type, { node, data, rowIndex: this.indexOf(node), rowPinned });
  }

  // ── starting ─────────────────────────────────────────────────────────────────────────────────

  /** Whether editing can start at a cell. Of a row any will do when it was not the user's doing. */
  editable(node: RowNode<T>, col: Column<T>, api: boolean): boolean {
    const can = (c: Column<T>) => c.isCellEditable(node) || this.isOpen(node, c);
    return can(col) || (api && this.fullRow && this.grid.columns.some(can));
  }

  /** Whether an event is one that starts editing. */
  private starts(col: Column<T>, event: Event | null | undefined, first: boolean, source: string): boolean {
    const key = keyOf(event);
    if (key === 'Tab' || key === 'Enter' || key === 'F2' || (key === 'Backspace' && first)) return true;
    if ((event as MouseEvent | null)?.shiftKey && this.view.ranges.list.length > 0) return false;
    const { suppressClickEdit, singleClickEdit } = this.grid.options;
    const clicks = suppressClickEdit ? 0 : singleClickEdit || col.colDef.singleClickEdit ? 1 : 2;
    if (event?.type === (clicks === 1 ? 'click' : 'dblclick') && clicks > 0 && (event as MouseEvent).detail === clicks) return true;
    return source === 'api' && first;
  }

  start(node: RowNode<T>, col: Column<T>, { event = null, source = 'ui', first = true, ignoreKey = false, silent = false, late = false }: Start = {}): void {
    if (!this.editable(node, col, true)) return;
    if (!this.starts(col, event, first, source) && source !== 'api') {
      if (this.has({ node, col })) this.stop();
      return;
    }
    if (!this.batch && this.stops({ node, col }, null, source)) this.stop(undefined, { source });
    this.tellBatch();
    const key = ignoreKey ? null : keyOf(event);
    if (!this.fullRow) {
      const others = this.cell?.node === node && this.cell.col === col ? [] : this.all();
      if (!late && others.length > 0) this.closeAll();
      this.cell = { node, col };
      this.ensure(node, col, true);
      this.open(node, col, { key, event, first, silent });
      if (late && others.length > 0) {
        this.sync(false);
        for (const [n, c, e] of others) if (n !== node || c !== col) this.close(n, c, e);
        this.purge();
      }
      return;
    }
    if (this.row !== node) this.closeAll(node);
    const cols = this.view.columns.filter((c) => c.isCellEditable(node));
    if (cols.length === 0) return;
    if (!this.rowsStarted.has(node)) {
      if (!silent) this.tellRow('rowEditingStarted', node);
      this.rowsStarted.add(node);
    }
    this.row = node;
    for (const c of cols) this.ensure(node, c, true);
    for (const c of cols) this.open(node, c, c === col ? { key, event, first, silent } : { key: null, event: null, first: false, silent });
  }

  /** Puts an editor on a cell. Out of view it gets one when it comes back. */
  private open(node: RowNode<T>, col: Column<T>, { key, event, first, silent }: { key: string | null; event: Event | null; first: boolean; silent: boolean }): void {
    const edit = this.ensure(node, col, true);
    const cell = this.view.cellAt(node, col);
    if (!cell) return;
    const params = this.paramsFor(node, col, edit, cell, key, first && !silent);
    const there = this.opens.get(edit);
    if (there) { edit.seen = params.value ?? edit.source; there.editor.refresh?.(params); return; }
    const made = this.make(col, params);
    if (!made) { this.remove(node, col); return; }
    const { editor, popup, place } = made;
    // the browser types what a number may begin with into the editor by itself
    if (key !== null && ['-', '+', '.', 'e'].includes(key) && this.kind(col, params) === 'agNumberCellEditor') params.suppressPreventDefault = true;
    else event?.preventDefault();
    edit.seen = params.value ?? edit.source;
    editor.init?.(params);
    if (editor.isCancelBeforeStart?.()) {
      editor.destroy?.();
      this.stop({ node, col }, { cancel: true, source: 'api' });
      if (params.cellStartedEdit) this.view.focus.set({ rowIndex: node.rowIndex!, rowPinned: node.rowPinned, column: col }, true);
      return;
    }
    const gui = editor.getGui();
    const floats = popup === true || editor.isPopup?.() === true;
    const o: Open<T> = { node, col, edit, cell, editor, gui, params, popup: floats, hide: null };
    this.opens.set(edit, o);
    cell.edit = o;
    this.view.tips.stale(cell.el);
    if (floats) {
      const wrap = document.createElement('div');
      wrap.className = 'ag-popup-editor';
      wrap.tabIndex = -1;
      wrap.append(gui);
      // a key that closed the editor is not to open it again
      wrap.addEventListener('keydown', (e) => { if (this.opens.get(edit) === o && !this.view.focus.leaves(e, node, col, true)) params.onKeyDown(e); });
      o.hide = this.popups.add({ el: wrap, anchor: cell.el, place: (place ?? editor.getPopupPosition?.()) === 'under' ? 'under' : 'over', modal: this.grid.options.stopEditingWhenCellsLoseFocus === true, type: 'popupCellEditor', about: { column: col, node }, closed: (e) => this.popupClosed(o, e) });
    } else {
      if (cell.el.contains(this.active)) cell.el.focus({ preventScroll: true });
      this.view.lend(cell, gui);
    }
    cell.el.classList.add(floats ? 'ag-cell-popup-editing' : 'ag-cell-inline-editing');
    cell.el.classList.toggle('ag-cell-not-inline-editing', floats);
    this.view.markWaiting(cell, node);
    this.markRow(node);
    editor.afterGuiAttached?.();
    const about = editor.getValidationElement?.(true) ?? (floats ? null : cell.el);
    if (about) o.tip = this.view.tips.attach(about, () => ({ value: this.view.tips.errors(node, col), location: 'cellEditor', def: col.colDef, about: { column: col, colDef: col.colDef, rowIndex: node.rowIndex!, node, data: node.data } }));
    this.validate();
    if (silent || edit.started || !edit.open) return;
    edit.started = true;
    this.tell('cellEditingStarted', node, col, event, { value: params.value ?? edit.source });
  }
  private get active(): Element | null { return (this.view.root.getRootNode() as Document | ShadowRoot).activeElement; }

  private paramsFor(node: RowNode<T>, col: Column<T>, edit: Edit, cell: Cell<T>, key: string | null, first: boolean): ICellEditorParams<T> {
    const own: ICellEditorParams<T> = {
      ...col.params(node), node, value: edit.next === SAME ? edit.source ?? col.held(node) : edit.next, eventKey: key, rowIndex: node.rowIndex!, cellStartedEdit: first, eGridCell: cell.el,
      onKeyDown: (e) => { this.view.focus.fromEditor(e, node, col); },
      stopEditing: (stay = false, event?: Event) => {
        this.stop({ node, col }, { source: this.batch ? 'ui' : 'api', stay, event });
        const left = this.get(node, col);
        if (left?.open && !(this.blocks && this.isBad(node))) this.close(node, col, left);
      },
      parseValue: (v) => col.parse(node, v, node.group ? col.held(node) : this.shown(node, col)), formatValue: (v) => (col.formats ? col.format(v, node) : v), validate: () => { this.validate(true); },
    };
    const { cellEditorParams: extra } = col.colDef;
    if (col.dataType === 'object') own.useFormatter = true;
    return Object.assign(own, typeof extra === 'function' ? extra(own) : extra, { popups: this.popups, fullRow: this.fullRow });
  }

  /** The name of the editor a column has, or the editor itself. */
  private kind(col: Column<T>, params: ICellEditorParams<T>): any { return col.colDef.cellEditorSelector?.(params)?.component ?? col.colDef.cellEditor ?? EDITOR_FOR[col.dataType ?? ''] ?? 'agTextCellEditor'; }

  private make(col: Column<T>, params: ICellEditorParams<T>): { editor: ICellEditorComp; popup?: boolean; place?: string } | null {
    const { cellEditorPopup, cellEditorPopupPosition, cellEditorSelector } = col.colDef;
    const said = cellEditorSelector?.(params);
    let kind = this.kind(col, params);
    if (typeof kind === 'string') {
      const found = this.grid.options.components?.[kind] ?? EDITORS[kind];
      if (!found) { warnOnce(`cell editor "${kind}" is not supported yet; the cell stays as it is`); return null; }
      kind = found;
    }
    if (said?.params) Object.assign(params, said.params);
    const editor = new kind() as ICellEditorComp;
    if (typeof editor.getGui !== 'function') { warnOnce(`the cell editor of column "${col.colId}" has no getGui`); return null; }
    return { editor, popup: said?.popup ?? (cellEditorPopup ? true : undefined), place: said?.popupPosition ?? cellEditorPopupPosition };
  }

  // ── stopping ─────────────────────────────────────────────────────────────────────────────────

  private stops({ node, col }: At<T>, event: Event | null, source: string): boolean {
    if (this.fullRow && (this.row === null || !this.view.rowFor(this.row))) return true;
    if (source === 'api') return true;
    if (this.batch && (source === 'ui' || source === 'edit')) return false;
    if (event instanceof KeyboardEvent && !this.batch) return event.key === 'Enter';
    if (this.fullRow) return node !== this.row;
    if (this.cell === null) return !node && this.anyOpen;
    return this.cell.node !== node || this.cell.col !== col;
  }

  /** Ends editing at a cell, in a row or everywhere. True if it did. */
  stop(at: At<T> = {}, params: Stop = {}): boolean {
    const { event = null, source = 'ui', cancel = false, forceCancel = false, forceStop = false, commit = false, stay = false } = params;
    if (!this.stopping) this.held = false;
    if (this.stopping || !this.has(at)) return false;
    const stops = (!cancel && (this.committing || this.stops(at, event, source))) || forceStop;
    const cancels = (cancel && (source === 'api' || (!this.batch && keyOf(event) === 'Escape'))) || forceCancel;
    this.stopping = true;
    let done = false;
    let seen: [RowNode<T>, Column<T>, Edit][] = [];
    try {
      if (stops || cancels) [done, seen] = this.end(stops, cancels, source, params);
      else if (event instanceof KeyboardEvent && this.batch && at.node && (at.col ? this.isOpen(at.node, at.col) : this.rowOpen(at.node))) this.batchKey(event);
      else {
        this.sync(true);
        if (this.batch) this.closeRest(at.node);
      }
      if (!this.held && keyOf(event) === 'Enter' && !stay && this.grid.options.enterNavigatesVerticallyAfterEdit && at.node && at.col)
        this.view.focus.goOn((event as KeyboardEvent).shiftKey ? 'ArrowUp' : 'ArrowDown', { rowIndex: at.node.rowIndex!, rowPinned: at.node.rowPinned, column: at.col });
      this.purge();
      this.forgive();
      this.redraw(seen);
      if (this.batch && ((done && commit) || (cancels && forceCancel))) this.batchStopped(done && commit ? seen : []);
      return done;
    } finally { this.stopping = false; }
  }

  private end(stops: boolean, cancels: boolean, source: string, { event, cancel = false, forceCancel = false, commit = false }: Stop): [boolean, [RowNode<T>, Column<T>, Edit][]] {
    const applies = !cancels && !cancel;
    if (applies) this.validate();
    const wrong = this.bad.size + this.badRows.size > 0;
    const revert = wrong && !this.blocks && this.batch && commit;
    if (revert) this.revertBad();
    this.held = wrong && this.blocks && stops && applies;
    this.sync((!this.batch || !cancels) && !this.held, cancels || cancel, stops);
    const seen = this.all().map(([n, c, e]): [RowNode<T>, Column<T>, Edit] => [n, c, { ...e }]);
    if (!cancels && (!this.batch || commit) && !(wrong && !revert)) this.write(source);
    if (cancel) {
      if (!(this.fullRow && this.row && this.edits.size === 0)) this.dropAll(this.batch && !forceCancel);
    } else if (!this.held) this.finish(event, commit);
    return [stops && !this.held, seen];
  }

  /** Puts what was edited into the data. */
  private write(source: string): void {
    this.committing = true;
    try { this.grid.hold(() => { for (const [node, col, e] of this.all()) if (changed(e)) this.grid.editCell(node, col, e.next, source === 'ui' || source === 'api' ? 'edit' : source); }); } finally { this.committing = false; }
  }

  private dropAll(keepBatch: boolean): void {
    for (const [node, col, e] of this.all()) {
      this.close(node, col, e, { cancel: true });
      this.release(node, col, e, keepBatch, true);
    }
    if (this.fullRow) this.endRows();
    this.cell = this.row = null;
  }

  private finish(event: Event | null | undefined, commit: boolean): void {
    if (this.fullRow && this.row && this.edits.size === 0) return;
    const rows = [...this.edits].filter(([, row]) => [...row.values()].some(changed)).map(([node]) => node);
    for (const [node, col, e] of this.all()) {
      this.close(node, col, e, { event });
      this.release(node, col, e, this.batch && !commit, false);
    }
    if (this.fullRow) {
      if (commit || !this.batch) for (const node of rows) this.tellRow('rowValueChanged', node);
      this.endRows();
    }
    this.cell = this.row = null;
  }
  /** A batch keeps what it is to write. */
  private release(node: RowNode<T>, col: Column<T>, e: Edit, keepBatch: boolean, cancelled: boolean): void {
    if (!keepBatch || !changed(e)) this.remove(node, col);
    else if (cancelled) e.seen = undefined;
  }
  private endRows(): void {
    for (const node of this.rowsStarted) {
      this.tellRow('rowEditingStopped', node);
      for (const [n, c, e] of this.all()) if (n === node && e.open) this.close(n, c, e);
      this.markRow(node);
    }
    this.rowsStarted.clear();
  }

  /** Reads the editors. `keep` has their values written later, else they are only known. */
  private sync(keep: boolean, cancelled = false, last = false): void {
    for (const o of this.opens.values()) this.syncOne(o, keep, cancelled, last);
  }
  private syncOne({ edit, editor }: Open<T>, keep: boolean, cancelled = false, last = false): void {
    let value = edit.source;
    if (!cancelled && !this.bad.has(edit)) {
      if (last && editor.isCancelAfterEnd?.()) edit.dropped = true;
      else value = editor.getValue();
    }
    edit.seen = value;
    if (keep) edit.next = value;
  }

  /** Takes an editor away, after which the cell shows its value again. */
  private close(node: RowNode<T>, col: Column<T>, e: Edit, { event, cancel = false, silent = false }: Close = {}): void {
    const o = this.opens.get(e);
    e.open = false;
    this.bad.delete(e);
    if (o) this.takeOut(o); else this.markRow(node);
    if (silent || !e.started || e.stopped) return;
    e.stopped = true;
    const none = cancel || e.dropped;
    const newValue = e.seen ?? (e.next === SAME ? undefined : e.next);
    this.tell('cellEditingStopped', node, col, event, { value: e.seen ?? (e.next === SAME ? col.value(node) : e.next), oldValue: e.source, newValue: none ? undefined : newValue, valueChanged: !none && changed(e) });
  }
  private takeOut(o: Open<T>): void {
    const { cell, gui, editor, edit, node } = o;
    const { active } = this;
    const had = active !== null && (gui.contains(active) || cell.el.contains(active) || (o.popup && gui.parentElement!.contains(active)));
    this.opens.delete(edit);
    cell.edit = null;
    o.tip?.();
    if (had) cell.el.focus({ preventScroll: true });
    o.hide?.();
    editor.destroy?.();
    gui.remove();
    cell.el.classList.remove('ag-cell-inline-editing', 'ag-cell-popup-editing', 'ag-cell-editing-error');
    cell.el.classList.add('ag-cell-not-inline-editing');
    this.view.giveBack(cell, node);
    this.markRow(node);
  }
  /** The cell is about to go or to show another row. Editing goes on, and has an editor again as soon as there is a cell. */
  detach(cell: Cell<T>): void {
    const o = cell.edit!;
    this.sync(false);
    this.opens.delete(o.edit);
    cell.edit = null;
    o.tip?.();
    o.hide?.();
    o.editor.destroy?.();
    cell.el.classList.remove('ag-cell-inline-editing', 'ag-cell-popup-editing', 'ag-cell-editing-error');
    cell.el.classList.add('ag-cell-not-inline-editing');
  }

  /** Closes editors without writing what is in them: all of them, or those of other rows. */
  private closeAll(but?: RowNode<T>): void {
    if (this.edits.size === 0) return;
    this.sync(false);
    for (const [node, col, e] of this.all()) if (!but || node !== but) this.close(node, col, e);
    this.purge();
  }
  private closeRest(but?: RowNode<T>): void {
    this.closeAll(but);
    if (this.fullRow) this.endRows();
  }

  /** Something else than typing wants the editors gone: they are read first. */
  stopAll(): void {
    if (this.batch) this.stopEditors(false);
    else this.stop(undefined, { source: 'api' });
  }
  /** In a batch, where only the editors stop. */
  stopEditors(cancel: boolean): void {
    if (cancel) this.dropAll(true);
    else {
      this.validate();
      if (this.blocks && this.bad.size + this.badRows.size > 0) return;
      this.sync(true);
      for (const [node, col, e] of this.all()) this.close(node, col, e);
    }
    this.forgive();
    this.view.schedule();
  }

  /** The rows were sorted or filtered. */
  settle(): void {
    if (!this.busy) return;
    this.settling = true;
    this.validate();
    if (this.bad.size + this.badRows.size > 0) this.stop(undefined, { cancel: true, source: 'api' });
    else if (this.batch) for (const [node, col, e] of this.all()) this.close(node, col, e);
    else this.stop(undefined, { source: 'api' });
    this.settling = false;
  }

  /** Rows or columns may be gone, and what was being edited in them. */
  leave(): void {
    if (!this.busy) return;
    const { grid } = this;
    const rows = new Set<RowNode<T>>();
    this.settling = true;
    for (const [node, col, e] of this.all()) {
      if (!node.destroyed && grid.byColId(col.colId) === col) continue;
      this.close(node, col, e, { cancel: true });
      this.remove(node, col);
      rows.add(node);
    }
    for (const node of rows) {
      if (this.edits.has(node)) continue;
      this.badRows.delete(node);
      if (this.rowsStarted.delete(node)) this.tellRow('rowEditingStopped', node);
      if (this.row === node) this.row = null;
      if (this.cell?.node === node) this.cell = null;
    }
    this.settling = false;
  }

  /** Columns may not be on display any more. An editor that floats over its cell has nowhere to be then. */
  hidden(): void { for (const o of [...this.opens.values()]) if (o.popup && !this.view.columns.includes(o.col)) this.popupClosed(o, null); }

  /** After drawing: cells that came back into view have their editors again. */
  follow(): void {
    if (!this.busy) return;
    for (const [node, col, e] of this.all()) if (e.open && !this.opens.has(e)) this.open(node, col, { key: null, event: null, first: false, silent: true });
  }

  /** The popup of an editor closed by itself. */
  private popupClosed(o: Open<T>, e: Event | null): void {
    const { node, col, edit, cell } = o;
    if (!edit.open || this.opens.get(edit) !== o) return;
    const escape = keyOf(e) === 'Escape';
    let revert = false;
    if (!escape) { this.validate(); revert = this.blocks && this.bad.has(edit); }
    if ((!escape && this.fullRow) || (revert && this.batch)) {
      if (revert) this.revert(node, col, edit);
      else { this.syncOne(o, true, false, true); this.close(node, col, edit); }
      return;
    }
    this.stop({ node, col }, { source: this.batch ? 'ui' : 'api', cancel: escape || revert, event: e });
    // a batch does not end with it
    if (edit.open) this.close(node, col, edit, { cancel: escape });
    if (escape) this.view.focus.set({ rowIndex: node.rowIndex!, rowPinned: node.rowPinned, column: col }, true, e ?? undefined);
    else if (cell.el.contains(this.active)) cell.el.focus({ preventScroll: true });
  }

  /** The focus went out of the rows. */
  private left(e: FocusEvent): void {
    if (!this.grid.options.stopEditingWhenCellsLoseFocus || !this.busy || this.stopping || this.committing || this.view.focus.quiet) return;
    const to = e.relatedTarget as HTMLElement | null;
    if (to !== null && (to.tabIndex >= 0 || to.hasAttribute('tabindex')) && (this.view.scroller.contains(to) || this.popups.has(to))) return;
    this.stopAll();
  }

  /** The focus is on another cell, or on none. */
  moved(from: CellPosition<T> | null, to: CellPosition<T> | null, event: Event | null): void {
    if (!this.busy || this.stopping || !this.anyOpen) return;
    if (this.fullRow) { if ((from && to && from.rowIndex === to.rowIndex) || event instanceof KeyboardEvent) return; }
    else if (to) {
      if (from && from.rowIndex === to.rowIndex && from.rowPinned === to.rowPinned && from.column === to.column) return;
      const node = this.view.focus.nodeAt(to);
      if (node && this.isOpen(node, to.column)) return;
    }
    if (this.blocks || (to && !from)) return;
    if (this.stop(undefined, { source: to ? 'ui' : 'api', event })) return;
    if (this.batch) this.closeRest();
    else this.stop(undefined, { source: 'api' });
  }

  // ── what is wrong ────────────────────────────────────────────────────────────────────────────

  isBad(node?: RowNode<T>, col?: Column<T>): boolean {
    if (!node) return this.bad.size + this.badRows.size > 0;
    return this.badRows.has(node) || [...this.bad.values()].some((b) => b.node === node && (!col || b.col === col));
  }

  /** Whether anything can be wrong at all. If not, the editors are left alone until they are to be read. */
  private get rules(): boolean {
    if (this.grid.options.getFullRowEditValidationErrors || [...this.opens.values()].some(({ editor }) => editor.getValidationElement || editor.getValidationErrors)) return true;
    return this.grid.columns.some(({ colDef: { editable, groupRowEditable, cellEditorParams: p } }) => (editable || groupRowEditable) && p && (typeof p === 'function' || ['minLength', 'maxLength', 'min', 'max', 'getValidationErrors'].some((k) => p[k] !== undefined)));
  }
  /** Asks every open editor, and the page about whole rows. */
  validate(force = false): void {
    if (!force && !this.isBad() && !this.rules) return;
    this.bad.clear();
    this.badRows.clear();
    for (const { edit, node, col, editor, cell, popup } of this.opens.values()) {
      if (!editor.getValidationErrors && !editor.getValidationElement) continue;
      const messages = editor.getValidationErrors?.() ?? [];
      const wrong = messages.length > 0;
      if (wrong) this.bad.set(edit, { node, col, messages: [...messages] });
      const el = editor.getValidationElement?.(false) ?? (popup ? null : cell.el);
      if (el) {
        if (wrong || el.hasAttribute('aria-invalid')) el.setAttribute('aria-invalid', String(wrong));
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.setCustomValidity(messages.join(' '));
        else el.classList.toggle('invalid', wrong);
      }
      cell.el.classList.toggle('ag-cell-editing-error', wrong);
    }
    for (const row of new Set([...this.opens.values()].map((o) => o.cell.el.closest<HTMLElement>('.ag-row')))) if (row) this.view.tips.cellsOf(row);
    this.sync(false);
    const check = this.grid.options.getFullRowEditValidationErrors;
    if (this.fullRow && check) for (const [node, row] of this.edits) {
      const { rowIndex, rowPinned } = node;
      const editorsState = [...row].map(([column, e]) => ({ column, colId: column.colId, rowIndex, rowPinned, oldValue: e.source, newValue: e.seen ?? (e.next === SAME ? undefined : e.next) ?? e.source }));
      const messages = check({ editorsState, api: this.grid.api, context: this.grid.options.context } as any) ?? [];
      if (messages.length > 0) this.badRows.set(node, messages);
    }
    for (const node of this.edits.keys()) this.markRow(node);
  }
  /** What is wrong with a cell, or else with its row. */
  wrongs(node: RowNode<T>, col: Column<T>): string[] {
    const own = [...this.bad.values()].find((b) => b.node === node && b.col === col)?.messages;
    return own?.length ? own : this.badRows.get(node) ?? [];
  }
  errors(): ICellEditorValidationError[] {
    return [...this.bad.values()].map(({ node, col, messages }) => ({ column: col, rowIndex: node.rowIndex!, rowPinned: node.rowPinned, messages }));
  }
  private forgive(): void { if (!this.anyOpen) { this.bad.clear(); this.badRows.clear(); } }

  /** Drops what is in an editor, but not what a batch already has for the cell. */
  private revert(node: RowNode<T>, col: Column<T>, e: Edit): void {
    this.close(node, col, e, { cancel: true });
    this.release(node, col, e, true, true);
  }
  private revertBad(): void {
    for (const [node, col, e] of this.all()) if (this.isBad(node, col)) this.revert(node, col, e);
    this.bad.clear();
    this.badRows.clear();
  }

  /** Whether an invalid value forbids to go on. */
  private stuck(e: Event | undefined): boolean {
    this.validate();
    if (!this.isBad() || !this.blocks) return false;
    e?.preventDefault();
    return true;
  }

  // ── keys and clicks ──────────────────────────────────────────────────────────────────────────

  clicked(node: RowNode<T>, col: Column<T>, e: MouseEvent, double: boolean): void {
    if (this.isOpen(node, col) || (this.has() && this.isBad())) return;
    if (this.starts(col, e, false, 'ui')) this.start(node, col, { event: e });
    else if (!double && this.has() && this.stops({ node, col }, e, 'ui')) this.stop(this.fullRow ? { node, col } : undefined, { event: e, source: 'edit' });
  }

  /** Enter, once it is known not to be for something else in the cell. True when it did something about editing. */
  enter(e: KeyboardEvent, node: RowNode<T>, col: Column<T>): boolean {
    const open = this.isOpen(node, col);
    // what waits in a batch counts too
    if (open || this.edits.has(node)) {
      if (e.ctrlKey || e.metaKey) { this.bulk(node, col); return true; }
      if (this.stuck(e)) return true;
      if (open) this.stop({ node, col }, { event: e, source: 'edit' });
      else if (!col.isCellEditable(node)) this.stop({ node }, { event: e, source: 'edit' });
      else this.start(node, col, { event: e, source: 'edit' });
      return true;
    }
    if (this.grid.options.enterNavigatesVertically) return false;
    this.validate();
    if (!this.isBad()) this.start(node, col, { event: e, source: 'edit' });
    return true;
  }
  f2(e: KeyboardEvent, node: RowNode<T>, col: Column<T>): void { if (!this.has() || !this.stuck(e)) this.start(node, col, { event: e }); }
  escape(e: KeyboardEvent, node: RowNode<T>, col: Column<T>): void {
    if (!this.has()) return;
    e.preventDefault();
    setTimeout(() => { if (!this.grid.destroyed) this.stop({ node, col }, { event: e, cancel: true }); }, 0);
  }
  /** A character starts editing with it. */
  typed(e: KeyboardEvent, node: RowNode<T>, col: Column<T>): void {
    if (!this.editable(node, col, false)) return;
    this.validate();
    if (this.isBad() && !this.isBad(node, col)) return;
    this.start(node, col, { event: e, source: 'api' });
  }

  private batchKey(e: KeyboardEvent): void {
    const { key } = e;
    if (key !== 'Enter' && key !== 'Tab' && key !== 'Escape') return;
    if (key === 'Escape') this.dropAll(true);
    else { this.sync(true); this.closeRest(); }
    e.preventDefault();
  }

  /** Tab, while something is being edited. Null when the page says to leave it to the browser, false when there is nowhere to go. */
  tab(at: CellPosition<T>, backwards: boolean, e: KeyboardEvent | undefined, source: string): boolean | null {
    const stuck = this.stuck(e);
    const went = this.fullRow ? this.tabRow(at, backwards, e, source, stuck) : this.tabCell(at, backwards, e, source, stuck);
    if (went === false && !stuck) this.stop();
    return went;
  }

  private tabCell(prev: CellPosition<T>, backwards: boolean, event: KeyboardEvent | undefined, source: string, stuck: boolean): boolean | null {
    const { focus } = this.view;
    const at = focus.there ? focus.cell! : prev;
    const node = focus.nodeAt(at)!;
    if (!stuck) {
      this.view.cellAt(node, at.column)?.el.focus({ preventScroll: true });
      this.stop({ node, col: at.column }, { source: this.batch ? 'ui' : 'api', event });
    }
    const to = focus.seek(at, backwards, true);
    if (to === false) return null;
    if (to === null) return false;
    if (to === true) return true;
    if (stuck) { this.toBad(node, at, event); return true; }
    const next = focus.nodeAt(to)!;
    const { suppressStartEditOnTab } = this.grid.options;
    const other = next !== node;
    const start = () => { if (!suppressStartEditOnTab) this.start(next, to.column, { event, source, ignoreKey: true, late: !other }); };
    if (other) { this.closeRest(next); start(); }
    focus.set(to, suppressStartEditOnTab === true, event);
    if (this.view.ranges.on) this.view.ranges.only(to);
    // it is not the one that F2 goes on with, which starts it anew
    if (!other) { const { cell } = this; start(); this.cell = cell; }
    this.focusIn(next, to.column);
    if (!other) this.sync(false);
    return true;
  }

  private tabRow(prev: CellPosition<T>, backwards: boolean, event: KeyboardEvent | undefined, source: string, stuck: boolean): boolean | null {
    const { focus, ranges } = this.view;
    const node = focus.nodeAt(prev)!;
    const to = focus.seek(prev, backwards, true);
    if (to === false) return null;
    if (to === true) return true;
    if (to === null) { if (stuck) this.toBad(node, prev, event); return stuck; }
    const next = focus.nodeAt(to)!;
    const can = to.column.isCellEditable(next);
    const same = next === node;
    const { suppressStartEditOnTab } = this.grid.options;
    this.opens.get(this.get(node, prev.column)!)?.editor.focusOut?.();
    if (stuck && !same) { this.toBad(node, prev, event); return true; }
    const go = (browser: boolean) => { focus.set(to, browser, event); if (ranges.on) ranges.only(to); };
    if (same) {
      go(!can || stuck || suppressStartEditOnTab === true || !this.isOpen(next, to.column));
      if (can && (stuck || !suppressStartEditOnTab)) this.focusIn(next, to.column, true);
      return true;
    }
    go(!can || suppressStartEditOnTab === true);
    this.stop({ node }, { event, forceStop: true });
    if (this.rowOpen(node)) this.closeRest(next);
    if (!suppressStartEditOnTab) {
      this.start(next, to.column, { event, source, ignoreKey: true });
      if (can) this.focusIn(next, to.column);
    }
    return true;
  }
  private focusIn(node: RowNode<T>, col: Column<T>, again = false): void {
    const o = this.opens.get(this.get(node, col)!);
    if (o && (again || !o.gui.contains(this.active))) { if (o.editor.focusIn) o.editor.focusIn(); else o.cell.el.focus({ preventScroll: true }); }
  }
  /** To the first cell of the row that has something wrong. */
  private toBad(node: RowNode<T>, at: CellPosition<T>, event: Event | undefined): void {
    const column = this.view.columns.find((c) => [...this.bad.values()].some((b) => b.node === node && b.col === c)) ?? at.column;
    this.view.focus.set({ rowIndex: at.rowIndex, rowPinned: at.rowPinned, column }, true, event);
    // marks what is in there, to be typed over
    this.focusIn(node, column, true);
  }

  // ── batches ──────────────────────────────────────────────────────────────────────────────────

  startBatch(): void {
    if (this.batch) return;
    this.batch = true;
    this.batchTold = false;
    this.stop(undefined, { cancel: true, source: 'api' });
  }
  endBatch(commit: boolean): void {
    if (!this.batch) return;
    this.stop(undefined, commit ? { commit, source: 'api' } : { cancel: true, forceCancel: true, source: 'api' });
    if (commit && this.held) return;
    if (this.batchTold) this.batchStopped([]);
    this.batch = this.batchTold = false;
    this.view.redraw();
  }
  /** It counts from the first thing that happens in it. */
  private tellBatch(): void {
    if (!this.batch || this.batchTold) return;
    this.batchTold = true;
    this.grid.emit('batchEditingStarted');
  }
  private batchStopped(edits: [RowNode<T>, Column<T>, Edit][]): void {
    const changes = this.changes(edits.filter(([, , e]) => changed(e)));
    if (changes.length > 0) this.tellBatch();
    if (!this.batchTold) return;
    this.batchTold = false;
    this.grid.emit('batchEditingStopped', { changes });
  }
  private changes(edits: [RowNode<T>, Column<T>, Edit][]): object[] {
    return edits.map(([node, col, e]) => ({ rowIndex: node.rowIndex, rowPinned: node.rowPinned, columnId: col.colId, newValue: e.next, oldValue: e.source }));
  }

  /** Someone writes a value into a cell. Undefined when that is no business of any edit. */
  take(node: RowNode<T>, col: Column<T>, value: any, source: string | undefined): boolean | undefined {
    const e = this.get(node, col);
    if (!this.batch && !e) return undefined;
    const o = e && this.opens.get(e);
    if (!this.batch && source !== undefined && !KEEPS.has(source) && source !== 'edit') {
      if (e!.next === value) return false;
      if (e!.source === value) { this.close(node, col, e!, { cancel: true }); this.remove(node, col); return true; }
      if (o) this.take(node, col, value, 'edit');
      else e!.seen = e!.next = value;
      this.stop({ node, col }, { source: 'api', stay: true });
      return true;
    }
    if (source === 'edit' && o) {
      o.edit.seen = o.edit.next = value;
      const { editor } = o;
      if ('setValue' in editor) (editor as any).setValue(value);
      else if (editor.refresh) editor.refresh({ ...o.params, value });
      else { this.close(node, col, o.edit, { silent: true }); this.open(node, col, { key: null, event: null, first: false, silent: true }); }
      return true;
    }
    if (!this.batch) {
      if (source !== 'edit') e!.seen = e!.next = value;
      return undefined;
    }
    const edit = this.ensure(node, col, false);
    if (edit.next === value && edit.next !== SAME) return false;
    edit.seen = edit.next = value;
    if (source !== 'batch' && this.opens.size > 0) this.closeRest();
    if (!edit.open && !changed(edit)) this.remove(node, col);
    this.tellBatch();
    this.redraw([[node, col, edit]]);
    return true;
  }

  /** Ctrl+Enter: what was typed goes into every cell of the ranges. */
  private bulk(node: RowNode<T>, col: Column<T>): void {
    const { grid, view: { ranges, focus } } = this;
    if (ranges.list.length === 0) return;
    this.sync(true);
    const own = this.get(node, col);
    const value = own && own.next !== SAME ? own.next : this.shown(node, col);
    const next = new Map(this.all().filter(([, , e]) => e.next !== SAME).map(([n, c, e]) => [`${n.rowPinned} ${n.id} ${c.colId}`, [n, c, { ...e, open: false, started: false, stopped: false }] as [RowNode<T>, Column<T>, Edit]]));
    if (!this.batch) grid.emit('bulkEditingStarted');
    for (const r of ranges.list) for (const n of ranges.nodesIn(r)) for (const c of r.columns) {
      if (!this.editable(n, c, true)) continue;
      const v = c.parse(n, value);
      next.set(`${n.rowPinned} ${n.id} ${c.colId}`, [n, c, { source: c.held(n), seen: undefined, next: Number.isNaN(v) ? null : v, open: false, started: false, stopped: false, dropped: false }]);
    }
    this.stop(undefined, { cancel: true, source: 'api' });
    this.edits.clear();
    for (const [n, c, e] of next.values()) { if (!this.edits.has(n)) this.edits.set(n, new Map()); this.edits.get(n)!.set(c, e); }
    const edits = this.all();
    if (this.batch) { this.purge(true); this.tellBatch(); this.redraw(edits); } else {
      this.write('bulk');
      this.edits.clear();
      grid.emit('bulkEditingStopped', { changes: this.changes(edits) });
    }
    focus.set({ rowIndex: node.rowIndex!, rowPinned: node.rowPinned, column: col }, true);
  }

  /** A checkbox in a cell was ticked or not, which is an edit that begins and ends at once. */
  toggle(node: RowNode<T>, col: Column<T>, value: boolean): void {
    const oldValue = this.shown(node, col);
    this.tell('cellEditingStarted', node, col, null, { value: oldValue });
    const valueChanged = this.grid.editCell(node, col, value, 'ui');
    this.tell('cellEditingStopped', node, col, null, { oldValue, newValue: value, valueChanged });
    const cell = this.view.cellAt(node, col);
    if (cell) this.view.giveBack(cell, node);
  }

  /** What the API lists: open editors, and values that wait. */
  positions(): EditingCellPosition[] {
    return this.all().filter(([, , e]) => e.open || changed(e)).map(([node, col, e]) => ({
      newValue: e.seen ?? (e.next === SAME ? undefined : e.next), oldValue: e.source, state: e.open ? 'editing' : 'changed',
      column: col, colId: col.colId, colKey: col.colId, rowIndex: node.rowIndex!, rowPinned: node.rowPinned,
    }));
  }
  /** For the API. */
  startAt(node: RowNode<T>, col: Column<T>, key?: string): void { this.start(node, col, { event: key ? new KeyboardEvent('keydown', { key }) : null, source: 'api' }); }
  editors(nodes?: RowNode<T>[], cols?: Column<T>[]): ICellEditorComp[] {
    return [...this.opens.values()].filter((o) => (!nodes || nodes.includes(o.node)) && (!cols || cols.includes(o.col))).map((o) => o.editor);
  }
  rowValues(node: RowNode<T>): Record<string, any> | undefined {
    const row = this.edits.get(node);
    if (!row) return undefined;
    const out: any = { ...node.data };
    for (const [col, e] of row) {
      const v = e.seen ?? (e.next === SAME ? undefined : e.next);
      if (v !== undefined) out[col.colDef.field ?? col.colId] = v;
    }
    return out;
  }

  // ── looks ────────────────────────────────────────────────────────────────────────────────────

  private redraw(edits: [RowNode<T>, Column<T>, Edit][]): void {
    for (const [node, col] of edits) { const c = this.view.cellAt(node, col); if (c && c.edit === null) this.view.giveBack(c, node); }
    for (const node of new Set(edits.map(([n]) => n))) this.markRow(node);
  }
  private markRow(node: RowNode<T>): void { const r = this.view.rowFor(node); if (r) this.dress(r); }
  /** The classes a row has for being edited. */
  dress(r: Row<T>): void {
    const { classList } = r.el;
    const row = r.node && this.edits.get(r.node);
    const on = row ? [...row.values()].some((e) => e.open || (this.batch && changed(e))) : false;
    r.edited = on;
    const whole = this.fullRow && on;
    classList.toggle('ag-row-inline-editing', on);
    classList.toggle('ag-row-not-inline-editing', !on);
    classList.toggle('ag-row-editing', whole);
    classList.toggle('ag-row-batch-edit', whole && this.batch);
    classList.toggle('ag-row-editing-invalid', whole && r.node !== null && this.badRows.has(r.node));
  }
}
