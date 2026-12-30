/** Dragging with the pointer, and the places on the page that something can be dropped on. */
import { make } from './layer';
import { applyTheme, type Theme } from './theme';

export interface Pull {
  /** What goes along with the pointer. */
  ghost?: string;
  theme?: Theme;
  /** Called once it has gone far enough to be one. */
  start?(): void;
  move(e: PointerEvent): void;
  /** With null, when it was given up. */
  end(e: PointerEvent | null): void;
}
/** Follows the pointer from a press on. A press without going anywhere is no drag. */
export function pull(e: PointerEvent, p: Pull, far = 4): void {
  if (e.button !== 0) return;
  let on = false, ghost: HTMLElement | null = null;
  const go = (m: PointerEvent) => {
    if (m.pointerId !== e.pointerId) return;
    if (!on) {
      if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < far) return;
      on = true;
      p.start?.();
      if (p.ghost !== undefined) { ghost = make('gn-ghost'); ghost.textContent = p.ghost; if (p.theme) applyTheme(ghost, p.theme); document.body.append(ghost); }
    }
    if (ghost) { ghost.style.left = `${m.clientX + 12}px`; ghost.style.top = `${m.clientY + 10}px`; }
    p.move(m);
  };
  const stop = (m: PointerEvent | null) => {
    if (m !== null && m.pointerId !== e.pointerId) return;
    window.removeEventListener('pointermove', go);
    window.removeEventListener('pointerup', stop);
    window.removeEventListener('pointercancel', lost);
    window.removeEventListener('keydown', key, true);
    ghost?.remove();
    if (on) p.end(m);
  };
  const lost = () => stop(null), key = (k: KeyboardEvent) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); stop(null); } };
  window.addEventListener('pointermove', go);
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', lost);
  window.addEventListener('keydown', key, true);
}

/** Takes columns that are dropped on it. */
export interface Zone { el: HTMLElement; over(column: number, x: number, y: number): boolean; out(): void; drop(column: number, x: number, y: number): void }
export class Zones {
  private readonly all: Zone[] = [];
  add(zone: Zone): void { this.all.push(zone); }
  remove(el: HTMLElement): void { const i = this.all.findIndex((z) => z.el === el); if (i >= 0) this.all.splice(i, 1); }
  /** Drags a column from wherever it is shown. */
  carry(e: PointerEvent, column: number, title: string, theme: Theme, start?: () => void): void {
    let at: Zone | null = null;
    pull(e, {
      ghost: title, theme, start,
      move: (m) => {
        const hit = this.all.find((z) => { const r = z.el.getBoundingClientRect(); return m.clientX >= r.left && m.clientX < r.right && m.clientY >= r.top && m.clientY < r.bottom; }) ?? null;
        if (at !== null && at !== hit) at.out();
        at = hit !== null && hit.over(column, m.clientX, m.clientY) ? hit : null;
      },
      end: (m) => { at?.out(); if (m !== null) at?.drop(column, m.clientX, m.clientY); },
    });
  }
}
