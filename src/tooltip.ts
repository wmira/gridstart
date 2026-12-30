import type { Column } from './columns';
import type { Grid } from './grid';
import type { ColumnGroup } from './groups';
import type { RowNode } from './node';
import type { ColDef, ColGroupDef, TooltipDefinition } from './types';
import type { Cell, Row, View } from './view';
import { warnOnce } from './warn';

/** What there is to say about something, asked for when it is to be shown. */
export interface Tip {
  value: any;
  location: string;
  /** Whose tooltip component shows it. */
  def?: any;
  about?: { column?: Column<any> | ColumnGroup<any> | null; node?: RowNode<any>; [key: string]: any };
  shows?: () => boolean;
}
export type Ask = () => Tip | null;
interface Shown { gui: HTMLElement; done: () => void; gone: boolean }

/** After this long without one the next takes its full time to show. */
const RECENT = 1000;
/** How long one that is hidden takes to fade, and how long there is to get to one that can be used. */
const FADE = 1000;
const REACH = 100;
/** How long a finger stays for one, and how far it may wander. */
const HOLD = 500;
const WANDER = 10;
/** Mouse events this soon after a touch are the browser's own. */
const ECHO = 800;

let named = 0;
const there = (x: any) => x != null && x !== '';
const cut = (el: Element | null) => !el || el.clientWidth < el.scrollWidth || el.clientHeight < el.scrollHeight;
const told = (def: TooltipDefinition | undefined, params: any): any =>
  def === true ? params.valueFormatted ?? params.value : def === false || def == null ? undefined : typeof def === 'function' ? def(params) : def;
const has = (d: ColDef<any>) => (d.tooltip !== undefined ? d.tooltip !== false : there(d.tooltipField) || d.tooltipValueGetter != null);

const TIPS = ['tooltip', 'tooltipField', 'tooltipValueGetter', 'tooltipComponent', 'tooltipComponentParams', 'tooltipComponentSelector'] as const;
/** What a column says about the tooltips of its cells. */
export const tipsOf = (d?: ColDef<any>): Partial<ColDef<any>> => Object.fromEntries(TIPS.flatMap((k) => (d?.[k] === undefined ? [] : [[k, d[k]]])));

/** The grid's own tooltips. One look at where the mouse or the focus is serves all cells and headers. */
export class Tooltips<T = any> {
  /** What the mouse or the focus is on, once there may be something to show for it. */
  private el: HTMLElement | null = null;
  private ask: Ask | null = null;
  private event: MouseEvent | null = null;
  private shown: Shown | null = null;
  private hidden = -Infinity;
  /** The mouse or the focus is in the tooltip itself. */
  private within = false;
  private due = 0;
  private ends = 0;
  private lock = 0;
  private next = 0;
  private over: HTMLElement | null = null;
  private touched = { at: -Infinity, el: null as Node | null, x: 0, y: 0, timer: 0 };
  private readonly others = new WeakMap<HTMLElement, { ask: Ask; delay?: number }>();
  private readonly doc: Document;

  constructor(private grid: Grid<T>, private view: View<T>) {
    const { root } = view;
    this.doc = root.ownerDocument;
    this.listen(root);
    this.doc.addEventListener('touchstart', this.touch, { capture: true, passive: true });
    this.doc.addEventListener('keydown', this.pressed, true);
    root.addEventListener('contextmenu', (e) => { if (e.defaultPrevented) clearTimeout(this.touched.timer); });
  }
  destroy(): void {
    this.hide(true);
    clearTimeout(this.next);
    clearTimeout(this.touched.timer);
    this.doc.removeEventListener('touchstart', this.touch, true);
    this.doc.removeEventListener('keydown', this.pressed, true);
  }

  private get byFocus(): boolean { return this.grid.options.tooltipTrigger === 'focus'; }
  private get useful(): boolean { return this.grid.options.tooltipInteraction === true; }
  get browser(): boolean { return this.grid.options.enableBrowserTooltips === true; }

