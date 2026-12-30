/** Rows that stay on a server: stands in for the worker, and loads what comes into view in blocks. */
import { detailOf, isDetail } from '../../src/engine';
import { NOBOX, pivotName, STUB, type ColumnSpec, type Frame, type GroupLine, type Mark, type State, type Test, type View } from './core';
import type { Answer, Ask, Source } from './serve';

/** What the server is asked for. */
export interface Query {
  first: number; count: number;
  sort: string[]; filter: Record<string, Test>; search: string;
  /** The column whose groups are wanted, or null for rows. */
  by: string | null;
  /** The columns of the groups that these are in, with their values. In a tree, the keys of the rows on the way. */
  path: any[]; group: string[];
  totals: Record<string, string>; pivot: string[];
}
export interface Page {
  /** With `by`, one for each group, with its value in that column and its totals. */
  rows: Record<string, any>[];
  /** How many there are in all. Without it, the end is where fewer come than were asked for. */
  total?: number;
  /** How many rows are in each group. In a tree, how many are in each row, with 0 for none. */
  sizes?: number[];
  /** Totals of all rows. */
  grand?: Record<string, any>;
  /** The columns of a pivot. Rows have their values under the parts of the path and the name, with | between. */
  pivots?: { path: string[]; of: string }[];
}
export interface RemoteOptions {
  load(query: Query, signal: AbortSignal): Promise<Page>;
  /** How many rows to load at a time. */
  block?: number;
  /** How many blocks to keep. Those out of view the longest go first. */
  keep?: number;
  /** The values of a column for its filter. */
  values?(column: string): Promise<[any, number][]>;
}
interface Entry { id: number; key: string; row: Record<string, any>; size: number; group: boolean; store: Store; index: number }
interface Block { entries: Entry[]; old: boolean; busy: AbortController | null; failed: number; used: number }
interface Store { path: any[]; id: string; level: number; blocks: Map<number, Block>; total: number | null; most: number }
interface Item { line: number; entry: Entry | null; store: Store; index: number; parent: number; detail: boolean }



