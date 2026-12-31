/** What the two ways to show a frame share, and the one that draws it on a canvas. Only what is not there yet is drawn: scrolling moves what is, and other cells are compared by value. */
import { isDetail } from '../../src/engine';
import type { Columns, Spot } from './columns';
import { NOBOX, STUB, type Frame, type GroupLine } from './core';
import type { Theme } from './theme';

export interface Scene {
  frame: Frame | null;
  top: number; spot: Spot; height: number;
  /** Pixels of the canvas to one of the page. */
  scale: number;
  /** Milliseconds, for what fades. */
  now: number;
}
/** How a whole line looks, going by what is in some of its columns. */
export interface LineLook { uses: number[]; back?(get: (column: number) => any): string | undefined; color?(get: (column: number) => any): string | undefined }
type Pen = Pick<CanvasRenderingContext2D, 'save' | 'restore' | 'beginPath' | 'rect' | 'clip' | 'fillRect' | 'fillText' | 'measureText' | 'drawImage' | 'setTransform'>
  & { font: string; fillStyle: any; textAlign: any; textBaseline: any; globalAlpha: number; readonly canvas: any };

/** What a value stands for on the canvas. */
export function valueOf(frame: Frame, i: number, c: number, slot: number, bool: boolean): any {
  const text = frame.texts[c];
  if (text) return text[i];
  const v = frame.numbers[i * frame.columns.length + slot];
  return v !== v ? null : bool ? v === 1 : v;
}
export const labelOf = (g: GroupLine): string => (g.foot ? `Total ${g.key}`.trimEnd() : g.key || '(none)');

/** What a line has on the canvas: null for a line that is there but whose values are not. */
interface Drawn { key: string | null; look: string; values: any[]; levels: number[] }
interface Todo { line: number; y: number; group: GroupLine | null; back: string; color: string; fresh: boolean; cells: number[]; values: any[]; levels: number[]; under: boolean; waits?: boolean }

export const STEPS = 6;
const FADE = 900, OPEN = '▾', SHUT = '▸';

/** What shows the lines of a frame, on a canvas or as elements. */
export abstract class Body {
  /** Changed cells, with when that was and which color they have. */
  protected readonly lit = new Map<string, { at: number; color: string }>();
  /** Cells drawn, and lines without values, the last time. */
  cells = 0;
  blank = 0;
  line: LineLook | null = null;
  /** Rows with their details open, when rows have some, and how far in the sign for these is. */
  details: { open: Set<string>; level: number } | null = null;
  /** Where a line is among all rows of the grid, from 1 on, as screen readers count them. */
  place = (line: number): number => line + 2;
  /** Draws cells as text that the page fills elsewhere. */
  flat = false;

  /** `group` and `marks` are the numbers of the columns with groups and with marks for selecting. */
  constructor(protected theme: Theme, protected readonly columns: Columns, protected readonly group: number, protected readonly marks: number, protected readonly grip = false) {}

  abstract draw(scene: Scene): void;
  /** Draws all of it the next time. */
  abstract forget(theme?: Theme): void;
  /** Whether something is still fading. */
  get fading(): boolean { for (const l of this.lit.values()) if (l.at !== Infinity) return true; return false; }
  /** Lights a cell up. */
  light(key: string, column: number, now: number, color = this.theme.flash): void { this.lit.set(`${column}|${key}`, { at: now, color }); }
  /** Ends that. It is lit for good with `now` as Infinity. */
  dim(key: string, column: number): void { this.lit.delete(`${column}|${key}`); }

