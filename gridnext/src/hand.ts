/** The chosen cell and the ranges around it, the keys that move them, and the editor. */
import { isDetail } from '../../src/engine';
import type { Clip } from './clip';
import type { Columns } from './columns';
import type { Frame, GroupLine, Kind, Mark } from './core';
import { make, type Block, type Layer, type Place } from './layer';
import { valueOf } from './paint';
import type { Ask, Questions } from './serve';
import type { Theme } from './theme';

/** An editor of the page's own. It fills the element, and gives back a function that says what is in it. */
export type OwnEditor = (el: HTMLElement, value: any, close: (take: boolean) => void) => () => any;
export interface EditRule {
  editable: boolean; kind: Kind; long: boolean;
  parse?(text: string): any;
  choices?: string[] | ((key: string) => string[]);
  editor?: OwnEditor;
  /** Says what is wrong with a value, if anything is. */
  check?(value: any, key: string): string | undefined | void;
  /** How a new total goes to the rows of a group. */
  spread?: 'ratio' | 'even' | 'add' | 'set';
}
export interface Change { key: string; column: number; value: any; old: any }
export interface Desk {
  readonly scroller: HTMLElement; readonly layer: Layer; readonly columns: Columns;
  readonly group: number; readonly marks: number; readonly clip: Clip;
  theme(): Theme;
  rule(column: number): EditRule;
  /** What the page filled in a cell. */
  filled(column: number, key: string): HTMLElement | undefined;
  frame(): Frame | null; place(): Place | null;
  /** Says how many messages there were with this one. */
  ask(m: Ask): number;
  query<K extends keyof Questions>(what: K, ...of: Parameters<Questions[K]>): Promise<ReturnType<Questions[K]>>;
  reveal(line: number, column: number): void;
  plan(): void;
  /** The user gave cells other values. */
  write(changes: Change[]): void;
  up(column: number): void;
  menu(at: { x: number; y: number } | { under: Element }): void;
  detail(key: string): boolean;
  say(text: string): void;
  chosen(): void;
  readonly fills: boolean; readonly picks: boolean;
}
interface Editor { el: HTMLElement; read: () => any; raw: boolean; key: string | null; line: number; column: number; old: any }
/** From one column to another, as their numbers. The lines are kept by the core, two marks for each. */
interface Range { a: number; b: number }

export class Hand {
  /** Has the focus while somebody is in the grid, and is what they type in. Input methods need it to be there from the start. */
  readonly input = make('gn-edit gn-idle', 'input') as HTMLInputElement;
  ranges: Range[] = [];
  /** Two lines for each range: where it started, which for the last one is the chosen cell, and where it goes to. */
  private at: number[] = [];
  /** Which message these go by: frames made before it know nothing of them. */
  private since = 0;
  private editor: Editor | null = null;
  private seeking = false;
  /** While the focus has only just come here, as a timer. */
  private waking = 0;
  /** What dragging the handle would fill. */
  planned: Block | null = null;

  constructor(private readonly d: Desk) {
    const { input } = this;
    input.type = 'text';
    input.style.cssText = 'position:absolute;left:0;top:0';
    input.autocomplete = 'off';
    input.spellcheck = false;
    this.idle();
    d.layer.root.append(input);
    input.addEventListener('keydown', (e) => (this.editor ? this.typed(e) : this.key(e)));
    input.addEventListener('compositionstart', () => { if (!this.editor) this.begin(true); });
    input.addEventListener('input', (e) => { if (!this.editor && !(e as InputEvent).isComposing && !this.begin(true)) input.value = ''; });
    // screen readers first say where the focus is, and would leave out what came before that
    input.addEventListener('focus', () => { clearTimeout(this.waking); this.waking = window.setTimeout(() => { this.waking = 0; if (!this.editor && input.matches(':focus')) this.tell(); }, 100); });
    input.addEventListener('blur', () => { if (this.editor?.el === input) this.finish(true, true); });
    input.addEventListener('paste', (e) => { if (this.editor) return; e.preventDefault(); d.clip.paste(e.clipboardData?.getData('text/plain') ?? ''); });
    for (const what of ['copy', 'cut'] as const) input.addEventListener(what, (e) => { if (!this.editor) e.preventDefault(); });
  }

