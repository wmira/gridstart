import type { Column } from './columns';
import { SELECTION_COLUMN } from './columns';
import { isFoot } from './engine';
import type { Grid } from './grid';
import type { RowNode } from './node';
import type { CheckboxCallback, SelectAllMode, SelectionSource, ServerSideGroupSelectionState, ServerSideSelectionState } from './types';
import { warnOnce } from './warn';

/** What `rowSelection` and the older options that came before it ask for, in one shape. */
interface Rules<T> {
  mode: 'single' | 'multi' | null;
  /** Whether a click on a row may select it, and may deselect it. */
  clickOn: boolean;
  clickOff: boolean;
  /** Clicks add to the selection without a key held. */
  loose: boolean;
  /** Whether a group stands for itself or for its rows, and then whether for all or only those the filter lets through. */
  groups: 'self' | 'rows' | 'filteredRows';
  all: SelectAllMode;
  selectable: ((node: RowNode<T>) => boolean) | undefined;
  boxes: boolean | CheckboxCallback<T>;
  headerBox: boolean;
  boxesInGroupColumn: boolean;
  hideDisabled: boolean;
  /** Ctrl+A is about rows also where cells can be selected. */
  ctrlA: boolean;
  /** Columns say for themselves whether they have checkboxes, as before `rowSelection` was an object. */
  byColumn: boolean;
  /** Whether a master row stands for the rows in its detail. */
  details: boolean;
}

const KNOWN = new Set(['mode', 'enableClickSelection', 'enableSelectionWithoutKeys', 'checkboxes', 'checkboxLocation', 'hideDisabledCheckboxes', 'isRowSelectable', 'groupSelects', 'selectAll', 'headerCheckbox', 'ctrlASelectsRows', 'copySelectedRows', 'masterSelects']);

function read<T>(grid: Grid<T>): Rules<T> {
  const o = grid.options;
  const s = o.rowSelection;
  if (typeof s === 'object' && s !== null) {
    for (const [k, v] of Object.entries(s)) if (!KNOWN.has(k) && v) warnOnce(`rowSelection option "${k}" is not supported yet`);
    const multi = s.mode === 'multiRow' ? s : undefined;
    const click = s.enableClickSelection ?? false;
    return {
      mode: multi ? 'multi' : s.mode === 'singleRow' ? 'single' : null,
      clickOn: click === true || click === 'enableSelection', clickOff: click === true || click === 'enableDeselection',
      loose: s.enableSelectionWithoutKeys === true,
      groups: multi?.groupSelects === 'descendants' ? 'rows' : multi?.groupSelects === 'filteredDescendants' ? 'filteredRows' : 'self',
      all: multi?.selectAll ?? 'all', selectable: s.isRowSelectable,
      boxes: s.checkboxes ?? true, headerBox: multi !== undefined && (multi.headerCheckbox ?? true),
      boxesInGroupColumn: s.checkboxLocation === 'autoGroupColumn', hideDisabled: s.hideDisabledCheckboxes === true, ctrlA: multi?.ctrlASelectsRows === true, byColumn: false, details: s.masterSelects === 'detail',
    };
  }
  return {
    mode: s === 'multiple' ? 'multi' : s === 'single' ? 'single' : null,
    clickOn: !o.suppressRowClickSelection, clickOff: !o.suppressRowDeselection, loose: o.rowMultiSelectWithClick === true,
    groups: !o.groupSelectsChildren ? 'self' : o.groupSelectsFiltered ? 'filteredRows' : 'rows',
    all: 'all', selectable: o.isRowSelectable, boxes: false, headerBox: false, boxesInGroupColumn: false, hideDisabled: false, ctrlA: false, byColumn: true, details: false,
  };
}

/** Per row: selected, not selectable, or not there. */
const CHOSEN = 1, BARRED = 2, GONE = 4;
/** Per group that stands for its rows. */
const NONE = 0, ALL = 1, SOME = 2;

function grownTo(xs: Uint8Array, n: number): Uint8Array { const out = new Uint8Array(Math.max(64, n * 2)); out.set(xs); return out; }

/** Which rows and groups are selected, and what clicks and keys do about it. */
export class Selection<T = any> {
  rules: Rules<T>;
  /** Every selected line in the order it was selected. Groups that stand for their rows are never in here. */
  private chosen = new Set<RowNode<T>>();
  private marks = new Uint8Array(0);
  private rowsChosen = 0;
  private barred = 0;
  /** Goes up with every change to the marks. */
  private version = 0;

  /** The row a range starts from and the one it was last stretched to, by id. */
  private anchorId: string | null = null;
  private endId: string | null = null;
  /** The last thing done was selecting everything, so a range starts at the top. */
  protected swept = false;

