/**
 * The data of a grid and what is seen of it, without a page: runs in a worker, and in tests by itself.
 * Values are kept by column. The order, groups, trees, pivots and totals come from the engine that gridstart uses too.
 */
import { detailOf, Engine, footOf, isDetail, isFoot, nodeOf, PLAIN, type AggSpec, type GroupLayout, type SortSpec } from '../../src/engine';
import { Tree } from '../../src/tree';

export type Total = 'sum' | 'avg' | 'min' | 'max' | 'count' | 'first' | 'last' | (string & {});
export type Kind = 'number' | 'text' | 'date' | 'bool';
export interface ColumnSpec { name: string; kind: Kind; /** Functions of the kit, by name. */ compute?: string; compare?: string }
/** Lists of the same length by column. The key column has to be there. */
export type Lists = Record<string, ArrayLike<any>>;
/** What a value has to be: all of what is given. */
export interface Test {
  min?: number; max?: number; over?: number; under?: number;
  has?: any[]; lacks?: any[]; contains?: string; starts?: string; ends?: string; blank?: boolean;
  not?: Test; any?: Test[];
  /** A test of the kit, by name, and what it is told besides the value. */
  use?: string; with?: any;
}
/** Functions of the page's own worker. They run there, where they cannot see the page. */
export interface Kit {
  compute?: Record<string, (get: (column: string) => any) => any>;
  compare?: Record<string, (a: any, b: any) => number>;
  totals?: Record<string, (values: any[]) => any>;
  tests?: Record<string, (value: any, by: any, get: (column: string) => any) => boolean>;
}
export interface State {
  /** Names of columns, with a minus in front for the highest first. */
  sort: string[]; group: string[]; filter: Record<string, Test>;
  /** How many levels of groups start open. */
  open: number;
  totals: Record<string, Total>;
  /** Makes a column for each value of these, and hides the rows. */
  pivot: string[];
  /** The column with the key of the row that each one is in, or with the way to it. */
  tree: string | { path: string; by: string } | null;
  /** What the group column shows of the rows of a tree, if not their key. */
  label: string | null;
  /** Tests for the totals of the lowest groups. */
  having: Record<string, Test>;
  /** Words that each have to be somewhere in the texts of a row. */
  search: string;
  /** Where open groups have a line with their totals. */
  foot: 'first' | 'last' | null;
  /** Whether to total up all rows. */
  grand: boolean;
  /** Leaves out groups of one, and those of rows without a value. */
  skipSingle: boolean; skipBlank: boolean;
  page: { size: number; at: number } | null;
  select: 'one' | 'many' | null;
}
/** Single values: `rows` and `columns` say where each goes, as places in `keys` and among the columns. */
export interface Cells { keys: string[]; rows: Uint32Array; columns: Uint16Array; numbers: Float64Array; texts: (string | null)[]; /** Leaves out rows that are not there. */ known?: boolean }
export interface View { first: number; count: number; columns: number[] }
/** Something to be followed: a line the page saw, whatever is at a place now, or a row. */
export type Mark = { line: number } | { at: number } | { key: string } | { /** What was followed at this place so far. */ keep: number };

export interface GroupLine {
  key: string; level: number; size: number; open: boolean;
  /** The totals below or above what is in a group. */
  foot?: boolean;
  /** A row of a tree with nothing in it. */
  leaf?: boolean;
}
/** A group whose own line is not in the frame. */
export interface Outer { at: number; line: number; group: GroupLine; parent: number; numbers: Float64Array; texts: Record<number, string | null> }
export interface PivotColumn { index: number; name: string; path: string[]; of: number }
/** Some lines, with the values of some columns. */
export interface Frame {
  first: number;
  /** How many lines there are in all. */
  total: number;
  columns: number[];
  /** Which row each line shows, a number below 0 for a group, or a very high one for the room of a row's details. */
  lines: Int32Array;
  /** The key of each line's row, or null for a group. */
  keys: (string | null)[];
  /** The lines that have what is followed, wherever it went, or -1. */
  marks: number[];
  /** By line and then by column. NaN is no value, and stands for text too. */
  numbers: Float64Array;
  /** The same for text columns, by number of the column. */
  texts: Record<number, (string | null)[]>;
  /** By place among the lines. */
  groups: Record<number, GroupLine>;
  /** The line of the group that each one is in, or -1. Only there with groups. */
  parents: Int32Array | null;
  outer: Outer[];
  /** Totals of all rows, by column. */
  grand: { numbers: Float64Array; texts: Record<number, string | null> } | null;
  /** For each line: 0 not selected, 1 selected, 2 some of what is in it. */
  picked: Uint8Array | null;
  counts: { rows: number; shown: number; picked: number; pages: number; page: number };
  /** The columns that pivoting makes, whenever these change. */
  pivots?: PivotColumn[];
}
export interface Stats { cells: number; numbers: number; sum: number; min: number; max: number }
/** Lines between two marks, or all of them, by column. */
export interface Taken { keys: (string | null)[]; lines: number[]; groups: Record<number, GroupLine>; values: any[][] }

