import { readDate } from './columns';
import { dateText } from './editors';
import type { FilterUi, Slot } from './filtering';
import { isCombined, operands, type Choices, type SimpleKind } from './filters';
import { Dropdown, Field, newId, Tick } from './inputs';
import type { ColumnFilterModel, SimpleFilterModel } from './types';
import { div } from './view';
import { warnOnce } from './warn';

/** One of the values a condition compares with. */
interface Operand {
  el: HTMLElement;
  /** What was entered, or null while there is nothing in it that can be used. */
  readonly value: any;
  /** The same even if something is wrong with it. */
  readonly raw: any;
  /** Whether there is something in it that cannot be used, and whether whoever typed it is done. */
  readonly bad: boolean;
  readonly settled: boolean;
  /** Fills it in; `typed` is text from the floating filter. */
  set(value: any, typed?: boolean): void;
  complain(message: string, now?: boolean): void;
  hint(placeholder: string, label: string): void;
  disabled: boolean;
  focus(): void;
  destroy?(): void;
}
interface Listener { changed: () => void; cleared: () => void; entered: () => void }

/** Whether numbers are typed into a plain text field, for a format of the page's own. */
export const typedAsText = (p: any): boolean => (p.filterInputType ? p.filterInputType === 'text' : p.allowedCharPattern != null || p.numberFormatter != null);

/** Lets only some characters in. */
export function guard(input: HTMLInputElement, chars: string | null | undefined): void {
  if (!chars) return;
  let allowed: RegExp;
  try { allowed = new RegExp(chars.startsWith('[') && chars.endsWith(']') ? chars : `[${chars}]`); } catch { warnOnce(`allowedCharPattern "${chars}" is no pattern`); return; }
  input.addEventListener('beforeinput', (e) => {
    if (!e.inputType?.startsWith('insert') || e.inputType === 'insertCompositionText' || !e.cancelable) return;
    const added = e.data || e.dataTransfer?.getData('text/plain') || '';
    if ([...added].some((c) => !allowed.test(c))) e.preventDefault();
  });
}

class TypedOperand implements Operand {
  readonly el: HTMLElement;
  private field: Field;
  /** What a model's value was written as, so that it is not read back from its text. */
  private wrote: { text: string; value: any } | null = null;

  constructor(private slot: Slot, private kind: 'text' | 'number', side: 'from' | 'to', on: Listener) {
    const { params } = slot;
    this.field = new Field({ kind: kind === 'number' && !typedAsText(params) ? 'number' : 'text', clear: () => { this.wrote = null; on.entered(); on.cleared(); }, changed: () => { this.wrote = null; on.entered(); on.changed(); }, search: true, autoComplete: params.browserAutoComplete });
    const { input, el } = this.field;
    if (kind === 'number') guard(input, params.allowedCharPattern);
    el.classList.add(`ag-filter-${side}`, 'ag-filter-filter');
    input.addEventListener('focus', on.entered);
    this.el = el;
  }
  private read(text: string | undefined): any {
    if (this.kind === 'text') return text || null;
    const { wrote, slot } = this;
    if (wrote && wrote.text === this.field.input.value) return wrote.value;
    const typed = text === undefined || text.trim() === '' ? null : text;
    const n = slot.params.numberParser ? slot.params.numberParser(typed, slot.common) : typed === null || typed.trim() === '-' ? null : parseFloat(typed);
    return n == null || Number.isNaN(Number(n)) ? null : n;
  }
  get value(): any { return this.read(this.field.value); }
  get raw(): any { return this.read(this.field.input.value); }
  get bad(): boolean { return this.kind === 'number' && !this.field.input.validity.valid; }
  get settled(): boolean { return true; }
  set(value: any, typed = false): void {
    const { numberFormatter } = this.kind === 'number' && !typed ? this.slot.params : {} as any;
    const text = numberFormatter ? numberFormatter(value, this.slot.common) : value;
    this.field.set(text == null ? '' : String(text));
    const now = this.field.input.value;
    this.wrote = this.kind === 'text' || typed || (now === '' && value !== null) ? null : { text: now, value };
    if (value === null || text === null) this.field.complain('');
  }
  complain(message: string): void { this.field.complain(message); }
  hint(placeholder: string, label: string): void { this.field.placeholder(placeholder); this.field.label(label); }
  get disabled(): boolean { return this.field.disabled; }
  set disabled(on: boolean) { this.field.disabled = on; }
  focus(): void { this.field.input.focus({ preventScroll: true }); }
}

