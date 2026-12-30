import type { Cells, Lists, State, Test, Total, View } from './core';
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
}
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
    title: c.title ?? names[i], width: c.width ?? 120, pinned: c.pinned ?? false, right: kinds[i] === 'number', format: c.format ?? String, color: c.color,
  }));
  const { pinned: pinnedWidth, all: allWidth } = placeColumns(columns, 0);
  const list = (sort: string | string[] | undefined) => (sort === undefined ? [] : typeof sort === 'string' ? [sort] : sort);

  const root = document.createElement('div'), canvas = document.createElement('canvas'), scroller = document.createElement('div'), space = document.createElement('div');
  root.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden';
  canvas.style.cssText = 'position:absolute;left:0;top:0';
  scroller.style.cssText = `position:absolute;left:0;top:${theme.headHeight}px;right:0;bottom:0;overflow:auto`;
  root.append(canvas, scroller);
  scroller.append(space);
  host.append(root);
  const painter = new Painter(canvas.getContext('2d', { alpha: false })!, theme, columns);

  const worker = new Worker(options.worker ?? new URL('./worker.js', import.meta.url), { type: 'module' });
  let asked = 0, sort = list(options.sort), got: Extract<Answer, { frame: any }> | null = null, fresh = false;
  let width = 0, height = 0, scale = 1, top = 0, planned = 0, over = false, viewed = '';
  const waiting: { asked: number; done(): void }[] = [];
  const ask = (m: Ask, move: Transferable[] = []) => { if (over) return; if (m.do !== 'seen') asked++; worker.postMessage(m, move); };

  const body = () => Math.max(0, height - theme.headHeight);
  const tall = () => (got?.frame.total ?? 0) * theme.rowHeight;
  /** How many pixels of lines one of the scrollbar stands for. */
  const step = () => (tall() <= TALLEST ? 1 : (tall() - body()) / (TALLEST - body()));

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
      if (space.style.height !== h) space.style.height = h;
      top = Math.max(0, Math.min(top, tall() - body()));
    }
    // whole pixels of the canvas, so that what is there can be moved
    top = Math.round(top * scale) / scale;
    look();
    painter.draw({ frame: got?.frame ?? null, top, left: Math.round(scroller.scrollLeft * scale) / scale, width, height, scale, sort, names });
    if (got === null) return;
    if (fresh) { fresh = false; ask({ do: 'seen' }); }
    options.drawn?.({ first: Math.floor(top / theme.rowHeight), total: got.frame.total, cells: painter.cells, blank: painter.blank, took: got.took });
    while (waiting.length > 0 && waiting[0].asked <= got.asked) waiting.shift()!.done();
  }
  const plan = () => { planned ||= requestAnimationFrame(draw); };

  worker.onmessage = ({ data }: { data: Answer }) => {
    if ('error' in data) { console.error(data.error); return; }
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
    top = Math.max(0, Math.min(top + e.deltaY * (e.deltaMode === 1 ? theme.rowHeight : 1), tall() - body()));
    scroller.scrollTop = top / step();
    plan();
  }, { passive: false });
  scroller.addEventListener('click', (e) => {
    if (got === null) return;
    const line = Math.floor((top + e.clientY - scroller.getBoundingClientRect().top) / theme.rowHeight) - got.frame.first;
    if (got.frame.groups[line]) ask({ do: 'toggle', line: got.frame.lines[line] });
  });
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
