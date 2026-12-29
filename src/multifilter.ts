import type { Floating, Slot } from './filtering';
import { display, icon, newId } from './inputs';
import type { RowNode } from './node';
import type { ColumnFilterModel, MultiFilterDef, MultiFilterModel } from './types';
import { div } from './view';

/** How long the mouse rests on a line before what is behind it shows. */
const OPENS = 300;
/** And how long it may take to get there past other lines. */
const CLOSES = 60;
const TITLES: Record<string, string> = { text: 'Text Filter', number: 'Number Filter', date: 'Date Filter', set: 'Set Filter' };
/** What there is when the page does not say. */
const USUAL: MultiFilterDef[] = [{ filter: 'agTextColumnFilter' }, { filter: 'agSetColumnFilter' }];

export const isMulti = (m: ColumnFilterModel | null | undefined): m is MultiFilterModel => !!m && 'filterModels' in m;

/** One of the filters as it is shown: all of it, or a line to press for it. */
interface Look { el: HTMLElement; show(container: string, focus: boolean): void; hide(): void }

/** The filters in a column's filter, all of which a row has to pass. */
export class Multi<T = any> {
  readonly parts: Slot<T>[];
  /** Those that filter, by when they last changed. */
  private order: number[] = [];
  private el: HTMLElement | null = null;
  private looks: Look[] = [];
  /** The accordions that are open. */
  private open = new Set<Slot<T>>();
  private container: string | null = null;

  constructor(private slot: Slot<T>, make: (def: MultiFilterDef, at: number) => Slot<T>) { this.parts = this.defs.map(make); }

  private get defs(): MultiFilterDef[] { const { filters } = this.slot.params; return filters?.length > 0 ? filters : USUAL; }
  get active(): boolean { return this.parts.some((p) => p.active); }
  /** The one that filters and changed last. */
  get last(): number | null { return this.order.findLast((i) => this.parts[i].active) ?? null; }

  // ── models ───────────────────────────────────────────────────────────────────────────────────

  accept(m: ColumnFilterModel): ColumnFilterModel | null {
    if (!isMulti(m) || !Array.isArray(m.filterModels)) return null;
    const { filterModels: given } = m;
    const next = this.parts.map((p, i) => (given[i] == null ? null : p.comp ? given[i] : p.handler.accept(given[i])));
    if (next.every((x) => x === null)) return null;
    return next.length === given.length && next.every((x, i) => x === given[i]) ? m : { filterType: 'multi', filterModels: next };
  }
  /** Sets all of them from the code, and gives what they made of it. */
  take(model: ColumnFilterModel | null): ColumnFilterModel | null {
    const all = model && this.accept(model) as MultiFilterModel | null;
    const next = this.parts.map((p, i) => {
      const own = all?.filterModels![i] ?? null;
      if (!p.comp) return own;
      p.comp.setModel?.(own);
      return p.comp.getModel?.() ?? null;
    });
    this.order = next.flatMap((m, i) => (m === null ? [] : [i]));
    return this.whole(next);
  }
  /** One of them has another model. */
  with(part: Slot<T>, model: ColumnFilterModel | null): ColumnFilterModel | null {
    const at = this.parts.indexOf(part);
    this.order = this.order.filter((i) => i !== at);
    if (model !== null || (part.comp && part.active)) this.order.push(at);
    return this.whole(this.parts.map((p) => (p === part ? model : p.model)));
  }
  private whole(models: (ColumnFilterModel | null)[]): MultiFilterModel | null { return models.every((m) => m === null) ? null : { filterType: 'multi', filterModels: models }; }

  /** Whether a row passes them, or all but one. */
  test(but?: Slot<T>): (node: RowNode<T>) => boolean {
    const on = this.parts.filter((p) => p !== but && p.active).map((p) => ({ p, test: p.handler.test(p.model!) }));
    return (node) => on.every(({ p, test }) => test(p.value(node), node));
  }
  text(m: ColumnFilterModel | null): string {
    const at = this.last ?? 0;
    const own = isMulti(m) ? m.filterModels?.[at] ?? null : null;
    return own === null ? '' : this.parts[at].handler.text(own);
  }
  get entered(): MultiFilterModel | null { return this.whole(this.parts.map((p) => (p.comp ? p.model : p.instance.getModelFromUi()))); }