  get line(): number { return this.at[this.at.length - 2] ?? -1; }
  get column(): number { return this.ranges.at(-1)?.a ?? this.first; }
  private get first(): number { return this.turn[0] ?? -1; }
  /** Columns that can be chosen, from left to right. */
  private get turn(): number[] { return this.d.columns.shown.filter((c) => c !== this.d.marks); }
  get cell(): { line: number; column: number } | null { return this.line < 0 ? null : { line: this.line, column: this.column }; }
  get editing(): boolean { return this.editor !== null; }
  /** While nothing is edited, `say` tells what is chosen. With that as its label too, screen readers would read each cell twice. */
  private idle(): void { this.input.setAttribute('aria-roledescription', 'grid'); this.input.setAttribute('aria-label', 'Cells'); }
  owns(target: EventTarget | null): boolean { return this.editor !== null && this.editor.el.contains(target as Node); }
  focus(): void { this.input.focus({ preventScroll: true }); }

  // ── ranges ──

  private mark(line: number): Mark {
    const frame = this.d.frame(), id = frame?.lines[line - frame.first];
    // what the user sees there, which may be somewhere else by now
    return id === undefined ? { at: line } : { line: id };
  }
  /** Chooses a cell, has the range go up to it, or starts one more there. */
  choose(line: number, column: number, how: 'new' | 'to' | 'add' = 'new', reveal = true): void {
    const frame = this.d.frame();
    if (frame === null || frame.total === 0 || column < 0) return;
    line = Math.max(0, Math.min(line, frame.total - 1));
    if (this.ranges.length === 0) how = 'new';
    const n = this.ranges.length, keep = Array.from({ length: how === 'new' ? 0 : how === 'to' ? n * 2 - 1 : n * 2 }, (_, i): Mark => ({ keep: i })), to = this.mark(line);
    if (how === 'to') { this.ranges[n - 1] = { a: this.ranges[n - 1].a, b: column }; this.at[n * 2 - 1] = line; } else {
      this.ranges = [...(how === 'add' ? this.ranges : []), { a: column, b: column }];
      this.at = [...(how === 'add' ? this.at : []), line, line];
    }
    this.since = this.d.ask({ do: 'follow', marks: [...keep, ...(how === 'to' ? [to] : [to, to])] });
    if (reveal) this.d.reveal(line, column);
    this.d.plan();
    this.tell();
    this.d.chosen();
  }
  /** Selects whole columns, or everything. */
  all(columns = this.turn, more = false): void {
    const frame = this.d.frame();
    if (!frame || frame.total === 0 || columns.length === 0) return;
    const n = more ? this.ranges.length : 0;
    this.ranges = [...this.ranges.slice(0, n), { a: columns[0], b: columns[columns.length - 1] }];
    this.at = [...this.at.slice(0, n * 2), 0, frame.total - 1];
    this.since = this.d.ask({ do: 'follow', marks: [...Array.from({ length: n * 2 }, (_, i) => ({ keep: i })), { at: 0 }, { at: Infinity }] });
    this.d.plan();
    this.tell();
    this.d.chosen();
  }
  /** Chooses a cell by its row, wherever that is, and goes there. */
  seek(key: string, column: number): void {
    this.finish(true, true);
    this.ranges = [{ a: column, b: column }];
    this.at = [-1, -1];
    this.since = this.d.ask({ do: 'follow', marks: [{ key }, { key }] });
    this.seeking = true;
  }
  clear(): void { this.finish(false); this.ranges = []; this.at = []; this.since = this.d.ask({ do: 'follow', marks: [] }); this.d.plan(); this.d.chosen(); }

  /** The columns of a range, from left to right. */
  columnsOf(r: Range): number[] {
    const { turn } = this, i = turn.indexOf(r.a), j = turn.indexOf(r.b);
    return i < 0 || j < 0 ? [] : turn.slice(Math.min(i, j), Math.max(i, j) + 1);
  }
  /** Where a range is, or null while part of it is not to be seen. */
  block(i: number): Block | null {
    const cols = this.columnsOf(this.ranges[i]), a = this.at[i * 2], b = this.at[i * 2 + 1], { shown } = this.d.columns;
    return cols.length === 0 || a < 0 || b < 0 ? null : { from: Math.min(a, b), to: Math.max(a, b), left: shown.indexOf(cols[0]), right: shown.indexOf(cols[cols.length - 1]) };
  }
  has(line: number, column: number): boolean { const k = this.d.columns.shown.indexOf(column); return this.ranges.some((_, i) => { const b = this.block(i); return b !== null && line >= b.from && line <= b.to && k >= b.left && k <= b.right; }); }

