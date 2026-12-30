import type { Cells, Lists, State, Test, Total, View } from './core';
import { Hand, type EditRule } from './hand';
import { Layer, type Fill, type Spot } from './layer';
import { LIGHT, Painter, placeColumns, type PaintColumn, type Theme } from './paint';
import type { Answer, Ask } from './worker';

export type { Lists, Test, Theme, Total };

export interface Column {
  type?: 'number' | 'text';
  title?: string; width?: number;
  /** Stays at the left. */
  pinned?: boolean;
  /** What groups show of it. */
  total?: Total;
  /** Only asked for values on screen. */
  format?(value: any): string;
  color?(value: any): string | undefined;
  /** Fills an element with what the cell is to show, each time its value changes. The element may have been another row's before. */
  cell?: Fill;
  /** Lets the user change it. */
  edit?: boolean;
  /** Makes a value of what was typed. Nothing, or NaN, leaves the cell as it was. */
  parse?(text: string): any;
  /** The only values there are to choose from. */
  choices?: string[];
}
/** The user changed a cell. */
export interface Edited { key: string; column: string; value: any; old: any }
export interface Options {
  /** The column that tells rows apart. */
  key: string;
  columns: Record<string, Column | 'number' | 'text'>;
  /** Lists by column, or a list of rows. */
  data?: Lists | Record<string, any>[];
  /** Names of columns, with a minus in front for the highest first. */
  sort?: string | string[];
  group?: string[];
  filter?: Record<string, Test>;
  /** How many levels of groups start open. */
  open?: number;
  theme?: Partial<Theme>;
  /** Where the worker's script is, if not beside this one. */
  worker?: string | URL;
  /** Called before a change of the user is made. Answer false to have it left. */
  edited?(change: Edited): boolean | void;
  /** Called with what was drawn, after each time. */
  drawn?(info: { first: number; total: number; cells: number; blank: number; took: number }): void;
}
export type Settings = Partial<Pick<Options, 'sort' | 'group' | 'filter' | 'open'>>;

export interface Grid {
  /** Adds rows, or changes those with the same keys. Columns that are left out stay as they are. */
  update(data: Lists | Record<string, any>[]): void;
  remove(keys: string[]): void;
  set(settings: Settings): void;
  scrollTo(line: number): void;
  /** Rows as they are now, by their keys, and null for those that are not there. */
  get(keys: string[]): Promise<(Record<string, any> | null)[]>;
  /** Where a cell is on the page and what it shows, or null while it is not on screen. For tests of pages. */
  cell(key: string, column: string): { text: string; rect: DOMRect } | null;
  /** Fulfilled when all that was asked so far is on screen. */
  settled(): Promise<void>;
  destroy(): void;
}

/** Browsers stop at some height of an element. Beyond this one, the scrollbar goes through the lines in bigger steps. */
const TALLEST = 15_000_000;