class Numbers {
  data = new Float64Array(0);
  constructor(readonly kind: Kind) {}
  get(row: number): any { const v = this.data[row]; return v !== v ? null : this.kind === 'bool' ? v === 1 : v; }
  set(row: number, v: any): boolean {
    const n = v == null || v === '' ? NaN : this.kind === 'date' && typeof v === 'string' ? Date.parse(v) : Number(v), old = this.data[row];
    this.data[row] = n;
    return n !== old && (n === n || old === old);
  }
  grow(cap: number): void { const old = this.data; this.data = new Float64Array(cap).fill(NaN); this.data.set(old); }
}
/** Every text is there once, and rows have its number. 0 is none. */
class Texts {
  codes = new Uint32Array(0);
  readonly words: (string | null)[] = [null];
  private known = new Map<string, number>();
  get(row: number): string | null { return this.words[this.codes[row]]; }
  set(row: number, v: any): boolean {
    let code = 0;
    if (v != null) {
      const s = String(v), at = this.known.get(s);
      code = at ?? this.words.length;
      if (at === undefined) { this.known.set(s, code); this.words.push(s); }
    }
    const changed = this.codes[row] !== code;
    this.codes[row] = code;
    return changed;
  }
  grow(cap: number): void { const old = this.codes; this.codes = new Uint32Array(cap); this.codes.set(old); }
}
/** The keys, by row. There are as many as rows, so they are not looked for twice. */
class Keys {
  private words: string[] = [];
  readonly rows = new Map<string, number>();
  get(row: number): string | null { return this.words[row] ?? null; }
  set(): boolean { return false; }
  name(row: number, key: string): void { this.words[row] = key; this.rows.set(key, row); }
  drop(row: number): void { this.rows.delete(this.words[row]); this.words[row] = ''; }
  grow(): void {}
}

const BUILT: Record<string, (values: any[]) => any> = {
  first: (values) => values.find((v) => v !== null) ?? null,
  last: (values) => values.findLast((v) => v !== null) ?? null,
};
const PLAIN_KINDS = new Set(['sum', 'avg', 'min', 'max', 'count']);
/** What the column of groups is called in a sort. */
export const GROUPS = '(group)';
/** The first number for lines whose rows are not there yet, and what `picked` has for lines that cannot be. */
export const STUB = 2 ** 29, NOBOX = 255;
/** What a column made by pivoting is called: the values it is for, and what is totalled. */
export const pivotName = (path: string[], of: string): string => [...path, of].join('|');
const START: State = {
  sort: [], group: [], filter: {}, open: 0, totals: {}, pivot: [], tree: null, label: null, having: {}, search: '', foot: null, grand: false, skipSingle: false, skipBlank: false, page: null, select: null,
};

export class Core {
  private readonly engine = new Engine();
  private readonly keys = new Keys();
  private readonly columns: (Numbers | Texts | Keys)[];
  private readonly place = new Map<string, number>();
  private readonly computed: { i: number; make: () => any }[];
  private reading = 0;
  /** Columns with a total, in the engine's order. */
  private totals: number[] = [];
  /** 1 for columns that decide where a row goes or what a total is. */
  private used: Uint8Array;
  private cap = 0;
  /** Rows from this number on were never used, so nothing is in them. */
  private blank = 0;
  private order = 0;
  state: State = START;
  private marks: (number | null)[] = [];
  /** Selected rows. */
  private picked = new Uint8Array(0);
  private pickedCount = 0;
  /** Where a selection by Shift starts. */
  private anchor: number | null = null;
  /** Lines below rows for their details, by row. */
  private readonly details = new Map<number, number>();
  /** Where those are: `at` among the lines without them. */
  private spots: { row: number; at: number; n: number }[] = [];
  private from = 0;
  private until = 0;
  private pages = 1;
  private tree: Tree | null = null;
  private treeColumn = -1;
  private readonly items: { id: string; row: number }[] = [];
  /** Columns made by pivoting. Those that come back have the same number. */
  private pivots: { column: number; a: number; name: string; path: string[]; index: number }[] = [];
  private pivotIndex = new Map<string, number>();
  private pivotSeen = -1;
  private pivotNews = false;

  constructor(readonly specs: ColumnSpec[], private readonly key: string, private readonly kit: Kit = {}) {
    this.columns = specs.map((c) => (c.name === key ? this.keys : c.kind === 'text' ? new Texts() : new Numbers(c.kind)));
    specs.forEach((c, i) => this.place.set(c.name, i));
    if (!this.place.has(key)) throw new Error(`There is no column "${key}" for the keys`);
    const get = (name: string) => this.columns[this.at(name)].get(this.reading);
    this.computed = specs.flatMap((c, i) => { if (c.compute === undefined) return []; const f = this.own('compute', c.compute); return [{ i, make: () => f(get) }]; });
    this.used = new Uint8Array(specs.length);
    this.engine.setLayout(PLAIN);
    this.set({});
  }

  get size(): number { return this.engine.rowCount; }
  /** The number of the group column. The next one is for marks, and those after it come from pivoting. */
  get groupColumn(): number { return this.specs.length; }

  private own(what: keyof Kit, name: string): any {
    const f = (this.kit[what] as any)?.[name];
    if (typeof f !== 'function') throw new Error(`The worker has no function "${name}" under "${what}"`);
    return f;
  }
  private at(name: string): number {
    const i = this.place.get(name);
    if (i === undefined) throw new Error(`There is no column "${name}"`);
    return i;
  }
  private room(more: number): void {
    const need = this.keys.rows.size + more;
    this.engine.reserve(Math.max(0, more - this.engine.vacant));
    // numbers of removed rows are used again, so there are never more than there once were rows
    if (need <= this.cap) return;
    this.cap = Math.max(need + (need >> 4), 1024);
    for (const c of this.columns) c.grow(this.cap);
    if (this.state.select) this.fitPicks();
  }
  private fitPicks(): void {
    if (this.picked.length >= this.cap) return;
    const old = this.picked;
    this.picked = new Uint8Array(this.cap);
    this.picked.set(old);
  }
  /** The row with a key, which is made if there is none. */
  private rowFor(key: string): number {
    const known = this.keys.rows.get(key);
    if (known !== undefined) return known;
    if (this.keys.rows.size >= this.cap) this.room(Math.max(1024, this.cap >> 1));
    const row = this.engine.addRow(this.order++);
    this.keys.name(row, key);
    if (row < this.blank) for (const c of this.columns) c.set(row, null); else this.blank = row + 1;
    if (this.tree) this.enter(row);
    return row;
  }
  private enter(row: number): void { this.items[row] = { id: this.keys.get(row)!, row }; this.tree!.rowIn(row); }
  /** A value changed. */
  private touched(row: number, c: number): void {
    if (this.used[c] === 1) this.engine.touchRow(row);
    if (c === this.treeColumn) this.tree!.rowIn(row);
  }
  private compute(rows: Iterable<number>): void {
    if (this.computed.length === 0) return;
    for (const row of rows) {
      this.reading = row;
      for (const { i, make } of this.computed) if (this.columns[i].set(row, make())) this.touched(row, i);
    }
  }

