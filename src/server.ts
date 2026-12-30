import { Engine, compareValues } from './engine';
import type { Column } from './columns';
import type { Grid } from './grid';
import { RowNode } from './node';
import type {
  IServerSideDatasource, IServerSideGetRowsRequest, LoadSuccessParams, RefreshServerSideParams, ServerSideGroupLevelState, ServerSideTransaction, ServerSideTransactionResult,
} from './types';
import { warnOnce } from './warn';

/** A row or group that a server sent, or a stand-in for one that has yet to come. */
export class ServerNode<T = any> extends RowNode<T> {
  /** Where it is in its store. */
  index = 0;
  open = false;
  /** What is in the group, once it was open. */
  childStore: Store<T> | null = null;
  /** Its total row, once it had one. */
  foot: ServerFoot<T> | null = null;

  constructor(grid: Grid<T>, id: string | undefined, data: T | undefined, line: number, readonly store: Store<T>) { super(grid, id as string, data, line, false); }

  override get served(): boolean { return true; }
  /** Any number but the root's. */
  override get tree(): number { return this.line + 1; }
  override get footer(): boolean { return false; }
  override get level(): number { return this.store.level; }
  override get uiLevel(): number { return this.store.level; }
  override get parent(): RowNode<T> | null { return this.store.parent ?? this.grid.groupNode(0); }
  override get rowGroupColumn(): Column<T> | null { return this.group ? this.grid.levels[this.store.level] ?? null : null; }
  override get rowGroupIndex(): number | null { return this.rowGroupColumn === null ? null : this.store.level; }
  override get leafGroup(): boolean | undefined { return this.grid.tree !== null ? false : this.group ? this.store.level === this.grid.levels.length - 1 : undefined; }
  override get groupValue(): any { const c = this.rowGroupColumn; return this.stub ? undefined : this.grid.tree !== null ? this.key : c?.dataValue(this); }
  override get key(): string | null {
    if (!this.group || this.stub) return null;
    if (this.grid.tree !== null) return String(this.grid.options.getServerSideGroupKey?.(this.data as T) ?? '');
    const c = this.rowGroupColumn;
    return c === null ? null : c.key(c.dataValue(this), this);
  }
  override get groupData(): Record<string, any> | null {
    const { showing, tree } = this.grid;
    if ((!this.group && tree === null) || this.stub) return null;
    return Object.fromEntries(showing.filter((c) => tree !== null || c.shows(this.rowGroupColumn)).map((c) => [c.colId, tree !== null ? c.treeValue(this) : this.groupValue]));
  }
  override get aggData(): undefined { return undefined; }
  /** An open group leaves its totals to its total row. */
  override get blank(): boolean { return this.open && !this.grid.options.groupSuppressBlankHeader && this.grid.server!.footOf(this) !== 0; }
  override get allChildrenCount(): number | null { return (this.group || this.grid.tree !== null) && !this.stub ? this.grid.options.getChildCount?.(this.data) ?? null : null; }
  override get childrenAfterGroup(): RowNode<T>[] | null { return this.childStore?.loaded() ?? null; }
  override get childrenAfterFilter(): RowNode<T>[] | null { return this.childrenAfterGroup; }
  override get childrenAfterSort(): RowNode<T>[] | null { return this.childrenAfterGroup; }
  override get allLeafChildren(): RowNode<T>[] | null { return this.childrenAfterGroup?.flatMap((n) => (n.group ? n.allLeafChildren ?? [] : [n])) ?? null; }
  override getAggregatedChildren(): RowNode<T>[] { return this.childrenAfterGroup ?? []; }
  override get expanded(): boolean { return this.group ? this.open : super.expanded; }
  override set expanded(open: boolean) { this.setExpanded(open); }
  override setExpanded(open: boolean, event?: Event): void { if (!this.stub && !this.footer && !this.destroyed) super.setExpanded(open, event); }
  override isExpandable(): boolean { return !this.stub && super.isExpandable(); }
  override get selectable(): boolean { return !this.stub && super.selectable; }
}

/** The total row of a group, with the group's own data, or that of all rows, with what the server says they come to. */
export class ServerFoot<T = any> extends ServerNode<T> {
  constructor(grid: Grid<T>, line: number, store: Store<T>, readonly of: ServerNode<T> | null, data: T | undefined) {
    super(grid, `rowGroupFooter_${of === null ? 'ROOT_NODE_ID' : of.id}`, data, line, store);
    this.group = of !== null;
  }
  override get tree(): number { return this.of === null ? 0 : this.of.tree; }
  override get footer(): boolean { return true; }
  override get level(): number { return this.of === null ? -1 : this.store.level; }
  override get uiLevel(): number { return this.of === null ? 0 : this.store.level + 1; }
  override get rowGroupColumn(): Column<T> | null { return this.of === null ? null : super.rowGroupColumn; }
  override get leafGroup(): boolean | undefined { return this.of === null ? undefined : super.leafGroup; }
  override get key(): string | null { return this.of === null ? null : super.key; }
  override get groupData(): Record<string, any> | null { return this.of === null ? null : super.groupData; }
  override get blank(): boolean { return false; }
  override get allChildrenCount(): number | null { return null; }
  override get selectable(): boolean { return false; }
  override isSelected(): boolean { return false; }
}

