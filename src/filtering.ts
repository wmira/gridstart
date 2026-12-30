import { readDate, type Column } from './columns';
import { ConditionForm, DateField, guard, typedAsText } from './filterform';
import { accepted, Choices, compile, describe, isCombined, trimmed, typeParams, type Say, type SimpleKind } from './filters';
import type { Grid } from './grid';
import { button, Field, icon, toggles } from './inputs';
import type { RowNode } from './node';
import { enterprise } from './modules';
import { Multi, MultiFloating } from './multifilter';
import { cycle, type Popups } from './popup';
import { QuickFilter } from './quickfilter';
import { isSet, sameChoice, SetForm, setParams, Values } from './setfilter';
import type { Place } from './tree';
import type { ColumnFilterModel, FilterModel, MultiFilterDef, SimpleFilterModel } from './types';
import { div } from './view';
import { warnOnce } from './warn';

export type FilterKind = SimpleKind | 'set' | 'multi' | 'custom';
type Test = (value: any, node: any) => boolean;
/** Comes with a change that began in the floating filter, which knows of it already. */
export interface Change { afterFloatingFilter?: boolean; afterDataChange?: boolean }

/** What a filter looks like in its popup. */
export interface FilterUi {
  readonly el: HTMLElement;
  read(): ColumnFilterModel | null;
  show(model: ColumnFilterModel | null): void;
  /** It was shown for the first time. */
  ready?(): void;
  /** Someone entered this in the floating filter. */
  floated?(type: string | null, value: any): void;
  attached(focus: boolean): void;
  /** Tab has nowhere to go but round in it. */
  edge?(back: boolean): void;
  /** It was emptied by a button. */
  reset?(): void;
  /** What there is to choose from changed. */
  refresh?(): void;
  /** False when there is something in it that is still to be put right, which then stays. */
  detached?(): void;
  /** Whether there is something wrong in it that is still to be put right, so that it has to stay as it is. */
  readonly stuck?: boolean;
  destroy(): void;
}
/** What a filter does with its models. */
interface Handler {
  accept(model: ColumnFilterModel): ColumnFilterModel | null;
  test(model: ColumnFilterModel): Test;
  text(model: ColumnFilterModel | null): string;
}

const NAMES: Record<string, FilterKind> = { agTextColumnFilter: 'text', agNumberColumnFilter: 'number', agDateColumnFilter: 'date', agSetColumnFilter: 'set', agMultiColumnFilter: 'multi' };
const TITLES: Record<string, string> = { text: 'Text Filter', number: 'Number Filter', date: 'Date Filter', set: 'Set Filter' };
const HINTS: Record<string, string> = { filterOoo: 'Filter...', inRangeStart: 'From', inRangeEnd: 'To' };
const BUTTONS: Record<string, string> = { apply: 'Apply', clear: 'Clear', reset: 'Reset', cancel: 'Cancel' };
const same = (a: any, b: any): boolean => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const usesApply = (params: any): boolean => params.buttons?.includes('apply') === true;
/** Whether two models come to the same thing, however they came about. */
/** Whether parameters say the same, however often a page writes them anew. Functions, and objects of a class, have to be the very same ones. */
function sameParams(a: any, b: any): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const kind = Object.getPrototypeOf(a);
  if (kind !== Object.getPrototypeOf(b) || (kind !== Object.prototype && kind !== Array.prototype)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => k in b && sameParams(a[k], b[k]));
}
function alike(a: ColumnFilterModel | null, b: ColumnFilterModel | null): boolean {
  if (isSet(a) || isSet(b)) return isSet(a) && isSet(b) && sameChoice(a, b);
  if (a === b || a === null || b === null || isCombined(a) !== isCombined(b)) return a === b;
  if (isCombined(a) && isCombined(b)) return a.operator === b.operator && a.conditions.length === b.conditions.length && a.conditions.every((m, i) => alike(m, b.conditions[i]));
  const parts = (m: SimpleFilterModel) => [m.type, m.filter ?? null, m.filterTo ?? null, m.dateFrom ?? null, m.dateTo ?? null];
  return same(parts(a as SimpleFilterModel), parts(b as SimpleFilterModel));
}

/** Which filter the definition of a column asks for: a class of the page's own or one of ours. */
function wanted(col: Column, part?: MultiFilterDef): { kind: FilterKind; Own: any } | null {
  let { filter }: any = part ?? col.colDef;
  if (!filter && !part) return null;
  if (filter && typeof filter === 'object') {
    if (filter.handler || filter.doesFilterPass) { warnOnce('filters with a handler of their own are not supported yet; using the column\'s default filter'); filter = true; }
    else filter = filter.component;
  }
  if (typeof filter === 'string') {
    const Own = col.grid.options.components?.[filter];
    if (Own) filter = Own;
    else if (NAMES[filter] && !(part && filter === 'agMultiColumnFilter')) return { kind: NAMES[filter], Own: null };
    else { warnOnce(`filter "${filter}" on column "${col.colId}" is not supported yet; using the default one`); filter = true; }
  }
  if (typeof filter === 'function') return { kind: 'custom', Own: filter };
  // in a multi filter the default is a text filter whatever the column has
  if (part) return { kind: 'text', Own: null };
  if (enterprise(col.grid, 'SetFilter') && !col.grid.options.suppressSetFilterByDefault) return { kind: 'set', Own: null };
  return { kind: col.dataType === 'number' ? 'number' : col.dataType === 'date' || col.dataType === 'dateString' ? 'date' : 'text', Own: null };
}

/** The filter of one column. */
export class Slot<T = any> {
  params: any;
  choices!: Choices;
  handler!: Handler;
  readonly popups: Popups;
  /** What a set filter has to choose from. */
  readonly values: Values<T> | null = null;
  /** What is in the form, as long as it has not been applied. */
  state: { model: ColumnFilterModel | null; valid: boolean } | null = null;
  /** What the form was last given, where a column left out of a model is not the same as one set to nothing. */
  given: ColumnFilterModel | null | undefined = null;
  /** A filter component of the page's own. */
  comp: any = null;
  /** What the page gets as the filter's instance. */
  readonly instance: any;
  private ui: FilterUi | null = null;
  private form: HTMLElement | null = null;
  private apply: HTMLButtonElement | null = null;
  private timer = 0;
  /** The filters in it, if it is made of several. */
  readonly multi: Multi<T> | null = null;
  close: ((e?: Event) => void) | null = null;
  /** Takes it out of the side bar, where it is shown. Gives what to say of that. */
  out: (() => () => void) | null = null;