/** A date of the filter's params, which may be one as text. */
const dateOf = (v: any): Date | null => (v instanceof Date ? v : readDate(v));

/** A date input: the browser's, or a component of the page's own. */
export class DateField {
  readonly el = div('ag-filter-filter');
  private field: Field | null = null;
  private own: any = null;
  private time: boolean;
  private reporting = 0;

  constructor(slot: Slot, on: Partial<Listener>, location: 'filter' | 'floatingFilter') {
    const { params, col } = slot;
    this.time = params.includeTime ?? false;
    const Own: any = col.colDef.dateComponent ?? col.grid.options.components?.agDateInput;
    if (Own) {
      const comp = typeof Own === 'string' ? col.grid.options.components?.[Own] : Own;
      this.own = new comp();
      this.own.init?.({ ...slot.common, ...col.colDef.dateComponentParams, onDateChanged: () => { on.entered?.(); on.changed?.(); }, onFocusIn: on.entered, filterParams: params, location });
      const gui = this.own.getGui();
      this.el = gui;
      return;
    }
    const field = this.field = new Field({ clear: () => { on.entered?.(); (on.cleared ?? on.changed)?.(); }, search: true, autoComplete: params.browserAutoComplete });
    field.el.classList.add('ag-date-filter');
    if (params.browserDatePicker ?? true) field.type(this.time ? 'datetime-local' : 'date');
    const { input } = field;
    if (this.time) input.step = '1';
    const min = dateOf(params.minValidDate) ?? (params.minValidYear ? readDate(`${String(params.minValidYear).padStart(4, '0')}-01-01`) : null);
    const max = dateOf(params.maxValidDate) ?? (params.maxValidYear ? readDate(`${String(params.maxValidYear).padStart(4, '0')}-12-31`) : null);
    if (min) input.min = dateText(min, this.time);
    if (max) input.max = dateText(max, this.time);
    // with a button to apply it, the floating filter waits until the date is done
    const waits = location === 'floatingFilter' && slot.byButton;
    let left = false;
    input.addEventListener('input', () => { if (waits) left = true; else { on.entered?.(); on.changed?.(); } });
    input.addEventListener('change', () => { if (waits) { left = false; on.changed?.(); } });
    input.addEventListener('focusout', () => { if (left) { left = false; on.changed?.(); } });
    input.addEventListener('focus', () => on.entered?.());
    this.el.append(field.el);
  }
  get value(): Date | null { return this.own ? this.own.getDate() ?? null : readDate(this.field!.input.value); }
  set value(d: Date | null) { if (this.own) this.own.setDate(d); else this.field!.set(d === null ? '' : dateText(d, this.time)); }
  get valid(): boolean { return this.own ? this.own.getValidity?.()?.valid ?? true : this.field!.input.validity.valid; }
  complain(message: string, now = false): void {
    clearTimeout(this.reporting);
    if (this.own) { this.own.setCustomValidity?.(message); return; }
    const { input } = this.field!;
    if (now) { this.field!.complain(message); return; }
    input.setCustomValidity(message);
    input.toggleAttribute('aria-invalid', message !== '');
    if (message) this.reporting = setTimeout(() => input.reportValidity(), 500) as unknown as number;
  }
  hint(placeholder: string, label: string): void {
    if (this.own) { this.own.setInputPlaceholder?.(placeholder); this.own.setInputAriaLabel?.(label); } else { this.field!.placeholder(placeholder); this.field!.label(label); }
  }
  get disabled(): boolean { return this.field?.disabled ?? false; }
  set disabled(on: boolean) { if (this.own) this.own.setDisabled?.(on); else this.field!.disabled = on; }
  get focused(): boolean { return this.el.contains((this.el.getRootNode() as Document).activeElement); }
  focus(): void { if (this.own) this.own.afterGuiAttached?.(); else this.field!.input.focus({ preventScroll: true }); }
  destroy(): void { clearTimeout(this.reporting); this.own?.destroy?.(); }
}