  /** Adds rows, or changes the ones that are there. */
  put(lists: Lists): void {
    const keys = lists[this.key];
    if (keys === undefined) throw new Error(`The keys are missing: "${this.key}"`);
    const n = keys.length, all = Object.keys(lists).filter((name) => name !== this.key).map((name) => this.at(name));
    let fresh = 0;
    for (let i = 0; i < n; i++) if (!this.keys.rows.has(String(keys[i]))) fresh++;
    if (fresh > 0) this.room(fresh);
    const rows = new Uint32Array(n);
    for (let i = 0; i < n; i++) rows[i] = this.rowFor(String(keys[i]));
    for (const c of all) {
      const list = lists[this.specs[c].name], column = this.columns[c], tell = this.used[c] === 1 || c === this.treeColumn;
      for (let i = 0; i < n; i++) if (column.set(rows[i], list[i]) && tell) this.touched(rows[i], c);
    }
    this.compute(rows);
  }
  change(cells: Cells): void {
    const rows = cells.keys.map((key) => (cells.known ? this.keys.rows.get(key) ?? -1 : this.rowFor(key)));
    for (let i = 0; i < cells.rows.length; i++) {
      const c = cells.columns[i], row = rows[cells.rows[i]];
      if (row < 0) continue;
      if (this.columns[c].set(row, this.specs[c].kind === 'text' ? cells.texts[i] : cells.numbers[i])) this.touched(row, c);
    }
    if (this.computed.length > 0) this.compute(new Set(rows.filter((row) => row >= 0)));
  }
  remove(keys: string[]): void {
    for (const key of keys) {
      const row = this.keys.rows.get(key);
      if (row === undefined) continue;
      this.engine.removeRow(row);
      this.tree?.rowOut(row);
      this.marks = this.marks.map((id) => (id === row ? null : id));
      this.details.delete(row);
      if (row === this.anchor) this.anchor = null;
      if (this.picked[row] === 1) { this.picked[row] = 0; this.pickedCount--; }
      this.keys.drop(row);
    }
  }