  constructor(readonly filters: Filters<T>, readonly col: Column<T>, readonly kind: FilterKind, readonly Own: any, readonly up: Slot<T> | null = null, public nested: MultiFilterDef<T> | null = null, private at = 0) {
    this.popups = filters.grid.view.editing.popups;
    if (kind === 'set') this.values = new Values(filters, this);
    this.params = this.gather();
    if (kind === 'multi') {
      const multi = this.multi = new Multi<T>(this, (def, i) => { const want = wanted(col, def)!; return new Slot(filters, col, want.kind, want.Own, this, def, i); });
      this.handler = { accept: (m) => multi.accept(m), test: () => { const test = multi.test(); return (_, node) => test(node); }, text: (m) => multi.text(m) };
      this.instance = {
        filterType: 'multi', getModel: () => this.model, setModel: async (m: ColumnFilterModel | null) => { filters.put(col, m); }, isFilterActive: () => this.active,
        applyModel: () => multi.parts.map((p) => p.commit()).includes(true), doesFilterPass: ({ node }: { node: RowNode<T> }) => multi.test()(node),
        getModelFromUi: () => multi.entered, getModelAsString: (m: ColumnFilterModel | null) => multi.text(m), getFilterTitle: () => this.say('multiFilter', 'Multi Filter'),
        getChildFilterInstance: (i: number) => multi.parts[i]?.instance, getLastActiveFilterIndex: () => multi.last, getGui: () => this.gui,
      };
      return;
    }
    if (kind === 'custom') {
      const comp = this.comp = this.instance = new Own();
      comp.init?.({ ...this.common, ...this.params });
      this.handler = { accept: (m) => m, test: () => (_, node) => comp.doesFilterPass({ node, data: node.data }), text: (m) => comp.getModelAsString?.(m) ?? '' };
      return;
    }
    this.equip(kind);
    this.instance = {
      getModel: () => this.model,
      setModel: async (m: ColumnFilterModel | null) => { if (up) filters.putPart(this, m); else filters.put(col, m); },
      applyModel: () => this.commit(),
      isFilterActive: () => this.model !== null,
      doesFilterPass: ({ node }: { node: RowNode<T> }) => this.model === null || this.handler.test(this.model)(this.value(node), node),
      getModelFromUi: () => this.face.read(),
      getFilterTitle: () => this.say(`${kind}Filter`, TITLES[kind]),
      getModelAsString: (m: ColumnFilterModel | null) => this.handler.text(m),
      onFloatingFilterChanged: (type: string | null, value: any) => this.face.floated?.(type, value),
      getGui: () => this.gui,
    };
    const { values } = this;
    if (values) Object.assign(this.instance, {
      getFilterKeys: () => values.all().map((e) => e.key), getFilterValues: () => values.all().map((e) => e.value),
      setFilterValues: (list: any[]) => values.use([...list]), resetFilterValues: () => { values.use(null); }, refreshFilterValues: () => values.reload(),
      getMiniFilter: () => (this.face as SetForm).miniFilter,
      setMiniFilter: (text: string | null) => { (this.face as SetForm).search(text); this.common.filterModifiedCallback(); },
    });
  }
  private equip(kind: SimpleKind | 'set'): void {
    const { col, params, values } = this;
    if (values) {
      this.handler = { accept: (m) => values.accept(m), test: (m) => (isSet(m) ? values.test(m) : () => true), text: (m) => values.describe(m) };
      return;
    }
    if (kind === 'set') return;
    const choices = this.choices = new Choices(kind, params);
    this.handler = {
      accept: (m) => accepted(kind, choices, params, m),
      test: (m) => compile(kind, choices, params, col, m),
      text: (m) => describe(kind, choices, params, col, m, this.say),
    };
  }
  readonly say: Say = (key, fallback, values) => this.filters.grid.say(key, fallback, values);
  get common(): any { return this.filters.common(this.col, this.up ? this : undefined); }
  /** What says how it is to be. */
  get def(): MultiFilterDef<T> { return this.nested ?? this.col.colDef; }
  /** Whether nobody can change it from under the header. */
  get fixed(): boolean { return this.params.readOnly === true || this.up?.params.readOnly === true; }
  /** What it sees of a row. Objects are looked at the way they are shown. */
  value(node: RowNode<T>): any {
    const { col, def } = this;
    const own = def.filterValueGetter ?? col.colDef.filterValueGetter;
    const { trail } = this;
    if (trail !== null) return trail === 'tree' ? (node.row >= 0 ? col.grid.tree!.way(node.row) : node.getRoute()) ?? null : [...col.grid.groupWay(node), col.filterValue(node, own) ?? null];
    const v = col.filterValue(node, own);
    return col.dataType === 'object' && !own && this.kind !== 'set' ? col.format(v, node) : v;
  }
  /** What a list like that of the groups goes by instead of values: the way to a row in a tree, or by the groups it is in. */
  get trail(): 'tree' | 'groups' | null {
    if (this.kind !== 'set' || this.params.treeList !== true || !this.col.showsGroups) return null;
    return this.col.grid.tree !== null ? 'tree' : this.col.grid.levels.length > 0 ? 'groups' : null;
  }
  /** The one that is changing now, in it or itself. */
  get moving(): Slot<T> | null { return this.filters.mover; }
  get byButton(): boolean { return usesApply(this.params); }
  get model(): ColumnFilterModel | null {
    const own: any = this.filters.model[this.col.colId] ?? null;
    return this.up ? own?.filterModels?.[this.at] ?? null : own;
  }
  /** Whether it is on display. */
  get live(): boolean { return this.up ? this.up.live : this.close !== null || this.out !== null; }
  /** Closes what it is shown in. */
  shut(e?: Event): void { (this.up ?? this).close?.(e); }
  /** Filters of the page's own know themselves whether they filter anything. */
  get active(): boolean { return this.multi ? this.multi.active : this.comp ? this.comp.isFilterActive?.() === true : this.model !== null; }

