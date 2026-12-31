/** What is around the grid: the bar for groups, the side with columns and filters, and the line with counts and pages below. */
import type { Columns } from './columns';
import type { Frame, Kind, State, Stats, Test, Total } from './core';
import { filterForm } from './filter';
import type { Zones } from './drag';
import { make } from './layer';
import type { Theme } from './theme';

export interface Board {
  readonly columns: Columns; readonly zones: Zones; readonly group: number;
  theme(): Theme;
  state(): Pick<State, 'group' | 'pivot' | 'totals' | 'filter' | 'page'>;
  set(news: Partial<State>): void;
  /** Columns with data of their own. */
  own(): number[];
  canTotal(column: number): Total[];
  canGroup(column: number): boolean; canFilter(column: number): boolean;
  setFilter(column: number, test: Test | null): void;
  values(column: number): Promise<[any, number][] | null>;
  changed(done: boolean): void;
}
export type Panel = 'columns' | 'filters' | { title: string; fill(el: HTMLElement): (() => void) | void };
type List = 'group' | 'pivot' | 'totals';

const button = (label: string, title: string, run: () => void): HTMLButtonElement => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.setAttribute('aria-label', title); b.title = title; b.addEventListener('click', run); return b; };

/** Columns that something is done by, as chips that can be dragged about, dropped in and taken out. */
class Drops {
  readonly el = make('gn-zone');
  private seen = '';
  constructor(private readonly b: Board, private readonly what: List, private readonly hint: string) {
    const can = (c: number) => (what === 'totals' ? b.canTotal(c).length > 0 : b.canGroup(c));
    this.el.setAttribute('role', 'list');
    this.el.setAttribute('aria-label', hint);
    this.el.tabIndex = -1;
    b.zones.add({ el: this.el, over: (c) => { const yes = can(c); this.el.classList.toggle('gn-on', yes); return yes; }, out: () => this.el.classList.remove('gn-on'), drop: (c, x, y) => this.drop(c, x, y) });
  }
  destroy(): void { this.b.zones.remove(this.el); }
  private get names(): string[] { const s = this.b.state(); return this.what === 'totals' ? Object.keys(s.totals) : s[this.what]; }
  private put(names: string[]): void {
    const { b, what } = this;
    if (what === 'totals') { const { totals } = b.state(); b.set({ totals: Object.fromEntries(names.map((n) => [n, totals[n] ?? b.canTotal(b.columns.find(n))[0]])) }); } else b.set({ [what]: names });
  }
  private drop(c: number, x: number, y: number): void {
    const { name } = this.b.columns.at(c), rest = this.names.filter((n) => n !== name);
    const chips = [...this.el.querySelectorAll<HTMLElement>('[data-name]')].filter((el) => el.dataset.name !== name), at = chips.findIndex((el) => { const r = el.getBoundingClientRect(); return y < r.top || (y < r.bottom && x < r.left + r.width / 2); });
    rest.splice(at < 0 ? rest.length : at, 0, name);
    this.put(rest);
  }
  draw(): void {
    const { b, names } = this, { totals } = b.state(), seen = JSON.stringify([names, this.what === 'totals' ? totals : 0]);
    if (seen === this.seen) return;
    this.seen = seen;
    // the focus stays here when the chip that had it goes
    const at = [...this.el.children].findIndex((x) => x.contains(document.activeElement));
    if (names.length === 0) { this.el.textContent = this.hint; if (at >= 0) this.el.focus(); return; }
    this.el.replaceChildren(...names.map((name) => {
      const c = b.columns.find(name), chip = make('gn-chip', 'span'), { title } = b.columns.at(c);
      chip.dataset.name = name;
      chip.setAttribute('role', 'listitem');
      chip.append(title);
      if (this.what === 'totals') {
        const s = document.createElement('select');
        for (const t of b.canTotal(c)) s.add(new Option(t, t));
        s.value = totals[name];
        s.setAttribute('aria-label', `Total of ${title}`);
        s.addEventListener('change', () => b.set({ totals: { ...b.state().totals, [name]: s.value } }));
        chip.append(s);
      }
      chip.append(button('×', `Take ${title} out`, () => this.put(this.names.filter((n) => n !== name))));
      chip.addEventListener('pointerdown', (e) => { if (!(e.target as Element).closest('button,select')) b.zones.carry(e, c, title, b.theme()); });
      return chip;
    }));
    if (at >= 0) this.el.children[Math.min(at, names.length - 1)].querySelector('button')!.focus();
  }
}