class DateOperand implements Operand {
  readonly el: HTMLElement;
  private date: DateField;
  constructor(private slot: Slot, side: 'from' | 'to', on: Listener) {
    this.date = new DateField(slot, on, 'filter');
    this.el = div(`ag-filter-${side} ag-filter-date-${side}`);
    this.el.append(this.date.el);
  }
  get raw(): any { return this.date.value; }
  get value(): any {
    const d = this.date.value;
    const { minValidDate, maxValidDate, minValidYear = 1000, maxValidYear = Infinity } = this.slot.params;
    const min = dateOf(minValidDate);
    const max = dateOf(maxValidDate);
    if (d === null || (min ? d < min : d.getUTCFullYear() < Number(minValidYear)) || (max ? d > max : d.getUTCFullYear() > Number(maxValidYear))) return null;
    return d;
  }
  get bad(): boolean { return !this.date.valid; }
  get settled(): boolean { return this.raw !== null; }
  set(value: any): void { this.date.value = value; if (!value) this.date.complain('', true); }
  complain(message: string, now?: boolean): void { this.date.complain(message, now); }
  hint(placeholder: string, label: string): void { this.date.hint(placeholder, label); }
  get disabled(): boolean { return this.date.disabled; }
  set disabled(on: boolean) { this.date.disabled = on; }
  focus(): void { this.date.focus(); }
  destroy(): void { this.date.destroy(); }
}

interface Condition { type: Dropdown; body: HTMLElement; inputs: [Operand, Operand]; join: { el: HTMLElement; and: Tick; or: Tick } | null }

const LIMITS: Record<string, string> = {
  strictMaxValueValidation: 'Must be less than ', strictMinValueValidation: 'Must be greater than ', maxValueValidation: 'Must be less than or equal to ', minValueValidation: 'Must be greater than or equal to ',
  maxDateValidation: 'Date must be before ', minDateValidation: 'Date must be after ', maxDateInclusiveValidation: 'Date must be on or before ', minDateInclusiveValidation: 'Date must be on or after ',
};

/** The form of a filter with conditions: for each a way to compare and up to two values, joined by AND or OR. */
export class ConditionForm implements FilterUi {
  readonly el: HTMLElement;
  private all: Condition[] = [];
  private most = 2;
  private always = 1;
  /** The last condition that is complete, or null when nobody has looked since the form was reset. */
  private done: number | null = null;

  constructor(private slot: Slot, private kind: SimpleKind, private choices: Choices) {
    const { params } = slot;
    this.el = div('ag-filter-body-wrapper ag-simple-filter-body-wrapper');
    this.most = Math.max(1, Math.floor(params.maxNumConditions ?? 2) || 1);
    this.always = Math.min(this.most, Math.max(1, Math.floor(params.numAlwaysVisibleConditions ?? 1) || 1));
    if (params.readOnly) this.el.tabIndex = -1;
    this.add();
    this.fill();
  }

  /** Once more: what is complete from the start makes room for another. */
  ready(): void { this.adjust(); }
  private get still(): boolean { return this.slot.params.readOnly === true; }
  private typeOf(c: Condition | undefined): string | null { return c ? this.choices.keys[c.type.at] ?? null : null; }
  private count(c: Condition): number { return this.choices.inputs(this.typeOf(c)); }

  // ── conditions come and go ───────────────────────────────────────────────────────────────────