  private gather(): any {
    const own: any = this.def.filterParams;
    const mine = typeof own === 'function' ? own(this.common) : own;
    return this.kind === 'multi' ? { ...mine } : { ...(this.kind === 'set' ? setParams(mine) : typeParams(this.col)), ...mine };
  }
  /** The definition may be another one. True if the filter is too. */
  refresh(): boolean {
    const next = this.gather();
    const before = this.params;
    if (this.multi) { this.params = next; return this.multi.refresh((def) => wanted(this.col, def)!); }
    const keys = new Set([...Object.keys(next), ...Object.keys(before)]);
    if ([...keys].every((k) => next[k] === before[k] || (typeof next[k] !== 'function' && same(next[k], before[k]) && !JSON.stringify(next[k] ?? null).includes('displayKey')))) return true;
    this.params = next;
    if (this.comp) return this.comp.refresh?.({ ...this.common, ...next }) !== false;
    this.equip(this.kind as SimpleKind);
    this.values?.use(null);
    if (this.ui !== null) {
      const { form } = this;
      const shown = this.state?.model ?? this.model;
      this.ui.destroy();
      this.ui = this.form = null;
      const { gui } = this;
      form?.replaceWith(gui);
      this.face.show(shown);
    }
    return true;
  }

  /** What to write in an empty input. */
  placeholder(key: string, type: string | null): string {
    const own = this.params.filterPlaceholder;
    const placeholder = this.say(key, HINTS[key]);
    return typeof own === 'function' ? own({ filterOptionKey: type, filterOption: this.choices.label(type, this.say), placeholder }) : typeof own === 'string' ? own : placeholder;
  }
  /** How long to wait for someone who is still typing. */
  get patience(): number {
    if (!this.byButton) return this.params.debounceMs ?? (this.kind === 'date' || this.kind === 'set' ? 0 : 500);
    if (this.params.debounceMs != null) warnOnce('debounceMs does nothing next to an apply button');
    return 0;
  }

  // ── the form ─────────────────────────────────────────────────────────────────────────────────

  private get face(): FilterUi {
    if (this.ui === null) {
      this.ui = this.values ? new SetForm(this, this.values) : new ConditionForm(this, this.kind as SimpleKind, this.choices);
      this.ui.show(this.model);
      this.ui.ready?.();
    }
    return this.ui;
  }
  get gui(): HTMLElement {
    if (this.comp) return this.comp.getGui();
    if (this.multi) return this.multi.gui;
    if (this.form !== null) return this.form;
    const { params, face } = this;
    const form = this.form = document.createElement('form');
    form.className = 'ag-filter-wrapper';
    form.append(face.el);
    form.addEventListener('submit', (e) => e.preventDefault());
    form.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.defaultPrevented || !this.byButton || this.params.readOnly || (e.target as Element).closest('button')) return;
      e.preventDefault();
      this.act('apply', e);
    });
    const names = [...new Set<string>(params.readOnly ? [] : params.buttons ?? [])].filter((n) => BUTTONS[n]);
    this.apply = null;
    if (names.length > 0) {
      const panel = div('ag-filter-apply-panel');
      for (const n of names) {
        const b = button('ag-button ag-standard-button ag-filter-apply-panel-button', this.say(`${n}Filter`, BUTTONS[n]), null, () => this.act(n));
        if (n === 'apply') { b.type = 'submit'; b.classList.add('ag-filter-apply-panel-apply-button'); this.apply = b; }
        b.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.act(n, e); } });
        panel.append(b);
      }
      form.append(panel);
    }
    return form;
  }
  act(what: string, e?: Event): void {
    const { closeOnApply } = this.params;
    clearTimeout(this.timer);
    this.timer = 0;
    if (what === 'apply') {
      this.settle(this.state ? this.state.model : this.model, {});
      if (closeOnApply) this.shut(e);
      return;
    }
    this.state = what === 'cancel' || what === 'reset' || !this.byButton ? null : { model: null, valid: true };
    this.face.reset?.();
    this.face.show(what === 'cancel' ? this.model : null);
    // a button says that it was pressed even if that changes nothing
    if (what === 'reset' || (what === 'clear' && !this.byButton)) this.filters.commit(this, null);
    if (what === 'cancel') { if (closeOnApply) this.shut(e); }
    else if (what === 'reset' && closeOnApply && this.byButton) this.shut();
    this.dress();
  }
  private dress(): void { if (this.apply) this.apply.disabled = this.state?.valid === false; }

  /** Someone changed something in the form. */
  edited(model: ColumnFilterModel | null, valid: boolean, how?: 'now' | 'hold', extra: Change = { afterFloatingFilter: false, afterDataChange: false }): void {
    this.state = { model, valid };
    this.dress();
    this.filters.grid.emit('filterModified', { column: this.col, filterInstance: (this.up ?? this).instance });
    if (!valid) return;
    clearTimeout(this.timer);
    this.timer = 0;
    if (how === 'now') this.commit(extra);
    else if (how !== 'hold' && !this.byButton) this.timer = setTimeout(() => { this.timer = 0; this.commit(); }, this.patience) as unknown as number;
  }
  /** Puts what is in the form to use. True if that changed anything. */
  commit(extra: Change = {}): boolean {
    const { state } = this;
    if (state === null || !state.valid || alike(state.model, this.model)) return false;
    this.settle(state.model, extra);
    return true;
  }
  private settle(entered: ColumnFilterModel | null, extra: Change): void {
    const model = this.params.trimInput && this.kind === 'text' ? trimmed(entered) : entered;
    if (!same(model, entered)) this.face.show(model);
    this.state = null;
    this.filters.commit(this, model, extra);
    this.dress();
  }
  /** The model was set from outside the form. */
  follow(): void {
    if (this.multi) { for (const p of this.multi.parts) { p.given = p.model; if (!p.comp) p.follow(); } return; }
    clearTimeout(this.timer);
    this.timer = 0;
    this.state = null;
    this.ui?.show(this.model);
    this.dress();
  }
  /** The values to choose from changed. */
  revalued(): void { if (this.live) this.ui?.refresh?.(); }
  edge(back: boolean): void { this.ui?.edge?.(back); }
  attached(container: string, focus = true): void {
    if (this.multi) this.multi.attached(container, focus);
    else if (this.comp) this.comp.afterGuiAttached?.({ container, hidePopup: () => this.shut(), suppressFocus: !focus });
    else this.face.attached(focus);
  }
  detached(): void {
    if (this.multi) { this.multi.detached(); return; }
    if (this.comp) { this.comp.afterGuiDetached?.(); return; }
    if (this.timer !== 0) { clearTimeout(this.timer); this.timer = 0; this.commit(); }
    const { face } = this;
    if (face.stuck) return;
    if (this.state !== null && (this.values !== null || this.state.model !== this.model)) face.show(this.model);
    this.state = null;
    face.detached?.();
    this.dress();
  }
  destroy(): void {
    this.close?.();
    this.out?.()();
    clearTimeout(this.timer);
    this.multi?.destroy();
    this.values?.destroy();
    this.ui?.destroy();
    this.comp?.destroy?.();
  }
}