  set(news: Partial<State>): void {
    const { engine } = this, old = this.state;
    const state: State = { ...old, ...news };
    if (state.page) state.page = { ...state.page };
    const value = (i: number) => { const c = this.columns[i]; return (row: number) => c.get(row); };
    // everything that can be wrong is looked up before anything changes
    const treeName = state.tree === null ? null : typeof state.tree === 'string' ? state.tree : state.tree.path;
    const treeColumn = treeName === null ? -1 : this.at(treeName);
    const groups = treeColumn >= 0 ? [] : state.group.map((name) => this.at(name));
    const pivots = treeColumn >= 0 ? [] : state.pivot.map((name) => this.at(name));
    if (state.label !== null) this.at(state.label);
    const totals = Object.keys(state.totals).map((name) => this.at(name));
    const specs = totals.map((i): AggSpec => {
      const kind = state.totals[this.specs[i].name];
      if (PLAIN_KINDS.has(kind)) return { kind: kind as 'sum', value: value(i) };
      const total = BUILT[kind] ?? this.own('totals', kind) as (values: any[]) => any, get = value(i);
      // always of the rows: the engine would give it the totals of groups in a group
      return { kind: (values, node, lines, column) => total(lines.some((line) => line < 0) ? engine.rowsOf(node).filter((row) => typeof column !== 'number' || column < 0 || engine.isUnder(row, column)).map(get) : values), value: get };
    });
    const tests = Object.entries(state.filter).map(([name, test]) => ({ i: this.at(name), pass: this.test(this.at(name), test) }));
    const having = Object.entries(state.having).map(([name, test]) => {
      const i = totals.indexOf(this.at(name));
      if (i < 0) throw new Error(`"${name}" has no total to test`);
      return { i, pass: this.plainTest(test) };
    });
    const grouped = groups.length > 0 || pivots.length > 0 || treeColumn >= 0;
    const { tree } = this;
    this.state = state;
    this.totals = totals;

    const now = (a: any, b: any) => JSON.stringify(a) !== JSON.stringify(b);
    const first = old === START && this.treeColumn < 0;
    const regroup = first || now(old.group, state.group) || now(old.tree, state.tree) || news.open !== undefined || old.skipBlank !== state.skipBlank;
    const recount = regroup || now(old.totals, state.totals) || (old.select === null) !== (state.select === null) || now(old.pivot, state.pivot) || old.grand !== state.grand;
    if (first || now(old.tree, state.tree)) {
      this.treeColumn = treeColumn;
      this.tree = null;
      if (treeColumn >= 0) {
        const get = value(treeColumn), by = typeof state.tree === 'object' && state.tree !== null ? state.tree.by : null;
        this.tree = new Tree(engine, by === null ? 'parents' : 'paths', this.items as any, (n: any) => (by === null ? get(n.row) : String(get(n.row) ?? this.keys.get(n.row)).split(by)), (id) => { const row = this.keys.rows.get(id); return row === undefined ? undefined : this.items[row] as any; });
        for (const row of this.keys.rows.values()) this.enter(row);
      } else this.items.length = 0;
      if (tree || this.tree) engine.setTree(this.tree);
    }
    if (state.select && !old.select) { this.fitPicks(); }
    if (!state.select && old.select) { this.picked = new Uint8Array(0); this.pickedCount = 0; this.anchor = null; }
    if (first || recount || old.foot !== state.foot || old.skipSingle !== state.skipSingle) {
      const where = state.foot === 'first' ? 1 : state.foot === 'last' ? 2 : 0;
      const layout: GroupLayout = { ...PLAIN, foot: (node) => (node === 0 ? 0 : where), solo: state.skipSingle ? 1 : 0, loose: state.skipBlank || treeColumn >= 0, root: state.grand };
      engine.setLayout(layout);
    }
    if (recount) {
      if (regroup) this.marks = this.marks.map((id) => (id !== null && id < 0 ? null : id));
      if (regroup && this.anchor !== null && this.anchor < 0) this.anchor = null;
      const aggs = grouped || state.grand ? [...specs, ...(state.select && treeColumn < 0 && grouped ? [{ kind: 'sum', value: (row: number) => this.picked[row] } as AggSpec] : [])] : [];
      const key = (v: any) => (v === null ? '' : String(v));
      const spec = (i: number) => ({ value: value(i), key });
      if (now(old.pivot, state.pivot)) { this.pivotSeen = -1; this.pivotIndex.clear(); this.pivots = []; this.pivotNews = true; }
      // totals in pivot columns have the numbers of their columns in their names
      if (now(old.totals, state.totals)) this.pivotSeen = -1;
      if (first || now(old.pivot, state.pivot)) engine.setPivots(pivots.map(spec), pivots.length > 0);
      // sorts may go by totals that are no more
      if (old.sort.length > 0) engine.setSorts([]);
      engine.setGroups(groups.map(spec), aggs, state.open, regroup);
    }
    const words = state.search.toLowerCase().split(/\s+/).filter((w) => w !== '');
    if (first || news.filter !== undefined || news.having !== undefined || news.search !== undefined || recount) {
      const passes = [...tests.map((t) => t.pass), ...words.map((w) => this.anywhere(w))];
      engine.setFilter(passes.length === 0 ? null : passes.length === 1 ? passes[0] : (row) => passes.every((p) => p(row)), having.length === 0 || !grouped ? null : (node) => having.every((h) => h.pass(engine.aggValue(node, h.i))));
    }
    const sorts = this.sorts(groups, value);
    engine.setSorts(sorts.specs);
    this.used = new Uint8Array(this.specs.length);
    for (const i of [...groups, ...pivots, ...tests.map((t) => t.i), ...sorts.columns, ...(grouped || state.grand ? totals : [])]) this.used[i] = 1;
    if (words.length > 0) this.columns.forEach((c, i) => { if (!(c instanceof Numbers)) this.used[i] = 1; });
    if (state.select === 'one' && this.pickedCount > 1) this.pickNone();
  }
  private sorts(groups: number[], value: (i: number) => (row: number) => any): { specs: SortSpec[]; columns: number[] } {
    const specs: SortSpec[] = [], columns: number[] = [];
    for (const s of this.state.sort) {
      const down = s.startsWith('-'), name = down ? s.slice(1) : s, dir = down ? -1 : 1;
      const add = (i: number, agg: number, column = -1) => {
        const { compare } = this.specs[i], order = compare === undefined ? null : this.own('compare', compare) as (a: any, b: any) => number, c = this.columns[i];
        columns.push(i);
        specs.push({ value: value(i), dir, compare: order, agg, column, levels: groups.flatMap((g, level) => (g === i ? [level] : [])), ...(this.tree && agg < 0 ? { own: (node: number) => { const row = this.engine.ownerOf(node); return row < 0 ? null : c.get(row); } } : {}) });
      };
      if (name === GROUPS) {
        if (this.tree) add(this.at(this.state.label ?? this.key), -1);
        else for (const i of groups) add(i, -1);
      } else if (this.place.has(name)) add(this.at(name), this.totals.indexOf(this.at(name)));
      else {
        this.look1();
        const p = this.pivots.find((x) => x.name === name);
        // it may only not be there yet
        if (p) add(this.totals[p.a], p.a, p.column);
      }
    }
    return { specs, columns };
  }

