import { readDate, type Column } from './columns';
import type { ColumnFilterModel, CombinedFilterModel, FilterOptionDef, SimpleFilterModel } from './types';
import { warnOnce } from './warn';

/** What the filters with conditions know about models: which ones they take, what those let through and how they read. */
export type SimpleKind = 'text' | 'number' | 'date';
/** Looks up a text of the grid's, in the page's own language if it has one for it. */
export type Say = (key: string, fallback: string, values?: string[]) => string;
type Test = (value: any, node: any) => boolean;

export const isCombined = (m: ColumnFilterModel | null): m is CombinedFilterModel => (m as any)?.operator != null;

const LABELS: Record<string, string> = {
  empty: 'Choose one', equals: 'Equals', notEqual: 'Does not equal', lessThan: 'Less than', greaterThan: 'Greater than', inRange: 'Between',
  lessThanOrEqual: 'Less than or equal to', greaterThanOrEqual: 'Greater than or equal to', contains: 'Contains', notContains: 'Does not contain',
  startsWith: 'Begins with', endsWith: 'Ends with', blank: 'Blank', notBlank: 'Not blank', before: 'Before', after: 'After',
  yesterday: 'Yesterday', today: 'Today', tomorrow: 'Tomorrow', last7Days: 'Last 7 Days', lastWeek: 'Last Week', thisWeek: 'This Week', nextWeek: 'Next Week',
  last30Days: 'Last 30 Days', lastMonth: 'Last Month', thisMonth: 'This Month', nextMonth: 'Next Month', last90Days: 'Last 90 Days',
  lastQuarter: 'Last Quarter', thisQuarter: 'This Quarter', nextQuarter: 'Next Quarter', lastYear: 'Last Year', thisYear: 'This Year',
  yearToDate: 'Year To Date', nextYear: 'Next Year', last6Months: 'Last 6 Months', last12Months: 'Last 12 Months', last24Months: 'Last 24 Months',
};
const OPTIONS: Record<SimpleKind, string[]> = {
  text: ['contains', 'notContains', 'equals', 'notEqual', 'startsWith', 'endsWith', 'blank', 'notBlank'],
  number: ['equals', 'notEqual', 'greaterThan', 'greaterThanOrEqual', 'lessThan', 'lessThanOrEqual', 'inRange', 'blank', 'notBlank'],
  date: ['equals', 'notEqual', 'lessThan', 'greaterThan', 'inRange', 'blank', 'notBlank'],
};

// ── ranges of days that go along with today ────────────────────────────────────────────────────

/** The day the week begins on where the page is read, 0 being Sunday. */
function weekStart(): number {
  try {
    const locale: any = new Intl.Locale(navigator.languages?.[0] ?? navigator.language);
    return (locale.getWeekInfo?.().firstDay ?? locale.weekInfo?.firstDay ?? 1) % 7;
  } catch { return 1; }
}
/** From its first day up to, but not including, its last. */
const PRESETS: Record<string, (y: number, m: number, d: number, day: number) => [Date, Date]> = (() => {
  const at = (y: number, m: number, d: number) => new Date(y, m, d);
  const days = (from: number, to: number) => (y: number, m: number, d: number): [Date, Date] => [at(y, m, d + from), at(y, m, d + to)];
  const week = (by: number) => (y: number, m: number, d: number, day: number): [Date, Date] => { const start = d - ((day - weekStart() + 7) % 7) + by * 7; return [at(y, m, start), at(y, m, start + 7)]; };
  const month = (by: number) => (y: number, m: number): [Date, Date] => [at(y, m + by, 1), at(y, m + by + 1, 1)];
  const quarter = (by: number) => (y: number, m: number): [Date, Date] => { const start = m - (m % 3) + by * 3; return [at(y, start, 1), at(y, start + 3, 1)]; };
  const year = (by: number) => (y: number): [Date, Date] => [at(y + by, 0, 1), at(y + by + 1, 0, 1)];
  const months = (n: number) => (y: number, m: number, d: number): [Date, Date] => [at(y, m - n, d), at(y, m, d + 1)];
  return {
    today: days(0, 1), yesterday: days(-1, 0), tomorrow: days(1, 2), thisWeek: week(0), lastWeek: week(-1), nextWeek: week(1),
    thisMonth: month(0), lastMonth: month(-1), nextMonth: month(1), thisQuarter: quarter(0), lastQuarter: quarter(-1), nextQuarter: quarter(1),
    thisYear: year(0), lastYear: year(-1), nextYear: year(1), yearToDate: (y, m, d) => [at(y, 0, 1), at(y, m, d + 1)],
    last7Days: days(-7, 1), last30Days: days(-30, 1), last90Days: days(-90, 1), last6Months: months(6), last12Months: months(12), last24Months: months(24),
  };
})();
const NO_INPUTS = new Set(['empty', 'blank', 'notBlank', ...Object.keys(PRESETS)]);

