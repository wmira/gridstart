import type { Column } from './columns';
import type { RowNode } from './node';
import type { GroupRowValueSetterDistributionEntry, GroupRowValueSetterDistributionOptions, GroupRowValueSetterFunc, GroupRowValueSetterOptions, GroupRowValueSetterParams } from './types';

type Way = 'uniform' | 'percentage' | 'increment' | 'overwrite';
interface Plan extends GroupRowValueSetterDistributionOptions { way: Way }

/** What says too little about the rows to be shared out, unless the page names it. */
const LOCKED = new Set(['count', 'min', 'max', 'first', 'last']);

/** What becomes of a new total in this column: how the rows below share it, or null when it cannot be edited. */
export function planFor<T>(column: Column<T>, setter: Column<T>['colDef']['groupRowValueSetter'] = column.colDef.groupRowValueSetter): GroupRowValueSetterFunc<T> | Plan | null {
  if (typeof setter === 'function') return setter;
  if (setter === false) return null;
  const options: GroupRowValueSetterOptions<T> = setter == null || setter === true ? {} : setter;
  const { aggFunc } = column.valueColumn ?? column;
  const locked = typeof aggFunc === 'string' && LOCKED.has(aggFunc);
  const usual: Way | null = aggFunc === null || aggFunc === 'avg' ? 'overwrite' : aggFunc === 'sum' ? 'uniform' : null;
  const read = (entry: GroupRowValueSetterDistributionEntry<T>, { precision, getValue, setValue }: Omit<GroupRowValueSetterDistributionOptions, 'distribution'>): GroupRowValueSetterFunc<T> | Plan | null => {
    if (typeof entry === 'function') return entry;
    if (entry == null || entry === false) return null;
    if (typeof entry === 'object') {
      const own = { precision: entry.precision ?? precision, getValue: entry.getValue ?? getValue, setValue: entry.setValue ?? setValue };
      return entry.distribution !== undefined ? read(entry.distribution, own) : usual && read(usual, own);
    }
    const way = entry === true ? usual ?? 'overwrite' : entry;
    return locked && way !== 'overwrite' ? null : { way, precision, getValue, setValue };
  };
  const { distribution, default: others } = options;
  const listed = typeof distribution === 'object' && distribution !== null;
  if (!listed && distribution !== undefined) return locked && distribution !== 'overwrite' ? null : read(distribution, options);
  const named = listed && typeof aggFunc === 'string' ? distribution[aggFunc] : undefined;
  if (named !== undefined) return read(named, options);
  if (!locked && others !== undefined && (listed || usual === null)) return read(others, options);
  return usual && read(usual, options);
}

/** Shares a group's new value out among what its total is made of. True if anything changed. */
export function distributeGroupValue<T = any>(params: GroupRowValueSetterParams<T>, options?: boolean | GroupRowValueSetterOptions<T>): boolean {
  return follow(planFor(params.column, options ?? true), params);
}

export function follow<T>(plan: GroupRowValueSetterFunc<T> | Plan | null, params: GroupRowValueSetterParams<T>): boolean {
  if (plan === null) return false;
  if (typeof plan === 'function') return plan(params) !== false;
  const { aggregatedChildren, api, colDef, column, context, newValue } = params;
  if (plan.way === 'increment' && params.oldValue != null && plain(params.oldValue) === plain(newValue)) return false;
  const about = (node: RowNode<T>) => ({ api, colDef, column, context, data: node.data, node, groupParams: params });
  const values = plan.way === 'overwrite' ? null : shares(plan.way, params, precisionOf(plan, colDef.cellEditorParams), (node) => (plan.getValue ? plan.getValue(about(node)) : column.held(node)));
  let changed = false;
  aggregatedChildren.forEach((node, i) => {
    const value = values === null ? newValue : values[i];
    if (plan.setValue ? plan.setValue({ ...about(node), value }) : node.setDataValue(column, value, 'data')) changed = true;
  });
  return changed;
}