  /** Anything else with a tooltip, in the grid or in what floats over it. Returns what ends that. */
  attach(el: HTMLElement, ask: Ask, delay?: number): () => void {
    this.others.set(el, { ask, delay });
    if (this.browser && there(ask()?.value)) this.title(el, ask);
    return () => { this.others.delete(el); if (this.el === el) this.hide(true); };
  }
  listen(el: HTMLElement): void {
    el.addEventListener('mouseover', (e) => this.moved(e, e.target as Element));
    el.addEventListener('mouseleave', (e) => this.moved(e, null));
    el.addEventListener('mousemove', (e) => { if (this.event && this.el?.contains(e.target as Node)) { this.event = e; if (this.shown && this.grid.options.tooltipMouseTrack) this.view.popups.move(this.shown.gui, this.el!); } });
    el.addEventListener('mousedown', (e) => { if (!this.useful && this.el?.contains(e.target as Node)) this.hide(); });
    el.addEventListener('keydown', (e) => { if (!this.useful && this.el?.contains(e.target as Node)) { this.within = false; this.hide(); } });
    el.addEventListener('focusin', (e) => {
      if (!this.byFocus) return;
      const at = this.find(e.target as Element);
      if (at && at.el !== this.el) { this.hide(); this.begin(at.el, at.ask, null); }
    });
    el.addEventListener('focusout', (e) => {
      const to = e.relatedTarget as Node | null;
      if (this.view.focus.quiet) return;
      if (!(this.byFocus || this.useful) || !this.el?.contains(e.target as Node) || this.within || this.el.contains(to) || (this.useful && this.shown?.gui.contains(to))) return;
      this.hide();
    });
  }

  /** What something in the grid belongs to that can have a tooltip. */
  private find(target: Element | null): { el: HTMLElement; ask: Ask; delay?: number } | null {
    if (this.browser) return null;
    for (let el = target; el; el = el.parentElement) {
      const other = this.others.get(el as HTMLElement);
      if (other) return { el: el as HTMLElement, ...other };
    }
    if (!target || !this.view.root.contains(target)) return null;
    const head = target.closest<HTMLElement>('.ag-header-cell,.ag-header-group-cell');
    if (head) { const ask = this.header(head); return ask && { el: head, ask }; }
    const r = this.view.rowOf(target);
    if (!r?.node) return null;
    if (r.wide) return { el: r.el, ask: () => this.wide(r) };
    const el = target.closest<HTMLElement>('.ag-cell');
    const c = r.cells.find((x) => x.el === el);
    return c ? { el: c.el, ask: () => this.cell(r, c) } : null;
  }

  // ── when ─────────────────────────────────────────────────────────────────────────────────────

  private moved(e: MouseEvent, target: Element | null): void {
    if (this.byFocus) return;
    const at = this.find(target);
    const el = at?.el ?? null;
    // when a header is drawn anew the browser first says that the mouse went to what is around it
    if (el === this.over || (el === null && target && this.over?.contains((this.view.root.getRootNode() as Document | ShadowRoot).elementFromPoint(e.clientX, e.clientY)))) return;
    this.over = el;
    clearTimeout(this.next);
    if (this.el && this.el !== el) {
      // there is a moment to get to it
      if (this.useful && this.shown) this.leave(); else this.hide();
    }
    if (!at || (e as any).sourceCapabilities?.firesTouchEvents || this.echoes(at.el)) return;
    if (at.el === this.el) { this.stay(); return; }
    if (this.lock) this.next = window.setTimeout(() => this.begin(at.el, at.ask, e, at.delay), REACH);
    else this.begin(at.el, at.ask, e, at.delay);
  }
  private leave(): void {
    clearTimeout(this.lock);
    this.lock = window.setTimeout(() => { this.lock = 0; this.hide(); }, REACH);
  }
  private stay(): void {
    clearTimeout(this.lock);
    this.lock = 0;
    if (this.shown) this.expire();
  }
  private delay(key: 'tooltipShowDelay' | 'tooltipSwitchShowDelay' | 'tooltipHideDelay', usual: number): number { return Math.max(0, this.grid.options[key] ?? usual); }