/** The rows at one level below one group. Only those that were loaded or came into view are there. */
export class Store<T = any> {
  /** By their place, stand-ins too. */
  readonly rows = new Map<number, ServerNode<T>>();
  /** Requests under way, by block. One that is not in here any more is not waited for. */
  readonly loading = new Map<number, object>();
  readonly failed = new Set<number>();
  /** Blocks the server has answered for, so that what is missing in them is not asked for again. */
  readonly answered = new Set<number>();
  /** Blocks to be loaded once more while their rows stay. */
  readonly again = new Set<number>();
  /** When a block was last in view. */
  readonly seen = new Map<number, number>();
  refreshing = false;
  /** The number of rows is not from the server, but from a block that was not full. */
  guessed = false;
  /** How often a block lost rows to another one that came with them, since the last refresh. */
  readonly robbed = new Map<number, number>();
  known = false;
  info: any = {};
  size: number;
  /** How many blocks it keeps, or undefined for all. */
  most: number | undefined;

  constructor(readonly server: Server<T>, readonly parent: ServerNode<T> | null, public count: number) {
    this.size = server.grid.options.cacheBlockSize ?? 100;
    if (!(this.size > 0)) this.size = 100;
    this.most = server.grid.options.maxBlocksInCache;
  }

  get level(): number { return this.parent === null ? 0 : this.parent.level + 1; }
  get route(): string[] { return this.parent === null ? [] : [...this.parent.store.route, this.parent.key ?? '']; }
  /** Whether what is in it is groups. In a tree each row says so itself. */
  get grouped(): boolean { return this.level < this.server.grid.levels.length; }

  /** Open groups in here, in order. */
  opened(): ServerNode<T>[] { return [...this.rows.values()].filter((n) => n.open && n.childStore !== null).sort((a, b) => a.index - b.index); }
  /** Whether all its rows are there. */
  get whole(): boolean { return this.known && this.loaded().length === this.count; }
  loaded(): ServerNode<T>[] { return [...this.rows.values()].filter((n) => !n.stub).sort((a, b) => a.index - b.index); }
  at(i: number): ServerNode<T> { return this.rows.get(i) ?? this.server.standIn(this, i); }
  blockOf(i: number): number { return Math.floor(i / this.size); }
}

/** A line that has no row yet. */
const NONE = 2 ** 30 - 1;

/** The lines on display come from the stores instead of from rows that are all there. */
export class ServerEngine extends Engine {
  server!: Server;
  private byTree(node: number): ServerNode { return this.server.grid.rows[node - 1] as ServerNode; }
  override get displayed(): number { return this.server.shape().total; }
  override get pending(): boolean { return this.server.stale || super.pending; }
  override flush(): void { super.flush(); this.server.stale = false; }
  /** With `peek` nothing is made to stand in for rows that are not there. */
  override window(first: number, count: number, peek = false): Int32Array { return this.server.window(first, count, peek); }
  override positionOf(line: number): number { return this.server.positionOf(line); }
  override get rowCount(): number { return this.displayed; }
  override get hasGrand(): boolean { return this.server.total !== undefined && this.displayed > 0; }
  override starts(): null { return null; }
  // rows are nowhere but in their stores
  override touchRow(row: number): void { this.server.touch(row); }
  override park(): void {}
  override orderOf(row: number): number { return row; }

  // what the view asks about groups to have them stick
  override footAt(node: number): number { return node === 0 ? this.server.grandAt : this.isOpen(node) ? this.server.footOf(this.byTree(node)) : 0; }
  override hasHead(): boolean { return true; }
  override isFirstIn(): boolean { return false; }
  override isOpen(node: number): boolean { return node > 0 && this.byTree(node).open; }
  override linesOf(node: number): number { return node === 0 ? this.displayed : 1 + (this.server.partOf(this.byTree(node))?.size ?? 0); }
  override groupWith(node: number, at: number, line: number): [node: number, at: number] | null {
    const { below } = this.server.shape();
    const store = node === 0 ? this.server.root : this.byTree(node).childStore;
    let hit: [number, number] | null = null;
    for (const part of (store && below.get(store)?.parts) || []) {
      const from = at + part.at;
      if (from >= line) break;
      hit = from + part.size >= line - 1 || from + part.size >= line ? [part.node.tree, from] : null;
    }
    return hit;
  }
}

/** What a request depends on besides the place of the rows. */
interface Terms<T> { groups: Column<T>[]; values: string; pivots: string; filters: string; sorts: { colId: string; sort: string }[] }

/** An open group: where its line is among those of its store, and how many lines follow that. */
interface Part { node: ServerNode; at: number; size: number; foot: ServerFoot | null; top: boolean }
interface Shape { total: number; below: Map<Store, { parts: Part[]; total: number }>; grand: ServerFoot | null }

/** Rows that a server sorts, filters, groups and totals, and that are loaded in blocks as they come into view. */
export class Server<T = any> {
  root: Store<T>;
  /** Something about the lines changed since they were last looked at. */
  stale = true;
  readonly byId = new Map<string, ServerNode<T>>();
  private readonly free: number[] = [];
  /** Groups that were opened or closed, by id. They stay so when they are loaded anew. */
  private readonly unfolded = new Map<string, boolean>();
  /** What `expandAll` and `collapseAll` last said about those that are not there yet. */
  private every: boolean | null = null;
  /** What all rows come to, once the server said so. */
  total: T | undefined;
  private grand: ServerFoot<T> | null = null;
  /** The pivot result as the server names its fields. */
  fields: string[] | null = null;
  /** How far the page was scrolled down when all rows went. */
  private back: number | null = null;
  /** And where that left it. If it is elsewhere by the time rows come, somebody scrolled. */
  private left: number | null = null;
  private lookedAt = -1;
  private terms: Terms<T>;
  private laid: Shape | null = null;
  private timer = 0;
  private active = 0;
  private clock = 0;
  private nextId = 0;
  private source: IServerSideDatasource<T> | null = null;
  private queue: { tx: ServerSideTransaction<T>; done?: (res: ServerSideTransactionResult<T>) => void }[] = [];
  private queueTimer = 0;
  private gone = false;

