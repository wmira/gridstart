import { DropZone } from './dropzone';
import type { Grid } from './grid';
import { display } from './inputs';
import { Plan } from './plan';
import { div } from './view';

/** What the rows are grouped and pivoted by, shown above the headers. */
export class DropPanels<T = any> {
  readonly el = div('ag-column-drop-wrapper ag-hidden', 'presentation');
  private zones: { rows: DropZone<T>; pivots: DropZone<T> } | null = null;

  constructor(private grid: Grid<T>) {}

  refresh(): void {
    const { grid, el } = this;
    const { rowGroupPanelShow: rows, pivotPanelShow: pivots } = grid.options;
    const shows = {
      rows: rows === 'always' || (rows === 'onlyWhenGrouping' && grid.groupColumns.length > 0),
      pivots: grid.pivotMode && (pivots === 'always' || (pivots === 'onlyWhenPivoting' && grid.pivotColumns.length > 0)),
    };
    display(el, shows.rows || shows.pivots);
    if (!this.zones) {
      if (!shows.rows && !shows.pivots) return;
      const plan = new Plan(grid, false);
      this.zones = { rows: new DropZone(grid, plan, 'rowGroup', true), pivots: new DropZone(grid, plan, 'pivot', true) };
      el.append(this.zones.rows.el, this.zones.pivots.el);
    }
    for (const k of ['rows', 'pivots'] as const) {
      const zone = this.zones[k];
      display(zone.el, shows[k]);
      zone.el.classList.toggle('ag-column-drop-horizontal-half-width', shows.rows && shows.pivots);
      zone.refresh();
    }
  }

  destroy(): void { this.zones?.rows.destroy(); this.zones?.pivots.destroy(); }
}
