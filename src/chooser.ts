import type { Column } from './columns';
import { ColumnList } from './columnlist';
import type { Grid } from './grid';
import { icon } from './inputs';
import { Plan } from './plan';
import type { ColumnChooserParams } from './types';
import { div } from './view';

const SIZE = 300;

/** The dialog to choose columns from. It stays open next to whatever else is done. */
export class Chooser<T = any> {
  private open: { list: ColumnList<T>; shut: () => void } | null = null;
  constructor(private grid: Grid<T>) {}

  show(column: Column<T> | null, params: ColumnChooserParams<T> = {}): void {
    this.hide();
    const { grid } = this;
    const { popups, root, focus } = grid.view;
    const el = div('ag-panel ag-default-panel ag-dialog ag-focus-managed', 'dialog');
    const title = grid.say('chooseColumns', 'Choose Columns');
    el.setAttribute('aria-label', title);
    const bar = div('ag-panel-title-bar ag-default-panel-title-bar ag-unselectable');
    const text = document.createElement('span');
    text.className = 'ag-panel-title-bar-title ag-default-panel-title-bar-title';
    text.textContent = title;
    const buttons = div('ag-panel-title-bar-buttons ag-default-panel-title-bar-buttons');
    const x = div('ag-button ag-panel-title-bar-button', 'button');
    x.tabIndex = 0;
    x.setAttribute('aria-label', grid.say('ariaLabelClose', 'Close'));
    x.append(icon('cross'));
    buttons.append(x);
    bar.append(text, buttons);
    const body = div('ag-panel-content-wrapper ag-default-panel-content-wrapper');
    const { columnLayout } = params;
    const list = new ColumnList(grid, new Plan(grid, false, undefined, 'columnMenu'), params, 'columnChooser');
    if (columnLayout) list.setLayout(columnLayout);
    body.append(list.el);
    el.append(bar, body);
    Object.assign(el.style, { width: `${SIZE}px`, height: `${SIZE}px` });
    const at = { x: Math.max(0, (root.clientWidth - SIZE) / 2), y: Math.max(0, (root.clientHeight - SIZE) / 2) };
    const told = (visible: boolean) => grid.emit('columnMenuVisibleChanged', { visible, switchingTab: false, key: 'columnChooser', column });
    const shut = popups.add({
      el, anchor: root, place: 'at', at: () => at, type: 'columnChooser', about: { column, node: null },
      closed: () => {
        const had = el.contains((root.getRootNode() as Document | ShadowRoot).activeElement);
        this.open = null;
        list.destroy();
        if (had && column && column.index >= 0) focus.setHeader(column);
        told(false);
      },
    });
    this.open = { list, shut };
    x.addEventListener('click', () => shut());
    x.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); shut(); } });
    bar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || x.contains(e.target as Node)) return;
      const from = { x: at.x - e.clientX, y: at.y - e.clientY };
      bar.setPointerCapture(e.pointerId);
      const move = (m: PointerEvent) => { at.x = from.x + m.clientX; at.y = from.y + m.clientY; popups.follow(); };
      bar.addEventListener('pointermove', move);
      bar.addEventListener('lostpointercapture', () => bar.removeEventListener('pointermove', move), { once: true });
    });
    list.refresh();
    list.focusHead();
    told(true);
  }
  hide(): void { this.open?.shut(); }
  changed(): void { this.open?.list.refresh(); }
}