  constructor(readonly grid: Grid<T>, readonly engine: ServerEngine) {
    engine.server = this;
    this.terms = this.read();
    this.root = new Store<T>(this, null, 1);
  }

  /** The columns are there, so the first rows can be asked for. */
  begin(): void {
    this.terms = this.read();
    this.root = this.store(null);
    this.source = this.grid.options.serverSideDatasource ?? null;
    this.changed();
    this.grid.modelUpdated();
  }

  // ── stores ───────────────────────────────────────────────────────────────────────────────────

  private store(parent: ServerNode<T> | null): Store<T> {
    const { options } = this.grid;
    const store = new Store<T>(this, parent, parent === null ? Math.max(1, options.serverSideInitialRowCount ?? 1) : 1);
    const { cacheBlockSize, maxBlocksInCache } = options.getServerSideGroupLevelParams?.({
      api: this.grid.api, context: options.context, level: store.level, parentRowNode: parent ?? undefined, rowGroupColumns: this.grid.groupColumns, pivotColumns: this.grid.pivotColumns, pivotMode: this.grid.pivotMode,
    }) ?? {};
    if (cacheBlockSize !== undefined && cacheBlockSize > 0) store.size = cacheBlockSize;
    if (maxBlocksInCache !== undefined) store.most = maxBlocksInCache;
    return store;
  }

  private changed(): void { this.stale = true; this.laid = null; this.grid.lines.changed(); this.grid.view?.schedule(); }
  touch(line: number): void { this.engine.rowVersion[line]++; this.grid.view?.schedule(); }

  private numbered<N extends ServerNode<T>>(make: (line: number) => N): N {
    const line = this.free.pop() ?? this.grid.rows.length;
    const { engine } = this;
    if (line >= engine.rowVersion.length) { const next = new Uint32Array(Math.max(256, line * 2)); next.set(engine.rowVersion); engine.rowVersion = next; }
    engine.rowVersion[line]++;
    const n = make(line);
    this.grid.rows[line] = n;
    return n;
  }

  standIn(store: Store<T>, index: number): ServerNode<T> {
    const n = this.numbered((line) => new ServerNode<T>(this.grid, undefined, undefined, line, store));
    n.stub = true;
    n.group = store.grouped;
    n.index = index;
    n.failedLoad = store.failed.has(store.blockOf(index));
    store.rows.set(index, n);
    return n;
  }

  private drop(n: ServerNode<T>): void {
    this.cutOff(n);
    if (n.master) this.unfolded.set(n.id, this.grid.details.isOpen(n));
    n.destroyed = true;
    if (this.byId.get(n.id) === n) this.byId.delete(n.id);
    if (n.store.rows.get(n.index) === n) n.store.rows.delete(n.index);
    if (!n.stub) { this.grid.details.rowOut(n); this.grid.selection.rowDropped(n); }
    this.release(n);
  }
  private release(n: ServerNode<T>): void {
    n.destroyed = true;
    delete this.grid.rows[n.line];
    this.free.push(n.line);
  }
  /** Forgets what is in a group. */
  private cutOff(n: ServerNode<T>): void {
    if (n.childStore !== null) this.empty(n.childStore);
    n.childStore = null;
    if (n.foot !== null) { this.release(n.foot); n.foot = null; }
  }

  /** Forgets every row of a store, and whatever is still on its way to it. */
  private empty(store: Store<T>): void {
    for (const n of [...store.rows.values()]) this.drop(n);
    this.active -= store.loading.size;
    for (const s of [store.loading, store.failed, store.answered, store.again, store.seen, store.robbed]) s.clear();
    store.refreshing = false;
  }

  /** Starts a store over. With `keep` it stays as long as it was. */
  private restart(store: Store<T>, keep: boolean): void {
    if (store === this.root && !keep) {
      const { scrollTop } = this.grid.view?.scroller ?? { scrollTop: 0 };
      if (scrollTop > 0) { this.back ??= scrollTop; this.left = null; }
      this.total = undefined;
    }
    this.empty(store);
    if (!keep) { store.count = 1; store.known = false; }
    this.changed();
  }

  // ── where the lines are ──────────────────────────────────────────────────────────────────────

  /** Where a group has its total row while it is open: 1 is above its rows, 2 below them. */
  footOf(n: ServerNode<T>): number { return !n.group || n.footer || (this.grid.pivotMode && n.leafGroup) ? 0 : this.wantsFoot(n); }
  private wantsFoot(n: ServerNode<T>): number {
    const { groupTotalRow: where, context } = this.grid.options;
    const at = typeof where === 'function' ? where({ node: n, api: this.grid.api, context }) : where;
    return at === 'top' ? 1 : at === 'bottom' ? 2 : 0;
  }
  get grandAt(): number {
    const { grandTotalRow: where } = this.grid.options;
    return this.total === undefined || (this.root.known && this.root.count === 0) ? 0 : where === 'top' ? 1 : where === 'bottom' ? 2 : 0;
  }

  private footFor(n: ServerNode<T>): void { n.foot ??= this.numbered((line) => new ServerFoot<T>(this.grid, line, n.store, n, n.data)); }

