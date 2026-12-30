import { SELECTION_COLUMN, type Column } from './columns';
import type { Grid } from './grid';
import type { RowNode } from './node';
import type { Range } from './ranges';
import type { CopyParams, CopyRowsParams } from './types';
import type { View } from './view';
import { warnOnce } from './warn';

/** Rows by columns to copy, or to empty after they were cut. */
interface Part<T> { nodes: RowNode<T>[]; columns: Column<T>[] }

/** Text as rows of cells. A cell that begins with a quote goes on to the next one, over any breaks, and keeps its quotes. */
export function cells(text: string, split: string): string[][] {
  if (!text.includes('"')) return text.split(/\r\n|\r|\n/).map((line) => line.split(split));
  const rows: string[][] = [[]];
  let from = 0;
  let at = 0;
  const cell = (skip: number) => { rows[rows.length - 1].push(text.slice(from, at)); at += skip; from = at; };
  while (at < text.length) {
    if (at === from && text[at] === '"') {
      do {
        const end = text.indexOf('"', at + 1);
        at = end < 0 ? text.length : end + 1;
        // two of them stand for one within the cell
      } while (text[at] === '"' && at < text.length);
      if (at >= text.length) break;
    }
    if (text.startsWith(split, at)) cell(split.length);
    else if (text[at] === '\n' || text[at] === '\r') { cell(text.startsWith('\r\n', at) ? 2 : 1); rows.push([]); }
    else at++;
  }
  cell(0);
  return rows;
}

/** Copy, cut and paste, by keys and through the API. */
export class Clipboard<T = any> {
  /** The page took Ctrl+V for itself, so what the browser pastes next is not for the grid. */
  mute = false;

  constructor(private grid: Grid<T>, private view: View<T>) {
    for (const el of view.areas) el.addEventListener('paste', (e) => {
      const target = e.target as HTMLElement;
      if (this.mute || e.defaultPrevented || !target.matches('.ag-cell') || grid.options.suppressClipboardPaste || !e.clipboardData) return;
      // nor is it for a cell whose editor is in a popup next to it
      const r = view.rowOf(target);
      const cell = r?.cells.find((c) => c.el === target);
      if (r?.node && cell && view.editing.isOpen(r.node, cell.col)) return;
      e.preventDefault();
      this.paste(e.clipboardData.getData('text/plain'));
    });
  }

  private get split(): string { return this.grid.options.clipboardDelimiter ?? '\t'; }

  // ── copy ─────────────────────────────────────────────────────────────────────────────────────

  /** What a copy is of: the selected rows if they are to be copied, or else the ranges, or else the cell with the focus. */
  private parts(): { parts: Part<T>[]; rows: boolean } {
    const { grid, view: { ranges, focus, columns } } = this;
    const { rowSelection: s, suppressCopyRowsToClipboard } = grid.options;
    const copies = typeof s === 'object' ? s.copySelectedRows === true : s !== undefined && !suppressCopyRowsToClipboard;
    if (copies && grid.selection.nodes().length > 0) return { parts: [{ nodes: this.selected(), columns }], rows: true };
    if (ranges.on && ranges.list.length > 0) return { parts: this.joined(ranges.list), rows: false };
    const { cell } = focus;
    const node = cell && focus.nodeAt(cell);
    return { parts: node ? [{ nodes: [node], columns: [cell.column] }] : [], rows: false };
  }

  /** The selected rows from top to bottom. */
  private selected(): RowNode<T>[] {
    const at = (n: RowNode<T>) => n.rowIndex ?? -1;
    return this.grid.selection.nodes().map((n) => ({ n, i: at(n) })).sort((a, b) => a.i - b.i).map(({ n }) => n);
  }

  /** Ranges that fill a whole table when put together, whatever is between its rows and columns, are copied as one. */
  private joined(list: Range<T>[]): Part<T>[] {
    const { ranges } = this.view;
    const spans = list.map((r) => ranges.span(r));
    if (list.length > 1) {
      const columns = [...new Set(list.flatMap((r) => r.columns))].sort((x, y) => x.index - y.index);
      // between two of these rows all are in the same ranges
      const edges = [...new Set(spans.flatMap(([x, y]) => [Math.ceil(x), Math.floor(y) + 1]))].sort((x, y) => x - y);
      const parts = edges.slice(0, -1).map((from, i) => {
        const here = new Set(list.filter((_, k) => spans[k][0] <= from && spans[k][1] >= from).flatMap((r) => r.columns));
        return { from, to: edges[i + 1] - 1, wide: here.size };
      }).filter((p) => p.wide > 0);
      if (parts.every((p) => p.wide === columns.length)) return [{ nodes: parts.flatMap((p) => ranges.rows(p.from, p.to)), columns }];
    }
    return list.map((r, i) => ({ nodes: ranges.rows(...spans[i]), columns: r.columns }));
  }