export class GroupBar {
  readonly el = make('gn-bar');
  private readonly drops: Drops;
  constructor(b: Board) { this.drops = new Drops(b, 'group', 'Drag a column here to group by it'); this.drops.el.style.flex = '1'; this.el.append(this.drops.el); }
  draw(): void { this.drops.draw(); }
}

export class SideBar {
  readonly el = make('gn-side');
  private readonly tabs = make('gn-tabs');
  private readonly body = make('');
  private open = -1;
  private end: (() => void) | void = undefined;
  private drawBody: () => void = () => {};
  constructor(private readonly b: Board, private readonly panels: Panel[], first = 0) {
    this.tabs.setAttribute('role', 'tablist');
    this.tabs.append(...panels.map((p, i) => { const title = typeof p === 'string' ? (p === 'columns' ? 'Columns' : 'Filters') : p.title, t = button(title, title, () => this.show(i)); t.className = 'gn-button'; t.setAttribute('role', 'tab'); return t; }));
    this.body.setAttribute('role', 'tabpanel');
    this.el.append(this.tabs, this.body);
    this.show(first);
  }
  destroy(): void { this.end?.(); }
  show(i: number): void {
    if (i === this.open) return;
    this.end?.();
    this.end = undefined;
    this.drawBody = () => {};
    this.open = i;
    [...this.tabs.children].forEach((t, k) => t.setAttribute('aria-selected', String(k === i)));
    this.body.replaceChildren();
    const p = this.panels[i];
    if (p === 'columns') this.columnsPanel(); else if (p === 'filters') this.filtersPanel(); else if (p) this.end = p.fill(this.body);
    this.draw();
  }
  draw(): void { this.drawBody(); }

  private columnsPanel(): void {
    const { b, body } = this, search = document.createElement('input'), list = document.createElement('ul'), zones = [new Drops(b, 'group', 'Group by'), new Drops(b, 'pivot', 'Make columns of'), new Drops(b, 'totals', 'Total up')];
    search.placeholder = 'Search columns';
    search.setAttribute('aria-label', 'Search columns');
    search.style.width = '100%';
    const part = (title: string, el: HTMLElement) => { const box = make(''), h = document.createElement('h4'); box.style.marginTop = '12px'; h.textContent = title; box.append(h, el); return box; };
    body.append(search, list, part('Groups', zones[0].el), part('Pivot', zones[1].el), part('Totals', zones[2].el));
    list.style.cssText = 'max-height:260px;overflow:auto;margin-top:6px';
    let seen = '', mark: HTMLElement | null = null, before: number | null = null;
    // columns dropped on the list go where they are dropped
    b.zones.add({
      el: list,
      over: (c, _x, y) => {
        mark?.style.removeProperty('box-shadow');
        const rows = [...list.children] as HTMLElement[], i = rows.findIndex((r) => { const box = r.getBoundingClientRect(); return y < box.top + box.height / 2; });
        before = i < 0 ? null : Number(rows[i].dataset.column);
        mark = rows[i < 0 ? rows.length - 1 : i] ?? null;
        if (mark) mark.style.boxShadow = `inset 0 ${i < 0 ? -2 : 2}px var(--gn-focus)`;
        return before !== c;
      },
      out: () => mark?.style.removeProperty('box-shadow'),
      drop: (c) => { b.columns.move([c], before, before === null ? b.columns.at(c).side : b.columns.at(before).side); b.changed(true); },
    });
    this.end = () => { b.zones.remove(list); for (const z of zones) z.destroy(); };
    this.drawBody = () => {
      for (const z of zones) z.draw();
      const s = search.value.toLowerCase(), own = new Set(b.own()), some = b.columns.order.filter((c) => own.has(c) && b.columns.at(c).title.toLowerCase().includes(s)), now = some.map((c) => `${c}${b.columns.at(c).hidden}`).join();
      if (now === seen) return;
      seen = now;
      const focus = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('li')?.dataset.column;
      list.replaceChildren(...some.map((c) => {
        const li = document.createElement('li'), label = document.createElement('label'), box = document.createElement('input'), { title, hidden } = b.columns.at(c);
        label.className = 'gn-check';
        box.type = 'checkbox';
        box.checked = !hidden;
        box.addEventListener('change', () => { b.columns.at(c).hidden = !box.checked; b.changed(true); });
        label.append(box, title);
        li.dataset.column = String(c);
        li.append(label);
        li.addEventListener('pointerdown', (e) => { if (e.target !== box) b.zones.carry(e, c, title, b.theme()); });
        return li;
      }));
      if (focus !== undefined) list.querySelector<HTMLElement>(`[data-column="${focus}"] input`)?.focus();
    };
    search.addEventListener('input', () => this.draw());
  }
  private filtersPanel(): void {
    const { b, body } = this;
    let marks: [number, HTMLElement][] = [];
    for (const c of b.own().filter((x) => b.canFilter(x))) {
      const box = document.createElement('details'), sum = document.createElement('summary'), dot = document.createElement('b'), { title, kind, format } = b.columns.at(c);
      sum.append(title, ' ', dot);
      sum.style.cssText = 'padding:5px 0;cursor:pointer';
      box.append(sum);
      box.addEventListener('toggle', () => { box.lastElementChild !== sum && box.lastElementChild!.remove(); if (box.open) box.append(filterForm(kind as Kind, b.state().filter[b.columns.at(c).name], b.values(c), format, (t) => b.setFilter(c, t))); });
      body.append(box);
      marks.push([c, dot]);
    }
    this.drawBody = () => { for (const [c, dot] of marks) dot.textContent = b.state().filter[b.columns.at(c).name] ? '•' : ''; };
  }
}

