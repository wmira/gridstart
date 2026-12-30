/**
 * The data of a grid and what is seen of it, without a page: runs in a worker, and in tests by itself.
 * Values are kept by column. The order, groups and totals come from the engine that gridstart uses too.
 */
import { Engine, nodeOf, PLAIN, type AggSpec, type SortSpec } from '../../src/engine';

export type Total = 'sum' | 'avg' | 'min' | 'max' | 'count';
export interface ColumnSpec { name: string; kind: 'number' | 'text'; total?: Total }
/** Lists of the same length by column. The key column has to be there. */
export type Lists = Record<string, ArrayLike<any>>;
/** What a value has to be. `has` and `contains` are for text. */
export interface Test { min?: number; max?: number; has?: string[]; contains?: string }
export interface State { sort: string[]; group: string[]; filter: Record<string, Test>; open: number }
/** Single values: `rows` and `columns` say where each goes, as places in `keys` and among the columns. */
export interface Cells { keys: string[]; rows: Uint32Array; columns: Uint16Array; numbers: Float64Array; texts: (string | null)[]; /** Leaves out rows that are not there. */ known?: boolean }
export interface View { first: number; count: number; columns: number[] }

export interface GroupLine { key: string; level: number; size: number; open: boolean }
/** Some lines, with the values of some columns. */
export interface Frame {
  first: number;
  /** How many lines there are in all. */
  total: number;
  columns: number[];
  /** Which row each line shows, or a number below 0 for a group. */
  lines: Int32Array;
  /** The key of each line's row, or null for a group. */
  keys: (string | null)[];
  /** The line that has the chosen row or group, wherever it went, or -1. */
  chosen: number;
  /** By line and then by column. NaN is no value, and stands for text too. */
  numbers: Float64Array;
  /** The same for text columns, by number of the column. */
  texts: Record<number, (string | null)[]>;
  /** By place among the lines. */
  groups: Record<number, GroupLine>;
}

class Numbers {
  data = new Float64Array(0);
  get(row: number): number | null { const v = this.data[row]; return v === v ? v : null; }
  set(row: number, v: any): boolean {
    const n = v == null ? NaN : Number(v), old = this.data[row];
    this.data[row] = n;
    return n !== old && (n === n || old === old);
  }
  grow(cap: number): void { const old = this.data; this.data = new Float64Array(cap).fill(NaN); this.data.set(old); }
}
/** Every text is there once, and rows have its number. 0 is none. */
class Texts {
  codes = new Uint32Array(0);
  private words: (string | null)[] = [null];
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

export class Core {
  private readonly engine = new Engine();
  private readonly keys = new Keys();
  private readonly columns: (Numbers | Texts | Keys)[];
  private readonly place = new Map<string, number>();
  private readonly totals: number[] = [];
  /** 1 for columns that decide where a row goes or what a total is. */
  private used: Uint8Array;
  private cap = 0;
  private order = 0;
  private state: State = { sort: [], group: [], filter: {}, open: 0 };
  /** The chosen row, or group as a number below 0. */
  private chosen: number | null = null;

  constructor(private readonly specs: ColumnSpec[], private readonly key: string) {
    this.columns = specs.map((c) => (c.name === key ? this.keys : c.kind === 'number' ? new Numbers() : new Texts()));
    specs.forEach((c, i) => { this.place.set(c.name, i); if (c.total) this.totals.push(i); });
    if (!this.place.has(key)) throw new Error(`There is no column "${key}" for the keys`);
    this.used = new Uint8Array(specs.length);
    this.engine.setLayout(PLAIN);
    this.set({});
  }