  /** Without an event it shows at once. */
  private begin(el: HTMLElement, ask: Ask, event: MouseEvent | null, delay?: number, now = event === null): void {
    if (this.el || this.lock) return;
    this.el = el;
    this.ask = ask;
    this.event = event;
    const wait = Date.now() - this.hidden < RECENT ? this.delay('tooltipSwitchShowDelay', 200) : delay ?? this.delay('tooltipShowDelay', 2000);
    this.due = window.setTimeout(() => this.show(), now ? 0 : wait);
  }
  private expire(): void {
    clearTimeout(this.ends);
    this.ends = window.setTimeout(() => this.hide(), this.delay('tooltipHideDelay', 10000));
  }

  /** `sure` hides one that is in use as well. */
  hide(sure = false): void {
    const { shown, el } = this;
    if (shown && this.within && !sure) return;
    for (const t of [this.due, this.ends, this.lock]) clearTimeout(t);
    this.lock = 0;
    this.within = false;
    this.el = this.ask = this.event = this.shown = null;
    if (!shown || !el) return;
    this.hidden = Date.now();
    const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((x) => x && x !== shown.gui.id);
    if (ids.length > 0) el.setAttribute('aria-describedby', ids.join(' ')); else el.removeAttribute('aria-describedby');
    shown.gui.classList.remove('ag-tooltip-interactive');
    shown.gui.classList.add('ag-tooltip-hiding');
    window.setTimeout(shown.done, this.byFocus ? 0 : FADE);
    this.grid.emit('tooltipHide', { parentGui: el });
  }
  /** What it is about was drawn anew, or is gone. */
  stale(el: HTMLElement): void { if (this.shown && this.el === el) this.hide(true); }
  /** What is wrong in a row may have changed. */
  cellsOf(row: HTMLElement): void { if (this.shown && this.el !== row && row.contains(this.el)) this.hide(true); }
  /** The headers are other elements now, which the mouse or the focus is on as before. */
  heads(): void {
    if (this.browser) for (const h of this.view.heads) this.titleHead(h.el);
    const now = (el: HTMLElement) => this.view.heads.find((h) => h.el.getAttribute('col-id') === el.getAttribute('col-id') && (h.column === null) === el.matches('.ag-header-group-cell'))?.el ?? null;
    if (this.over && !this.over.isConnected) this.over = now(this.over);
    if (!this.el || this.el.isConnected) return;
    const el = now(this.el);
    if (!el) { this.hide(true); return; }
    this.el = el;
    this.ask = this.header(el);
    if (this.shown) el.setAttribute('aria-describedby', this.shown.gui.id);
  }
  /** A row shows another one now, or left. */
  left(row: HTMLElement): void { if (this.el && row.contains(this.el)) this.hide(true); if (this.over && row.contains(this.over)) this.over = null; }
  scrolled(): void { if (this.byFocus && this.shown) this.hide(true); }

  // ── on screen ────────────────────────────────────────────────────────────────────────────────

  private show(): void {
    const { grid, el } = this;
    const tip = el!.isConnected ? this.ask!() : null;
    if (!tip || !there(tip.value) || tip.shows?.() === false) { this.hide(); return; }
    const { api, options } = grid;
    const params: any = { location: tip.location, value: tip.value, hideTooltipCallback: () => { if (this.el === el) this.hide(true); }, ...tip.about, api, context: options.context };
    const d = tip.def ?? {};
    const picked = d.tooltipComponentSelector?.(params);
    const wanted = picked?.component ?? d.tooltipComponent;
    const Comp = (typeof wanted === 'string' ? options.components?.[wanted] : wanted) ?? options.components?.agTooltipComponent;
    if (typeof wanted === 'string' && !options.components?.[wanted] && wanted !== 'agTooltipComponent') warnOnce(`tooltip component "${wanted}" is not registered; showing plain text instead`);
    if (!Comp) {
      const gui = this.doc.createElement('div');
      gui.className = `ag-tooltip ag-${tip.location.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()}-tooltip`;
      gui.textContent = String(tip.value);
      this.mount(gui, tip);
      return;
    }
    const extra = d.tooltipComponentParams;
    Object.assign(params, typeof extra === 'function' ? extra(params) : extra, picked?.params);
    const comp = new Comp();
    const mount = () => {
      // it took so long that nobody waits for it
      if (this.el !== el || this.shown) comp.destroy?.();
      else this.mount(comp.getGui(), tip, comp);
    };
    const later = comp.init?.(params);
    if (later instanceof Promise) void later.then(mount); else mount();
  }