  shape(): Shape {
    if (this.laid !== null) return this.laid;
    const below: Shape['below'] = new Map();
    const measure = (store: Store<T>): number => {
      let more = 0;
      const parts = store.opened().map((node): Part => {
        const at = node.index + more;
        const where = this.footOf(node);
        if (where !== 0) this.footFor(node);
        const size = measure(node.childStore!) + Number(where !== 0);
        more += size;
        return { node, at, size, foot: where === 0 ? null : node.foot, top: where === 1 };
      });
      below.set(store, { parts, total: store.count + more });
      return store.count + more;
    };
    const lines = measure(this.root);
    if (this.grandAt !== 0) {
      this.grand ??= this.numbered((line) => new ServerFoot<T>(this.grid, line, this.root, null, this.total));
      if (this.grand.data !== this.total) { this.grand.data = this.total; this.touch(this.grand.line); }
    }
    return (this.laid = { total: lines + Number(this.grandAt !== 0), below, grand: this.grandAt === 0 ? null : this.grand });
  }
  /** The row with what all rows come to, where it is one of the lines. */
  get grandRow(): ServerFoot<T> | null { return this.shape().grand; }
  partOf(n: ServerNode<T>): Part | undefined { return this.shape().below.get(n.store)?.parts.find((p) => p.node === n); }

  window(first: number, count: number, peek = false): Int32Array {
    const { total, below, grand } = this.shape();
    const n = Math.max(0, Math.min(count, total - first));
    const out = new Int32Array(n);
    let filled = 0;
    let skip = first;
    const put = (line: number): void => { if (skip > 0) skip--; else if (filled < n) out[filled++] = line; };
    const walk = (store: Store<T>): void => {
      let at = 0;
      const run = (to: number) => {
        const step = Math.min(skip, to - at);
        skip -= step;
        for (at += step; at < to && filled < n; at++) out[filled++] = peek ? store.rows.get(at)?.line ?? NONE : store.at(at).line;
        at = to;
      };
      for (const part of below.get(store)!.parts) {
        if (filled >= n) return;
        run(part.node.index + 1);
        if (skip >= part.size) { skip -= part.size; continue; }
        if (part.foot !== null && part.top) put(part.foot.line);
        walk(part.node.childStore as Store<T>);
        if (part.foot !== null && !part.top) put(part.foot.line);
      }
      if (filled < n) run(store.count);
    };
    if (n > 0) {
      if (grand !== null && this.grandAt === 1) put(grand.line);
      walk(this.root);
      if (grand !== null && this.grandAt === 2) put(grand.line);
    }
    return out;
  }

  positionOf(line: number): number {
    const n = this.grid.rows[line] as ServerNode<T> | undefined;
    if (n === undefined || n.destroyed) return -1;
    const { below, grand, total } = this.shape();
    const top = Number(this.grandAt === 1);
    if (n === grand) return top === 1 ? 0 : total - 1;
    let at = top;
    let from: ServerNode<T> = n;
    if (n instanceof ServerFoot) {
      const part = n.of === null ? undefined : this.partOf(n.of);
      if (part?.foot !== n) return -1;
      from = n.of!;
      at += part.top ? 1 : part.size;
    }
    for (let node: ServerNode<T> | null = from; node !== null; node = node.store.parent) {
      const place = below.get(node.store);
      if (place === undefined) return -1;
      at += node.index;
      for (const part of place.parts) if (part.node.index < node.index) at += part.size; else break;
      const { parent } = node.store;
      if (parent !== null) {
        const part = this.partOf(parent);
        if (part === undefined) return -1;
        at += 1 + Number(part.foot !== null && part.top);
      }
    }
    return at;
  }

  /** Every row that is there, groups before what is in them, with the total rows of groups that were open if asked for. */
  each(visit: (n: ServerNode<T>) => void, stubs = true, feet = false): void {
    const walk = (store: Store<T>): void => {
      for (const n of [...store.rows.values()].sort((a, b) => a.index - b.index)) {
        if (stubs || !n.stub) visit(n);
        const foot = feet && n.childStore !== null && (n.open || this.grid.options.purgeClosedRowNodes !== true) ? this.footOf(n) : 0;
        if (foot !== 0) this.footFor(n);
        if (foot === 1) visit(n.foot!);
        if (n.childStore !== null) walk(n.childStore);
        if (foot === 2) visit(n.foot!);
      }
    };
    walk(this.root);
  }

  // ── loading ──────────────────────────────────────────────────────────────────────────────────

  setSource(source: IServerSideDatasource<T> | null | undefined): void {
    if (source === this.source) return;
    this.source?.destroy?.();
    this.source = source ?? null;
    this.unfolded.clear();
    this.restart(this.root, false);
  }

  /** Blocks of rows on display that are not there yet. */
  private missing(): { store: Store<T>; block: number }[] {
    const out: { store: Store<T>; block: number }[] = [];
    this.clock++;
    for (const n of this.grid.view.renderedNodes() as ServerNode<T>[]) {
      if (!(n instanceof ServerNode) || n.footer || n.destroyed) continue;
      const { store } = n;
      const block = store.blockOf(n.index);
      store.seen.set(block, this.clock);
      // the first answer says how many there are, and whether there are others to ask for
      if (!store.known && store.answered.size === 0 && (store.loading.size > 0 || out.some((x) => x.store === store))) continue;
      if (n.stub && !store.loading.has(block) && !store.failed.has(block) && !store.answered.has(block) && !out.some((x) => x.store === store && x.block === block)) out.push({ store, block });
    }
    return out;
  }

  /** The rows on display may be others now. */
  look(): void {
    if (this.gone) return;
    const { view, options: { blockLoadDebounceMillis: wait = 0 } } = this.grid;
    if (this.back !== null && this.root.answered.size === 0) this.left ??= view.scroller.scrollTop;
    if (this.back !== null && this.root.answered.size > 0) {
      // back to where the page was, if there is as much again
      const { scroller } = view;
      const { back } = this;
      this.back = null;
      if (scroller.scrollTop === (this.left ?? 0) && scroller.scrollHeight - scroller.clientHeight >= back) scroller.scrollTop = back;
    }
    if (this.source === null) return;
    const { scrollTop } = view.scroller;
    if (wait > 0 && this.timer !== 0 && scrollTop !== this.lookedAt) { clearTimeout(this.timer); this.timer = 0; }
    this.lookedAt = scrollTop;
    if (this.timer === 0) this.timer = window.setTimeout(() => { this.timer = 0; if (!this.gone && this.source !== null) this.load(); }, wait);
  }

