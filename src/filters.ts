import type { Column } from './columns';
import type { ColumnFilterModel, SimpleFilterModel } from './types';
import { warnOnce } from './warn';

type Kind = 'text' | 'number' | 'date';

/** Which provided filter a column has, or null when it cannot be filtered. */
export function filterKind(col: Column): Kind | null {
  const f = col.colDef.filter;
  if (f === 'agTextColumnFilter') return 'text';
  if (f === 'agNumberColumnFilter') return 'number';
  if (f === 'agDateColumnFilter') return 'date';
  if (f === true) return col.dataType === 'number' ? 'number' : col.dataType === 'date' || col.dataType === 'dateString' ? 'date' : 'text';
  if (f) warnOnce(`filter "${String(f)}" on column "${col.colId}" is not supported yet`);
  return null;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/;
/** Local time of a date, or of a string that starts like one. */
function toTime(v: any): number {
  if (v instanceof Date) return v.getTime();
  const m = typeof v === 'string' ? DAY.exec(v) : null;
  return m === null ? NaN : new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)).getTime();
}

const BLANKS: Record<string, string> = {
  equals: 'includeBlanksInEquals', notEqual: 'includeBlanksInNotEqual', inRange: 'includeBlanksInRange',
  lessThan: 'includeBlanksInLessThan', lessThanOrEqual: 'includeBlanksInLessThan',
  greaterThan: 'includeBlanksInGreaterThan', greaterThanOrEqual: 'includeBlanksInGreaterThan',
};
const isBlank = (v: any) => v == null || (typeof v === 'string' && v.trim() === '');

function scalar(m: SimpleFilterModel, params: any, a: number, b: number, order: (v: any, to: number) => number): (v: any) => boolean {
  const type = m.type ?? 'equals';
  if (type === 'blank') return isBlank;
  if (type === 'notBlank') return (v) => !isBlank(v);
  const blanks = params[BLANKS[type]] === true;
  const wrap = (f: (v: any) => boolean) => (v: any) => (v == null ? blanks : f(v));
  // a condition still missing its operand lets every value through
  if (Number.isNaN(a) || (type === 'inRange' && Number.isNaN(b))) return wrap(() => true);
  switch (type) {
    case 'equals': return wrap((v) => order(v, a) === 0);
    case 'notEqual': return wrap((v) => order(v, a) !== 0);
    case 'lessThan': return wrap((v) => order(v, a) < 0);
    case 'lessThanOrEqual': return wrap((v) => order(v, a) <= 0);
    case 'greaterThan': return wrap((v) => order(v, a) > 0);
    case 'greaterThanOrEqual': return wrap((v) => order(v, a) >= 0);
    case 'inRange': return wrap(params.inRangeInclusive ? (v) => order(v, a) >= 0 && order(v, b) <= 0 : (v) => order(v, a) > 0 && order(v, b) < 0);
  }
  return unknown(type);
}

function unknown(type: string): (v: any) => boolean {
  warnOnce(`filter type "${type}" is not supported yet; it lets every row through`);
  return () => true;
}

function text(m: SimpleFilterModel, params: any, col: Column): (v: any) => boolean {
  const type = m.type ?? 'contains';
  if (type === 'blank') return isBlank;
  if (type === 'notBlank') return (v) => !isBlank(v);
  const format: (s: any) => any = params.textFormatter ?? (params.caseSensitive ? (s: any) => s : (s: any) => (s == null ? null : String(s).toLowerCase()));
  const typed = m.filter == null ? null : params.trimInput ? String(m.filter).trim() : String(m.filter);
  const want = typed === null ? null : String(format(typed));
  if (want === null) return () => true;
  if (params.textMatcher)
    return (v) => params.textMatcher({ api: col.grid.api, context: col.grid.options.context, colDef: col.colDef, column: col, filterOption: type, value: v == null ? v : format(String(v)), filterText: want, textFormatter: params.textFormatter });
  const on = (missing: boolean, f: (s: string) => boolean) => (v: any) => (v == null ? missing : f(String(format(String(v)))));
  switch (type) {
    case 'contains': return on(false, (s) => s.includes(want));
    case 'notContains': return on(true, (s) => !s.includes(want));
    case 'equals': return on(false, (s) => s === want);
    case 'notEqual': return on(true, (s) => s !== want);
    case 'startsWith': return on(false, (s) => s.startsWith(want));
    case 'endsWith': return on(false, (s) => s.endsWith(want));
  }
  return unknown(type);
}

function condition(m: SimpleFilterModel, kind: Kind, col: Column): (v: any) => boolean {
  const params = col.colDef.filterParams ?? {};
  if (kind === 'text') return text(m, params, col);
  if (kind === 'number') {
    const num = (v: any) => (v == null || v === '' ? NaN : Number(v));
    return scalar(m, params, num(m.filter), num(m.filterTo), (v, to) => Number(v) - to);
  }
  const from = toTime(m.dateFrom);
  const to = toTime(m.dateTo);
  const compare = params.comparator;
  // a custom comparator says how the cell compares with the filter's date
  if (compare) return scalar(m, params, from, to, (v, t) => compare(new Date(t), v));
  // the cell's time of day counts, as in AG Grid: 13:00 on a day is after that day's date
  return scalar(m, params, from, to, (v, t) => toTime(v) - t);
}

/** A test for a column's value, from the filter model AG Grid documents. */
export function compileFilter(model: ColumnFilterModel, col: Column): (v: any) => boolean {
  const kind = filterKind(col)!;
  if (!('conditions' in model)) return condition(model, kind, col);
  const tests = model.conditions.map((m) => condition(m, kind, col));
  return model.operator === 'OR' ? (v) => tests.some((t) => t(v)) : (v) => tests.every((t) => t(v));
}