  /** The definition may be another one. False if there are other filters now. */
  refresh(kinds: (def: MultiFilterDef) => { kind: string; Own: any }): boolean {
    const { defs, parts } = this;
    if (defs.length !== parts.length || defs.some((d, i) => { const want = kinds(d); return want.kind !== parts[i].kind || want.Own !== parts[i].Own; })) return false;
    const looks = parts.some((p, i) => p.def.display !== defs[i].display || p.def.title !== defs[i].title);
    const kept = parts.map((p, i) => { p.nested = defs[i]; return p.refresh(); });
    if (kept.includes(false)) return false;
    if (looks && this.el) {
      const { el, container } = this;
      if (container !== null) this.looks.forEach((l) => l.hide());
      this.el = null;
      el.replaceWith(this.gui);
      if (container !== null) this.looks.forEach((l) => l.show(container, false));
    }
    return true;
  }
  destroy(): void { for (const p of this.parts) p.destroy(); }

  // ── on display ───────────────────────────────────────────────────────────────────────────────

  get gui(): HTMLElement {
    if (this.el) return this.el;
    const el = this.el = div('ag-multi-filter ag-menu-list-compact ag-focus-managed');
    this.looks = this.parts.map((p) => (p.def.display === 'accordion' ? this.accordion(p) : p.def.display === 'subMenu' ? this.line(p) : { el: p.gui, show: (c, focus) => p.attached(c, focus), hide: () => p.detached() }));
    this.looks.forEach((l, i) => { if (i > 0) el.append(div('ag-filter-separator')); el.append(l.el); });
    return el;
  }
  attached(container: string, focus: boolean): void {
    this.container = container;
    this.looks.forEach((l, i) => l.show(container, focus && i === 0));
  }
  detached(): void { this.container = null; for (const l of this.looks) l.hide(); }

  private title(p: Slot<T>): string { return p.def.title ?? (TITLES[p.kind] ? p.say(`${p.kind}Filter`, TITLES[p.kind]) : 'Filter'); }

  /** A bar that folds and unfolds the filter. */
  private accordion(p: Slot<T>): Look {
    const name = 'ag-multi-filter-group';
    const el = div(`ag-group ${name} ag-group-item-alignment-center`, 'presentation');
    const bar = div(`ag-group-title-bar ${name}-title-bar ag-unselectable`, 'button');
    const sign = (which: string) => {
      const span = document.createElement('span');
      span.className = `ag-group-title-bar-icon ${name}-title-bar-icon`;
      span.setAttribute('role', 'presentation');
      span.append(icon(which));
      return span;
    };
    const signs = [sign('tree-open'), sign('tree-closed')];
    const title = document.createElement('span');
    title.className = `ag-group-title ${name}-title`;
    title.textContent = this.title(p);
    bar.append(...signs, title);
    bar.tabIndex = 0;
    const box = div(`ag-group-container ag-group-container-vertical ${name}-container`);
    box.id = newId();
    bar.setAttribute('aria-controls', box.id);
    p.gui.classList.add('ag-group-item', `${name}-item`);
    box.append(p.gui);
    el.append(bar, box);
    const draw = () => {
      const on = this.open.has(p);
      bar.setAttribute('aria-expanded', String(on));
      display(signs[0], on);
      display(signs[1], !on);
      display(box, on);
    };
    const turn = (on: boolean) => {
      if (this.open.has(p) === on) return;
      if (on) this.open.add(p); else this.open.delete(p);
      draw();
      if (on) p.attached(this.container ?? 'columnFilter', false);
    };
    bar.addEventListener('click', () => turn(!this.open.has(p)));
    bar.addEventListener('keydown', (e) => {
      const { key } = e;
      if (key === 'Enter' || key === ' ') turn(!this.open.has(p));
      else if (key === 'ArrowRight' || key === 'ArrowLeft') turn(key === 'ArrowRight');
      else return;
      e.preventDefault();
    });
    draw();
    return { el, show: (c, focus) => { if (this.open.has(p)) p.attached(c, false); if (focus) bar.focus({ preventScroll: true }); }, hide: () => p.detached() };
  }