  copy(params: CopyParams = {}, cut = false): void {
    const { parts } = this.parts();
    if (parts.length > 0) this.send(parts, params);
    if (cut) this.grid.hold(() => { for (const { nodes, columns } of parts) this.empty(nodes, columns, 'clipboardSvc'); });
  }

  copyRows(params: CopyRowsParams<T> = {}): void {
    const { grid, view } = this;
    const columns = params.columnKeys ? params.columnKeys.map((k) => grid.column(k)).filter((c) => c !== null) : view.columns;
    this.send([{ nodes: this.selected(), columns }], params);
  }

  copyRanges(params: CopyParams = {}): void {
    const { ranges } = this.view;
    if (ranges.list.length > 0) this.send(this.joined(ranges.list), params);
  }

  /** Whether cutting would empty anything. */
  get cuts(): boolean { const { cell } = this.view.focus; const node = cell && this.view.focus.nodeAt(cell); return !!node && cell!.column.isCellEditable(node); }
  /** Whether the grid may ask for what is on the clipboard. */
  get reads(): boolean { return !this.grid.options.suppressClipboardApi && !this.grid.options.suppressClipboardPaste && !!this.view.root.ownerDocument.defaultView?.navigator.clipboard?.readText; }

  cut(source: 'api' | 'ui'): void {
    if (this.grid.options.suppressCutToClipboard) return;
    this.grid.emit('cutStart', { source });
    this.copy({}, true);
    this.grid.emit('cutEnd', { source });
  }

  empty(nodes: RowNode<T>[], columns: Column<T>[], source: string): void {
    for (const node of nodes) for (const c of columns) if (c.isCellEditable(node)) this.grid.editCell(node, c, c.emptied(node), source);
  }

  private send(parts: Part<T>[], params: CopyParams): void {
    const { api, options: { context, sendToClipboard } } = this.grid;
    let row = 0;
    const data = parts.map((p) => {
      const text = this.text(p, params, row);
      row += p.nodes.length;
      return text;
    }).join('\n');
    this.view.copied(parts);
    if (sendToClipboard) sendToClipboard({ data, api, context });
    else this.write(data);
  }

  private write(text: string): void {
    const doc = this.view.root.ownerDocument;
    const byEvent = () => {
      // works where the page is not served safely enough for the newer way
      const put = (e: ClipboardEvent) => { e.clipboardData?.setData('text/plain', text); e.preventDefault(); e.stopImmediatePropagation(); };
      doc.addEventListener('copy', put, true);
      try { if (!doc.execCommand('copy')) warnOnce('the browser did not let the grid copy'); } finally { doc.removeEventListener('copy', put, true); }
    };
    const { clipboard } = doc.defaultView!.navigator;
    if (!clipboard || this.grid.options.suppressClipboardApi) byEvent();
    else clipboard.writeText(text).catch(byEvent);
  }

  private text({ nodes, columns }: Part<T>, params: CopyParams, first: number): string {
    const { grid, split, view } = this;
    const { api, options: o } = grid;
    const { context } = o;
    const cols = columns.filter((c) => c.colId !== SELECTION_COLUMN);
    const say = (v: any) => (v == null ? '' : String(v));
    const lines: string[] = [];
    if (params.includeGroupHeaders ?? o.copyGroupHeadersToClipboard) {
      for (const groups of view.groupRows) {
        const told = new Set<object>();
        lines.push(cols.map((c) => {
          const g = groups.find((h) => h.columns.includes(c));
          if (!g || told.has(g)) return '';
          told.add(g);
          return say(o.processGroupHeaderForClipboard ? o.processGroupHeaderForClipboard({ columnGroup: g.group, api, context }) : g.group.def.headerName);
        }).join(split));
      }
    }
    if (params.includeHeaders ?? o.copyHeadersToClipboard) lines.push(cols.map((column) => say(o.processHeaderForClipboard ? o.processHeaderForClipboard({ column, api, context }) : column.title())).join(split));
    nodes.forEach((node, i) => lines.push(cols.map((c) => say(this.copied(node, c, 'csv', first + i))).join(split)));
    return lines.join('\r\n');
  }

