import type { Cell } from './view';
import type { ICellRendererParams } from './types';

type Kind = 'data-changed' | 'highlight';
interface Lit { until: number; fade: number; fading: boolean }
/** Whatever is due within this many ms is done with the rest, to wake up less often. */
const SOON = 15;

/** Cells that light up for a moment and fade: those that changed, and those that were copied. */
export class Flash {
  private lit: Record<Kind, Map<Cell, Lit>> = { 'data-changed': new Map(), highlight: new Map() };
  private timer = 0;
  private due = Infinity;

  constructor(private readonly grid: { options: { cellFlashDuration?: number; cellFadeDuration?: number } }) {}

  light(c: Cell, kind: Kind, stay = this.grid.options.cellFlashDuration ?? 500, fade = this.grid.options.cellFadeDuration ?? 1000): void {
    const was = this.lit[kind].get(c), until = Date.now() + stay;
    this.lit[kind].set(c, { until, fade, fading: false });
    // a cell that is lit already only stays so for longer
    if (!was || was.fading) this.show(c, kind, true, 0);
    if (until + SOON < this.due) this.wake(until);
  }

  /** The cell is to show something else, which has not changed. */
  drop(c: Cell): void {
    for (const kind of ['data-changed', 'highlight'] as const) if (this.lit[kind].delete(c)) this.show(c, kind, false, 0);
  }
  /** Whether any cell is lit, so that there is something to drop. */
  get any(): boolean { return this.lit['data-changed'].size > 0 || this.lit.highlight.size > 0; }
  destroy(): void { clearTimeout(this.timer); for (const cells of Object.values(this.lit)) cells.clear(); }

  private show({ el }: Cell, kind: Kind, lit: boolean, fade: number): void {
    el.classList.toggle(`ag-cell-${kind}`, lit);
    el.classList.toggle(`ag-cell-${kind}-animation`, fade > 0);
    el.style.transition = fade > 0 ? `background-color ${fade}ms` : '';
  }
  private wake(at: number): void {
    clearTimeout(this.timer);
    this.due = at;
    this.timer = window.setTimeout(() => this.next(), Math.max(0, at - Date.now()));
  }
  private next(): void {
    const now = Date.now();
    let due = Infinity;
    for (const kind of ['data-changed', 'highlight'] as const)
      for (const [c, x] of this.lit[kind]) {
        if (x.until <= now + SOON) {
          if (x.fading || x.fade <= 0) { this.lit[kind].delete(c); this.show(c, kind, false, 0); continue; }
          this.show(c, kind, false, x.fade);
          x.fading = true;
          x.until += x.fade;
        }
        due = Math.min(due, x.until);
      }
    this.due = Infinity;
    if (due < Infinity) this.wake(due);
  }
}

const text = (p: ICellRendererParams) => String(p.valueFormatted ?? p.value ?? '');
const number = (x: any): unknown => (x !== null && typeof x === 'object' && 'toNumber' in x ? x.toNumber() : x);
const span = (name: string) => { const el = document.createElement('span'); el.className = name; return el; };

/** The renderers that show how a value changes, unless `quiet` says that it only did so by filtering. */
export function changeRenderers(quiet: () => boolean): Record<string, any> {
  /** Shows by how much a number changed for two seconds. */
  class ShowChange {
    private el = document.createElement('span');
    private delta = span('ag-value-change-delta');
    private value = span('ag-value-change-value');
    private last: any;
    private timer = 0;
    init(p: ICellRendererParams): void { this.el.append(this.delta, this.value); this.take(p, true); }
    getGui(): HTMLElement { return this.el; }
    refresh(p: ICellRendererParams): boolean { return this.take(p, false); }
    destroy(): void { clearTimeout(this.timer); }
    private take(p: ICellRendererParams, first: boolean): boolean {
      if (p.value === this.last) return false;
      this.value.textContent = text(p);
      const now = number(p.value), was = number(this.last);
      if (first) { this.last = p.value; return true; }
      if (quiet() || now === was) return false;
      if (typeof now === 'number' && typeof was === 'number') {
        const by = now - was;
        this.delta.textContent = `${by >= 0 ? '↑' : '↓'}${p.formatValue(Math.abs(by)) || Math.abs(by)}`;
        this.delta.classList.toggle('ag-value-change-delta-up', by >= 0);
        this.delta.classList.toggle('ag-value-change-delta-down', by < 0);
      }
      if (this.last) this.value.classList.add('ag-value-change-value-highlight');
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => { this.value.classList.remove('ag-value-change-value-highlight'); this.delta.textContent = ''; }, 2000);
      this.last = p.value;
      return true;
    }
  }
  /** Has the value before slide out. */
  class Slide {
    private el = document.createElement('span');
    private now = span('ag-value-slide-current');
    private before: HTMLElement | null = null;
    private last: any;
    private timers = [0, 0];
    init(p: ICellRendererParams): void { this.el.append(this.now); this.take(p, true); }
    getGui(): HTMLElement { return this.el; }
    refresh(p: ICellRendererParams): boolean { return this.take(p, false); }
    destroy(): void { this.timers.forEach((t) => clearTimeout(t)); }
    private take(p: ICellRendererParams, first: boolean): boolean {
      const value = p.value ?? '';
      if (value === this.last || (!first && quiet())) return false;
      if (!first) {
        this.destroy();
        this.before?.remove();
        const old = (this.before = span('ag-value-slide-previous ag-value-slide-out'));
        old.textContent = this.now.textContent;
        this.el.insertBefore(old, this.now);
        this.timers = [window.setTimeout(() => old.classList.add('ag-value-slide-out-end'), 50), window.setTimeout(() => { old.remove(); this.before = null; }, 3000)];
      }
      this.last = value;
      this.now.textContent = text(p);
      return true;
    }
  }
  return { agAnimateShowChangeCellRenderer: ShowChange, agAnimateSlideCellRenderer: Slide };
}