  /** Rows whose data came or changed, for `isRowSelectable` to look at. */
  private news: RowNode<T>[] = [];
  /** Something selected has left the grid, and nobody was told yet. */
  private lost = false;
  /** Rows are being looked at one by one, so groups are not told of until that is over. */
  private busy = false;
  private owed = false;
  /** Rows have gone, which the engine does not call news when the filter hid them. */
  stale = false;
  /** What groups that stand for their rows are, as last told. */
  private told: Uint8Array = new Uint8Array(0);
  /** While above zero, one `selectionChanged` waits for the end, with the source that came first. */
  private depth = 0;
  private waiting: SelectionSource | null = null;
  /** Goes up when rows come, go or can or cannot be selected any more. */
  private terms = 0;
  private able = { key: '', groups: new Uint8Array(0) };
  private counted = { key: '', on: new Uint32Array(0), off: new Uint32Array(0) };
  private header = new Map<string, { key: string; checked: boolean | undefined; enabled: boolean }>();

  /** Masters that stand for the rows in their detail and of which only some of those are selected, by their ids. */
  private partly = new Map<RowNode<T>, string[]>();

  constructor(protected grid: Grid<T>) { this.rules = read(grid); }

  /** The options changed. */
  configure(): void {
    const was = this.rules;
    const now = read(this.grid);
    // what can no longer be selected goes first, and is said to go for that reason
    if (now.selectable !== was.selectable && was.mode !== null) {
      this.rules = { ...was, selectable: now.selectable };
      this.recheckAll();
    }
    if (now.mode !== was.mode || now.groups !== was.groups || now.details !== was.details) {
      this.deselectAll('all', 'api');
      this.told = new Uint8Array(0);
    }
    this.rules = now;
    // nobody kept track of it without a mode
    if (was.mode === null && now.mode !== null) this.recheckAll();
    this.touch();
  }

  // ── reading it ───────────────────────────────────────────────────────────────────────────────

  protected get cascades(): boolean { return this.rules.groups !== 'self'; }

  /** A total row is selected as its group is. */
  protected itself(node: RowNode<T>): RowNode<T> { return node.footer ? this.grid.groupNode(node.tree) : node; }

  isSelected(node: RowNode<T>): boolean | undefined {
    node = this.itself(node);
    if (this.partly.size > 0 && this.partly.has(node)) return undefined;
    if (!node.group || !this.cascades) return this.chosen.has(node);
    if (node.tree === 0) return false;
    this.grid.synced();
    const state = this.told[node.tree] ?? NONE;
    return state === SOME ? undefined : state === ALL;
  }

  isSelectable(node: RowNode<T>): boolean {
    node = this.itself(node);
    const f = this.rules.selectable;
    if (node.detail) return false;
    if (!node.group || (!node.bare && !this.cascades)) return node.destroyed || (this.marks[node.row] & BARRED) === 0;
    if (f === undefined || node.tree === 0) return true;
    if (!this.cascades) return !!(f(node) ?? true);
    if (this.barred === 0) return true;
    const e = this.grid.synced();
    const key = `${this.grid.flushes} ${this.terms}`;
    if (this.able.key !== key) {
      const groups = new Uint8Array(e.nodeCount);
      this.marks.forEach((m, row) => { if ((m === 0 || m === CHOSEN) && this.grid.nodeAt(row).group === false) groups[e.homeOf(row)] = 1; });
      for (let g = groups.length - 1; g > 0; g--) groups[e.parentOf(g)] |= groups[g];
      this.able = { key, groups };
    }
    return this.able.groups[node.tree] === 1;
  }

  /** What is selected of rows that a server has, for events. */
  get state(): ServerSideSelectionState | ServerSideGroupSelectionState | null { return null; }
  /** Whether a change of the groups may be news here. */
  get any(): boolean { return this.chosen.size > 0 || this.told.length > 0; }

  nodes(): RowNode<T>[] {
    // groups go when they have no rows left, which may not have been noticed yet
    if (this.chosen.size > this.rowsChosen) this.grid.synced();
    return [...this.chosen];
  }

  /** The selection with groups in place of their rows where every one of those is selected. */
  shortest(): RowNode<T>[] {
    const out: RowNode<T>[] = [];
    const walk = (node: number) => {
      for (const line of this.grid.membersOf(node)) {
        const n = this.grid.nodeAt(line);
        if (this.isSelected(n)) out.push(n);
        else if (line < 0) walk(-1 - line);
      }
    };
    walk(0);
    return out;
  }

  private key(): string { this.grid.synced(); return `${this.grid.flushes} ${this.version}`; }