  /** What a copy of a cell is. */
  private copied(node: RowNode<T>, c: Column<T>, type: 'csv' | 'dragCopy', accumulatedRowIndex?: number): any {
    const { api, options: { context, processCellForClipboard } } = this.grid;
    const shown = c.showsGroups && (node.group || !c.ownValues) ? this.grid.shownIn(node, c) : null;
    // an open group with a total row shows nothing, but copied down that is its total
    const value = shown ? c.value(node) : type === 'dragCopy' && node.group ? node.aggData?.[c.colId] ?? c.value(node) : this.view.editing.shown(node, c);
    const format = (v: any) => (shown ? this.grid.titleOf(shown.node) : c.format(v, node));
    if (processCellForClipboard) return processCellForClipboard({ value, node, column: c, api, context, type, accumulatedRowIndex, formatValue: format, parseValue: (v) => c.parse(node, v) });
    return c.colDef.useValueFormatterForExport === false ? value : format(value);
  }

  // ── paste ────────────────────────────────────────────────────────────────────────────────────

  pasteFromApi(): void {
    const { clipboard } = this.view.root.ownerDocument.defaultView!.navigator;
    if (!clipboard?.readText) { warnOnce('the browser does not let the grid read the clipboard here; pasting by keys still works'); return; }
    clipboard.readText().then((text) => { if (!this.grid.destroyed) this.paste(text); }, () => warnOnce('the browser did not let the grid read the clipboard; pasting by keys still works'));
  }

  paste(text: string): void {
    const { grid, view: { focus, ranges } } = this;
    const { api, options: { context, processDataFromClipboard, suppressLastEmptyLineOnPaste } } = grid;
    let data: string[][] | null = cells(text, this.split);
    const last = data[data.length - 1];
    if (suppressLastEmptyLineOnPaste && data.length > 1 && last.length === 1 && last[0] === '') data.pop();
    if (processDataFromClipboard) data = processDataFromClipboard({ data, api, context });
    if (!data) return;
    const rows = data;
    this.pasting(() => {
      if (!focus.there || rows.length === 0) return;
      // one value also goes to the one cell that is selected, wherever the focus is
      const single = rows.length === 1 && rows[0].length === 1;
      if (ranges.on && (ranges.several || (single && ranges.list.length > 0))) this.intoRanges(rows);
      else this.fromFocus(rows);
    });
  }

  /** Rows that something was pasted into, where whole rows are edited. */
  private pasted = new Set<RowNode<T>>();

  private pasting(work: () => void): void {
    const { grid, view: { focus, editing } } = this;
    grid.emit('pasteStart', { source: 'clipboard' });
    this.pasted.clear();
    grid.hold(work);
    for (const node of this.pasted) editing.tellRow('rowValueChanged', node);
    if (focus.there) focus.tell(false);
    grid.emit('pasteEnd', { source: 'clipboard' });
  }

  private put(node: RowNode<T>, column: Column<T>, text: any, type: 'clipboard' | 'dragCopy'): void {
    if (!column.isCellEditable(node) || column.isSuppressPaste(node)) return;
    const { grid } = this;
    const { api, options: { context, processCellFromClipboard: process } } = grid;
    const parse = (v: any) => (column.colDef.useValueParserForImport === false ? v : column.parse(node, v));
    const value = process ? process({ value: text, node, column, api, context, type, formatValue: (v) => column.format(v, node), parseValue: parse }) : parse(text);
    grid.editCell(node, column, value, 'paste');
    // what was pasted into rows shows in the totals at the end, or once a group had its turn
    if (node.group) grid.recount();
    if (grid.options.editType === 'fullRow') this.pasted.add(node);
  }

  /** From the cell with the focus on, over as many rows and columns as there is text for. */
  private fromFocus(data: string[][]): void {
    const { focus, ranges, columns } = this.view;
    const { cell } = focus;
    const from = ranges.numberOf(cell!);
    const { all } = ranges.counts;
    let n = from;
    for (const line of data) {
      // total rows are passed over, and groups with nothing to edit from this column on
      const into = columns.slice(cell!.column.index);
      let [node] = ranges.rows(n, n);
      while (node?.group && (node.footer || !into.some((c) => c.isCellEditable(node)))) [node] = ranges.rows(++n, n);
      if (n >= all) return;
      line.forEach((text, i) => { const c = columns[cell!.column.index + i]; if (c) this.put(node, c, text, 'clipboard'); });
      n++;
    }
  }