// ── the options a filter offers ────────────────────────────────────────────────────────────────

/** The ways to compare that a filter offers, those of the page's own among them. */
export class Choices {
  readonly keys: string[];
  readonly first: string;
  private own = new Map<string, FilterOptionDef>();

  constructor(kind: SimpleKind, params: any) {
    const read = (options: (string | FilterOptionDef | null)[]) => {
      const keys = new Set<string>();
      for (const o of options) {
        if (o == null) continue;
        if (typeof o === 'string') { keys.add(o); continue; }
        if (o.displayKey == null || o.displayName == null || o.predicate == null) { warnOnce('a filter option needs a displayKey, a displayName and a predicate'); continue; }
        keys.add(o.displayKey);
        this.own.set(o.displayKey, o);
      }
      return [...keys];
    };
    let keys = read(params.filterOptions ?? OPTIONS[kind]);
    if (keys.length === 0) { warnOnce('a filter needs at least one of its options; using them all'); keys = read(OPTIONS[kind]); }
    this.keys = keys;
    if (params.defaultOption != null && !keys.includes(params.defaultOption)) warnOnce(`defaultOption "${params.defaultOption}" is none of the filter's options`);
    this.first = keys.includes(params.defaultOption) ? params.defaultOption : keys[0];
  }
  has(type: string | null | undefined): boolean { return type != null && this.keys.includes(type); }
  custom(type: string | null | undefined): FilterOptionDef | undefined { return this.own.get(type!); }
  /** How many values an option asks for. */
  inputs(type: string | null | undefined): number {
    const own = this.custom(type);
    if (own) return Math.max(0, Math.min(Math.trunc(own.numberOfInputs ?? 1), 2));
    return NO_INPUTS.has(type!) ? 0 : type === 'inRange' ? 2 : 1;
  }
  label(type: string | null | undefined, say: Say): string {
    const own = this.custom(type);
    if (own) return say(own.displayKey, own.displayName);
    return type == null ? '' : say(type, LABELS[type] ?? type);
  }
}

// ── values and what they are compared with ─────────────────────────────────────────────────────

export const isBlank = (v: any): boolean => v == null || (typeof v === 'string' && v.trim() === '');
const numeric = (v: any): number | null => (v == null || Number.isNaN(Number(v)) ? null : v);

/** The values a condition has, as many as its option asks for. */
export function operands(kind: SimpleKind, choices: Choices, m: SimpleFilterModel): any[] {
  const all = kind === 'text' ? [m.filter || null, m.filterTo || null] : kind === 'number' ? [numeric(m.filter), numeric(m.filterTo)] : [readDate(m.dateFrom), readDate(m.dateTo)];
  return all.slice(0, choices.inputs(m.type));
}

const BLANKS: Record<string, string> = {
  equals: 'includeBlanksInEquals', notEqual: 'includeBlanksInNotEqual', inRange: 'includeBlanksInRange',
  lessThan: 'includeBlanksInLessThan', lessThanOrEqual: 'includeBlanksInLessThan',
  greaterThan: 'includeBlanksInGreaterThan', greaterThanOrEqual: 'includeBlanksInGreaterThan',
};
const orderNumbers = (filter: any, cell: any): number => Number(cell) - Number(filter);
const time = (v: any): number => (typeof v === 'string' ? readDate(v)?.getTime() ?? NaN : Number(v));
const orderDates = (filter: Date | null, cell: any): number => time(cell) - Number(filter);

function unknown(type: any, passes: boolean): Test {
  warnOnce(`filter type "${type}" is not known; it lets ${passes ? 'every row' : 'no row'} through`);
  return () => passes;
}

/** Numbers and dates. */
function scalar(kind: SimpleKind, params: any, type: string, values: any[]): Test {
  if (type === 'blank') return isBlank;
  if (type === 'notBlank') return (v) => !isBlank(v);
  const own = kind === 'date' ? params.comparator : undefined;
  const order: (filter: any, cell: any) => number = own ?? (kind === 'date' ? orderDates : orderNumbers);
  const valid: (v: any) => boolean = kind === 'number' ? (v) => !Number.isNaN(Number(v)) : own || params.isValidDate ? params.isValidDate ?? (() => true) : (v) => !Number.isNaN(time(v));
  const blanks = params[BLANKS[type]] === true;
  const test = (f: (v: any) => boolean): Test => (v) => (isBlank(v) ? blanks : valid(v) ? f(v) : type === 'notEqual');
  const preset = kind === 'date' ? PRESETS[type] : undefined;
  if (preset) {
    const now = new Date();
    const [from, to] = preset(now.getFullYear(), now.getMonth(), now.getDate(), now.getDay());
    return test((v) => order(new Date(from), v) >= 0 && order(new Date(to), v) < 0);
  }
  const [a, b] = values;
  // without a value to compare with, everything counts as equal to it
  const by = (v: any) => (a == null ? 0 : order(a, v));
  switch (type) {
    case 'equals': return test((v) => by(v) === 0);
    case 'notEqual': return test((v) => by(v) !== 0);
    case 'lessThan': return test((v) => by(v) < 0);
    case 'lessThanOrEqual': return test((v) => by(v) <= 0);
    case 'greaterThan': return test((v) => by(v) > 0);
    case 'greaterThanOrEqual': return test((v) => by(v) >= 0);
    case 'inRange': return test(params.inRangeInclusive ? (v) => by(v) >= 0 && order(b, v) <= 0 : (v) => by(v) > 0 && order(b, v) < 0);
  }
  return unknown(type, true);
}

