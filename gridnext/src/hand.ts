/** The chosen cell, the keys that move it, and the editor in it. */
import type { Frame } from './core';
import type { Layer, Spot } from './layer';
import type { PaintColumn, Theme } from './paint';
import type { Ask } from './worker';

export interface EditRule {
  editable: boolean; number: boolean;
  parse?(text: string): any;
  choices?: string[];
}
export interface Surroundings {
  readonly scroller: HTMLElement; readonly layer: Layer; readonly theme: Theme;
  readonly columns: PaintColumn[]; readonly rules: EditRule[];
  frame(): Frame | null;
  /** Says how many messages there were with this one. */
  ask(m: Ask): number;
  reveal(line: number, column: number): void;
  toggle(line: number): void;
  plan(): void;
  /** The user gave a cell another value. */
  write(key: string, column: number, value: any, old: any): void;
}
interface Editor { el: HTMLInputElement | HTMLSelectElement; key: string; column: number; old: any }

export class Hand {
  private at = -1;
  private column = 0;
  /** Which message the place above goes by: frames made before it know nothing of it. */
  private since = 0;
  private editor: Editor | null = null;
  /** Columns from left to right. */
  private readonly turn: number[];

  constructor(private readonly s: Surroundings) {
    const { scroller, columns } = s;
    const all = columns.map((_, i) => i);
    this.turn = [...all.filter((i) => columns[i].pinned), ...all.filter((i) => !columns[i].pinned)];
    scroller.tabIndex = 0;
    scroller.style.outline = 'none';
    scroller.addEventListener('keydown', (e) => this.key(e));
  }

  get cell(): { line: number; column: number } | null { return this.at < 0 ? null : { line: this.at, column: this.column }; }
  get editing(): boolean { return this.editor !== null; }
  owns(target: EventTarget | null): boolean { return this.editor?.el === target; }

  choose(line: number, column: number): void {
    const frame = this.s.frame();
    if (frame === null || frame.total === 0) return;
    line = Math.max(0, Math.min(line, frame.total - 1));
    this.column = column;
    const id = frame.lines[line - frame.first];
    // what the user sees there, which may be somewhere else by now
    this.since = this.s.ask({ do: 'choose', what: id === undefined ? { at: line } : { line: id } });
    this.at = line;
    this.s.reveal(line, column);
    this.s.plan();
  }

  /** After a frame: `asked` is how many messages it knows of. */
  follow(frame: Frame, asked: number, spot: Spot): void {
    if (this.since > 0 && asked >= this.since) this.at = frame.chosen;
    const { layer } = this.s, shown = this.at >= 0 && this.at < frame.total;
    layer.ring.style.display = shown && this.editor === null ? 'block' : 'none';
    if (!shown) return;
    if (this.editor) layer.place(this.editor.el, this.editor.column, this.at, spot);
    else layer.place(layer.ring, this.column, this.at, spot);
  }

  private value(column: number): { key: string; value: any } | null {
    const frame = this.s.frame();
    const i = frame ? this.at - frame.first : -1, key = frame?.keys[i];
    if (!frame || key == null) return null;
    const k = frame.columns.indexOf(column);
    if (k < 0) return null;
    const n = frame.numbers[i * frame.columns.length + k];
    return { key, value: frame.texts[column] ? frame.texts[column][i] : n === n ? n : null };
  }