  /** A single value goes into every cell. More are repeated where they fit a whole number of times, and otherwise resize the range. */
  private intoRanges(data: string[][]): void {
    const { ranges, columns, focus } = this.view;
    const single = data.length === 1 && data[0].length === 1;
    const { all } = ranges.counts;
    ranges.list.forEach((was, at) => {
      let r = was;
      if (!single) {
        const top = Math.ceil(ranges.span(r)[0]);
        const bottom = Math.floor(ranges.span(r)[1]);
        const left = Math.min(...r.columns.map((c) => c.index));
        const height = data.length;
        const width = data[0].length;
        const resize = (rows: number, cols: number) => {
          const old = r;
          const up = r.start && r.end && ranges.numberOf(r.start) > ranges.numberOf(r.end);
          const next = ranges.block({ top, bottom: top + rows - 1, left, right: left + cols - 1 });
          // it still starts at the side that it started at
          const from = old.from.index === left ? next.from : next.to;
          r = { ...next, ...(up ? { start: next.end, end: next.start } : {}), from, to: from === next.columns[0] ? next.columns[next.columns.length - 1] : next.columns[0] };
          // the focus stays in the cell the range starts in
          const { cell } = focus;
          const begun = old.start && cell && cell.column === old.from && ranges.numberOf(cell) === ranges.numberOf(old.start);
          if (begun && r.start && (r.from !== cell.column || ranges.numberOf(r.start) !== ranges.numberOf(cell))) focus.set({ ...r.start, column: r.from }, true, undefined, true);
          ranges.origin = null;
          ranges.set(ranges.list.map((x, i) => (i === at ? r : x)), true, true);
        };
        if ((bottom - top + 1) % height !== 0 && top + height <= all) resize(height, r.columns.length);
        if (r.columns.length % width !== 0 && left + width <= columns.length) resize(ranges.span(r)[1] - top + 1, width);
      }
      const cols = r.columns.slice().sort((a, b) => a.index - b.index);
      ranges.nodesIn(r).forEach((node, i) => {
        const line = data[i % data.length];
        cols.forEach((c, k) => this.put(node, c, line[k % line.length], 'clipboard'));
      });
    });
  }

  /** Copies the top row of the first range into its other rows. */
  copyDown(): void {
    const { ranges } = this.view;
    if (!ranges.on || ranges.list.length === 0) return;
    this.pasting(() => {
      const [r] = ranges.list;
      const [first, ...others] = ranges.nodesIn(r);
      if (!first) return;
      const values = r.columns.map((c) => this.copied(first, c, 'dragCopy'));
      for (const node of others) r.columns.forEach((c, i) => { if (c.colId !== SELECTION_COLUMN) this.put(node, c, values[i], 'dragCopy'); });
    });
  }

  // ── keys ─────────────────────────────────────────────────────────────────────────────────────

  /** Ctrl+C, which also works from the headers. */
  copies(e: KeyboardEvent): boolean {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'c') return false;
    // text someone marked is what they mean to copy
    const marked = this.view.root.ownerDocument.defaultView!.getSelection();
    if (this.grid.options.enableCellTextSelection && marked && !marked.isCollapsed) return false;
    this.copy();
    return true;
  }

  /** True when the key was one of these. */
  pressed(e: KeyboardEvent): boolean {
    const { ranges } = this.view;
    if (this.copies(e)) return true;
    const held = (e.ctrlKey || e.metaKey) && !e.altKey;
    const key = e.key.toLowerCase();
    if ((key === 'delete' || key === 'backspace') && !held) {
      this.view.undo.key(() => {
        if (ranges.on) { this.deleteRanges(); return; }
        const r = this.view.rowOf(e.target as Element);
        const node = r?.node;
        const c = r?.cells.find((x) => x.el.contains(e.target as Node))?.col;
        if (!node || !c) return;
        // which for a row edited as a whole is an edit of the row
        if (!c.isCellEditable(node)) return;
        const { editing } = this.view;
        const { readOnlyEdit, editType } = this.grid.options;
        const value = c.emptied(node);
        if ((readOnlyEdit || value !== c.held(node)) && this.grid.editCell(node, c, value, readOnlyEdit ? 'cellClear' : 'edit') && editType === 'fullRow') editing.tellRow('rowValueChanged', node);
        if (editing.has() && !editing.batch) editing.stopAll();
      });
      return true;
    }
    if (held && key === 'z' && this.grid.options.undoRedoCellEditing) { if (e.shiftKey) this.view.undo.redo('ui'); else this.view.undo.undo('ui'); return true; }
    if (!held || e.shiftKey) return false;
    if (key === 'x') { this.cut('ui'); return true; }
    if (key === 'd' && ranges.on) { this.copyDown(); return true; }
    if (key === 'y') { this.view.undo.redo('ui'); return this.view.undo.on; }
    return false;
  }

  private deleteRanges(): void {
    const { grid, view: { ranges } } = this;
    const both = (types: ['cellSelectionDeleteStart', 'rangeDeleteStart'] | ['cellSelectionDeleteEnd', 'rangeDeleteEnd']) => { for (const type of types) grid.emit(type, { source: 'deleteKey' }); };
    both(['cellSelectionDeleteStart', 'rangeDeleteStart']);
    grid.hold(() => { for (const r of ranges.list) this.empty(ranges.nodesIn(r), r.columns, 'rangeSvc'); });
    both(['cellSelectionDeleteEnd', 'rangeDeleteEnd']);
  }
}