  /** Whether a value is what a test wants. */
  private plainTest(t: Test, row?: () => number): (v: any) => boolean {
    const parts: ((v: any) => boolean)[] = [], low = (v: any) => String(v).toLowerCase();
    const { min, max, over, under, has, lacks, contains, starts, ends, blank, not, any, use } = t;
    if (min !== undefined) parts.push((v) => v !== null && v >= min);
    if (max !== undefined) parts.push((v) => v !== null && v <= max);
    if (over !== undefined) parts.push((v) => v !== null && v > over);
    if (under !== undefined) parts.push((v) => v !== null && v < under);
    if (has) { const some = new Set(has); parts.push((v) => some.has(v)); }
    if (lacks) { const some = new Set(lacks); parts.push((v) => !some.has(v)); }
    if (contains !== undefined) { const p = contains.toLowerCase(); parts.push((v) => v !== null && low(v).includes(p)); }
    if (starts !== undefined) { const p = starts.toLowerCase(); parts.push((v) => v !== null && low(v).startsWith(p)); }
    if (ends !== undefined) { const p = ends.toLowerCase(); parts.push((v) => v !== null && low(v).endsWith(p)); }
    if (blank !== undefined) parts.push((v) => (v === null || v === '') === blank);
    if (not) { const p = this.plainTest(not, row); parts.push((v) => !p(v)); }
    if (any) { const ps = any.map((x) => this.plainTest(x, row)); parts.push((v) => ps.some((p) => p(v))); }
    if (use !== undefined) {
      const f = this.own('tests', use) as NonNullable<Kit['tests']>[string], get = (name: string) => this.columns[this.at(name)].get(row?.() ?? 0);
      parts.push((v) => f(v, t.with, get));
    }
    return parts.length === 1 ? parts[0] : (v) => parts.every((p) => p(v));
  }
  private test(i: number, t: Test): (row: number) => boolean {
    const c = this.columns[i];
    let at = 0;
    const pass = this.plainTest(t, () => at);
    if (c instanceof Texts && !JSON.stringify(t).includes('"use"')) return this.byWord(c, pass);
    return (row) => { at = row; return pass(c.get(row)); };
  }
  /** Asks once for each text there is. */
  private byWord(c: Texts, pass: (v: string | null) => boolean): (row: number) => boolean {
    let known = new Uint8Array(c.words.length + 64);
    return (row) => {
      const code = c.codes[row];
      if (code >= known.length) { const old = known; known = new Uint8Array(c.words.length * 2); known.set(old); }
      if (known[code] === 0) known[code] = pass(c.words[code]) ? 2 : 1;
      return known[code] === 2;
    };
  }
  /** Whether a word is in any of the texts of a row. */
  private anywhere(word: string): (row: number) => boolean {
    const tests = this.columns.flatMap((c) => (c instanceof Texts ? [this.byWord(c, (v) => v !== null && v.toLowerCase().includes(word))] : c instanceof Keys ? [(row: number) => c.get(row)!.toLowerCase().includes(word)] : []));
    return (row) => tests.some((t) => t(row));
  }

  // ── where lines are ──

  /** Brings everything up to date. */
  private look1(): void {
    const { engine } = this;
    this.tree?.settle();
    if (engine.pending) engine.flush();
    this.tree?.moved.clear();
    if (this.state.pivot.length > 0 && this.pivotSeen !== engine.columnsVersion) this.makePivots();
  }
  /** Settles what is shown on which line. */
  private settle(): void {
    const { engine, state: { page } } = this;
    this.look1();
    const all = engine.displayed;
    this.from = 0;
    this.until = all;
    this.pages = 1;
    if (page !== null) {
      const starts = engine.starts(), n = starts?.length ?? all;
      this.pages = Math.max(1, Math.ceil(n / page.size));
      page.at = Math.max(0, Math.min(page.at, this.pages - 1));
      const edge = (i: number) => (i >= n ? all : starts === null ? i : starts[i]);
      this.from = edge(page.at * page.size);
      this.until = edge((page.at + 1) * page.size);
    }
    this.spots = [];
    if (this.details.size > 0) {
      for (const [row, n] of this.details) { const at = engine.positionOf(row); if (at >= this.from && at < this.until) this.spots.push({ row, at: at - this.from, n }); }
      this.spots.sort((a, b) => a.at - b.at);
    }
  }
  private get total(): number { return this.spots.reduce((n, s) => n + s.n, this.until - this.from); }
  /** The line on display with something, or -1. */
  private lineOf(id: number | null): number {
    if (id === null) return -1;
    if (isDetail(id)) id = id - detailOf(0);
    // grouped anew, the group may be no more
    if (id < 0 && nodeOf(id) >= this.engine.nodeCount) return -1;
    const at = this.engine.positionOf(id) - this.from;
    if (at < 0 || at >= this.until - this.from) return -1;
    let line = at;
    for (const s of this.spots) if (s.at < at) line += s.n; else break;
    return line;
  }
  /** What is on some lines. */
  private window(first: number, count: number): Int32Array {
    const { engine, spots } = this;
    count = Math.max(0, Math.min(count, this.total - first));
    if (spots.length === 0) return engine.window(this.from + first, count).slice();
    const out = new Int32Array(count);
    let n = 0, k = 0;
    // details above
    let taken = 0;
    while (k < spots.length && spots[k].at + 1 + taken + spots[k].n <= first) taken += spots[k++].n;
    let into = k < spots.length ? Math.max(0, first - (spots[k].at + 1 + taken)) : 0;
    const inside = k < spots.length && first > spots[k].at + taken;
    let at = inside ? spots[k].at + 1 : first - taken;
    while (n < count) {
      const s = spots[k];
      if (s !== undefined && at === s.at + 1) {
        for (; into < s.n && n < count; into++) out[n++] = detailOf(s.row);
        into = 0;
        k++;
        continue;
      }
      const many = Math.min(count - n, (s === undefined ? Infinity : s.at + 1) - at), some = engine.window(this.from + at, many);
      if (some.length === 0) break;
      out.set(some, n);
      n += some.length;
      at += some.length;
    }
    return out.subarray(0, n);
  }
  private find(mark: Mark): number | null {
    if ('line' in mark) return isDetail(mark.line) ? mark.line - detailOf(0) : mark.line;
    if ('keep' in mark) return this.marks[mark.keep] ?? null;
    if ('key' in mark) return this.keys.rows.get(mark.key) ?? null;
    const id = this.window(Math.max(0, Math.min(mark.at, this.total - 1)), 1)[0];
    return id === undefined ? null : isDetail(id) ? id - detailOf(0) : id;
  }

  /** Opens a group that `look` showed, or closes it. */
  toggle(line: number): void {
    if (line < 0 && !isFoot(line) && nodeOf(line) < this.engine.nodeCount) this.engine.setOpen(nodeOf(line), !this.engine.isOpen(nodeOf(line), true));
  }
  /** Opens or closes all groups, or those above some level. */
  unfold(open: boolean | number): void { this.look1(); this.engine.setAllOpen(typeof open === 'number' ? (level) => level < open : () => open); }
  /** Gives a row so many lines for its details, or with 0 none. */
  detail(key: string, lines: number): void {
    const row = this.keys.rows.get(key);
    if (row === undefined) return;
    if (lines > 0) this.details.set(row, Math.ceil(lines)); else this.details.delete(row);
  }

