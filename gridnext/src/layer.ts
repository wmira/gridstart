/** What is HTML in the body of a grid: cells made by the page, the ring around the chosen cell, and the editor. It moves in the same frame as the canvas below it. */
import type { Frame } from './core';
import type { PaintColumn, Theme } from './paint';

export type Fill = (el: HTMLElement, value: any, key: string) => void;
/** Where things are: `x` of each column, and the width of the pinned ones. */
export interface Spot { x: number[]; pinned: number; top: number; width: number; body: number }
interface Cell { el: HTMLElement; column: number; key: string; value: any; seen: number }

const BOX = 'position:absolute;left:0;top:0;box-sizing:border-box;';

export class Layer {
  /** Stays in view inside of what scrolls. */
  readonly root = document.createElement('div');
  readonly ring = document.createElement('div');
  /** The pinned part, and the part that scrolls sideways. */
  private readonly parts = [document.createElement('div'), document.createElement('div')];
  private readonly cells = new Map<string, Cell>();
  private readonly spare = new Map<number, HTMLElement[]>();
  private round = 0;

  constructor(private readonly theme: Theme, private readonly columns: PaintColumn[], private readonly fills: (Fill | undefined)[]) {
    this.root.style.cssText = 'position:sticky;left:0;top:0;overflow:hidden;pointer-events:none';
    for (const part of this.parts) {
      part.style.cssText = `${BOX}overflow:hidden;height:100%;font:${theme.font};color:${theme.text}`;
      this.root.append(part);
    }
    this.ring.style.cssText = `${BOX}display:none;z-index:1;border:2px solid ${theme.focus}`;
    this.parts[0].append(this.ring);
  }

  adopt(el: HTMLElement, column: number): void { this.parts[this.columns[column].pinned ? 0 : 1].append(el); }

  /** Puts something over a cell. */
  place(el: HTMLElement, column: number, line: number, spot: Spot): void {
    const { pinned, width } = this.columns[column], part = this.parts[pinned ? 0 : 1];
    // moving it would take the focus from an editor
    if (el.parentNode !== part) part.append(el);
    el.style.transform = `translate(${spot.x[column] - (pinned ? 0 : spot.pinned)}px,${line * this.theme.rowHeight - spot.top}px)`;
    const w = `${width}px`, h = `${this.theme.rowHeight}px`;
    if (el.style.width !== w) el.style.width = w;
    if (el.style.height !== h) el.style.height = h;
  }

  update(frame: Frame, spot: Spot): void {
    const { rowHeight } = this.theme;
    const split = [[0, Math.min(spot.pinned, spot.width)], [spot.pinned, Math.max(0, spot.width - spot.pinned)]];
    this.parts.forEach((part, i) => { part.style.left = `${split[i][0]}px`; part.style.width = `${split[i][1]}px`; });
    const round = ++this.round, from = Math.floor(spot.top / rowHeight), to = Math.ceil((spot.top + spot.body) / rowHeight);
    const missing: { column: number; line: number; id: string; key: string; value: any }[] = [];
    frame.columns.forEach((c, k) => {
      const column = this.columns[c];
      if (!this.fills[c] || spot.x[c] >= spot.width || (!column.pinned && spot.x[c] + column.width <= spot.pinned)) return;
      for (let line = Math.max(from, frame.first); line < to && line < frame.first + frame.lines.length; line++) {
        const i = line - frame.first, key = frame.keys[i];
        if (key === null) continue;
        const number = frame.numbers[i * frame.columns.length + k], value = frame.texts[c] ? frame.texts[c][i] : number === number ? number : null;
        const id = `${c}|${key}`, cell = this.cells.get(id);
        if (cell === undefined) { missing.push({ column: c, line, id, key, value }); continue; }
        cell.seen = round;
        if (cell.value !== value) this.fills[c]!(cell.el, (cell.value = value), key);
        this.place(cell.el, c, line, spot);
      }
    });
    // elements of rows that left go to those that came, unless someone is busy in one
    for (const [id, cell] of this.cells) {
      if (cell.seen === round) continue;
      if (cell.el.contains(document.activeElement)) { cell.el.style.transform = 'translate(-9999px,0)'; continue; }
      this.cells.delete(id);
      const spare = this.spare.get(cell.column);
      if (spare) spare.push(cell.el); else this.spare.set(cell.column, [cell.el]);
    }
    for (const { column, line, id, key, value } of missing) {
      const el = this.spare.get(column)?.pop() ?? this.make(column);
      this.fills[column]!(el, value, key);
      this.cells.set(id, { el, column, key, value, seen: round });
      this.place(el, column, line, spot);
    }
    for (const spare of this.spare.values()) for (const el of spare) if (el.style.transform !== 'translate(-9999px, 0px)') el.style.transform = 'translate(-9999px,0px)';
  }
  private make(column: number): HTMLElement {
    const el = document.createElement('div');
    el.style.cssText = `${BOX}display:flex;align-items:center;overflow:hidden;white-space:nowrap;pointer-events:auto;padding:0 ${this.theme.padding}px 1px;justify-content:${this.columns[column].right ? 'flex-end' : 'flex-start'}`;
    return el;
  }
  /** The element of a cell that the page made. */
  cell(column: number, key: string): HTMLElement | undefined { return this.cells.get(`${column}|${key}`)?.el; }
}
