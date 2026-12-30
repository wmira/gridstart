import type { RowNode } from './node';
import { Selection } from './selection';
import { ServerFoot, ServerNode, type Store } from './server';
import type { SelectAllMode, SelectionSource, ServerSideGroupSelectionState, ServerSideSelectionState } from './types';
import { warnOnce } from './warn';

/** Whether what is in a group is selected, and what in it is not like the rest. */
interface Mark { on: boolean; kids: Map<string, Mark>; row: boolean }
const mark = (on: boolean, row = false): Mark => ({ on, kids: new Map(), row });

/** Which rows of a server are selected, including those that were never loaded: all but some, or only some. */
export class ServerSelection<T = any> extends Selection<T> {
  /** Where each row stands for itself, all of them are directly in here by their ids. */
  private root = mark(false);
  /** Selected rows as they last were, for those that are not loaded now. */
  private readonly gone = new Map<string, RowNode<T>>();

  override get state(): ServerSideSelectionState | ServerSideGroupSelectionState {
    if (!this.cascades) return { selectAll: this.root.on, toggledNodes: [...this.root.kids.keys()] };
    const read = (m: Mark): ServerSideGroupSelectionState => ({ selectAllChildren: m.on, ...(m.kids.size > 0 && { toggledNodes: [...m.kids].map(([nodeId, k]) => (k.row ? { nodeId } : { nodeId, ...read(k) })) }) });
    return read(this.root);
  }
  setState(state: any): void {
    const flat = !this.cascades;
    if (typeof state !== 'object' || state === null || typeof (flat ? state.selectAll : state.selectAllChildren) !== 'boolean' || (state.toggledNodes === undefined ? flat : !Array.isArray(state.toggledNodes))) {
      warnOnce(`setServerSideSelectionState needs ${flat ? '{ selectAll, toggledNodes }' : '{ selectAllChildren, toggledNodes }'} here`);
      return;
    }
    if (this.rules.mode !== 'multi' && (this.rules.mode === null || (flat ? state.selectAll : state.selectAllChildren) || state.toggledNodes?.length > 1)) { warnOnce('several rows can only be selected with rowSelection mode "multiRow"'); return; }
    const read = (s: ServerSideGroupSelectionState): Mark => {
      const m = mark(s.selectAllChildren === true);
      for (const k of s.toggledNodes ?? []) {
        const kid = k.selectAllChildren === undefined ? mark(!m.on, true) : read(k);
        if (k.nodeId !== undefined && (kid.on !== m.on || kid.kids.size > 0)) m.kids.set(String(k.nodeId), kid);
      }
      return m;
    };
    const next = flat ? mark(state.selectAll) : read(state);
    if (flat) for (const id of state.toggledNodes) next.kids.set(String(id), mark(!next.on, true));
    this.become('api', null, () => { this.root = next; });
  }

  override configure(): void {
    const { mode, groups } = this.rules;
    super.configure();
    if (this.rules.mode !== mode || this.rules.groups !== groups) this.become('api', null, () => { this.root = mark(false); });
  }

  /** The ids on the way to a row, its own last. */
  private wayTo(node: ServerNode<T>): string[] {
    if (!this.cascades) return [node.id];
    const way: string[] = [];
    for (let n: ServerNode<T> | null = node; n !== null; n = n.store.parent) way.unshift(n.id);
    return way;
  }
  private about(node: RowNode<T>): ServerNode<T> | null {
    if (node.detail) node = node.parent!;
    return node instanceof ServerNode && !(node instanceof ServerFoot) && !node.stub ? node : null;
  }

  override isSelected(node: RowNode<T>): boolean | undefined {
    const n = this.about(node);
    if (n === null) return false;
    let m = this.root;
    for (const id of this.wayTo(n)) {
      const kid = m.kids.get(id);
      if (kid === undefined) return m.on;
      m = kid;
    }
    return m.kids.size > 0 ? undefined : m.on;
  }
  override isSelectable(node: RowNode<T>): boolean {
    const n = this.about(node);
    return n !== null && (this.rules.selectable === undefined || !!(this.rules.selectable(n) ?? true));
  }
  override get any(): boolean { return this.root.on || this.root.kids.size > 0; }

  /** Those that are loaded. With all rows selected but for some, nobody could list them. */
  override nodes(): RowNode<T>[] {
    const { server } = this.grid;
    if (!this.cascades) return this.root.on ? [] : [...this.root.kids.keys()].map((id) => server!.byId.get(id) ?? this.gone.get(id)).filter((n) => n !== undefined);
    const out: RowNode<T>[] = [];
    if (this.any) server!.each((n) => { if (this.isSelected(n) === true) out.push(n); }, false);
    return out;
  }
  override shortest(): RowNode<T>[] { return this.nodes(); }

  /** Changes what is selected and tells of every loaded row that it means something for. */
  private become(source: SelectionSource, event: Event | null, change: () => void, always = false): void {
    const { server } = this.grid;
    const was = new Map<RowNode<T>, boolean | undefined>();
    server!.each((n) => { was.set(n, this.isSelected(n)); }, false);
    const before = JSON.stringify(this.state);
    change();
    if (JSON.stringify(this.state) === before && !always) return;
    for (const id of this.gone.keys()) if (this.root.on || !this.root.kids.has(id)) this.gone.delete(id);
    this.touch();
    for (const [n, on] of was) if (this.isSelected(n) !== on) this.say(n, source, event);
    this.changed(source);
  }