  get size(): number { return this.engine.rowCount; }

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
  }
  /** The row with a key, which is made if there is none. */
  private rowFor(key: string): number {
    const known = this.keys.rows.get(key);
    if (known !== undefined) return known;
    if (this.keys.rows.size >= this.cap) this.room(Math.max(1024, this.cap >> 1));
    const row = this.engine.addRow(this.order++);
    this.keys.name(row, key);
    for (const c of this.columns) c.set(row, null);
    return row;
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
      const list = lists[this.specs[c].name], column = this.columns[c], tell = this.used[c] === 1;
      for (let i = 0; i < n; i++) if (column.set(rows[i], list[i]) && tell) this.engine.touchRow(rows[i]);
    }
  }
  change(cells: Cells): void {
    const rows = cells.keys.map((key) => (cells.known ? this.keys.rows.get(key) ?? -1 : this.rowFor(key)));
    for (let i = 0; i < cells.rows.length; i++) {
      const c = cells.columns[i], row = rows[cells.rows[i]];
      if (row < 0) continue;
      if (this.columns[c].set(row, this.specs[c].kind === 'number' ? cells.numbers[i] : cells.texts[i]) && this.used[c] === 1) this.engine.touchRow(row);
    }
  }
  remove(keys: string[]): void {
    for (const key of keys) {
      const row = this.keys.rows.get(key);
      if (row === undefined) continue;
      this.engine.removeRow(row);
      if (row === this.chosen) this.chosen = null;
      this.keys.drop(row);
    }
  }

  set(news: Partial<State>): void {
    const { engine } = this, old = this.state;
    const state = this.state = { ...old, ...news };
    const value = (i: number) => { const c = this.columns[i]; return (row: number) => c.get(row); };
    const groups = state.group.map((name) => this.at(name));
    const tests = Object.entries(state.filter).map(([name, test]) => ({ i: this.at(name), pass: this.test(this.at(name), test) }));
    const sorts = state.sort.map((s): SortSpec & { i: number } => {
      const down = s.startsWith('-'), i = this.at(down ? s.slice(1) : s);
      return { i, value: value(i), dir: down ? -1 : 1, compare: null, agg: this.totals.indexOf(i), levels: groups.flatMap((g, level) => (g === i ? [level] : [])) };
    });
    this.used = new Uint8Array(this.specs.length);
    // without groups there is nowhere to show totals
    for (const i of [...groups, ...tests.map((t) => t.i), ...sorts.map((s) => s.i), ...(groups.length > 0 ? this.totals : [])]) this.used[i] = 1;
    if (news.group !== undefined || news.open !== undefined || old.group !== state.group) {
      const aggs = groups.length === 0 ? [] : this.totals.map((i): AggSpec => ({ kind: this.specs[i].total!, value: value(i) }));
      if (this.chosen !== null && this.chosen < 0) this.chosen = null;
      engine.setGroups(groups.map((i) => { const get = value(i); return { value: get, key: (v: any) => (v === null ? '' : String(v)) }; }), aggs, state.open, true);
    }
    if (news.filter !== undefined) engine.setFilter(tests.length === 0 ? null : (row) => tests.every((t) => t.pass(row)));
    engine.setSorts(sorts);
  }
  private test(i: number, { min = -Infinity, max = Infinity, has, contains }: Test): (row: number) => boolean {
    const c = this.columns[i];
    if (this.specs[i].kind === 'number') return (row) => { const v = c.get(row) as number | null; return v !== null && v >= min && v <= max; };
    const some = has && new Set(has), part = contains?.toLowerCase();
    return (row) => { const v = c.get(row) as string | null; return (!some || some.has(v!)) && (part === undefined || (v !== null && v.toLowerCase().includes(part))); };
  }

  /** Opens a group that `look` showed, or closes it. */
  toggle(line: number): void {
    if (line < 0 && nodeOf(line) < this.engine.nodeCount) this.engine.setOpen(nodeOf(line), !this.engine.isOpen(nodeOf(line)));
  }

  /** Follows what is in a line: either what the page saw there, or whatever is there now. */
  choose(what: { line: number } | { at: number } | null): void {
    if (what === null) this.chosen = null;
    else if ('line' in what) this.chosen = what.line;
    else {
      if (this.engine.pending) this.engine.flush();
      this.chosen = this.engine.window(Math.max(0, Math.min(what.at, this.engine.displayed - 1)), 1)[0] ?? null;
    }
  }

  /** Rows by their keys, with null for those that are not there. */
  read(keys: string[]): (Record<string, any> | null)[] {
    return keys.map((key) => { const row = this.keys.rows.get(key); return row === undefined ? null : Object.fromEntries(this.specs.map((c, i) => [c.name, this.columns[i].get(row)])); });
  }

  look(view: View): Frame {
    const { engine, specs } = this;
    if (engine.pending) engine.flush();
    const total = engine.displayed, first = Math.max(0, Math.min(view.first, total - 1));
    const lines = engine.window(first, Math.min(view.count, total - first)).slice();
    const w = view.columns.length, numbers = new Float64Array(lines.length * w).fill(NaN);
    const texts: Frame['texts'] = {}, groups: Frame['groups'] = {};
    for (let i = 0; i < lines.length; i++) if (lines[i] < 0) {
      const node = nodeOf(lines[i]);
      groups[i] = { key: engine.keyOfNode(node), level: engine.levelOf(node), size: engine.sizeOf(node), open: engine.isOpen(node) };
    }
    view.columns.forEach((c, k) => {
      const column = this.columns[c], a = this.totals.indexOf(c);
      if (specs[c].kind === 'number') {
        for (let i = 0; i < lines.length; i++) {
          const v = lines[i] >= 0 ? (column.get(lines[i]) as number | null) : a >= 0 ? engine.aggValue(nodeOf(lines[i]), a) : null;
          if (typeof v === 'number') numbers[i * w + k] = v;
        }
      } else texts[c] = Array.from(lines, (line) => (line >= 0 ? (column.get(line) as string | null) : null));
    });
    const keys = Array.from(lines, (line) => (line >= 0 ? this.keys.get(line) : null));
    // grouped anew, the group may be no more
    const chosen = this.chosen === null || (this.chosen < 0 && nodeOf(this.chosen) >= engine.nodeCount) ? -1 : engine.positionOf(this.chosen);
    return { first, total, columns: view.columns, lines, keys, chosen, numbers, texts, groups };
  }
}