/** What stands under a header in the floating filter row. */
export interface Floating { el: HTMLElement; follow(model: ColumnFilterModel | null, change: any): void; destroy?(): void }

/** Shows the filter in words, where it cannot be changed. */
function readOnly(slot: Slot, className = ''): Floating {
  const field = new Field();
  field.disabled = true;
  field.label(slot.say('ariaFilterInput', `${slot.col.title()} Filter Input`, [slot.col.title()]));
  const el = div(`ag-floating-filter-input${className}`, 'presentation');
  el.append(field.el);
  return { el, follow: (m) => field.set(slot.comp ? slot.comp.getModelAsString?.(m) ?? '' : slot.handler.text(m)) };
}

/** An input for the first value of the filter, as long as it takes only one. */
class TypedFloating implements Floating {
  readonly el = div('ag-floating-filter-input', 'presentation');
  private type: string | null;
  private field: Field;
  /** Stands in for a number input when there is something else than a number to show. */
  private words: Field | null = null;
  /** Something has been typed that the filter does not know of yet. */
  private typed = false;
  private timer = 0;

  constructor(private slot: Slot) {
    const { params, choices, say, col, kind } = slot;
    this.type = choices.first;
    const number = kind === 'number' && !typedAsText(params);
    const own = slot.def.floatingFilterComponentParams ?? {};
    const field = this.field = new Field({ kind: number ? 'number' : 'text', clear: () => { clearTimeout(this.timer); this.sync(); }, changed: () => { if (!slot.fixed) this.later(); }, autoComplete: own.browserAutoComplete ?? params.browserAutoComplete });
    const { input } = field;
    if (number) { this.words = new Field(); this.words.disabled = true; }
    if (kind === 'number') guard(input, params.allowedCharPattern);
    const label = say('ariaFilterInput', `${col.title()} Filter Input`, [col.title()]);
    const { filterPlaceholder } = own;
    const hint = filterPlaceholder === true ? slot.placeholder('filterOoo', this.type) : filterPlaceholder || null;
    for (const f of [field, this.words]) {
      if (!f) continue;
      f.label(label);
      f.placeholder(hint);
      f.search(hint !== null);
      this.el.append(f.el);
    }
    if (!slot.fixed) field.el.addEventListener('keydown', (e) => this.later(e));
    this.editable(this.fits(this.type));
  }
  private later(e?: KeyboardEvent): void {
    this.typed = true;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.sync(e), this.slot.patience) as unknown as number;
  }
  private fits(type: string | null | undefined): boolean { return !this.slot.fixed && type != null && this.slot.choices.inputs(type) === 1; }
  private editable(on: boolean): void {
    if (!this.words) { this.field.disabled = !on; return; }
    this.field.el.classList.toggle('ag-hidden', !on);
    this.words.el.classList.toggle('ag-hidden', on);
  }
  private sync(e?: KeyboardEvent): void {
    const { slot, field } = this;
    if (slot.byButton && e?.key !== 'Enter') return;
    this.typed = false;
    let value: string | undefined | null = field.value;
    if (slot.params.trimInput && value) { value = value.trim() || value; field.set(value); }
    if (slot.kind === 'number' && value) value = slot.params.numberParser ? slot.params.numberParser(value, slot.common) : Number.isNaN(parseFloat(value)) ? null : parseFloat(value) as any;
    slot.instance.onFloatingFilterChanged(this.type, value || (value as any) === 0 ? value : null);
  }
  follow(model: ColumnFilterModel | null, change: any): void {
    if (change?.afterFloatingFilter || change?.afterDataChange) return;
    const { slot, field, words } = this;
    const first = isCombined(model) ? model.conditions?.[0] : model as SimpleFilterModel | null;
    this.type = first ? first.type ?? null : slot.choices.first;
    this.editable(!isCombined(model) && this.fits(this.type));
    if (this.typed && field.el.contains((field.el.getRootNode() as Document).activeElement)) return;
    const text = slot.handler.text(model);
    field.set(text);
    words?.set(text);
    this.typed = false;
  }
  destroy(): void { clearTimeout(this.timer); }
}

class DateFloating implements Floating {
  readonly el = div('ag-floating-filter-input', 'presentation');
  private words = new Field();
  private box = div('ag-date-floating-filter-wrapper');
  private date: DateField;
  private type: string | null;
  private timer = 0;

  constructor(private slot: Slot) {
    const { say, col, choices } = slot;
    this.type = choices.first;
    this.words.disabled = true;
    this.words.label(say('ariaDateFilterInput', 'Date Filter Input'));
    const changed = () => { clearTimeout(this.timer); this.timer = setTimeout(() => slot.instance.onFloatingFilterChanged(this.type, this.date.value), slot.patience) as unknown as number; };
    this.date = new DateField(slot, { changed }, 'floatingFilter');
    this.date.hint('', say('ariaFilterInput', `${col.title()} Filter Input`, [col.title()]));
    this.box.append(this.date.el);
    this.el.append(this.words.el, this.box);
    this.date.disabled = slot.fixed;
    this.editable(this.fits(this.type));
  }
  private fits(type: string | null | undefined): boolean { return !this.slot.fixed && type != null && this.slot.choices.inputs(type) === 1; }
  private editable(on: boolean): void { this.words.el.classList.toggle('ag-hidden', on); this.box.classList.toggle('ag-hidden', !on); }
  follow(model: ColumnFilterModel | null, change: any): void {
    if (change?.afterFloatingFilter || change?.afterDataChange) return;
    const { slot } = this;
    const first = isCombined(model) ? model.conditions?.[0] : model as SimpleFilterModel | null;
    this.type = first ? first.type ?? null : slot.choices.first;
    const on = !isCombined(model) && this.fits(this.type);
    this.editable(on);
    if (!on) { this.date.value = null; this.words.set(slot.handler.text(model)); return; }
    if (first?.dateFrom) this.date.value = readDate(first.dateFrom);
    else this.date.value = null;
    this.words.set('');
  }
  destroy(): void { clearTimeout(this.timer); this.date.destroy(); }
}