  private write(node: ServerNode<T>, on: boolean): void {
    const way = this.wayTo(node);
    const above: Mark[] = [];
    let m = this.root;
    way.forEach((id, i) => {
      above.push(m);
      let kid = m.kids.get(id);
      if (kid === undefined) m.kids.set(id, (kid = mark(m.on, i === way.length - 1 && !node.group && !this.grid.options.treeData)));
      m = kid;
    });
    m.on = on;
    m.kids.clear();
    // what is like the rest needs no word of its own, and where nothing is, the rest is what those are
    this.fold(way, above, node.store);
  }
  private fold(way: string[], above: Mark[], store: Store<T>): void {
    // with a filter there may be others that are not shown
    const all = Object.keys(this.grid.filterModel ?? {}).length === 0;
    for (let i = way.length - 1; i >= 0; i--) {
      const up = above[i];
      const kid = up.kids.get(way[i])!;
      if (kid.kids.size === 0 && kid.on === up.on) up.kids.delete(way[i]);
      if (i === 0) break;
      if (all && store.known && up.kids.size === store.count && [...up.kids].every(([id, k]) => k.kids.size === 0 && k.on !== up.on && this.grid.server!.byId.get(id)?.store === store)) { up.on = !up.on; up.kids.clear(); }
      store = store.parent!.store;
    }
  }

  override set(nodes: RowNode<T>[], on: boolean, source: SelectionSource = 'api', clear = false, event: Event | null = null): void {
    const { mode } = this.rules;
    if (nodes.length === 0) return;
    if (on && mode === null) { warnOnce('rows cannot be selected without the "rowSelection" option'); return; }
    if (on && nodes.length > 1 && mode !== 'multi') { warnOnce('several rows can only be selected with rowSelection mode "multiRow"'); return; }
    const which = nodes.map((n) => this.about(n)).filter((n): n is ServerNode<T> => n !== null && (!on || this.isSelectable(n)));
    if (which.length === 0) return;
    this.become(source, event, () => {
      if (on && (clear || mode !== 'multi')) this.root = mark(false);
      for (const n of which) this.write(n, on);
    }, true);
    if (nodes.length === 1 && source === 'api') this.anchorAt(nodes[0]);
  }

  override selectAll(which: SelectAllMode = 'all', source: SelectionSource = 'apiSelectAll'): void {
    if (this.rules.mode !== 'multi') { warnOnce('several rows can only be selected with rowSelection mode "multiRow"'); return; }
    if (which !== 'all') warnOnce('with rows from a server, only all of them can be selected at once');
    this.swept = true;
    this.become(source, null, () => { this.root = mark(true); }, true);
  }
  override deselectAll(_which: SelectAllMode = 'all', source: SelectionSource = 'apiSelectAll'): void { this.swept = false; this.become(source, null, () => { this.root = mark(false); }, true); }

  override allState(): { checked: boolean | undefined; enabled: boolean } {
    return { checked: this.root.kids.size > 0 ? undefined : this.root.on, enabled: true };
  }

  protected override between(a: RowNode<T>, b: RowNode<T>): RowNode<T>[] | null {
    const [p, q] = [a.rowIndex, b.rowIndex];
    if (p === null || q === null) return null;
    return Array.from(this.grid.lines.window(Math.min(p, q), Math.abs(p - q) + 1).slice(), (line) => this.grid.nodeAt(line)).filter((n) => this.about(n) === n);
  }

  // rows come and go without a word: the ids stay selected
  /** Now that it is known how many rows are in a group, those that differ may be all of them. */
  override loaded(store: Store<T>): void {
    if (!this.cascades || store.parent === null || !store.known) return;
    const way = this.wayTo(store.parent);
    const above = [this.root];
    for (const id of way) { const m = above[above.length - 1].kids.get(id); if (m === undefined) return; above.push(m); }
    const m = above[above.length - 1];
    if (m.kids.size === 0) return;
    this.fold([...way, m.kids.keys().next().value!], above, store);
  }
  override removed(nodes: ServerNode<T>[]): void {
    const was = nodes.some((n) => this.isSelected(n) === true);
    for (const n of nodes) {
      const way = this.wayTo(n);
      let m: Mark | undefined = this.root;
      for (const id of way.slice(0, -1)) m = m?.kids.get(id);
      m?.kids.delete(way[way.length - 1]);
    }
    if (!was) return;
    this.touch();
    this.changed('rowDataChanged');
    if (this.root.on) this.changed('api');
  }
  override rowAdded(): void {}
  override rowChanged(): void {}
  override rowDropped(node: RowNode<T>): void { if (!this.cascades && !this.root.on && this.root.kids.has(node.id)) this.gone.set(node.id, node); }
  override reset(): void {}
  override settle(): void {}
  override edited(): void {}
  override follow(): void { this.stale = false; }
  protected override recheckAll(): void {}
}
