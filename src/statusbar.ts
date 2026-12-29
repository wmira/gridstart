import type { Grid } from './grid';
import type { IStatusPanelComp, StatusPanelDef } from './types';
import { div, type View } from './view';
import { warnOnce } from './warn';

const FUNCS = ['avg', 'count', 'min', 'max', 'sum'] as const;
type Func = (typeof FUNCS)[number];
const LABELS: Record<Func, string> = { avg: 'Average', count: 'Count', min: 'Min', max: 'Max', sum: 'Sum' };
/** With more cells than this selected their totals are not worked out again on every frame. */
const MANY = 20_000;
const REST = 250;

const shown = (v: number): string => (Number.isFinite(v) ? (Math.round(v * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(v));
const whole = (v: number): string => v.toLocaleString('en-US');

interface Panel<T> { key: string; def: StatusPanelDef<T>; comp: IStatusPanelComp<T>; el: HTMLElement }

/** A label and a number. */
class NameValue {
  readonly el = div('ag-status-name-value');
  private value = document.createElement('span');
  constructor(label: string, className = '') {
    if (className) this.el.className += ` ${className}`;
    const name = document.createElement('span');
    name.textContent = label;
    this.value.className = 'ag-status-name-value-value';
    this.el.append(name, ':\u00a0', this.value);
    this.show(null);
  }
  /** Null hides it. */
  show(text: string | null): void {
    this.el.classList.toggle('ag-hidden', text === null);
    this.el.setAttribute('aria-hidden', String(text === null));
    if (text !== null && this.value.textContent !== text) this.value.textContent = text;
  }
}

/** The line below the rows, with counts and the totals of the selected cells. */
export class StatusBar<T = any> {
  readonly el = div('ag-status-bar');
  private sides = { left: div('ag-status-bar-left', 'status'), center: div('ag-status-bar-center', 'status'), right: div('ag-status-bar-right', 'status') };
  private panels: Panel<T>[] = [];
  private updates: (() => void)[] = [];
  private summed = { at: -1, version: -1, count: 0 };
  private timer = 0;

  constructor(private grid: Grid<T>, private view: View<T>) {
    this.el.append(this.sides.left, this.sides.center, this.sides.right);
    this.configure();
  }

  /** Panels that are asked for again under the same key go on if they agree to the new parameters. */
  configure(): void {
    const { grid } = this;
    const defs = grid.options.statusBar?.statusPanels ?? [];
    const before = new Map(this.panels.map((p) => [p.key, p]));
    this.updates = [];
    this.summed.version = -1;
    this.panels = defs.flatMap((def): Panel<T>[] => {
      const key = def.key ?? (typeof def.statusPanel === 'string' ? def.statusPanel : '');
      const was = before.get(key);
      const params = { ...def.statusPanelParams, api: grid.api, context: grid.options.context, key };
      if (was && was.def.statusPanel === def.statusPanel && typeof def.statusPanel !== 'string' && was.comp.refresh?.(params as any)) {
        before.delete(key);
        return [{ ...was, def }];
      }
      const made = this.make(def, params);
      return made ? [{ key, def, comp: made, el: made.getGui() }] : [];
    });
    for (const p of before.values()) { p.comp.destroy?.(); p.el.remove(); }
    for (const side of ['left', 'center', 'right'] as const) this.sides[side].replaceChildren(...this.panels.filter((p) => (p.def.align ?? 'right') === side).map((p) => p.el));
    this.el.classList.toggle('ag-hidden', grid.options.statusBar == null);
    this.update();
  }

  destroy(): void {
    clearTimeout(this.timer);
    for (const p of this.panels) p.comp.destroy?.();
  }

  get(key: string): IStatusPanelComp<T> | undefined { return this.panels.find((p) => p.key === key)?.comp; }

  private make(def: StatusPanelDef<T>, params: any): IStatusPanelComp<T> | null {
    if (typeof def.statusPanel === 'string') {
      const own = this.builtIn(def.statusPanel, params);
      if (own !== null) return own;
    }
    const Comp = typeof def.statusPanel === 'string' ? this.grid.options.components?.[def.statusPanel] : def.statusPanel;
    if (typeof Comp !== 'function') { warnOnce(`status panel "${String(def.statusPanel)}" is not registered`); return null; }
    const comp = new Comp() as IStatusPanelComp<T>;
    comp.init?.(params);
    return comp;
  }

  private builtIn(name: string, params: any): IStatusPanelComp<T> | null {
    const { grid } = this;
    const all = () => grid.rowCount;
    const passing = () => (grid.rowCount === 0 ? 0 : grid.synced().sizeOf(0));
    const one = (label: string, id: string, value: () => string | null): IStatusPanelComp<T> => {
      const line = new NameValue(label, `ag-status-panel ag-status-panel-${id}`);
      this.updates.push(() => line.show(value()));
      return { getGui: () => line.el };
    };
    const say = (key: string, value: number, usual: (v: number) => string) => {
      const f = params.valueFormatter;
      return f ? String(f({ value, totalRows: all(), key, api: grid.api, context: grid.options.context })) : usual(value);
    };
    switch (name) {
      case 'agTotalAndFilteredRowCountComponent': return one('Rows', 'total-and-filtered-row-count', () => {
        const [some, of] = [passing(), all()];
        return some === of ? say('totalAndFilteredRowCount', of, whole) : `${say('totalAndFilteredRowCount', some, whole)} of ${say('totalAndFilteredRowCount', of, whole)}`;
      });
      case 'agTotalRowCountComponent': return one('Total Rows', 'total-row-count', () => say('totalRowCount', all(), whole));
      case 'agFilteredRowCountComponent': return one('Filtered', 'filtered-row-count', () => (passing() === all() ? null : say('filteredRowCount', passing(), whole)));
      case 'agSelectedRowCountComponent': return one('Selected', 'selected-row-count', () => { const n = grid.selection.any ? grid.selection.nodes().length : 0; return n === 0 ? null : say('selectedRowCount', n, whole); });
      case 'agAggregationComponent': {
        const el = div('ag-status-panel ag-status-panel-aggregations');
        const wanted: Func[] = params.aggFuncs ?? FUNCS;
        const lines = FUNCS.map((f) => [f, new NameValue(LABELS[f])] as const);
        el.append(...lines.map(([, l]) => l.el));
        this.updates.push(() => {
          const t = this.totals;
          for (const [f, line] of lines) {
            const v = t.count > 1 && wanted.includes(f) ? t[f] : null;
            line.show(v === null ? null : say(f, v, shown));
          }
        });
        return { getGui: () => el };
      }
      default: return null;
    }
  }

  private totals: Record<Func, number | null> & { count: number } = { avg: null, count: 0, min: null, max: null, sum: null };

  /** Brings the numbers up to date. Called whenever something was drawn. */
  update(): void {
    if (this.updates.length === 0) return;
    if (this.panels.some((p) => p.def.statusPanel === 'agAggregationComponent')) this.sum();
    for (const f of this.updates) f();
  }

  private sum(): void {
    const { ranges } = this.view;
    const { list } = ranges;
    const now = performance.now();
    if (this.summed.version === ranges.version && list.length === 0) return;
    if (this.summed.version === ranges.version && this.summed.count > MANY && now - this.summed.at < REST) {
      this.timer ||= setTimeout(() => { this.timer = 0; this.view.schedule(); }, REST) as unknown as number;
      return;
    }
    let cells = 0, count = 0, n = 0, sum = 0, min = Infinity, max = -Infinity;
    const spans = list.map((r) => ranges.span(r));
    const sets = list.map((r) => new Set(r.columns));
    list.forEach((_, i) => {
      const [top, bottom] = spans[i];
      const cols = [...sets[i]];
      ranges.rows(top, bottom).forEach((node, k) => {
        for (const c of cols) {
          // each cell counts once, however many ranges it is in
          if (i > 0 && spans.some(([a, b], j) => j < i && top + k >= a && top + k <= b && sets[j].has(c))) continue;
          cells++;
          let v = c.value(node);
          // what aggregations of one's own return
          if (typeof v === 'object' && v !== null && 'value' in v) v = v.value;
          if (v == null || v === '') continue;
          count++;
          const x = typeof v === 'number' ? v : typeof v === 'bigint' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : NaN;
          if (x !== x) continue;
          n++;
          sum += x;
          if (x < min) min = x;
          if (x > max) max = x;
        }
      });
    });
    this.summed = { at: now, version: ranges.version, count: cells };
    this.totals = n > 1 ? { avg: sum / n, count, min, max, sum } : { avg: null, count, min: null, max: null, sum: null };
  }
}
