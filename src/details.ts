import { isFoot, nodeOf } from './engine';
import { Grid } from './grid';
import { DetailNode, RowNode } from './node';
import type { DetailGridInfo, DetailRefreshStrategy, GridOptions } from './types';
import { div } from './view';
import { warnOnce } from './warn';

const HIGH = 300;
const KEPT = 10;

/** What is in the row below a master row, for as long as that is open. */
interface Mount<T> {
  node: DetailNode<T>;
  el: HTMLElement;
  /** The page's own component, if it gave one. */
  comp: any;
  /** The grid in it, unless the page's own component has all of it. */
  inner: Grid | null;
  params: any;
  /** The version of the row's data that it was last drawn from. */
  version: number;
  watch: ResizeObserver | null;
}

/** Master rows, which open to show something about them in a row of its own below: by default another grid. */
export class Details<T = any> {
  /** Masters that nobody has asked yet whether they start open. */
  private fresh = new Set<RowNode<T>>();
  private open = new Set<RowNode<T>>();
  private mounts = new Map<DetailNode<T>, Mount<T>>();
  /** Closed ones kept for the next time, the longest closed first. */
  private kept = new Set<DetailNode<T>>();
  readonly infos = new Map<string, DetailGridInfo>();
  /** Where the tooltips go that renderers of details ask for. */
  private tips = new WeakMap<DetailNode<T>, (value: any, shows?: () => boolean) => void>();

  constructor(private grid: Grid<T>) {}

  get on(): boolean { return this.grid.options.masterDetail === true; }
  get autoHeight(): boolean { return this.grid.options.detailRowAutoHeight === true; }
  /** How high a detail is without a height of its own. */
  get height(): number { return this.grid.options.detailRowHeight ?? HIGH; }

  // ── which rows are masters, and which of them are open ───────────────────────────────────────

  /** A row got other data, which on its own does not make it a master or stop it being one. */
  touch(node: RowNode<T>): void { if (node.detailNode) { node.detailNode.data = node.data; (node.detailNode as DetailNode<T>).version++; } }
  /** Rows that were masters and stopped being it. */
  private readonly former = new WeakSet<RowNode<T>>();
  /** A row is new, or replaced by another version of it. Outside of trees, one that becomes a master for the first time then starts closed. */
  rowIn(node: RowNode<T>, created = false): void {
    const { isRowMaster } = this.grid.options;
    const master = this.on && (isRowMaster ? !!isRowMaster(node.data as T) : true);
    this.touch(node);
    if (master === node.master) return;
    node.master = master;
    if (!master) { this.rowOut(node); this.former.add(node); }
    else if (created || this.grid.tree !== null || this.former.has(node)) this.fresh.add(node);
  }
  /** A row is gone, or a master no longer. */
  rowOut(node: RowNode<T>): void {
    this.open.delete(node);
    this.fresh.delete(node);
    const { detailNode } = node as { detailNode?: DetailNode<T> };
    if (!detailNode) return;
    this.unmount(detailNode);
    detailNode.destroyed = true;
    node.detailNode = undefined;
  }
  /** The option was switched on or off. */
  configure(): void { for (const n of this.grid.rows) if (n && !n.destroyed) this.rowIn(n); this.grid.view.redraw(); }