/** Counts, sums of what is selected, and pages. */
export class Foot {
  readonly el = make('gn-foot');
  private readonly rows = document.createElement('span');
  private readonly picked = document.createElement('span');
  private readonly sums = document.createElement('span');
  private readonly pages = make('gn-pages');
  private readonly where = document.createElement('span');
  private readonly turn: HTMLButtonElement[];
  constructor(b: Board, own: ((el: HTMLElement) => void) | null, sizes: number[], paged: boolean) {
    const go = (at: (now: number) => number) => () => { const { page } = b.state(); if (page) b.set({ page: { ...page, at: Math.max(0, at(page.at)) } }); };
    this.turn = [button('⏮', 'First page', go(() => 0)), button('◀', 'Previous page', go((n) => n - 1)), button('▶', 'Next page', go((n) => n + 1)), button('⏭', 'Last page', go(() => 1e9))];
    for (const t of this.turn) t.className = 'gn-button';
    const size = document.createElement('select');
    size.setAttribute('aria-label', 'Rows on a page');
    const now = b.state().page?.size;
    for (const n of [...new Set([...sizes, ...(now ? [now] : [])])].sort((x, y) => x - y)) size.add(new Option(String(n), String(n)));
    size.value = String(now);
    size.addEventListener('change', () => { b.set({ page: { size: Number(size.value), at: 0 } }); });
    this.pages.append(size, this.turn[0], this.turn[1], this.where, this.turn[2], this.turn[3]);
    this.pages.hidden = !paged;
    if (!paged) this.pages.style.display = 'none';
    const mine = document.createElement('span');
    own?.(mine);
    this.el.append(this.rows, this.picked, this.sums, mine, this.pages);
  }
  draw({ counts }: Frame): void {
    const n = (x: number) => x.toLocaleString('en'), put = (el: HTMLElement, s: string) => { if (el.textContent !== s) el.textContent = s; };
    put(this.rows, counts.shown === counts.rows ? `${n(counts.rows)} rows` : `${n(counts.shown)} of ${n(counts.rows)} rows`);
    put(this.picked, counts.picked > 0 ? `${n(counts.picked)} selected` : '');
    put(this.where, `Page ${n(counts.page + 1)} of ${n(counts.pages)}`);
    this.turn[0].disabled = this.turn[1].disabled = counts.page === 0;
    this.turn[2].disabled = this.turn[3].disabled = counts.page >= counts.pages - 1;
  }
  add(s: Stats | null): void {
    const n = (x: number) => x.toLocaleString('en', { maximumFractionDigits: 2 });
    const t = s === null || s.cells < 2 ? '' : s.numbers === 0 ? `Cells ${n(s.cells)}` : `Cells ${n(s.cells)}   Sum ${n(s.sum)}   Average ${n(s.sum / s.numbers)}   Lowest ${n(s.min)}   Highest ${n(s.max)}`;
    if (this.sums.textContent !== t) this.sums.textContent = t;
  }
}