const TEXTS: Record<string, (s: string, want: string) => boolean> = {
  contains: (s, want) => s.includes(want), notContains: (s, want) => !s.includes(want), equals: (s, want) => s === want,
  notEqual: (s, want) => s !== want, startsWith: (s, want) => s.startsWith(want), endsWith: (s, want) => s.endsWith(want),
};

function text(params: any, col: Column, type: string, values: any[]): Test {
  if (type === 'blank') return isBlank;
  if (type === 'notBlank') return (v) => !isBlank(v);
  const { textFormatter, textMatcher, caseSensitive } = params;
  const { api, options: { context } } = col.grid;
  const common = { api, context, colDef: col.colDef, column: col };
  const own = textFormatter && ((s: any) => (s == null ? null : textFormatter(s, { ...common, source: 'columnFilter' })));
  const format: (v: any) => any = own ?? ((v) => (v == null ? null : caseSensitive ? String(v) : String(v).toLowerCase()));
  const matches = TEXTS[type];
  if (!textMatcher && !matches) return unknown(type, false);
  const wants = values.map(format);
  const missing = type === 'notEqual' || type === 'notContains';
  return (v, node) => {
    if (v == null) return missing;
    const value = format(v);
    return wants.some((filterText) => (textMatcher
      ? textMatcher({ ...common, node, data: node?.data, filterOption: type, value, textFormatter: own, source: 'columnFilter', filterText })
      : filterText != null && value != null && matches(String(value), String(filterText))));
  };
}

function condition(kind: SimpleKind, choices: Choices, params: any, col: Column, m: SimpleFilterModel): Test {
  const values = operands(kind, choices, m);
  const own = choices.custom(m.type)?.predicate;
  if (own && values.every((v) => v != null)) {
    const { api, options: { context } } = col.grid;
    const at = { api, context, column: col, colDef: col.colDef, source: 'columnFilter' as const };
    return (v) => Boolean(own(values, v, at));
  }
  return kind === 'text' ? text(params, col, m.type!, values) : scalar(kind, params, m.type!, values);
}

/** A test for a column's values from a model that `accepted` let through. */
export function compile(kind: SimpleKind, choices: Choices, params: any, col: Column, model: ColumnFilterModel): Test {
  if (!isCombined(model)) return condition(kind, choices, params, col, model as SimpleFilterModel);
  const tests = (model.conditions ?? []).map((m) => condition(kind, choices, params, col, m));
  return model.operator === 'OR' && tests.length > 0 ? (v, n) => tests.some((t) => t(v, n)) : (v, n) => tests.every((t) => t(v, n));
}

