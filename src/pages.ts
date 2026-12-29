import type { Engine } from './engine';
import type { Grid } from './grid';
import { display, Field, icon, Dropdown } from './inputs';
import type { PaginationPanel } from './types';
import { div } from './view';
import { warnOnce } from './warn';

const USUAL = 100;
const SIZES = [20, 50, 100];
const PANELS: PaginationPanel[] = ['pageSize', 'rowSummary', 'pageSummary'];

/** Which page is on display, and the lines that are on it. */
export class Pages<T = any> {
  page = 0;
  total = 1;
  /** How many of what pages are made of there are: lines, or else only those in no group and the groups themselves. */
  rows = 0;
  /** The first line on the page, and the one after its last. */
  begin = 0;
  end = 0;
  /** The page sizes asked for, the first of which there is one counting. */
  private asked: { view?: number; picked?: number; panel?: number; option: number } = { option: USUAL };

  constructor(private grid: Grid<T>) {
    this.asked.option = grid.options.paginationPageSize ?? USUAL;
    this.asked.panel = this.panelSize();
  }

  get on(): boolean { return this.grid.options.pagination === true; }
  /** Whether the rows in groups count too, so that a group may go on on the next page. */
  private get inner(): boolean {
    const { options: o } = this.grid;
    return !!(o.paginateChildRows || o.groupHideParentOfSingleChild || o.groupRemoveSingleChildren || o.groupRemoveLowestSingleChildren);
  }
  get size(): number {
    const { view, picked, panel, option } = this.asked;
    return (this.grid.options.paginationAutoPageSize ? view : undefined) ?? picked ?? panel ?? option;
  }
  private panelSize(): number | undefined {
    for (const p of this.grid.options.paginationPanels ?? []) if (typeof p === 'object' && p.type === 'pageSize') return p.paginationPageSize;
    return undefined;
  }

  /** Works out which lines the page has. Goes back to the last page when there are fewer by now. */
  /** `count` is how many lines there are with details, and `at` where one is that has some place among those without. */
  work(e: Engine, count: number, at: (i: number) => number): void {
    if (!this.on) { Object.assign(this, { page: 0, total: 1, rows: count, begin: 0, end: count }); return; }
    const starts = this.inner ? null : e.starts();
    // a detail goes with its master
    const start = (i: number): number => (this.inner ? i : at(starts === null ? i : starts[i]));
    const n = this.rows = this.inner ? count : starts === null ? e.displayed : starts.length;
    if (n === 0) { this.page = this.total = this.begin = this.end = 0; return; }
    const size = Math.max(1, this.size);
    this.total = Math.floor((n - 1) / size) + 1;
    if (!Number.isFinite(this.page) || this.page < 0) this.page = 0;
    if (this.page >= this.total) this.page = this.total - 1;
    const from = size * this.page;
    const to = from + size;
    this.begin = start(from);
    this.end = to >= n ? count : start(to);
  }

  /** The line is on the page, or there are none. */
  has(i: number): boolean { return i >= this.begin && i < this.end; }

  go(page: number): void {
    const { grid } = this;
    grid.lines.look();
    if (!this.on || page === this.page) return;
    const { editing } = grid.view;
    if (editing.has()) editing.stop(undefined, { source: editing.batch ? 'ui' : 'api' });
    this.page = page;
    grid.lines.changed();
    grid.lines.look();
    this.tell({ newPage: true });
    if (!grid.options.suppressScrollOnNewData) grid.view.scrollToTop();
    grid.view.schedule();
  }

  private tell(news: { newPage?: boolean; newPageSize?: boolean; keepRenderedRows?: boolean }): void {
    this.grid.emit('paginationChanged', { animate: false, newData: false, newPage: false, newPageSize: false, keepRenderedRows: false, ...news });
    this.grid.view.schedule();
  }

  private resize(change: () => void): void {
    const before = this.size;
    change();
    if (this.size === before) return;
    this.grid.lines.changed();
    this.grid.lines.look();
    this.tell({ newPageSize: true, keepRenderedRows: true });
  }
  /** Someone picked a size from the list. */
  pick(size: number): void {
    this.resize(() => { this.asked.picked = size; if (this.page !== 0) this.go(0); });
  }
  /** The page asks for a size, over what was picked. */
  private ask(where: 'panel' | 'option', size: number | undefined): void {
    this.resize(() => {
      if (where === 'panel') this.asked.panel = size; else this.asked.option = size!;
      if (size === undefined) return;
      this.asked.picked = undefined;
      if (this.page !== 0) this.go(0);
    });
  }
  /** Makes pages as long as fits in view, where that was asked for. */
  fit(height: number): void {
    if (!this.on || !this.grid.options.paginationAutoPageSize || height <= 0) return;
    const size = Math.floor(height / Math.max(1, this.grid.rowHeight));
    if (size !== this.asked.view) this.resize(() => { this.asked.view = size; });
  }

