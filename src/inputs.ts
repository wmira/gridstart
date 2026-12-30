import type { Popups } from './popup';
import { div } from './view';

let ids = 0;
export const newId = (): string => `gridstart-${++ids}`;
export function button(className: string, text: string, label: string | null, click?: (e: MouseEvent) => void): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = className;
  el.textContent = text;
  if (label !== null) el.setAttribute('aria-label', label);
  if (click) el.addEventListener('click', click);
  return el;
}
/** The sign itself is left to the styles, so that a theme's own shows instead. */
export function icon(name: string): HTMLSpanElement {
  const el = document.createElement('span');
  el.className = `ag-icon ag-icon-${name}`;
  el.setAttribute('role', 'presentation');
  return el;
}
/** Opens and closes something with the press of the mouse, which then leaves the focus where that put it. */
export function toggles(el: HTMLElement, toggle: () => boolean): void {
  el.addEventListener('mousedown', (e) => { if (e.button === 0 && toggle()) e.preventDefault(); });
  el.addEventListener('click', (e) => { e.stopPropagation(); if (e.detail === 0) toggle(); });
}
/** Hides an element the way AG Grid does, which styles and tests may look for. */
export function display(el: HTMLElement, on: boolean): void {
  el.classList.toggle('ag-hidden', !on);
  el.setAttribute('aria-hidden', String(!on));
}

export interface FieldOptions { kind?: 'text' | 'number'; clear?: () => void; changed?: () => void; search?: boolean; autoComplete?: boolean | string; clearLabel?: string }

/** An input with a button that empties it, and the elements around it that AG Grid's have. */
export class Field {
  readonly el: HTMLElement;
  readonly input = document.createElement('input');
  private wrap: HTMLElement;
  private x: HTMLButtonElement | null = null;
  private glass: HTMLElement | null = null;
  private last: string | undefined = '';

  constructor({ kind = 'text', clear, changed, search, autoComplete, clearLabel = 'Clear' }: FieldOptions = {}) {
    const { input } = this;
    this.el = div(`ag-labeled ag-label-align-left ag-${kind}-field ag-input-field`, 'presentation');
    this.wrap = div(`ag-wrapper ag-input-wrapper ag-${kind}-field-input-wrapper`, 'presentation');
    input.type = kind;
    if (kind === 'number') input.step = 'any';
    input.className = `ag-input-field-input ag-${kind}-field-input`;
    this.wrap.append(input);
    this.el.append(this.wrap);
    // some keys leave the value as it is, such as the point after a number
    input.addEventListener('input', () => { const { value } = this; if (value !== this.last) { this.last = value; changed?.(); } });
    this.autoComplete(autoComplete);
    if (search) this.search(true);
    if (clear) {
      this.x = button('ag-input-field-clear-button', '×', clearLabel, () => { input.focus(); if (input.value) { this.set(''); clear(); } });
      this.x.addEventListener('mousedown', (e) => e.preventDefault());
      this.wrap.append(this.x);
      input.classList.add('ag-input-field-input-with-clear-button');
      input.addEventListener('input', () => this.dress());
      this.dress();
    }
    if (kind === 'number') {
      input.addEventListener('blur', () => { const n = parseFloat(input.value); if (input.value !== '' && !Number.isNaN(n) && !input.value.includes('e')) this.set(String(n)); });
      // the wheel scrolls the page rather than the number
      input.addEventListener('wheel', (e) => { if ((input.getRootNode() as Document).activeElement === input) e.preventDefault(); });
    }
  }
  /** What was typed, or undefined while that is not valid. */
  get value(): string | undefined { return this.input.validity.valid ? this.input.value : undefined; }
  set(text: string | null | undefined): void {
    // half a number reads as nothing, but it is there
    if (this.input.value !== (text ?? '') || this.input.validity.badInput) this.input.value = text ?? '';
    this.last = this.value;
    this.dress();
  }
  private dress(): void {
    // the browser puts its own cross and picker in inputs for dates
    if (this.x) display(this.x, this.input.value !== '' && !this.input.disabled && (this.input.type === 'text' || this.input.type === 'number'));
  }
  type(type: string): void {
    this.input.type = type;
    this.input.classList.toggle('ag-input-field-input-with-clear-button', this.x !== null && (type === 'text' || type === 'number'));
    this.dress();
  }
  autoComplete(how: boolean | string | undefined): void { if (how === true) this.input.removeAttribute('autocomplete'); else this.input.autocomplete = (typeof how === 'string' ? how : 'off') as AutoFill; }
  search(on: boolean): void {
    this.el.classList.toggle('ag-input-field-search', on);
    if (!on || this.glass) { if (this.glass) this.glass.hidden = !on; return; }
    this.glass = document.createElement('span');
    this.glass.className = 'ag-input-field-search-icon';
    this.glass.setAttribute('aria-hidden', 'true');
    this.glass.append(icon('search'));
    this.wrap.prepend(this.glass);
  }
  placeholder(text: string | null | undefined): void { if (text) this.input.placeholder = text; else this.input.removeAttribute('placeholder'); }
  label(text: string): void { this.input.setAttribute('aria-label', text); }
  get disabled(): boolean { return this.input.disabled; }
  set disabled(on: boolean) { this.input.disabled = on; this.el.classList.toggle('ag-disabled', on); this.dress(); }
  /** Says what is wrong with it, or with nothing that all is well. */
  complain(message: string): void {
    this.input.setCustomValidity(message);
    if (message) this.input.reportValidity();
    if (message) this.input.setAttribute('aria-invalid', 'true'); else this.input.removeAttribute('aria-invalid');
  }
}