/** A floating filter component of the page's own. */
function ownFloating(filters: Filters, slot: Slot, Own: any, open: () => void): Floating {
  const comp = new Own();
  comp.init?.({
    ...slot.common, filterParams: { ...slot.common, ...slot.params }, currentParentModel: () => slot.model,
    parentFilterInstance: (use: (instance: any) => void) => use(slot.instance), showParentFilter: open, ...slot.def.floatingFilterComponentParams,
  });
  return { el: comp.getGui(), follow: (m, change) => comp.onParentModelChanged?.(m, change), destroy: () => comp.destroy?.() };
}

/** A cell of the floating filter row. */
export interface FloatingCell<T = any> { el: HTMLElement; col: Column<T>; button: HTMLButtonElement; body: HTMLElement; made: any[]; inner: Floating | null; open: () => void }

/** All that filters rows: the filters of columns, the quick filter and the page's external one. */
export class Filters<T = any> {
  /** What each column is filtered by, for those that are. */
  model: FilterModel = {};
  readonly quick: QuickFilter<T>;
  private slots = new Map<string, Slot<T>>();
  private cells = new Map<Column<T>, FloatingCell<T>>();
  private buttons = new Map<Column<T>, HTMLElement>();
  private open: { slot: Slot<T>; container: string; source: HTMLElement; menu: HTMLElement } | null = null;
  /** The columns whose filter was used, in that order, which is the one they are told in. */
  private used = new Set<Column<T>>();
  /** The one that is changing now. */
  mover: Slot<T> | null = null;

  constructor(readonly grid: Grid<T>) { this.quick = new QuickFilter(grid, this); }

  destroy(): void {
    this.hide();
    for (const c of this.cells.values()) c.inner?.destroy?.();
    for (const s of this.slots.values()) s.destroy();
  }

  common(col: Column<T>, part?: Slot<T>): any {
    const { api, options: { context } } = this.grid;
    return {
      api, context, column: col, colDef: col.colDef,
      getValue: (node: RowNode<T>, column?: any) => (part && !column ? part.value(node) : this.value(column ? this.grid.column(column) ?? col : col, node)),
      doesRowPassOtherFilter: (node: RowNode<T>) => (part ? this.others(part) : this.rowTest(col))(node),
      filterChangedCallback: (extra?: object) => { const s = part ?? this.slots.get(col.colId); if (s) this.told(s, extra); },
      filterModifiedCallback: () => this.grid.emit('filterModified', { column: col, filterInstance: this.slots.get(col.colId)?.instance }),
    };
  }
  /** What a filter sees of a row. Objects are looked at the way they are shown. */
  value(col: Column<T>, node: RowNode<T>, own = false): any {
    // only its own filter knows of ways
    if (own && col.showsGroups) { const slot = this.slots.get(col.colId); if (slot && slot.trail !== null) return slot.value(node); }
    const v = col.filterValue(node);
    return col.dataType === 'object' && col.colDef.filter && !col.colDef.filterValueGetter && this.slots.get(col.colId)?.kind !== 'set' ? col.format(v, node) : v;
  }

  // ── columns ──────────────────────────────────────────────────────────────────────────────────

  allows(col: Column<T>): boolean { return !!col.colDef.filter; }
  slot(col: Column<T>): Slot<T> | null {
    const had = this.slots.get(col.colId);
    if (had?.col === col) return had;
    const want = wanted(col);
    if (want === null) return null;
    const slot = new Slot(this, col, want.kind, want.Own);
    this.slots.set(col.colId, slot);
    return slot;
  }
  /** The definitions changed. Returns the columns that are filtered another way because of that, and whether the filter itself went. */
  redefine(find: (id: string) => Column<T> | undefined): { col: Column<T>; gone: boolean }[] {
    const other: { col: Column<T>; gone: boolean }[] = [];
    for (const [id, slot] of this.slots) {
      const col = find(id);
      const want = col ? wanted(col) : null;
      const kept = col === slot.col && want !== null && want.kind === slot.kind && want.Own === slot.Own && slot.refresh();
      if (kept) {
        // the definition may read the rows in another way
        for (const s of slot.multi?.parts ?? [slot]) s.values?.recount();
        const { model } = slot;
        const next = model && slot.handler.accept(model);
        if (next !== model) { this.write(slot.col, next); slot.follow(); other.push({ col: slot.col, gone: false }); }
        continue;
      }
      if (slot.active) other.push({ col: slot.col, gone: true });
      if (this.used.has(slot.col)) this.grid.emit('filterDestroyed', { source: col === slot.col ? 'paramsUpdated' : 'columnChanged', column: slot.col });
      slot.destroy();
      this.slots.delete(id);
      this.used.delete(slot.col);
      this.write(slot.col, null);
    }
    for (const [c, cell] of this.cells) if (find(c.colId) !== c) { cell.inner?.destroy?.(); this.cells.delete(c); this.buttons.delete(c); }
    return other;
  }

  // ── models ───────────────────────────────────────────────────────────────────────────────────

  private write(col: Column<T>, model: ColumnFilterModel | null): void {
    if (model !== null) { this.model = { ...this.model, [col.colId]: model }; return; }
    const { [col.colId]: _, ...rest } = this.model;
    this.model = rest;
  }
  isActive(col: Column<T>): boolean { return this.slots.get(col.colId)?.active ?? col.colId in this.model; }
  get columnFilters(): boolean { return Object.keys(this.model).length > 0 || [...this.slots.values()].some((s) => s.active); }
  /** The columns filtered, with the test for each. */
  tests(): { col: Column<T>; test: Test }[] {
    const all = new Set([...Object.keys(this.model), ...[...this.slots.values()].filter((s) => s.active).map((s) => s.col.colId)]);
    return [...all].flatMap((id) => {
      const col = this.grid.known(id);
      const slot = col && this.slot(col);
      return slot && slot.active ? [{ col: col!, test: slot.handler.test(slot.model!) }] : [];
    });
  }
  /** Whether a row passes all there is, but for the filter of one column. With `totals` only those filters count that totals can pass as well. */
  rowTest(except?: Column<T>, totals = false): (node: RowNode<T>) => boolean {
    const { alwaysPassFilter, doesExternalFilterPass } = this.grid.options;
    const tests = this.tests().filter(({ col }) => col !== except && this.grid.filtersTotals(col) === totals);
    const quick = this.quick.rowTest(totals);
    const external = !totals && this.grid.externalFilter() ? doesExternalFilterPass : undefined;
    return (node) => {
      if (alwaysPassFilter?.(node) === true) return true;
      if (quick !== null && !quick(node)) return false;
      if (external !== undefined && !external(node)) return false;
      for (const { col, test } of tests) if (!test(this.value(col, node, true), node)) return false;
      return true;
    };
  }