  /** Follows what is in some lines, in place of what was followed so far. */
  follow(marks: (Mark | null)[]): void {
    if (marks.some((m) => m !== null && 'at' in m)) this.settle();
    this.marks = marks.map((m) => (m === null ? null : this.find(m)));
  }

  // ── selecting ──

  private pickRow(row: number, on: boolean): void {
    if ((this.picked[row] === 1) === on) return;
    this.picked[row] = on ? 1 : 0;
    this.pickedCount += on ? 1 : -1;
    if (this.state.group.length > 0 || this.state.pivot.length > 0) this.engine.touchRow(row);
  }
  private pickNone(): void { for (const row of this.keys.rows.values()) if (this.picked[row] === 1) this.pickRow(row, false); }
  /** The rows that a line stands for. */
  private rowsAt(id: number): number[] {
    if (id >= 0) return [id];
    const own = this.engine.ownerOf(nodeOf(id));
    return this.tree ? (own >= 0 ? [own] : []) : this.engine.rowsOf(nodeOf(id));
  }
  /** Selects lines: only this one, this one as well or not any more, or all from the last one on. */
  pick(what: { line: number; how: 'only' | 'toggle' | 'to' } | { keys: string[]; on: boolean } | { all: boolean }): void {
    const { state: { select } } = this;
    if (!select) return;
    this.fitPicks();
    this.settle();
    if ('all' in what) {
      if (!what.all) this.pickNone();
      else if (select === 'many') for (const row of this.engine.rowsOf(0)) this.pickRow(row, true);
      return;
    }
    if ('keys' in what) {
      if (select === 'one' && what.on) this.pickNone();
      for (const key of select === 'one' ? what.keys.slice(0, 1) : what.keys) { const row = this.keys.rows.get(key); if (row !== undefined) this.pickRow(row, what.on); }
      return;
    }
    const { line } = what, how = select === 'one' && what.how === 'to' ? 'only' : what.how, rows = this.rowsAt(line);
    if (how === 'to' && this.anchor !== null && this.lineOf(this.anchor) >= 0) {
      const a = this.lineOf(this.anchor), b = this.lineOf(line);
      this.pickNone();
      for (const id of this.window(Math.min(a, b), Math.abs(a - b) + 1)) if (!isDetail(id) && (id >= 0 || this.tree)) for (const row of this.rowsAt(id)) this.pickRow(row, true);
      return;
    }
    const on = how !== 'toggle' || !rows.every((row) => this.picked[row] === 1);
    if (how !== 'toggle' || select === 'one') this.pickNone();
    if (select === 'many' || rows.length === 1) for (const row of rows) this.pickRow(row, on);
    this.anchor = line;
  }
  selected(): string[] { return [...this.keys.rows].flatMap(([key, row]) => (this.picked[row] === 1 ? [key] : [])); }

  // ── moving rows ──

  /** Puts rows in front of another one or behind it, where nothing sorts them. */
  move(keys: string[], to: string, after: boolean): void {
    const target = this.keys.rows.get(to), rows = keys.flatMap((k) => this.keys.rows.get(k) ?? []).filter((row) => row !== target);
    if (target === undefined || rows.length === 0) return;
    const { engine } = this, moving = new Set(rows);
    const all = [...this.keys.rows.values()].filter((row) => !moving.has(row)).sort((a, b) => engine.orderOf(a) - engine.orderOf(b));
    const at = all.indexOf(target) + (after ? 1 : 0), low = at > 0 ? engine.orderOf(all[at - 1]) : engine.orderOf(all[0]) - rows.length - 1, high = at < all.length ? engine.orderOf(all[at]) : low + rows.length + 1;
    const step = (high - low) / (rows.length + 1);
    if (step < 1e-6) { all.splice(at, 0, ...rows); all.forEach((row, i) => engine.setOrder(row, i)); this.order = all.length; } else {
      rows.forEach((row, i) => engine.setOrder(row, low + step * (i + 1)));
      this.order = Math.max(this.order, Math.ceil(high) + 1);
    }
    this.tree?.reordered();
    if (this.tree) for (const row of rows) this.tree.rowIn(row);
  }
  /** What rows have to have to belong where a line is: the values of its groups, or what they are in. */
  homeAt(line: number, inside: boolean): { key: string | null; set: Record<string, any> } {
    this.settle();
    const { state } = this, set: Record<string, any> = {}, row = line >= 0 ? line : this.engine.ownerOf(nodeOf(line));
    if (this.tree) {
      if (typeof state.tree === 'string') set[state.tree] = inside ? this.keys.get(row) : row < 0 ? null : this.columns[this.treeColumn].get(row);
    } else for (let node = line >= 0 ? this.engine.homeOf(line) : nodeOf(line); node > 0; node = this.engine.parentOf(node)) set[state.group[this.engine.levelOf(node)]] = this.engine.valueOfNode(node);
    return { key: row < 0 ? null : this.keys.get(row), set };
  }

  // ── reading ──

