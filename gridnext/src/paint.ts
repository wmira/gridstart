/** Draws a frame on a canvas. Only what is not there yet is drawn: scrolling moves what is, and other cells are compared by value. */
import type { Frame } from './core';

export interface Theme {
  font: string; headFont: string; rowHeight: number; headHeight: number; padding: number;
  back: string; text: string; line: string; head: string; headText: string; group: string; focus: string;
}
export const LIGHT: Theme = {
  font: '13px system-ui, sans-serif', headFont: '600 13px system-ui, sans-serif', rowHeight: 28, headHeight: 34, padding: 10,
  back: '#ffffff', text: '#1d2329', line: '#e6e9ec', head: '#f3f5f7', headText: '#1d2329', group: '#f8f9fb', focus: '#1f6feb',
};

export interface PaintColumn {
  title: string; width: number; pinned: boolean; right: boolean;
  format(value: any): string;
  /** The color of a value's text, or nothing for the usual one. */
  color?(value: any): string | undefined;
  /** The page shows its values itself. */
  html?: boolean;
}
export interface Scene {
  frame: Frame | null;
  top: number; left: number; width: number; height: number;
  /** Pixels of the canvas to one of the page. */
  scale: number;
  sort: string[]; names: string[];
}
type Pen = Pick<CanvasRenderingContext2D, 'save' | 'restore' | 'beginPath' | 'rect' | 'clip' | 'fillRect' | 'fillText' | 'measureText' | 'drawImage' | 'setTransform'>
  & { font: string; fillStyle: any; textAlign: any; textBaseline: any; readonly canvas: any };

/** Where columns are: the pinned ones first, the others moved by `left`. */
export function placeColumns(columns: PaintColumn[], left: number): { x: number[]; pinned: number; all: number } {
  const x: number[] = [];
  let pinned = 0;
  columns.forEach((c, i) => { if (c.pinned) { x[i] = pinned; pinned += c.width; } });
  let at = pinned;
  columns.forEach((c, i) => { if (!c.pinned) { x[i] = at - left; at += c.width; } });
  return { x, pinned, all: at };
}

/** What a line has on the canvas: null for a line that is there but whose values are not. */
type Drawn = { group: string | null; values: any[] } | null;

export class Painter {
  private drawn = new Map<number, Drawn>();
  private was: { top: number; left: number; width: number; height: number; scale: number; head: string } | null = null;
  private wide = 0;
  /** Cells drawn, and lines without values, the last time. */
  cells = 0;
  blank = 0;

  constructor(private readonly pen: Pen, private readonly theme: Theme, private readonly columns: PaintColumn[]) {}

  /** Draws all of it the next time. */
  forget(): void { this.was = null; }

  draw(scene: Scene): void {
    const { pen, theme, columns } = this, { frame, top, left, width, height, scale } = scene;
    const { rowHeight, headHeight } = theme, body = height - headHeight;
    const { x, pinned } = placeColumns(columns, left);
    const head = `${scene.sort}|${left}|${width}`;
    this.cells = this.blank = 0;
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    pen.textBaseline = 'middle';
    const was = this.was;
    if (was === null || was.left !== left || was.width !== width || was.height !== height || was.scale !== scale) this.drawn.clear();
    else if (was.top !== top) this.shift(was.top - top, width, body, was.top, scale);
    if (was === null || was.head !== head) this.header(scene, x, pinned);
    this.was = { top, left, width, height, scale, head };

    const from = Math.floor(top / rowHeight), to = Math.ceil((top + body) / rowHeight);
    for (const line of this.drawn.keys()) if (line < from || line >= to) this.drawn.delete(line);
    if (frame === null) return;
    pen.font = theme.font;
    if (this.wide === 0) this.wide = pen.measureText('W').width;
    const slot = new Map(frame.columns.map((c, k) => [c, k]));
    const shown = columns.map((_, i) => i).filter((i) => (columns[i].pinned ? x[i] < width : x[i] + columns[i].width > pinned && x[i] < width));

    // what each line should have, and which of its cells have something else
    const todo: { y: number; group: string | null; indent: number; fresh: boolean; cells: number[]; values: any[] }[] = [];
    for (let line = from; line < to; line++) {
      const i = line - frame.first, y = headHeight + line * rowHeight - top, old = this.drawn.get(line);
      const there = i >= 0 && i < frame.lines.length;
      if (!there) {
        if (line < frame.total) this.blank++;
        if (old === null) continue;
        this.drawn.set(line, null);
        todo.push({ y, group: null, indent: 0, fresh: true, cells: [], values: [] });
        continue;
      }
      const g = frame.groups[i], group = g ? `${g.open ? '▾' : '▸'}  ${g.key || '(none)'}  (${g.size.toLocaleString('en')})` : null;
      const values: any[] = [], cells: number[] = [];
      const fresh = old == null || (old.group === null) !== (group === null);
      for (const c of shown) {
        const k = slot.get(c);
        const text = frame.texts[c];
        // a column that is not in the frame has nothing to show yet
        const v = k === undefined ? undefined : text ? text[i] : frame.numbers[i * frame.columns.length + k];
        values[c] = v;
        if (fresh ? v !== undefined && v !== null && v === v : !Object.is(v, old.values[c])) cells.push(c);
      }
      if (group !== null && (fresh || old.group !== group) && !cells.includes(shown[0])) cells.push(shown[0]);
      if (!fresh && cells.length === 0) continue;
      this.drawn.set(line, { group, values });
      todo.push({ y, group, indent: g ? g.level * 16 : 0, fresh, cells, values });
    }
    if (todo.length === 0) return;

    for (const pinnedOnes of [false, true]) {
      const x0 = pinnedOnes ? 0 : pinned, x1 = pinnedOnes ? Math.min(pinned, width) : width;
      if (x1 <= x0) continue;
      pen.save();
      pen.beginPath();
      pen.rect(x0, headHeight, x1 - x0, body);
      pen.clip();
      for (const t of todo) if (t.fresh) {
        pen.fillStyle = t.group === null ? theme.back : theme.group;
        pen.fillRect(x0, t.y, x1 - x0, rowHeight);
        if (t.values.length > 0) { pen.fillStyle = theme.line; pen.fillRect(x0, t.y + rowHeight - 1, x1 - x0, 1); }
      }
      for (const t of todo) for (const c of t.cells) {
        const column = columns[c];
        if (column.pinned !== pinnedOnes) continue;
        if (!t.fresh) {
          pen.fillStyle = t.group === null ? theme.back : theme.group;
          pen.fillRect(x[c], t.y, column.width, rowHeight - 1);
        }
        const v = t.values[c], label = t.group !== null && c === shown[0];
        if (!label && (column.html || v === undefined || v === null || v !== v)) continue;
        this.cells++;
        pen.fillStyle = (!label && column.color?.(v)) || theme.text;
        this.write(label ? t.group! : column.format(v), x[c] + (label ? t.indent : 0), t.y + rowHeight / 2, column.width - (label ? t.indent : 0), column.right && !label);
      }
      pen.restore();
    }
  }