export function remote(options: RemoteOptions): Source & { /** Loads again what is in view, and the rest when it is. */ refresh(): void } {
  const size = options.block ?? 100, keep = Math.max(options.keep ?? 100, 4);
  let specs: ColumnSpec[] = [], keyName = '', state = {} as State, view: View = { first: 0, count: 0, columns: [] };
  let free = true, stale = false, planned = false, asked = 0, took = 0, round = 0, over = false;
  const stores = new Map<string, Store>(), open = new Set<string>(), shut = new Set<string>(), details = new Map<string, number>(), entries = new Map<number, Entry>(), ids = new Map<string, number>(), rows = new Map<string, Entry>();
  let nextRow = 0, nextGroup = -1, marks: (number | null)[] = [], grand: Record<string, any> | null = null, pivots: NonNullable<Frame['pivots']> = [], pivotNews = false;
  const pivotIndex = new Map<string, number>();
  /** Selected keys, or with `all` those that are not. */
  let picked = new Set<string>(), all = false, anchor: number | null = null;

  const tell = (a: Answer) => { if (!over) source.onmessage?.({ data: a }); };
  const wrong = (e: unknown) => tell({ error: String(e instanceof Error ? e.message : e) });
  const store = (path: any[]): Store => {
    const id = JSON.stringify(path);
    let s = stores.get(id);
    if (!s) stores.set(id, s = { path, id, level: path.length, blocks: new Map(), total: null, most: 0 });
    return s;
  };
  const byAt = (level: number): string | null => (state.tree !== null ? null : state.group[level] ?? null);
  const grouped = () => state.tree !== null || state.group.length > 0;
  /** How many there are, or are thought to be. */
  const count = (s: Store) => s.total ?? s.most + (s.blocks.size === 0 ? 1 : size);
  const wayOf = (e: Entry) => [...e.store.path, state.tree !== null ? e.key : e.row[byAt(e.store.level)!] ?? null];
  const isOpen = (e: Entry) => { if (!e.group) return false; const id = JSON.stringify(wayOf(e)); return open.has(id) || (e.store.level < state.open && !shut.has(id)); };
  const entryAt = (s: Store, i: number): Entry | null => s.blocks.get(Math.floor(i / size))?.entries[i % size] ?? null;

  async function load(s: Store, n: number): Promise<void> {
    const old = s.blocks.get(n), busy = new AbortController(), b: Block = old ?? { entries: [], old: true, busy, failed: 0, used: round };
    s.blocks.set(n, b);
    b.busy = busy;
    const query: Query = { first: n * size, count: size, sort: state.sort, filter: state.filter, search: state.search, by: byAt(s.level), path: s.path, group: state.group, totals: state.totals, pivot: state.pivot };
    try {
      const page = await options.load(query, busy.signal);
      if (busy.signal.aborted) return;
      for (const e of b.entries) if (rows.get(e.key) === e) rows.delete(e.key);
      b.entries = page.rows.map((row, i): Entry => {
        const group = byAt(s.level) !== null || (state.tree !== null && !!page.sizes?.[i]), plain = byAt(s.level) === null;
        const key = plain ? String(row[keyName]) : '', name = plain ? `r${key}` : `g${JSON.stringify([...s.path, row[byAt(s.level)!] ?? null])}`;
        let id = ids.get(name);
        // a row of a tree can get something in it
        if (id === undefined) ids.set(name, id = plain ? nextRow++ : nextGroup--);
        const e: Entry = { id, key, row, size: page.sizes?.[i] ?? 0, group, store: s, index: n * size + i };
        entries.set(id, e);
        if (plain) rows.set(key, e);
        return e;
      });
      b.old = false;
      b.failed = 0;
      s.most = Math.max(s.most, n * size + page.rows.length);
      if (page.total !== undefined) s.total = page.total; else if (page.rows.length < size) s.total = n * size + page.rows.length;
      if (s.level === 0 && page.grand) ({ grand } = page);
      if (page.pivots) {
        const next = page.pivots.map(({ path, of }) => { const name = pivotName(path, of); let index = pivotIndex.get(name); if (index === undefined) pivotIndex.set(name, index = specs.length + 2 + pivotIndex.size); return { index, name, path, of: specs.findIndex((c) => c.name === of) }; });
        if (JSON.stringify(next) !== JSON.stringify(pivots)) { pivots = next; pivotNews = true; }
      }
    } catch (e) {
      if (busy.signal.aborted) return;
      b.failed = performance.now();
      wrong(e);
    }
    b.busy = null;
    changed();
  }
  /** Loads the blocks that some places are in. */
  function need(s: Store, i: number): Promise<void> | null {
    const n = Math.floor(i / size), b = s.blocks.get(n);
    if (b) b.used = round;
    if (b && (b.busy || !b.old || (b.failed > 0 && performance.now() - b.failed < 3000))) return null;
    return load(s, n);
  }
  function forget(everything: boolean): void {
    for (const s of stores.values()) for (const [n, b] of s.blocks) { b.busy?.abort(); b.busy = null; b.old = true; b.failed = 0; if (everything || b.entries.length === 0) s.blocks.delete(n); }
    if (everything) { stores.clear(); entries.clear(); rows.clear(); grand = null; }
  }
  /** Lets go of blocks that were not looked at for long. */
  function trim(): void {
    const kept = [...stores.values()].flatMap((s) => [...s.blocks].map(([n, b]) => ({ s, n, b })));
    if (kept.length <= keep) return;
    for (const { s, n, b } of kept.sort((x, y) => x.b.used - y.b.used).slice(0, kept.length - keep)) {
      if (b.used >= round - 1 || b.busy || b.entries.some((e) => isOpen(e) || details.has(e.key))) continue;
      for (const e of b.entries) { entries.delete(e.id); if (rows.get(e.key) === e) rows.delete(e.key); }
      s.blocks.delete(n);
    }
  }

  // ── where lines are ──

  /** Places in a store with something below them. */
  function below(s: Store, lo: number, hi: number): { index: number; lines: number; child: Store | null }[] {
    const out: { index: number; lines: number; child: Store | null }[] = [];
    for (const b of s.blocks.values()) for (const e of b.entries) {
      if (e.index < lo || e.index >= hi) continue;
      if (isOpen(e)) { const child = store(wayOf(e)); out.push({ index: e.index, lines: height(child), child }); } else if (!e.group && details.has(e.key)) out.push({ index: e.index, lines: details.get(e.key)!, child: null });
    }
    return out.sort((a, b) => a.index - b.index);
  }
  const height = (s: Store, lo = 0, hi = count(s)): number => below(s, lo, hi).reduce((n, x) => n + x.lines, hi - lo);
  function range(): [number, number] {
    const n = count(store([])), { page } = state;
    if (!page) return [0, n];
    page.at = Math.max(0, Math.min(page.at, Math.ceil(n / page.size) - 1));
    return [page.at * page.size, Math.min(n, (page.at + 1) * page.size)];
  }
  /** What is on some lines, and the groups around them. */
  function walk(first: number, last: number): { items: Item[]; heads: Map<number, Item> } {
    const items: Item[] = [], heads = new Map<number, Item>();
    const go = (s: Store, lo: number, hi: number, line: number, parent: number): void => {
      let i = lo;
      const run = (to: number) => {
        for (let k = Math.max(i, i + first - line); k < to && line + k - i < last; k++) items.push({ line: line + k - i, entry: entryAt(s, k), store: s, index: k, parent, detail: false });
        line += to - i;
        i = to;
      };
      for (const x of below(s, lo, hi)) {
        run(x.index + 1);
        if (line < last && line + x.lines > first) {
          const entry = entryAt(s, x.index)!, at = line - 1;
          if (x.child) { heads.set(at, { line: at, entry, store: s, index: x.index, parent, detail: false }); go(x.child, 0, count(x.child), line, at); }
          else for (let k = Math.max(line, first); k < Math.min(line + x.lines, last); k++) items.push({ line: k, entry, store: s, index: x.index, parent, detail: true });
        }
        line += x.lines;
      }
      run(hi);
    };
    const [lo, hi] = range();
    go(store([]), lo, hi, 0, -1);
    return { items, heads };
  }
  /** Which line has something, or -1. */
  function lineOf(id: number | null): number {
    if (id === null) return -1;
    if (id >= STUB && !isDetail(id)) return id - STUB;
    const e = entries.get(isDetail(id) ? id - detailOf(0) : id);
    if (!e || entryAt(e.store, e.index) !== e) return -1;
    let line = 0, at: Entry | undefined = e;
    for (;;) {
      const { store: s, index }: Entry = at, lo = s.level === 0 ? range()[0] : 0, hi = s.level === 0 ? range()[1] : count(s);
      if (index < lo || index >= hi) return -1;
      line += index - lo + below(s, lo, index).reduce((n, x) => n + x.lines, 0);
      if (s.level === 0) return line;
      line++;
      const parent: Entry | undefined = [...store(s.path.slice(0, -1)).blocks.values()].flatMap((b) => b.entries).find((x) => x.group && JSON.stringify(wayOf(x)) === s.id);
      if (!parent || !isOpen(parent)) return -1;
      at = parent;
    }
  }
  const idOf = (item: Item) => (item.entry === null ? STUB + item.line : item.detail ? detailOf(item.entry.id) : item.entry.id);
  function find(m: Mark | null): number | null {
    if (m === null) return null;
    if ('keep' in m) return marks[m.keep] ?? null;
    if ('line' in m) return isDetail(m.line) ? m.line - detailOf(0) : m.line;
    if ('key' in m) return rows.get(m.key)?.id ?? null;
    const [lo, hi] = range(), at = Math.max(0, Math.min(m.at, height(store([]), lo, hi) - 1)), item = walk(at, at + 1).items[0];
    return item ? idOf(item) : null;
  }

  // ── what is there ──

  const isPicked = (key: string) => picked.has(key) !== all;
  const put = (key: string, on: boolean) => { if (on !== all) picked.add(key); else picked.delete(key); };
  const value = (e: Entry | null, c: number): any => {
    if (e === null) return null;
    const spec = specs[c], v = e.row[spec ? spec.name : pivots.find((p) => p.index === c)?.name ?? ''];
    if (v == null) return null;
    return spec?.kind === 'date' ? (typeof v === 'number' ? v : Date.parse(v)) : v;
  };
  const num = (v: any) => (v === null || v === '' ? NaN : Number(v));
  const groupOf = (item: Item): GroupLine | undefined => {
    const e = item.entry;
    if (e === null || item.detail) return undefined;
    const label = state.tree !== null ? String((state.label === null ? null : e.row[state.label]) ?? e.key) : String(e.row[byAt(item.store.level) ?? ''] ?? '');
    return e.group ? { key: label, level: item.store.level, size: e.size, open: isOpen(e) } : state.tree !== null ? { key: label, level: item.store.level, size: 0, open: false, leaf: true } : undefined;
  };
  function look(): Frame {
    const [lo, hi] = range(), total = height(store([]), lo, hi), first = Math.max(0, Math.min(view.first, total - 1)), { items, heads } = walk(first, Math.min(total, first + view.count)), w = view.columns.length;
    const values = (e: Entry | null | Record<string, any>, plain = false) => {
      const own = new Float64Array(w).fill(NaN), words: Record<number, string | null> = {};
      view.columns.forEach((c, k) => { const v = value(plain ? { row: e } as Entry : e as Entry, c); if (specs[c]?.kind === 'text') words[c] = v === null ? null : String(v); else own[k] = num(v); });
      return { numbers: own, texts: words };
    };
    const numbers = new Float64Array(items.length * w), texts: Frame['texts'] = {}, groups: Frame['groups'] = {};
    for (const c of view.columns) if (specs[c]?.kind === 'text') texts[c] = [];
    items.forEach((item, i) => {
      const v = values(item.detail ? null : item.entry), g = groupOf(item);
      numbers.set(v.numbers, i * w);
      for (const c in v.texts) texts[c][i] = v.texts[c];
      if (g) groups[i] = g;
    });
    const plainKey = (item: Item) => (item.entry === null || item.entry.key === '' ? null : item.entry.key), root = store([]).total;
    const frame: Frame = {
      first, total, columns: view.columns, lines: Int32Array.from(items, idOf), keys: items.map(plainKey), marks: marks.map(lineOf), numbers, texts, groups,
      parents: grouped() ? Int32Array.from(items, (x) => x.parent) : null,
      outer: [...heads.values()].filter((h) => h.line < first).map((h) => ({ at: h.line, line: h.entry!.id, group: groupOf(h)!, parent: h.parent, ...values(h.entry) })),
      grand: state.grand && grand ? values(grand, true) : null,
      picked: state.select ? Uint8Array.from(items, (x) => { const k = plainKey(x); return k === null || x.detail ? NOBOX : isPicked(k) ? 1 : 0; }) : null,
      counts: { rows: root ?? count(store([])), shown: root ?? count(store([])), picked: all ? Math.max(0, (root ?? 0) - picked.size) : picked.size, pages: state.page ? Math.max(1, Math.ceil(count(store([])) / state.page.size)) : 1, page: state.page?.at ?? 0 },
    };
    if (pivotNews) { pivotNews = false; frame.pivots = pivots; }
    round++;
    for (const item of items) if (!item.detail) need(item.store, item.index);
    trim();
    return frame;
  }
  function plan(): void {
    if (planned || !free || !stale || over) return;
    planned = true;
    setTimeout(() => {
      planned = stale = false;
      if (over) return;
      const t = performance.now();
      let frame: Frame;
      try { frame = look(); } catch (e) { wrong(e); return; }
      took = performance.now() - t;
      free = false;
      tell({ frame, took, asked });
    });
  }
  function changed(): void { stale = true; plan(); }

  /** Loads all there is between two lines, as far as that is reasonable. */
  async function reach(from: number, to: number): Promise<Item[]> {
    for (;;) {
      const { items } = walk(from, Math.min(to + 1, from + 100_000)), loads = items.flatMap((x) => (x.entry === null ? [need(x.store, x.index)] : [])).filter((p) => p !== null);
      if (loads.length === 0) return items;
      await Promise.all(loads);
    }
  }
  const answer: Record<string, (...of: any[]) => any> = {
    read: (keys: string[]) => keys.map((k) => { const e = rows.get(k); return e ? Object.fromEntries(specs.map((_, c) => [specs[c].name, value(e, c)])) : null; }),
    async take(r: any, columns: number[]) {
      const ends = 'marks' in r ? r.marks.map((i: number) => lineOf(marks[i] ?? null)) : [r.from, r.to];
      if ('marks' in r && ends.some((x: number) => x < 0)) return { keys: [], lines: [], groups: {}, values: columns.map(() => []) };
      const items = (await reach(Math.min(...ends), Math.max(...ends))).filter((x) => !x.detail), groups: Record<number, GroupLine> = {};
      items.forEach((x, i) => { const g = groupOf(x); if (g) groups[i] = g; });
      return { keys: items.map((x) => x.entry?.key || null), lines: items.map(idOf), groups, values: columns.map((c) => items.map((x, i) => (c === specs.length ? groups[i]?.key ?? null : value(x.entry, c)))) };
    },
    stats(ranges: { marks: [number, number]; columns: number[] }[]) {
      const out = { cells: 0, numbers: 0, sum: 0, min: Infinity, max: -Infinity }, seen = new Set<string>();
      for (const r of ranges) {
        const ends = r.marks.map((i) => lineOf(marks[i] ?? null));
        if (ends.some((x) => x < 0)) continue;
        for (const x of walk(Math.min(...ends), Math.max(...ends) + 1).items) if (!x.detail) for (const c of r.columns) {
          const id = `${x.line}|${c}`, v = value(x.entry, c);
          if (seen.has(id)) continue;
          seen.add(id);
          out.cells++;
          if (typeof v === 'number' && specs[c]?.kind !== 'date') { out.numbers++; out.sum += v; out.min = Math.min(out.min, v); out.max = Math.max(out.max, v); }
        }
      }
      return out;
    },
    values: (name: string) => options.values?.(name) ?? null,
    selected: () => (all ? [...rows.keys()].filter(isPicked) : [...picked]),
    lines: (keys: string[]) => keys.map((k) => lineOf(rows.get(k)?.id ?? null)),
    spread: () => { throw new Error('Totals that a server makes cannot be shared among rows'); },
    homeAt: () => { throw new Error('Rows of a server cannot be moved'); },
  };

  function pick(what: Extract<Ask, { do: 'pick' }>['what']): void {
    if (!state.select) return;
    if ('all' in what) { picked = new Set(); all = what.all && state.select === 'many'; return; }
    if ('keys' in what) { if (state.select === 'one') { picked = new Set(); all = false; } for (const k of what.keys) put(k, what.on); return; }
    const e = entries.get(what.line);
    if (!e || e.key === '') return;
    const on = what.how !== 'toggle' || !isPicked(e.key), a = lineOf(anchor), b = lineOf(e.id);
    if (what.how !== 'toggle' || state.select === 'one') { picked = new Set(); all = false; }
    if (what.how === 'to' && a >= 0 && state.select === 'many') { for (const x of walk(Math.min(a, b), Math.max(a, b) + 1).items) if (x.entry?.key) put(x.entry.key, true); return; }
    put(e.key, on);
    anchor = e.id;
  }

  const source: Source & { refresh(): void } = {
    onmessage: null,
    terminate() { over = true; forget(true); },
    refresh() {
      // what failed may be out of view by now, and still counts for where the lines are
      const failed = [...stores.values()].flatMap((s) => [...s.blocks].flatMap(([n, b]) => (b.failed > 0 ? [[s, n * size] as const] : [])));
      forget(false);
      for (const [s, i] of failed) void need(s, i);
      changed();
    },
    postMessage(m) {
      if (over) return;
      try {
        switch (m.do) {
          case 'start': specs = m.columns; keyName = m.key; break;
          case 'set': {
            const old = state, now = (...names: (keyof State)[]) => names.some((n) => JSON.stringify(old[n]) !== JSON.stringify(m.state[n] === undefined ? old[n] : m.state[n]));
            const regroup = now('group', 'tree', 'open'), again = regroup || now('sort', 'filter', 'search', 'totals', 'pivot');
            state = { ...old, ...m.state };
            if (state.page) state.page = { ...state.page };
            if (regroup) { open.clear(); shut.clear(); marks = marks.map(() => null); }
            if (now('pivot') && pivots.length > 0) { pivots = []; pivotNews = true; }
            if (again) forget(true);
            break;
          }
          case 'view': ({ view } = m); break;
          case 'toggle': {
            const e = entries.get(m.line);
            if (e?.group) { const id = JSON.stringify(wayOf(e)); if (isOpen(e)) { open.delete(id); shut.add(id); } else { open.add(id); shut.delete(id); void need(store(wayOf(e)), 0); } }
            break;
          }
          case 'unfold': for (const e of entries.values()) if (e.group) { const id = JSON.stringify(wayOf(e)), on = typeof m.open === 'number' ? e.store.level < m.open : m.open; (on ? open : shut).add(id); (on ? shut : open).delete(id); } break;
          case 'detail': if (m.lines > 0) details.set(m.key, Math.ceil(m.lines)); else details.delete(m.key); break;
          case 'follow': marks = m.marks.map(find); break;
          case 'pick': pick(m.what); break;
          case 'change': m.cells.rows.forEach((r, i) => { const e = rows.get(m.cells.keys[r]), c = specs[m.cells.columns[i]], n = m.cells.numbers[i]; if (e) e.row[c.name] = c.kind === 'text' ? m.cells.texts[i] : n !== n ? null : c.kind === 'bool' ? n === 1 : n; }); break;
          case 'put': for (let i = 0; i < m.lists[keyName].length; i++) { const e = rows.get(String(m.lists[keyName][i])); if (e) for (const name in m.lists) e.row[name] = m.lists[name][i]; } break;
          case 'remove': for (const key of m.keys) { picked.delete(key); details.delete(key); } forget(false); break;
          case 'move': throw new Error('Rows of a server cannot be moved');
          case 'ask': void Promise.resolve().then(() => answer[m.what](...m.of)).then((result) => tell({ id: m.id, result }), (e) => tell({ id: m.id, error: String(e instanceof Error ? e.message : e) })); break;
          case 'seen': free = true; break;
        }
      } catch (e) { wrong(e); }
      if (m.do !== 'seen') { asked++; stale = true; }
      plan();
    },
  };
  return source;
}