  private mount(gui: HTMLElement, tip: Tip, comp?: any): void {
    const { grid, view, useful } = this;
    const el = this.el!;
    const { classList } = gui;
    if (!classList.contains('ag-tooltip')) classList.add('ag-tooltip-custom');
    classList.toggle('ag-tooltip-animate', !this.byFocus);
    classList.toggle('ag-tooltip-interactive', useful);
    if (!gui.hasAttribute('role')) gui.setAttribute('role', useful ? 'dialog' : 'tooltip');
    if (useful) gui.setAttribute('aria-label', grid.say('ariaLabelTooltip', 'Tooltip'));
    gui.id ||= `gridstart-tooltip-${++named}`;
    el.setAttribute('aria-describedby', [el.getAttribute('aria-describedby') ?? '', gui.id].join(' ').trim());
    const close = view.popups.add({
      el: gui, anchor: el, type: 'tooltip', event: this.event ?? undefined, about: { column: (tip.about?.column as Column<any>) ?? null, node: tip.about?.node ?? null },
      ...(this.event ? { place: 'at', at: () => { const { left, top } = view.root.getBoundingClientRect(); return { x: this.at.x - left, y: this.at.y - top }; } } : { place: 'under', gap: 5 }),
      closed: () => { if (!shown.gone) { shown.gone = true; comp?.destroy?.(); if (this.shown === shown) this.hide(true); } },
    });
    const shown: Shown = { gui, done: close, gone: false };
    this.shown = shown;
    if (useful) {
      gui.addEventListener('mouseenter', () => { if (this.shown === shown) { this.within = true; clearTimeout(this.lock); this.lock = 0; } });
      gui.addEventListener('mouseleave', () => { if (this.shown === shown && !this.focused) { this.within = false; this.leave(); } });
      gui.addEventListener('focusin', () => { this.within = this.shown === shown; });
      gui.addEventListener('focusout', (e) => {
        const to = e.relatedTarget as Node | null;
        if (this.shown !== shown || gui.contains(to)) return;
        this.within = false;
        if (el.contains(to)) this.expire(); else this.hide();
      });
    }
    grid.emit('tooltipShow', { tooltipGui: gui, parentGui: el });
    this.expire();
  }
  private last = { x: 0, y: 0 };
  /** Just below the mouse, which it stays at when that is gone. */
  private get at(): { x: number; y: number } { if (this.event) this.last = { x: this.event.clientX, y: this.event.clientY + 18 }; return this.last; }
  private get focused(): boolean { return this.shown !== null && this.shown.gui.contains((this.view.root.getRootNode() as Document | ShadowRoot).activeElement); }

  /** Keys while one that can be used is there: Tab goes into it, Escape puts it away and any other but in it as well. */
  private pressed = (e: KeyboardEvent): void => {
    const { shown, el } = this;
    if (!shown || !el || !this.useful) return;
    const path = e.composedPath(), inside = path.includes(shown.gui), from = path.includes(el);
    if (e.key === 'Escape') {
      if (inside || from) { e.preventDefault(); e.stopPropagation(); }
      if (inside && el.isConnected) el.focus({ preventScroll: true });
      this.hide(true);
      return;
    }
    if (e.key === 'Tab' && from) {
      const stops = [...shown.gui.querySelectorAll<HTMLElement>('input,button,select,textarea,a[href],[tabindex]')].filter((x) => x.tabIndex >= 0 && !x.matches(':disabled'));
      const to = e.shiftKey ? stops.at(-1) : stops[0];
      if (to) { e.preventDefault(); e.stopPropagation(); this.within = true; to.focus(); return; }
    }
    if (!inside) { this.within = false; this.hide(); }
  };

  // ── fingers ──────────────────────────────────────────────────────────────────────────────────