  private load(): void {
    // whoever listens hears of what led to it first
    this.grid.deliver();
    if (this.gone || this.source === null) return;
    const next = this.missing();
    const visible = (store: Store<T>, block: number) => store.seen.get(block) === this.clock;
    const again: typeof next = [];
    let waits = next.length > 0;
    this.stores((store) => {
      const has = new Set(store.again.size > 0 ? store.loaded().map((n) => store.blockOf(n.index)) : []);
      for (const block of store.again) {
        if (store.loading.has(block)) { if (visible(store, block)) waits = true; continue; }
        // its rows may all have come with others by now
        if (store.count > 0 && !has.has(block) && !visible(store, block)) { store.again.delete(block); store.answered.delete(block); this.refreshed(store); continue; }
        again.push({ store, block });
        if (visible(store, block)) waits = true;
      }
    });
    // what is out of view has time until the rest is there
    next.push(...again.filter((x) => !waits || visible(x.store, x.block)).sort((a, b) => Number(visible(b.store, b.block)) - Number(visible(a.store, a.block)) || a.block - b.block));
    const most = this.grid.options.maxConcurrentDatasourceRequests ?? 2;
    for (const { store, block } of next) {
      if (most > 0 && this.active >= most) break;
      this.ask(store, block);
    }
  }

  private stores(visit: (store: Store<T>) => void): void {
    const walk = (store: Store<T>): void => { visit(store); for (const n of store.rows.values()) if (n.childStore !== null) walk(n.childStore); };
    walk(this.root);
  }

  private ask(store: Store<T>, block: number): void {
    const { grid } = this;
    const { api, options: { context } } = grid;
    const ticket = {};
    store.loading.set(block, ticket);
    this.active++;
    const over = (): boolean => {
      if (this.gone || store.loading.get(block) !== ticket) return false;
      store.loading.delete(block);
      store.again.delete(block);
      this.active--;
      return true;
    };
    const about = (c: Column<T>) => ({ id: c.colId, displayName: c.name, field: c.colDef.field, aggFunc: typeof c.aggFunc === 'string' ? c.aggFunc : undefined });
    const request: IServerSideGetRowsRequest = {
      startRow: block * store.size, endRow: (block + 1) * store.size,
      rowGroupCols: grid.levels.map(about), valueCols: grid.valueColumns.map(about), pivotCols: grid.pivotColumns.map(about), pivotMode: grid.pivotMode,
      groupKeys: store.route, filterModel: grid.filterModel, sortModel: this.terms.sorts.map((s) => ({ ...s })) as IServerSideGetRowsRequest['sortModel'],
    };
    this.source!.getRows({
      api, context, request, parentNode: store.parent ?? grid.groupNode(0), needsGrandTotal: store === this.root && !!grid.options.grandTotalRow && this.total === undefined,
      success: (params) => { if (over()) this.arrive(store, params, block * store.size, block); },
      fail: () => { if (over()) this.fail(store, block); },
    });
  }

  private fail(store: Store<T>, block: number): void {
    store.failed.add(block);
    store.answered.delete(block);
    // where only this block said that there are no more, that is open again
    if (store.count === 0 || (store.guessed && (block + 1) * store.size > store.count)) { store.known = false; store.count = Math.max(store.count, 1); }
    for (const n of [...store.rows.values()]) {
      if (store.blockOf(n.index) !== block) continue;
      // what was there before a refresh is no longer known to be so
      if (n.stub) { n.failedLoad = true; this.touch(n.line); } else { this.drop(n); store.rows.delete(n.index); }
    }
    this.changed();
    this.grid.modelUpdated();
    this.refreshed(store);
  }

  retry(): void {
    this.stores((store) => {
      if (store.failed.size === 0) return;
      store.failed.clear();
      for (const n of store.rows.values()) if (n.failedLoad) { n.failedLoad = false; this.touch(n.line); }
    });
    this.changed();
    this.grid.modelUpdated();
  }