  /** Whether a row in a tree passes, or with `total` a group of one, whose totals only count when filters look at these at all. */
  treeTest(part: 'all' | 'totals' | 'rest', total?: (node: RowNode<T>, c: Column<T>) => any): ((node: RowNode<T>) => boolean) | null {
    const { grid } = this;
    const { onTotals } = this.quick;
    const { alwaysPassFilter, doesExternalFilterPass, groupAggFiltering, context } = grid.options;
    const may = part === 'totals' && typeof groupAggFiltering === 'function' ? groupAggFiltering : null;
    const tests = this.tests().filter(({ col }) => part === 'all' || (col.aggFunc !== null) === (part === 'totals'));
    const quick = part !== 'all' && onTotals !== (part === 'totals') ? null : total ? this.quick.groupTest(total) : this.quick.rowTest();
    const external = part !== 'totals' && grid.externalFilter() ? doesExternalFilterPass : undefined;
    if (tests.length === 0 && quick === null && external === undefined) return null;
    return (node) => {
      if (alwaysPassFilter?.(node) === true) return true;
      if (may !== null && !may({ node, api: grid.api, context })) return false;
      if (quick !== null && !quick(node)) return false;
      if (external !== undefined && !external(node)) return false;
      return tests.every(({ col, test }) => (total && col.aggFunc !== null ? grid.totalsPass && test(total(node, col), node) : test(this.value(col, node, true), node)));
    };
  }

  /** Whether anything but the filter of one column keeps rows out. */
  narrows({ col: but, up }: Slot<T>): boolean { return (up !== null && up.multi!.active) || this.quick.rowTest() !== null || this.grid.externalFilter() || this.tests().some(({ col }) => col !== but && !this.grid.filtersTotals(col)); }
  /** Whether a row passes everything but one filter, which may be one of several on its column. */
  others(slot: Slot<T>): (node: RowNode<T>) => boolean {
    const rest = this.rowTest(slot.col);
    const beside = slot.up?.multi!.test(slot);
    const test = beside ? (node: RowNode<T>) => beside(node) && rest(node) : rest;
    const { grid } = this;
    const { tree } = grid;
    if (tree === null) return test;
    // in a tree it shows with those around it that pass
    const e = grid.synced();
    const known = new Map<Place, boolean>();
    const passes = (at: Place): boolean => {
      let is = known.get(at);
      if (is === undefined) {
        const node = at.row >= 0 ? grid.rows[at.row] : e.nodeAt(at) > 0 ? grid.groupNode(e.nodeAt(at)) : null;
        known.set(at, is = node !== null && test(node));
      }
      return is;
    };
    return (node) => { const at = tree.at(node.row); return at !== null && tree.near(at, passes, grid.options.excludeChildrenWhenTreeDataFiltering !== true); };
  }
  /** All filters there are, with those in others instead of these. */
  private *each(): Generator<Slot<T>> { for (const s of this.slots.values()) if (s.multi) yield* s.multi.parts; else yield s; }
  private *valued(): Generator<Slot<T>> { for (const s of this.each()) if (s.values) yield s; }
  /** A row came, or says something else. */
  rowIn(node: RowNode<T>): void {
    this.quick.forget(node);
    // where it goes in a tree is only known later
    for (const s of this.valued()) if (s.trail === 'tree') this.unplaced.add(node); else s.values!.touch(node);
  }
  private unplaced = new Set<RowNode<T>>();
  private grouped = '';
  /** Rows are where they belong in the tree by now, or the groups are other ones. */
  placed(): void {
    const { grid, grid: { tree } } = this;
    const grouped = tree !== null ? 'tree' : grid.levels.map((c) => c.colId).join();
    const other = grouped !== this.grouped;
    this.grouped = grouped;
    if (tree !== null && tree.turned.size > 0) {
      for (const row of tree.turned) { const node = grid.rows[row]; if (node && !node.destroyed) { this.quick.forget(node); this.unplaced.add(node); } }
      tree.turned.clear();
    }
    if (!other && this.unplaced.size === 0) return;
    for (const s of this.valued()) if (s.params.treeList === true && s.col.showsGroups) if (other) s.values!.recount(); else if (tree !== null) for (const node of this.unplaced) if (!node.destroyed) s.values!.touch(node);
    this.unplaced.clear();
  }
  rowOut(node: RowNode<T>): void { for (const s of this.valued()) s.values!.drop(node); }
  /** There are other values to choose from, so that a model may have some that are gone. */
  valuesMoved(slot: Slot<T>): void {
    const { model, col } = slot;
    const whole = slot.up ?? slot;
    if (this.slots.get(col.colId) !== whole) return;
    const next = model && slot.handler.accept(model);
    if (next !== model) this.keep(slot, next);
    slot.revalued();
    if (next !== model) this.grid.filterChanged([col], 'columnFilter');
    else if (model) this.cells.get(col)?.inner?.follow(whole.model, null);
  }
  private keep(slot: Slot<T>, model: ColumnFilterModel | null): void { this.write(slot.col, slot.up ? slot.up.multi!.with(slot, model) : model); }
  /** Sets the model of one of several filters on a column and tells nobody. */
  putPart(slot: Slot<T>, model: ColumnFilterModel | null): void {
    this.used.add(slot.col);
    slot.given = model;
    this.keep(slot, model && slot.handler.accept(model));
    slot.follow();
  }

