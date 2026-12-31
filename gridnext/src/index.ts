import { isDetail } from '../../src/engine';
import { Clip } from './clip';
import { Columns, type Shape, type Side, type Spot } from './columns';
import type { Cells, ColumnSpec, Frame, GroupLine, Kind, Lists, State, Stats, Test, Total } from './core';
import { pull, Zones } from './drag';
import { filterForm } from './filter';
import { Hand, type Change, type Desk, type EditRule, type OwnEditor } from './hand';
import { Head } from './head';
import { Layer, make, type Block, type Fill, type Place } from './layer';
import { Popups, type Entry, type Item } from './menu';
import { Painter, valueOf, type Body, type LineLook } from './paint';
import { Foot, GroupBar, SideBar, type Board, type Panel } from './panel';
import { Rows } from './rows';
import { csv, download, excel, type CsvOptions, type ExcelOptions, type FileData } from './save';
import type { Answer, Ask, Source } from './serve';
import { addStyles, applyTheme, followsSystem, onSystem, themeOf, type Theme, type ThemeChoice } from './theme';

export { COMPACT, DARK, LIGHT } from './theme';
export { remote, type Page, type Query, type RemoteOptions } from './remote';
export type { Ask, Answer, CsvOptions, Entry, ExcelOptions, Fill, Item, Kind, Lists, OwnEditor, Panel, Source, Stats, Test, Theme, ThemeChoice, Total };

export interface Column {
  type?: Kind;
  title?: string; width?: number; min?: number;
  /** Takes this share of the room that is left. */
  flex?: number;
  pin?: 'left' | 'right';
  hidden?: boolean;
  /** The header over it, or several from the top. */
  under?: string | string[];
  /** Only shows while that header is open, or closed. */
  when?: 'open' | 'closed';
  /** What groups show of it. */
  total?: Total;
  /** Totals to choose from in the menu. */
  totals?: Total[];
  /** Only asked for values on screen. */
  format?(value: any): string;
  color?(value: any): string | undefined;
  /** The color behind a value. */
  back?(value: any): string | undefined;
  /** Fills an element with what the cell is to show, each time its value changes. The element may have been another row's before. */
  cell?: Fill;
  /** Lights up when its value changes. */
  flash?: boolean;
  /** Breaks long texts into lines, as many as the row has room for. */
  wrap?: boolean;
  tip?: boolean | ((value: any, key: string) => string | null);
  /** Lets the user change it. */
  edit?: boolean;
  /** Makes a value of what was typed. Nothing, or NaN, leaves the cell as it was. */
  parse?(text: string): any;
  /** The only values there are to choose from. */
  choices?: string[] | ((key: string) => string[]);
  /** Edits in a box with several lines. */
  long?: boolean;
  editor?: OwnEditor;
  /** Says what is wrong with a value. The editor stays open until nothing is. */
  check?(value: any, key: string): string | undefined | void;
  /** Lets totals be changed, and says how the rows of the group share the new one. */
  spread?: 'ratio' | 'even' | 'add' | 'set';
  sort?: false; filter?: false; group?: false;
  /** Names of functions that the page's own worker gives to `serve`. */
  compute?: string; compare?: string;
}
/** The user changed a cell. */
export interface Edited { key: string; column: string; value: any; old: any }
/** A cell, with a null key for groups. */
export interface At { key: string | null; column: string; value: any; group: GroupLine | null }
export interface Dropped { keys: string[]; /** The row they were dropped at, if any. */ at: string | null; where: 'before' | 'after' | 'inside'; /** What they have to have to belong there. */ set: Record<string, any> }
/** What can be set at any time. */
export interface Settings extends Partial<Omit<State, 'sort' | 'grand' | 'open'>> {
  /** Names of columns, with a minus in front for the highest first. */
  sort?: string | string[];
  /** How many levels of groups start open. */
  open?: number;
  /** A line with the totals of all rows, which stays in view. */
  grand?: boolean | 'top' | 'bottom';
  /** Rows that stay above or below all others. */
  top?: Record<string, any>[]; bottom?: Record<string, any>[];
}
/** How a user left a grid. */
export interface Saved {
  columns: { name: string; width: number; flex: number; hidden: boolean; pin: Side }[]; closed: string[];
  sort: string[]; group: string[]; filter: Record<string, Test>; totals: Record<string, Total>; pivot: string[]; search: string; page: State['page'];
}
export interface Options extends Settings {
  /** The column that tells rows apart. */
  key: string;
  columns: Record<string, Column | Kind>;
  /** Lists by column, or a list of rows. */
  data?: Lists | Record<string, any>[];
  theme?: ThemeChoice;
  /** What the cells are: elements, or drawn on a canvas. Elements if not set. */
  body?: 'html' | 'canvas';
  /** Where the worker's script is, if not beside this one, or what stands in for one. */
  worker?: string | URL | Source;
  /** The column with the groups. */
  groups?: { title?: string; width?: number; pin?: 'left' | 'right' };
  /** Leaves columns in place that rows are grouped by. */
  keepGrouped?: boolean;
  /** Groups stay at the top while what is in them scrolls. On if not set. */
  sticky?: boolean;
  /** Boxes to select rows by. On if rows can be selected. */
  boxes?: boolean;
  /** Has a click on a row select it. */
  clickSelects?: boolean;
  /** Lets rows be dragged. A function hears where they went, and answers false to have them stay. */
  drag?: boolean | ((to: Dropped) => boolean | void);
  /** Rows were dropped outside of the grid. */
  dropped?(keys: string[], e: PointerEvent): void;
  /** How whole rows look, going by some of their values. */
  row?: { uses: string[]; back?(get: (column: string) => any): string | undefined; color?(get: (column: string) => any): string | undefined };
  /** What rows open to. Give back a function to be called when it goes. */
  detail?: { height: number; fill(el: HTMLElement, key: string): (() => void) | void };
  /** A row below the titles to type filters in. */
  filterRow?: boolean;
  /** A bar to drag columns to, to group by them. */
  bar?: boolean;
  side?: boolean | Panel[];
  /** Counts, sums and pages below the rows. A function adds something of its own. */
  status?: boolean | ((el: HTMLElement) => void);
  pageSizes?: number[];
  /** Menus on titles and cells. A function gets the entries, and gives back those to show. */
  menu?: boolean | ((entries: Entry[], at: { column: string; cell: At | null }) => Entry[]);
  /** The handle to fill cells from others. On if something can be edited. */
  fill?: boolean;
  /** How many changes can be undone. */
  undo?: number;
  /** Keeps changes until `commit` or `rollback`. */
  hold?: boolean;
  /** What the grid is called, for screen readers. */
  title?: string;
  /** What to show while there are no rows. */
  empty?: string;
  state?: Partial<Saved>;
  /** Called before a change of the user is made. Answer false to have it left. */
  edited?(change: Edited): boolean | void;
  clicked?(at: At, e: MouseEvent): void;
  chosen?(at: At | null): void;
  /** Rows were selected, or are not any more. */
  picked?(count: number): void;
  /** The user sorted, grouped, moved a column or something like it. */
  changed?(): void;
  /** Called with what was drawn, after each time. */
  drawn?(info: { first: number; total: number; cells: number; blank: number; took: number }): void;
  failed?(what: string): void;
}