  /** Per group, how many of its rows are selected and how many could be, whether or not the filter shows them. */
  private count(): Selection<T>['counted'] {
    const key = this.key();
    if (this.counted.key === key) return this.counted;
    const e = this.grid.synced();
    const on = new Uint32Array(e.nodeCount);
    const off = new Uint32Array(e.nodeCount);
    const { marks, grid: { tree } } = this;
    for (let row = 0; row < marks.length; row++) {
      const m = marks[row];
      // what is at the head of a group is what the rows in it are
      if (tree !== null && m !== GONE && tree.at(row)?.filled !== false) continue;
      if (m === CHOSEN) on[e.homeOf(row)]++;
      else if (m === 0) off[e.homeOf(row)]++;
    }
    // a group's number is always higher than its parent's
    for (let node = e.nodeCount - 1; node > 0; node--) {
      on[e.parentOf(node)] += on[node];
      off[e.parentOf(node)] += off[node];
    }
    return (this.counted = { key, on, off });
  }

  private groupState(node: number): number {
    const { on, off } = this.count();
    return on[node] === 0 ? NONE : off[node] === 0 ? ALL : SOME;
  }

  // ── changing it ──────────────────────────────────────────────────────────────────────────────

  protected touch(): void { this.version++; this.grid.view?.schedule(); }

  /** Selects or deselects one line. False if that changes nothing. */
  private put(node: RowNode<T>, on: boolean, source: SelectionSource, event: Event | null = null): boolean {
    if (on && (node.destroyed || node.tree === 0 || !this.isSelectable(node))) return false;
    const partly = this.partly.size > 0 && this.partly.delete(node);
    if (this.chosen.has(node) === on) {
      if (!partly) return false;
    } else this.flip(node, on);
    this.touch();
    this.say(node, source, event);
    if (node.master && this.rules.details) this.grid.details.select(node, on);
    return true;
  }
  private flip(node: RowNode<T>, on: boolean): void {
    if (on) this.chosen.add(node);
    else this.chosen.delete(node);
    if (!node.bare) {
      this.marks[node.row] ^= CHOSEN;
      this.rowsChosen += on ? 1 : -1;
      if (this.grid.selectionColumn?.sort) this.grid.park(node.row);
    }
  }

  /** The rows in a detail are what the master is: all, none or, with undefined, those with these ids. */
  fromDetail(node: RowNode<T>, on: boolean | undefined, ids: string[]): void {
    if (this.rules.mode === null || (on !== false && !this.isSelectable(node))) return;
    const was = this.isSelected(node);
    if (on === undefined) this.partly.set(node, ids);
    if (was === on) return;
    if (on !== undefined) this.partly.delete(node);
    if (this.chosen.has(node) !== (on === true)) this.flip(node, on === true);
    this.touch();
    this.say(node, 'masterDetail', null);
    const others = on === true && this.rules.mode === 'single' ? this.clearOthers(node, 'masterDetail', false) : 0;
    this.finish(1 + others, 'masterDetail');
  }
  /** What of a detail is to be selected when it is drawn. */
  inDetail(node: RowNode<T>): 'all' | string[] | null { return this.chosen.has(node) ? 'all' : this.partly.get(node) ?? null; }

  protected say(node: RowNode<T>, source: SelectionSource, event: Event | null): void {
    if (this.grid.hears('rowSelected')) this.grid.emit('rowSelected', { node, data: node.data, rowIndex: node.rowIndex, rowPinned: null, event, source });
  }

  /** Everything `change` does to the selection is told of in one event. */
  protected asOne(change: () => void): void {
    this.depth++;
    try { change(); }
    finally {
      const { waiting } = this;
      if (--this.depth === 0 && waiting !== null) { this.waiting = null; this.changed(waiting); }
    }
  }

  protected changed(source: SelectionSource): void {
    if (this.depth > 0) { this.waiting ??= source; return; }
    if (this.grid.hears('selectionChanged')) this.grid.emit('selectionChanged', { source, selectedNodes: this.nodes(), serverSideState: this.state });
  }

  /** Says of a group that stands for its rows what it is from here on. False if it was that already. */
  private mark(group: RowNode<T>, state: number, source: SelectionSource, event: Event | null): boolean {
    const node = group.tree;
    if ((this.told[node] ?? NONE) === state || (state === ALL && !this.isSelectable(group))) return false;
    if (node >= this.told.length) this.told = grownTo(this.told, node + 1);
    this.told[node] = state;
    this.grid.view?.schedule();
    this.say(group, source, event);
    return true;
  }

  /** Each line by itself. */
  private putAll(nodes: RowNode<T>[], on: boolean, source: SelectionSource, event: Event | null = null): number {
    let n = 0;
    for (const node of nodes) n += Number(node.group && this.cascades ? this.mark(node, on ? ALL : NONE, source, event) : this.put(node, on, source, event));
    return n;
  }

  /** A line, and what is in it if it is a group that stands for its rows. */
  private putWith(node: RowNode<T>, on: boolean, source: SelectionSource, event: Event | null): number {
    if (!node.group || !this.cascades) return Number(this.put(node, on, source, event));
    // of a group with rows the filter hides, only its rows can tell
    const n = this.rules.groups === 'rows' ? Number(this.mark(node, on ? ALL : NONE, source, event)) : 0;
    const { mode } = this.rules;
    const inside = this.inside(node);
    if (inside.length > 1 && mode !== 'multi') { warnOnce('several rows can only be selected with rowSelection mode "multiRow"'); return n; }
    return inside.reduce((sum, x) => sum + this.putWith(x, on, source, event), n);
  }