  /** Sets the model of one column from the code and tells nobody. */
  put(col: Column<T>, model: ColumnFilterModel | null | undefined): boolean {
    const slot = this.slot(col);
    if (!slot) return false;
    this.used.add(col);
    const before = slot.model;
    const { state } = slot;
    let taken = model ?? null;
    if (slot.multi) {
      this.write(col, slot.multi.take(taken));
      slot.follow();
      return !same(before, slot.model);
    }
    if (slot.comp) {
      slot.comp.setModel?.(model ?? null);
      this.write(col, slot.comp.getModel?.() ?? null);
    } else {
      taken = model ? slot.handler.accept(model) : null;
      this.write(col, taken);
      // someone may be in the middle of something that is no model yet
      if (taken !== null || (state ? state.model : before ?? slot.given) !== (model ? taken : model) || state?.valid === false) slot.follow();
      slot.given = model;
    }
    // the filter made something else of it
    if (taken !== (model ?? null)) this.grid.filterChanged([col], 'columnFilter');
    return !same(before, slot.model);
  }
  setAll(model: FilterModel | null): void {
    const changed: Column<T>[] = [];
    const had = [...this.used];
    for (const col of had) if (this.put(col, model && model[col.colId])) changed.push(col);
    for (const [id, m] of Object.entries(model ?? {})) {
      if (had.some((c) => c.colId === id)) continue;
      const col = this.grid.filterable(id);
      if (!col) { warnOnce(`setFilterModel: there is no column "${id}"`); continue; }
      if (!this.allows(col)) { warnOnce(`setFilterModel: column "${id}" has no filter; set "filter" on its definition`); continue; }
      if (this.put(col, m)) changed.push(col);
    }
    if (changed.length > 0) this.grid.filterChanged(changed, 'api');
  }
  /** The model as it was entered, and applied. */
  commit(slot: Slot<T>, model: ColumnFilterModel | null, extra: Change = {}): void {
    this.used.add(slot.col);
    slot.given = model;
    this.keep(slot, model);
    this.changed(slot, extra);
  }
  /** A filter of the page's own says that it changed. */
  private told(slot: Slot<T>, extra: object = {}): void {
    if (slot.comp) this.keep(slot, slot.comp.getModel?.() ?? null);
    this.changed(slot, extra);
  }
  private changed(slot: Slot<T>, extra: object): void {
    this.mover = slot;
    this.grid.filterChanged([slot.col], 'columnFilter', extra);
    this.mover = null;
  }
  /** Tells the floating filters and the page's own filters that something is filtered another way. */
  announce(by: Column<T> | undefined, extra: object): void {
    const other = (s: Slot<T>) => s.col !== by || (s.up !== null && s !== this.mover);
    for (const s of this.valued()) { s.values!.narrowed(); if (other(s)) s.revalued(); }
    for (const col of this.used) this.cells.get(col)?.inner?.follow(this.slots.get(col.colId)?.model ?? null, { source: 'columnFilter', columns: [col], ...extra });
    for (const s of this.each()) if (other(s)) s.comp?.onAnyFilterChanged?.();
  }
  /** Drops the filter of a column, to be made anew when next asked for. */
  drop(col: Column<T>): void {
    const slot = this.slots.get(col.colId);
    if (!slot) return;
    const { active } = slot;
    slot.destroy();
    this.slots.delete(col.colId);
    this.used.delete(col);
    this.write(col, null);
    this.cells.get(col)?.inner?.destroy?.();
    this.cells.delete(col);
    this.grid.emit('filterDestroyed', { source: 'api', column: col });
    if (active) this.grid.filterChanged([col], 'api');
    else this.grid.view.headerChanged();
  }
  newRows(): void { for (const s of this.each()) s.comp?.onNewRowsLoaded?.(); }

  // ── the popup ────────────────────────────────────────────────────────────────────────────────

  hide(e?: Event): void { this.open?.slot.close?.(e); }
  /** The button that a filter is open under. */
  get openAt(): HTMLElement | null { return this.open?.source ?? null; }

  /** True if it is open now. */
  toggle(col: Column<T>, source: HTMLElement, container: string): boolean {
    const own = this.open?.source === source || this.grid.menus.openAt === source;
    this.hide();
    if (own) this.grid.menus.hide();
    else this.show(col, source, container);
    return !own;
  }
  /** Opens the filter under its button, or under the header where there is none. */
  show(col: Column<T>, button: HTMLElement, container: string): void {
    this.hide();
    const { grid } = this;
    grid.menus.hide();
    const { legacy } = grid.menus;
    if (legacy && grid.menus.tabbed && this.allows(col)) { grid.menus.tabs(col, button, true); return; }
    const slot = this.allows(col) ? this.slot(col) : null;
    if (!slot) { warnOnce(`column "${col.colId}" has no filter to show`); return; }
    this.used.add(col);
    const told = slot.out?.();
    const menu = div(legacy ? 'ag-menu' : 'ag-menu ag-filter-menu', 'presentation');
    const box = div('ag-filter');
    menu.setAttribute('aria-label', container === 'columnMenu' ? grid.say('ariaLabelColumnMenu', 'Column Menu') : grid.say('ariaLabelColumnFilter', 'Column Filter'));
    box.append(slot.gui);
    menu.append(box);
    // Tab goes round in it
    menu.addEventListener('keydown', (e) => cycle(menu, e, (back) => slot.edge(back)));
    const visible = (on: boolean) => grid.emit('columnMenuVisibleChanged', { visible: on, switchingTab: false, key: container, column: col, columnGroup: null });
    // under the text of a header without a button
    const pad = button.classList.contains('ag-header-cell') ? parseFloat(getComputedStyle(button).paddingLeft) : 0;
    const hide = slot.popups.add({
      el: menu, anchor: button, place: 'under', gap: legacy ? 0 : 4, nudge: legacy ? 0 : pad - 4, modal: true, toggles: true, type: container === 'columnMenu' ? 'columnMenu' : 'columnFilter', about: { column: col, node: null },
      closed: (e) => {
        const by = e ?? closing;
        const source = this.open?.source ?? button;
        source.classList.remove('ag-has-menu-open');
        this.open = slot.close = null;
        if (by instanceof KeyboardEvent && source.isConnected) source.closest<HTMLElement>('[tabindex]')?.focus({ preventScroll: true });
        slot.detached();
        grid.emit('filterClosed', { column: col });
        visible(false);
      },
    });
    let closing: Event | undefined;
    slot.close = (e) => { closing = e; hide(); };
    this.open = { slot, container, source: button, menu };
    button.classList.add('ag-has-menu-open');
    slot.attached(container);
    grid.emit('filterOpened', { column: col, source: 'COLUMN_MENU', eGui: box });
    told?.();
    visible(true);
  }
  /** Gives the filter to a menu that has it next to other things, until that says it is done with it. */
  lend(col: Column<T>, close: (e?: Event) => void): { el: HTMLElement; enter: () => void; back: () => void } | null {
    const slot = this.slot(col);
    if (!slot) return null;
    this.used.add(col);
    const told = slot.out?.();
    const el = div('ag-filter');
    el.append(slot.gui);
    slot.close = close;
    this.grid.emit('filterOpened', { column: col, source: 'COLUMN_MENU', eGui: el });
    told?.();
    return { el, enter: () => slot.attached('columnMenu'), back: () => { slot.close = null; slot.detached(); this.grid.emit('filterClosed', { column: col }); } };
  }
  /** Shows the filter in an element of the side bar's until `out` or until it is wanted elsewhere. */
  showIn(col: Column<T>, el: HTMLElement, focus: boolean, out: () => void): Slot<T> | null {
    const slot = this.slot(col);
    if (!slot) return null;
    slot.close?.();
    this.used.add(col);
    const box = div('ag-filter');
    box.append(slot.gui);
    el.replaceChildren(box);
    slot.out = () => {
      slot.out = null;
      slot.detached();
      el.replaceChildren();
      out();
      return () => this.grid.emit('filterClosed', { column: col });
    };
    slot.attached('toolPanel', focus);
    this.grid.emit('filterOpened', { column: col, source: 'TOOLBAR', eGui: box });
    return slot;
  }
  showFor(col: Column<T>): void {
    const { view } = this.grid;
    view.showColumn(col);
    view.paint();
    const source = this.under(col);
    if (source) this.show(col, source, 'columnFilter');
  }
  /** What a filter opened from the code belongs to. */
  private under(col: Column<T>): HTMLElement | undefined {
    const button = this.buttons.get(col);
    return button?.isConnected ? button : this.grid.view.heads.find((h) => h.column === col && !h.floating)?.el;
  }
  /** The header was drawn anew. */
  redrawn(): void {
    const { open } = this;
    if (!open) return;
    if (!open.source.isConnected) {
      const next = open.container === 'floatingFilter' ? this.cells.get(open.slot.col)?.button : this.under(open.slot.col);
      if (!next?.isConnected) return;
      open.source = next;
      open.slot.popups.move(open.menu, next);
    }
    open.source.classList.add('ag-has-menu-open');
  }