  private add(): void {
    const { slot, kind, choices, el } = this;
    const { say } = slot;
    let join: Condition['join'] = null;
    if (this.all.length > 0) {
      const box = div('ag-filter-condition');
      const tick = (which: 'and' | 'or') => {
        const t = new Tick('radio-button', which === 'and' ? say('andCondition', 'AND') : say('orCondition', 'OR'), () => { if (t.on) { (which === 'and' ? join!.or : join!.and).on = false; if (!this.still) { this.joinAll(which === 'or'); this.changed(); } } });
        t.el.classList.add('ag-filter-condition-operator', `ag-filter-condition-operator-${which}`);
        box.append(t.el);
        return t;
      };
      join = { el: box, and: tick('and'), or: tick('or') };
      join.and.input.name = join.or.input.name = newId();
      join.or.on = slot.params.defaultJoinOperator === 'OR';
      join.and.on = !join.or.on;
      join.and.disabled = join.or.disabled = this.still || this.all.length > 1;
      el.append(box);
    }
    const type = new Dropdown(slot.popups, () => { this.all.forEach((c) => this.limits(c, false)); this.changed(); });
    type.el.classList.add('ag-filter-select');
    type.options(choices.keys.map((k) => (kind === 'date' && k === 'lessThan' ? say('before', 'Before') : kind === 'date' && k === 'greaterThan' ? say('after', 'After') : choices.label(k, say))));
    type.label(say('ariaFilteringOperator', 'Filtering operator'));
    const body = div('ag-filter-body', kind === 'date' ? undefined : 'presentation');
    const c = { type, body, join } as Partial<Condition> as Condition;
    const input = (side: 'from' | 'to'): Operand => {
      const on: Listener = { changed: () => this.changed(), cleared: () => this.changed(slot.byButton ? 'hold' : 'now'), entered: () => { if (c.inputs) this.limits(c, side === 'from'); } };
      return kind === 'date' ? new DateOperand(slot, side, on) : new TypedOperand(slot, kind, side, on);
    };
    c.inputs = [input('from'), input('to')];
    body.append(c.inputs[0].el, c.inputs[1].el);
    el.append(type.el, body);
    this.all.push(c);
    this.blank(c);
  }
  private blank(c: Condition): void {
    c.type.at = this.choices.keys.indexOf(this.choices.first);
    c.type.disabled = this.still || this.choices.keys.length < 2;
    for (const i of c.inputs) { i.set(null); i.disabled = this.still; }
  }
  private upTo(count: number): void { while (this.all.length < count) this.add(); }
  private fill(): void { if (!this.still) this.upTo(this.always); }
  private drop(from: number, count = Infinity): void {
    const gone = this.all.splice(from, count);
    for (const c of gone) { c.type.close(); c.type.el.remove(); c.body.remove(); c.join?.el.remove(); c.inputs.forEach((i) => i.destroy?.()); }
    const [first] = this.all;
    if (gone.length > 0 && first?.join) { first.join.el.remove(); first.join = null; }
  }
  /** Not while something in the form is still to be put right. */
  private prune(from: number, count?: number): boolean {
    if (this.wrong()) return false;
    this.drop(from, count);
    return true;
  }
  /** Half a date is not wrong: it is nothing yet. */
  private wrong(): boolean {
    return this.all.some((c) => c.inputs.slice(0, this.count(c)).some((i) => i.bad && i.settled));
  }
  private complete(c: Condition | undefined): boolean {
    const type = this.typeOf(c);
    return c !== undefined && type !== null && type !== 'empty' && c.inputs.slice(0, this.count(c)).every((i) => i.value !== null && !i.bad);
  }
  private get or(): boolean { return this.all[1]?.join ? this.all[1].join.or.on === true : this.slot.params.defaultJoinOperator === 'OR'; }
  private joinAll(or: boolean): void { for (const { join } of this.all) if (join) { join.or.on = or; join.and.on = !or; } }

  /** As soon as all conditions are complete there is an empty one to add; those left empty go. */
  private adjust(): void {
    const { or } = this;
    let last = -1;
    this.all.forEach((c, i) => { if (this.complete(c)) last = i; });
    if (this.all.every((c) => this.complete(c)) && this.all.length < this.most && !this.still) this.upTo(this.all.length + 1);
    else {
      const was = this.done ?? this.all.length - 2;
      if (last < was) {
        const gone = this.prune(was + 1);
        if (was - last - 1 > 0) this.prune(last + 1, was - last - 1);
        this.fill();
        if (!gone) last = was;
      }
    }
    this.done = last;
    this.dress(or);
  }
  /** Which conditions can be used yet, and which inputs show. */
  private dress(or: boolean): void {
    const { still, done, choices, slot: { say } } = this;
    this.all.forEach((c, at) => {
      const off = still || (at > 0 && at > (done ?? -1) + 1);
      const count = this.count(c);
      c.type.disabled = off || choices.keys.length < 2;
      if (c.join) c.join.and.disabled = c.join.or.disabled = off || at > 1;
      c.body.classList.toggle('ag-hidden', count === 0);
      c.inputs.forEach((i, n) => {
        i.el.classList.toggle('ag-hidden', n >= count);
        i.disabled = off;
        if (this.kind === 'date') { i.hint(say('dateFormatOoo', 'yyyy-mm-dd'), say('ariaFilterValue', 'Filter Value')); return; }
        const range = n === 0 && count > 1;
        i.hint(this.slot.placeholder(range ? 'inRangeStart' : n === 0 ? 'filterOoo' : 'inRangeEnd', this.typeOf(c)),
          range ? say('ariaFilterFromValue', 'Filter from value') : n === 0 ? say('ariaFilterValue', 'Filter Value') : say('ariaFilterToValue', 'Filter to Value'));
      });
    });
    this.joinAll(or);
  }

