/**
 * Random adds, removals, moves, edits, sorts, filters, groupings and expand/collapse through the
 * engine, compared after every flush with a naive reference that does it all again from scratch.
 *
 * With no arguments, every case runs in its own process, in parallel. `bun test/engine.ts 3` runs one;
 * COVER=1 also counts how often each internal path ran, and SEED=n tries other random edits.
 */
import { Engine, compareValues, footOf, isFoot, nodeOf, type GroupLayout, type AggSpec, type Compare, type SortSpec } from '../src/engine';

interface Case {
  rows: number; edits: number; flushes: number; view: number; distinct: number;
  /** Share of flushes that change the sort, filter or grouping. */
  churn: number;
  groups?: number[]; adds?: number; drain?: boolean; wild?: boolean;
  /** How many keys each column has that may be pivoted by. */
  pivots?: number[];
  /** Total rows, hidden headers and rows outside of groups. */
  layouts?: boolean;
  /** Totals that ignore the filter, and groups that pass it for all their rows. */
  whole?: boolean;
}
const cases: Case[] = [
  { rows: 3, edits: 2, flushes: 4000, view: 6, distinct: 3, churn: 0.05, adds: 2 },
  { rows: 60, edits: 6, flushes: 3000, view: 12, distinct: 8, churn: 0.03, adds: 3 },
  { rows: 3000, edits: 300, flushes: 500, view: 30, distinct: 50, churn: 0.02, adds: 20 },
  { rows: 4000, edits: 700, flushes: 400, view: 30, distinct: 1e6, churn: 0.01, drain: true },
  { rows: 20000, edits: 600, flushes: 60, view: 45, distinct: 1e6, churn: 0.02, adds: 50 },
  { rows: 14, edits: 3, flushes: 4000, view: 14, distinct: 4, churn: 0.03, adds: 2, groups: [3, 2, 2] },
  { rows: 300, edits: 12, flushes: 1500, view: 30, distinct: 30, churn: 0.02, adds: 4, groups: [4, 6, 3] },
  { rows: 4000, edits: 120, flushes: 200, view: 40, distinct: 1000, churn: 0.02, adds: 10, groups: [5, 300, 4] },
  { rows: 500, edits: 60, flushes: 2000, view: 30, distinct: 1e6, churn: 0.001, groups: [3, 4, 2] },
  // comparators that contradict themselves: any order goes, but no row may get lost
  { rows: 800, edits: 60, flushes: 400, view: 30, distinct: 40, churn: 0.03, adds: 5, wild: true },
  { rows: 10, edits: 3, flushes: 4000, view: 12, distinct: 4, churn: 0.05, adds: 2, groups: [3, 2], pivots: [2, 2] },
  { rows: 250, edits: 12, flushes: 1200, view: 20, distinct: 30, churn: 0.03, adds: 4, groups: [4, 5, 2], pivots: [5, 3] },
  { rows: 3000, edits: 200, flushes: 150, view: 30, distinct: 1e6, churn: 0.03, adds: 10, groups: [8, 20], pivots: [6, 9] },
  { rows: 400, edits: 40, flushes: 1500, view: 20, distinct: 1e6, churn: 0.002, groups: [3, 4], pivots: [7] },
  { rows: 12, edits: 3, flushes: 6000, view: 16, distinct: 4, churn: 0.05, adds: 2, groups: [3, 2, 2], layouts: true },
  { rows: 200, edits: 10, flushes: 2500, view: 30, distinct: 30, churn: 0.03, adds: 4, groups: [4, 40, 3], layouts: true },
  { rows: 40, edits: 6, flushes: 2500, view: 20, distinct: 30, churn: 0.03, adds: 3, groups: [3, 9], pivots: [3], layouts: true },
  { rows: 14, edits: 3, flushes: 5000, view: 20, distinct: 12, churn: 0.05, adds: 2, groups: [3, 2, 2], layouts: true, whole: true },
  { rows: 250, edits: 8, flushes: 2000, view: 40, distinct: 60, churn: 0.03, adds: 4, groups: [4, 30, 3], layouts: true, whole: true },
];