  /** Rows from the server, or from the page by `applyServerSideRowData`. */
  arrive(store: Store<T>, { rowData, rowCount, groupLevelInfo, pivotResultFields, grandTotalData }: LoadSuccessParams<T>, start: number, block: number): void {
    const data = Array.isArray(rowData) ? rowData : [];
    if (data !== rowData) warnOnce('success: rowData has to be an array');
    if (groupLevelInfo !== undefined) store.info = groupLevelInfo;
    if (store === this.root && grandTotalData != null) this.total = grandTotalData as T;
    if (pivotResultFields !== undefined && (this.fields === null || pivotResultFields.join('\0') !== this.fields.join('\0'))) { this.fields = [...pivotResultFields]; this.grid.fieldsChanged(); }
    const end = start + data.length;
    if (block >= 0) { store.answered.add(block); store.failed.delete(block); }
    if (rowCount !== undefined && rowCount >= 0) { store.count = rowCount; store.known = true; store.guessed = false; for (const b of store.again) if (b > 0 && b * store.size >= rowCount) store.again.delete(b); }
    else if (block >= 0 && data.length < store.size) { store.count = end; store.known = true; store.guessed = true; }
    else if (!store.known) store.count = Math.max(store.count, end + 1);

    // rows with the ids of ones that are there go on as those, also from another place
    const old = new Map<string, ServerNode<T>>();
    for (let i = start; i < end; i++) {
      const n = store.rows.get(i);
      if (n === undefined) continue;
      store.rows.delete(i);
      old.set(n.id, n);
    }
    const opens: ServerNode<T>[] = [];
    data.forEach((d, i) => {
      if (start + i >= store.count) return;
      const id = this.idOf(store, d);
      let n = id === null ? undefined : this.byId.get(id);
      if (n !== undefined && n.store !== store) { warnOnce(`row id "${id}" is used more than once; ids must be unique`); return; }
      if (n !== undefined) {
        old.delete(n.id);
        if (store.rows.get(n.index) === n) {
          store.rows.delete(n.index);
          // it is to be asked for again, but not for ever if the server has the same row in both
          const from = store.blockOf(n.index);
          const times = store.robbed.get(from) ?? 0;
          if (from !== block && times < 3) { store.robbed.set(from, times + 1); store.answered.delete(from); }
        }
        this.setData(n, d);
      } else { n = this.add(store, d, id); if (n.group ? this.opens(n) : n.master && this.unfolded.get(n.id) === true) opens.push(n); }
      n.index = start + i;
      store.rows.set(n.index, n);
    });
    for (const n of old.values()) this.drop(n);
    for (const n of [...store.rows.values()]) if (n.index >= store.count) this.drop(n);
    for (const n of opens) this.unfold(n);
    this.grid.selection.loaded(store);
    this.trim(store);
    this.changed();
    this.grid.modelUpdated();
    this.refreshed(store);
  }

  /** Rows that did not come from the datasource. */
  put(params: LoadSuccessParams<T>, route?: string[], startRow = 0): void {
    const store = this.storeAt(route);
    if (store !== undefined) this.arrive(store, params, startRow, -1);
  }

  private idOf(store: Store<T>, data: T): string | null {
    const { getRowId, context } = this.grid.options;
    if (!getRowId) return null;
    const { route } = store;
    return String(getRowId({ data, level: store.level, parentKeys: route.length > 0 ? route : undefined, api: this.grid.api, context }));
  }

  private add(store: Store<T>, data: T, id: string | null): ServerNode<T> {
    const n = this.numbered((line) => new ServerNode<T>(this.grid, id ?? String(this.nextId++), data, line, store));
    n.group = this.isGroup(store, data);
    this.byId.set(n.id, n);
    if (this.grid.details.on && !n.group) this.grid.details.rowIn(n, true);
    return n;
  }
  private isGroup(store: Store<T>, data: T): boolean { return this.grid.tree !== null ? !!this.grid.options.isServerSideGroup?.(data) : store.grouped; }
  private setData(n: ServerNode<T>, data: T): void {
    n.data = data;
    if (this.grid.tree !== null && n.group !== this.isGroup(n.store, data)) {
      n.group = !n.group;
      if (!n.group) { n.open = false; this.cutOff(n); }
    }
    this.reread(n);
  }
  /** What a row has came to be something else. */
  reread(n: ServerNode<T>): void {
    if (n.foot !== null) { n.foot.data = n.data; this.touch(n.foot.line); }
    this.grid.details.touch(n);
    this.touch(n.line);
  }

  /** A refresh is over once all blocks have come. */
  private refreshed(store: Store<T>): void {
    if (!store.refreshing || store.again.size > 0) return;
    store.refreshing = false;
    this.grid.emit('storeRefreshed', { route: store.route });
  }

  /** Lets go of the blocks that were not in view for longest when there are too many. */
  private trim(store: Store<T>): void {
    const { most } = store;
    if (most === undefined || most <= 0) return;
    const blocks = [...new Set(store.loaded().map((n) => store.blockOf(n.index)))].sort((a, b) => (store.seen.get(a) ?? 0) - (store.seen.get(b) ?? 0));
    for (const block of blocks.slice(0, Math.max(0, blocks.length - most))) {
      if (store.seen.get(block) === this.clock || store.loading.has(block)) continue;
      const rows = [...store.rows.values()].filter((n) => store.blockOf(n.index) === block);
      if (rows.some((n) => n.open)) continue;
      for (const n of rows) this.drop(n);
      store.answered.delete(block);
      store.seen.delete(block);
    }
  }

  // ── groups ───────────────────────────────────────────────────────────────────────────────────

  private opens(n: ServerNode<T>): boolean {
    if (!n.isExpandable()) return false;
    const { isServerSideGroupOpenByDefault: ask, context } = this.grid.options;
    return this.unfolded.get(n.id) ?? this.every ?? ask?.({ api: this.grid.api, context, data: n.data as T, rowNode: n }) === true;
  }

  private unfold(n: ServerNode<T>): void {
    if (n.group) { n.open = true; n.childStore ??= this.store(n); } else this.grid.details.set(n, true);
    this.grid.emit('rowGroupOpened', { node: n, data: n.data, expanded: true, rowIndex: n.rowIndex, rowPinned: null, event: undefined, eventPath: undefined });
  }

  /** What opening or closing a group changes, but for the events. */
  setOpen(n: ServerNode<T>, open: boolean): void {
    n.open = open;
    this.unfolded.set(n.id, open);
    if (open) n.childStore ??= this.store(n);
    else if (this.grid.options.purgeClosedRowNodes === true && n.childStore !== null) this.cutOff(n);
    this.touch(n.line);
    this.changed();
  }