  /** Asks of new masters whether they start open. */
  private settle(): void {
    if (this.fresh.size === 0) return;
    // rows at the head of groups go by what is said of these
    this.grid.synced();
    const { api, options: { isMasterOpenByDefault: ask, masterDefaultExpanded, groupDefaultExpanded, context } } = this.grid;
    const levels = masterDefaultExpanded ?? groupDefaultExpanded ?? 0;
    const fresh = [...this.fresh];
    this.fresh.clear();
    if (!ask && levels === 0) return;
    for (const n of fresh) {
      if (n.destroyed || !n.master || n.group || this.open.has(n)) continue;
      const { level } = n;
      if (ask ? ask({ api, context, rowNode: n, data: n.data as T, level }) === true : levels === -1 || level < levels) this.set(n, true);
    }
  }
  isOpen(node: RowNode<T>): boolean { this.settle(); return this.open.has(node); }
  set(node: RowNode<T>, open: boolean): void {
    if (open) { this.open.add(node); node.detailNode ??= new DetailNode<T>(this.grid, node); } else this.open.delete(node);
  }
  /** Whether a row was open that is about to head a group, if anything has been said about it yet. */
  was(node: RowNode<T>): boolean | undefined { return node.master && !this.fresh.has(node) ? this.open.has(node) : undefined; }
  /** It heads no group any more, and stays as that was. */
  take(node: RowNode<T>, open: boolean): void { this.fresh.delete(node); if (node.master) this.set(node, open); }
  setAll(open: boolean): void {
    this.settle();
    for (const n of this.grid.rows) if (n?.master && !n.group && !n.destroyed) this.set(n, open);
  }

  /** The engine's places of the open masters on display, in order. */
  places(): number[] {
    this.settle();
    const e = this.grid.synced();
    const out: number[] = [];
    if (this.grid.tree !== null && this.grid.server === null) {
      if (!this.on) return out;
      e.window(0, e.displayed).forEach((line, i) => {
        if (isFoot(line)) return;
        const node = line < 0 ? nodeOf(line) : 0;
        const n = this.grid.rows[line < 0 ? e.ownerOf(node) : line];
        if (!n?.master || !(line < 0 ? e.isOpen(node) : this.open.has(n))) return;
        n.detailNode ??= new DetailNode<T>(this.grid, n);
        // a total row at the top stays with its header
        out.push(line < 0 && e.footAt(node) === 1 ? i + 1 : i);
      });
      return out;
    }
    if (this.open.size === 0) return out;
    if (this.open.size * 8 > e.displayed && this.grid.server === null) e.window(0, e.displayed).forEach((line, i) => { if (line >= 0 && this.open.has(this.grid.rows[line])) out.push(i); });
    else {
      for (const n of this.open) { const at = e.positionOf(n.line); if (at >= 0) out.push(at); }
      out.sort((a, b) => a - b);
    }
    return out;
  }

  // ── what is in them ──────────────────────────────────────────────────────────────────────────

  /** Those drawn so far. They stay in the page however far they scroll away, so that they keep what was done in them. */
  drawn(): IterableIterator<DetailNode<T>> { return this.mounts.keys(); }

  /** Has the detail of a row fill an element. */
  draw(node: DetailNode<T>, into: HTMLElement, row: HTMLElement, tip: (value: any, shows?: () => boolean) => void): void {
    this.tips.set(node, tip);
    let m = this.mounts.get(node);
    this.kept.delete(node);
    if (!m || (m.version !== node.version && !this.refresh(m, row))) {
      const old = m;
      m = this.mount(node, row);
      if (old) this.drop(old);
    }
    if (m.el.parentNode !== into) into.replaceChildren(m.el);
  }

  /** Has them made anew at the next drawing. */
  remake(nodes?: RowNode<T>[]): void { for (const m of this.mounts.values()) if (!nodes || nodes.includes(m.node)) m.version = NaN; }

  private params(node: DetailNode<T>, row: HTMLElement): any {
    const { api, options: { context, detailCellRendererParams: extra } } = this.grid;
    const base = {
      api, context, data: node.data, node, value: null, valueFormatted: null, pinned: null, fullWidth: true, eGridCell: row, eParentOfValue: row,
      addRenderedRowListener: (type: string, f: () => void) => row.addEventListener(type, f), registerRowDragger: (el: HTMLElement, pixels?: number, value = '', always?: boolean) => this.grid.view.registerWide(node, el, pixels, value, always), setTooltip: (value: any, shows?: () => boolean) => this.tips.get(node)?.(value, shows),
    };
    return Object.assign(base, typeof extra === 'function' ? extra(base) : extra);
  }

