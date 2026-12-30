/** Boxes that open over the page, and menus in them. */
import { make } from './layer';
import { applyTheme, type Theme } from './theme';

export interface Item { label: string; keys?: string; checked?: boolean; disabled?: boolean; items?: Entry[]; run?(): void }
export type Entry = Item | '-';
export type At = { x: number; y: number } | { under: Element } | { beside: Element };

interface Open { el: HTMLElement; level: number; back: Element | null; closed?(): void }
/** Those that are open in one grid. */
export class Popups {
  private open: Open[] = [];
  private readonly outside = (e: Event) => { const t = e.target as Node; if (this.open.length > 0 && !this.open.some((o) => o.el.contains(t))) this.close(); };
  constructor(private theme: () => Theme) {
    document.addEventListener('pointerdown', this.outside, true);
    window.addEventListener('blur', this.outside);
  }
  destroy(): void { this.close(); document.removeEventListener('pointerdown', this.outside, true); window.removeEventListener('blur', this.outside); }
  get any(): boolean { return this.open.length > 0; }

  show(el: HTMLElement, at: At, level = 0, closed?: () => void): void {
    this.close(level);
    el.classList.add('gn-popup');
    applyTheme(el, this.theme());
    const back = document.activeElement;
    document.body.append(el);
    this.open.push({ el, level, back, closed });
    const { width, height } = el.getBoundingClientRect(), w = document.documentElement.clientWidth, h = document.documentElement.clientHeight;
    const r = 'x' in at ? new DOMRect(at.x, at.y, 0, 0) : ('under' in at ? at.under : at.beside).getBoundingClientRect(), side = 'beside' in at;
    let x = side ? r.right : r.left, y = side ? r.top - 4 : r.bottom;
    if (x + width > w) x = side ? r.left - width : w - width;
    if (y + height > h) y = side || 'x' in at ? h - height : r.top - height > 0 ? r.top - height : h - height;
    el.style.left = `${Math.max(0, x)}px`;
    el.style.top = `${Math.max(0, y)}px`;
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(level); }
      else if (e.key === 'Tab') {
        const all = [...el.querySelectorAll<HTMLElement>('input,select,button:not([disabled]),[tabindex="0"]')], i = all.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        all[(i + (e.shiftKey ? all.length - 1 : 1)) % all.length]?.focus();
      }
    });
  }
  /** Closes those from some level on. The focus goes back where it was. */
  close(level = 0): void {
    for (const o of this.open.filter((x) => x.level >= level).reverse()) {
      this.open = this.open.filter((x) => x !== o);
      const had = o.el.contains(document.activeElement);
      o.el.remove();
      o.closed?.();
      if (had && o.back instanceof HTMLElement && o.back.isConnected) o.back.focus({ preventScroll: true });
    }
  }

  menu(entries: Entry[], at: At, level = 0): void {
    const el = make('');
    el.setAttribute('role', 'menu');
    // no line at either end, nor two in a row
    const list = entries.filter((x, i) => x !== '-' || (i > 0 && entries[i - 1] !== '-' && entries.slice(i).some((y) => y !== '-')));
    for (const entry of list) {
      if (entry === '-') { el.append(document.createElement('hr')); continue; }
      const b = make('gn-item', 'button') as HTMLButtonElement, mark = document.createElement('i'), { items } = entry;
      b.type = 'button';
      b.setAttribute('role', entry.checked === undefined ? 'menuitem' : 'menuitemcheckbox');
      if (entry.checked !== undefined) b.setAttribute('aria-checked', String(entry.checked));
      if (items) b.setAttribute('aria-haspopup', 'menu');
      b.disabled = entry.disabled ?? false;
      mark.textContent = entry.checked ? '✓' : '';
      b.append(mark, entry.label);
      if (entry.keys || items) b.append(Object.assign(document.createElement('small'), { textContent: items ? '▸' : entry.keys }));
      const into = (focus: boolean) => { this.menu(items!, { beside: b }, level + 1); if (!focus) b.focus(); };
      b.addEventListener('click', () => { if (items) into(true); else { this.close(); entry.run?.(); } });
      b.addEventListener('pointerenter', () => { b.focus(); if (items) into(false); else this.close(level + 1); });
      b.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' && items) { e.preventDefault(); e.stopPropagation(); into(true); } });
      el.append(b);
    }
    el.addEventListener('keydown', (e) => {
      const all = [...el.querySelectorAll<HTMLButtonElement>('button:not([disabled])')], i = all.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowDown') all[(i + 1) % all.length]?.focus();
      else if (e.key === 'ArrowUp') all[(i + all.length - 1) % all.length]?.focus();
      else if (e.key === 'Home') all[0]?.focus();
      else if (e.key === 'End') all.at(-1)?.focus();
      else if (e.key === 'ArrowLeft' && level > 0) this.close(level);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    this.show(el, at, level);
    el.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
  }
}