  private inside(group: RowNode<T>): RowNode<T>[] {
    const { grid } = this;
    const node = group.tree;
    return (this.rules.groups === 'filteredRows' ? grid.passing(node) : grid.membersOf(node)).map((line) => grid.nodeAt(line));
  }

  private isUnder(node: RowNode<T>, group: RowNode<T>): boolean {
    for (let at = node.parent; at; at = at.parent) if (at === group) return true;
    return false;
  }

  /** Deselects everything but a line, and what is in it if `inside` says so. */
  private clearOthers(kept: RowNode<T>, source: SelectionSource, inside: boolean): number {
    let n = 0;
    const homes = new Set<RowNode<T>>();
    const whole = inside && kept.group && this.cascades;
    for (const node of [...this.chosen]) {
      if (node === kept || (whole && this.isUnder(node, kept))) continue;
      n += Number(this.put(node, false, source));
      if (this.cascades && node.parent && node.parent.tree !== 0) homes.add(node.parent);
    }
    for (const home of homes) this.mark(home, this.groupState(home.tree), source, null);
    return n;
  }

  /** Tells of groups that are selected, partly selected or not since their rows changed. True if there were any. */
  private roll(source: SelectionSource, event: Event | null = null): boolean {
    if (!this.cascades || !this.grid.grouped) return false;
    const e = this.grid.synced();
    if (this.rowsChosen === 0 && this.told.length === 0) return false;
    let any = false;
    const news = new Map<number, number>();
    for (let node = e.nodeCount - 1; node > 0; node--) {
      const state = this.rowsChosen === 0 ? NONE : this.groupState(node);
      if (state !== (this.told[node] ?? NONE)) news.set(node, state);
    }
    // each after the groups in it
    const walk = (node: number): void => {
      for (const kid of e.groupsIn(node)) {
        walk(kid);
        const state = news.get(kid);
        if (state !== undefined && this.mark(this.grid.groupNode(kid), state, source, event)) any = true;
      }
    };
    if (news.size > 0) walk(0);
    if (this.rowsChosen === 0) this.told = new Uint8Array(0);
    return any;
  }

  /** `clear` makes these the only ones selected. */
  set(nodes: RowNode<T>[], on: boolean, source: SelectionSource = 'api', clear = false, event: Event | null = null, inside = this.rules.mode === 'multi'): void {
    if (nodes.some((n) => n.footer)) nodes = nodes.map((n) => this.itself(n));
    const { mode } = this.rules;
    if (nodes.length === 0) return;
    if (on && mode === null) { warnOnce('rows cannot be selected without the "rowSelection" option'); return; }
    if (nodes.length > 1 && mode !== 'multi') { warnOnce('several rows can only be selected with rowSelection mode "multiRow"'); return; }
    if (nodes.some((n) => n.rowPinned !== null)) { warnOnce('pinned rows cannot be selected'); return; }
    let n = 0;
    for (const node of nodes) n += this.putWith(node, on, source, event);
    if (nodes.length === 1 && source === 'api') this.anchorAt(nodes[0]);
    if (on && (clear || mode !== 'multi')) n += this.clearOthers(nodes[0], source, inside);
    this.finish(n, source, event);
  }

  private finish(n: number, source: SelectionSource, event: Event | null = null): void {
    // a group can become selected just because a row in it no longer counts
    if (this.roll(source, event) || n > 0) this.changed(source);
  }

  protected wanted(which: SelectAllMode): RowNode<T>[] {
    const { grid } = this;
    const { api } = grid;
    const out: RowNode<T>[] = [];
    if (which === 'all') api.forEachNode((n) => out.push(n));
    else if (which === 'filtered') api.forEachNodeAfterFilter((n) => out.push(n));
    else {
      const e = grid.synced();
      const within = (n: RowNode<T>): void => { out.push(n); if (n.group) for (const line of grid.passing(n.tree)) within(grid.nodeAt(line)); };
      for (const line of grid.lines.window(grid.lines.begin, grid.lines.end - grid.lines.begin).slice()) {
        const n = this.itself(grid.nodeAt(line));
        if (n.detail) continue;
        // a total row stands for its group; that of all rows for none
        if (n.group && n.tree === 0) continue;
        if (line < 0 && !isFoot(line) && !e.isOpen(-1 - line)) within(n);
        else if (line >= 0 || !this.cascades) out.push(n);
      }
    }
    return out;
  }

  selectAll(which: SelectAllMode = 'all', source: SelectionSource = 'apiSelectAll'): void {
    const { mode, byColumn } = this.rules;
    // the string 'single' only limits clicks
    if (mode === null || (mode === 'single' && !byColumn)) { warnOnce('several rows can only be selected with rowSelection mode "multiRow"'); return; }
    const n = this.putAll(this.wanted(which), true, source);
    this.swept = true;
    this.finish(n, source);
  }

