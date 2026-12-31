/** The titles of the columns: sorting, sizing, moving, headers over several columns, and a row to type filters in. */
import type { Columns, Side, Spot } from './columns';
import { HINT, readTest, writeTest } from './filter';
import type { Test } from './core';
import { pull, type Zones } from './drag';
import { make } from './layer';
import type { Theme } from './theme';

export interface HeadWork {
  readonly columns: Columns; readonly zones: Zones; readonly group: number; readonly marks: number;
  theme(): Theme;
  sort(): string[];
  sortName(column: number): string;
  /** Sorts by a column the next way, with others as well or not. */
  sortBy(column: number, more: boolean): void;
  menu(column: number, at: Element): void;
  /** How many rows are selected: 0 none, 1 all, 2 some. */
  picked(): number; pickAll(on: boolean): void;
  filter(column: number): Test | undefined;
  setFilter(column: number, test: Test | null): void;
  canFilter(column: number): boolean; canGroup(column: number): boolean;
  /** Something about the columns changed, for good or while it is dragged. */
  changed(done: boolean): void;
  autoSize(columns: number[]): void;
  scrollBy(x: number): void;
  down(column: number): void;
  chooseColumn(column: number, more: boolean): void;
  reveal(column: number): void;
}
/** An attribute, or none when there is nothing in it. */
const say = (el: Element, name: string, s: string) => { if ((el.getAttribute(name) ?? '') !== s) { if (s === '') el.removeAttribute(name); else el.setAttribute(name, s); } };
const text = (el: Element, s: string) => { if (el.textContent !== s) el.textContent = s; };
const at = (el: HTMLElement, x: number, y: number, w: number, h: number) => { const s = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`; if (el.dataset.at !== s) { el.dataset.at = s; el.style.left = `${x}px`; el.style.top = `${y}px`; el.style.width = `${w}px`; el.style.height = `${h}px`; } };

export class Head {
  readonly el = make('gn-head');
  private readonly parts = [make('gn-part'), make('gn-part'), make('gn-part')];
  private readonly inner = [make('gn-inner'), make('gn-inner'), make('gn-inner')];
  private readonly mark = make('gn-mark');
  private readonly titles = new Map<number, HTMLElement>();
  private readonly sizers = new Map<number, HTMLElement>();
  private readonly finds = new Map<number, HTMLInputElement>();
  private overs = new Map<string, HTMLElement>();
  private spot: Spot | null = null;
  levels = 0;

  constructor(private readonly w: HeadWork, private readonly finding: boolean) {
    this.el.setAttribute('role', 'row');
    this.el.setAttribute('aria-rowindex', '1');
    this.parts.forEach((p, i) => p.append(this.inner[i]));
    // from left to right, as screen readers count columns in the order of the page
    this.el.append(this.parts[1], this.parts[0], this.parts[2]);
    this.mark.hidden = true;
    this.mark.style.position = 'absolute';
    this.el.append(this.mark);
    this.el.addEventListener('focusin', (e) => { const c = this.columnOf(e.target); if (c >= 0) w.reveal(c); for (const p of this.parts) p.scrollLeft = 0; });
    w.zones.add({ el: this.el, over: (c, x) => this.over(c, x), out: () => { this.mark.hidden = true; }, drop: (c, x) => this.dropped(c, x) });
  }
  get height(): number { const { headHeight } = this.w.theme(); return this.levels * Math.round(headHeight * 0.85) + headHeight + (this.finding ? headHeight : 0); }
  private columnOf(t: EventTarget | null): number { for (const [c, el] of this.titles) if (el.contains(t as Node)) return c; for (const [c, el] of this.finds) if (el === t) return c; return -1; }

  /** Everything where it belongs. With `scrolled`, only that is new since the last time. */
  draw(spot: Spot, scrolled = false): void {
    const { w } = this, { columns } = w, theme = w.theme(), { headHeight } = theme, over = Math.round(headHeight * 0.85);
    this.spot = spot;
    // further than columns are made ahead, so that most frames only move what is there
    const seen = columns.inView(spot, 300);
    if (scrolled && columns.inView(spot, 1).every((c) => this.titles.has(c))) {
      this.inner[0].style.transform = `translateX(${-spot.left0}px)`;
      this.names(spot);
      return;
    }
    this.levels = columns.shown.reduce((n, c) => Math.max(n, columns.at(c).under.length), 0);
    const height = `${this.height}px`;
    if (this.el.style.height !== height) this.el.style.height = height;
    const split = [[spot.left, Math.max(0, spot.right - spot.left)], [0, spot.left], [spot.right, spot.width - spot.right]];
    this.parts.forEach((p, i) => { p.style.left = `${split[i][0]}px`; p.style.width = `${split[i][1]}px`; });
    this.inner[0].style.transform = `translateX(${-spot.left0}px)`;
    const top = this.levels * over, sort = w.sort(), start = (c: number) => { const { side } = columns.at(c); return spot.x[c] - (side === null ? spot.left - spot.left0 : side === 'left' ? 0 : spot.right); };
    const part = (side: Side) => this.inner[side === null ? 0 : side === 'left' ? 1 : 2];
    const busy = this.columnOf(document.activeElement);
    for (const [c, el] of this.titles) if (!seen.includes(c) && c !== busy) { el.remove(); this.titles.delete(c); this.sizers.get(c)?.remove(); this.sizers.delete(c); this.finds.get(c)?.parentElement!.remove(); this.finds.delete(c); }
    for (const c of seen) {
      const s = columns.at(c), el = this.titles.get(c) ?? this.title(c), name = w.sortName(c), i = sort.findIndex((x) => x.replace(/^-/, '') === name), down = i >= 0 && sort[i].startsWith('-');
      if (el.parentElement !== part(s.side)) part(s.side).append(el);
      at(el, start(c), top, s.width, headHeight);
      el.setAttribute('aria-colindex', String(columns.shown.indexOf(c) + 1));
      if (c === w.marks) { const box = el.querySelector('input'), n = w.picked(); if (box) { box.checked = n === 1; box.indeterminate = n === 2; } continue; }
      text(el.children[0], s.title);
      say(el, 'aria-label', s.title);
      say(el, 'aria-description', [...s.under, ...(w.filter(c) !== undefined ? ['filtered'] : [])].join(', '));
      text(el.children[1], i < 0 ? '' : `${down ? '↓' : '↑'}${sort.length > 1 ? i + 1 : ''}`);
      el.setAttribute('aria-sort', i < 0 ? 'none' : down ? 'descending' : 'ascending');
      el.classList.toggle('gn-filtered', w.filter(c) !== undefined);
      const sizer = this.sizers.get(c) ?? this.sizer(c);
      if (sizer.parentElement !== part(s.side)) part(s.side).append(sizer);
      at(sizer, s.side === 'right' ? start(c) - 4 : start(c) + s.width - 5, top, 9, headHeight);
      if (!this.finding || !w.canFilter(c)) continue;
      const input = this.finds.get(c) ?? this.find(c);
      if (input.parentElement!.parentElement !== part(s.side)) part(s.side).append(input.parentElement!);
      at(input.parentElement!, start(c), top + headHeight, s.width, headHeight);
      if (input !== document.activeElement) { const t = writeTest(w.filter(c), s.kind) ?? '(chosen values)'; if (input.value !== t) { input.value = t; input.classList.remove('gn-bad'); } }
    }
    // screen readers count columns in the order of the page. The title with the focus stays, as it would lose that
    const after = new Map<Element, Element | null>();
    for (const c of seen.toReversed()) {
      const el = this.titles.get(c)!, inner = el.parentElement!, want = after.get(inner) ?? null;
      let next = el.nextElementSibling;
      while (next !== null && !next.classList.contains('gn-title')) next = next.nextElementSibling;
      if (next !== want && c !== busy) inner.insertBefore(el, want);
      after.set(inner, el);
    }
    // headers over neighbours that share them
    const overs = new Map<string, HTMLElement>();
    for (let level = 0; level < this.levels; level++) {
      let i = 0;
      while (i < columns.shown.length) {
        const c = columns.shown[i], { under, side } = columns.at(c);
        if (under.length <= level) { i++; continue; }
        const way = under.slice(0, level + 1), id = way.join('\n');
        let j = i, wide = 0;
        while (j < columns.shown.length) { const d = columns.at(columns.shown[j]); if (d.side !== side || d.under.slice(0, level + 1).join('\n') !== id) break; wide += d.width; j++; }
        const x = start(c), key = `${level}|${columns.shown[i]}|${id}`;
        if (side !== null || (x + wide > spot.left0 - 300 && x < spot.left0 + spot.width + 300)) {
          const el = this.overs.get(key) ?? this.overHead(way, columns.order.filter((n) => columns.at(n).under.slice(0, way.length).join('\n') === id));
          if (el.parentElement !== part(side)) part(side).append(el);
          const can = columns.order.some((n) => columns.at(n).when !== undefined && columns.at(n).under.join('\n') === id), shut = columns.closed.has(id);
          text(el.children[0], way[level]);
          if (side === null) this.wide.set(el, [x, wide]); else this.wide.delete(el);
          text(el.children[1], can ? (shut ? '▸' : '▾') : '');
          // the headers under it name it: as one more header in the same row it would put their numbers out
          el.setAttribute('role', can ? 'button' : 'presentation');
          say(el, 'aria-label', can ? way[level] : '');
          say(el, 'aria-expanded', can ? String(!shut) : '');
          at(el, x, level * over, wide, over);
          overs.set(key, el);
        }
        i = j;
      }
    }
    for (const [key, el] of this.overs) if (overs.get(key) !== el) el.remove();
    this.overs = overs;
    this.names(spot);
  }
  /** Headers over columns that scroll, with where they are and how wide. */
  private readonly wide = new WeakMap<HTMLElement, [number, number]>();
  /** Keeps their names in view as long as they are. */
  private names(spot: Spot): void {
    for (const el of this.overs.values()) {
      const at = this.wide.get(el), name = el.children[0] as HTMLElement, cut = at ? `${Math.max(0, Math.min(spot.left0 - at[0], at[1] - 60))}px` : '';
      if (name.style.marginLeft !== cut) name.style.marginLeft = cut;
    }
  }

  private title(c: number): HTMLElement {
    const { w } = this, s = w.columns.at(c), el = make(`gn-title${s.end ? ' gn-end' : ''}`);
    el.setAttribute('role', 'columnheader');
    el.tabIndex = -1;
    this.titles.set(c, el);
    if (c === w.marks) {
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.setAttribute('aria-label', 'Select all rows');
      box.style.margin = '0 auto';
      box.addEventListener('change', () => w.pickAll(box.checked));
      if (s.title !== 'one') el.append(box);
      el.addEventListener('keydown', (e) => this.key(e, c));
      return el;
    }
    const more = make('gn-more', 'button') as HTMLButtonElement;
    more.type = 'button';
    more.tabIndex = -1;
    more.textContent = '⋮';
    more.setAttribute('aria-label', `Menu of ${s.title}`);
    el.append(document.createElement('span'), make('gn-sort', 'b'), more);
    more.addEventListener('click', (e) => { e.stopPropagation(); w.menu(c, more); });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); w.menu(c, el); });
    let dragged = false;
    el.addEventListener('pointerdown', (e) => { dragged = false; if (e.target !== more) w.zones.carry(e, c, w.columns.at(c).title, w.theme(), () => { dragged = true; }); });
    el.addEventListener('click', (e) => { if (dragged) return; if (e.altKey) w.chooseColumn(c, e.ctrlKey || e.metaKey); else w.sortBy(c, e.shiftKey || e.ctrlKey || e.metaKey); });
    el.addEventListener('keydown', (e) => this.key(e, c));
    return el;
  }
  private key(e: KeyboardEvent, c: number): void {
    const { w } = this, { columns } = w, side = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, i = columns.shown.indexOf(c), s = columns.at(c);
    if (e.target !== this.titles.get(c) && e.key !== 'ArrowDown') return;
    if (side !== 0 && e.altKey && !s.fixed) { s.width = Math.max(s.min, s.width + side * 10); s.flex = 0; w.changed(true); }
    else if (side !== 0 && e.shiftKey) { const to = columns.shown[i + side]; if (to !== undefined && !s.fixed) { const all = columns.order; columns.move([c], side < 0 ? to : all[all.indexOf(to) + 1] ?? null, columns.at(to).side); w.changed(true); this.focus(c); } }
    else if (side !== 0) this.focus(columns.shown[Math.max(0, Math.min(i + side, columns.shown.length - 1))]);
    else if (e.key === 'Home' || e.key === 'End') this.focus(columns.shown.at(e.key === 'Home' ? 0 : -1)!);
    else if (e.key === 'ArrowDown') { if (e.altKey) w.menu(c, this.titles.get(c)!); else w.down(c); }
    else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) w.menu(c, this.titles.get(c)!);
    else if (e.key === 'Enter' || e.key === ' ') { if (c === w.marks) return; if (e.ctrlKey) w.chooseColumn(c, false); else w.sortBy(c, e.shiftKey); }
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  /** Puts the focus on a title. */
  focus(c: number): void {
    this.w.reveal(c);
    if (this.spot) this.draw({ ...this.spot, x: this.spot.x });
    this.titles.get(c)?.focus({ preventScroll: true });
  }

  private sizer(c: number): HTMLElement {
    const { w } = this, el = make('gn-size');
    this.sizers.set(c, el);
    el.addEventListener('pointerdown', (e) => {
      const s = w.columns.at(c), was = s.width, { flex } = s, back = s.side === 'right' ? -1 : 1;
      e.stopPropagation();
      pull(e, { move: (m) => { s.flex = 0; s.width = Math.max(s.min, Math.round(was + back * (m.clientX - e.clientX))); w.changed(false); }, end: (m) => { if (m === null) { s.width = was; s.flex = flex; } w.changed(m !== null); } }, 1);
    });
    el.addEventListener('dblclick', () => w.autoSize([c]));
    return el;
  }
  private find(c: number): HTMLInputElement {
    const { w } = this, box = make('gn-find'), input = document.createElement('input'), s = w.columns.at(c);
    this.finds.set(c, input);
    input.setAttribute('aria-label', `Filter ${s.title}`);
    input.title = HINT[s.kind];
    let late = 0;
    const take = () => { clearTimeout(late); const t = readTest(input.value, s.kind); input.classList.toggle('gn-bad', t === undefined); if (t !== undefined) w.setFilter(c, t); };
    input.addEventListener('input', () => { clearTimeout(late); late = window.setTimeout(take, 250); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') take(); else if (e.key === 'ArrowDown') { take(); w.down(c); } else if (e.key === 'Escape') { input.value = ''; take(); } else return; e.preventDefault(); });
    box.append(input);
    return input;
  }
  private overHead(way: string[], columns: number[]): HTMLElement {
    const { w } = this, el = make('gn-over'), id = way.join('\n');
    el.append(document.createElement('span'), document.createElement('b'));
    const toggle = () => { if (!w.columns.order.some((n) => w.columns.at(n).when !== undefined && w.columns.at(n).under.join('\n') === id)) return; if (!w.columns.closed.delete(id)) w.columns.closed.add(id); w.changed(true); };
    let dragged = false;
    el.addEventListener('click', () => { if (!dragged) toggle(); });
    el.addEventListener('pointerdown', (e) => { dragged = false; pull(e, { ghost: way.at(-1), theme: w.theme(), start: () => { dragged = true; }, move: (m) => { this.over(columns[0], m.clientX, columns); }, end: (m) => { this.mark.hidden = true; if (m) this.dropped(columns[0], m.clientX, columns); } }); });
    return el;
  }

  /** Where columns would go: in front of which one, on which side. */
  private target(x: number): { before: number | null; side: Side; x: number } | null {
    const { spot, w: { columns } } = this;
    if (!spot) return null;
    const px = x - this.el.getBoundingClientRect().left, shown = columns.shown.filter((c) => !columns.at(c).fixed), hit = shown.find((c) => px >= spot.x[c] && px < spot.x[c] + columns.at(c).width && (columns.at(c).side !== null || (px >= spot.left && px < spot.right)));
    if (hit === undefined) { const last = shown.at(-1); return last === undefined ? null : { before: null, side: columns.at(last).side, x: spot.x[last] + columns.at(last).width }; }
    const { side, width } = columns.at(hit), after = px > spot.x[hit] + width / 2, all = columns.order.filter((c) => columns.at(c).side === side);
    return { before: after ? all[all.indexOf(hit) + 1] ?? null : hit, side, x: spot.x[hit] + (after ? width : 0) };
  }
  private over(c: number, x: number, all = [c]): boolean {
    const t = this.target(x), { columns } = this.w;
    if (t === null || columns.at(c).fixed) return false;
    const r = this.el.getBoundingClientRect(), edge = 40, { spot } = this;
    if (spot && x - r.left > spot.right - edge) this.w.scrollBy(12); else if (spot && x - r.left < spot.left + edge) this.w.scrollBy(-12);
    this.mark.hidden = t.before !== null && all.includes(t.before);
    at(this.mark, Math.max(0, t.x - 1), 0, 2, this.height);
    return true;
  }
  private dropped(c: number, x: number, all = [c]): void {
    const t = this.target(x);
    if (t === null || (t.before !== null && all.includes(t.before))) return;
    const { columns } = this.w;
    // the group column stays the first of its side
    columns.move(all, t.before, t.side);
    for (const i of all) columns.at(i).hidden = false;
    this.w.changed(true);
  }
  /** Lets go of titles of columns that are no more. */
  reset(): void { for (const m of [this.titles, this.sizers]) { for (const el of m.values()) el.remove(); m.clear(); } for (const el of this.finds.values()) el.parentElement!.remove(); this.finds.clear(); }
}