  /** Rows by their keys, with null for those that are not there. */
  read(keys: string[]): (Record<string, any> | null)[] {
    return keys.map((key) => { const row = this.keys.rows.get(key); return row === undefined ? null : Object.fromEntries(this.specs.map((c, i) => [c.name, this.columns[i].get(row)])); });
  }
  /** What a line shows in a column. */
  private shown(id: number, c: number): any {
    const n = this.specs.length;
    if (isDetail(id)) return null;
    if (id >= 0) return c < n ? this.columns[c].get(id) : null;
    const node = nodeOf(id);
    if (c >= n + 2) { const p = this.pivots.find((x) => x.index === c); return p ? this.engine.cellValue(node, p.column, p.a) ?? null : null; }
    if (c >= n) return null;
    const a = this.totals.indexOf(c), own = isFoot(id) ? -1 : this.engine.ownerOf(node);
    return a >= 0 ? this.engine.aggValue(node, a) ?? null : own >= 0 ? this.columns[c].get(own) : null;
  }
  /** The lines between two of those that are followed, or from one place to another. */
  take(range: { marks: [number, number] } | { from: number; to: number }, columns: number[]): Taken {
    this.settle();
    let from: number, to: number;
    if ('marks' in range) {
      const ends = range.marks.map((i) => this.lineOf(this.marks[i] ?? null));
      if (ends.some((x) => x < 0)) return { keys: [], lines: [], groups: {}, values: columns.map(() => []) };
      [from, to] = [Math.min(...ends), Math.max(...ends)];
    } else ({ from, to } = range);
    const ids = [...this.window(from, to - from + 1)].filter((id) => !isDetail(id)), groups: Taken['groups'] = {};
    ids.forEach((id, i) => { const g = this.group(id); if (g) groups[i] = g; });
    return { keys: ids.map((id) => this.keyOf(id)), lines: ids, groups, values: columns.map((c) => (c === this.specs.length ? ids.map((id) => this.group(id)?.key ?? null) : ids.map((id) => this.shown(id, c)))) };
  }
  /** Adds up the numbers in some cells, each of them once. */
  stats(ranges: { marks: [number, number]; columns: number[] }[]): Stats {
    this.settle();
    const out: Stats = { cells: 0, numbers: 0, sum: 0, min: Infinity, max: -Infinity }, done: { a: number; b: number; columns: Set<number> }[] = [];
    for (const r of ranges) {
      const ends = r.marks.map((i) => this.lineOf(this.marks[i] ?? null));
      if (ends.some((x) => x < 0)) continue;
      const a = Math.min(...ends), b = Math.max(...ends), before = done.filter((d) => d.a <= b && d.b >= a);
      const ids = this.window(a, b - a + 1);
      for (let i = 0; i < ids.length; i++) if (!isDetail(ids[i])) for (const c of r.columns) {
        if (before.some((d) => a + i >= d.a && a + i <= d.b && d.columns.has(c))) continue;
        out.cells++;
        const v = this.shown(ids[i], c);
        if (typeof v !== 'number' || this.specs[c]?.kind === 'date') continue;
        out.numbers++;
        out.sum += v;
        if (v < out.min) out.min = v;
        if (v > out.max) out.max = v;
      }
      done.push({ a, b, columns: new Set(r.columns) });
    }
    return out;
  }
  /** The values of a column with how many rows have each, or null when there are too many. */
  values(name: string, most = 5000): [any, number][] | null {
    const c = this.columns[this.at(name)], counts = new Map<any, number>();
    for (const row of this.keys.rows.values()) {
      const v = c.get(row);
      counts.set(v, (counts.get(v) ?? 0) + 1);
      if (counts.size > most) return null;
    }
    return [...counts].sort(([a], [b]) => (a === null ? -1 : b === null ? 1 : a < b ? -1 : 1));
  }
  /** What the rows of a group are to have for its total to be another one. */
  spread(line: number, column: number, value: number, how: 'ratio' | 'even' | 'add' | 'set'): { keys: string[]; old: any[]; values: number[] } {
    this.settle();
    const node = nodeOf(line), c = this.columns[column], rows = this.engine.rowsOf(node), kind = this.state.totals[this.specs[column].name];
    const old = rows.map((row) => c.get(row)), sum = old.reduce((n: number, v) => n + (v ?? 0), 0), n = rows.length, want = kind === 'avg' ? value * n : value;
    const news = kind !== 'sum' && kind !== 'avg' ? rows.map(() => value) : how === 'set' ? rows.map(() => value) : how === 'even' || (how === 'ratio' && sum === 0) ? rows.map(() => want / n) : how === 'add' ? old.map((v) => (v ?? 0) + (want - sum) / n) : old.map((v) => ((v ?? 0) * want) / sum);
    return { keys: rows.map((row) => this.keys.get(row)!), old, values: news };
  }