  /** A line with the filter next to it, once it is pressed. */
  private line(p: Slot<T>): Look {
    const el = div('ag-compact-menu-option ag-multi-filter-menu-item', 'menuitem');
    const part = (name: string, what: Node | string) => {
      const span = document.createElement('span');
      span.className = `ag-compact-menu-option-part ag-compact-menu-option-${name}`;
      span.append(what);
      el.append(span);
    };
    part('text', this.title(p));
    part('popup-pointer', icon('small-right'));
    el.tabIndex = 0;
    el.setAttribute('aria-haspopup', 'dialog');
    el.setAttribute('aria-expanded', 'false');
    let shut: (() => void) | null = null;
    let next: HTMLElement | null = null;
    let timer = 0;
    const lit = (on: boolean) => { el.classList.toggle('ag-compact-menu-option-active', on); };
    const open = (into: boolean) => {
      clearTimeout(timer);
      if (shut === null) {
        const box = next = div('ag-menu', 'presentation');
        box.setAttribute('aria-label', p.say('ariaLabelSubMenu', 'SubMenu'));
        box.addEventListener('mouseenter', () => clearTimeout(timer));
        if (!p.comp) p.gui.setAttribute('role', 'dialog');
        box.append(p.gui);
        el.setAttribute('aria-expanded', 'true');
        shut = p.popups.add({
          el: box, anchor: el, place: 'beside', modal: true, toggles: true, type: 'subMenu', about: { column: p.col, node: null },
          closed: (e) => {
            shut = null;
            el.setAttribute('aria-expanded', 'false');
            p.detached();
            if (e instanceof KeyboardEvent) el.focus({ preventScroll: true });
          },
        });
        p.attached(this.container ?? 'columnFilter', false);
      }
      if (into) p.attached(this.container ?? 'columnFilter', true);
    };
    el.addEventListener('focus', () => lit(true));
    el.addEventListener('blur', () => { if (shut === null) lit(false); });
    el.addEventListener('mouseenter', () => { lit(true); timer = setTimeout(() => open(true), OPENS) as unknown as number; });
    // off to anywhere but what it opened
    el.addEventListener('mouseleave', (e) => { clearTimeout(timer); if (!next?.contains(e.relatedTarget as Node | null)) timer = setTimeout(() => { shut?.(); if (!el.matches(':focus')) lit(false); }, shut ? CLOSES : 0) as unknown as number; });
    el.addEventListener('click', () => open(true));
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      open(true);
    });
    return { el, show: (_, focus) => { if (focus) el.focus({ preventScroll: true }); }, hide: () => { clearTimeout(timer); shut?.(); lit(false); } };
  }
}

/** The floating filter of the one that filters and changed last. */
export class MultiFloating implements Floating {
  readonly el = div('ag-multi-floating-filter ag-floating-filter-input');
  private all: Floating[];

  constructor(private slot: Slot, make: (part: Slot) => Floating) {
    this.all = slot.multi!.parts.map(make);
    this.el.append(...this.all.map((f) => f.el));
    this.choose();
  }
  private choose(): void { const at = this.slot.multi!.last ?? 0; this.all.forEach((f, i) => display(f.el, i === at)); }
  follow(_: ColumnFilterModel | null, change: any): void {
    this.choose();
    // only the one that was typed in knows already
    this.slot.multi!.parts.forEach((p, i) => this.all[i].follow(p.model, change?.afterFloatingFilter && this.slot.moving !== p ? { ...change, afterFloatingFilter: false } : change));
  }
  destroy(): void { for (const f of this.all) f.destroy?.(); }
}