  /** Options were set, `other` tells which of them are not what they were. */
  configure(other: (key: 'pagination' | 'paginationPageSize' | 'paginationPanels' | 'paginationAutoPageSize') => boolean): void {
    if (other('pagination')) { this.asked.view = undefined; this.grid.lines.changed(); this.tell({ keepRenderedRows: true }); }
    if (other('paginationPageSize')) this.ask('option', this.grid.options.paginationPageSize ?? USUAL);
    if (other('paginationPanels') && this.panelSize() !== this.asked.panel) this.ask('panel', this.panelSize());
    if (other('paginationAutoPageSize')) {
      const { view } = this.asked;
      this.asked.view = undefined;
      this.grid.lines.changed();
      if (view !== undefined && view !== this.size) this.tell({ newPageSize: true });
    }
  }
}

/** The pages to offer by number, with a gap (null) where some are left out. */
export function numbers(page: number, total: number): (number | null)[] {
  const now = Math.max(1, Math.min(page + 1, total));
  if (total <= 5) return Array.from({ length: Math.max(1, total) }, (_, i) => i + 1);
  // a few around it, and more of them near either end
  const [from, to] = now <= 4 ? [1, 5] : now >= total - 3 ? [total - 4, total] : [now - 1, now + 1];
  const shown = [...new Set([1, ...Array.from({ length: to - from + 1 }, (_, i) => from + i), total])].sort((a, b) => a - b);
  return shown.flatMap((n, i) => {
    const gap = i === 0 ? 1 : n - shown[i - 1];
    // a single one takes no more room than the gap would
    return gap === 1 ? [n] : [gap === 2 ? n - 1 : null, n];
  });
}

interface Part { el: HTMLElement; show(): void }

/** The line at the bottom to go from page to page with. */
export class PagingPanel<T = any> {
  readonly el = div('ag-paging-panel ag-unselectable');
  private content = div('ag-paging-panel-content');
  private parts: Part[] = [];
  private shown = '';
  private sizes: Dropdown | null = null;
  private sizing: HTMLElement | null = null;

  constructor(private grid: Grid<T>, private pages: Pages<T>) {
    this.el.append(this.content);
  }

  private say(key: string, text: string): string { return this.grid.say(key, text); }
  private number(value: number): string {
    const { paginationNumberFormatter: f, context } = this.grid.options;
    return f ? f({ value, api: this.grid.api, context }) : String(value).replace(/(\d)(?=(\d{3})+(?!\d))/g, `$1${this.say('thousandSeparator', ',')}`);
  }

  configure(): void {
    const seen = new Set<string>();
    this.sizes?.close();
    this.sizes = this.sizing = null;
    this.parts = (this.grid.options.paginationPanels ?? PANELS).flatMap((panel): Part[] => {
      const def = typeof panel === 'string' ? { type: panel } : panel;
      if (seen.has(def.type)) return [];
      seen.add(def.type);
      if (def.type === 'pageSize') return [this.sizePart('paginationPageSizeSelector' in def ? def.paginationPageSizeSelector : undefined)];
      if (def.type === 'rowSummary') return [this.rowPart()];
      if (def.type === 'pageSummary') return [this.pagePart('suppressPageInput' in def && def.suppressPageInput === true)];
      if (def.type === 'pageNumbers') return [this.numberPart()];
      warnOnce(`there is no pagination panel "${def.type}"`);
      return [];
    });
    this.content.replaceChildren(...this.parts.map((p) => p.el));
    this.shown = '';
    this.update();
  }