  private echoes(el: HTMLElement): boolean { return Date.now() - this.touched.at < ECHO && el.contains(this.touched.el); }
  /** A finger that stays where it is shows one, and a touch elsewhere puts it away. */
  private touch = (e: TouchEvent): void => {
    const [target] = e.composedPath() as Element[];
    if (this.shown && !this.shown.gui.contains(target)) this.hide(true);
    if (this.grid.options.suppressTouch || this.byFocus) return;
    const at = this.find(target);
    clearTimeout(this.touched.timer);
    if (!at || e.touches.length !== 1) return;
    const { clientX: x, clientY: y } = e.touches[0];
    this.touched = { at: Date.now(), el: target, x, y, timer: window.setTimeout(() => { this.hide(true); this.begin(at.el, at.ask, { clientX: x, clientY: y } as MouseEvent, 0, true); }, HOLD) };
    const stop = (m: TouchEvent) => {
      const t = m.touches[0];
      if (m.type === 'touchmove' && t && Math.hypot(t.clientX - x, t.clientY - y) < WANDER) return;
      clearTimeout(this.touched.timer);
      this.touched.at = Date.now();
      for (const name of ['touchmove', 'touchend', 'touchcancel'] as const) this.doc.removeEventListener(name, stop, true);
    };
    for (const name of ['touchmove', 'touchend', 'touchcancel'] as const) this.doc.addEventListener(name, stop, { capture: true, passive: true });
  };

  // ── what ─────────────────────────────────────────────────────────────────────────────────────

  get cuts(): boolean { return this.grid.options.tooltipShowMode === 'whenTruncated'; }
  /** The browser's own instead of ours. */
  title(el: HTMLElement, ask: Ask): void {
    const value = ask()?.value;
    if (there(value) && value !== 0) el.title = String(value); else el.removeAttribute('title');
  }
  titleCell(r: Row<T>, c: Cell<T>): void { this.title(c.el, () => this.cell(r, c, true)); }
  titleRow(r: Row<T>): void {
    r.told = r.pos;
    if (r.wide) this.title(r.el, () => this.wide(r)); else r.el.removeAttribute('title');
    for (const c of r.cells) this.titleCell(r, c);
  }
  titleHead(el: HTMLElement): void { const ask = this.header(el); if (ask) this.title(el, ask); }

  /** What one of those says may have changed. */
  renew(el: HTMLElement): void {
    const other = this.others.get(el);
    if (other && this.browser) this.title(el, other.ask); else this.stale(el);
  }
  /** Something in a list, which says all of its text where that does not fit in there. */
  item(el: HTMLElement, text: HTMLElement, says: () => string, location: string): void {
    this.attach(el, () => ({ value: says(), location, shows: () => text.clientWidth < text.scrollWidth }));
  }
  /** What says of a column or a group what its header does. `text` is the label that has to be cut off for that where only then something shows. */
  named(el: HTMLElement, of: () => Column<T> | ColumnGroup<T>, location: string, name: () => string, text?: HTMLElement): void {
    this.attach(el, () => this.about(of(), location, () => !text || !this.cuts || cut(text), name()));
  }

  private header(el: HTMLElement): Ask | null {
    const head = this.view.heads.find((h) => h.el === el);
    if (!head) return null;
    const { column } = head;
    return () => this.about(column ?? head.group!.group, column ? 'header' : 'headerGroup', () => !this.cuts || cut(el.querySelector(column ? '.ag-header-cell-text' : '.ag-header-group-text')));
  }
  private about(column: Column<T> | ColumnGroup<T>, location: string, shows: () => boolean, name = 'colDef' in column ? column.title() : column.nameAt('header')): Tip {
    const { api, options: { context } } = this.grid;
    const single = 'colDef' in column;
    const colDef: ColDef<T> | ColGroupDef<T> = single ? column.colDef : column.def;
    const params: any = { location, colDef, column, value: name, valueFormatted: name, api, context };
    const { headerTooltip: d } = colDef;
    const getter = (colDef as ColDef<T>).headerTooltipValueGetter;
    const value = getter && (d === undefined || typeof d === 'string') ? getter(params) ?? told(d, params) : told(d, params);
    return { value, location, def: d === false ? null : colDef, about: { column, colDef, valueFormatted: name }, shows };
  }

  /** What makes a value invalid, which its cell says once the editor is gone. */
  errors(node: RowNode<T>, col: Column<T>): string | undefined {
    const all = this.view.editing.wrongs(node, col);
    return all.length > 0 ? all.join(this.grid.say('tooltipValidationErrorSeparator', '. ')) : undefined;
  }