/** The value of another kind of filter as this one would have it, or null when it cannot. */
function translated(kind: SimpleKind, v: any): any {
  if (kind === 'date') return null;
  if (kind === 'text') return typeof v === 'string' ? v || null : typeof v === 'number' && Number.isFinite(v) ? String(v) : null;
  if (typeof v !== 'string') return typeof v === 'number' && Number.isFinite(v) ? v : null;
  return /^\s*[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?\s*$/i.test(v) && Number.isFinite(Number(v)) ? Number(v) : null;
}

/** The model as a filter takes it, or null when there is something in it that the filter does not offer. */
export function accepted(kind: SimpleKind, choices: Choices, params: any, model: ColumnFilterModel): ColumnFilterModel | null {
  const combined = isCombined(model);
  let conditions = (combined ? model.conditions : [model as SimpleFilterModel]) ?? [];
  const most = typeof params.maxNumConditions === 'number' ? Math.max(1, Math.floor(params.maxNumConditions) || 1) : Infinity;
  let same = model.filterType === kind && conditions.length <= most;
  conditions = conditions.slice(0, most);
  const own: SimpleFilterModel[] = [];
  for (const m of conditions) {
    if (!choices.has(m.type)) return null;
    const from = m.filterType ?? model.filterType;
    let next = m.filterType === kind ? m : { ...m, filterType: kind };
    const count = from == null || from === kind ? 0 : choices.inputs(m.type);
    if (count > 0) {
      next = { ...next, filter: translated(kind, m.filter) };
      if (count > 1) next.filterTo = translated(kind, m.filterTo);
      if (next.filter === null || next.filterTo === null) return null;
    }
    same &&= next === m;
    own.push(next);
  }
  if (same) return model;
  return own.length === 1 ? { ...own[0], filterType: kind } : { ...model, filterType: kind, ...(combined && model.conditions && { conditions: own }) } as ColumnFilterModel;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export { MONTHS };
/** A date in the page's own format, such as D MMM YYYY. */
export function dateIn(d: Date, format = 'YYYY-MM-DD'): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const nth = (n: number) => `${n}${n > 3 && n < 21 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
  const [y, m, day, wd] = [d.getFullYear(), d.getMonth(), d.getDate(), d.getDay()];
  const parts: Record<string, string> = {
    YYYY: String(y).padStart(4, '0').slice(-4), YY: String(y).padStart(4, '0').slice(-2), Y: String(y), MMMM: MONTHS[m], MMM: MONTHS[m].slice(0, 3), MM: two(m + 1), Mo: nth(m + 1), M: String(m + 1),
    Do: nth(day), DD: two(day), D: String(day), dddd: DAYS[wd], ddd: DAYS[wd].slice(0, 3), dd: DAYS[wd].slice(0, 2), do: nth(wd), d: String(wd),
  };
  return format.replace(/YYYY|YY|Y|MMMM|MMM|MM|Mo|M|Do|DD|D|dddd|ddd|dd|do|d/g, (p) => parts[p]);
}

/** A model in words, as a floating filter shows one that cannot be edited there. */
export function describe(kind: SimpleKind, choices: Choices, params: any, col: Column, model: ColumnFilterModel | null, say: Say): string {
  if (!model) return '';
  if (isCombined(model)) return (model.conditions ?? []).map((m) => describe(kind, choices, params, col, m, say)).join(` ${model.operator === 'AND' ? say('andCondition', 'AND') : say('orCondition', 'OR')} `);
  const { type } = model as SimpleFilterModel;
  if (type === 'blank' || type === 'notBlank') return say(type, type);
  const inputs = choices.inputs(type);
  if (choices.custom(type) && inputs === 0) return choices.label(type, say).trim() || type!.trim();
  const m = model as SimpleFilterModel;
  let [from, to] = [m.filter, m.filterTo];
  let show = (v: any): string => String(v);
  if (kind === 'date') {
    [from, to] = [readDate(m.dateFrom), readDate(m.dateTo)];
    if (from === null && to === null) return type == null ? '' : say(type, LABELS[type] ?? type);
    show = (v) => (v === null ? 'null' : dateIn(v, params.inRangeFloatingFilterDateFormat));
  } else if (kind === 'number' && params.numberFormatter) {
    const { api, options: { context } } = col.grid;
    show = (v) => params.numberFormatter(v ?? null, { api, context, column: col, colDef: col.colDef, source: 'columnFilter' }) ?? '';
  }
  return type === 'inRange' || inputs === 2 ? `${show(from)}-${show(to)}` : from != null ? show(from) : String(type);
}

/** Spaces around what was typed do not count, unless there is nothing else. */
export function trimmed(model: ColumnFilterModel | null): ColumnFilterModel | null {
  if (!model) return model;
  const trim = (v: any) => (typeof v === 'string' ? v.trim() || v : v);
  const one = (m: SimpleFilterModel): SimpleFilterModel => ({ ...m, ...(m.filter && { filter: trim(m.filter) }), ...(m.filterTo && { filterTo: trim(m.filterTo) }) });
  return isCombined(model) ? { ...model, conditions: model.conditions.map(one) } : one(model as SimpleFilterModel);
}

const BOOLEANS: (string | FilterOptionDef)[] = [
  'empty',
  { displayKey: 'true', displayName: 'True', predicate: (_, v) => v, numberOfInputs: 0 },
  { displayKey: 'false', displayName: 'False', predicate: (_, v) => v === false, numberOfInputs: 0 },
];
const realDate = (v: any): boolean => v instanceof Date && !Number.isNaN(v.getTime());

/** What a filter goes by when the page does not say, by the type of the column's values. */
export function typeParams(col: Column): object {
  switch (col.dataType) {
    case 'boolean': return { maxNumConditions: 1, debounceMs: 0, filterOptions: BOOLEANS };
    case 'date': return { isValidDate: realDate };
    case 'dateString': return { comparator: (filter: Date, v: any) => (v == null ? -1 : Math.sign(orderDates(filter, v)) || 0), isValidDate: (v: any) => typeof v === 'string' && readDate(v) !== null };
  }
  return {};
}