const only = process.argv[2];
if (only === undefined) {
  const jobs = cases.map((_, i) => String(i));
  let bad = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift())
      if ((await Bun.spawn([process.execPath, import.meta.path, job], { stdout: 'inherit', stderr: 'inherit' }).exited) !== 0) bad++;
  }));
  console.log(bad ? `${bad} engine cases FAILED` : 'engine: all ok');
  process.exit(bad ? 1 : 0);
}
const calls: Record<string, number> = {};
if (process.env.COVER) {
  const proto = Engine.prototype as any;
  for (const k of ['rebuild', 'refile', 'split', 'shrink', 'insert', 'unfile', 'join', 'leave', 'change', 'rescanNode', 'rescanCell', 'addCell', 'runCustom', 'resortKids', 'growNodes', 'setAllOpen']) {
    const f = proto[k];
    calls[k] = 0;
    proto[k] = function (...a: unknown[]) { calls[k]++; return f.apply(this, a); };
  }
}

let rebuilds = 0;
const rebuild = (Engine.prototype as any).rebuild;
(Engine.prototype as any).rebuild = function () { rebuilds++; return rebuild.call(this); };

const c = cases[Number(only)];
let s = 1000 + Number(only) + 100 * Number(process.env.SEED ?? 0);
const r = () => {
  s = (s + 0x6d2b79f5) >>> 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (n: number) => Math.floor(r() * n);

// columns: cents, whole number, text, date, then the group columns; any of them may be missing
const GROUP = 4;
type Row = { id: number; ord: number; v: any[] };
const word = () => ['', 'a', 'ab', 'abc', 'abcd', 'abcde', 'Zed', 'éa', 'zz'][int(9)] + (r() < 0.5 ? int(c.distinct) : '');
const value = (col: number, low: boolean): any => {
  if (r() < 0.05) return r() < 0.5 ? null : undefined;
  if (col === 0) return Math.round((low ? r() * 3 : r() * c.distinct) * 100) / 100;
  if (col === 1) return int(low ? 2 : c.distinct) - 2;
  if (col === 2) return word();
  if (col === 3) return new Date(int(c.distinct) * 1000);
  return int([...(c.groups ?? []), ...(c.pivots ?? [])][col - GROUP]);
};
const PIVOT = GROUP + (c.groups?.length ?? 0);
const COLS = PIVOT + (c.pivots?.length ?? 0);
const fresh = (): any[] => Array.from({ length: COLS }, (_, col) => value(col, false));

const e = new Engine();
const byRow = new Map<number, Row>();
let model: Row[] = [];
const add = (ord: number) => {
  const x: Row = { id: -1, ord, v: fresh() };
  model.push(x);
  x.id = pendingAdd(x);
};
const pendingAdd = (x: Row) => {
  const id = e.addRow(x.ord);
  if (byRow.has(id)) throw new Error('row number in use');
  byRow.set(id, x);
  return id;
};
const at = (row: number) => byRow.get(row)!;
for (let i = 0; i < c.rows; i++) add(i);

/** `path`: by the total of that column in one pivot column. */
type Sort = { col: number; dir: 1 | -1; compare: Compare | null; path?: string };
type Agg = { col: number; kind: AggSpec['kind'] };
let sorts: Sort[] = [], pass: ((x: Row) => boolean) | null = null, groupCols: number[] = [], aggs: Agg[] = [], openLevels = 0;
let pivotCols: number[] = [], hidden = false;
/** Total rows by path, '' for the grand total. */
/** Groups that nothing sorts come by their keys, backwards. */
let backwards = false;
const birth = (a: { path: string; first: number }, b: { path: string; first: number }) => {
  const [x, y] = [a, b].map((g) => { const key = g.path.slice(g.path.lastIndexOf('/') + 1); return layout.loose ? key.slice(key.indexOf(' ') + 1) : key; });
  return (backwards && x !== y ? (x < y ? 1 : -1) : 0) || a.first - b.first;
};
let layout = { feet: 0, grand: 0, hideOpen: false, solo: 0, loose: false };
const footFor = (path: string, level: number) => (layout.feet === 3 ? (path.length * 7 + level) % 3 : layout.feet);
function applyLayout() {
  const { grand, hideOpen, solo, loose } = layout;
  const pathTo = (node: number): string => { const p = e.parentOf(node), key = loose ? `${e.levelOf(node)} ${e.keyOfNode(node)}` : e.keyOfNode(node); return p === 0 ? key : `${pathTo(p)}/${key}`; };
  const made: GroupLayout = { foot: (node) => (node === 0 ? grand : footFor(pathTo(node), e.levelOf(node))), hideOpen, solo, loose, root: grand > 0, always: false, order: backwards ? (a, b) => { const x = e.keyOfNode(a), y = e.keyOfNode(b); return x < y ? 1 : x > y ? -1 : 0; } : null };
  e.setLayout(made);
}
/** 0: totals of what passes, 1: of everything, 2: of everything, and a group that has enough passes for all its rows. */
let whole = 0, enough = 0;
const groupPasses = (n: any) => has(n) && num(n) > enough;
function applyFilter() {
  const row = pass && ((id: number) => pass!(at(id)));
  if (whole < 2) e.setFilter(row);
  else e.setFilter((id) => at(id).v[1] !== 0, null, { row: row ?? (() => false), group: (n) => aggs.length > 0 && groupPasses(e.aggValue(n, 0)) });
}
const passes = (x: Row) => {
  if (whole < 2) return pass === null || pass(x);
  return x.v[1] !== 0 && ((pass !== null && pass(x)) || (aggs.length > 0 && chain(x).some(({ path }, level) => goodGroup(path, level))));
};
let good = new Map<string, boolean>();
const goodGroup = (path: string, level: number) => {
  if (!good.has(path)) good.set(path, groupPasses(total(model.filter((x) => chain(x)[level]?.path === path), aggs[0], level)));
  return good.get(path)!;
};
/** Pivot columns by their keys, as the engine last numbered them. */
let columns = new Map<string, number>();
let columnsSeen = -1;
const toggled = new Map<string, boolean>();

const last = (xs: any[]) => (xs.length ? xs[xs.length - 1] : null);
// the last digit of a sum may differ from the model's, which must not show in its length
const lengthOf = (v: any) => (typeof v === 'number' ? v.toFixed(4) : String(v ?? '')).length;
const byLength: Compare = (a, b) => lengthOf(a) - lengthOf(b);
const wild: Compare = (a, b) => (a > b ? 1 : 0) || (((String(a).length * 7) % 3) - 1);

function applySorts() {
  // a column that is gone has no number to sort by
  sorts = sorts.filter((x) => x.path === undefined || columns.has(x.path));
  e.setSorts(sorts.map((x): SortSpec => ({
    dir: x.dir, compare: x.compare, value: (row) => (x.path === undefined ? at(row).v[x.col] : undefined),
    column: x.path === undefined ? -1 : columns.get(x.path)!, agg: aggs.findIndex((a) => a.col === x.col), levels: groupCols.flatMap((g, l) => (g === x.col ? [l] : [])),
  })));
}
const keyText = (v: any) => (v == null ? '' : String(v));
function applyGroups(reset: boolean) {
  e.setGroups(groupCols.map((col) => ({ value: (row) => at(row).v[col], key: keyText })), aggs.map((a) => ({ kind: a.kind, value: (row) => at(row).v[a.col] })), openLevels, reset);
}

interface Line { foot?: boolean; row: Row | null; path: string; level: number; open: boolean; count: number; totals: any[]; first: number; members?: Row[] }
const num = (v: any) => (v instanceof Date ? v.getTime() : v);
const has = (v: any) => typeof v === 'number' || v instanceof Date;
const pivotPath = (x: Row, depth = pivotCols.length) => pivotCols.slice(0, depth).map((g) => keyText(x.v[g])).join('/');
/** Which columns there are, each with its shorter paths: in the order their keys were first seen. */
const seenColumns = new Map<string, number>();
const columnsOf = (xs: Row[]) => {
  const paths = new Set<string>();
  for (const x of xs) for (let d = 1; d <= pivotCols.length; d++) paths.add(`${d}:${pivotPath(x, d)}`);
  return [...paths].sort((p, q) => seenColumns.get(p)! - seenColumns.get(q)!);
};
const inColumn = (xs: Row[], path: string) => { const d = Number(path[0]); return xs.filter((x) => `${d}:${pivotPath(x, d)}` === path); };
const cell = (xs: Row[], a: Agg, level: number, path: string): any => {
  // a function gets a value for each child group, also for those with nothing under these keys
  if (typeof a.kind === 'function' && level < groupCols.length - 1)
    return last(groupsIn(xs.slice().sort((p, q) => p.ord - q.ord), level + 1).map((g) => cell(g.members, a, level + 1, path)));
  const ys = inColumn(xs, path);
  return ys.length === 0 ? null : total(ys, a, level);
};
function engineColumns(): Map<string, number> {
  const out = new Map<string, number>();
  const visit = (at: number, path: string, d: number) => {
    for (const x of e.columnsIn(at)) {
      const p = d === 1 ? e.keyOfColumn(x) : `${path}/${e.keyOfColumn(x)}`;
      out.set(`${d}:${p}`, x);
      visit(x, p, d + 1);
    }
  };
  if (pivotCols.length > 0) visit(-1, '', 1);
  return out;
}
/** A group's level, or -1 for the root. */
function total(xs: Row[], a: Agg, level: number): any {
  if (typeof a.kind === 'function') {
    const src = xs.slice().sort((p, q) => p.ord - q.ord);
    return last(level === groupCols.length - 1 ? src.map((x) => x.v[a.col]) : groupsIn(src, level + 1).map((g) => total(g.members, a, level + 1)));
  }
  if (a.kind === 'count') return xs.length;
  const vs = xs.map((x) => x.v[a.col]).filter(has).map(num);
  if (vs.length === 0) return null;
  if (a.kind === 'min') return vs.reduce((p, q) => Math.min(p, q));
  if (a.kind === 'max') return vs.reduce((p, q) => Math.max(p, q));
  const sum = a.col === 0 ? vs.reduce((p, q) => p + Math.round(q * 100), 0) / 100 : vs.reduce((p, q) => p + q);
  return a.kind === 'avg' ? sum / vs.length : sum;
}
/** When each group came to be, which is where it stays among equals. */
const seen = new Map<string, number>();
let births = 0;
/** Rows the engine has filed before. */
let filed = new Set<Row>();
const blank = (path: string) => Number(path.slice(path.lastIndexOf('/') + 1) === '');
/** The groups a row is in, from the top. */
const chain = (x: Row): { path: string; level: number }[] => {
  const out: { path: string; level: number }[] = [];
  groupCols.forEach((g, level) => {
    const key = keyText(x.v[g]);
    if (layout.loose && key === '') return;
    const name = layout.loose ? `${level} ${key}` : key;
    out.push({ path: out.length === 0 ? name : `${out[out.length - 1].path}/${name}`, level });
  });
  return out;
};
function groupsIn(xs: Row[], level: number) {
  const by = new Map<string, Row[]>();
  for (const x of xs) {
    const p = chain(x)[level]?.path;
    if (p === undefined) continue;
    if (by.has(p)) by.get(p)!.push(x);
    else by.set(p, [x]);
  }
  return [...by].map(([path, members]) => ({ path, members, first: seen.get(path)! })).sort((a, b) => blank(a.path) - blank(b.path) || birth(a, b));
}
/** What a group's totals are of. */
const counted = (path: string, level: number, xs: Row[]) => (whole === 0 ? xs : model.filter((x) => chain(x)[level]?.path === path));
const footLine = (path: string, level: number, xs: Row[], all = whole === 0 ? xs : model): Line => ({ foot: true, row: null, path, level, open: false, count: xs.length, totals: aggs.map((a) => total(all, a, path === '' ? -1 : level)), first: 0, members: xs });
function lines(xs: Row[], level: number, out: Line[]): Line[] {
  const { grand } = layout;
  const all = linesIn(xs, level, []);
  if (level > 0 || grand === 0 || all.length === 0 || (hidden && groupCols.length === 0)) return linesIn(xs, level, out);
  if (grand === 1) out.push(footLine('', 0, xs));
  linesIn(xs, level, out);
  if (grand === 2) out.push(footLine('', 0, xs));
  return out;
}
function linesIn(xs: Row[], level: number, out: Line[]): Line[] {
  if (hidden && groupCols.length === 0) {
    if (model.length > 0) out.push({ row: null, path: '', level: 0, open: false, count: xs.length, totals: aggs.map((a) => total(xs, a, -1)), first: 0, members: xs });
    return out;
  }
  let loose = layout.loose ? xs.filter((x) => chain(x).length === level) : level === groupCols.length ? xs : [];
  if (loose.length > 0 || level === groupCols.length) {
    const cmp = (a: Row, b: Row) => {
      for (const q of sorts) {
        if (q.path !== undefined) continue;
        const n = q.compare ? q.compare(a.v[q.col], b.v[q.col], 0, 0) : compareValues(a.v[q.col], b.v[q.col]);
        if (n) return n * q.dir;
      }
      return a.ord - b.ord;
    };
    loose = loose.slice().sort(cmp);
  }
  // rows that are in none of the groups go in among them by what both sort by, before those that are equal
  const own = (n: number) => { for (const x of loose.splice(0, n)) out.push({ row: x, path: '', level, open: false, count: 0, totals: [], first: 0 }); };
  if (sorts.length === 0 || loose.length === xs.length) own(loose.length);
  if (xs.length === 0 || level === groupCols.length) return out;
  const levelOf = (g: { members: Row[] }) => chain(g.members[0])[level].level;
  const gs = groupsIn(xs, level).map((g) => ({ ...g, counted: counted(g.path, level, g.members) })).map((g) => ({
    ...g,
    by: sorts.map((q) => {
      const a = aggs.find((y) => y.col === q.col);
      if (q.path !== undefined) return a ? cell(g.members, a, level, q.path) : null;
      return a ? total(g.counted, a, level) : groupCols[levelOf(g)] === q.col ? firstValue.get(g.path) : null;
    }),
  }));
  gs.sort((a, b) => {
    for (const [j, q] of sorts.entries()) {
      const x = a.by[j], y = b.by[j];
      const n = q.compare && !(x == null && y == null) ? q.compare(x, y, 0, 0) : compareValues(x, y);
      if (n) return n * q.dir;
    }
    return blank(a.path) - blank(b.path) || birth(a, b);
  });
  for (const g of gs) {
    const after = loose.findIndex((x) => {
      for (const [j, q] of sorts.entries()) {
        const n = q.compare ? q.compare(x.v[q.col], g.by[j], 0, 0) : compareValues(x.v[q.col], g.by[j]);
        if (n) return n * q.dir > 0;
      }
      return false;
    });
    own(after < 0 ? loose.length : after);
    const at = levelOf(g);
    const open = !(hidden && at === groupCols.length - 1) && (toggled.get(g.path) ?? level < openLevels);
    const all = model.filter((x) => chain(x)[level]?.path === g.path);
    const below = all.filter((x) => chain(x).length === level + 1).length + groupsIn(all, level + 1).length;
    const solo = below === 1 && (layout.solo === 1 || (layout.solo === 2 && level === groupCols.length - 1));
    if (!solo && !(layout.hideOpen && open)) out.push({ row: null, path: g.path, level: at, open, count: g.members.length, totals: aggs.map((a) => total(g.counted, a, level)), first: g.first, members: g.members });
    const shows = open || (solo && !(hidden && at === groupCols.length - 1));
    const foot = shows ? footFor(g.path, at) : 0;
    if (foot === 1) out.push(footLine(g.path, at, g.members, g.counted));
    if (shows) linesIn(g.members, level + 1, out);
    if (foot === 2) out.push(footLine(g.path, at, g.members, g.counted));
  }
  own(loose.length);
  return out;
}
const firstValue = new Map<string, any>();
/** Pivot columns come in source order in a full pass, in the order of the edits otherwise. */
function seeColumns(xs: Row[]) {
  for (const x of xs) for (let d = 1; d <= pivotCols.length; d++) { const p = `${d}:${pivotPath(x, d)}`; if (!seenColumns.has(p)) seenColumns.set(p, seenColumns.size); }
}
/** Groups come in the order of the edits, or of the rows when they are counted afresh. Without rows, filtered or not, they are forgotten. */
function see(edited: Row[], afresh: boolean) {
  const source = model.slice().sort((a, b) => a.ord - b.ord);
  const live = new Set(model.flatMap((x) => chain(x).map((g) => g.path)));
  if (afresh) seen.clear();
  for (const m of [seen, toggled, firstValue]) for (const p of m.keys()) if (!live.has(p)) m.delete(p);
  for (const x of afresh ? source : [...edited, ...source])
    for (const { path: p, level } of chain(x)) {
      if (seen.has(p)) continue;
      seen.set(p, ++births);
      if (!firstValue.has(p)) firstValue.set(p, x.v[groupCols[level]]);
    }
}
const close = (a: any, b: any) => a === b || (a == null && b == null) || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1e-15 * Math.abs(b));

