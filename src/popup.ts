import { div } from './view';

export interface PopupOptions {
  el: HTMLElement;
  /** What it belongs to, where it is placed. `under` goes above when there is more room there. */
  anchor: HTMLElement;
  place: 'over' | 'under';
  gap?: number;
  /** How far to the right of the anchor it goes. */
  nudge?: number;
  /** A press of the mouse elsewhere closes it, unless it is on the anchor and that sees to it itself. */
  modal?: boolean;
  toggles?: boolean;
  /** It goes when the rows are scrolled, rather than along with them. */
  still?: boolean;
  /** Someone pressed Escape or the mouse elsewhere, or it was closed from the code, which has no event. */
  closed: (e: Event | null) => void;
}
interface Popup extends PopupOptions { box: HTMLElement }

/** What floats over the grid. It is next to the grid rather than in it, where it would be cut off. */
export class Popups {
  private open: Popup[] = [];

  constructor(private root: HTMLElement) {}

  /** Shows it and returns what closes it again. */
  add(options: PopupOptions): () => void {
    const box = div('ag-popup gridstart-popup');
    const p: Popup = { ...options, box };
    p.el.classList.add('ag-popup-child');
    box.append(p.el);
    this.root.parentElement!.append(box);
    if (this.open.length === 0) this.listen(true);
    this.open.push(p);
    this.place(p);
    return () => this.close(p, null);
  }

  private close(p: Popup, e: Event | null): void {
    const at = this.open.indexOf(p);
    if (at < 0) return;
    // those opened from it go with it
    for (const above of this.open.slice(at + 1).reverse()) if (p.el.contains(above.anchor)) this.close(above, null);
    this.open.splice(this.open.indexOf(p), 1);
    if (this.open.length === 0) this.listen(false);
    p.closed(e);
    p.box.remove();
  }

  /** What it belongs to was drawn anew. */
  move(el: HTMLElement, anchor: HTMLElement): void {
    const p = this.open.find((o) => o.el === el);
    if (p) { p.anchor = anchor; this.place(p); }
  }

  has(el: Node | null): boolean { return el !== null && this.open.some((p) => p.el.contains(el)); }

  /** Puts them where they belong again after something moved. */
  follow(): void { for (const p of this.open) this.place(p); }

  destroy(): void { for (const p of this.open.slice().reverse()) this.close(p, null); }

  private place({ el, anchor, place, gap = 0, nudge = 0 }: Popup): void {
    // what it belongs to is out of view for now
    if (!anchor.isConnected && el.style.left !== '') return;
    const { style } = el;
    Object.assign(style, { position: 'absolute', left: '0px', top: '0px' });
    const at = anchor.getBoundingClientRect();
    const own = el.getBoundingClientRect();
    const grid = this.root.getBoundingClientRect();
    // over the grid as far as it fits in there
    const within = (v: number, start: number, room: number, size: number) => start + Math.max(0, Math.min(v - start, room - Math.ceil(size)));
    const x = within(at.left + nudge, grid.left, this.root.clientWidth, own.width);
    let top = at.top;
    if (place === 'under') {
      const below = grid.bottom - at.bottom;
      const above = at.top - grid.top;
      const needs = own.height + gap;
      top = below <= needs && (above > needs || above > below) ? at.top - gap - own.height : at.bottom + gap;
    }
    const y = within(top, grid.top, this.root.clientHeight, own.height);
    // from wherever its nearest positioned ancestor puts it
    style.left = `${x - own.left}px`;
    style.top = `${y - own.top}px`;
  }

  private scrolled = (e: Event): void => { for (const p of this.open.slice().reverse()) if (p.still && !p.el.contains(e.target as Node)) this.close(p, null); };
  private listen(on: boolean): void {
    if (on) this.root.addEventListener('scroll', this.scrolled, true);
    else this.root.removeEventListener('scroll', this.scrolled, true);
    const doc = this.root.ownerDocument;
    if (on) { doc.addEventListener('mousedown', this.pressed); doc.addEventListener('keydown', this.key); }
    else { doc.removeEventListener('mousedown', this.pressed); doc.removeEventListener('keydown', this.key); }
  }
  private pressed = (e: MouseEvent): void => {
    const path = e.composedPath();
    const all = this.open.slice();
    // one that this press is in stays, and so do those it came from
    const inside = all.findLastIndex((p) => path.includes(p.el));
    for (const p of all.slice(inside + 1)) if (this.open.includes(p) && p.modal && !(p.toggles && path.includes(p.anchor))) this.close(p, e);
  };
  private key = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    const { activeElement } = this.root.getRootNode() as Document | ShadowRoot;
    const p = this.open.findLast(({ el }) => el.contains(activeElement));
    if (p) this.close(p, e);
  };
}
