import { div } from './view';

export interface LinesLook<I> {
  /** What the classes of its elements are called after. */
  name: string;
  role: string;
  height: number;
  /** An element for a line. What is in it is up to `dress`, which is called each time it may have changed. */
  make: (item: () => I) => HTMLElement;
  dress: (el: HTMLElement, item: I) => void;
  /** A key on a line, besides those that go through them. False if it does nothing. */
  key: (e: KeyboardEvent, item: I) => boolean;
}

/** A long list of which only the lines in sight are there. */
export class Lines<I extends { id: string }> {
  readonly el: HTMLElement;
  readonly port: HTMLElement;
  readonly box: HTMLElement;
  items: I[] = [];
  private lines = new Map<string, HTMLElement>();
  private sizes: ResizeObserver;

  constructor(private look: LinesLook<I>) {
    const { name, role } = look;
    this.el = div(`ag-${name}-list`, 'presentation');
    this.port = div(`ag-virtual-list-viewport ag-${name}-virtual-list-viewport`, 'presentation');
    this.port.tabIndex = -1;
    this.box = div(`ag-virtual-list-container ag-${name}-virtual-list-container`, role);
    this.port.append(this.box);
    // one stop for Tab on each side, which leads to the nearest line
    const guards = [0, 1].map((i) => {
      const g = div('ag-tab-guard');
      g.tabIndex = 0;
      g.addEventListener('focus', () => this.focus(i === 0 ? 0 : this.items.length - 1));
      return g;
    });
    const stops = (on: boolean) => guards.forEach((g) => { g.tabIndex = on ? 0 : -1; });
    this.box.addEventListener('focusin', () => stops(false));
    this.box.addEventListener('focusout', () => stops(true));
    this.box.addEventListener('keydown', (e) => this.key(e));
    this.port.addEventListener('scroll', () => this.paint());
    this.el.append(guards[0], this.port, guards[1]);
    this.sizes = new ResizeObserver(() => this.paint());
    this.sizes.observe(this.port);
  }

  set(items: I[]): void { this.items = items; this.paint(); }

  paint(): void {
    const { port, items, lines, box, look: { height, make, dress, name, role } } = this;
    const { activeElement } = box.getRootNode() as Document | ShadowRoot;
    box.style.height = `${items.length * height}px`;
    const first = Math.max(0, Math.floor(port.scrollTop / height) - 5);
    const last = first + Math.ceil((port.clientHeight || 10 * height) / height) + 10;
    const old = new Set(lines.keys());
    let before: Element | null = null;
    items.forEach((item, i) => {
      let el = lines.get(item.id);
      // the one with the focus stays, or the keys would have nowhere to go
      if ((i < first || i > last) && !(el && el === activeElement)) return;
      old.delete(item.id);
      if (!el) {
        el = div(`ag-virtual-list-item ag-${name}-virtual-list-item`, role === 'tree' ? 'treeitem' : 'option');
        el.tabIndex = -1;
        el.append(make(() => this.items.find((x) => x.id === item.id) ?? item));
        lines.set(item.id, el);
      }
      if (before ? before.nextSibling !== el : box.firstChild !== el) box.insertBefore(el, before ? before.nextSibling : box.firstChild);
      before = el;
      Object.assign(el.style, { height: `${height}px`, top: `${i * height}px` });
      el.setAttribute('aria-setsize', String(items.length));
      el.setAttribute('aria-posinset', String(i + 1));
      dress(el, item);
    });
    for (const id of old) { lines.get(id)!.remove(); lines.delete(id); }
  }

  /** The line at a height on the screen, and how far down in it that is, from 0 to 1. */
  at(y: number): { i: number; part: number } | null {
    const { height } = this.look;
    const down = (y - this.box.getBoundingClientRect().top) / height;
    const i = Math.floor(down);
    return i >= 0 && i < this.items.length ? { i, part: down - i } : null;
  }

  focus(i: number): void {
    const { port, items, look: { height } } = this;
    const item = items[Math.max(0, Math.min(i, items.length - 1))];
    if (!item) return;
    const top = items.indexOf(item) * height;
    if (top < port.scrollTop) port.scrollTop = top;
    else if (top + height > port.scrollTop + port.clientHeight) port.scrollTop = top + height - port.clientHeight;
    this.paint();
    this.lines.get(item.id)?.focus({ preventScroll: true });
  }

  private key(e: KeyboardEvent): void {
    const { items, lines, port, look } = this;
    const i = items.findIndex((x) => lines.get(x.id)?.contains(e.target as Node));
    if (i < 0) return;
    const page = Math.max(1, Math.floor(port.clientHeight / look.height) - 1);
    const to: Record<string, number> = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1, PageDown: i + page, PageUp: i - page };
    if (e.key in to) this.focus(to[e.key]);
    else if (!look.key(e, items[i])) return;
    e.preventDefault();
    e.stopPropagation();
  }

  destroy(): void { this.sizes.disconnect(); }
}