  /** Forgets cells that are done with fading. */
  protected fade(now: number): void { for (const [id, { at }] of this.lit) if (now - at > FADE + 200) this.lit.delete(id); }
  /** How much of its color a cell has, of `STEPS`. */
  protected level(c: number, key: string | null, now: number): number {
    const lit = key === null || this.lit.size === 0 ? undefined : this.lit.get(`${c}|${key}`);
    return lit?.at === Infinity ? 2 : lit ? Math.max(0, STEPS - Math.floor(((now - lit.at) / FADE) * STEPS)) : 0;
  }
  /** What a cell is to show: a value, null for none, or undefined while it is not known. For groups it is how far in, the sign and the text. */
  protected shows(frame: Frame, i: number, c: number, slot: number | undefined, group: GroupLine | null, key: string | null): any {
    if (c === this.group) return group ? `${group.level}|${group.leaf ? '' : group.foot ? '' : group.open ? OPEN : SHUT}|${labelOf(group)}${group.leaf || group.foot || group.size === 0 ? '' : `  (${group.size.toLocaleString('en')})`}` : this.details && key !== null ? `${this.details.level}|${this.details.open.has(key) ? OPEN : SHUT}|` : null;
    if (c === this.marks) return group?.foot ? null : frame.picked ? (frame.picked[i] === NOBOX ? null : frame.picked[i]) : this.grip ? -1 : null;
    // a column that is not in the frame has nothing to show yet
    return slot === undefined ? undefined : valueOf(frame, i, c, slot, this.columns.at(c).kind === 'bool');
  }
  /** Lights a cell up when its row had another value before. */
  protected changed(c: number, key: string, v: any, was: any, now: number): void {
    const { theme } = this;
    if (v !== undefined && was !== undefined && !Object.is(v, was)) this.light(key, c, now, typeof v === 'number' && typeof was === 'number' ? (v > was ? theme.up : theme.down) : theme.flash);
  }
  protected lookOf(frame: Frame, i: number, line: number): { back: string; color: string } {
    const { theme } = this, look = this.line, plain = frame.groups[i] && !frame.groups[i].leaf ? theme.group : line % 2 === 1 ? theme.odd : theme.back;
    if (frame.picked?.[i] === 1) return { back: theme.picked, color: theme.text };
    if (look === null || frame.lines[i] < 0) return { back: plain, color: theme.text };
    const get = (c: number) => { const k = frame.columns.indexOf(c); return k < 0 ? null : valueOf(frame, i, c, k, this.columns.at(c).kind === 'bool'); };
    return { back: look.back?.(get) ?? plain, color: look.color?.(get) ?? theme.text };
  }
}

export class Painter extends Body {
  private drawn = new Map<number, Drawn | null>();
  private was: { top: number; left: number; width: number; height: number; scale: number; shape: string } | null = null;
  private wide = 0;

  constructor(private readonly pen: Pen, theme: Theme, columns: Columns, group: number, marks: number, grip = false) { super(theme, columns, group, marks, grip); }
  forget(theme = this.theme): void { this.was = null; this.wide = 0; this.theme = theme; }