/** What each group row looked like when last checked, as a painter would remember it. */
const drawn = new Map<number, { looks: string; version: number }>();
let bad = '';
let nextOrd = c.rows;
for (let f = 0; f < c.flushes && !bad; f++) {
  let full = f === 0;
  let afresh = f === 0;
  const touched: Row[] = [];
  if (f === 0 || r() < c.churn) {
    sorts = Array.from({ length: int(4) }, () => {
      const col = int(COLS);
      return { col, dir: r() < 0.5 ? 1 : -1, compare: c.wild ? wild : r() < 0.2 ? byLength : null } as Sort;
    }).filter((x, i, xs) => xs.findIndex((y) => y.col === x.col) === i);
    if (columns.size > 0 && r() < 0.6) sorts.unshift({ col: [0, 1, 3][int(3)], dir: r() < 0.5 ? 1 : -1, compare: null, path: [...columns.keys()][int(columns.size)] });
    // draining needs the drained column in charge of the order
    if (c.drain) sorts = [{ col: 0, dir: 1, compare: null }];
    const min = r() < 0.1 ? Infinity : r() * c.distinct * 0.7;
    pass = c.drain || r() < 0.4 ? null : (x) => (x.v[0] ?? -1) > min;
    full = true;
  }
  let relaid = false;
  if (c.layouts && (f === 0 || r() < c.churn)) {
    const was = layout.loose;
    layout = { feet: int(4), grand: int(3), hideOpen: r() < 0.3, solo: r() < 0.5 ? 0 : 1 + int(2), loose: !c.pivots && r() < 0.4 };
    backwards = r() < 0.3;
    applyLayout();
    full = true;
    relaid = was !== layout.loose;
  }
  if (c.groups && (relaid || f === 0 || r() < c.churn)) {
    const pool = c.groups.map((_, i) => GROUP + i).sort(() => r() - 0.5);
    const reset = relaid || f === 0 || r() < 0.6;
    if (reset) {
      afresh = true;
      groupCols = pool.slice(0, f === 0 ? 2 : int(pool.length + 1));
      openLevels = int(4);
      toggled.clear();
      seen.clear();
      seenColumns.clear();
      firstValue.clear();
      // the columns are numbered afresh, so nothing can be sorted by the old ones
      sorts = sorts.filter((x) => x.path === undefined);
    }
    if (c.pivots && (f === 0 || r() < 0.6)) {
      hidden = r() < 0.85;
      pivotCols = hidden ? c.pivots.map((_, i) => PIVOT + i).sort(() => r() - 0.5).slice(0, int(c.pivots.length + 1)) : [];
      seenColumns.clear();
      sorts = sorts.filter((x) => x.path === undefined);
      e.setPivots(pivotCols.map((col) => ({ value: (row) => at(row).v[col], key: keyText })), hidden);
    }
    const kinds: AggSpec['kind'][] = ['sum', 'avg', 'min', 'max', 'count', layout.loose ? 'sum' : last];
    aggs = groupCols.length === 0 && !hidden && !c.layouts ? [] : [0, 1, 3, 0, 1].filter(() => r() < 0.7).map((col) => ({ col, kind: kinds[int(6)] }));
    applyGroups(reset);
    full = true;
  }
  if (c.whole && (f === 0 || r() < c.churn)) {
    whole = int(3);
    enough = r() * c.distinct * 3;
    e.setWhole(whole > 0);
    applyLayout();
    applyGroups(false);
    full = true;
  }
  if (full) { applyFilter(); applySorts(); }
  const n = int(c.edits + 1);
  for (let i = 0; i < n && model.length > 0; i++) {
    const x = model[int(model.length)];
    const col = c.drain ? 0 : int(COLS);
    x.v = x.v.with(col, value(col, c.drain === true && f % 40 < 20));
    e.touchRow(x.id);
    touched.push(x);
  }
  for (let i = int((c.adds ?? 0) + 1); i > 0; i--) {
    if (model.length > 0 && r() < 0.5) {
      const [x] = model.splice(int(model.length), 1);
      byRow.delete(x.id);
      e.removeRow(x.id);
      touched.push(x);
    } else {
      // sometimes between two rows, like a transaction's addIndex
      const x = r() < 0.3 && model.length > 1 ? model[int(model.length)] : null;
      add(x ? x.ord + (r() - 0.5) * 1e-3 : nextOrd++);
      touched.push(model[model.length - 1]);
    }
  }
  if (r() < 0.01 && model.length > 1) {
    const x = model[int(model.length)];
    x.ord = nextOrd++;
    e.setOrder(x.id, x.ord);
    full = true;
  }
  if (r() < 0.02) { e.invalidate(true); afresh = true; }
  const rebuilt = (e as any).stale || (e as any).nMoving * 4 > model.length;
  // edited rows are looked at once each, in the order they were first edited
  const edited = [...new Set((e as any).dirty as number[])].filter((id) => byRow.has(id)).map(at);
  const queue = [...edited.filter((x) => filed.has(x)), ...edited.filter((x) => !filed.has(x))];
  filed = new Set(model);
  rebuilds = 0;
  e.showRoot = model.length > 0;
  if (e.pending) e.flush();
  // the engine recovers from an index that lost its order, which would hide the bug that caused it
  if (!rebuilt && rebuilds > 0 && !c.wild && whole < 2) { bad = `flush ${f}: had to recover`; break; }
  if (!c.wild) { seeColumns(rebuilt ? model.slice().sort((a, b) => a.ord - b.ord) : queue); see(queue, afresh); }

  let want: Line[];
  good = new Map();
  const passing = model.filter(passes);
  const had = [...columns.keys()].sort().join(' ');
  const version = e.columnsVersion;
  columns = engineColumns();
  if (version === columnsSeen && [...columns.keys()].sort().join(' ') !== had) bad ||= `flush ${f}: other columns without a new version`;
  columnsSeen = version;
  if (!c.wild) {
    const right = columnsOf(passing).sort((p, q) => Number(p[0]) - Number(q[0])), got = [...columns.keys()].sort((p, q) => Number(p[0]) - Number(q[0]));
    // columns are listed parent by parent, so only siblings have an order between them
    const family = (xs: string[]) => xs.map((p, i) => [p.slice(0, p.lastIndexOf('/') + 1 || 2), i, p] as const).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1])).map((x) => x[2]).join(' ');
    if (family(right) !== family(got)) bad = `flush ${f}: columns ${family(got)}, want ${family(right)}`;
  }
  if (c.wild) {
    const got = [...e.window(0, 1e6)].map((id) => at(id));
    const right = model.filter((x) => pass === null || pass(x));
    if (got.length !== right.length || new Set(got).size !== right.length || right.some((x) => !got.includes(x))) bad = `flush ${f}: rows lost`;
    continue;
  }
  want = lines(passing, 0, []);
  if (r() < 0.3 && want.length > 0 && groupCols.length > 0) {
    if (r() < 0.05) {
      const depth = int(4);
      e.setAllOpen((l) => l < depth);
      toggled.clear();
      for (const p of seen.keys()) toggled.set(p, p.split('/').length - 1 < depth);
    } else {
      const p = int(want.length), line = want[p];
      if (!line.row && !line.foot) {
        if (hidden && line.level >= groupCols.length - 1) continue;
        toggled.set(line.path, !line.open);
        e.setOpen(-1 - e.window(p, 1)[0], !line.open);
      }
    }
    want = lines(passing, 0, []);
  }
  if (e.displayed !== want.length) { bad = `flush ${f}: displayed ${e.displayed}, want ${want.length}`; break; }
  const first = r() < 0.3 ? 0 : int(want.length + 3);
  const count = 1 + int(c.view);
  const shown = e.window(first, count).slice();
  if (shown.length !== Math.min(Math.max(0, want.length - first), count)) bad = `flush ${f}: window of ${shown.length} at ${first}/${want.length}`;
  shown.forEach((id, i) => {
    if (bad) return;
    const line = want[first + i], where = `flush ${f}: line ${first + i}`;
    if (id >= 0 !== (line.row !== null)) { bad = `${where} should be a ${line.row ? 'row' : 'group'}`; return; }
    if (e.positionOf(id) !== first + i) bad = `${where} says it is at ${e.positionOf(id)}`;
    if (id >= 0) { if (at(id) !== line.row) bad ||= `${where} shows row ${id}, want ${line.row!.id}`; return; }
    const node = nodeOf(id);
    if (isFoot(id) !== (line.foot === true) || (line.foot && id !== footOf(node))) { bad ||= `${where} should ${line.foot ? '' : 'not '}be a total row`; return; }
    if (node !== 0 && hidden && line.level === groupCols.length - 1 && r() < 0.05) {
      const depth = groupCols.length;
      const all = groupCols;
      groupCols = [];
      hidden = false;
      const right = linesIn(line.members!, 0, []).map((x) => x.row!.id).join();
      groupCols = all;
      hidden = true;
      if (e.childrenOf(node).join() !== right) bad ||= `${where} (depth ${depth}) holds rows ${e.childrenOf(node)}, want ${right}`;
    }
    const cells = [...columns].flatMap(([path, x]) => aggs.map((a, i) => ({ path, x, i, want: cell(line.members!, a, node === 0 ? -1 : line.level, path) })));
    for (const y of cells) {
      const got = e.cellValue(node, y.x, y.i);
      if (!close(num(got), num(y.want))) bad ||= `${where} in column ${y.path} total ${y.i} (${typeof aggs[y.i].kind === 'function' ? 'custom' : aggs[y.i].kind}) is ${got}, want ${y.want}`;
    }
    if (node === 0 && line.foot ? line.path !== '' || e.sizeOf(0) !== line.count : e.levelOf(node) !== line.level || e.sizeOf(node) !== line.count || (!line.foot && e.isOpen(node) !== line.open) || (layout.loose ? `${line.level} ${e.keyOfNode(node)}` : e.keyOfNode(node)) !== line.path.slice(line.path.lastIndexOf('/') + 1))
      bad ||= `${where} is ${e.keyOfNode(node)} (${e.sizeOf(node)}) level ${e.levelOf(node)} open ${e.isOpen(node)}, want ${line.path} (${line.count}) ${line.open}`;
    const looks = JSON.stringify([line.path, line.count, line.foot ? e.isOpen(node) : line.open, line.totals, cells.filter((y) => y.want != null).map((y) => [y.path, y.i, y.want])]), before = drawn.get(node);
    if (before && before.looks !== looks && before.version === e.nodeVersion[node]) bad ||= `${where} changed without a new version`;
    drawn.set(node, { looks, version: e.nodeVersion[node] });
    line.totals.forEach((t, a) => {
      if (!close(num(e.aggValue(node, a)), num(t))) bad ||= `${where} total ${a} (${typeof aggs[a].kind === 'function' ? 'custom' : aggs[a].kind}) is ${e.aggValue(node, a)}, want ${t}`;
    });
  });
  const filtered = model.find((x) => !passes(x));
  if (filtered && e.positionOf(filtered.id) !== -1) bad ||= `flush ${f}: a filtered row has a position`;
  if (hidden && passing.length > 0 && e.positionOf(passing[0].id) !== -1) bad ||= `flush ${f}: a row has a position in pivot mode`;
}
console.log(`${bad ? 'FAIL' : 'ok  '} engine case ${only} rows=${c.rows} flushes=${c.flushes}${c.groups ? ` groups=${c.groups}` : ''}${c.pivots ? ` pivots=${c.pivots}` : ''}${bad ? '  ' + bad : ''}`);
if (process.env.COVER) console.log(`case ${only} ${JSON.stringify(calls)}`);
process.exit(bad ? 1 : 0);