  /** Opens or closes all groups that are there. */
  setAll(open: boolean): void {
    if (this.grid.options.ssrmExpandAllAffectsAllRows === true) { this.unfolded.clear(); this.every = open; }
    const all: ServerNode<T>[] = [];
    this.each((n) => { if (n.group && n.isExpandable() && n.open !== open) all.push(n); }, false);
    for (const n of all) {
      this.setOpen(n, open);
      this.grid.emit('rowGroupOpened', { node: n, data: n.data, expanded: open, rowIndex: n.rowIndex, rowPinned: null, event: undefined, eventPath: undefined });
    }
  }

  /** What is in a group, also in one that was never open if those around it were. */
  private storeAt(route: string[] = []): Store<T> | undefined {
    let store: Store<T> | undefined = this.root;
    for (const key of route) {
      const n: ServerNode<T> | undefined = store.loaded().find((x) => x.group && x.key === key);
      if (n === undefined) return undefined;
      if (n.store.level === route.length - 1) n.childStore ??= this.store(n);
      else if (n.childStore === null) return undefined;
      store = n.childStore;
    }
    return store;
  }

  // ── what the requests depend on ──────────────────────────────────────────────────────────────

  private read(): Terms<T> {
    const { grid } = this;
    return {
      groups: [...grid.groupColumns], values: JSON.stringify(grid.valueColumns.map((c) => [c.colId, String(c.aggFunc)])),
      pivots: JSON.stringify([grid.pivotMode, grid.pivotColumns.map((c) => c.colId)]), filters: JSON.stringify(grid.filters?.model ?? {}),
      sorts: this.sorted().map((c) => ({ colId: c.colId, sort: String(c.sort) })),
    };
  }

  /** The columns of the groups follow the first of them in the order of the groups, after the column that shows them. */
  private sorted(): Column<T>[] {
    const { grid } = this;
    const all = grid.sortedColumns();
    if (!grid.coupled) return all;
    const out = new Set<Column<T>>();
    for (const c of all) {
      const auto = c.showsGroups ? c : grid.showerOf(c);
      if (auto?.sort) out.add(auto);
      if (auto) for (const by of grid.groupColumns) if (by.sort && auto.shows(by)) out.add(by);
      out.add(c);
    }
    return [...out];
  }

  /** Starts over whatever another sort, filter, grouping or total makes other rows of. */
  check(): void {
    const was = this.terms;
    const now = (this.terms = this.read());
    const { options } = this.grid;
    if (was.groups.length !== now.groups.length || was.groups.some((c, i) => c !== now.groups[i])) { this.unfolded.clear(); this.every = null; this.restart(this.root, false); return; }
    const totals = new Set(this.grid.valueColumns.map((c) => c.colId));
    /** Whether a change to these columns is one to the groups at a level. */
    const matters = (ids: Iterable<string>, level: number): boolean => [...ids].some((id) => totals.has(id) || !this.grid.columns.some((c) => c.colId === id) || this.grid.levels[level]?.colId === id);
    /** Starts over everything, or what is not made of groups and the groups that these columns mean something to. */
    const from = (all: boolean, ids: Iterable<string>, keep: boolean): void => {
      const walk = (store: Store<T>): void => {
        if (all || !store.grouped || matters(ids, store.level)) { if (!keep || !options.serverSideEnableClientSideSort || !this.sortHere(store)) { this.restart(store, keep); return; } }
        for (const n of store.rows.values()) if (n.childStore !== null) walk(n.childStore);
      };
      walk(this.root);
    };
    if (was.pivots !== now.pivots || was.values !== now.values) { this.restart(this.root, false); return; }
    if (was.filters !== now.filters) {
      const [a, b] = [was.filters, now.filters].map((x) => JSON.parse(x) as Record<string, unknown>);
      const other = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((id) => JSON.stringify(a[id]) !== JSON.stringify(b[id]));
      from(options.serverSideOnlyRefreshFilteredGroups !== true, other, false);
      return;
    }
    const on = (xs: Terms<T>['sorts']) => new Set(xs.map((s, i) => `${i} ${s.colId} ${s.sort}`));
    const [a, b] = [on(was.sorts), on(now.sorts)];
    const other = new Set([...[...a].filter((s) => !b.has(s)), ...[...b].filter((s) => !a.has(s))].map((s) => s.split(' ').slice(1, -1).join(' ')));
    if (other.size === 0) return;
    from(options.serverSideSortAllLevels === true || this.grid.tree !== null, other, true);
  }

  /** Sorts the rows of a store on the page, if they are all there. */
  private sortHere(store: Store<T>): boolean {
    if (!store.whole) return false;
    const by = this.terms.sorts.flatMap(({ colId, sort }) => {
      const c = this.grid.column(colId);
      if (c === null) return [];
      const own = typeof c.colDef.comparator === 'function' ? c.colDef.comparator : null;
      return [{ c, way: sort === 'desc' ? -1 : 1, compare: own ?? compareValues, desc: sort === 'desc' }];
    });
    const rows = store.loaded().sort((a, b) => {
      for (const { c, way, compare, desc } of by) { const d = Number(compare(c.value(a), c.value(b), a, b, desc)) * way; if (d) return d; }
      return a.index - b.index;
    });
    store.rows.clear();
    rows.forEach((n, i) => { n.index = i; store.rows.set(i, n); });
    this.changed();
    return true;
  }

    refresh({ route, purge = false }: RefreshServerSideParams = {}): void {
    const store = this.storeAt(route);
    if (store === undefined) return;
    if (purge) { this.restart(store, false); this.grid.modelUpdated(); return; }
    store.refreshing = store.failed.size > 0 || store.loaded().length > 0;
    this.active -= store.loading.size;
    store.loading.clear();
    store.failed.clear();
    store.again.clear();
    store.robbed.clear();
    for (const n of store.rows.values()) if (!n.stub) store.again.add(store.blockOf(n.index));
    if (store.again.size === 0) { store.answered.clear(); if (store.count === 0) store.again.add(0); }
    this.look();
  }

