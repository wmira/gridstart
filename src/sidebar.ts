import { ColumnsPanel } from './columnspanel';
import { FiltersPanel } from './filterspanel';
import type { Grid } from './grid';
import { button, display, icon, newId } from './inputs';
import type { SideBarDef, ToolPanelDef } from './types';
import { div } from './view';
import { warnOnce } from './warn';

const OWN: Record<string, ToolPanelDef> = {
  columns: { id: 'columns', labelDefault: 'Columns', labelKey: 'columns', iconKey: 'columnsToolPanel', toolPanel: 'agColumnsToolPanel' },
  filters: { id: 'filters', labelDefault: 'Filters', labelKey: 'filters', iconKey: 'filtersToolPanel', toolPanel: 'agFiltersToolPanel' },
};
const SIGNS: Record<string, string> = { columnsToolPanel: 'columns', filtersToolPanel: 'filter' };
const PANELS: Record<string, new (grid: Grid<any>) => Panel> = { agColumnsToolPanel: ColumnsPanel, agFiltersToolPanel: FiltersPanel };
type Source = 'sideBarButtonClicked' | 'sideBarInitializing' | 'api';

/** What a panel has to have, whether it is ours or the page's. */
interface Panel { getGui(): HTMLElement; init?(params: any): void; refresh?(params: any): boolean | void; destroy?(): void; changed?(): void; hidden?(): void }
interface Item { def: ToolPanelDef; panel: Panel; el: HTMLElement; content: HTMLElement; tab: HTMLElement; button: HTMLButtonElement }

/** The option in full, or null if there is to be no side bar. */
function inFull(option: SideBarDef | string | string[] | boolean | null | undefined): SideBarDef | null {
  if (!option) return null;
  const def: SideBarDef = option === true ? { toolPanels: ['columns', 'filters'], defaultToolPanel: 'columns' }
    : typeof option === 'string' ? { toolPanels: [option], defaultToolPanel: option }
    : Array.isArray(option) ? { toolPanels: option, defaultToolPanel: option[0] } : option;
  const toolPanels = (def.toolPanels ?? []).flatMap((p) => {
    if (typeof p !== 'string') return [p];
    if (!OWN[p]) warnOnce(`there is no tool panel "${p}"`);
    return OWN[p] ? [OWN[p]] : [];
  });
  return { ...def, toolPanels };
}

/** The bar with panels beside the rows. */
export class SideBar<T = any> {
  readonly el = div('ag-side-bar ag-unselectable ag-focus-managed');
  private tabs = div('ag-side-buttons', 'tablist');
  private items: Item[] = [];
  private def: SideBarDef | null = null;
  private open: Item | null = null;
  private shown = false;
  private position: 'left' | 'right' = 'right';

  constructor(private grid: Grid<T>) {
    this.tabs.addEventListener('keydown', (e) => this.key(e));
    this.el.append(this.tabs);
  }

  configure(first = false): void {
    const { grid, el, tabs } = this;
    const def = inFull(grid.options.sideBar);
    // panels that can go on as they are stay
    const stays = new Map<string, Item>();
    if (def) for (const item of this.items) {
      const now = def.toolPanels!.find((p) => typeof p !== 'string' && p.id === item.def.id) as ToolPanelDef | undefined;
      if (now && now.toolPanel === item.def.toolPanel && item.panel.refresh?.(this.params(now)) === true) { item.def = now; stays.set(now.id, item); }
    }
    const was = this.open;
    for (const item of this.items) if (!stays.has(item.def.id)) this.discard(item);
    this.def = def;
    this.open = null;
    this.items = (def?.toolPanels as ToolPanelDef[] | undefined ?? []).flatMap((p) => { const item = stays.get(p.id) ?? this.make(p); return item ? [item] : []; });
    tabs.replaceChildren(...this.items.map((i) => i.tab));
    el.replaceChildren(tabs, ...this.items.map((i) => i.el));
    display(tabs, !def?.hideButtons);
    this.place(def?.position);
    this.show(def !== null && !def.hiddenByDefault);
    if (was && stays.has(was.def.id) && def?.defaultToolPanel === undefined) this.turn(was, true);
    const start = this.items.find((i) => i.def.id === def?.defaultToolPanel);
    if (!start) return;
    this.turn(start, true);
    if (!first) this.tell(true, start, 'sideBarInitializing', false);
  }

  private params(def: ToolPanelDef): object { return { ...def.toolPanelParams, api: this.grid.api, context: this.grid.options.context, initialState: undefined, onStateUpdated: () => {} }; }