  draw(scene: Scene): void {
    const { pen, columns, theme } = this, { frame, top, spot, height, scale, now } = scene;
    const { rowHeight } = theme, { width, left0: left } = spot;
    this.cells = this.blank = 0;
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    pen.textBaseline = 'middle';
    const was = this.was, shown = columns.inView(spot), shape = `${spot.left},${spot.right},${shown.map((c) => `${c}:${spot.x[c] + (columns.at(c).side === null ? left : 0)}:${columns.at(c).width}`)}`;
    if (was === null || was.left !== left || was.width !== width || was.height !== height || was.scale !== scale || was.shape !== shape) {
      this.drawn.clear();
      pen.fillStyle = theme.back;
      pen.fillRect(0, 0, width, height);
    } else if (was.top !== top) this.shift(was.top - top, width, height, was.top, scale);
    this.was = { top, left, width, height, scale, shape };

    const from = Math.floor(top / rowHeight), to = Math.ceil((top + height) / rowHeight);
    for (const line of this.drawn.keys()) if (line < from || line >= to) this.drawn.delete(line);
    if (frame === null) return;
    pen.font = theme.font;
    if (this.wide === 0) this.wide = pen.measureText('W').width;
    this.fade(now);
    const slot = new Map(frame.columns.map((c, k) => [c, k])), flashing = shown.some((c) => columns.at(c).flash);
    const before = new Map<string, Drawn>();
    if (flashing) for (const d of this.drawn.values()) if (d && d.key !== null) before.set(d.key, d);

    // what each line should have, and which of its cells have something else
    const todo: Todo[] = [];
    for (let line = from; line < to; line++) {
      const i = line - frame.first, y = line * rowHeight - top, old = this.drawn.get(line);
      if (i < 0 || i >= frame.lines.length) {
        if (line < frame.total) this.blank++;
        if (old === null) continue;
        this.drawn.set(line, null);
        todo.push({ line, y, group: null, back: theme.back, color: '', fresh: true, cells: [], values: [], levels: [], under: false });
        continue;
      }
      const detail = isDetail(frame.lines[i]), waits = !detail && frame.lines[i] >= STUB, group = frame.groups[i] ?? null, key = detail ? null : frame.keys[i];
      const { back, color } = detail ? { back: theme.back, color: '' } : this.lookOf(frame, i, line), look = `${back}|${color}|${detail ? 'd' : group ? 'g' : waits ? 'w' : 'r'}`;
      const values: any[] = [], cells: number[] = [], levels: number[] = [], fresh = old == null || old.look !== look, was = key === null ? undefined : before.get(key);
      if (!detail) for (const c of shown) {
        const v = this.shows(frame, i, c, slot.get(c), group, key);
        values[c] = v;
        if (was !== undefined && columns.at(c).flash) this.changed(c, key!, v, was.values[c], now);
        const level = this.level(c, key, now);
        levels[c] = level;
        if (fresh ? v !== undefined && v !== null || level > 0 : !Object.is(v, old!.values[c]) || level !== (old!.levels[c] ?? 0)) cells.push(c);
      }
      if (!fresh && cells.length === 0) { old!.key = key; continue; }
      this.drawn.set(line, { key, look, values, levels });
      todo.push({ line, y, group, back, color, fresh, cells, values, levels, under: !detail || i + 1 >= frame.lines.length || frame.lines[i + 1] !== frame.lines[i], waits });
    }
    if (todo.length === 0) return;

    for (const side of [null, 'left', 'right'] as const) {
      const x0 = side === null ? spot.left : side === 'left' ? 0 : spot.right, x1 = side === null ? spot.right : side === 'left' ? spot.left : width;
      if (x1 <= x0) continue;
      pen.save();
      pen.beginPath();
      pen.rect(x0, 0, x1 - x0, height);
      pen.clip();
      for (const t of todo) if (t.fresh) {
        pen.fillStyle = t.back;
        pen.fillRect(x0, t.y, x1 - x0, rowHeight);
        if (t.under) { pen.fillStyle = theme.line; pen.fillRect(x0, t.y + rowHeight - 1, x1 - x0, 1); }
      }
      // a bar where a value will be
      for (const t of todo) if (t.waits && t.fresh) for (const c of shown) if (c !== this.marks && columns.at(c).side === side) { pen.fillStyle = theme.line; pen.fillRect(spot.x[c] + theme.padding, t.y + rowHeight / 2 - 4, Math.max(0, columns.at(c).width * 0.6 - theme.padding), 8); }
      for (const t of todo) for (const c of t.cells) if (columns.at(c).side === side) this.cell(t, c, spot.x[c], frame);
      if (side !== null && x1 - x0 < width) { pen.fillStyle = theme.line; for (const t of todo) pen.fillRect(side === 'left' ? x1 - 1 : x0, t.y, 1, rowHeight); }
      pen.restore();
    }
  }