  /** The lines that rows are on, or -1. */
  lines(keys: string[]): number[] { this.settle(); return keys.map((key) => this.lineOf(this.keys.rows.get(key) ?? null)); }
  private keyOf(id: number): string | null {
    if (id >= 0) return isDetail(id) ? this.keys.get(id - detailOf(0)) : this.keys.get(id);
    const own = this.tree && !isFoot(id) ? this.engine.ownerOf(nodeOf(id)) : -1;
    return own >= 0 ? this.keys.get(own) : null;
  }
  private group(id: number): GroupLine | null {
    const { engine } = this;
    if (isDetail(id)) return null;
    const label = (row: number) => String((this.state.label === null ? null : this.columns[this.at(this.state.label)].get(row)) ?? (this.tree!.form === 'paths' ? this.tree!.way(row)?.at(-1) : null) ?? this.keys.get(row));
    if (id >= 0) return this.tree ? { key: label(id), level: Math.max(0, (this.tree.way(id)?.length ?? 1) - 1), size: 0, open: false, leaf: true } : null;
    const node = nodeOf(id), own = this.tree ? engine.ownerOf(node) : -1;
    const g: GroupLine = { key: own >= 0 ? label(own) : engine.keyOfNode(node), level: Math.max(0, engine.depthOf(node)), size: this.tree ? engine.countOf(node) : engine.sizeOf(node), open: engine.isOpen(node) };
    if (isFoot(id)) g.foot = true;
    // the lowest groups of a pivot have nothing in them to be seen
    if (this.state.pivot.length > 0 && engine.isLowest(node)) g.leaf = true;
    return g;
  }
  private makePivots(): void {
    const { engine, specs } = this;
    this.pivotSeen = engine.columnsVersion;
    const old = this.pivots.map((p) => `${p.index}:${p.name}`).join();
    this.pivots = [];
    const add = (inside: number, path: string[]) => {
      const kids = engine.columnsIn(inside);
      if (kids.length === 0 && path.length === this.state.pivot.length) {
        this.totals.forEach((c, a) => {
          const name = pivotName(path, specs[c].name);
          let index = this.pivotIndex.get(name);
          if (index === undefined) this.pivotIndex.set(name, index = specs.length + 2 + this.pivotIndex.size);
          this.pivots.push({ column: inside, a, name, path, index });
        });
        return;
      }
      const by = (x: number) => engine.valueOfColumn(x);
      for (const x of kids.sort((a, b) => (by(a) === null ? -1 : by(b) === null ? 1 : by(a) < by(b) ? -1 : by(a) > by(b) ? 1 : 0))) add(x, [...path, engine.keyOfColumn(x)]);
    };
    add(-1, []);
    // a sort may have waited for one of them
    if (old !== this.pivots.map((p) => `${p.index}:${p.name}`).join()) this.pivotNews = true;
  }

  look(view: View): Frame {
    const { engine, specs, state } = this, news = this.pivotNews;
    this.settle();
    if (state.pivot.length > 0 && this.pivotNews && !news && state.sort.some((s) => !this.place.has(s.replace(/^-/, '')) && !s.endsWith(GROUPS))) { this.set({}); this.settle(); }
    const { total } = this, first = Math.max(0, Math.min(view.first, total - 1)), lines = this.window(first, view.count), n = specs.length;
    const w = view.columns.length, numbers = new Float64Array(lines.length * w).fill(NaN), texts: Frame['texts'] = {}, groups: Frame['groups'] = {};
    const grouped = this.tree !== null || state.group.length > 0 || state.pivot.length > 0;
    if (grouped) for (let i = 0; i < lines.length; i++) { const g = this.group(lines[i]); if (g) groups[i] = g; }
    const num = (v: any) => (typeof v === 'number' ? v : typeof v === 'boolean' ? Number(v) : NaN);
    view.columns.forEach((c, k) => {
      if (c === n || c === n + 1) return;
      if (c < n && specs[c].kind === 'text') { texts[c] = Array.from(lines, (id) => { const v = this.shown(id, c); return v === null ? null : String(v); }); return; }
      const column = c < n ? this.columns[c] : null;
      for (let i = 0; i < lines.length; i++) numbers[i * w + k] = num(lines[i] >= 0 ? (isDetail(lines[i]) || column === null ? null : column.get(lines[i])) : this.shown(lines[i], c));
    });
    const wide = (id: number) => {
      const own = new Float64Array(w).fill(NaN), words: Record<number, string | null> = {};
      view.columns.forEach((c, k) => { const v = c === n + 1 || c === n ? null : this.shown(id, c); if (c < n && specs[c].kind === 'text') words[c] = v === null ? null : String(v); else own[k] = num(v); });
      return { numbers: own, texts: words };
    };
    let parents: Int32Array | null = null;
    const outer: Outer[] = [];
    if (grouped && state.pivot.length === 0) {
      parents = new Int32Array(lines.length).fill(-1);
      const known = new Map<number, number>();
      const place = (node: number): number => {
        while (node > 0 && !engine.hasHead(node)) node = engine.parentOf(node);
        if (node <= 0) return -1;
        let at = known.get(node);
        if (at === undefined) {
          known.set(node, at = this.lineOf(-1 - node));
          const parent = place(engine.parentOf(node));
          if (at >= 0 && at < first) outer.push({ at, line: -1 - node, group: this.group(-1 - node)!, parent, ...wide(-1 - node) });
        }
        return at;
      };
      for (let i = 0; i < lines.length; i++) {
        const id = isDetail(lines[i]) ? lines[i] - detailOf(0) : lines[i];
        parents[i] = place(id >= 0 ? engine.leafOf(id) : isFoot(id) ? nodeOf(id) : engine.parentOf(nodeOf(id)));
      }
    }
    let picked: Uint8Array | null = null;
    if (state.select) {
      const a = this.totals.length;
      picked = Uint8Array.from(lines, (id) => {
        if (isDetail(id)) return 0;
        if (id >= 0) return this.picked[id];
        const node = nodeOf(id), own = this.tree ? engine.ownerOf(node) : -1;
        if (this.tree) return own >= 0 ? this.picked[own] : 0;
        const some = Number(engine.aggValue(node, a) ?? 0);
        return some === 0 ? 0 : some >= engine.sizeOf(node) ? 1 : 2;
      });
    }
    const frame: Frame = {
      first, total, columns: view.columns, lines, keys: Array.from(lines, (id) => this.keyOf(id)), marks: this.marks.map((id) => this.lineOf(id)), numbers, texts, groups, parents, outer,
      grand: state.grand || state.pivot.length > 0 ? wide(footOf(0)) : null, picked,
      counts: { rows: engine.rowCount, shown: engine.sizeOf(0), picked: this.pickedCount, pages: this.pages, page: state.page?.at ?? 0 },
    };
    if (this.pivotNews) { this.pivotNews = false; frame.pivots = this.pivots.map((p) => ({ index: p.index, name: p.name, path: p.path, of: this.totals[p.a] })); }
    return frame;
  }
}