  /** Shows where it is by now. Called on every paint, which mostly changes nothing. */
  update(): void {
    const { pages, el, grid: { options: o } } = this;
    const on = pages.on && !o.suppressPaginationPanel && this.parts.some((p) => p.el !== this.sizing || !p.el.classList.contains('ag-hidden'));
    if (el.classList.contains('ag-hidden') === on || !el.hasAttribute('aria-hidden')) display(el, on);
    if (!on) return;
    const now = `${pages.page} ${pages.total} ${pages.rows} ${pages.size}`;
    if (now === this.shown) return;
    this.shown = now;
    for (const p of this.parts) p.show();
  }
  destroy(): void { this.sizes?.close(); }

  private sizePart(own: number[] | boolean | undefined): Part {
    const { grid, pages } = this;
    const asked = own ?? grid.options.paginationPageSizeSelector;
    const el = document.createElement('span');
    el.className = 'ag-paging-page-size';
    this.sizing = el;
    display(el, !grid.options.paginationAutoPageSize && asked !== false);
    const given = Array.isArray(asked) && asked.length > 0 ? [...asked].sort((a, b) => a - b) : SIZES;
    let offered: (number | null)[] = [];
    const drop = this.sizes = new Dropdown(grid.view.popups, (i) => {
      const size = offered[i];
      if (size !== null && size !== pages.size) pages.pick(size);
      drop.wrap.focus();
    });
    drop.title(this.say('pageSizeSelectorLabel', 'Page Size:'));
    drop.label(this.say('ariaPageSizeSelectorLabel', 'Page Size'));
    el.append(drop.el);
    return {
      el,
      show: () => {
        const { size } = pages;
        const has = given.includes(size);
        if (!has && !el.classList.contains('ag-hidden')) warnOnce(`the page size ${size} is not one of those to pick from, ${given.join(', ')}; set paginationPageSizeSelector to offer others`);
        // an empty one stands for a size that is not offered
        offered = has ? given : [null, ...given];
        drop.options(offered.map((n) => (n === null ? '' : String(n))));
        drop.at = offered.indexOf(has ? size : null);
      },
    };
  }