  deselectAll(which: SelectAllMode = 'all', source: SelectionSource = 'apiSelectAll'): void {
    const n = this.putAll(which === 'all' ? [...this.nodes(), ...this.partly.keys()] : this.wanted(which), false, source);
    this.swept = false;
    this.finish(n, source);
  }

  // ── clicks, keys and ranges ──────────────────────────────────────────────────────────────────

  act(node: RowNode<T>, event: MouseEvent | KeyboardEvent, source: 'rowClicked' | 'checkboxSelected' | 'spaceKey'): void {
    node = this.itself(node);
    const { mode, clickOn, clickOff, loose, groups } = this.rules;
    if (mode === null || node.rowPinned !== null || node.destroyed || !this.isSelectable(node)) return;
    const multi = mode === 'multi';
    const onRow = source === 'rowClicked';
    if (onRow && !clickOn && !clickOff) return;
    const now = this.isSelected(node);
    const meta = event.ctrlKey || event.metaKey;
    if (event.shiftKey && multi) { this.stretch(node, meta, source, event); return; }

    const clear = !multi || (onRow && !meta && (!loose || !clickOn));
    let on = !now;
    // partly selected: the rest of what the filter lets through goes first
    const partly = !meta && now === undefined && groups === 'filteredRows';
    if (partly) on = this.lacksSome(node);
    else if (!meta && onRow) on = now ? !loose : clickOn;
    const allowed = partly || !onRow || (on ? clickOn : clickOff);
    if (allowed || !meta) this.anchorAt(node);
    if (!allowed || (on === now && !clear)) return;
    this.swept = false;
    this.set([node], on, source, clear, event, multi || (onRow && !meta));
  }

  private lacksSome(node: RowNode<T>): boolean {
    return this.isSelected(node) === false || (node.group && this.grid.passing(node.tree).some((line) => this.lacksSome(this.grid.nodeAt(line))));
  }

  /** Shift: the range between the anchor and here is selected, and what the last one had beyond it is not. */
  private stretch(node: RowNode<T>, meta: boolean, source: SelectionSource, event: Event): void {
    const swept = this.swept;
    if (this.anchorId === null && swept && !meta) { const top = this.grid.api.getDisplayedRowAtIndex(0); if (top) this.anchorAt(top); }
    const anchor = this.byId(this.anchorId);
    if (meta && !anchor) return;
    const from = anchor === undefined || this.isSelected(anchor) === true;
    this.swept = false;
    if (meta && !from) {
      // with an anchor that is not selected, Ctrl+Shift takes away
      this.putRange(this.extend(node).keep, false, source, event);
      return;
    }
    const { keep, drop } = this.range().includes(node) ? this.shrink(node) : this.extend(node);
    if (!meta && (swept || !from)) {
      const n = this.putAll(this.nodes(), false, 'api', event);
      this.putRange(keep, true, source, event, n);
      return;
    }
    this.putRange(drop, false, source, event);
    this.putRange(keep, true, source, event);
  }

  private putRange(nodes: RowNode<T>[], on: boolean, source: SelectionSource, event: Event, before = 0): void {
    const n = this.putAll(this.cascades ? nodes.filter((x) => !x.group) : nodes, on, source, event);
    this.finish(before + n, source, event);
  }

  protected anchorAt(node: RowNode<T>): void { this.anchorId = node.id; this.endId = null; }
  private byId(id: string | null): RowNode<T> | undefined { return id === null ? undefined : this.grid.node(id) ?? this.grid.groupById(id); }

  private range(): RowNode<T>[] {
    const a = this.byId(this.anchorId);
    const b = this.byId(this.endId);
    return (a && b && this.between(a, b)) || [];
  }

  /** Ends the range at a line inside it. */
  private shrink(node: RowNode<T>): { keep: RowNode<T>[]; drop: RowNode<T>[] } {
    const range = this.range();
    const down = range[0] === this.visible(this.byId(this.anchorId));
    const at = range.indexOf(node);
    this.endId = node.id;
    const above = range.slice(0, at);
    const below = range.slice(at + 1);
    return down ? { keep: above, drop: below } : { keep: below, drop: above };
  }

  private extend(node: RowNode<T>): { keep: RowNode<T>[]; drop: RowNode<T>[] } {
    const anchor = this.byId(this.anchorId);
    if (!anchor) {
      const keep: RowNode<T>[] = [];
      if (node.group && this.cascades) this.rowsIn(node, keep);
      this.anchorAt(node);
      return { keep: [...keep, node], drop: [] };
    }
    const next = this.between(anchor, node);
    if (!next) { this.anchorAt(node); return { keep: [node], drop: [] }; }
    const before = this.range();
    const grows = next.some((n) => n.id === this.endId);
    this.endId = node.id;
    return { keep: next, drop: grows ? [] : before };
  }