  /** After a frame: `asked` is how many messages it knows of. */
  follow(frame: Frame, asked: number, place: Place): void {
    if (asked >= this.since) {
      this.at = frame.marks.slice(0, this.ranges.length * 2);
      if (this.seeking) { this.seeking = false; if (this.line >= 0) { this.d.reveal(this.line, this.column); this.d.plan(); this.d.chosen(); } }
    }
    if (!this.editor && this.input.matches(':focus')) this.news();
    const { layer, columns } = this.d, { line, column } = this, shown = line >= 0 && line < frame.total && columns.shown.includes(column), { spot } = place, { rowHeight } = this.d.theme();
    layer.ring.hidden = !shown || this.editor !== null;
    if (shown) {
      if (this.editor === null) layer.put(layer.ring, column, line, place);
      else if (this.editor.el === this.input) this.settle(this.editor.column, place);
      else layer.put(this.editor.el, this.editor.column, line, place);
    }
    if (!this.editor) {
      // stays in view, as browsers scroll to where somebody types
      const x = shown ? Math.max(0, Math.min(spot.x[column] ?? 0, spot.width - 20)) : 0, y = shown ? Math.max(0, Math.min(line * rowHeight - place.top, place.body - rowHeight)) : 0;
      Object.assign(this.input.style, { clipPath: '', transform: `translate(${x}px,${y}px)`, width: '20px', height: `${rowHeight}px` });
    }
    const blocks = this.ranges.map((_, i) => this.block(i)), last = blocks.at(-1), boxes = blocks.flatMap((b) => (b && (blocks.length > 1 || b.from !== b.to || b.left !== b.right) ? [{ ...b, css: 'gn-range' }] : []));
    layer.blocks([...boxes, ...(this.planned ? [{ ...this.planned, css: 'gn-plan' }] : [])], place);
    const c = last ? columns.shown[last.right] : -1, handle = this.d.fills && blocks.length === 1 && last && !this.editor && last.to < frame.total && this.columnsOf(this.ranges[0]).some((i) => this.d.rule(i).editable);
    layer.handle.hidden = !handle;
    if (handle) {
      layer.put(layer.handle, c, last.to, place);
      layer.handle.style.transform = `translate(${spot.x[c] - (columns.at(c).side === null ? spot.left : columns.at(c).side === 'left' ? 0 : spot.right) + columns.at(c).width - 6}px,${(last.to + 1) * rowHeight - place.top - 6}px)`;
      layer.handle.style.width = layer.handle.style.height = '9px';
    }
  }

  /** What is in a cell of the chosen line. */
  value(column = this.column): { key: string | null; id: number; value: any; group: GroupLine | null; ready: boolean } | null {
    const frame = this.d.frame(), i = frame ? this.line - frame.first : -1;
    if (!frame || i < 0 || i >= frame.lines.length || isDetail(frame.lines[i])) return null;
    const k = frame.columns.indexOf(column);
    return { key: frame.keys[i], id: frame.lines[i], value: k < 0 ? null : valueOf(frame, i, column, k, this.d.columns.at(column).kind === 'bool'), group: frame.groups[i] ?? null, ready: k >= 0 };
  }
  /** What was said last of the chosen cell, or null while it has not come yet. */
  private said: { id: number; column: number; picked: boolean; open: boolean | null } | null = null;
  private state(here: { group: GroupLine | null }): { picked: boolean; open: boolean | null } {
    const frame = this.d.frame()!;
    return { picked: frame.picked?.[this.line - frame.first] === 1, open: here.group && !here.group.leaf && !here.group.foot ? here.group.open : null };
  }
  /** Tells what has become of the chosen cell since, but not of its value, as that may change all the time. */
  private news(): void {
    if (this.line < 0) return;
    if (this.said === null) { this.tell(); return; }
    const { said } = this, here = this.value();
    if (!here || here.id !== said.id || this.column !== said.column) return;
    const now = this.state(here), all = [...(now.open !== null && said.open !== null && now.open !== said.open ? [now.open ? 'open' : 'closed'] : []), ...(now.picked !== said.picked ? [now.picked ? 'selected' : 'not selected'] : [])];
    this.said = { ...said, ...now };
    if (all.length > 0) this.d.say(all.join(', '));
  }
  /** Tells those who listen what is chosen. */
  private tell(): void {
    const here = this.value(), frame = this.d.frame(), own = this.column === this.d.group;
    this.said = null;
    if (this.waking !== 0) return;
    if (this.line < 0) { if (this.ranges.length === 0) this.d.say('No cell chosen'); return; }
    // far away, it is told once it has come
    if (!here || !frame || this.column < 0 || (!here.ready && !own)) return;
    const c = this.d.columns.at(this.column), { picked, open } = this.state(here), what = (own ? here.group?.key : here.value === null ? null : c.format(here.value)) || 'empty', b = this.block(this.ranges.length - 1), some = (n: number, of: string) => `${n} ${of}${n === 1 ? '' : 's'}`;
    this.said = { id: here.id, column: this.column, picked, open };
    this.d.say(b && (b.from !== b.to || b.left !== b.right) ? `${some(b.to - b.from + 1, 'row')}, ${some(b.right - b.left + 1, 'column')} chosen`
      : `${c.title}: ${what}${open === null ? '' : open ? ', open' : ', closed'}${picked ? ', selected' : ''}, row ${this.line + 1} of ${frame.total}`);
  }