export interface Grid {
  readonly element: HTMLElement;
  /** Adds rows, or changes those with the same keys. Columns that are left out stay as they are. */
  update(data: Lists | Record<string, any>[]): void;
  remove(keys: string[]): void;
  /** Puts rows in front of another one or behind it. */
  move(keys: string[], to: string, after?: boolean): void;
  set(settings: Settings): void;
  /** What is set now. */
  readonly settings: Readonly<State>;
  /** Goes to a line, or to a row by its key. */
  scrollTo(to: number | string): Promise<void>;
  /** Shows a column. */
  scrollToColumn(name: string): void;
  /** Rows as they are now, by their keys, and null for those that are not there. */
  get(keys: string[]): Promise<(Record<string, any> | null)[]>;
  /** Lines as they show, in order. */
  lines(from?: number, to?: number): Promise<{ key: string | null; group: GroupLine | null; values: Record<string, any> }[]>;
  /** The different values of a column with how many rows have each, or null when there are too many. */
  values(column: string): Promise<[any, number][] | null>;
  /** Opens or closes all groups, or those above some level. */
  unfold(open: boolean | number): void;
  detail(key: string, open?: boolean): void;
  select(what: { keys: string[]; on?: boolean } | 'all' | 'none'): void;
  selected(): Promise<string[]>;
  /** Changes how a column shows. */
  column(name: string, how: Partial<Pick<Column, 'title' | 'width' | 'flex' | 'hidden'>> & { pin?: Side }): void;
  /** Puts columns in this order. Those that are not named go behind. */
  arrange(names: string[]): void;
  /** Columns as they show, from left to right. */
  shown(): string[];
  /** Makes columns as wide as what is in them. */
  autoSize(names?: string[]): void;
  /** Makes all columns fit. */
  fit(): void;
  choose(key: string, column: string): void;
  edit(key: string, column: string): Promise<boolean>;
  copy(titles?: boolean): Promise<string>;
  paste(text: string): Promise<void>;
  undo(): boolean; redo(): boolean;
  hold(): void;
  /** Tells `edited` of all that was held. */
  commit(): void;
  rollback(): void;
  csv(options?: CsvOptions): Promise<string>;
  excel(options?: ExcelOptions): Promise<Blob>;
  /** The data of a sheet, for a file with several of them: `excelOf([a, b])`. */
  sheet(options?: ExcelOptions): Promise<Sheet>;
  theme(choice: ThemeChoice): void;
  save(): Saved;
  restore(state: Partial<Saved>): void;
  /** What is at a place on the page. */
  at(x: number, y: number): At | null;
  /** Where a cell is on the page and what it shows, or null while it is not on screen. For tests of pages. */
  cell(key: string, column: string): { text: string; rect: DOMRect } | null;
  /** Has cells that the page fills, and colors, looked at again. */
  refresh(): void;
  /** Fulfilled when all that was asked so far is on screen. */
  settled(): Promise<void>;
  destroy(): void;
}
export interface Sheet { data: FileData; options?: ExcelOptions }
export const excelOf = (sheets: Sheet[]): Blob => excel(sheets);

/** Browsers stop at some height of an element. Beyond this one, the scrollbar goes through the lines in bigger steps. */
const TALLEST = 15_000_000;
const TOTALS: Record<Kind, Total[]> = { number: ['sum', 'avg', 'min', 'max', 'count', 'first', 'last'], date: ['min', 'max', 'count', 'first', 'last'], bool: ['count', 'sum'], text: ['count', 'first', 'last'] };
const STATE = ['group', 'filter', 'totals', 'pivot', 'tree', 'label', 'having', 'search', 'foot', 'skipSingle', 'skipBlank', 'page', 'select', 'open'] as const;
const listed = (x: string | string[] | undefined): string[] => (x === undefined ? [] : typeof x === 'string' ? [x] : x);
const day = (v: number) => new Date(v).toISOString().slice(0, 10);
/** Without what adding up leaves far behind the point. */
const plain = (v: number) => String(Number(v.toPrecision(14)));
const number = (v: any): number => (v == null || v === '' ? NaN : typeof v === 'string' ? (Number.isNaN(Number(v)) ? Date.parse(v) : Number(v)) : Number(v));