/** A checkbox or radio button with its text. */
export class Tick {
  readonly el: HTMLElement;
  readonly input = document.createElement('input');
  readonly wrap: HTMLElement;
  readonly text: HTMLElement;
  constructor(private kind: 'checkbox' | 'radio-button' | 'toggle-button', text = '', change?: () => void) {
    const { input } = this;
    this.el = div(`ag-labeled ag-label-align-right ag-${kind} ag-input-field`, 'presentation');
    this.text = div(`ag-input-field-label ag-label ag-${kind}-label`);
    this.text.id = newId();
    this.text.textContent = text;
    this.wrap = div(`ag-wrapper ag-input-wrapper ag-${kind}-input-wrapper`, 'presentation');
    input.type = kind === 'radio-button' ? 'radio' : 'checkbox';
    input.className = `ag-input-field-input ag-${kind}-input`;
    input.setAttribute('aria-labelledby', this.text.id);
    this.wrap.append(input);
    this.el.append(this.text, this.wrap);
    input.addEventListener('change', () => { this.dress(); change?.(); });
    this.text.addEventListener('click', () => { if (!input.disabled && !(kind === 'radio-button' && input.checked)) input.click(); });
  }
  get on(): boolean | undefined { return this.input.indeterminate ? undefined : this.input.checked; }
  set on(on: boolean | undefined) {
    this.input.indeterminate = on === undefined;
    this.input.checked = on === true;
    this.dress();
  }
  private dress(): void {
    this.wrap.classList.toggle('ag-checked', this.on === true);
    if (this.kind === 'checkbox') this.wrap.classList.toggle('ag-indeterminate', this.on === undefined);
  }
  get disabled(): boolean { return this.input.disabled; }
  set disabled(on: boolean) { this.input.disabled = on; this.el.classList.toggle('ag-disabled', on); this.wrap.classList.toggle('ag-disabled', on); }
}

export interface ListLook { gap?: number; width?: number | string; maxHeight?: number | string }

/** A field with a list to pick one from, like a select. */
export class Dropdown {
  readonly el = div('ag-select ag-picker-field', 'presentation');
  readonly wrap = div('ag-wrapper ag-picker-field-wrapper ag-picker-collapsed', 'combobox');
  readonly list = div('ag-list ag-select-list', 'listbox');
  look: ListLook = {};
  private shown = div('ag-picker-field-display');
  private texts: string[] = [];
  /** Which one it has, and which one the keys are at. */
  private index = -1;
  private near = -1;
  private hide: (() => void) | null = null;
  private off = false;