  private key(e: KeyboardEvent): void {
    const { d } = this, frame = d.frame();
    if (frame === null || e.isComposing) return;
    const { scroller } = d, far = e.ctrlKey || e.metaKey, page = Math.max(1, Math.floor(scroller.clientHeight / d.theme().rowHeight) - 1);
    const { turn, line } = this, end = this.at.at(-1) ?? -1, long = e.shiftKey && line >= 0;
    // Shift moves the far end of the range
    const at = Math.max(0, long ? end : line), column = long ? this.ranges.at(-1)!.b : this.column, i = turn.indexOf(column), side = (to: number) => turn[Math.max(0, Math.min(to, turn.length - 1))];
    const skip = (to: number, by: number) => { while (to > 0 && to < frame.total - 1 && isDetail(frame.lines[to - frame.first] ?? 0)) to += by; return to; };
    const moves: Record<string, [number, number]> = {
      ArrowDown: [far ? frame.total - 1 : skip(at + 1, 1), column], ArrowUp: [far ? 0 : skip(at - 1, -1), column],
      ArrowRight: [at, side(far ? Infinity : i + 1)], ArrowLeft: [at, side(far ? 0 : i - 1)],
      PageDown: [at + page, column], PageUp: [at - page, column], Home: [far ? 0 : at, side(0)], End: [far ? frame.total - 1 : at, side(Infinity)],
    };
    const move = moves[e.key], here = this.value(), k = e.key.toLowerCase(), rule = this.column >= 0 ? d.rule(this.column) : null;
    if (e.altKey && e.key !== 'ArrowDown') return;
    if (e.key === 'ArrowUp' && !long && !far && line <= 0) d.up(this.column);
    else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) d.menu({ under: d.layer.ring.hidden ? scroller : d.layer.ring });
    else if (move && !e.altKey) this.choose(line < 0 ? 0 : move[0], move[1], long ? 'to' : 'new');
    else if (far && k === 'a') this.all();
    else if (far && k === 'z') d.clip.undo(e.shiftKey);
    else if (far && k === 'y') d.clip.undo(true);
    else if (far && k === 'c') void d.clip.copy(e.shiftKey);
    else if (far && k === 'x') void d.clip.copy(false, true);
    else if (far && k === 'v') return;
    else if (far && k === 'd') void d.clip.fillDown();
    else if (line < 0) { if (e.key.length === 1) e.preventDefault(); return; }
    else if (e.key === ' ' && d.picks && !far && (e.shiftKey || !rule?.editable)) { if (here) d.ask({ do: 'pick', what: { line: here.id, how: 'toggle' } }); }
    else if (e.key === ' ' && rule?.editable && rule.kind === 'bool') this.flip();
    else if (e.key === 'Enter' || e.key === 'F2') {
      if (!here) return;
      if (here.group && !here.group.leaf && !here.group.foot && (this.column === d.group || !this.begin(false))) d.ask({ do: 'toggle', line: here.id });
      else if (here.group && !here.group.leaf) return;
      else if (rule?.editable && rule.kind === 'bool' && !rule.editor) this.flip();
      else if (!this.editor && !this.begin(false)) {
        const inside = here.key === null ? undefined : d.filled(this.column, here.key)?.querySelector<HTMLElement>('button,a[href],input,select,textarea,[tabindex]');
        if (inside) inside.focus({ preventScroll: true }); else if (here.key === null || !d.detail(here.key)) return;
      }
    } else if (e.key === 'Delete' || e.key === 'Backspace') void d.clip.empty();
    else if (e.key === 'Escape') { if (this.ranges.length < 2 && this.at.at(-1) === line && this.ranges[0].a === this.ranges[0].b) return; this.choose(line, this.column); }
    else if (e.key.length === 1 && !far && rule?.editable && (rule.choices || rule.editor || rule.kind === 'date' || rule.kind === 'bool') && here && (here.group === null || here.group.leaf)) { if (rule.kind !== 'bool') this.begin(true, e.key); }
    else if (e.key.length === 1 && !far && (!rule?.editable || (here?.group && !here.group.leaf && !rule.spread))) { /* nothing to type in */ }
    else return;
    e.preventDefault();
  }
  flip(): void { const here = this.value(); if (here?.key != null && here.ready) this.d.write([{ key: here.key, column: this.column, value: here.value !== true, old: here.value }]); }

  /** Opens the editor in the chosen cell, with its value, or for what is being typed. */
  begin(typing: boolean, typed = ''): boolean {
    if (this.editor) this.finish(true);
    const { d, column } = this, here = column < 0 ? null : this.value(), rule = column < 0 ? null : d.rule(column);
    if (!here || !rule || !here.ready || here.group?.foot || !rule.editable) return false;
    if (rule.kind === 'bool' && !rule.editor && !rule.choices && here.key !== null) { this.flip(); return true; }
    const total = here.group !== null && !here.group.leaf && here.key === null;
    if (total && (!rule.spread || typeof here.value !== 'number')) return false;
    d.reveal(this.line, column);
    const { value } = here, shape = d.columns.at(column), key = here.key ?? '';
    let el: HTMLElement = this.input, read: () => any = () => this.input.value, raw = true;
    const { choices } = rule, field = (tag: string, type = '') => { const f = make(`gn-edit${shape.end ? ' gn-end' : ''}`, tag) as HTMLInputElement; if (type) f.type = type; return f; };
    if (rule.editor && !total) {
      el = field('div');
      el.style.padding = '0';
      d.layer.adopt(el, column);
      read = rule.editor(el, value, (take) => { this.finish(take); this.focus(); });
      raw = false;
    } else if (choices && !total) {
      const list = typeof choices === 'function' ? choices(key) : choices, all = value === null || list.includes(String(value)) ? list : [String(value), ...list], s = field('select') as unknown as HTMLSelectElement;
      for (const c of value === null ? ['', ...all] : all) s.add(new Option(c, c));
      s.value = (typed && all.find((c) => c.toLowerCase().startsWith(typed.toLowerCase()))) || String(value ?? '');
      el = s;
      read = () => s.value;
    } else if (rule.kind === 'date' && !rule.parse) {
      const f = field('input', 'date');
      f.value = value === null ? '' : new Date(value).toISOString().slice(0, 10);
      el = f;
      read = () => (f.value === '' ? null : Date.parse(f.value));
      raw = false;
    } else if (rule.long) {
      const f = field('textarea') as unknown as HTMLTextAreaElement;
      f.value = typing ? this.input.value : String(value ?? '');
      this.input.value = '';
      el = f;
      read = () => f.value;
    } else if (!typing) this.input.value = value === null ? '' : String(value);
    el.setAttribute('aria-label', shape.title);
    el.removeAttribute('aria-roledescription');
    this.editor = { el, read, raw, key: here.key, line: here.id, column, old: value };
    d.layer.ring.hidden = true;
    if (el === this.input) {
      el.className = `gn-edit${shape.end ? ' gn-end' : ''}`;
      el.style.textAlign = shape.end ? 'right' : 'left';
      // where it goes is known already, and moving it later would disturb what is typed
      const place = d.place();
      if (place) this.settle(column, place);
      if (!typing) { this.focus(); this.input.select(); }
    } else {
      d.layer.adopt(el, column);
      const inside = rule.editor ? el.querySelector<HTMLElement>('input,select,textarea,button,[tabindex]') ?? el : el;
      if (inside === el && rule.editor) el.tabIndex = -1;
      inside.focus({ preventScroll: true });
      el.addEventListener('keydown', (e) => this.typed(e));
      el.addEventListener('focusout', (e) => { if (this.editor?.el === el && !el.contains(e.relatedTarget as Node | null)) this.finish(true, true); });
    }
    d.plan();
    return true;
  }
  /** Puts the input over a cell. It is never taken to another parent, as an input method would lose what it has then. */
  private settle(column: number, { spot, top }: Place): void {
    const { rowHeight } = this.d.theme(), { width, side } = this.d.columns.at(column), x = spot.x[column], cut = side === null ? [Math.max(0, spot.left - x), Math.max(0, x + width - spot.right)] : [0, 0];
    Object.assign(this.input.style, { width: `${width}px`, height: `${rowHeight}px`, transform: `translate(${x}px,${this.line * rowHeight - top}px)`, clipPath: cut[0] + cut[1] > 0 ? `inset(0 ${cut[1]}px 0 ${cut[0]}px)` : '' });
  }
  private typed(e: KeyboardEvent): void {
    // what an input method makes of the keys is not finished yet
    if (e.isComposing || this.editor === null) return;
    const { line, column, turn } = this, far = e.ctrlKey || e.metaKey, { el } = this.editor;
    if (e.key === 'Escape') this.finish(false);
    else if (e.key === 'Enter' && el.tagName === 'TEXTAREA' && e.shiftKey) return;
    else if (e.key === 'Enter' && far && (this.ranges.length > 1 || this.at.at(-1) !== line || this.ranges[0].a !== this.ranges[0].b)) {
      // the same value for all that is selected
      const now = this.read();
      if (now === undefined) return;
      this.finish(false);
      void this.d.clip.put(now.value);
    } else if (e.key === 'Enter') { if (!this.finish(true)) { e.preventDefault(); return; } this.choose(line + (e.shiftKey ? -1 : 1), column); }
    else if (e.key === 'Tab') {
      const to = turn[turn.indexOf(column) + (e.shiftKey ? -1 : 1)];
      if (!this.finish(true)) { e.preventDefault(); return; }
      if (to !== undefined) this.choose(line, to);
    } else return;
    e.preventDefault();
    e.stopPropagation();
    this.focus();
  }

  /** What is in the editor as a value, or undefined when that is none for the cell. */
  private read(): { value: any } | undefined {
    const { el, read, raw, column, key } = this.editor!, rule = this.d.rule(column), text = read();
    const value = raw ? toValue(text, rule) : text, wrong = value === undefined || value !== value ? 'This does not fit here' : rule.check?.(value, key ?? '');
    el.classList.toggle('gn-bad', !!wrong);
    el.title = wrong || '';
    if (wrong) { el.setAttribute('aria-invalid', 'true'); this.d.say(wrong); return undefined; }
    el.removeAttribute('aria-invalid');
    return { value };
  }
  /** Closes the editor, and takes what is in it or not. False when it stays open, as what is in it is wrong. */
  finish(take: boolean, anyway = false): boolean {
    const { editor } = this;
    if (editor === null) return true;
    const now = take ? this.read() : undefined;
    if (take && now === undefined && !anyway) return false;
    this.editor = null;
    const { el, column, key, old, line } = editor;
    if (el === this.input) {
      this.input.value = '';
      this.input.className = 'gn-edit gn-idle';
      this.input.title = '';
      this.input.removeAttribute('aria-invalid');
      this.idle();
    } else el.remove();
    this.d.plan();
    if (now === undefined || now.value === old) { if (this.input.matches(':focus')) this.tell(); return true; }
    if (key !== null) this.d.write([{ key, column, value: now.value, old }]);
    else void this.d.query('spread', line, column, now.value, this.d.rule(column).spread!).then((s) => this.d.write(s.keys.map((k, i) => ({ key: k, column, value: s.values[i], old: s.old[i] }))));
    return true;
  }
}

/** Makes a value of a text for a column: undefined or NaN when it is none. */
export function toValue(text: any, rule: EditRule): any {
  if (text === null || typeof text !== 'string') return text;
  if (rule.parse) return rule.parse(text);
  const t = text.trim();
  if (t === '') return null;
  switch (rule.kind) {
    case 'number': return Number(t.replace(/[,\s]/g, ''));
    case 'date': return Date.parse(t);
    case 'bool': return /^(true|yes|1|✓|on)$/i.test(t) ? true : /^(false|no|0|off)$/i.test(t) ? false : undefined;
    default: return text;
  }
}