export function createGrid(host: HTMLElement, { data: start, ...options }: Options): Grid {
  const names = Object.keys(options.columns), given = names.map((name): Column => { const c = options.columns[name]; return typeof c === 'string' ? { type: c } : c; });
  const kinds = given.map((c) => c.type ?? 'text'), GROUP = names.length, MARKS = GROUP + 1;
  const columns = new Columns(), popups = new Popups(() => theme), zones = new Zones();
  let theme = themeOf(options.theme), themed: ThemeChoice = options.theme ?? 'light', endTheme = () => {};
  const shape = (name: string, c: Column, kind: Kind): Shape => ({
    name, title: c.title ?? name, kind, width: c.width ?? 120, min: c.min ?? 40, flex: c.flex ?? 0, side: c.pin ?? null, hidden: c.hidden ?? false,
    end: kind === 'number' || kind === 'date', under: listed(c.under), when: c.when, format: c.format ?? (kind === 'date' ? day : kind === 'number' ? plain : String), color: c.color, back: c.back, wrap: c.wrap, flash: c.flash, html: c.cell !== undefined, box: kind === 'bool' && !c.format,
  });
  const canDrag = options.drag !== undefined && options.drag !== false, grip = canDrag;
  const { groups: own = {} } = options;
  columns.add(MARKS, { ...shape('(marks)', { title: 'Select', width: grip ? 48 : 34, pin: 'left' }, 'text'), min: 20, fixed: true });
  columns.add(GROUP, shape('(group)', { title: own.title ?? 'Group', width: own.width ?? 220, pin: own.pin ?? (given.some((c) => c.pin === 'left') ? 'left' : undefined) }, 'text'));
  given.forEach((c, i) => columns.add(i, shape(names[i], c, kinds[i])));

  // ── what is set ──

  const state: State = {
    sort: listed(options.sort), group: options.group ?? [], filter: options.filter ?? {}, open: options.open ?? 0, totals: options.totals ?? Object.fromEntries(given.flatMap((c, i) => (c.total ? [[names[i], c.total]] : []))),
    pivot: options.pivot ?? [], tree: options.tree ?? null, label: options.label ?? null, having: options.having ?? {}, search: options.search ?? '', foot: options.foot ?? null, grand: !!options.grand,
    skipSingle: options.skipSingle ?? false, skipBlank: options.skipBlank ?? false, page: options.page ?? null, select: options.select ?? null,
  };
  let grandAt = options.grand === 'top' ? 'top' : 'bottom', tops = options.top ?? [], bottoms = options.bottom ?? [];

  // ── what is on the page ──

  const root = make('gridnext'), middle = make('gn-middle'), main = make('gn-main'), scroller = make('gn-scroll'), space = make(''), said = make('gn-said'), note = make('gn-note');
  /** For how wide texts are. */
  const pen = document.createElement('canvas').getContext('2d')!;
  root.setAttribute('role', 'grid');
  root.setAttribute('aria-multiselectable', 'true');
  if (options.title) root.setAttribute('aria-label', options.title);
  said.setAttribute('aria-live', 'polite');
  note.textContent = options.empty ?? 'No rows';
  note.hidden = true;
  const fills = new Map(given.flatMap((c, i): [number, Fill][] => (c.cell ? [[i, c.cell]] : [])));
  const layer = new Layer(theme, columns, options.body === 'canvas' ? fills : new Map(), options.detail ? options.detail.fill.bind(options.detail) : null);
  space.style.minHeight = '100%';
  space.append(layer.root);
  scroller.append(space);
  // the lines that scroll, the groups that stay over them, and the lines above and below
  const parts = [0, 1, 2, 3].map((): { el: HTMLElement; painter: Body; height: number } => {
    if (options.body !== 'canvas') { const rows = new Rows(theme, columns, GROUP, MARKS, grip); return { el: rows.el, painter: rows, height: 0 }; }
    const el = document.createElement('canvas');
    return { el, painter: new Painter(el.getContext('2d', { alpha: false })!, theme, columns, GROUP, MARKS, grip), height: 0 };
  });
  const [body, stuck, upper, lower] = parts.map((p) => p.el), painters = parts.map((p) => p.painter), painter = painters[0];
  stuck.classList.add('gn-stuck');
  lower.classList.add('gn-lower');
  for (const p of painters.slice(1)) p.flat = true;
  if (painter instanceof Rows) painter.fills = fills;
  /** What the page filled in a cell. */
  const filled = (c: number, key: string) => (painter instanceof Rows ? painter.own(c, key) : layer.cell(c, key));
  const { opened } = layer;
  if (options.row) {
    const { uses, back, color } = options.row, look = (f: typeof back) => (f ? (get: (c: number) => any) => f((name) => get(names.indexOf(name))) : undefined);
    painter.line = { uses: uses.map((n) => names.indexOf(n)), back: look(back), color: look(color) } as LineLook;
  }

  const source: Source = options.worker !== undefined && typeof options.worker === 'object' && 'postMessage' in options.worker ? options.worker
    // written out in full, as that is how bundlers find the file
    : (options.worker === undefined ? new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }) : new Worker(options.worker as string | URL, { type: 'module' })) as unknown as Source;
  let asked = 0, got: Extract<Answer, { frame: any }> | null = null, fresh = false, over = false, viewed = '', planned = 0, later = 0;
  let inWidth = 0, inHeight = 0, scale = 1, top = 0, left = 0, stale = true, spot: Spot = columns.spot(0, 0), sticky: number[] = [], pickedCount = 0;
  const waiting: { asked: number; looked: boolean; done(): void }[] = [], answers = new Map<number, { done(x: any): void; fail(e: Error): void }>();
  let questions = 0;
  const ask = (m: Ask, move: Transferable[] = []): number => { if (!over) { if (m.do !== 'seen') asked++; source.postMessage(m, move); } return asked; };
  const query: Desk['query'] = (what, ...of) => new Promise((done, fail) => { const id = ++questions; answers.set(id, { done, fail }); ask({ do: 'ask', id, what, of }); });
  const plan = () => { if (!over) planned ||= requestAnimationFrame(draw); };
  const failed = (what: string) => { if (options.failed) options.failed(what); else console.error(`gridnext: ${what}`); };

  // ── where things are ──

  const rowsAbove = () => tops.length + (state.grand && grandAt === 'top' ? 1 : 0), rowsBelow = () => bottoms.length + (state.grand && grandAt === 'bottom' ? 1 : 0);
  const bodyHeight = () => Math.max(0, inHeight - rowsBelow() * theme.rowHeight), tall = () => (got?.frame.total ?? 0) * theme.rowHeight;
  /** How many pixels of lines one of the scrollbar stands for. */
  const step = () => (tall() <= TALLEST ? 1 : (tall() - bodyHeight()) / (TALLEST - bodyHeight()));
  const place = (): Place => ({ spot, top, body: bodyHeight() });
  const goTo = (to: number) => { top = Math.max(0, Math.min(to, tall() - bodyHeight())); scroller.scrollTop = top / step(); plan(); };

  /** What is set without the grid's own columns, which come and go with it. */
  function arrange(): void {
    const byTree = state.tree !== null, pivoted = !byTree && state.pivot.length > 0, grouped = byTree || pivoted || state.group.length > 0;
    // only rows of a tree can be open or closed
    root.setAttribute('role', grouped ? 'treegrid' : 'grid');
    names.forEach((name, i) => { const c = columns.at(i); c.away = pivoted || (!byTree && !options.keepGrouped && state.group.includes(name)); c.count = state.totals[name] === 'count'; });
    const g = columns.at(GROUP), narrow = !grouped && options.detail !== undefined;
    g.away = !grouped && !narrow;
    g.title = narrow ? '' : own.title ?? 'Group';
    if (narrow) g.width = g.min; else if (g.width === g.min) g.width = own.width ?? 220;
    columns.at(MARKS).away = !((state.select !== null && options.boxes !== false) || grip);
    columns.at(MARKS).title = state.select === 'many' && options.boxes !== false ? 'Select' : 'one';
    painter.details = options.detail && !byTree ? { open: opened, level: state.group.length } : null;
    stale = true;
    plan();
  }
  /** Columns that pivoting made come and go. */
  function setPivots(list: NonNullable<Frame['pivots']>): void {
    const now = new Set(list.map((p) => p.index)), one = Object.keys(state.totals).length === 1;
    for (let i = MARKS + 1; i < columns.all.length; i++) if (columns.all[i] && !now.has(i)) columns.drop(i);
    for (const { index, name, path, of } of list) {
      const like = columns.at(of), old = columns.all[index], count = state.totals[names[of]] === 'count';
      columns.add(index, { ...like, side: null, hidden: false, width: like.width, flex: 0, when: undefined, ...(old ? { width: old.width, side: old.side, hidden: old.hidden } : {}), name, title: one ? path[path.length - 1] : like.title, under: one ? path.slice(0, -1) : path, away: false, html: false, flash: like.flash, kind: count ? 'number' : like.kind, end: count || like.end, count });
    }
    const made = list.map((p) => p.index);
    columns.order = [...columns.order.filter((i) => !now.has(i)), ...made];
    head.reset();
    stale = true;
  }

  /** Puts everything in its place. How wide the rows are may change with it, and so what fits. */
  function fit(): void {
    const { rowHeight } = theme, px = (n: number) => `${n}px`, put = (el: HTMLElement, what: 'top' | 'height' | 'width' | 'bottom', v: string) => { if (el.style[what] !== v) el.style[what] = v; };
    scale = devicePixelRatio || 1;
    for (let k = 0; k < 3; k++) {
      columns.layout(inWidth || root.clientWidth);
      place1();
      head.draw(spot);
      put(scroller, 'top', px(head.height + rowsAbove() * rowHeight));
      put(scroller, 'bottom', '0px');
      put(space, 'width', px(columns.width));
      put(space, 'height', px(Math.min(tall(), TALLEST) + rowsBelow() * rowHeight));
      const w = scroller.clientWidth, same = w === inWidth;
      inWidth = w;
      inHeight = scroller.clientHeight;
      if (same) break;
    }
    put(layer.root, 'width', px(inWidth));
    put(layer.root, 'height', px(bodyHeight()));
    size(0, head.height + rowsAbove() * rowHeight, bodyHeight());
    size(2, head.height, rowsAbove() * rowHeight);
    size(3, head.height + rowsAbove() * rowHeight + bodyHeight(), rowsBelow() * rowHeight);
    root.setAttribute('aria-colcount', String(columns.shown.length));
    stale = false;
  }
  function place1(): void { left = Math.round(scroller.scrollLeft * scale) / scale; spot = columns.spot(left, inWidth || root.clientWidth); }
  function size(i: number, y: number, height: number): void {
    const { el: c } = parts[i], w = Math.round(inWidth * scale), h = Math.round(height * scale);
    parts[i].height = height;
    // among what scrolls, elements are where that starts
    c.style.top = `${i === 0 && options.body !== 'canvas' ? 0 : y}px`;
    c.style.display = height > 0 ? 'block' : 'none';
    if (!(c instanceof HTMLCanvasElement)) return;
    if (c.width === w && c.height === h) return;
    c.width = w;
    c.height = h;
    c.style.width = `${inWidth}px`;
    c.style.height = `${height}px`;
    painters[i].forget();
  }

  /** Asks for a screen more in each direction, so that scrolling does not have to wait. */
  function look(): void {
    const lines = Math.ceil(bodyHeight() / theme.rowHeight) + 1, first = Math.max(0, Math.floor(top / theme.rowHeight) - lines);
    const some = new Set(columns.inView(spot, 400).filter((c) => c !== GROUP && c !== MARKS));
    for (const c of painter.line?.uses ?? []) some.add(c);
    if (hand.column >= 0 && hand.column !== GROUP && columns.all[hand.column]) some.add(hand.column);
    const list = [...some].sort((a, b) => a - b), id = `${first},${lines},${list}`;
    if (id === viewed) return;
    viewed = id;
    ask({ do: 'view', view: { first, count: lines * 3, columns: list } });
  }

  // ── lines that stay ──

  interface Kept { get(c: number): any; group: GroupLine | null; key: string | null; line: number }
  const isBool = (c: number) => columns.at(c).kind === 'bool';
  /** Draws some lines in a part of their own. */
  function strip(i: number, lines: Kept[]): void {
    if (lines.length === 0 || parts[i].height === 0) return;
    const some = columns.inView(spot).filter((c) => c !== GROUP && c !== MARKS), numbers = new Float64Array(lines.length * some.length).fill(NaN), texts: Frame['texts'] = {}, groups: Frame['groups'] = {};
    lines.forEach((l, n) => { if (l.group) groups[n] = l.group; });
    some.forEach((c, k) => {
      if (columns.at(c).kind === 'text') texts[c] = lines.map((l) => { const v = l.get(c); return v == null ? null : String(v); });
      else lines.forEach((l, n) => { numbers[n * some.length + k] = number(l.get(c)); });
    });
    const frame: Frame = { first: 0, total: lines.length, columns: some, lines: Int32Array.from(lines, (l) => l.line), keys: lines.map((l) => l.key), marks: [], numbers, texts, groups, parents: null, outer: [], grand: null, picked: null, counts: got!.frame.counts };
    painters[i].draw({ frame, top: 0, spot, height: lines.length * theme.rowHeight, scale, now: 0 });
  }
  const given1 = (rows: Record<string, any>[]): Kept[] => rows.map((r) => ({ get: (c) => (c < GROUP ? r[names[c]] : null), group: null, key: null, line: 0 }));
  function grandLine(frame: Frame): Kept[] {
    const { grand } = frame;
    if (!state.grand) return [];
    return [{ line: -1, key: null, group: { key: '', level: 0, size: 0, open: false, foot: true }, get: (c) => { const k = frame.columns.indexOf(c); return grand === null || k < 0 ? null : frame.texts[c] ? grand.texts[c] : grand.numbers[k]; } }];
  }
  /** The groups that the line at the top is in, as lines. */
  function stickyLines(frame: Frame): number[] {
    const { parents, first, lines, groups } = frame, { rowHeight } = theme, list: number[] = [];
    if (options.sticky === false || parents === null) return list;
    const up = (line: number) => { const i = line - first; return i >= 0 && i < lines.length ? parents[i] : frame.outer.find((o) => o.at === line)?.parent ?? -1; };
    for (;;) {
      const y = top + list.length * rowHeight, line = Math.floor(y / rowHeight), g = groups[line - first], chain: number[] = g && g.open && !g.foot && !g.leaf && line * rowHeight < y ? [line] : [];
      if (line < first || line >= first + lines.length) break;
      for (let p = up(line); p >= 0; p = up(p)) chain.unshift(p);
      if (chain.length <= list.length || list.some((x, i) => x !== chain[i])) break;
      list.push(chain[list.length]);
      if (list.length * rowHeight > bodyHeight() / 2) break;
    }
    return list;
  }
  function stickyKept(frame: Frame): Kept[] {
    return sticky.flatMap((line): Kept[] => {
      const i = line - frame.first, out = frame.outer.find((o) => o.at === line);
      if (i >= 0 && i < frame.lines.length) return [{ line: frame.lines[i], key: frame.keys[i], group: frame.groups[i], get: (c) => { const k = frame.columns.indexOf(c); return k < 0 ? null : valueOf(frame, i, c, k, isBool(c)); } }];
      return out ? [{ line: out.line, key: null, group: out.group, get: (c) => { const k = frame.columns.indexOf(c); return k < 0 ? null : frame.texts[c] ? out.texts[c] : out.numbers[k]; } }] : [];
    });
  }

  function draw(): void {
    planned = 0;
    if (over || root.clientWidth === 0) return;
    if (scale !== (devicePixelRatio || 1)) stale = true;
    if (stale) fit();
    if (got !== null) {
      const h = `${Math.min(tall(), TALLEST) + rowsBelow() * theme.rowHeight}px`;
      if (space.style.height !== h) fit();
      top = Math.max(0, Math.min(top, tall() - bodyHeight()));
    }
    // whole pixels of the canvas, so that what is there can be moved
    top = Math.round(top * scale) / scale;
    const was = left;
    place1();
    if (was !== left) head.draw(spot, true);
    // what is in view is only asked for here, also when it changed before someone began to wait
    const before = asked;
    look();
    for (const w of waiting) if (!w.looked) { w.looked = true; if (asked !== before) w.asked = asked; }
    const frame = got?.frame ?? null, now = performance.now();
    const above = rowsAbove();
    painter.place = (line) => line + 2 + above;
    painter.draw({ frame, top, spot, height: bodyHeight(), scale, now });
    if (frame === null) return;
    sticky = stickyLines(frame);
    size(1, head.height + rowsAbove() * theme.rowHeight, sticky.length * theme.rowHeight);
    const count = String(frame.total + above + rowsBelow() + 1);
    if (root.getAttribute('aria-rowcount') !== count) root.setAttribute('aria-rowcount', count);
    parts[1].painter.place = (i) => (sticky[i] ?? 0) + 2 + above;
    parts[3].painter.place = (i) => i + 2 + above + frame.total;
    strip(1, stickyKept(frame));
    strip(2, [...(grandAt === 'top' ? grandLine(frame) : []), ...given1(tops)]);
    strip(3, [...given1(bottoms), ...(grandAt === 'bottom' ? grandLine(frame) : [])]);
    layer.update(frame, place());
    hand.follow(frame, got!.asked, place());
    if (fresh) {
      fresh = false;
      ask({ do: 'seen' });
      foot?.draw(frame);
      note.hidden = frame.total > 0;
      if (frame.counts.picked !== pickedCount) { pickedCount = frame.counts.picked; options.picked?.(pickedCount); }
      if (state.select) head.draw(spot);
      sums();
    }
    options.drawn?.({ first: Math.floor(top / theme.rowHeight), total: frame.total, cells: painter.cells, blank: painter.blank, took: got!.took });
    if (painter.fading && !later) later = window.setTimeout(() => { later = 0; plan(); }, 70);
    while (waiting.length > 0 && waiting[0].asked <= got!.asked) waiting.shift()!.done();
  }

  source.onmessage = ({ data }: { data: Answer }) => {
    if (over) return;
    if ('error' in data) { const a = data.id === undefined ? undefined : answers.get(data.id); if (a) { answers.delete(data.id!); a.fail(new Error(data.error)); } else failed(data.error); return; }
    if ('result' in data) { answers.get(data.id)?.done(data.result); answers.delete(data.id); return; }
    got = data;
    fresh = true;
    if (data.frame.pivots) setPivots(data.frame.pivots);
    plan();
  };

  // ── changes by the user ──

  let holding = options.hold ?? false;
  const held = new Map<string, Change>();
  const send = (changes: Change[]) => {
    const keys = new Map<string, number>(), at = (key: string) => { let i = keys.get(key); if (i === undefined) keys.set(key, i = keys.size); return i; };
    const rows = Uint32Array.from(changes, (c) => at(c.key));
    // rows may have been removed meanwhile, and do not come back by this
    ask({ do: 'change', cells: { keys: [...keys.keys()], rows, columns: Uint16Array.from(changes, (c) => c.column), numbers: Float64Array.from(changes, (c) => (kinds[c.column] === 'text' ? NaN : number(c.value))), texts: changes.map((c) => (kinds[c.column] !== 'text' || c.value == null ? null : String(c.value))), known: true } });
  };
  const allowed = (c: Change) => options.edited?.({ key: c.key, column: names[c.column], value: c.value, old: c.old }) !== false;
  function write(changes: (Change & { undoing?: boolean })[]): void {
    const some = holding ? changes : changes.filter(allowed);
    if (some.length === 0) return;
    if (!some[0].undoing) clip.keep(some);
    if (holding) for (const c of some) {
      const id = `${c.column}|${c.key}`, old = held.has(id) ? held.get(id)!.old : c.old;
      if (Object.is(old, c.value)) { held.delete(id); painter.dim(c.key, c.column); } else { held.set(id, { ...c, old }); painter.light(c.key, c.column, Infinity); }
    }
    send(some);
  }
  function release(take: boolean): void {
    const all = [...held.values()], back = take ? all.filter((c) => !allowed(c)) : all;
    held.clear();
    holding = options.hold ?? false;
    for (const c of all) painter.dim(c.key, c.column);
    if (back.length > 0) send(back.map((c) => ({ ...c, value: c.old })));
    clip.forget();
    plan();
  }

  const rules = given.map((c, i): EditRule => ({ editable: c.edit ?? false, kind: kinds[i], long: c.long ?? false, parse: c.parse, choices: c.choices, editor: c.editor, check: c.check, spread: c.spread }));
  const never: EditRule = { editable: false, kind: 'text', long: false };
  const clip: Clip = new Clip(() => desk, () => hand.ranges.map((r, i) => ({ columns: hand.columnsOf(r), block: hand.block(i), marks: [i * 2, i * 2 + 1] as [number, number] })).filter((r) => r.columns.length > 0), options.undo ?? 50);
  /** How many of the groups that a line is in stay above it. */
  const over1 = (line: number) => { const f = got?.frame; if (!f?.parents || options.sticky === false) return 0; let n = 0; for (let p = f.parents[line - f.first] ?? -1; p >= 0 && n < 20; n++) p = f.parents[p - f.first] ?? f.outer.find((o) => o.at === p)?.parent ?? -1; return line - f.first in f.parents ? n : state.group.length; };
  const desk: Desk = {
    scroller, layer, columns, clip, filled, group: GROUP, marks: MARKS, picks: state.select !== null,
    fills: options.fill ?? given.some((c) => c.edit),
    theme: () => theme, rule: (c) => rules[c] ?? never, frame: () => got?.frame ?? null, place: () => (got ? place() : null), ask, query, plan, write,
    reveal(line, column) {
      const { rowHeight } = theme, y = line * rowHeight, roof = over1(line) * rowHeight;
      if (y - roof < top) goTo(y - roof); else if (y + rowHeight > top + bodyHeight()) goTo(y + rowHeight - bodyHeight());
      if (columns.shown.includes(column)) { const to = columns.reach(column, scroller.scrollLeft, inWidth); if (to !== scroller.scrollLeft) { scroller.scrollLeft = to; plan(); } }
    },
    up: (column) => head.focus(column),
    menu: (at) => cellMenu(at),
    detail(key) { if (!options.detail) return false; toggleDetail(key); return true; },
    // the same words again would not be read
    say: (text) => { said.textContent = said.textContent === text ? `${text}\u200b` : text; },
    chosen: () => { options.chosen?.(here()); sums(); },
  };
  Object.defineProperty(desk, 'picks', { get: () => state.select !== null });
  const hand: Hand = new Hand(desk);
  const here = (): At | null => { const v = hand.column < 0 ? null : hand.value(); return v ? { key: v.key, column: columns.at(hand.column).name, value: v.value, group: v.group } : null; };
  function toggleDetail(key: string, on = !opened.has(key)): void {
    if (!options.detail || on === opened.has(key)) return;
    if (on) opened.add(key); else { opened.delete(key); layer.close(key); }
    ask({ do: 'detail', key, lines: on ? options.detail.height / theme.rowHeight : 0 });
    plan();
  }

  // ── the titles, and panels around ──

  const news = () => options.changed?.();
  const sortName = (c: number) => columns.at(c).name;
  const canSort = (c: number) => c !== MARKS && (given[c]?.sort !== false), canFilter = (c: number) => c < GROUP && given[c].filter !== false, canGroup = (c: number) => c < GROUP && given[c].group !== false;
  const canTotal = (c: number): Total[] => (c < GROUP && names[c] !== options.key ? given[c].totals ?? (kinds[c] === 'number' || given[c].total ? TOTALS[kinds[c]] : []) : []);
  const reshaped = (done: boolean) => { stale = true; painter.forget(); plan(); if (done) { redrawPanels(); news(); } };
  const setFilter = (c: number, test: Test | null) => { const filter = { ...state.filter }; if (test) filter[names[c]] = test; else delete filter[names[c]]; user({ filter }); };
  /** The user sets something. */
  const user = (s: Settings) => { grid.set(s); news(); };
  const reveal = (c: number) => { const to = columns.shown.includes(c) ? columns.reach(c, scroller.scrollLeft, inWidth) : scroller.scrollLeft; if (to !== scroller.scrollLeft) { scroller.scrollLeft = to; place1(); plan(); } };
  const head: Head = new Head({
    columns, zones, group: GROUP, marks: MARKS, theme: () => theme, sort: () => state.sort, sortName, reveal, autoSize,
    sortBy(c, more) {
      if (!canSort(c)) return;
      const name = sortName(c), now = state.sort.find((s) => s === name || s === `-${name}`), next = now === undefined ? [name] : now === name ? [`-${name}`] : [];
      user({ sort: !more ? next : now === undefined ? [...state.sort, ...next] : state.sort.flatMap((s) => (s === now ? next : [s])) });
    },
    menu: (c, at) => titleMenu(c, at),
    picked: () => { const n = got?.frame.counts; return !n || n.picked === 0 ? 0 : n.picked >= n.shown ? 1 : 2; },
    pickAll: (all) => { ask({ do: 'pick', what: { all } }); },
    filter: (c) => (c < GROUP ? state.filter[names[c]] : undefined), setFilter, canFilter, canGroup, changed: reshaped,
    scrollBy: (x) => { scroller.scrollLeft += x; },
    down: (c) => { hand.focus(); hand.choose(Math.floor(top / theme.rowHeight), c === MARKS ? columns.shown.find((x) => x !== MARKS) ?? -1 : c); },
    chooseColumn: (c, more) => { hand.focus(); hand.all([c], more); },
  }, options.filterRow ?? false);
  const board: Board = {
    columns, zones, group: GROUP, theme: () => theme, state: () => state, set: user, own: () => names.map((_, i) => i), canTotal, canGroup, canFilter, setFilter, values: (c) => query('values', names[c]), changed: reshaped,
  };
  const bar = options.bar ? new GroupBar(board) : null, side = options.side ? new SideBar(board, options.side === true ? ['columns', 'filters'] : options.side) : null;
  const foot = options.status || state.page ? new Foot(board, typeof options.status === 'function' ? options.status : null, options.pageSizes ?? [20, 50, 100, 500], state.page !== null) : null;
  function redrawPanels(): void { bar?.draw(); side?.draw(); }
  let summing = 0;
  /** Adds up what is selected, not more often than somebody could read. */
  function sums(): void {
    if (!foot || summing) return;
    summing = window.setTimeout(() => {
      summing = 0;
      if (over || hand.ranges.length === 0) { foot.add(null); return; }
      void query('stats', hand.ranges.map((r, i) => ({ marks: [i * 2, i * 2 + 1], columns: hand.columnsOf(r) }))).then((s) => foot.add(s), () => {});
    }, 150);
  }

  function autoSize(list: number[]): void {
    const frame = got?.frame, { padding } = theme;
    for (const c of list) {
      const s = columns.at(c);
      if (s.fixed) continue;
      pen.font = theme.headFont;
      let wide = pen.measureText(s.title).width + 26;
      pen.font = theme.font;
      const k = frame?.columns.indexOf(c) ?? -1;
      if (frame && (k >= 0 || c === GROUP)) for (let i = 0; i < frame.lines.length; i++) {
        const g = frame.groups[i], v = c === GROUP ? null : valueOf(frame, i, c, k, isBool(c)), el = s.html && frame.keys[i] !== null ? filled(c, frame.keys[i]!) : undefined;
        if (el) { const was = el.style.width; el.style.width = 'max-content'; wide = Math.max(wide, el.offsetWidth - 2 * padding); el.style.width = was; }
        else if (c === GROUP && g) wide = Math.max(wide, g.level * 16 + 16 + pen.measureText(`${g.key}  (${g.size.toLocaleString('en')})`).width);
        else if (v !== null && !s.html) wide = Math.max(wide, pen.measureText(s.format(v)).width);
      }
      s.width = Math.max(s.min, Math.ceil(wide + 2 * padding + 1));
      s.flex = 0;
    }
    reshaped(true);
  }

  // ── menus ──

  const custom = (entries: Entry[], column: string, cell: At | null): Entry[] => (options.menu === false ? [] : typeof options.menu === 'function' ? options.menu(entries, { column, cell }) : entries);
  function titleMenu(c: number, at: Element): void {
    const s = columns.at(c), { name } = s, change = (f: () => void) => () => { f(); reshaped(true); }, data = c < GROUP, total = data ? state.totals[name] : undefined, sorted = state.sort.find((x) => x.replace(/^-/, '') === name);
    const pin = (label: string, to: Side): Item => ({ label, checked: s.side === to, run: change(() => { columns.move([c], null, to); }) });
    const entries: Entry[] = [
      ...(canSort(c) ? [{ label: 'Sort up', checked: sorted === name, run: () => user({ sort: [name] }) }, { label: 'Sort down', checked: sorted === `-${name}`, run: () => user({ sort: [`-${name}`] }) }, ...(sorted ? [{ label: 'Do not sort', run: () => user({ sort: state.sort.filter((x) => x !== sorted) }) }] : [])] : []), '-',
      ...(data && canFilter(c) ? [{ label: 'Filter…', run: () => { const form = filterForm(s.kind, state.filter[name], query('values', name), s.format, (t) => setFilter(c, t)); popups.show(form, { under: at }); form.querySelector('input')?.focus(); } }] : []), '-',
      { label: 'Pin', items: [pin('Left', 'left'), pin('Right', 'right'), pin('Not', null)] },
      { label: 'Fit this column', run: () => autoSize([c]) }, { label: 'Fit all columns', run: () => autoSize(columns.shown) }, '-',
      ...(data && canGroup(c) && !state.tree ? [state.group.includes(name) ? { label: `Do not group by ${s.title}`, run: () => user({ group: state.group.filter((g) => g !== name) }) } : { label: `Group by ${s.title}`, run: () => user({ group: [...state.group, name] }) }] : []),
      ...(c === GROUP && state.group.length > 0 ? [{ label: 'Do not group', run: () => user({ group: [] }) }] : []),
      ...(canTotal(c).length > 0 ? [{ label: 'Total', items: [{ label: 'None', checked: !total, run: () => { const { [name]: _, ...totals } = state.totals; user({ totals }); } }, ...canTotal(c).map((t): Item => ({ label: t, checked: total === t, run: () => user({ totals: { ...state.totals, [name]: t } }) }))] }] : []), '-',
      { label: 'Hide', run: change(() => { s.hidden = true; }) },
      { label: 'Columns', items: names.map((_, i): Item => ({ label: columns.at(i).title, checked: !columns.at(i).hidden, run: change(() => { columns.at(i).hidden = !columns.at(i).hidden; }) })) },
      { label: 'Back to how it was', run: () => { grid.restore(first); news(); } },
    ];
    const list = c === MARKS ? [] : custom(entries, name, null);
    if (list.length > 0) popups.menu(list, { under: at });
  }
  function cellMenu(at: { x: number; y: number } | { under: Element }): void {
    const cell = here(), can = hand.ranges.some((r) => hand.columnsOf(r).some((c) => desk.rule(c).editable)), any = hand.cell !== null, grouped = state.group.length > 0 || state.tree !== null || state.pivot.length > 0;
    const entries: Entry[] = [
      { label: 'Copy', keys: 'Ctrl+C', disabled: !any, run: () => void clip.copy() }, { label: 'Copy with titles', keys: 'Ctrl+Shift+C', disabled: !any, run: () => void clip.copy(true) },
      ...(can ? [{ label: 'Cut', keys: 'Ctrl+X', run: () => void clip.copy(false, true) }, { label: 'Paste', keys: 'Ctrl+V', run: () => void navigator.clipboard.readText().then((t) => clip.paste(t), () => failed('The browser does not let the page read the clipboard. Ctrl+V works')) }, { label: 'Fill down', keys: 'Ctrl+D', run: () => void clip.fillDown() }, { label: 'Empty', keys: 'Delete', run: () => void clip.empty() }, '-' as const, { label: 'Undo', keys: 'Ctrl+Z', run: () => clip.undo() }, { label: 'Redo', keys: 'Ctrl+Y', run: () => clip.undo(true) }] : []), '-',
      ...(grouped ? [{ label: 'Open all groups', run: () => grid.unfold(true) }, { label: 'Close all groups', run: () => grid.unfold(false) }] : []), '-',
      { label: 'Save as', items: [{ label: 'CSV', run: () => void grid.csv().then((t) => download('grid.csv', new Blob(['\ufeff', t], { type: 'text/csv' }))) }, { label: 'Excel', run: () => void grid.excel().then((b) => download('grid.xlsx', b)) }] },
    ];
    const list = custom(entries, cell?.column ?? '', cell);
    if (list.length > 0) popups.menu(list, at);
  }

  // ── the pointer ──

  interface Hit { line: number; column: number; x: number; y: number; zone: 'row' | 'stuck' | 'below' }
  function hit(e: MouseEvent): Hit | null {
    const box = scroller.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top, { rowHeight } = theme;
    if (got === null || x < 0 || y < 0 || x >= inWidth || y >= inHeight) return null;
    const column = columns.under(x, spot);
    if (y >= bodyHeight()) return { line: -1, column, x, y, zone: 'below' };
    if (y < sticky.length * rowHeight) return { line: sticky[Math.floor(y / rowHeight)], column, x, y, zone: 'stuck' };
    const line = Math.floor((top + y) / rowHeight);
    return line >= got.frame.total ? null : { line, column, x, y, zone: 'row' };
  }
  const idAt = (line: number) => { const f = got!.frame; return f.lines[line - f.first] ?? f.outer.find((o) => o.at === line)?.line; };
  const isOwn = (t: EventTarget | null) => t instanceof Element && t.closest('.gn-cell,.gn-detail') !== null && layer.root.contains(t);
  const inDetail = (t: EventTarget | null) => t instanceof Element && t.closest('.gn-detail') !== null;
  /** Whether it is on the sign that opens a group or the details of a row. */
  function onSign(h: Hit): boolean {
    if (h.column !== GROUP || h.zone === 'below') return false;
    const f = got!.frame, i = h.line - f.first, g = f.groups[i] ?? f.outer.find((o) => o.at === h.line)?.group, level = g ? g.level : painter.details?.level ?? -1;
    if (g ? g.leaf || g.foot : level < 0 || f.keys[i] == null || isDetail(f.lines[i])) return false;
    const x = h.x - spot.x[GROUP] - level * 16;
    return x >= 0 && x < theme.padding + 18;
  }
  function openAt(h: Hit): void { const id = idAt(h.line), key = got!.frame.keys[h.line - got!.frame.first]; if (id === undefined) return; if (id < 0) ask({ do: 'toggle', line: id }); else if (key != null) toggleDetail(key); }
  /** Keeps doing something while the pointer is dragged, and scrolls when it is beyond an edge. */
  function dragging(e: PointerEvent, over: (line: number, column: number, y: number) => void, end: (e: PointerEvent | null) => void, ghost?: string): void {
    let last = e, timer = 0;
    const go = () => {
      const box = scroller.getBoundingClientRect(), x = last.clientX - box.left, y = last.clientY - box.top, h = bodyHeight(), beyond = (v: number, a: number, b: number) => (v < a ? v - a : v > b ? v - b : 0), dy = beyond(y, 0, h), dx = beyond(x, spot.left, spot.right);
      if (dy !== 0) goTo(top + Math.max(-200, Math.min(200, dy)));
      if (dx !== 0 && columns.width > inWidth) { scroller.scrollLeft += Math.max(-60, Math.min(60, dx)); plan(); }
      const line = Math.max(0, Math.min(Math.floor((top + Math.max(0, Math.min(y, h - 1))) / theme.rowHeight), got!.frame.total - 1)), column = columns.under(Math.max(0, Math.min(x, inWidth - 1)), spot);
      over(line, column, y);
    };
    pull(e, { ghost, theme, start: () => { timer = window.setInterval(go, 40); }, move: (m) => { last = m; go(); }, end: (m) => { clearInterval(timer); end(m); } });
  }
  function press(e: PointerEvent, h: Hit): void {
    if (h.zone === 'below') return;
    if (h.zone === 'stuck') { if (onSign(h)) openAt(h); else goTo((h.line - sticky.indexOf(h.line)) * theme.rowHeight); return; }
    const f = got!.frame, i = h.line - f.first, id = f.lines[i], key = f.keys[i] ?? null, more = e.ctrlKey || e.metaKey;
    if (id === undefined) return;
    if (h.column === MARKS) {
      if (grip && h.x - spot.x[MARKS] < 20 && key !== null) dragRows(e, key, i);
      else if (state.select && options.boxes !== false) ask({ do: 'pick', what: { line: id, how: e.shiftKey ? 'to' : 'toggle' } });
      return;
    }
    if (onSign(h)) { openAt(h); if (h.column >= 0) hand.choose(h.line, h.column); return; }
    if (h.column < 0) return;
    hand.choose(h.line, h.column, e.shiftKey ? 'to' : more ? 'add' : 'new');
    if (options.clickSelects && state.select && id >= 0) ask({ do: 'pick', what: { line: id, how: e.shiftKey ? 'to' : more ? 'toggle' : 'only' } });
    const s = columns.at(h.column);
    if (s.box && desk.rule(h.column).editable && key !== null && !f.groups[i] && Math.abs(h.x - spot.x[h.column] - s.width / 2) < 10) { hand.flip(); return; }
    let at = '';
    dragging(e, (line, column) => { const now = `${line},${column}`; if (now === at || column < 0 || column === MARKS) return; at = now; hand.choose(line, column, 'to', false); }, () => {});
  }
  /** Fills cells next to the range that is selected. */
  function fillFrom(e: PointerEvent): void {
    const from = hand.block(0);
    if (!from) return;
    let to: Block | null = null;
    dragging(e, (line, column) => {
      const at = columns.shown.indexOf(column), down = line > from.to ? line - from.to : line < from.from ? line - from.from : 0, side = at < 0 ? 0 : at > from.right ? at - from.right : at < from.left ? at - from.left : 0;
      to = down === 0 && side === 0 ? null : Math.abs(down) >= Math.abs(side) ? { ...from, from: down > 0 ? from.to + 1 : line, to: down > 0 ? line : from.from - 1 } : { ...from, left: side > 0 ? from.right + 1 : Math.max(at, columns.shown.indexOf(MARKS) + 1), right: side > 0 ? at : from.left - 1 };
      hand.planned = to;
      plan();
    }, (m) => {
      hand.planned = null;
      plan();
      if (m === null || to === null) return;
      const { shown } = columns, far = { from: Math.min(from.from, to.from), to: Math.max(from.to, to.to), left: Math.min(from.left, to.left), right: Math.max(from.right, to.right) };
      void clip.fill(from, to, m.ctrlKey || m.metaKey);
      hand.choose(far.from, shown[far.left], 'new', false);
      hand.choose(far.to, shown[far.right], 'to', false);
    });
  }
  function dragRows(e: PointerEvent, key: string, i: number): void {
    const many = got!.frame.picked?.[i] === 1 ? query('selected') : Promise.resolve([key]), count = got!.frame.picked?.[i] === 1 ? got!.frame.counts.picked : 1;
    let goal: { line: number; where: Dropped['where'] } | null = null;
    dragging(e, (line, _c, y) => {
      const box = scroller.getBoundingClientRect(), f = got!.frame, id = f.lines[line - f.first], { rowHeight } = theme, part = (top + y) / rowHeight - line;
      goal = null;
      layer.drop.hidden = true;
      if (id === undefined || y < -rowHeight || y > box.height + rowHeight || isDetail(id)) return;
      const g = f.groups[line - f.first], inside = state.tree ? part > 0.25 && part < 0.75 : g !== undefined;
      goal = { line, where: inside ? 'inside' : part < 0.5 ? 'before' : 'after' };
      layer.drop.hidden = false;
      layer.drop.classList.toggle('gn-into', inside);
      layer.drop.style.transform = `translate(0,${(line + (goal.where === 'after' ? 1 : 0)) * rowHeight - top - (inside ? 0 : 1)}px)`;
      layer.drop.style.width = `${inWidth}px`;
    }, (m) => {
      layer.drop.hidden = true;
      if (m === null) return;
      const box = root.getBoundingClientRect(), out = m.clientX < box.left || m.clientX > box.right || m.clientY < box.top || m.clientY > box.bottom, to = goal;
      void many.then(async (keys) => {
        if (out) { options.dropped?.(keys, m); return; }
        const id = to === null ? undefined : idAt(to.line);
        if (to === null || id === undefined) return;
        const home = await query('homeAt', id, to.where === 'inside'), told = { keys, at: home.key, where: to.where, set: home.set };
        if (keys.length === 1 && keys[0] === home.key) return;
        if (typeof options.drag === 'function' && options.drag(told) === false) return;
        const set = Object.entries(home.set);
        if (set.length > 0) send(keys.flatMap((k) => set.map(([name, value]) => ({ key: k, column: names.indexOf(name), value, old: null }))));
        if (home.key !== null && to.where !== 'inside') ask({ do: 'move', keys, to: home.key, after: to.where === 'after' });
      });
    }, count > 1 ? `${count} rows` : key);
  }

  scroller.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.pointerType === 'touch' || hand.owns(e.target) || inDetail(e.target)) return;
    if (e.target === layer.handle) { fillFrom(e); return; }
    const h = hit(e);
    if (h === null) return;
    hand.finish(true, true);
    press(e, h);
  });
  scroller.addEventListener('mousedown', (e) => {
    const box = scroller.getBoundingClientRect();
    if (hand.owns(e.target) || isOwn(e.target) || e.clientX - box.left >= inWidth || e.clientY - box.top >= inHeight) return;
    e.preventDefault();
    hand.focus();
  });
  scroller.addEventListener('click', (e) => {
    if (hand.owns(e.target) || inDetail(e.target)) return;
    const h = hit(e);
    if (h === null) return;
    // a finger scrolls first, and only chooses when it did not
    if ((e as PointerEvent).pointerType === 'touch') { hand.finish(true, true); press(new PointerEvent('pointerdown', { button: 1, clientX: e.clientX, clientY: e.clientY }), h); }
    const cell = atHit(h);
    if (cell) options.clicked?.(cell, e);
  });
  scroller.addEventListener('dblclick', (e) => {
    if (hand.owns(e.target) || isOwn(e.target) || e.target === layer.handle) return;
    const h = hit(e);
    if (h === null || h.zone !== 'row' || h.column < 0 || h.column === MARKS || onSign(h)) return;
    const g = got!.frame.groups[h.line - got!.frame.first], key = got!.frame.keys[h.line - got!.frame.first];
    if (columns.at(h.column).box) return;
    if (hand.begin(false)) return;
    if (g && !g.leaf && !g.foot) openAt(h); else if (key != null) desk.detail(key);
  });
  scroller.addEventListener('contextmenu', (e) => {
    if (options.menu === false || inDetail(e.target) || hand.owns(e.target)) return;
    const h = hit(e);
    e.preventDefault();
    if (h?.zone === 'row' && h.column >= 0 && h.column !== MARKS && !hand.has(h.line, h.column)) hand.choose(h.line, h.column);
    hand.focus();
    cellMenu({ x: e.clientX, y: e.clientY });
  });
  function atHit(h: Hit): At | null {
    const f = got!.frame, i = h.line - f.first, k = f.columns.indexOf(h.column);
    if (h.zone !== 'row' || h.column < 0 || i < 0 || i >= f.lines.length || isDetail(f.lines[i])) return null;
    return { key: f.keys[i], column: columns.at(h.column).name, value: k < 0 ? null : valueOf(f, i, h.column, k, isBool(h.column)), group: f.groups[i] ?? null };
  }

  let tip: HTMLElement | null = null, tipTimer = 0;
  const noTip = () => { clearTimeout(tipTimer); tip?.remove(); tip = null; };
  function tipFor(h: Hit): string | null {
    const cell = atHit(h), s = columns.at(h.column), want = given[h.column]?.tip;
    if (!cell || cell.value === null || want === false) return null;
    if (typeof want === 'function') return cell.key === null ? null : want(cell.value, cell.key);
    const text = s.format(cell.value);
    pen.font = theme.font;
    // what does not fit is worth showing in full
    return want || (!s.html && !s.box && pen.measureText(text).width > s.width - 2 * theme.padding) ? text : null;
  }
  scroller.addEventListener('pointermove', (e) => {
    const h = e.buttons === 0 && !popups.any ? hit(e) : null, line = h?.zone === 'row' ? h.line : -1;
    if (line !== layer.hovered) { layer.hovered = line; plan(); }
    scroller.style.cursor = h && (onSign(h) || (h.zone === 'row' && h.column === MARKS)) ? 'pointer' : '';
    noTip();
    if (h && h.zone === 'row' && h.column >= 0 && h.column !== MARKS && !hand.editing) tipTimer = window.setTimeout(() => {
      const text = tipFor(h);
      if (!text) return;
      tip = make('gn-tip');
      tip.textContent = text;
      applyTheme(tip, theme);
      document.body.append(tip);
      const r = tip.getBoundingClientRect();
      tip.style.left = `${Math.max(0, Math.min(e.clientX + 10, innerWidth - r.width - 4))}px`;
      tip.style.top = `${e.clientY + 18 + r.height > innerHeight ? e.clientY - r.height - 8 : e.clientY + 18}px`;
    }, 600);
  });
  scroller.addEventListener('pointerleave', () => { noTip(); if (layer.hovered >= 0) { layer.hovered = -1; plan(); } });
  scroller.addEventListener('scroll', () => {
    noTip();
    // where the scrollbar moves in bigger steps, it may only be following `top`
    if (Math.abs(scroller.scrollTop - top / step()) > 1) top = scroller.scrollTop * step();
    plan();
  });
  scroller.addEventListener('wheel', (e) => {
    if (step() === 1 || e.ctrlKey || e.shiftKey || e.deltaY === 0 || inDetail(e.target)) return;
    e.preventDefault();
    goTo(top + e.deltaY * (e.deltaMode === 1 ? theme.rowHeight : 1));
  }, { passive: false });
  // cells of the page give the keys back with Escape
  layer.root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOwn(e.target) && !inDetail(e.target)) { e.preventDefault(); hand.focus(); } });

  // ── getting data in ──

  /** Rows as single cells, or as lists when they are many. */
  function put(data: Lists | Record<string, any>[]): void {
    if (!Array.isArray(data)) { ask({ do: 'put', lists: data as Lists }); return; }
    if (data.length === 0) return;
    if (data.length > 20_000) {
      const lists: Lists = {};
      names.forEach((name, i) => {
        if (!(name in data[0])) return;
        if (kinds[i] === 'text') { lists[name] = data.map((r) => r[name] ?? null); return; }
        // several times faster than Float64Array.from with a function
        const list = lists[name] = new Float64Array(data.length);
        for (let k = 0; k < list.length; k++) { const v = data[k][name]; list[k] = typeof v === 'number' ? v : number(v); }
      });
      ask({ do: 'put', lists }, Object.values(lists).flatMap((l) => (l instanceof Float64Array ? [l.buffer as ArrayBuffer] : [])));
      return;
    }
    const keys: string[] = [], rows: number[] = [], places: number[] = [], numbers: number[] = [], texts: (string | null)[] = [];
    for (const r of data) {
      const at = keys.push(String(r[options.key])) - 1;
      for (const name in r) {
        const i = index.get(name);
        if (i === undefined || name === options.key) continue;
        rows.push(at);
        places.push(i);
        if (kinds[i] !== 'text') numbers[rows.length - 1] = number(r[name]);
        else { numbers[rows.length - 1] = NaN; texts[rows.length - 1] = r[name] == null ? null : String(r[name]); }
      }
    }
    const cells: Cells = { keys, rows: Uint32Array.from(rows), columns: Uint16Array.from(places), numbers: Float64Array.from(numbers), texts };
    ask({ do: 'change', cells }, [cells.rows.buffer, cells.columns.buffer, cells.numbers.buffer] as ArrayBuffer[]);
  }
  const index = new Map(names.map((n, i) => [n, i]));
  const find = (name: string): number => { const i = columns.find(name); if (i < 0) throw new Error(`There is no column "${name}"`); return i; };

  function dress(choice: ThemeChoice): void {
    themed = choice;
    theme = themeOf(choice);
    endTheme();
    endTheme = followsSystem(choice) ? onSystem(() => dress(themed)) : () => {};
    applyTheme(root, theme);
    layer.dress(theme);
    for (const p of painters) p.forget(theme);
    if (options.detail) for (const key of opened) ask({ do: 'detail', key, lines: options.detail.height / theme.rowHeight });
    viewed = '';
    stale = true;
    plan();
  }
  async function fileData(): Promise<FileData> {
    const some = columns.shown.filter((c) => c !== MARKS && !(c === GROUP && columns.at(c).title === '' && !state.tree && state.group.length === 0)), taken = await query('take', { from: 0, to: Infinity }, some);
    return { names: some.map((c) => columns.at(c).name), taken, columns: some.map((c) => { const s = columns.at(c); return { title: s.title, under: s.under, kind: s.kind, width: s.width, format: s.format, group: c === GROUP }; }) };
  }

  const grid: Grid = {
    element: root,
    update: put,
    remove(keys) { for (const key of keys) if (opened.delete(key)) layer.close(key); ask({ do: 'remove', keys }); },
    move(keys, to, after = false) { ask({ do: 'move', keys, to, after }); },
    get settings() { return state; },
    set({ sort, grand, top: above, bottom: below, ...rest }) {
      const next: Partial<State> = {};
      for (const name of STATE) if (rest[name] !== undefined) (next as any)[name] = rest[name];
      if (sort !== undefined) next.sort = listed(sort);
      if (grand !== undefined) { next.grand = !!grand; if (typeof grand === 'string') grandAt = grand; }
      if (above) tops = above;
      if (below) bottoms = below;
      Object.assign(state, next);
      if (Object.keys(next).length > 0) ask({ do: 'set', state: next });
      if (next.search !== undefined || next.filter !== undefined || next.page !== undefined) goTo(0);
      for (const p of painters.slice(1)) p.forget();
      arrange();
      redrawPanels();
    },
    async scrollTo(to) {
      const line = typeof to === 'number' ? to : (await query('lines', [to]))[0];
      if (line < 0) return;
      if (got === null) await grid.settled();
      goTo((line - (typeof to === 'number' ? 0 : over1(line))) * theme.rowHeight);
    },
    scrollToColumn(name) { if (stale) fit(); reveal(find(name)); },
    get: (keys) => query('read', keys),
    async lines(from = 0, to = Infinity) {
      const some = names.map((_, i) => i).concat(columns.all.flatMap((c, i) => (c && i > MARKS ? [i] : []))), t = await query('take', { from, to }, some);
      return t.lines.map((_, i) => ({ key: t.keys[i], group: t.groups[i] ?? null, values: Object.fromEntries(some.map((c, k) => [columns.all[c]?.name ?? '', t.values[k][i]])) }));
    },
    values: (name) => query('values', name),
    unfold(open) { ask({ do: 'unfold', open }); },
    detail: toggleDetail,
    select(what) { ask({ do: 'pick', what: typeof what === 'string' ? { all: what === 'all' } : { keys: what.keys, on: what.on ?? true } }); },
    selected: () => query('selected'),
    column(name, { pin, ...how }) {
      const i = find(name), s = columns.at(i);
      Object.assign(s, how);
      if (how.width !== undefined && how.flex === undefined) s.flex = 0;
      if (pin !== undefined) s.side = pin;
      reshaped(false);
      redrawPanels();
    },
    arrange(list) { const some = list.map(find); columns.order = [...columns.order.filter((i) => i === MARKS || i === GROUP), ...some, ...columns.order.filter((i) => i !== MARKS && i !== GROUP && !some.includes(i))]; reshaped(false); redrawPanels(); },
    shown() { if (stale) columns.layout(); return columns.shown.filter((c) => c !== MARKS).map((c) => columns.at(c).name); },
    autoSize(list) { if (stale) fit(); autoSize(list ? list.map(find) : columns.shown); },
    fit() { if (stale) fit(); columns.fill(); reshaped(false); },
    choose(key, name) { hand.seek(key, find(name)); },
    async edit(key, name) { hand.seek(key, find(name)); await grid.settled(); await grid.settled(); hand.focus(); return hand.begin(false); },
    copy: (titles) => clip.text(titles), paste: (text) => clip.paste(text),
    undo: () => clip.undo(), redo: () => clip.undo(true),
    hold() { holding = true; }, commit: () => release(true), rollback: () => release(false),
    csv: async (o) => csv(await fileData(), o),
    excel: async (o) => excel([{ data: await fileData(), options: o }]),
    sheet: async (o) => ({ data: await fileData(), options: o }),
    theme: dress,
    save: () => ({
      columns: columns.order.filter((i) => i !== MARKS).map((i) => { const s = columns.at(i); return { name: s.name, width: s.width, flex: s.flex, hidden: s.hidden, pin: s.side }; }), closed: [...columns.closed],
      sort: [...state.sort], group: [...state.group], filter: { ...state.filter }, totals: { ...state.totals }, pivot: [...state.pivot], search: state.search, page: state.page && { ...state.page },
    }),
    restore({ columns: list, closed, ...rest }) {
      if (closed) { columns.closed.clear(); for (const c of closed) columns.closed.add(c); }
      if (list) {
        const known = list.flatMap((c) => { const i = columns.find(c.name); return i < 0 ? [] : [[i, c] as const]; });
        for (const [i, c] of known) Object.assign(columns.at(i), { width: c.width, flex: c.flex, hidden: c.hidden, side: c.pin });
        const some = known.map(([i]) => i);
        columns.order = [MARKS, ...some, ...columns.order.filter((i) => i !== MARKS && !some.includes(i))];
      }
      grid.set(rest);
    },
    at(x, y) { const h = hit({ clientX: x, clientY: y } as MouseEvent); return h && atHit(h); },
    cell(key, name) {
      const c = columns.find(name), frame = got?.frame, i = frame?.keys.indexOf(key) ?? -1, k = frame?.columns.indexOf(c) ?? -1;
      if (!frame || i < 0 || c < 0 || (k < 0 && c !== GROUP) || !columns.shown.includes(c) || isDetail(frame.lines[i])) return null;
      const { width, side: edge, html, format } = columns.at(c), y = (frame.first + i) * theme.rowHeight - top, box = scroller.getBoundingClientRect(), x = spot.x[c];
      if (y + theme.rowHeight <= sticky.length * theme.rowHeight || y >= bodyHeight() || x >= inWidth || (edge === null && (x + width <= spot.left || x >= spot.right))) return null;
      const v = c === GROUP ? frame.groups[i]?.key ?? null : valueOf(frame, i, c, k, isBool(c));
      return { text: html ? filled(c, key)?.textContent ?? '' : v === null ? '' : format(v), rect: new DOMRect(box.left + x, box.top + y, width, theme.rowHeight) };
    },
    refresh() { if (painter instanceof Rows) painter.refill(); else layer.refill(); for (const p of painters) p.forget(); plan(); },
    settled: () => new Promise((done) => { waiting.push({ asked, looked: false, done }); plan(); }),
    destroy() {
      if (over) return;
      hand.finish(false);
      over = true;
      noTip();
      endTheme();
      popups.destroy();
      side?.destroy();
      sized.disconnect();
      cancelAnimationFrame(planned);
      clearTimeout(later);
      clearTimeout(summing);
      layer.close();
      source.terminate();
      root.remove();
    },
  };

  applyTheme(root, theme);
  if (followsSystem(themed)) endTheme = onSystem(() => dress(themed));
  if (options.body === 'canvas') main.append(body); else layer.root.prepend(body);
  // screen readers count rows in the order of the page
  main.append(head.el, scroller, stuck, upper, lower, note);
  middle.append(main, ...(side ? [side.el] : []));
  root.append(...(bar ? [bar.el] : []), middle, ...(foot ? [foot.el] : []), said);
  arrange();
  const first = grid.save();
  const specs: ColumnSpec[] = names.map((name, i) => ({ name, kind: kinds[i], compute: given[i].compute, compare: given[i].compare }));
  ask({ do: 'start', key: options.key, columns: specs });
  ask({ do: 'set', state: { ...state } });
  if (options.state) grid.restore(options.state);
  redrawPanels();
  host.append(root);
  addStyles(root);
  // drawn at once, as a canvas is empty after its size changed, and rows are missing
  const sized = new ResizeObserver(() => { addStyles(root); stale = true; cancelAnimationFrame(planned); draw(); });
  sized.observe(main);
  // not kept here: the worker has it now
  if (start) put(start);
  return grid;
}