  /** `always` also while an editor is open there, which has a tooltip of its own. */
  private cell(r: Row<T>, c: Cell<T>, always = false): Tip | null {
    const { node } = r;
    if (!node || (c.edit !== null && !always)) return null;
    const { col: column } = c;
    // where one column has the groups of several, each goes by its own
    const d = (node.group && column.colDef.showRowGroup === true && this.grid.autoColumns.includes(column) ? node.rowGroupColumn?.colDef : undefined) ?? column.colDef;
    const about = { column, colDef: column.colDef, rowIndex: r.pos, node, data: node.data as T, valueFormatted: this.view.saidOf(node, column, c.value) };
    const wrong = c.edit === null ? this.errors(node, column) : undefined;
    if (wrong !== undefined) return { value: wrong, location: 'cellEditor', def: d, about };
    const shows = () => !this.cuts || this.cutOff(c);
    if (c.tip != null) return { value: c.tip.value, location: 'cell', def: d, about, shows: c.tip.shows ?? shows };
    if (!has(d)) return null;
    const { api, options: { context } } = this.grid;
    return { value: this.valueOf(d, { location: 'cell', ...about, value: c.value, api, context }, () => this.byField(d.tooltipField!, column, node), d !== column.colDef), location: 'cell', def: d.tooltip === false ? null : d, about, shows };
  }
  private cutOff(c: Cell<T>): boolean {
    const { el, col } = c;
    if (col.renderer === undefined && !col.colDef.cellRendererSelector && !col.auto) return cut(el.children.length === 0 ? el : el.querySelector('.ag-cell-value'));
    if (col.showsGroups || col.renderer === 'agGroupCellRenderer') return cut(el.querySelector('.ag-group-value') ?? el.querySelector('.ag-cell-value') ?? el);
    return c.text === null || cut(el.children.length === 0 ? el : el.querySelector('.ag-cell-value'));
  }

  /** A row across all columns, which goes by the column that its group is of. */
  private wide(r: Row<T>): Tip | null {
    const { node, wide } = r;
    if (!node || !wide) return null;
    const group = node.group && !node.footer && this.grid.groupRows;
    const column = (group && node.rowGroupColumn) || undefined;
    const d: ColDef<T> | undefined = group ? column?.colDef ?? this.grid.options.autoGroupColumnDef : undefined;
    const about: any = { colDef: d, column, rowIndex: r.pos, node, data: node.data as T };
    if (wide.tip != null) return { value: wide.tip.value, location: 'fullWidthRow', def: d, about, shows: wide.tip.shows };
    if (!d || d.tooltip === false || !(has(d) || d.tooltipComponent || d.tooltipComponentSelector)) return null;
    const value = node.groupValue ?? null;
    about.valueFormatted = column && value != null ? column.formatted(value, node) : null;
    const { api, options: { context } } = this.grid;
    const params = { location: 'fullWidthRow', ...about, value, api, context };
    return { value: has(d) ? this.valueOf(d, params, () => (d.tooltipField ? { value: node.data == null ? value : this.read(node.data, d.tooltipField) } : null), true) : value, location: 'fullWidthRow', def: d, about };
  }

  private valueOf(d: ColDef<T>, params: any, field: () => { value: any } | null, getterFirst: boolean): any {
    if (d.tooltip !== undefined) return told(d.tooltip, params);
    if (getterFirst && d.tooltipValueGetter) return d.tooltipValueGetter(params);
    const found = there(d.tooltipField) ? field() : null;
    return found ? found.value : d.tooltipValueGetter?.(params);
  }
  private read(data: any, field: string): any {
    return field.includes('.') && !this.grid.options.suppressFieldDotNotation ? field.split('.').reduce((x, k) => x?.[k], data) : data[field];
  }
  private byField(field: string, column: Column<T>, node: RowNode<T>): { value: any } | null {
    // a group shows its total
    if (node.group && (!node.data || node.aggData?.[column.colId] !== undefined)) return { value: column.value(node) };
    if (node.data == null) return null;
    const other = this.grid.column(field);
    if (other && this.view.editing.waits(node, other)) return { value: this.view.editing.shown(node, other) };
    return { value: this.read(node.data, field) };
  }
}