export function createGrid(host: HTMLElement, { data: start, ...options }: Options): Grid {
  const names = Object.keys(options.columns), theme = { ...LIGHT, ...options.theme };
  const given = names.map((name): Column => { const c = options.columns[name]; return typeof c === 'string' ? { type: c } : c; });
  const kinds = given.map((c) => c.type ?? 'text');
  const columns = given.map((c, i): PaintColumn => ({
    title: c.title ?? names[i], width: c.width ?? 120, pinned: c.pinned ?? false, right: kinds[i] === 'number', format: c.format ?? String, color: c.color, html: c.cell !== undefined,
  }));
  const { pinned: pinnedWidth, all: allWidth } = placeColumns(columns, 0);
  const list = (sort: string | string[] | undefined) => (sort === undefined ? [] : typeof sort === 'string' ? [sort] : sort);

  const root = document.createElement('div'), canvas = document.createElement('canvas'), scroller = document.createElement('div'), space = document.createElement('div');
  root.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden';
  canvas.style.cssText = 'position:absolute;left:0;top:0';
  scroller.style.cssText = `position:absolute;left:0;top:${theme.headHeight}px;right:0;bottom:0;overflow:auto`;
  root.append(canvas, scroller);
  const layer = new Layer(theme, columns, given.map((c) => c.cell));
  space.style.minHeight = '100%';
  space.append(layer.root);
  scroller.append(space);
  host.append(root);
  const painter = new Painter(canvas.getContext('2d', { alpha: false })!, theme, columns);

  const worker = new Worker(options.worker ?? new URL('./worker.js', import.meta.url), { type: 'module' });
  let asked = 0, sort = list(options.sort), got: Extract<Answer, { frame: any }> | null = null, fresh = false;
  let width = 0, height = 0, inWidth = 0, inHeight = 0, scale = 1, top = 0, planned = 0, over = false, viewed = '';
  const waiting: { asked: number; done(): void }[] = [];
  const ask = (m: Ask, move: Transferable[] = []) => { if (over) return; if (m.do !== 'seen') asked++; worker.postMessage(m, move); };
  const reads = new Map<number, (rows: any) => void>();

  const body = () => Math.max(0, height - theme.headHeight);
  const tall = () => (got?.frame.total ?? 0) * theme.rowHeight;
  /** How many pixels of lines one of the scrollbar stands for. */
  const step = () => (tall() <= TALLEST ? 1 : (tall() - inHeight) / (TALLEST - inHeight));
  /** What is left of the scroller beside its scrollbars. */
  function measure(): void {
    inWidth = scroller.clientWidth;
    inHeight = scroller.clientHeight;
    layer.root.style.width = `${inWidth}px`;
    layer.root.style.height = `${inHeight}px`;
  }

  /** Asks for a screen more in each direction, so that scrolling does not have to wait. */
  function look(): void {
    const lines = Math.ceil(body() / theme.rowHeight) + 1, first = Math.max(0, Math.floor(top / theme.rowHeight) - lines);
    const left = scroller.scrollLeft, { x } = placeColumns(columns, left);
    const some = names.map((_, i) => i).filter((i) => columns[i].pinned || (x[i] + columns[i].width > pinnedWidth - 400 && x[i] < width + 400));
    const view: View = { first, count: lines * 3, columns: some }, id = `${first},${lines},${some}`;
    if (id === viewed) return;
    viewed = id;
    ask({ do: 'view', view });
  }
  function draw(): void {
    planned = 0;
    if (over || width === 0) return;
    if (got !== null) {
      const h = `${Math.min(tall(), TALLEST)}px`;
      if (space.style.height !== h) { space.style.height = h; measure(); }
      top = Math.max(0, Math.min(top, tall() - inHeight));
    }
    // whole pixels of the canvas, so that what is there can be moved
    top = Math.round(top * scale) / scale;
    look();
    const left = Math.round(scroller.scrollLeft * scale) / scale;
    painter.draw({ frame: got?.frame ?? null, top, left, width, height, scale, sort, names });
    if (got === null) return;
    const { x, pinned } = placeColumns(columns, left), spot: Spot = { x, pinned, top, width: inWidth, body: inHeight };
    layer.update(got.frame, spot);
    hand.follow(got.frame, got.asked, spot);
    if (fresh) { fresh = false; ask({ do: 'seen' }); }
    options.drawn?.({ first: Math.floor(top / theme.rowHeight), total: got.frame.total, cells: painter.cells, blank: painter.blank, took: got.took });
    while (waiting.length > 0 && waiting[0].asked <= got.asked) waiting.shift()!.done();
  }
  const plan = () => { planned ||= requestAnimationFrame(draw); };

  worker.onmessage = ({ data }: { data: Answer }) => {
    if ('error' in data) { console.error(data.error); return; }
    if ('rows' in data) { reads.get(data.id)?.(data.rows); reads.delete(data.id); return; }
    got = data;
    fresh = true;
    plan();
  };
  scroller.addEventListener('scroll', () => {
    // where the scrollbar moves in bigger steps, it may only be following `top`
    if (Math.abs(scroller.scrollTop - top / step()) > 1) top = scroller.scrollTop * step();
    plan();
  });
  scroller.addEventListener('wheel', (e) => {
    if (step() === 1 || e.ctrlKey || e.shiftKey || e.deltaY === 0) return;
    e.preventDefault();
    top = Math.max(0, Math.min(top + e.deltaY * (e.deltaMode === 1 ? theme.rowHeight : 1), tall() - inHeight));
    scroller.scrollTop = top / step();
    plan();
  }, { passive: false });
  const hand: Hand = new Hand({
    scroller, layer, theme, columns, rules: given.map((c, i): EditRule => ({ editable: c.edit ?? false, number: kinds[i] === 'number', parse: c.parse, choices: c.choices })),
    frame: () => got?.frame ?? null, plan,
    ask(m) { ask(m); return asked; },
    toggle(line) { ask({ do: 'toggle', line }); },
    reveal(line, column) {
      const y = line * theme.rowHeight, c = columns[column], { x, pinned } = placeColumns(columns, scroller.scrollLeft);
      const to = y < top ? y : y + theme.rowHeight > top + inHeight ? y + theme.rowHeight - inHeight : top;
      if (to !== top) { top = to; scroller.scrollTop = top / step(); }
      if (c.pinned) return;
      if (x[column] < pinned || c.width > inWidth - pinned) scroller.scrollLeft += x[column] - pinned;
      else if (x[column] + c.width > inWidth) scroller.scrollLeft += x[column] + c.width - inWidth;
    },
    write(key, column, value, old) {
      if (options.edited?.({ key, column: names[column], value, old }) === false) return;
      const number = kinds[column] === 'number';
      // it may have been removed meanwhile, and does not come back by this
      ask({ do: 'change', cells: { keys: [key], rows: new Uint32Array(1), columns: Uint16Array.of(column), numbers: Float64Array.of(number ? value ?? NaN : NaN), texts: [number || value === null ? null : String(value)], known: true } });
    },
  });
  /** The line and the column under the pointer. */
  function under(e: MouseEvent): { line: number; column: number } | null {
    const box = scroller.getBoundingClientRect(), at = e.clientX - box.left, y = e.clientY - box.top;
    if (got === null || at >= inWidth || y >= inHeight) return null;
    const { x, pinned } = placeColumns(columns, scroller.scrollLeft), line = Math.floor((top + y) / theme.rowHeight);
    const column = names.findIndex((_, i) => at >= x[i] && at < x[i] + columns[i].width && (columns[i].pinned || at >= pinned));
    return column < 0 || line >= got.frame.total ? null : { line, column };
  }
  scroller.addEventListener('mousedown', (e) => {
    const hit = hand.owns(e.target) ? null : under(e);
    if (hit === null || e.button !== 0) return;
    hand.finish(true);
    hand.choose(hit.line, hit.column);
    const line = hit.line - got!.frame.first;
    if (got!.frame.groups[line]) ask({ do: 'toggle', line: got!.frame.lines[line] });
  });
  scroller.addEventListener('dblclick', (e) => { if (!hand.owns(e.target) && under(e) !== null) hand.edit(); });
  canvas.addEventListener('click', (e) => {
    const at = e.clientX - canvas.getBoundingClientRect().left, { x, pinned } = placeColumns(columns, scroller.scrollLeft);
    const hit = names.findIndex((_, i) => at >= x[i] && at < x[i] + columns[i].width && (columns[i].pinned || at >= pinned));
    if (hit < 0) return;
    const name = names[hit];
    grid.set({ sort: sort[0] === `-${name}` ? [name] : sort[0] === name ? [] : [`-${name}`] });
  });
  const sized = new ResizeObserver(() => {
    width = root.clientWidth;
    height = root.clientHeight;
    scale = devicePixelRatio || 1;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    space.style.width = `${allWidth}px`;
    measure();
    painter.forget();
    // the canvas is empty now
    draw();
  });
  sized.observe(root);

  /** Rows as single cells, or as lists when they are many. */
  function put(data: Lists | Record<string, any>[]): void {
    if (!Array.isArray(data)) { ask({ do: 'put', lists: data as Lists }); return; }
    if (data.length === 0) return;
    if (data.length > 20_000) {
      const lists: Lists = {};
      for (const name of names) if (name in data[0]) lists[name] = kinds[names.indexOf(name)] === 'number' ? Float64Array.from(data, (r) => r[name] ?? NaN) : data.map((r) => r[name] ?? null);
      ask({ do: 'put', lists }, Object.values(lists).flatMap((l) => (l instanceof Float64Array ? [l.buffer as ArrayBuffer] : [])));
      return;
    }
    const keys: string[] = [], rows: number[] = [], places: number[] = [], numbers: number[] = [], texts: (string | null)[] = [];
    for (const r of data) {
      const at = keys.push(String(r[options.key])) - 1;
      for (const name in r) {
        const i = names.indexOf(name);
        if (i < 0 || name === options.key) continue;
        rows.push(at);
        places.push(i);
        if (kinds[i] === 'number') numbers[rows.length - 1] = r[name] ?? NaN;
        else { numbers[rows.length - 1] = NaN; texts[rows.length - 1] = r[name] == null ? null : String(r[name]); }
      }
    }
    const cells: Cells = { keys, rows: Uint32Array.from(rows), columns: Uint16Array.from(places), numbers: Float64Array.from(numbers), texts };
    ask({ do: 'change', cells }, [cells.rows.buffer, cells.columns.buffer, cells.numbers.buffer] as ArrayBuffer[]);
  }

  const grid: Grid = {
    update: put,
    remove(keys) { ask({ do: 'remove', keys }); },
    set({ sort: by, ...rest }) {
      const state: Partial<State> = { ...rest };
      if (by !== undefined) { state.sort = sort = list(by); plan(); }
      ask({ do: 'set', state });
    },
    scrollTo(line) {
      top = Math.max(0, line * theme.rowHeight);
      scroller.scrollTop = top / step();
      plan();
    },
    get: (keys) => new Promise((done) => { const id = asked + 1; reads.set(id, done); ask({ do: 'read', keys, id }); }),
    cell(key, name) {
      const c = names.indexOf(name), frame = got?.frame, i = frame?.keys.indexOf(key) ?? -1, k = frame?.columns.indexOf(c) ?? -1;
      const { x, pinned } = placeColumns(columns, scroller.scrollLeft);
      if (!frame || i < 0 || k < 0) return null;
      const y = (frame.first + i) * theme.rowHeight - top, box = scroller.getBoundingClientRect(), n = frame.numbers[i * frame.columns.length + k];
      if (y + theme.rowHeight <= 0 || y >= inHeight || x[c] >= inWidth || (!columns[c].pinned && x[c] + columns[c].width <= pinned)) return null;
      const value = frame.texts[c] ? frame.texts[c][i] : n === n ? n : null;
      const text = columns[c].html ? layer.cell(c, key)?.textContent ?? '' : value === null ? '' : columns[c].format(value);
      return { text, rect: new DOMRect(box.left + x[c], box.top + y, columns[c].width, theme.rowHeight) };
    },
    settled: () => new Promise((done) => { waiting.push({ asked, done }); plan(); }),
    destroy() {
      over = true;
      sized.disconnect();
      cancelAnimationFrame(planned);
      worker.terminate();
      root.remove();
    },
  };
  ask({ do: 'start', key: options.key, columns: names.map((name, i) => ({ name, kind: kinds[i], total: given[i].total })) });
  ask({ do: 'set', state: { sort, group: options.group ?? [], filter: options.filter ?? {}, open: options.open ?? 0 } });
  // not kept here: the worker has it now
  if (start) put(start);
  return grid;
}