  private mount(node: DetailNode<T>, row: HTMLElement): Mount<T> {
    const { grid } = this;
    const params = this.params(node, row);
    const m: Mount<T> = { node, el: null!, comp: null, inner: null, params, version: node.version, watch: null };
    this.mounts.set(node, m);
    const own = grid.view.rendererOf(grid.options.detailCellRenderer);
    if (own && grid.options.detailCellRenderer !== 'agDetailCellRenderer') {
      if (typeof own.prototype?.getGui === 'function') {
        m.comp = new own();
        m.comp.init?.(params);
        m.el = m.comp.getGui();
      } else {
        const out = own(params);
        if (out instanceof HTMLElement) m.el = out;
        else { m.el = document.createElement('span'); m.el.innerHTML = out == null ? '' : String(out); }
      }
    } else this.nest(m);
    if (this.autoHeight) {
      m.watch = new ResizeObserver(() => this.fit(m));
      m.watch.observe(m.el);
    }
    return m;
  }

  /** The grid's own way: another grid. */
  private nest(m: Mount<T>): void {
    const { grid } = this;
    const { node, params } = m;
    const { template } = params;
    const kind = this.autoHeight ? 'auto' : 'fixed';
    let into: HTMLElement | null = null;
    if (template != null) {
      const t = document.createElement('template');
      t.innerHTML = String(typeof template === 'function' ? template(params) : template).trim();
      m.el = (t.content.firstElementChild as HTMLElement | null) ?? div('');
      into = m.el.matches('[data-ref=eDetailGrid]') ? m.el : m.el.querySelector<HTMLElement>('[data-ref=eDetailGrid]');
      if (!into) warnOnce('the template of a detail needs an element with data-ref="eDetailGrid" for the grid to go in');
    } else {
      m.el = div('ag-details-row', 'gridcell');
      into = div('ag-details-grid');
      into.setAttribute('data-ref', 'eDetailGrid');
      m.el.append(into);
    }
    m.el.classList.add(`ag-details-row-${kind}-height`);
    if (!into) return;
    into.classList.add(`ag-details-grid-${kind}-height`);
    if (!params.detailGridOptions) { warnOnce('a detail needs detailGridOptions in detailCellRendererParams'); return; }
    const options: GridOptions = { ...params.detailGridOptions };
    if (this.autoHeight) options.domLayout = 'autoHeight';
    m.inner = new Grid(into, options, grid.modules);
    const info = { id: node.id, api: m.inner.api };
    this.infos.set(node.id, info);
    node.detailGridInfo = info;
    m.inner.api.addEventListener('selectionChanged', () => this.selected(m));
    this.fill(m);
  }
  private fill(m: Mount<T>): void {
    const { inner, node, params: { getDetailRowData: get, context } } = m;
    if (typeof get !== 'function') { warnOnce('a detail needs getDetailRowData in detailCellRendererParams'); return; }
    get({ node, data: node.data, context, successCallback: (rowData: any[]) => { if (inner !== null && m.inner === inner && !inner.destroyed) { inner.setOptions({ rowData }); this.dress(m); } } });
  }

  // ── a master that is selected as the rows in its detail are ──────────────────────────────────

  private linked(m: Mount<T> | undefined): Grid | null { const inner = m?.inner; return this.grid.selection.rules.details && inner && !inner.destroyed && inner.selection.rules.mode === 'multi' ? inner : null; }
  /** Rows have come into a detail, which are selected as the master was left. */
  private dress(m: Mount<T>): void {
    const inner = this.linked(m);
    const what = this.grid.selection.inDetail(m.node.of);
    if (inner === null || what === null) return;
    if (what === 'all') inner.selection.selectAll(inner.selection.rules.all);
    else inner.selection.set(what.map((id) => inner.node(id)).filter((n): n is RowNode => n !== undefined), true);
  }
  /** The master was selected, or is not any more. */
  select(node: RowNode<T>, on: boolean): void {
    const inner = this.linked(this.mounts.get(node.detailNode as DetailNode<T>));
    if (inner === null) return;
    if (on) inner.selection.selectAll(inner.selection.rules.all); else inner.selection.deselectAll();
  }
  private selected(m: Mount<T>): void {
    const inner = this.linked(m);
    if (inner === null || inner.rowCount === 0) return;
    const { selection } = inner;
    this.grid.selection.fromDetail(m.node.of, selection.allState(selection.rules.all).checked, selection.nodes().map((n) => n.id));
  }