  /** Moves the body by whole pixels of the canvas. Lines that were cut off are drawn again. */
  private shift(by: number, width: number, body: number, oldTop: number, scale: number): void {
    const { pen, theme: { headHeight, rowHeight } } = this;
    if (Math.abs(by) >= body) { this.drawn.clear(); return; }
    for (const line of this.drawn.keys()) {
      const y = line * rowHeight - oldTop;
      if (y < 0 || y + rowHeight > body) this.drawn.delete(line);
    }
    const y0 = headHeight + Math.max(0, -by), h = body - Math.abs(by);
    pen.drawImage(pen.canvas, 0, y0 * scale, width * scale, h * scale, 0, y0 + by, width, h);
  }

  private write(text: string, x: number, y: number, width: number, right: boolean): void {
    const { pen, theme: { padding } } = this, room = width - 2 * padding;
    if (text.length * this.wide > room) {
      let n = text.length;
      for (let w = pen.measureText(text).width; w > room && n > 1; w = pen.measureText(`${text.slice(0, n)}…`).width) n = Math.min(n - 1, Math.floor((n * room) / w));
      if (n < text.length) text = `${text.slice(0, n)}…`;
    }
    const align = right ? 'right' : 'left';
    if (pen.textAlign !== align) pen.textAlign = align;
    pen.fillText(text, right ? x + width - padding : x + padding, y);
  }

  private header(scene: Scene, x: number[], pinned: number): void {
    const { pen, theme, columns } = this, { width } = scene, { headHeight } = theme;
    pen.font = theme.headFont;
    if (this.wide === 0) { pen.font = theme.font; this.wide = pen.measureText('W').width; pen.font = theme.headFont; }
    for (const pinnedOnes of [false, true]) {
      const x0 = pinnedOnes ? 0 : pinned, x1 = pinnedOnes ? Math.min(pinned, width) : width;
      if (x1 <= x0) continue;
      pen.save();
      pen.beginPath();
      pen.rect(x0, 0, x1 - x0, headHeight);
      pen.clip();
      pen.fillStyle = theme.head;
      pen.fillRect(x0, 0, x1 - x0, headHeight);
      pen.fillStyle = theme.line;
      pen.fillRect(x0, headHeight - 1, x1 - x0, 1);
      pen.fillStyle = theme.headText;
      columns.forEach((c, i) => {
        if (c.pinned !== pinnedOnes || x[i] >= width || x[i] + c.width <= 0) return;
        const name = scene.names[i], mark = scene.sort.includes(name) ? ' ↑' : scene.sort.includes(`-${name}`) ? ' ↓' : '';
        this.write(c.title + mark, x[i], headHeight / 2, c.width, c.right);
      });
      pen.restore();
    }
  }
}