  /** All rows in a group, whatever the filter hides. */
  private rowsIn(group: RowNode<T>, out: RowNode<T>[]): void {
    for (const line of this.grid.membersOf(group.tree)) {
      const n = this.grid.nodeAt(line);
      if (n.group) this.rowsIn(n, out);
      else out.push(n);
    }
  }

  /** The line itself, or the closed group it is in. */
  private visible(node: RowNode<T> | null | undefined): RowNode<T> | null {
    while (node && node.tree !== 0) {
      if (node.rowIndex !== null) return node;
      node = node.parent;
    }
    return null;
  }

  /** The lines from one to the other, or null when one of them is out of sight. Among rows only, it goes on to the end then. */
  protected between(a: RowNode<T>, b: RowNode<T>): RowNode<T>[] | null {
    const { grid } = this;
    const e = grid.synced();
    if (!this.cascades) {
      const [p, q] = [this.visible(a)?.rowIndex, this.visible(b)?.rowIndex];
      if (p == null || q == null) return null;
      return Array.from(grid.lines.window(Math.min(p, q), Math.abs(p - q) + 1).slice(), (line) => grid.nodeAt(line));
    }
    // here a range is made of rows, those in closed groups included
    const out: RowNode<T>[] = [];
    let ends = 0;
    const walk = (node: number): void => {
      for (const line of e.childrenOf(node)) {
        const n = grid.nodeAt(line);
        if (n === a || n === b) ends += a === b ? 2 : 1;
        if (ends > 0 && !n.group) out.push(n);
        if (ends === 2) { if (n.group) this.rowsIn(n, out); return; }
        if (n.group) walk(-1 - line);
        if (ends === 2) return;
      }
    };
    walk(0);
    return out;
  }

  // ── rows that come, go and change ────────────────────────────────────────────────────────────

  rowAdded(node: RowNode<T>): void {
    if (node.row >= this.marks.length) {
      const next = new Uint8Array(Math.max(1024, this.marks.length * 2)).fill(GONE);
      next.set(this.marks);
      this.marks = next;
    }
    this.marks[node.row] = 0;
    this.version++;
    this.terms++;
    this.rowChanged(node);
  }

  rowChanged(node: RowNode<T>): void { if (this.rules.selectable !== undefined && this.rules.mode !== null) this.news.push(node); }

  /** Rows came from a server. */
  loaded(_store: unknown): void {}
  /** Rows that a server had are gone for good. */
  removed(_nodes: RowNode<T>[]): void {}
  rowDropped(node: RowNode<T>): void {
    this.partly.delete(node);
    const m = this.marks[node.row];
    if (m === BARRED) this.barred--;
    if (m === CHOSEN) { this.rowsChosen--; this.chosen.delete(node); this.lost = true; }
    this.marks[node.row] = GONE;
    this.version++;
    this.terms++;
    if (this.rules.mode !== null && this.grid.grouped) this.stale = true;
  }

  /** All rows are about to be replaced by others. */
  reset(): void {
    // whatever groups come next have nothing to do with these
    this.told = new Uint8Array(0);
    this.unheaded.clear();
    if (this.chosen.size === 0) return;
    for (const node of this.nodes()) this.put(node, false, 'api');
    this.changed('rowDataChanged');
  }

  /** A batch of rows is in. Removed rows leave the selection without an event of their own. */
  settle(): void {
    if (this.rules.mode === null) { this.news.length = 0; return; }
    this.asOne(() => {
      if (this.lost) this.changed('rowDataChanged');
      this.lost = false;
      const { grouped } = this.grid;
      this.busy = true;
      try {
        if (grouped && this.any) this.grid.synced();
        // groups that are no more are not asked about, and not told of one by one
        if (this.dropGroups((g) => g.destroyed, false) > 0) this.changed(this.grid.tree !== null ? 'rowDataChanged' : 'rowGroupChanged');
        if (this.recheckThese(this.news.splice(0).filter((node) => !node.destroyed)) > 0) this.changed('selectableChanged');
      } finally { this.busy = false; }
      if (this.owed) { this.owed = false; this.follow(); }
    });
  }

  /** Asks again whether a row can be selected. True if it had to be deselected. */
  private recheck(node: RowNode<T>): boolean {
    const f = this.rules.selectable;
    const barred = f !== undefined && !(f(node) ?? true);
    if (barred === ((this.marks[node.row] & BARRED) !== 0)) return false;
    const off = barred && this.put(node, false, 'selectableChanged');
    this.marks[node.row] ^= BARRED;
    this.terms++;
    this.barred += barred ? 1 : -1;
    this.touch();
    return off;
  }

