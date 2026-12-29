import { ColumnList } from './columnlist';
import { DropZone, type ZoneKind } from './dropzone';
import type { Grid } from './grid';
import { button, display, Tick } from './inputs';
import { Plan } from './plan';
import type { ColDef, ColGroupDef, ColumnsPanelParams } from './types';
import { div } from './view';

/** The panel of the side bar with all columns, and with those the rows are grouped by, pivoted by and totalled in. */
export class ColumnsPanel<T = any> {
  private el = div('ag-column-panel');
  private plan!: Plan<T>;
  private list: ColumnList<T> | null = null;
  private pivotMode!: Tick;
  private pivotBar = div('ag-pivot-mode-panel');
  private zones = {} as Record<ZoneKind, DropZone<T>>;
  /** What the page showed or hid, whatever the params say. */
  private asked: Partial<Record<ZoneKind | 'pivotMode', boolean>> = {};
  private applies: HTMLButtonElement | null = null;
  private params!: ColumnsPanelParams<T>;

  constructor(private grid: Grid<T>) {}
  getGui(): HTMLElement { return this.el; }

  init(params: ColumnsPanelParams<T>): void {
    const { grid, el, pivotBar } = this;
    this.params = params;
    const { buttons = [] } = params;
    this.plan = new Plan(grid, buttons.includes('apply'), () => this.redraw());
    this.pivotMode = new Tick('toggle-button', grid.say('pivotMode', 'Pivot Mode'), () => this.plan.setPivotMode(this.pivotMode.on === true));
    this.pivotMode.el.classList.add('ag-pivot-mode-select');
    pivotBar.replaceChildren(this.pivotMode.el);
    this.list = new ColumnList(grid, this.plan, params, 'columnsToolPanel', () => params.onStateUpdated?.());
    this.list.el.classList.add('ag-column-panel-column-select');
    const opened = params.initialState?.expandedGroupIds;
    if (opened) { this.list.unfold(undefined, false); this.list.unfold(opened, true); }
    for (const kind of ['rowGroup', 'aggregation', 'pivot'] as const) this.zones[kind] = new DropZone(grid, this.plan, kind, false);
    el.append(pivotBar, this.list.el, ...Object.values(this.zones).map((z) => z.el));
    for (const part of [this.list.el, this.zones.rowGroup.el, this.zones.aggregation.el]) this.sizes(part);
    if (buttons.length > 0) el.append(this.buttons(buttons));
    this.redraw();
  }

  private buttons(names: NonNullable<ColumnsPanelParams<T>['buttons']>): HTMLElement {
    const { grid } = this;
    const bar = div('ag-column-panel-buttons');
    const does = {
      apply: ['applyColumnToolPanel', 'Apply', () => this.plan.apply()],
      cancel: ['cancelColumnToolPanel', 'Cancel', () => this.plan.cancel()],
      reset: ['resetColumnToolPanel', 'Reset', () => { this.plan.drop(); grid.resetState('toolPanelUi'); this.redraw(); }],
    } as const;
    for (const name of new Set(names)) {
      if (!does[name]) continue;
      const [key, text, click] = does[name];
      const b = button(`ag-button ag-standard-button ag-column-panel-buttons-button${name === 'apply' ? ' ag-column-panel-buttons-apply-button' : ''}`, grid.say(key, text), null, click);
      if (name === 'apply') this.applies = b;
      bar.append(b);
    }
    return bar;
  }

  /** The bottom edge of a part makes that higher at the cost of the others. */
  private sizes(part: HTMLElement): void {
    const wrap = div('ag-resizer-wrapper');
    const edge = div('ag-resizer ag-resizer-bottom');
    wrap.append(edge);
    part.append(wrap);
    edge.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const from = part.offsetHeight - e.clientY;
      edge.setPointerCapture(e.pointerId);
      const move = (m: PointerEvent) => { part.style.flex = `0 1 ${Math.max(50, from + m.clientY)}px`; };
      edge.addEventListener('pointermove', move);
      edge.addEventListener('lostpointercapture', () => edge.removeEventListener('pointermove', move), { once: true });
    });
  }

  /** The columns changed, by whomever. */
  changed(): void { this.plan.keep(); this.redraw(); }

  private redraw(): void {
    const { params, zones, asked, plan, grid } = this;
    if (!this.list) return;
    display(this.pivotBar, asked.pivotMode ?? !params.suppressPivotMode);
    this.pivotMode.on = plan.pivotMode;
    const shows: Record<ZoneKind, boolean> = {
      rowGroup: asked.rowGroup ?? !params.suppressRowGroups,
      aggregation: asked.aggregation ?? !params.suppressValues,
      pivot: asked.pivot ?? (!params.suppressPivots && plan.pivotMode),
    };
    let last: HTMLElement | null = null;
    for (const kind of ['rowGroup', 'aggregation', 'pivot'] as const) {
      const { el } = zones[kind];
      display(el, shows[kind]);
      el.classList.remove('ag-last-column-drop');
      if (shows[kind]) last = el;
      zones[kind].refresh();
    }
    last?.classList.add('ag-last-column-drop');
    this.list.refresh();
    if (this.applies) this.applies.disabled = !plan.pending;
    this.el.classList.toggle('ag-column-panel-readonly', grid.options.functionsReadOnly === true);
  }

  // ── for the page ─────────────────────────────────────────────────────────────────────────────

  private see(what: ZoneKind | 'pivotMode', on: boolean): void { this.asked[what] = on; this.redraw(); }
  setPivotModeSectionVisible(visible: boolean): void { this.see('pivotMode', visible); }
  setRowGroupsSectionVisible(visible: boolean): void { this.see('rowGroup', visible); }
  setValuesSectionVisible(visible: boolean): void { this.see('aggregation', visible); }
  setPivotSectionVisible(visible: boolean): void { this.see('pivot', visible); }
  expandColumnGroups(groupIds?: string[]): void { this.list?.unfold(groupIds, true); }
  collapseColumnGroups(groupIds?: string[]): void { this.list?.unfold(groupIds, false); }
  setColumnLayout(colDefs: (ColDef<T> | ColGroupDef<T>)[]): void { this.list?.setLayout(colDefs); }
  syncLayoutWithGrid(): void { this.list?.sync(); }
  getState(): { expandedGroupIds: string[] } { return { expandedGroupIds: this.list?.opened ?? [] }; }

  refresh(params: ColumnsPanelParams<T>): boolean {
    this.clear();
    this.asked = {};
    this.init(params);
    return true;
  }
  private clear(): void {
    this.list?.destroy();
    this.list = null;
    for (const z of Object.values(this.zones)) z.destroy();
    this.applies = null;
    this.el.replaceChildren();
  }
  destroy(): void { this.clear(); }
}