  private key(e: KeyboardEvent): void {
    const { scroller, columns, layer, theme } = this.s, frame = this.s.frame();
    if (this.owns(e.target)) return;
    if (e.target !== scroller) {
      if (e.key === 'Escape') scroller.focus({ preventScroll: true });
      return;
    }
    if (frame === null || e.altKey) return;
    const far = e.ctrlKey || e.metaKey, page = Math.max(1, Math.floor(scroller.clientHeight / theme.rowHeight) - 1);
    const at = Math.max(0, this.at), i = this.turn.indexOf(this.column), side = (to: number) => this.turn[Math.max(0, Math.min(to, this.turn.length - 1))];
    const moves: Record<string, [number, number]> = {
      ArrowDown: [far ? frame.total - 1 : at + 1, this.column], ArrowUp: [far ? 0 : at - 1, this.column],
      ArrowRight: [at, side(far ? Infinity : i + 1)], ArrowLeft: [at, side(far ? 0 : i - 1)],
      PageDown: [at + page, this.column], PageUp: [at - page, this.column],
      Home: [far ? 0 : at, side(0)], End: [far ? frame.total - 1 : at, side(Infinity)],
    };
    const move = moves[e.key];
    if (move) this.choose(this.at < 0 ? 0 : move[0], move[1]);
    else if (this.at < 0) return;
    else if (e.key === 'Enter' || e.key === 'F2') {
      const line = frame.lines[this.at - frame.first], here = this.value(this.column);
      if (line < 0) this.s.toggle(line);
      else if (here && columns[this.column].html && !this.s.rules[this.column].editable) layer.cell(this.column, here.key)?.querySelector<HTMLElement>('button,a[href],input,select,textarea,[tabindex]')?.focus({ preventScroll: true });
      else if (!this.edit()) return;
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && this.s.rules[this.column].editable) {
      const here = this.value(this.column);
      if (here && here.value !== null) this.s.write(here.key, this.column, null, here.value);
    } else if (e.key.length !== 1 || far || !this.edit(e.key)) return;
    e.preventDefault();
  }

  /** Opens the editor in the chosen cell, with its value or with what was typed. */
  edit(typed?: string): boolean {
    this.finish(true);
    const { column } = this, rule = this.s.rules[column], here = this.value(column);
    if (!rule.editable || here === null) return false;
    this.s.reveal(this.at, column);
    const { theme, columns } = this.s, { key, value } = here;
    let el: Editor['el'];
    if (rule.choices) {
      el = document.createElement('select');
      const all = value === null || rule.choices.includes(String(value)) ? rule.choices : [String(value), ...rule.choices];
      for (const c of value === null ? ['', ...all] : all) el.add(new Option(c, c));
      el.value = (typed && all.find((c) => c.toLowerCase().startsWith(typed.toLowerCase()))) || String(value ?? '');
    } else {
      el = document.createElement('input');
      el.value = typed ?? String(value ?? '');
      if (rule.number) el.inputMode = 'decimal';
    }
    el.setAttribute('aria-label', columns[column].title);
    el.style.cssText = `position:absolute;left:0;top:0;box-sizing:border-box;z-index:2;margin:0;border:2px solid ${theme.focus};border-radius:0;outline:none;padding:0 ${theme.padding - 2}px;font:${theme.font};color:${theme.text};background:${theme.back};text-align:${columns[column].right ? 'right' : 'left'};pointer-events:auto`;
    this.editor = { el, key, column, old: value };
    el.addEventListener('keydown', (e: Event) => this.typed(e as KeyboardEvent));
    el.addEventListener('blur', () => { if (this.editor?.el === el) this.finish(true); });
    this.s.layer.ring.style.display = 'none';
    // it has to be somewhere to take the focus, and goes to its place before anything is drawn
    this.s.layer.adopt(el, column);
    el.focus({ preventScroll: true });
    if (el instanceof HTMLInputElement && typed === undefined) el.select();
    this.s.plan();
    return true;
  }
  private typed(e: KeyboardEvent): void {
    // what an input method makes of the keys is not finished yet
    if (e.isComposing) return;
    const at = this.at, { column } = this;
    if (e.key === 'Escape') this.finish(false);
    else if (e.key === 'Enter') { this.finish(true); this.choose(at + (e.shiftKey ? -1 : 1), column); }
    else if (e.key === 'Tab') {
      const to = this.turn[this.turn.indexOf(column) + (e.shiftKey ? -1 : 1)];
      this.finish(true);
      if (to !== undefined) this.choose(at, to);
    } else return;
    e.preventDefault();
    e.stopPropagation();
    this.s.scroller.focus({ preventScroll: true });
  }

  /** Closes the editor, and takes what is in it or not. */
  finish(take: boolean): void {
    const { editor } = this;
    if (editor === null) return;
    this.editor = null;
    const { el, column, key, old } = editor, rule = this.s.rules[column], text = el.value;
    el.remove();
    this.s.plan();
    if (!take) return;
    let value: any = text;
    if (rule.parse) value = rule.parse(text);
    else if (text.trim() === '') value = null;
    else if (rule.number) value = Number(text.replaceAll(',', ''));
    // what is no number leaves the cell as it was
    if (value === undefined || value !== value || value === old || (old !== null && !rule.number && String(old) === value)) return;
    this.s.write(key, column, value, old);
  }
}