  /** One row was edited in place. */
  edited(node: RowNode<T>): void {
    if (this.rules.selectable !== undefined && this.rules.mode !== null) this.finish(Number(this.recheck(node)), 'selectableChanged');
  }

  protected recheckAll(): void {
    this.asOne(() => {
      if (this.recheckThese(this.grid.sourceRows().map((row) => this.grid.nodeAt(row))) > 0) this.changed('selectableChanged');
      this.roll('selectableChanged');
    });
  }

  /** Rows that have to be deselected go in the order of the groups, inner ones first, and groups for themselves before their rows. */
  private recheckThese(rows: RowNode<T>[]): number {
    const { grid } = this;
    const { selectable } = this.rules;
    const groups = !this.cascades && selectable !== undefined ? [...this.chosen].filter((g) => g.bare) : [];
    if (grid.grouped && this.chosen.size > 0 && rows.length + groups.length > 1) {
      const e = grid.synced();
      const rank = new Map<number, number>([[0, Infinity]]);
      const walk = (node: number): void => { for (const kid of e.groupsIn(node)) { walk(kid); rank.set(kid, rank.size); } };
      walk(0);
      const place = new Map([...groups, ...rows].map((n) => [n, n.group ? [rank.get(n.tree) ?? 0, -1] : [rank.get(e.homeOf(n.row)) ?? 0, e.orderOf(n.row)]]));
      rows = [...groups, ...rows].sort((a, b) => { const [p, q] = [place.get(a)!, place.get(b)!]; return p[0] - q[0] || p[1] - q[1]; });
    } else rows = [...groups, ...rows];
    let n = 0;
    for (const node of rows) n += Number(node.bare ? !this.isSelectable(node) && this.put(node, false, 'selectableChanged') : this.recheck(node));
    return n;
  }

  private dropGroups(when: (g: RowNode<T>) => boolean, loud: boolean): number {
    let n = 0;
    if (this.chosen.size === this.rowsChosen) return n;
    for (const g of this.nodes()) {
      if (!g.bare || !when(g)) continue;
      n++;
      if (loud) this.put(g, false, 'selectableChanged');
      else this.chosen.delete(g);
    }
    if (n > 0) this.touch();
    return n;
  }

  private moved: Uint8Array | null = null;

  /** A group goes by another number from here on. */
  regrouped(from: number, to: number): void {
    this.moved ??= new Uint8Array(0);
    if ((this.told[from] ?? NONE) === NONE) return;
    if (to >= this.moved.length) this.moved = grownTo(this.moved, to + 1);
    this.moved[to] = this.told[from];
  }
  /** All groups are numbered anew. */
  renumbered(): void {
    this.told = this.moved ?? new Uint8Array(0);
    this.moved = null;
  }
  groupEnded(node: number): void { if (node < this.told.length) this.told[node] = NONE; }

  /** A group has another row at its head. What it was said to be was said of the one before. */
  headChanged(group: number, was: RowNode<T>): void {
    if (this.rules.mode === null) return;
    const state = this.told[group] ?? NONE;
    if (was.row >= 0 && !this.unheaded.has(was)) this.unheaded.set(was, state);
    if (state === NONE) return;
    this.told[group] = NONE;
    this.stale = true;
  }
  /** A row went from the head of one group to that of another. */
  headMoved(row: RowNode<T>, from: number, to: number): void {
    // the group it comes from may have another row already, and that row's state
    const left = this.unheaded.get(row);
    this.unheaded.delete(row);
    if (left === undefined && from === to) return;
    const state = left ?? this.told[from] ?? NONE;
    if (state === NONE) return;
    if (to >= this.told.length) this.told = grownTo(this.told, to + 1);
    this.told[to] = state;
    if (left === undefined) this.told[from] = NONE;
    this.stale = true;
  }
  /** Leaves what comes of it to the next `settle`. */
  whenSettled(change: () => void): void {
    const was = this.busy;
    this.busy = true;
    try { change(); } finally { this.busy = was; }
  }
  /** Rows that were at the head of a group until just now, and what they were said to be. */
  private readonly unheaded = new Map<RowNode<T>, number>();
  /** Rows have been filed, so groups may have other ones, or none left. */
  follow(): void {
    this.stale = false;
    if (this.rules.mode === null) return;
    if (this.busy) { this.owed = true; return; }
    if (this.cascades) {
      let n = 0;
      // a row that is a group now is what the rows in it are
      if (this.grid.tree !== null) for (const node of [...this.chosen]) if (node.group) {
        this.flip(node, false);
        this.touch();
        if (node.tree >= this.told.length) this.told = grownTo(this.told, node.tree + 1);
        this.told[node.tree] = ALL;
        n++;
      }
      if (this.roll('rowGroupChanged')) n++;
      for (const [node, state] of this.unheaded) if (state !== NONE && !node.destroyed && !node.group) { this.say(node, 'rowGroupChanged', null); n++; }
      this.unheaded.clear();
      if (n > 0) this.changed('rowGroupChanged');
      return;
    }
    this.unheaded.clear();
    if (this.chosen.size === this.rowsChosen) return;
    this.asOne(() => {
      if (this.dropGroups((g) => g.destroyed, false) > 0) this.changed('rowGroupChanged');
      if (this.rules.selectable !== undefined && this.dropGroups((g) => !this.isSelectable(g), true) > 0) this.changed('selectableChanged');
    });
  }