  /** Brings it up to date with the data of its row. False if it has to be made anew. */
  private refresh(m: Mount<T>, row: HTMLElement): boolean {
    if (Number.isNaN(m.version)) return false;
    m.version = m.node.version;
    const params = this.params(m.node, row);
    if (m.inner === null) return m.comp?.refresh?.(m.params = params) === true;
    const how: DetailRefreshStrategy = params.refreshStrategy ?? 'rows';
    if (how === 'nothing') return true;
    if (how === 'everything') return false;
    m.params = params;
    this.fill(m);
    return true;
  }

  private unmount(node: DetailNode<T>): void {
    const m = this.mounts.get(node);
    if (!m) return;
    this.mounts.delete(node);
    this.kept.delete(node);
    this.drop(m);
  }
  private drop(m: Mount<T>): void {
    const { node } = m;
    m.watch?.disconnect();
    m.comp?.destroy?.();
    const { inner } = m;
    if (inner !== null) {
      if (this.infos.get(node.id)?.api === inner.api) this.infos.delete(node.id);
      if (node.detailGridInfo?.api === inner.api) node.detailGridInfo = null;
      m.inner = null;
      inner.destroy();
    }
    m.el.remove();
  }

  /** After drawing: lets go of those that are not on display any more. */
  sweep(): void {
    if (this.mounts.size === 0) return;
    const { grid: { lines, options: { keepDetailRows, keepDetailRowsCount } } } = this;
    for (const node of [...this.mounts.keys()]) {
      if (this.kept.has(node)) continue;
      const at = node.rowIndex;
      if (at !== null && lines.shows(at)) continue;
      if (!keepDetailRows) { this.unmount(node); continue; }
      this.kept.add(node);
      this.mounts.get(node)!.el.remove();
    }
    const most = keepDetailRowsCount ?? KEPT;
    for (const node of this.kept) { if (this.kept.size <= most) break; this.unmount(node); }
  }
  destroy(): void { for (const node of [...this.mounts.keys()]) this.unmount(node); }

  /** Makes a row as high as what is in it. */
  private fit(m: Mount<T>): void {
    const { node } = m;
    const row = m.el.closest<HTMLElement>('.ag-row');
    if (row === null || !m.el.isConnected || m.el.offsetHeight === 0) return;
    // with the line below the row
    const h = m.el.offsetHeight + row.offsetHeight - row.clientHeight;
    if (node.sized && node.tall === h) return;
    node.setRowHeight(h);
    this.grid.heightsChanged();
  }

  // ── keys ─────────────────────────────────────────────────────────────────────────────────────

  /** Has the grid in a detail take the focus, at its first header or its last cell. False if there is none to do so. */
  enter(node: RowNode<T>, backwards: boolean): boolean {
    const inner = this.mounts.get(node as DetailNode<T>)?.inner;
    return inner != null && !inner.destroyed && inner.view.focus.come(backwards);
  }

  /** The next thing to go to by Tab in a detail, or null when that is outside. */
  beyond(node: RowNode<T>, from: Element, backwards: boolean): HTMLElement | null {
    const el = this.mounts.get(node as DetailNode<T>)?.el;
    if (!el) return null;
    const stops = [...el.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,summary,iframe,[tabindex],[contenteditable]')]
      .filter((x) => x.tabIndex >= 0 && !x.matches(':disabled,.ag-tab-guard') && x.getClientRects().length > 0);
    if (backwards) stops.reverse();
    const side = backwards ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
    return stops.find((x) => from.compareDocumentPosition(x) & side) ?? null;
  }
}
