/** What is HTML in the body of a grid: cells made by the page, details, marks around cells, and the editor. It moves in the same frame as the canvas below it. */
import { isDetail } from '../../src/engine';
import type { Columns, Side, Spot } from './columns';
import type { Frame } from './core';
import { valueOf } from './paint';
import type { Theme } from './theme';

export type Fill = (el: HTMLElement, value: any, key: string) => void;
/** Where things are: which pixel of the lines is at the top, and how high the body is. */
export interface Place { spot: Spot; top: number; body: number }
interface Cell { el: HTMLElement; column: number; key: string; value: any; seen: number }
/** A block of cells from one line and place among the shown columns to others. */
export interface Block { from: number; to: number; left: number; right: number }

export const make = (css: string, tag = 'div'): HTMLElement => { const el = document.createElement(tag); el.className = css; return el; };
const AWAY = 'translate(-9999px, 0px)';
const away = (el: HTMLElement) => { if (el.style.transform !== AWAY) el.style.transform = AWAY; };

export class Layer {
  /** Stays in view inside of what scrolls. */
  readonly root = make('gn-layer');
  readonly ring = make('gn-ring');
  readonly handle = make('gn-handle');
  private readonly hover = make('gn-hover');
  readonly drop = make('gn-drop');
  /** The part that scrolls sideways, and those on the left and the right. */
  private readonly parts = [make('gn-part'), make('gn-part'), make('gn-part')];
  private readonly cells = new Map<string, Cell>();
  private readonly spare = new Map<number, HTMLElement[]>();
  private readonly boxes: HTMLElement[] = [];
  private readonly details = new Map<string, { el: HTMLElement; end: (() => void) | void }>();
  private round = 0;
  /** Rows with their details open. A frame may still have others. */
  opened = new Set<string>();
  /** The line under the pointer, or -1. */
  hovered = -1;

  constructor(private theme: Theme, private readonly columns: Columns, private readonly fills: Map<number, Fill>, private readonly fillDetail: ((el: HTMLElement, key: string) => (() => void) | void) | null) {
    this.root.append(this.hover, ...this.parts, this.drop);
    this.parts[0].append(this.ring, this.handle);
    for (const el of [this.ring, this.handle, this.drop, this.hover]) el.hidden = true;
    this.hover.style.position = this.drop.style.position = 'absolute';
  }
  dress(theme: Theme): void { this.theme = theme; }

  private part(side: Side): HTMLElement { return this.parts[side === null ? 0 : side === 'left' ? 1 : 2]; }
  private start(side: Side, spot: Spot): number { return side === null ? spot.left : side === 'left' ? 0 : spot.right; }
  adopt(el: HTMLElement, column: number): void { this.part(this.columns.at(column).side).append(el); }

  /** Puts something over a cell. */
  put(el: HTMLElement, column: number, line: number, { spot, top }: Place): void {
    const { side, width } = this.columns.at(column), part = this.part(side);
    // moving it would take the focus from an editor
    if (el.parentNode !== part) part.append(el);
    this.box(el, spot.x[column] - this.start(side, spot), line * this.theme.rowHeight - top, width, this.theme.rowHeight);
  }
  private box(el: HTMLElement, x: number, y: number, w: number, h: number): void {
    el.style.transform = `translate(${x}px,${y}px)`;
    if (el.style.width !== `${w}px`) el.style.width = `${w}px`;
    if (el.style.height !== `${h}px`) el.style.height = `${h}px`;
  }

  /** Draws boxes around blocks of cells, each in as many pieces as there are sides it is on. */
  blocks(list: (Block & { css: string })[], { spot, top, body }: Place): void {
    const { rowHeight } = this.theme, { shown } = this.columns;
    let n = 0;
    for (const b of list) for (const side of [null, 'left', 'right'] as const) {
      const some = shown.slice(b.left, b.right + 1).filter((c) => this.columns.at(c).side === side);
      if (some.length === 0) continue;
      const el = this.boxes[n] ??= make(''), first = some[0], last = some[some.length - 1], x0 = this.start(side, spot);
      n++;
      if (el.className !== b.css) el.className = b.css;
      if (el.parentNode !== this.part(side)) this.part(side).append(el);
      // a box a million lines high is only as high as what can be seen of it
      const y = Math.max(-10, b.from * rowHeight - top), end = Math.min(body + 10, (b.to + 1) * rowHeight - top);
      el.hidden = end <= y;
      this.box(el, spot.x[first] - x0, y - 0.5, spot.x[last] + this.columns.at(last).width - spot.x[first], Math.max(0, end - y));
    }
    for (; n < this.boxes.length; n++) this.boxes[n].hidden = true;
  }