  /** Says so when a range begins after it ends. */
  private limits(c: Condition, from: boolean, now = false): void {
    if (this.kind === 'text') return;
    const [a, b] = c.inputs;
    let message = '';
    if (this.count(c) > 1) {
      const [x, y] = [a.raw, b.raw];
      const { inRangeInclusive: whole } = this.slot.params;
      if (x !== null && y !== null && (whole ? x > y : x >= y)) {
        const what = `${whole || this.kind === 'date' ? '' : 'strict'}${whole || this.kind === 'date' ? (from ? 'max' : 'min') : from ? 'Max' : 'Min'}${this.kind === 'date' ? `Date${whole ? 'Inclusive' : ''}` : 'Value'}Validation`;
        const other = String(from ? y : x);
        message = this.slot.say(what, LIMITS[what] + other, [other]);
      }
    }
    (from ? a : b).complain(message, now);
    (from ? b : a).complain('', now);
  }

  // ── models ───────────────────────────────────────────────────────────────────────────────────

  read(): ColumnFilterModel | null {
    const conditions = this.all.filter((c) => this.complete(c)).map((c) => this.modelOf(c));
    return conditions.length === 0 ? null : conditions.length === 1 || this.most < 2 ? conditions[0] : { filterType: this.kind, operator: this.or ? 'OR' : 'AND', conditions };
  }
  private modelOf(c: Condition): SimpleFilterModel {
    const { params } = this.slot;
    const type = this.typeOf(c)!;
    const values = c.inputs.slice(0, this.count(c)).map((i) => i.value);
    if (this.kind !== 'date') return { filterType: this.kind, type, ...(values.length > 0 && { filter: values[0] }), ...(values.length > 1 && { filterTo: values[1] }) };
    const time = params.includeTime ?? this.slot.col.dataType === null;
    const text = (d: Date | undefined) => (d === undefined ? null : params.useIsoSeparator && time ? dateText(d, true) : dateText(d, time).replace('T', ' '));
    return { dateFrom: text(values[0]), dateTo: text(values[1]), filterType: this.kind, type };
  }

  show(model: ColumnFilterModel | null): void {
    if (model === null) {
      this.drop(this.still ? 1 : this.always);
      this.all.forEach((c) => this.blank(c));
      this.joinAll(this.slot.params.defaultJoinOperator === 'OR');
      this.fill();
      this.done = null;
    } else {
      const conditions = (isCombined(model) ? model.conditions ?? [] : [model as SimpleFilterModel]).slice(0, this.most);
      this.drop(Math.max(1, conditions.length));
      this.upTo(conditions.length);
      if (isCombined(model)) this.joinAll(model.operator === 'OR');
      conditions.forEach((m, i) => {
        const c = this.all[i];
        c.type.at = this.choices.keys.indexOf(m.type!);
        const values = operands(this.kind, this.choices, m);
        c.inputs.forEach((x, n) => x.set(values[n] ?? null));
      });
      this.done = this.all.length - 1;
      this.fill();
    }
    this.all.forEach((c) => this.limits(c, false));
    this.adjust();
  }

  private changed(apply?: 'now' | 'hold', extra?: object): void {
    this.adjust();
    this.slot.edited(this.read(), !this.wrong(), apply, extra);
  }
  /** What someone entered in the floating filter takes the place of the first condition. */
  floated(type: string | null, value: any): void {
    this.all.forEach((c, at) => {
      c.type.at = this.choices.keys.indexOf(at === 0 && type !== null ? type : this.choices.first);
      c.inputs.forEach((i, n) => i.set(at === 0 && n === 0 ? value : null, true));
      this.limits(c, false);
    });
    this.changed('now', { afterFloatingFilter: true, afterDataChange: false });
  }

  attached(focus: boolean): void {
    this.dress(this.or);
    if (focus) {
      const [c] = this.all;
      if (this.still) this.el.focus({ preventScroll: true });
      else if (this.count(c) > 0) c.inputs[0].focus();
      else c.type.wrap.focus({ preventScroll: true });
    }
    this.all.forEach((c) => this.limits(c, false, true));
  }
  get stuck(): boolean { return this.wrong(); }
  /** What was not finished goes. */
  detached(): void {
    let last = -1;
    let left = -1;
    const { or } = this;
    let gone = false;
    for (let at = this.all.length - 1; at >= 0; at--) {
      if (this.complete(this.all[at])) { if (last === -1) last = left = at; continue; }
      if (at < last || (at >= this.always && !this.complete(this.all[at - 1]))) {
        const went = this.prune(at, 1);
        gone ||= went;
        if (went && at < last) left--;
      }
    }
    const before = this.all.length;
    this.fill();
    if (left === this.all.length - 1 && this.all.length < this.most && !this.still) this.add();
    this.done = left;
    if (this.all.length !== before || gone) this.dress(or);
  }
  destroy(): void { this.drop(0); }
}