  levels(): ServerSideGroupLevelState[] {
    const out: ServerSideGroupLevelState[] = [];
    const walk = (store: Store<T>): void => {
      out.push({ route: store.route, rowCount: store.count + Number(store.parent === null ? this.grandAt !== 0 : this.wantsFoot(store.parent) !== 0), lastRowIndexKnown: store.known, info: store.info, ...(store.most !== undefined && { maxBlocksInCache: store.most }), cacheBlockSize: store.size });
      for (const n of store.loaded()) if (n.childStore !== null) walk(n.childStore);
    };
    walk(this.root);
    return out;
  }

  blocks(): Record<string, any> {
    const { root } = this;
    const out: Record<string, any> = {};
    for (const n of [...root.rows.values()].sort((a, b) => a.index - b.index)) {
      const block = root.blockOf(n.index);
      out[block] ??= {
        blockNumber: block, startRow: block * root.size, endRow: (block + 1) * root.size,
        pageStatus: root.loading.has(block) ? 'loading' : root.failed.has(block) ? 'failed' : n.stub ? 'needsLoading' : 'loaded', loadedRowCount: 0,
      };
      if (!n.stub) out[block].loadedRowCount++;
    }
    return out;
  }

  // ── transactions ─────────────────────────────────────────────────────────────────────────────

  transact(tx: ServerSideTransaction<T>, quiet = false): ServerSideTransactionResult<T> {
    const store = this.storeAt(tx.route);
    if (store === undefined) return { status: 'StoreNotFound' };
    const { getRowId, isApplyServerSideTransaction: ask, context } = this.grid.options;
    if (!getRowId) { warnOnce('transactions need getRowId'); return { status: 'Applied' }; }
    if (ask?.({ api: this.grid.api, context, transaction: tx, parentNode: store.parent ?? this.grid.groupNode(0), groupLevelInfo: store.info }) === false) return { status: 'Cancelled' };
    const res: ServerSideTransactionResult<T> = { status: 'Applied' };
    const here = (d: T): ServerNode<T> | undefined => { const n = this.byId.get(this.idOf(store, d)!); return n?.store === store ? n : undefined; };
    if (tx.update) res.update = tx.update.flatMap((d) => { const n = here(d); if (!n) return []; this.setData(n, d); return [n]; });
    if (tx.add) {
      const news = new Map<string, T>();
      for (const d of tx.add) {
        const id = this.idOf(store, d)!;
        if (this.byId.has(id) || news.has(id)) warnOnce(`row id "${id}" is in the grid already, so that row was not added`);
        else news.set(id, d);
      }
      const last = tx.addIndex === undefined || tx.addIndex < 0;
      const at = last ? store.count : tx.addIndex!;
      // at the end of what is not known to end there is no place for a row, nor is there beyond the end
      if (last ? !store.known : at > store.count) news.clear();
      this.shift(store, (i) => (i >= at ? i + news.size : i));
      store.count += news.size;
      res.add = [...news].map(([id, d], i) => { const n = this.add(store, d, id); n.index = at + i; store.rows.set(n.index, n); if (this.opens(n)) this.unfold(n); return n; });
    }
    if (tx.remove) {
      const out = [...new Set(tx.remove.map(here).filter((n) => n !== undefined))];
      const holes = out.map((n) => n.index).sort((a, b) => a - b);
      this.grid.selection.removed(out);
      for (const n of out) this.drop(n);
      this.shift(store, (i) => { let k = 0; while (k < holes.length && holes[k] < i) k++; return i - k; });
      store.count = Math.max(0, store.count - out.length);
      res.remove = out;
    }
    if (tx.rowCount !== undefined && tx.remove?.length) {
      store.count = tx.rowCount;
      store.known = true;
      for (const n of [...store.rows.values()]) if (n.index >= store.count) this.drop(n);
    }
    this.changed();
    if (!quiet) this.grid.modelUpdated();
    return res;
  }

  /** The page knows how many rows there are. */
  setCount(count: number, known?: boolean): void {
    const { root } = this;
    root.known = known ?? root.known;
    // one more row than that says there may be others
    root.count = known === false ? count + 1 : count;
    for (const n of [...root.rows.values()]) if (n.index >= root.count) this.drop(n);
    root.answered.clear();
    this.changed();
    this.grid.modelUpdated();
  }

  private shift(store: Store<T>, to: (i: number) => number): void {
    const all = [...store.rows.values()];
    store.rows.clear();
    store.answered.clear();
    for (const n of all) { n.index = to(n.index); store.rows.set(n.index, n); }
  }

  transactAsync(tx: ServerSideTransaction<T>, done?: (res: ServerSideTransactionResult<T>) => void): void {
    this.queue.push({ tx, done });
    if (this.queueTimer === 0) this.queueTimer = window.setTimeout(() => this.flushAsync(), this.grid.options.asyncTransactionWaitMillis ?? 50);
  }
  flushAsync(): void {
    clearTimeout(this.queueTimer);
    this.queueTimer = 0;
    if (this.queue.length === 0) return;
    const results = this.queue.splice(0).map(({ tx, done }) => { const res = this.transact(tx, true); if (done) setTimeout(() => done(res), 0); return res; });
    this.grid.modelUpdated();
    this.grid.emit('asyncTransactionsFlushed', { results });
  }

  destroy(): void {
    this.gone = true;
    clearTimeout(this.timer);
    clearTimeout(this.queueTimer);
    this.source?.destroy?.();
  }
}