  constructor(private popups: Popups, private picked: (index: number, e: KeyboardEvent | null) => void) {
    const { wrap, shown, list, el } = this;
    const mark = div('ag-picker-field-icon');
    mark.setAttribute('aria-hidden', 'true');
    mark.append(icon('small-down'));
    list.id = newId();
    wrap.tabIndex = 0;
    wrap.setAttribute('aria-haspopup', 'listbox');
    wrap.setAttribute('aria-expanded', 'false');
    wrap.append(shown, mark);
    el.append(wrap);
    popups.tips?.item(el, shown, () => shown.textContent!, 'select');
    list.addEventListener('mousedown', (e) => e.preventDefault());
    wrap.addEventListener('mousedown', (e) => { e.preventDefault(); wrap.focus(); if (this.hide) this.hide(); else this.open(); });
    wrap.addEventListener('focusout', () => this.close());
    wrap.addEventListener('keydown', (e) => this.key(e));
  }
  options(texts: string[]): void {
    this.texts = texts;
    this.list.replaceChildren(...texts.map((t, i) => {
      const item = div('ag-list-item ag-select-list-item', 'option');
      const text = document.createElement('span');
      text.className = 'ag-list-item-text ag-select-list-item-text';
      text.textContent = t;
      item.append(text);
      item.setAttribute('aria-selected', 'false');
      this.popups.tips?.item(item, text, () => t, 'listItem');
      item.addEventListener('mouseover', () => this.light(i));
      item.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); this.pick(i, null); });
      return item;
    }));
  }
  get at(): number { return this.index; }
  set at(i: number) { this.index = i; this.shown.textContent = this.texts[i] ?? ''; this.popups.tips?.renew(this.el); if (this.hide) this.light(i); }
  get isOpen(): boolean { return this.hide !== null; }
  label(text: string): void { this.wrap.setAttribute('aria-label', text); }
  /** A text in front of it. */
  title(text: string): void {
    const label = div('ag-label');
    label.textContent = text;
    this.el.classList.add('ag-labeled', 'ag-label-align-left');
    this.el.prepend(label);
  }
  get disabled(): boolean { return this.off; }
  set disabled(on: boolean) {
    this.off = on;
    this.el.classList.toggle('ag-disabled', on);
    this.wrap.setAttribute('aria-disabled', String(on));
    if (on) this.close();
  }
  close(): void { this.hide?.(); }

  private light(i: number): void {
    this.list.children[this.near]?.classList.remove('ag-active-item');
    this.near = i;
    const item = this.list.children[i];
    [...this.list.children].forEach((x) => x.setAttribute('aria-selected', String(x === item)));
    item?.classList.add('ag-active-item');
    item?.scrollIntoView({ block: 'nearest' });
  }
  open(): void {
    if (this.hide || this.off || this.texts.length === 0) return;
    const { wrap, list, look: { gap = 4, width, maxHeight } } = this;
    const px = (v: any) => (typeof v === 'number' ? `${v}px` : v);
    list.style.width = px(width) ?? `${wrap.offsetWidth}px`;
    list.style.maxHeight = px(maxHeight) ?? '100vh';
    const show = (on: boolean) => {
      wrap.classList.toggle('ag-picker-expanded', on);
      wrap.classList.toggle('ag-picker-collapsed', !on);
      wrap.setAttribute('aria-expanded', String(on));
      if (on) wrap.setAttribute('aria-controls', list.id); else wrap.removeAttribute('aria-controls');
    };
    this.hide = this.popups.add({ el: list, anchor: wrap, place: 'under', gap, modal: true, toggles: true, still: true, closed: () => { this.hide = null; show(false); } });
    show(true);
    this.light(this.index);
  }
  private pick(i: number, e: KeyboardEvent | null): void {
    const same = i === this.index;
    this.at = i;
    this.close();
    if (!same || this.sameToo) this.picked(i, e);
  }
  /** Whether picking what it has already counts as a pick. */
  sameToo = false;
  private key(e: KeyboardEvent): void {
    const { key } = e;
    if (this.off) return;
    if (key === 'Tab') { this.close(); return; }
    if (key === 'Escape') { if (this.hide) { e.preventDefault(); e.stopPropagation(); this.hide(); } return; }
    const last = this.texts.length - 1;
    const page = Math.max(1, Math.floor(this.list.clientHeight / ((this.list.firstElementChild as HTMLElement | null)?.clientHeight || 24)));
    const keep = (i: number) => Math.max(0, Math.min(i, last));
    const to: Record<string, number> = { ArrowDown: keep(this.near + 1), ArrowUp: this.near < 0 ? last : keep(this.near - 1), PageDown: keep(this.near + page), PageUp: keep(this.near - page), Home: 0, End: last };
    if (key !== 'Enter' && key !== ' ' && !(key in to)) return;
    e.preventDefault();
    if (this.hide === null) { if (key === 'Enter' || key === ' ' || key === 'ArrowUp' || key === 'ArrowDown') this.open(); return; }
    if (key === 'Enter') this.pick(this.near < 0 ? this.index : this.near, e);
    else if (key in to) this.light(to[key]);
  }
}
