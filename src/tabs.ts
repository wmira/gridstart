import type { Column } from './columns';
import { ColumnList } from './columnlist';
import type { Grid } from './grid';
import { icon, newId } from './inputs';
import type { MenuList } from './menu';
import { Plan } from './plan';
import { cycle } from './popup';
import type { ColumnMenuTab } from './types';
import { div } from './view';

const SIGNS: Record<ColumnMenuTab, [sign: string, label: string]> = { generalMenuTab: ['menu', 'general'], filterMenuTab: ['filter', 'filter'], columnsMenuTab: ['columns', 'columns'] };
export const TABS = Object.keys(SIGNS) as ColumnMenuTab[];

/** What is in one tab, and how it takes the focus. */
interface Page { el: HTMLElement; enter(): void }

/** A column's menu with its entries, its filter and the list of columns in a tab each. */
export class TabbedMenu<T = any> {
  readonly el = div('ag-tabs ag-menu ag-focus-managed', 'dialog');
  /** What there is for each tab, made when it is first looked at. */
  private pages = new Map<ColumnMenuTab, Page>();
  private list: ColumnList<T> | null = null;
  private body = div('ag-menu-body', 'tabpanel');
  private heads: HTMLElement[];
  now: ColumnMenuTab;

  constructor(private grid: Grid<T>, private column: Column<T>, private tabs: ColumnMenuTab[], first: ColumnMenuTab, private entries: MenuList<T> | null, private filter: Page | null, private turned: (from: ColumnMenuTab, to: ColumnMenuTab) => void) {
    const { el, body } = this;
    this.now = first;
    const bar = div('ag-tabs-header ag-menu-header', 'tablist');
    body.id = newId();
    this.heads = tabs.map((name) => {
      const [sign, label] = SIGNS[name];
      const tab = document.createElement('span');
      tab.className = 'ag-tab';
      tab.id = newId();
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-label', label);
      tab.append(icon(sign));
      tab.addEventListener('click', () => { this.turn(name); this.enter(); });
      return tab;
    });
    bar.append(...this.heads);
    bar.addEventListener('keydown', (e) => {
      const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (by === 0) return;
      e.preventDefault();
      const to = tabs[tabs.indexOf(this.now) + by];
      if (!to) return;
      this.turn(to);
      this.heads[tabs.indexOf(to)].focus({ preventScroll: true });
    });
    el.append(bar, body);
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      // the entries keep the key to themselves in a menu without tabs
      e.stopPropagation();
      if (!bar.contains(e.target as Node) || (e.shiftKey && this.now !== 'generalMenuTab')) cycle(el, e);
      else { e.preventDefault(); this.enter(); }
    }, true);
    this.draw();
  }

  /** Goes into what the tab has. */
  enter(): void { this.page(this.now).enter(); }

  private turn(to: ColumnMenuTab): void {
    const from = this.now;
    if (from === to) return;
    this.now = to;
    this.draw();
    this.turned(from, to);
  }

  private draw(): void {
    const { body, heads, tabs, now } = this;
    heads.forEach((head, i) => {
      const on = tabs[i] === now;
      head.classList.toggle('ag-tab-selected', on);
      head.setAttribute('aria-selected', String(on));
      head.tabIndex = on ? 0 : -1;
      if (!on) { head.removeAttribute('aria-controls'); return; }
      head.setAttribute('aria-controls', body.id);
      body.setAttribute('aria-labelledby', head.id);
    });
    body.replaceChildren(this.page(now).el);
  }

  private page(name: ColumnMenuTab): Page {
    let page = this.pages.get(name);
    if (!page) this.pages.set(name, page = name === 'filterMenuTab' ? this.filter! : name === 'generalMenuTab' ? { el: this.entries!.el, enter: () => { this.entries!.first(); if (!this.body.contains((this.el.getRootNode() as Document).activeElement)) this.heads[this.tabs.indexOf(name)].focus({ preventScroll: true }); } } : this.columns());
    return page;
  }
  private columns(): Page {
    const { grid, column } = this;
    const el = div('ag-menu-column-select-wrapper');
    const params = column.colDef.columnChooserParams ?? {};
    const list = this.list = new ColumnList(grid, new Plan(grid, false, undefined, 'columnMenu'), params, 'columnChooser', undefined, true);
    if (params.columnLayout) list.setLayout(params.columnLayout);
    list.el.classList.add('ag-menu-column-select');
    el.append(list.el);
    return { el, enter: () => { list.refresh(); list.focusHead(); } };
  }

  /** The columns are others, or in another order. */
  changed(): void { this.list?.refresh(); }
  destroy(): void { this.entries?.destroy(); this.list?.destroy(); }
}
