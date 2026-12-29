import { pad, readDate } from './columns';
import type { Popups } from './popup';
import type { ICellEditorComp, ICellEditorParams } from './types';
import { div } from './view';

/** What the grid's own editors get besides what everyone gets. */
export type OwnParams = ICellEditorParams & { popups: Popups; fullRow: boolean };

const blank = (v: any): boolean => v == null || v === '';

/** A date as an input of the browser's wants it. */
export function dateText(d: Date, time: boolean): string {
  if (Number.isNaN(d.getTime())) return '';
  const day = `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return time ? `${day}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` : day;
}

/** An input with the elements around it that AG Grid's have, for styles and tests that look for them. */
function field(kind: string, input: HTMLElement): HTMLElement {
  const el = div(`ag-${kind} ag-input-field`, 'presentation');
  const wrap = div(`ag-wrapper ag-input-wrapper ag-${kind}-input-wrapper`, 'presentation');
  input.className = `ag-input-field-input ag-${kind}-input`;
  wrap.append(input);
  el.append(wrap);
  return el;
}

/** Errors of its own first, which the page's check can add to or drop. */
function errorsOf(params: any, value: () => any, own: string[]): string[] | null {
  const internalErrors = own.length > 0 ? own : null;
  return params.getValidationErrors ? params.getValidationErrors({ value: value(), internalErrors, cellEditorParams: params }) : internalErrors;
}

/** Those that are one input: how it starts and that what nobody touched stays exactly as it was. */
abstract class InputEditor implements ICellEditorComp {
  protected params!: OwnParams;
  protected input!: HTMLInputElement | HTMLTextAreaElement;
  protected el!: HTMLElement;
  /** What the input held at first, or null when it did not start with the value. */
  private seed: string | null = null;
  private all = false;

  protected abstract build(): void;
  protected abstract start(): string | null | undefined;
  protected abstract read(): any;
  protected check(): string[] { return []; }
  protected show(text: string): void { this.input.value = text; }

  init(params: ICellEditorParams): void {
    this.params = params as OwnParams;
    this.build();
    const { input, params: { cellStartedEdit, eventKey, suppressPreventDefault, browserAutoComplete } } = this;
    input.title = '';
    input.addEventListener('input', () => params.validate());
    input.setAttribute('aria-label', 'Input Editor');
    if (browserAutoComplete !== true) input.setAttribute('autocomplete', typeof browserAutoComplete === 'string' ? browserAutoComplete : 'off');
    if (cellStartedEdit && (eventKey === 'Backspace' || eventKey === 'Delete')) this.show('');
    else if (cellStartedEdit && eventKey?.length === 1) {
      // else the browser types it, which knows what "-" is in a number
      if (!suppressPreventDefault) this.show(eventKey);
    } else {
      const text = this.start();
      if (text != null) this.show(String(text));
      this.seed = input.value;
      this.all = cellStartedEdit && eventKey !== 'F2';
    }
  }
  getGui(): HTMLElement { return this.el; }
  afterGuiAttached(): void {
    if (!this.params.cellStartedEdit) return;
    const { input } = this;
    input.focus();
    if (this.all) input.select();
    // numbers and dates have no place for the caret that could be set
    else if (input.type === 'text' || input.type === 'textarea') input.setSelectionRange(input.value.length, input.value.length);
  }
  focusIn(): void { this.input.focus(); this.input.select(); }

  protected get untouched(): boolean { return this.input.value === this.seed; }
  getValue(): any { return this.untouched ? this.params.value : this.read(); }
  /** The value came from elsewhere while this was open. */
  setValue(value: any): void {
    this.params.value = value;
    this.show(String(this.start() ?? ''));
    this.seed = this.input.value;
  }
  getValidationElement(): HTMLElement { return this.input; }
  getValidationErrors(): string[] | null { return errorsOf(this.params, () => (this.untouched ? this.params.value : this.read()), this.check()); }
  protected parsed(text: string): any { return blank(text) && blank(this.params.value) ? this.params.value : this.params.parseValue(text); }
  protected wrapped(kind: string, input: HTMLInputElement): void {
    this.input = input;
    this.el = div('ag-cell-edit-wrapper');
    const inner = field(kind, input);
    inner.classList.add('ag-cell-editor');
    this.el.append(inner);
    // the grid's rows would scroll behind it
    this.el.addEventListener('keydown', (e) => { if (e.key === 'PageUp' || e.key === 'PageDown') e.preventDefault(); });
  }
  protected ofType(type: string): HTMLInputElement {
    const input = document.createElement('input');
    input.type = type;
    return input;
  }
  protected set(names: string[]): void { for (const n of names) if (this.params[n] != null) this.input.setAttribute(n, String(this.params[n])); }
}

const tooLong = (value: any, max: any): string[] => (max != null && value != null && String(value).length > max ? [`Must be ${max} characters or fewer.`] : []);

class TextEditor extends InputEditor {
  protected build(): void {
    this.wrapped('text-field', this.ofType('text'));
    if (this.params.maxLength != null) this.input.maxLength = this.params.maxLength;
  }
  protected start(): string | null { const { useFormatter, value, formatValue } = this.params; return useFormatter ? formatValue(value) : value; }
  protected read(): any { return this.parsed(this.input.value); }
  protected override check(): string[] { return tooLong(this.getValue(), this.params.maxLength); }
}

class LargeTextEditor extends InputEditor {
  isPopup(): boolean { return true; }
  protected build(): void {
    const { maxLength, cols, rows } = this.params;
    const input = (this.input = document.createElement('textarea'));
    this.el = div('ag-large-text');
    const inner = field('text-area', input);
    inner.classList.add('ag-large-text-input');
    this.el.append(inner);
    input.maxLength = maxLength || 200;
    input.cols = cols || 60;
    input.rows = rows || 10;
    // it needs these for itself
    this.el.addEventListener('keydown', (e) => { if (e.key.startsWith('Arrow') || (e.shiftKey && e.key === 'Enter')) e.stopPropagation(); });
  }
  protected start(): string | null { return this.params.value == null ? this.params.value : String(this.params.value); }
  protected read(): any { return this.parsed(this.input.value); }
  protected override check(): string[] { return tooLong(this.getValue(), this.params.maxLength); }
}

class NumberEditor extends InputEditor {
  protected build(): void {
    const { params } = this;
    const input = this.ofType('number');
    this.wrapped('number-field', input);
    input.step = 'any';
    this.set(['min', 'max', 'step']);
    if (params.preventStepping) input.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') e.preventDefault(); });
    else if (params.showStepperButtons) input.classList.add('ag-number-field-input-stepper');
    if (params.precision != null) input.addEventListener('input', () => { const text = this.cut(input.value); if (text !== input.value) input.value = text; });
    input.addEventListener('wheel', (e) => { if (input.matches(':focus')) e.preventDefault(); });
  }
  /** Without the decimals there are to be no more of. */
  private cut(text: string): string {
    const { precision } = this.params;
    if (precision == null || text === '') return text;
    if (/e/i.test(text)) return String(Number(Number(text).toFixed(precision)));
    const [whole, rest] = text.split('.');
    return rest === undefined || rest.length <= precision ? text : precision > 0 ? `${whole}.${rest.slice(0, precision)}` : whole;
  }
  protected override show(text: string): void { this.input.value = this.cut(text); }
  protected start(): any { return this.params.value; }
  protected read(): any {
    const v = this.parsed(this.cut(this.input.value));
    if (v == null || v === '') return v === '' ? null : v;
    const n = typeof v === 'string' ? Number(v) : v;
    return Number.isNaN(n) ? null : n;
  }
  protected override check(): string[] {
    const { min, max } = this.params;
    const n = (this.input as HTMLInputElement).valueAsNumber;
    return [...(min != null && n < min ? [`Must be greater than or equal to ${min}.`] : []), ...(max != null && n > max ? [`Must be less than or equal to ${max}.`] : [])];
  }
}

/** Days, and times with `includeTime`. */
class DateEditor extends InputEditor {
  protected build(): void {
    const input = this.ofType(this.time ? 'datetime-local' : 'date');
    this.wrapped('date-field', input);
    input.step = this.time ? '1' : 'any';
    for (const k of ['min', 'max'] as const) { const v = this.params[k]; if (v != null) input[k] = v instanceof Date ? dateText(v, this.time) : v; }
    this.set(['step']);
    const { eGridCell } = this.params;
    // half a date is none
    const look = () => { eGridCell.classList.toggle('ag-cell-editor-input-invalid', !input.validity.valid); };
    for (const type of ['input', 'change', 'keyup', 'focus', 'blur']) input.addEventListener(type, look);
  }
  protected get time(): boolean { return this.params.includeTime === true; }
  protected start(): string | null { const { value } = this.params; return value instanceof Date ? dateText(value, this.time) : null; }
  protected get date(): Date | null { return this.input.validity.valid ? readDate(this.input.value) : null; }
  protected read(): any { return this.date ?? (blank(this.params.value) ? this.params.value : null); }
  protected override check(): string[] {
    const { min, max } = this.params;
    const date = readDate(this.input.value);
    const limit = (v: any): Date | null => (v instanceof Date ? v : v ? readDate(v) : null);
    const [from, to] = [limit(min), limit(max)];
    if (date === null) return [];
    return [...(from && date < from ? [`Date must be after ${from.toLocaleDateString()}`] : []), ...(to && date > to ? [`Date must be before ${to.toLocaleDateString()}`] : [])];
  }
  destroy(): void { this.params.eGridCell.classList.remove('ag-cell-editor-input-invalid'); }
}
class DateStringEditor extends DateEditor {
  protected override start(): string | null { const d = readDate(this.params.value); return d && dateText(d, this.time); }
  protected override read(): any { return this.parsed(this.date ? dateText(this.date, this.time) : ''); }
}

class CheckboxEditor implements ICellEditorComp {
  private params!: OwnParams;
  private el = div('ag-cell-wrapper ag-cell-edit-wrapper ag-checkbox-edit');
  private input = document.createElement('input');
  private seed = '';

  init(params: ICellEditorParams): void {
    this.params = params as OwnParams;
    const { input } = this;
    const box = div('ag-checkbox ag-input-field', 'presentation');
    const wrap = div('ag-wrapper ag-input-wrapper ag-checkbox-input-wrapper', 'presentation');
    input.type = 'checkbox';
    input.tabIndex = -1;
    input.className = 'ag-input-field-input ag-checkbox-input';
    wrap.append(input);
    box.append(wrap);
    this.el.append(box);
    input.addEventListener('change', () => { this.label(); params.validate(); });
    this.setValue(params.value);
  }
  setValue(value: any): void {
    this.params.value = value;
    this.input.checked = value === true;
    this.input.indeterminate = value == null;
    this.seed = this.state;
    this.label();
  }
  private get state(): string { return this.input.indeterminate ? 'indeterminate' : this.input.checked ? 'checked' : 'unchecked'; }
  private label(): void { this.input.setAttribute('aria-label', `Press SPACE to toggle cell value (${this.state})`); }
  getGui(): HTMLElement { return this.el; }
  // what is neither yes nor no may be null or undefined, and stays that
  getValue(): any { return this.state === this.seed ? this.params.value : this.input.checked; }
  afterGuiAttached(): void { if (this.params.cellStartedEdit) this.focusIn(); }
  focusIn(): void { this.input.focus(); }
  getValidationElement(): HTMLElement { return this.input; }
  getValidationErrors(): string[] | null { return errorsOf(this.params, () => this.getValue(), []); }
}

/** One value of a list. */
class SelectEditor implements ICellEditorComp {
  private params!: OwnParams;
  private el = div('ag-cell-edit-wrapper');
  private wrap = div('ag-wrapper ag-picker-field-wrapper ag-picker-collapsed', 'combobox');
  private shown = div('ag-picker-field-display');
  private list = div('ag-list ag-select-list', 'listbox');
  private values: any[] = [];
  private texts: string[] = [];
  /** Which value it has, and which one the keys are at. */
  private at = -1;
  private near = -1;
  private seed = -1;
  private picked = false;
  private hide: (() => void) | null = null;
  private gone = false;

  init(params: ICellEditorParams): void {
    this.params = params as OwnParams;
    const { wrap, shown, list, el } = this;
    const box = div('ag-select ag-picker-field ag-cell-editor', 'presentation');
    const icon = div('ag-picker-field-icon');
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '▾';
    wrap.tabIndex = 0;
    wrap.setAttribute('aria-haspopup', 'listbox');
    wrap.setAttribute('aria-expanded', 'false');
    wrap.append(shown, icon);
    box.append(wrap);
    el.append(box);
    this.values = Array.isArray(params.values) ? params.values : [];
    this.texts = this.values.map((v) => String(params.formatValue(v) ?? v ?? ''));
    this.values.forEach((_, i) => {
      const item = div('ag-list-item ag-select-list-item', 'option');
      const text = document.createElement('span');
      text.className = 'ag-list-item-text ag-select-list-item-text';
      text.textContent = this.texts[i];
      item.append(text);
      item.addEventListener('mouseover', () => this.light(i));
      item.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); this.pick(i, null); });
      list.append(item);
    });
    list.addEventListener('mousedown', (e) => e.preventDefault());
    this.setValue(params.value);
    wrap.addEventListener('mousedown', (e) => { e.preventDefault(); wrap.focus(); if (this.hide) this.hide(); else this.open(); });
    wrap.addEventListener('focusout', () => this.hide?.());
    wrap.addEventListener('keydown', (e) => this.key(e));
  }
  setValue(value: any): void {
    this.params.value = value;
    // one that is not in the list looks like the first, and stays what it is until someone picks
    this.at = this.seed = Math.max(this.values.indexOf(value), this.values.length > 0 ? 0 : -1);
    this.picked = false;
    this.shown.textContent = this.texts[this.at] ?? '';
  }
  getGui(): HTMLElement { return this.el; }
  afterGuiAttached(): void {
    if (this.params.cellStartedEdit) this.focusIn();
    if (this.params.eventKey === 'Enter') setTimeout(() => { if (!this.gone) this.open(); }, 0);
  }
  focusIn(): void { this.wrap.focus(); }
  getValue(): any { return !this.picked && this.at === this.seed ? this.params.value : this.values[this.at]; }
  getValidationElement(): HTMLElement { return this.wrap; }
  getValidationErrors(): string[] | null {
    const v = this.getValue();
    return errorsOf(this.params, () => v, this.values.length > 0 && v != null && !this.values.includes(v) ? ['Invalid selection.'] : []);
  }
  destroy(): void { this.gone = true; this.hide?.(); }

  private light(i: number): void {
    this.list.children[this.near]?.classList.remove('ag-active-item');
    this.near = i;
    const item = this.list.children[i];
    [...this.list.children].forEach((x) => x.setAttribute('aria-selected', String(x === item)));
    item?.classList.add('ag-active-item');
    item?.scrollIntoView({ block: 'nearest' });
  }
  private open(): void {
    if (this.hide || this.values.length === 0) return;
    const { wrap, list, params: { valueListGap = 4, valueListMaxHeight, valueListMaxWidth, popups } } = this;
    const px = (v: any) => (typeof v === 'number' ? `${v}px` : v);
    list.style.width = px(valueListMaxWidth) ?? `${wrap.offsetWidth}px`;
    list.style.maxHeight = px(valueListMaxHeight) ?? '100vh';
    const show = (on: boolean) => { wrap.classList.toggle('ag-picker-expanded', on); wrap.classList.toggle('ag-picker-collapsed', !on); wrap.setAttribute('aria-expanded', String(on)); };
    this.hide = popups.add({ el: list, anchor: wrap, place: 'under', gap: valueListGap, modal: true, toggles: true, still: true, closed: () => { this.hide = null; show(false); } });
    show(true);
    this.light(this.at);
  }
  private pick(i: number, e: KeyboardEvent | null): void {
    this.at = i;
    this.picked = true;
    this.shown.textContent = this.texts[i];
    this.hide?.();
    this.params.validate();
    if (!this.params.fullRow) this.params.stopEditing(e === null, e ?? undefined);
  }
  private key(e: KeyboardEvent): void {
    const { key } = e;
    if (key === 'Tab') { this.hide?.(); return; }
    if (key === 'Escape') { if (this.hide) { e.preventDefault(); e.stopPropagation(); this.hide(); } return; }
    const last = this.values.length - 1;
    const page = Math.max(1, Math.floor(this.list.clientHeight / ((this.list.firstElementChild as HTMLElement | null)?.clientHeight || 24)));
    const keep = (i: number) => Math.max(0, Math.min(i, last));
    const to: Record<string, number> = { ArrowDown: keep(this.near + 1), ArrowUp: this.near < 0 ? last : keep(this.near - 1), PageDown: keep(this.near + page), PageUp: keep(this.near - page), Home: 0, End: last };
    if (key !== 'Enter' && key !== ' ' && !(key in to)) return;
    if (this.hide === null) {
      if (key === 'Enter' || key === ' ' || key === 'ArrowUp' || key === 'ArrowDown') { e.preventDefault(); this.open(); } else e.preventDefault();
      return;
    }
    e.preventDefault();
    if (key === 'Enter') this.pick(this.near < 0 ? this.at : this.near, e);
    else if (key in to) this.light(to[key]);
  }
}

export const EDITORS: Record<string, new () => ICellEditorComp> = {
  agCellEditor: TextEditor, agTextCellEditor: TextEditor, agLargeTextCellEditor: LargeTextEditor, agNumberCellEditor: NumberEditor, agDateCellEditor: DateEditor,
  agDateStringCellEditor: DateStringEditor, agCheckboxCellEditor: CheckboxEditor, agSelectCellEditor: SelectEditor,
};
/** Which one a column has that does not say. */
export const EDITOR_FOR: Record<string, string> = { number: 'agNumberCellEditor', boolean: 'agCheckboxCellEditor', date: 'agDateCellEditor', dateString: 'agDateStringCellEditor' };