/** How many decimals the rows get, or null for as many as it takes. */
function precisionOf({ precision }: Plan, editor: any): number | null {
  const p = precision ?? (typeof editor !== 'object' || editor === null ? undefined : editor.precision ?? (Number.isInteger(editor.step) ? 0 : undefined));
  return Number.isInteger(p) && p >= 0 ? p : null;
}

/** An amount to share out, or null for what is none. */
function amount(v: any): number | bigint | null {
  if (typeof v === 'bigint') return v;
  const n = typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}
const plain = (v: any): any => (typeof v === 'object' && v !== null && typeof v.toNumber === 'function' ? v.toNumber() : typeof v === 'object' && v !== null && 'value' in v ? v.value : v);

/** Everyone's share, or null when all are to get the new value as it is. With a precision they add up to what the total rounds to. */
function shares<T>(way: Way, { aggregatedChildren: nodes, column, newValue, oldValue }: GroupRowValueSetterParams<T>, precision: number | null, read: (node: RowNode<T>) => unknown): any[] | null {
  const total = amount(newValue);
  if (total === null) return null;
  // the sums below go for numbers and big integers alike, which only differ in how they are rounded
  const big = typeof total === 'bigint';
  const num = (v: any): any => {
    const x = plain(v);
    if (big) return typeof x === 'bigint' ? x : typeof x === 'number' && Number.isFinite(x) ? BigInt(Math.trunc(x)) : 0n;
    return typeof x === 'bigint' ? Number(x) : typeof x === 'number' && Number.isFinite(x) ? x : 0;
  };
  const avg = (column.valueColumn ?? column).aggFunc === 'avg';
  const n = num(nodes.length);
  const scale = 10 ** (precision ?? 0);
  const exact = !big && precision === null;
  const round = (x: any): any => (big || exact ? x : Math.round(x * scale) + 0);
  const back = (x: any): any => (big || exact ? x : x / scale);
  /** What is left over goes to the first ones, one each. */
  const spare = (left: any) => (i: number): any => (i < Math.abs(Number(left)) ? num(left < 0 ? -1 : 1) : num(0));
  const evenly = (sum: any): ((i: number) => any) => {
    if (exact) return () => sum / n;
    const each = big ? sum / n : Math.trunc(sum / n);
    const extra = spare(sum - each * n);
    return (i) => each + extra(i);
  };

  if (way === 'increment') {
    const old = num(oldValue);
    // for an average everyone goes up by as much as it does
    const share = exact && avg ? () => (total as any) - old : evenly(round(avg ? (total as any) * n : total) - round(avg ? old * n : old));
    return nodes.map((node, i) => {
      const [is, more] = [read(node), share(i)];
      return is == null && more === num(0) ? is : back(round(num(is) + back(more)));
    });
  }
  if (way !== 'uniform') {
    // an average counts for as many values as are in it, or would be
    const parts = nodes.map((node) => { const w = num(avg && node.group ? column.countIn(node) || node.getAggregatedChildren(column, true).length || 1 : 1); return { w, is: num(read(node)) * w }; });
    const sum = parts.reduce((s, p) => s + p.is, num(0));
    if (sum !== num(0)) {
      const goal = round(avg ? (total as any) * parts.reduce((s, p) => s + p.w, num(0)) : total);
      const cut = parts.map((p) => (big ? (p.is * goal) / sum : exact ? p.is * (goal / sum) : Math.round((p.is * goal) / sum)));
      const extra = exact ? () => 0 : spare(goal - cut.reduce((s, x) => s + x, num(0)));
      return parts.map((p, i) => back((cut[i] + extra(i)) / p.w));
    }
  }
  if (exact && avg) return nodes.map(() => total);
  const share = evenly(round(avg ? (total as any) * n : total));
  return nodes.map((_, i) => back(share(i)));
}
