import type { Tooltips } from './tooltip';
import type { Column } from './columns';
import type { RowNode } from './node';
import { div } from './view';

/** What a popup is for, which the page may want to know to change it. */
interface Told { type: string; column?: Column<any> | null; rowNode?: RowNode<any> | null; ePopup: HTMLElement; eventSource: HTMLElement | null; mouseEvent: MouseEvent | null }

export interface PopupOptions {
  el: HTMLElement;
  /** What it belongs to, where it is placed. `under` goes above when there is more room there, `beside` to the left. */
  anchor: HTMLElement;
  place: 'over' | 'under' | 'beside' | 'at';
  /** Where in its anchor it is, for one that is `at` a point. */
  at?: () => { x: number; y: number };
  gap?: number;
  /** How far to the right of the anchor it goes. */
  nudge?: number;
  /** A press of the mouse elsewhere closes it, unless it is on the anchor and that sees to it itself. */
  modal?: boolean;
  toggles?: boolean;
  /** It goes when the rows are scrolled, rather than along with them. */
  still?: boolean;
  type?: string;
  about?: { column: Column<any> | null; node: RowNode<any> | null };
  event?: MouseEvent;
  /** Someone pressed Escape or the mouse elsewhere, or it was closed from the code, which has no event. */
  closed: (e: Event | null) => void;
}
interface Popup extends PopupOptions { box: HTMLElement }

/** Keeps the Tab key going round in something. `edge` is for when there is nothing in it to go to. */
export function cycle(el: HTMLElement, e: KeyboardEvent, edge: (back: boolean) => void = () => {}): void {
  if (e.key !== 'Tab') return;
  const stops = [...el.querySelectorAll<HTMLElement>('input,button,select,textarea,a[href],[tabindex]')].filter((x) => x.tabIndex >= 0 && !x.matches(':disabled') && x.getClientRects().length > 0);
  // what is off can be come by, but not gone to
  const on = stops.filter((x) => !x.closest('.ag-disabled'));
  if (on.length === 0) { e.preventDefault(); edge(e.shiftKey); return; }
  const { activeElement } = el.getRootNode() as Document;
  const ahead = e.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
  const after = (x: HTMLElement) => (activeElement!.compareDocumentPosition(x) & ahead) > 0;
  // from a form that cannot be changed as a whole, past all that is off in it
  const past = activeElement!.matches('.ag-filter-body-wrapper') ? (e.shiftKey ? on.filter(after).pop() : on.find(after)) : undefined;
  if (!past && stops.some(after)) return;
  e.preventDefault();
  (past ?? on[e.shiftKey ? on.length - 1 : 0]).focus();
}

/** What floats over the grid. It is next to the grid rather than in it, where it would be cut off. */
export class Popups {
  private open: Popup[] = [];
  /** The tooltips of the grid, for what is in here too. */
  tips: Tooltips<any> | null = null;

  constructor(private root: HTMLElement, private told: (what: Told) => void = () => {}) {}

  /** Shows it and returns what closes it again. */
  add(options: PopupOptions): () => void {
    const box = div('ag-popup gridstart-popup');
    box.classList.add(...[...this.root.classList].filter((c) => c.startsWith('gridstart-theme-')));
    const p: Popup = { ...options, box };
    p.el.classList.add('ag-popup-child');
    box.append(p.el);
    if (p.type !== 'tooltip') this.tips?.listen(box);
    this.root.parentElement!.append(box);
    if (this.open.length === 0) this.listen(true);
    this.open.push(p);
    this.place(p);
    this.tell(p);
    return () => this.close(p, null);
  }
  private tell({ type, about, event, el, anchor }: Popup): void {
    if (type) this.told({ type, column: about?.column, rowNode: about?.node, ePopup: el, eventSource: event ? null : anchor, mouseEvent: event ?? null });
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
    if (p) { p.anchor = anchor; this.place(p); if (p.type === 'tooltip') this.tell(p); }
  }

  has(el: Node | null): boolean { return el !== null && this.open.some((p) => p.el.contains(el)); }

  /** The grid was scrolled: menus and what belongs to a header go along. */
  follow(): void { for (const p of this.open) if (p.at || p.place === 'beside' || p.anchor.closest('.ag-header')) this.place(p); }

  destroy(): void { for (const p of this.open.slice().reverse()) this.close(p, null); }

  private place({ el, anchor, place, at: point, gap = 0, nudge = 0 }: Popup): void {
    // what it belongs to is out of view for now
    if (!anchor.isConnected && el.style.left !== '') return;
    const { style } = el;
    Object.assign(style, { position: 'absolute', left: '0px', top: '0px' });
    const at = anchor.getBoundingClientRect();
    const own = el.getBoundingClientRect();
    const grid = this.root.getBoundingClientRect();
    // over the grid as far as it fits in there
    const within = (v: number, start: number, room: number, size: number) => start + Math.max(0, Math.min(v - start, room - Math.ceil(size)));
    let left = at.left + nudge;
    let top = at.top;
    if (point) { const p = point(); left = grid.left + p.x; top = grid.top + p.y; }
    if (place === 'beside') left = at.right - 2 + own.width > grid.right ? at.left - own.width : at.right - 2;
    const x = within(left, grid.left + this.root.clientLeft, this.root.clientWidth, own.width);
    if (place === 'under') {
      const below = grid.bottom - at.bottom;
      const above = at.top - grid.top;
      const needs = own.height + gap;
      top = below <= needs && (above > needs || above > below) ? at.top - gap - own.height : at.bottom + gap;
    }
    const y = within(top, grid.top + this.root.clientTop, this.root.clientHeight, own.height);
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