  // ── in the header ────────────────────────────────────────────────────────────────────────────

  /** The button in a column's header that opens its filter, unless there is one under it. */
  headerButton(col: Column<T>): HTMLElement | null {
    const { colDef: d } = col;
    if (!this.allows(col) || this.grid.menus.legacy || d.suppressHeaderFilterButton || (d.floatingFilter && !d.suppressFloatingFilterButton)) return null;
    let el = this.buttons.get(col);
    if (!el) {
      const made = el = document.createElement('span');
      el.className = 'ag-header-icon ag-header-cell-filter-button';
      el.setAttribute('aria-hidden', 'true');
      el.append(icon('filter'));
      toggles(el, () => this.toggle(col, made, 'columnFilter'));
      this.buttons.set(col, el);
    }
    el.classList.toggle('ag-filter-active', this.isActive(col));
    return el;
  }
  /** Shows next to a column's name that it is filtered, where there is no button for its filter to show it. */
  mark(col: Column<T>): HTMLElement | null {
    if (!(this.grid.menus.legacy || col.colDef.suppressHeaderFilterButton) || !this.isActive(col)) return null;
    const el = document.createElement('span');
    el.className = 'ag-header-icon ag-header-label-icon ag-filter-icon';
    el.setAttribute('aria-hidden', 'true');
    el.append(icon('filter'));
    return el;
  }
  /** What stands in the floating filter row for a column. It is the same element each time, for the sake of what is being typed. */
  floating(col: Column<T>): FloatingCell<T> {
    let cell = this.cells.get(col);
    if (!cell) {
      const el = div('ag-header-cell ag-floating-filter', 'gridcell');
      const body = div('ag-floating-filter-full-body', 'presentation');
      const wrap = div('ag-floating-filter-button ag-hidden', 'presentation');
      const b = button('ag-button ag-floating-filter-button-button', '', this.grid.say('ariaFilterMenuOpen', 'Open Filter Menu'));
      toggles(b, () => this.toggle(col, b, 'floatingFilter'));
      b.tabIndex = -1;
      b.append(icon('filter'));
      wrap.append(b);
      el.append(body, wrap);
      cell = { el, col, body, button: b, made: [], inner: null, open: () => this.show(col, col.colDef.suppressFloatingFilterButton ? body : b, 'floatingFilter') };
      this.cells.set(col, cell);
    }
    const d = col.colDef;
    const on = !!d.filter && !!d.floatingFilter;
    const slot = on ? this.slot(col) : null;
    const made = [slot, slot?.params, d.floatingFilterComponent, d.floatingFilterComponentParams, slot && col.title()];
    if (cell.made.length === 0 || made.some((x, i) => (i === 1 || i === 3 ? !sameParams(x, cell!.made[i]) : x !== cell!.made[i]))) {
      const focused = cell.body.contains((cell.body.getRootNode() as Document).activeElement);
      if (slot?.active) this.used.add(col);
      cell.inner?.destroy?.();
      cell.made = made;
      cell.inner = slot && this.makeFloating(slot, cell);
      cell.body.replaceChildren(...(cell.inner ? [cell.inner.el] : []));
      if (slot && slot.active) cell.inner!.follow(slot.model, null);
      if (focused) [...cell.body.querySelectorAll<HTMLInputElement>('input:not(:disabled)')].find((i) => i.getClientRects().length > 0)?.focus();
    }
    const hides = d.suppressFloatingFilterButton === true;
    cell.body.className = hides ? 'ag-floating-filter-full-body' : 'ag-floating-filter-body';
    cell.button.parentElement!.classList.toggle('ag-hidden', hides || !on);
    cell.button.classList.toggle('ag-filter-active', !hides && on && !this.grid.menus.legacy && this.isActive(col));
    return cell;
  }
  private makeFloating(slot: Slot<T>, cell: FloatingCell<T>): Floating {
    const { floatingFilterComponent: own } = slot.def;
    const Own = typeof own === 'string' ? this.grid.options.components?.[own] : own;
    if (Own) return ownFloating(this, slot, Own, () => cell.open());
    if (slot.multi) return new MultiFloating(slot, (part) => this.makeFloating(part, cell));
    if (slot.kind === 'custom') return readOnly(slot);
    if (slot.kind === 'set') return readOnly(slot, ' ag-set-floating-filter-input');
    return slot.kind === 'date' ? new DateFloating(slot) : new TypedFloating(slot);
  }
}