  update(frame: Frame, place: Place): void {
    const { rowHeight } = this.theme, { spot, top, body } = place;
    const split = [[spot.left, Math.max(0, spot.right - spot.left)], [0, spot.left], [spot.right, spot.width - spot.right]];
    this.parts.forEach((part, i) => { part.style.left = `${split[i][0]}px`; part.style.width = `${split[i][1]}px`; });
    const round = ++this.round, from = Math.floor(top / rowHeight), to = Math.ceil((top + body) / rowHeight), first = Math.max(from, frame.first), last = Math.min(to, frame.first + frame.lines.length);
    this.hover.hidden = this.hovered < first || this.hovered >= last || isDetail(frame.lines[this.hovered - frame.first]);
    if (!this.hover.hidden) this.box(this.hover, 0, this.hovered * rowHeight - top, spot.width, rowHeight - 1);
    const missing: { column: number; line: number; id: string; key: string; value: any }[] = [];
    if (this.fills.size > 0) for (const c of this.columns.inView(spot)) {
      const k = this.fills.has(c) ? frame.columns.indexOf(c) : -1, bool = this.columns.at(c).kind === 'bool';
      if (k < 0) continue;
      for (let line = first; line < last; line++) {
        const i = line - frame.first, key = frame.keys[i];
        if (key === null || isDetail(frame.lines[i]) || (frame.groups[i] && !frame.groups[i].leaf)) continue;
        const value = valueOf(frame, i, c, k, bool), id = `${c}|${key}`, cell = this.cells.get(id);
        if (cell === undefined) { missing.push({ column: c, line, id, key, value }); continue; }
        cell.seen = round;
        if (cell.value !== value) this.fills.get(c)!(cell.el, (cell.value = value), key);
        this.put(cell.el, c, line, place);
      }
    }
    // elements of rows that left go to those that came, unless someone is busy in one
    for (const [id, cell] of this.cells) {
      if (cell.seen === round) continue;
      if (cell.el.contains(document.activeElement)) { away(cell.el); continue; }
      this.cells.delete(id);
      const spare = this.spare.get(cell.column);
      if (spare) spare.push(cell.el); else this.spare.set(cell.column, [cell.el]);
    }
    for (const { column, line, id, key, value } of missing) {
      const el = this.spare.get(column)?.pop() ?? make(`gn-cell${this.columns.at(column).end ? ' gn-end' : ''}`);
      this.fills.get(column)!(el, value, key);
      this.cells.set(id, { el, column, key, value, seen: round });
      this.put(el, column, line, place);
    }
    for (const spare of this.spare.values()) for (const el of spare) away(el);
    this.showDetails(frame, place);
  }
  private showDetails(frame: Frame, { spot, top }: Place): void {
    if (this.fillDetail === null) return;
    const seen = new Set<string>();
    for (let i = 0; i < frame.lines.length; i++) {
      const id = frame.lines[i], key = frame.keys[i];
      if (!isDetail(id) || key === null || seen.has(key) || !this.opened.has(key)) continue;
      let n = 1;
      while (frame.lines[i + n] === id) n++;
      // cut off at the start or the end of the frame, its height is what it was
      const cut = i === 0 || i + n === frame.lines.length, at = this.details.get(key);
      seen.add(key);
      if (cut && !at) { seen.delete(key); i += n - 1; continue; }
      const d = at ?? { el: make('gn-detail'), end: undefined as (() => void) | void };
      const h = cut ? parseFloat(d.el.style.height) : n * this.theme.rowHeight, start = i === 0 ? (i + n) * this.theme.rowHeight - h : i * this.theme.rowHeight;
      this.box(d.el, 0, frame.first * this.theme.rowHeight + start - top, spot.width, h);
      if (!at) { this.details.set(key, d); this.root.append(d.el); d.end = this.fillDetail(d.el, key); }
      i += n - 1;
    }
    for (const [key, d] of this.details) if (!seen.has(key)) away(d.el);
  }
  /** Ends the details of a row, or of all. */
  close(key?: string): void { for (const [k, d] of this.details) if (key === undefined || k === key) { d.end?.(); d.el.remove(); this.details.delete(k); } }
  /** Has cells filled again, whatever they show. */
  refill(): void { for (const cell of this.cells.values()) this.fills.get(cell.column)?.(cell.el, cell.value, cell.key); }
  /** The element of a cell that the page made. */
  cell(column: number, key: string): HTMLElement | undefined { return this.cells.get(`${column}|${key}`)?.el; }
  detail(key: string): HTMLElement | undefined { return this.details.get(key)?.el; }
}