  // ── checkboxes ───────────────────────────────────────────────────────────────────────────────

  /** Whether the grid needs a column of its own for them. */
  get ownColumn(): boolean {
    const { mode, boxes, headerBox, boxesInGroupColumn } = this.rules;
    return mode !== null && (!!boxes || headerBox) && !(boxesInGroupColumn && this.grid.grouped);
  }

  /** Whether cells of a column have a checkbox, or who decides that row by row. */
  boxIn(c: Column<T>): boolean | CheckboxCallback<T> {
    const { mode, boxes, byColumn, boxesInGroupColumn } = this.rules;
    if (byColumn) return (c.colDef.checkboxSelection || (c === this.grid.autoColumn && c.colDef.cellRendererParams?.checkbox)) ?? false;
    return mode !== null && (boxesInGroupColumn && this.grid.autoColumn ? c === this.grid.autoColumn : c.colId === SELECTION_COLUMN) && boxes;
  }

  /** How a row's checkbox in a column looks, or null without one. */
  box(c: Column<T>, node: RowNode<T>): { checked: boolean | undefined; disabled: boolean } | null {
    if (node.rowPinned !== null) return null;
    const wants = this.boxIn(c);
    const shown = typeof wants === 'function' ? !!wants({ ...c.params(node), node }) : wants;
    const can = this.isSelectable(node);
    const disabled = can !== shown;
    if (!can && !shown) return null;
    if (disabled && (this.rules.byColumn ? !c.colDef.showDisabledCheckboxes : this.rules.hideDisabled)) return null;
    return { checked: this.isSelected(node), disabled };
  }

  /** What a header's checkbox selects, or null without one. */
  headerBox(c: Column<T>): SelectAllMode | null {
    const { mode, headerBox, byColumn, boxesInGroupColumn, all } = this.rules;
    const d = c.colDef;
    if (!byColumn) return headerBox && (boxesInGroupColumn && this.grid.autoColumn ? c === this.grid.autoColumn : c.colId === SELECTION_COLUMN) ? all : null;
    const { api, options } = this.grid;
    if (mode !== 'multi' || !(typeof d.headerCheckboxSelection === 'function' ? d.headerCheckboxSelection({ api, context: options.context, column: c, colDef: d }) : d.headerCheckboxSelection)) return null;
    return d.headerCheckboxSelectionCurrentPageOnly ? 'currentPage' : d.headerCheckboxSelectionFilteredOnly ? 'filtered' : 'all';
  }

  /** Whether everything is selected, undefined for a part of it, and whether there is anything to select. */
  allState(which: SelectAllMode): { checked: boolean | undefined; enabled: boolean } {
    const key = this.key();
    const known = this.header.get(which);
    if (known?.key === key) return known;
    const { grid, marks } = this;
    const e = grid.synced();
    let on = 0;
    let off = 0;
    if (which === 'all') {
      on = this.rowsChosen;
      off = grid.rowCount - this.barred - on;
    } else
      for (let row = 0; row < marks.length && (on === 0 || off === 0); row++) {
        const m = marks[row];
        if (m > CHOSEN || e.leafOf(row) < 0) continue;
        if (m === CHOSEN) on++;
        else off++;
      }
    if (!this.cascades && grid.grouped)
      for (let node = 1; node < e.nodeCount && (on === 0 || off === 0); node++) {
        if (which === 'all' ? !e.isAlive(node) : e.sizeOf(node) === 0) continue;
        const g = grid.groupNode(node);
        if (this.chosen.has(g)) on++;
        else if (this.isSelectable(g)) off++;
      }
    // a master of which some is selected counts as both
    if (this.partly.size > 0) on = off = 1;
    let enabled = on + off > 0;
    // a group that stands for its rows can be selected for the sake of those that a filter hides
    if (this.cascades && which !== 'all')
      for (let node = 1; node < e.nodeCount && !enabled; node++) enabled = e.isAlive(node) && e.sizeOf(node) > 0 && this.isSelectable(grid.groupNode(node));
    const state = { key, checked: on > 0 && off > 0 ? undefined : on > 0, enabled };
    this.header.set(which, state);
    return state;
  }

  toggleAll(which: SelectAllMode): void {
    const source = which === 'currentPage' ? 'uiSelectAllCurrentPage' : which === 'filtered' ? 'uiSelectAllFiltered' : 'uiSelectAll';
    if (this.allState(which).checked === true) this.deselectAll(which, source);
    else this.selectAll(which, source);
  }
}