  private rowPart(): Part {
    const { pages } = this;
    const part = (text = '', className = '') => { const s = document.createElement('span'); if (className) s.className = className; s.textContent = text; return s; };
    const [first, last, all] = [0, 0, 0].map(() => part('', 'ag-paging-row-summary-panel-number'));
    const [to, of] = [this.say('to', 'to'), this.say('of', 'of')];
    const el = part('', 'ag-paging-row-summary-panel');
    const inside = part('', 'ag-paging-row-summary-content');
    inside.append(first, ' ', part(to), ' ', last, ' ', part(of), ' ', all);
    el.append(inside);
    return {
      el,
      show: () => {
        const from = pages.total === 0 ? 0 : pages.size * pages.page + 1;
        const count = this.number(pages.rows);
        first.textContent = this.number(from);
        last.textContent = this.number(pages.total === 0 ? 0 : Math.min(from + pages.size - 1, pages.rows));
        all.textContent = count;
        // as wide as it can get, so that nothing moves from one page to the next
        const plain = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\s+/g, ' ');
        el.style.setProperty('--ag-internal-pagination-width-string', `'${plain(`${count} ${to} ${count} ${of} ${count}`)}'`.replace(/\d/g, '0'));
      },
    };
  }

  /** A sign to press, with the mouse or by key. */
  private step(name: 'first' | 'previous' | 'next' | 'last', label: string, off: () => boolean, to: () => number): Part {
    const el = div('ag-button ag-paging-button', 'button');
    el.setAttribute('aria-label', this.say(`${name}Page`, label));
    el.tabIndex = 0;
    el.append(icon(name));
    const press = () => { if (!off()) this.pages.go(to()); };
    this.presses(el, press);
    return { el, show: () => { el.classList.toggle('ag-disabled', off()); el.setAttribute('aria-disabled', String(off())); } };
  }
  private presses(el: HTMLElement, press: (at: Element) => void): void {
    const go = (at: Element) => { press(at); this.grid.view.paintNow(); };
    el.addEventListener('click', (e) => go(e.target as Element));
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e.target as Element); } });
  }
  private steps(): Part[] {
    const { pages } = this;
    const atEnd = () => pages.total === 0 || pages.page === pages.total - 1;
    return [
      this.step('first', 'First Page', () => pages.page === 0, () => 0), this.step('previous', 'Previous Page', () => pages.page === 0, () => pages.page - 1),
      this.step('next', 'Next Page', atEnd, () => pages.page + 1), this.step('last', 'Last Page', atEnd, () => pages.total - 1),
    ];
  }

  private pagePart(plain: boolean): Part {
    const { pages } = this;
    const el = document.createElement('span');
    el.className = 'ag-paging-page-summary-panel';
    el.setAttribute('role', 'presentation');
    const steps = this.steps();
    const about = document.createElement('span');
    about.className = 'ag-paging-description';
    const part = (text = '', className = '') => { const s = document.createElement('span'); if (className) s.className = className; s.textContent = text; return s; };
    const all = part('', 'ag-paging-number');
    const still = plain ? part('', 'ag-paging-number') : null;
    const field = plain ? null : new Field({ kind: 'number' });
    const { input } = field ?? {};
    // with no pages at all it is at none
    const at = () => (pages.total === 0 ? 0 : pages.page + 1);
    const back = () => field?.set(String(at()));
    if (field && input) {
      field.el.classList.add('ag-paging-number');
      input.setAttribute('role', 'spinbutton');
      const go = () => {
        const n = Number(input.value);
        if (input.value.trim() === '' || !Number.isInteger(n) || n < 1 || n > pages.total) { back(); return; }
        pages.go(n - 1);
        this.grid.view.paintNow();
      };
      input.addEventListener('blur', go);
      input.addEventListener('keydown', (e) => {
        const { key } = e;
        if (key !== 'Enter' && key !== 'Escape' && key !== 'ArrowUp' && key !== 'ArrowDown') return;
        e.preventDefault();
        if (key === 'Enter') go();
        else if (key === 'Escape') { back(); input.blur(); }
        else {
          const to = pages.page + (key === 'ArrowUp' ? 1 : -1);
          if (to < 0 || to >= pages.total) return;
          field.set(String(to + 1));
          go();
        }
      });
    }
    about.append(part(this.say('page', 'Page')), ' ', still ?? field!.el, ' ', part(this.say('of', 'of')), ' ', all);
    el.append(steps[0].el, steps[1].el, about, steps[2].el, steps[3].el);
    return {
      el,
      show: () => {
        for (const s of steps) s.show();
        const now = at();
        const total = this.number(pages.total);
        all.textContent = total;
        if (still) still.textContent = this.number(now);
        if (!input) return;
        const most = Math.max(now, pages.total);
        input.min = String(Math.min(1, now));
        input.max = String(most);
        input.style.width = `${Math.floor(Math.log10(Math.max(1, most))) + 3.5}ch`;
        back();
        input.setAttribute('aria-label', `${this.say('page', 'Page')} ${this.say('number', 'number')}, ${now} ${this.say('of', 'of')} ${total}`);
        input.setAttribute('aria-valuenow', String(now));
        input.setAttribute('aria-valuemin', input.min);
        input.setAttribute('aria-valuemax', input.max);
      },
    };
  }

  private numberPart(): Part {
    const { pages } = this;
    const el = div('ag-paging-page-numbers-panel');
    const list = div('ag-paging-page-numbers');
    const steps = this.steps();
    el.append(steps[0].el, steps[1].el, list, steps[2].el, steps[3].el);
    this.presses(list, (at) => { const to = at.closest('[data-page]')?.getAttribute('data-page'); if (to != null) pages.go(Number(to)); });
    return {
      el,
      show: () => {
        for (const s of steps) s.show();
        const had = list.contains((list.getRootNode() as Document | ShadowRoot).activeElement);
        const page = this.say('page', 'Page');
        list.replaceChildren(...numbers(pages.page, pages.total).map((n) => {
          if (n === null) {
            const gap = document.createElement('span');
            gap.className = 'ag-paging-page-number-ellipsis';
            gap.setAttribute('aria-hidden', 'true');
            gap.textContent = '…';
            return gap;
          }
          const here = n === pages.page + 1;
          const b = div(`ag-paging-page-number${here ? ' ag-paging-page-number-current' : ''}`, 'button');
          b.setAttribute('aria-label', `${page} ${n}`);
          b.tabIndex = 0;
          b.textContent = this.number(n);
          // the one it is at can still be reached by Tab, and says that it does nothing
          if (here) { b.setAttribute('aria-current', 'page'); b.setAttribute('aria-disabled', 'true'); } else b.dataset.page = String(n - 1);
          return b;
        }));
        if (had) list.querySelector<HTMLElement>('.ag-paging-page-number-current')?.focus();
      },
    };
  }
}