  private cell(t: Todo, c: number, x: number, frame: Frame): void {
    const { pen, theme } = this, { rowHeight, padding } = theme, column = this.columns.at(c), v = t.values[c], level = t.levels[c] ?? 0, there = v !== undefined && v !== null;
    const plain = c !== this.group && c !== this.marks, back = plain && there && t.group === null ? column.back?.(v) : undefined;
    if (!t.fresh || back !== undefined) { pen.fillStyle = back ?? t.back; pen.fillRect(x, t.y, column.width, rowHeight - 1); }
    if (level > 0) {
      const lit = this.lit.get(`${c}|${frame.keys[t.line - frame.first]}`);
      if (lit) { pen.globalAlpha = level / STEPS; pen.fillStyle = lit.color; pen.fillRect(x, t.y, column.width, rowHeight - 1); pen.globalAlpha = 1; }
    }
    // the page fills those of rows, which the last ones in a tree are too
    if (!there || (column.html && !this.flat && (t.group === null || (t.group.leaf && frame.keys[t.line - frame.first] !== null)))) return;
    this.cells++;
    const mid = t.y + rowHeight / 2;
    if (c === this.marks) {
      if (this.grip) { pen.fillStyle = theme.faint; this.write('⠿', x - padding + 4, mid, 24, false); }
      if (v >= 0) this.box(x + (this.grip ? 22 : Math.max(4, (column.width - 14) / 2)), Math.round(mid - 7), v);
      return;
    }
    if (c === this.group) {
      const [deep, sign, ...rest] = String(v).split('|'), at = x + Number(deep) * 16;
      pen.fillStyle = theme.text;
      if (sign !== '') this.write(sign, at, mid, 40, false);
      this.write(rest.join('|'), at + 16, mid, x + column.width - at - 16, false);
      return;
    }
    pen.fillStyle = (t.group === null || t.group.leaf ? column.color?.(v) : undefined) ?? t.color;
    if (column.box && typeof v === 'boolean') this.box(x + (column.width - 14) / 2, Math.round(mid - 7), Number(v));
    else if (column.count && t.group !== null && !t.group.leaf && typeof v === 'number') this.write(v.toLocaleString('en'), x, mid, column.width, column.end);
    else if (column.wrap) this.wrapped(column.format(v), x, t.y, column.width);
    else this.write(column.format(v), x, mid, column.width, column.end);
  }
  /** A box that is ticked, or half ticked with 2. */
  private box(x: number, y: number, v: number): void {
    const { pen, theme } = this;
    pen.fillStyle = v > 0 ? theme.focus : theme.faint;
    pen.fillRect(x, y, 14, 14);
    if (v === 0) { pen.fillStyle = theme.back; pen.fillRect(x + 1, y + 1, 12, 12); return; }
    pen.fillStyle = theme.back;
    if (v === 2) pen.fillRect(x + 3, y + 6, 8, 2); else this.write('✓', x + 1 - theme.padding, y + 7, 14 + 2 * theme.padding, false);
  }

  /** Moves everything by whole pixels of the canvas. Lines that were cut off are drawn again. */
  private shift(by: number, width: number, height: number, oldTop: number, scale: number): void {
    const { pen, theme: { rowHeight } } = this;
    if (Math.abs(by) >= height) { this.drawn.clear(); return; }
    for (const line of this.drawn.keys()) {
      const y = line * rowHeight - oldTop;
      if (y < 0 || y + rowHeight > height) this.drawn.delete(line);
    }
    const y0 = Math.max(0, -by), h = height - Math.abs(by);
    pen.drawImage(pen.canvas, 0, y0 * scale, width * scale, h * scale, 0, y0 + by, width, h);
  }

  /** As much of a text as fits, or all of it. */
  private fit(text: string, room: number): string {
    const { pen } = this;
    if (text.length * this.wide <= room) return text;
    let n = text.length;
    for (let w = pen.measureText(text).width; w > room && n > 1; w = pen.measureText(`${text.slice(0, n)}…`).width) n = Math.min(n - 1, Math.floor((n * room) / w));
    return n < text.length ? `${text.slice(0, n)}…` : text;
  }
  private write(text: string, x: number, y: number, width: number, end: boolean): void {
    const { pen, theme: { padding } } = this, align = end ? 'right' : 'left';
    text = this.fit(text, width - 2 * padding);
    if (pen.textAlign !== align) pen.textAlign = align;
    pen.fillText(text, end ? x + width - padding : x + padding, y);
  }
  /** A text on as many lines as there is room for. */
  private wrapped(text: string, x: number, y: number, width: number): void {
    const { pen, theme: { padding, rowHeight, font } } = this, room = width - 2 * padding, high = Math.round((Number(/([\d.]+)px/.exec(font)?.[1]) || 13) * 1.35), most = Math.max(1, Math.floor((rowHeight - 4) / high)), lines: string[] = [];
    let line = '';
    const words = text.split(/\s+/);
    for (let i = 0; i < words.length; i++) {
      const more = line === '' ? words[i] : `${line} ${words[i]}`;
      if (line === '' || more.length * this.wide <= room || pen.measureText(more).width <= room) { line = more; continue; }
      if (lines.length === most - 1) { line = [line, ...words.slice(i)].join(' '); break; }
      lines.push(line);
      line = words[i];
    }
    lines.push(line);
    lines.forEach((l, i) => this.write(l, x, y + (rowHeight - lines.length * high) / 2 + high * (i + 0.5), width, false));
  }
}