  private make(def: ToolPanelDef): Item | null {
    const { grid } = this;
    const what = def.toolPanel;
    const Page: any = typeof what === 'string' ? grid.options.components?.[what] ?? null : what;
    if (!Page && !PANELS[what]) { warnOnce(`tool panel component "${String(what)}" is not ${typeof what === 'string' && what.startsWith('ag') ? 'supported yet' : 'registered'}`); return null; }
    const panel: Panel = Page ? new Page() : new PANELS[what](grid);
    panel.init?.(this.params(def));
    const el = div('ag-tool-panel-wrapper ag-hidden', 'tabpanel');
    const content = div('ag-tool-panel-content');
    const edge = div('ag-tool-panel-horizontal-resize');
    content.append(panel.getGui());
    el.id = newId();
    if (def.width !== undefined) el.style.width = `${def.width}px`;
    const tab = div('ag-side-button', 'presentation');
    const b = button('ag-button ag-side-button-button', '', null, () => this.press(item));
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-expanded', 'false');
    b.setAttribute('aria-controls', el.id);
    b.id = newId();
    b.tabIndex = -1;
    el.setAttribute('aria-labelledby', b.id);
    const mark = div('ag-side-button-icon-wrapper');
    mark.setAttribute('aria-hidden', 'true');
    mark.append(icon(SIGNS[def.iconKey] ?? def.iconKey));
    const label = document.createElement('span');
    label.className = 'ag-side-button-label';
    label.textContent = grid.say(def.labelKey, def.labelDefault);
    b.append(mark, label);
    tab.append(b);
    const item: Item = { def, panel, el, content, tab, button: b };
    edge.addEventListener('pointerdown', (e) => this.resize(e, item, edge));
    el.append(edge, content);
    return item;
  }
  private discard({ panel, el, tab }: Item): void { panel.destroy?.(); el.remove(); tab.remove(); }

  // ── opening and closing ──────────────────────────────────────────────────────────────────────

  private turn(item: Item, on: boolean): void {
    if (on) this.open = item; else if (this.open === item) this.open = null;
    display(item.el, on);
    item.tab.classList.toggle('ag-selected', on);
    item.button.setAttribute('aria-expanded', String(on));
    // one stop for Tab: the open one, or the first
    const stop = this.open ?? this.items[0];
    for (const i of this.items) i.button.tabIndex = i === stop ? 0 : -1;
    if (on) item.panel.changed?.(); else item.panel.hidden?.();
  }
  private tell(visible: boolean, item: Item, source: Source, switchingToolPanel: boolean): void { this.grid.emit('toolPanelVisibleChanged', { visible, key: item.def.id, source, switchingToolPanel }); }

  private press(item: Item): void { if (this.open === item) this.close('sideBarButtonClicked'); else this.openPanel(item.def.id, 'sideBarButtonClicked'); }

  openPanel(key: string, source: Source = 'api', parent?: HTMLElement | null): void {
    const item = this.items.find((i) => i.def.id === key);
    if (!item) { warnOnce(`there is no tool panel "${key}"`); return; }
    const home = parent ?? item.def.parent ?? this.el;
    if (item.el.parentElement !== home) home.append(item.el);
    const { open } = this;
    if (open === item) return;
    if (open) { this.turn(open, false); this.tell(false, open, source, true); }
    this.turn(item, true);
    this.tell(true, item, source, open !== null);
  }
  close(source: Source = 'api'): void {
    const { open } = this;
    if (!open) return;
    this.turn(open, false);
    this.tell(false, open, source, false);
  }

  show(on: boolean): void { this.shown = on && this.def !== null; display(this.el, this.shown); }
  place(position: 'left' | 'right' = 'right'): void {
    this.position = position === 'left' ? 'left' : 'right';
    this.el.classList.toggle('ag-side-bar-left', this.position === 'left');
    this.el.classList.toggle('ag-side-bar-right', this.position === 'right');
  }

  get visible(): boolean { return this.shown; }
  get opened(): string | null { return this.open?.def.id ?? null; }
  get described(): SideBarDef | undefined { return this.def ?? undefined; }
  instance(key: string): any { return this.items.find((i) => i.def.id === key)?.panel; }
  refresh(): void { for (const i of this.items) i.panel.refresh?.(this.params(i.def)); }
  /** The columns, the filters or the options changed. Panels out of sight look when they are opened. */
  changed(): void { this.open?.panel.changed?.(); }

  // ── sizes and keys ───────────────────────────────────────────────────────────────────────────

  private resize(e: PointerEvent, { el, def }: Item, edge: HTMLElement): void {
    if (e.button !== 0) return;
    e.preventDefault();
    const from = el.offsetWidth;
    const way = this.position === 'right' ? -1 : 1;
    const { minWidth = 100, maxWidth = Infinity } = def;
    const to = (m: PointerEvent, started: boolean, ended: boolean) => {
      const width = Math.max(minWidth, Math.min(maxWidth, Math.floor(from + (m.clientX - e.clientX) * way)));
      el.style.width = `${width}px`;
      this.grid.emit('toolPanelSizeChanged', { width, started, ended });
    };
    edge.setPointerCapture(e.pointerId);
    to(e, true, false);
    const move = (m: PointerEvent) => to(m, false, false);
    const done = () => { for (const [type, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', done]] as const) edge.removeEventListener(type, f as EventListener); };
    const up = (m: PointerEvent) => { done(); to(m, false, true); };
    edge.addEventListener('pointermove', move);
    edge.addEventListener('pointerup', up);
    edge.addEventListener('pointercancel', done);
  }

  private key(e: KeyboardEvent): void {
    const at = this.items.findIndex((i) => i.button === e.target);
    if (at < 0) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') this.items[at + (e.key === 'ArrowDown' ? 1 : -1)]?.button.focus();
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      // from the buttons into the panel, on whichever side that is
      if (this.open && (e.key === 'ArrowLeft') === (this.position === 'right')) this.open.content.querySelector<HTMLElement>('input:not(:disabled),button:not(:disabled),[tabindex="0"]')?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  destroy(): void { for (const i of this.items) this.discard(i); this.items = []; }
}
