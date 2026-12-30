/** Random layouts on two grids side by side: pinning, moving, sizing, by API and by mouse, with pinned rows and column groups. */
type Lib = { createGrid: (host: HTMLElement, options: any) => any };
const frame = () => new Promise((ok) => requestAnimationFrame(ok));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const settle = async () => { await wait(50); await frame(); await frame(); await wait(20); await frame(); };

const WATCH = new Set(['columnResized', 'columnMoved', 'columnPinned', 'columnVisible', 'displayedColumnsChanged', 'pinnedRowDataChanged', 'dragStarted', 'dragStopped', 'sortChanged', 'columnGroupOpened']);
const WIDTH = 740, HEIGHT = 300;

export function dice(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (n: number) => Math.floor(next() * n);
  return { next, int, chance: (p: number) => next() < p, pick: <X>(xs: readonly X[]): X => xs[int(xs.length)] };
}
type Dice = ReturnType<typeof dice>;

export const IDS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
function column(r: Dice, field: string, grouped: boolean): any {
  const min = r.chance(0.2) ? 60 + r.int(60) : undefined;
  return {
    field, colId: field,
    ...(r.chance(0.3) ? { width: 60 + r.int(200) } : {}), ...(min ? { minWidth: min } : {}), ...(r.chance(0.2) ? { maxWidth: (min ?? 60) + 60 + r.int(150) } : {}), ...(r.chance(0.15) ? { flex: r.pick([1, 2, 0.3]) } : {}),
    ...(r.chance(0.2) ? { pinned: r.pick(['left', 'right', true]) } : {}), ...(r.chance(0.1) ? { hide: true } : {}),
    ...(r.chance(0.08) ? { lockPinned: true } : {}), ...(!grouped && r.chance(0.08) ? { lockPosition: r.pick([true, 'left', 'right']) } : {}), ...(r.chance(0.08) ? { suppressMovable: true } : {}),
    ...(r.chance(0.08) ? { resizable: false } : {}), ...(r.chance(0.08) ? { lockVisible: true } : {}), ...(r.chance(0.1) ? { suppressSizeToFit: true } : {}),
  };
}
export function columnDefs(r: Dice, groups: boolean): any[] {
  const cols = IDS.map((id) => column(r, id, groups));
  if (!groups) return cols;
  const out: any[] = [];
  for (let at = 0; at < cols.length;) {
    const n = 1 + r.int(4);
    const part = cols.slice(at, at + n);
    at += n;
    if (r.chance(0.3)) { out.push(...part); continue; }
    const deep = part.length > 2 && r.chance(0.4);
    out.push({
      headerName: `G${out.length}`, groupId: `g${out.length}`, ...(r.chance(0.25) ? { marryChildren: true } : {}),
      children: deep ? [{ headerName: 'sub', groupId: `s${out.length}`, children: part.slice(0, 2) }, ...part.slice(2)] : part,
    });
  }
  return out;
}
export const data = (n: number, from = 0) => Array.from({ length: n }, (_, i) => Object.fromEntries(IDS.map((id, k) => [id, `${id}${from + i}${'x'.repeat((i * 7 + k * 3) % 11)}`])));

interface Side { api: any; host: HTMLElement; events: string[] }
/** `can` keeps out steps for headers that are not in view in both. */
type Step = { name: string; run: (s: Side) => any; can?: (s: Side) => boolean };

const POINT = { bubbles: true, cancelable: true, composed: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, view: window };
export const point = (type: string, el: Element | Document, x: number, y: number, more = {}) => el.dispatchEvent(new PointerEvent(type, { ...POINT, clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1, ...more }));
/** The mouse goes down on an element, along some places, and up. All of them count from the grid's corner. */
let pointers = 1;
/** AG Grid has one drag at a time in a page, so they take turns. */
let turn: Promise<void> = Promise.resolve();
const dragged = (...args: Parameters<typeof drag>): Promise<void> => (turn = turn.then(() => drag(...args)));
async function drag({ host, events, api }: Side, el: Element, from: [number, number], path: [number, number][], keys = {}, hold = 0): Promise<void> {
  const more = { ...keys, pointerId: ++pointers };
  const { left, top } = host.getBoundingClientRect();
  point('pointerdown', el, left + from[0], top + from[1], more);
  // TRACE shows what each move did
  const trace = (globalThis as any).TRACE as string[] | undefined;
  let told = events.length;
  // scrolling at the edges goes by a timer, which has to tick at the same moments in both
  const { setInterval: every, clearInterval: never } = window;
  const timers = new Map<number, () => void>();
  let ids = -1;
  Object.assign(window, {
    setInterval: (f: any, ms?: number, ...args: any[]) => { if (ms !== 100) return every(f, ms, ...args); timers.set(ids, () => f(...args)); return ids--; },
    clearInterval: (id: any) => { if (!timers.delete(id)) never(id); },
  });
  const tick = async () => { for (const f of [...timers.values()]) f(); await frame(); };
  for (const [i, [x, y]] of path.entries()) {
    point('pointermove', document, left + x, top + y, more);
    // under load, AG Grid may take two moves for one unless it gets another frame
    await frame();
    await frame();
    if (i % 2 === 1) await tick();
    if (trace) { trace.push(`${x}/${y}: ${events.slice(told).join('; ')} [${api.getColumnState().map((c: any) => `${c.colId}${c.hide ? '-' : ''}${c.pinned?.[0] ?? ''}`).join(' ')}]`); told = events.length; }
  }
  for (let i = 0; i < hold; i++) await tick();
  Object.assign(window, { setInterval: every, clearInterval: never });
  const [x, y] = path[path.length - 1] ?? from;
  point('pointerup', document, left + x, top + y, more);
}
const place = (host: HTMLElement, el: Element) => { const a = host.getBoundingClientRect(), b = el.getBoundingClientRect(); return { left: b.left - a.left, top: b.top - a.top, width: b.width, height: b.height }; };
const inView = (host: HTMLElement, el: Element | null): el is Element => {
  if (!el) return false;
  const p = place(host, el);
  // the scrollbar is not in the same place in both
  if (p.left + p.width / 2 > host.clientWidth - 24 || p.left + p.width / 2 < 0) return false;
  // what is being dragged goes along with the mouse and is not as big in both
  const at = document.elementsFromPoint(host.getBoundingClientRect().left + p.left + p.width / 2, host.getBoundingClientRect().top + p.top + p.height / 2).find((e) => !e.closest('.ag-dnd-ghost, .gridstart-ghost'));
  return at !== undefined && (el.contains(at) || at.contains(el));
};

function step(r: Dice, groups: boolean): Step {
  const id = r.pick(IDS);
  const some = () => [...new Set(Array.from({ length: 1 + r.int(3) }, () => r.pick(IDS)))];
  const kind = r.int(22);
  if (kind < 2) { const ids = some(), pinned = r.pick(['left', 'right', null, null, true]); return { name: `pin ${ids} ${pinned}`, run: ({ api }) => api.setColumnsPinned(ids, pinned) }; }
  if (kind === 2) { const ids = some(), on = r.chance(0.6); return { name: `visible ${ids} ${on}`, run: ({ api }) => api.setColumnsVisible(ids, on) }; }
  if (kind === 3) {
    const state = some().map((colId) => ({ colId, ...(r.chance(0.5) ? { pinned: r.pick(['left', 'right', null]) } : {}), ...(r.chance(0.4) ? { width: 50 + r.int(250) } : {}), ...(r.chance(0.2) ? { flex: r.pick([1, 2, null]) } : {}), ...(r.chance(0.2) ? { hide: r.chance(0.4) } : {}) }));
    const params = { state, applyOrder: r.chance(0.4), ...(r.chance(0.15) ? { defaultState: { pinned: null } } : {}) };
    return { name: `state ${JSON.stringify(params)}`, run: ({ api }) => api.applyColumnState(params) };
  }
  if (kind === 4) { const ids = some(), to = r.int(9); return { name: `move ${ids} to ${to}`, run: ({ api }) => api.moveColumns(ids, to) }; }
  if (kind === 5) { const widths = some().map((key) => ({ key, newWidth: 40 + r.int(260) })); const done = r.chance(0.8); return { name: `widths ${JSON.stringify(widths)} ${done}`, run: ({ api }) => api.setColumnWidths(widths, done) }; }
  if (kind === 6 || kind === 7) {
    const params = r.pick<any>([undefined, undefined, 500 + r.int(700), { defaultMinWidth: 70 + r.int(60) }, { defaultMaxWidth: 90 + r.int(120) }, { columnLimits: some().map((key) => ({ key, minWidth: 90, ...(r.chance(0.5) ? { maxWidth: 140 } : {}) })) }]);
    return { name: `fit ${JSON.stringify(params)}`, run: ({ api }) => api.sizeColumnsToFit(params) };
  }
  if (kind === 8) { const n = r.int(3), where = r.pick(['pinnedTopRowData', 'pinnedBottomRowData']); return { name: `${where} ${n}`, run: ({ api }) => api.setGridOption(where, data(n, 100)) }; }
  if (kind === 9) { const x = r.int(700); return { name: `scroll to ${x}`, run: ({ host }) => { const el = [...host.querySelectorAll<HTMLElement>('*')].filter((e) => e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)); for (const e of el) e.scrollLeft = x; } }; }
  if (kind === 10) { const position = r.pick(['auto', 'start', 'middle', 'end'] as const); return { name: `ensure ${id} ${position}`, run: ({ api }) => api.ensureColumnVisible(id, position) }; }
  if (kind === 11 && r.chance(0.4)) { const w = 480 + r.int(WIDTH - 480); return { name: `grid ${w} wide`, run: ({ host }) => { host.style.width = `${w}px`; } }; }
  if (kind === 11) return { name: 'resetColumnState', run: ({ api }) => api.resetColumnState() };
  if (kind < 16) {
    // the edge of a header
    const level = groups && r.chance(0.35);
    const n = r.int(9);
    const path: [number, number][] = Array.from({ length: 1 + r.int(4) }, () => [r.int(160) - 80, r.int(20)]);
    const shiftKey = r.chance(0.3);
    const handle = (s: Side) => { const el = header(s, level, n)?.querySelector('.ag-header-cell-resize'); return el?.classList.contains('ag-hidden') ? null : el; };
    return { name: `resize ${level ? 'group' : 'column'} ${n} by ${path.map((p) => p[0])}${shiftKey ? ' shift' : ''}`, can: (s) => !!header(s, level, n), run: async (s) => {
      const el = handle(s);
      if (!el) return;
      const p = place(s.host, el);
      const at: [number, number] = [p.left + 4, p.top + 8];
      await dragged(s, el, at, path.map(([x, y]) => [at[0] + x, at[1] + y]), { shiftKey });
    } };
  }
  const level = groups && r.chance(0.3);
  const n = r.int(9);
  const hold = r.chance(0.2) ? 6 + r.int(8) : 0;
  const stops: [number, number][] = Array.from({ length: 1 + r.int(5) }, () => (r.chance(0.12) ? [r.int(WIDTH), HEIGHT + 12] : [r.int(WIDTH - 20) + 2, 10 + r.int(60)]));
  return { name: `drag ${level ? 'group' : 'column'} ${n} over ${stops.map((p) => p.join('/')).join(' ')}${hold ? ` and hold ${hold}` : ''}`, can: (s) => !!header(s, level, n), run: async (s) => {
    const el = header(s, level, n)!;
    const p = place(s.host, el);
    const x = p.left + p.width / 2;
    const path: [number, number][] = [];
    let from: [number, number] = [x, p.top + 10];
    for (const to of stops) {
      // a mouse passes the places between
      for (let i = 1; i <= 4; i++) path.push([Math.round(from[0] + ((to[0] - from[0]) * i) / 4), Math.round(from[1] + ((to[1] - from[1]) * i) / 4)]);
      from = to;
    }
    await dragged(s, el, [x, p.top + 10], path, {}, hold);
  } };
}
/** The header of the nth displayed column, or of its group, if its middle is in view. */
function header({ api, host }: Side, group: boolean, n: number): Element | null {
  const c = api.getAllDisplayedColumns()[n];
  if (!c) return null;
  const el = host.querySelector(`.ag-header-cell[col-id="${c.getColId()}"]`);
  if (!inView(host, el)) return null;
  if (!group) return el;
  const at = place(host, el).left + place(host, el).width / 2;
  const over = [...host.querySelectorAll('.ag-header-group-cell[col-id]:not(.ag-header-group-cell-no-group)')].filter((g) => { const p = place(host, g); return p.left <= at && p.left + p.width > at && inView(host, g); });
  return over[n % 2 === 0 ? 0 : over.length - 1] ?? null;
}

const LATE = 'late';
const show = (x: any): string => JSON.stringify(x, (_, v) => (v === undefined ? '<undefined>' : v)) ?? 'undefined';
const FLAGS = ['ag-header-cell-last-left-pinned', 'ag-header-cell-first-right-pinned', 'ag-cell-last-left-pinned', 'ag-cell-first-right-pinned', 'ag-column-first', 'ag-column-last'];
const flags = (el: Element) => FLAGS.filter((f) => el.classList.contains(f)).map((f) => f.replace(/^ag-(header-)?cell-|^ag-/, '')).join();

function look({ api, host, events }: Side): Record<string, any> {
  const ids = (cols: any[]) => cols.map((c) => c.getColId()).join();
  const boxes = (els: Iterable<Element>) => [...els].filter((el) => inView(host, el)).map((el) => { const p = place(host, el); return { p, text: `${el.getAttribute('col-id')} ${Math.round(p.left)} ${Math.round(p.width)} ${flags(el)} ${el.getAttribute('aria-colindex')}` }; }).sort((a, b) => a.p.left - b.p.left).map((x) => x.text);
  const text = (el: Element | null) => (inView(host, el) ? el.textContent : null);
  const rows = [...host.querySelectorAll<HTMLElement>('.ag-row[row-index]')].filter((el) => ['0', 't-0', 't-1', 'b-0', 'b-1'].includes(el.getAttribute('row-index')!)).sort((a, b) => (a.getAttribute('row-index')! < b.getAttribute('row-index')! ? -1 : 1));
  return {
    events: events.splice(0),
    state: api.getColumnState().map((s: any) => `${s.colId} ${s.width} ${s.hide} ${s.pinned} ${s.flex}`),
    left: ids(api.getDisplayedLeftColumns()), centre: ids(api.getDisplayedCenterColumns()), right: ids(api.getDisplayedRightColumns()), all: ids(api.getAllDisplayedColumns()),
    at: api.getAllDisplayedColumns().map((c: any) => `${c.getColId()} ${c.getLeft()} ${c.getActualWidth()} ${c.getPinned()}`),
    pinning: [api.isPinning(), api.isPinningLeft(), api.isPinningRight()].join(), seen: show(api.getHorizontalPixelRange()),
    headers: boxes(host.querySelectorAll('.ag-header-cell[col-id]')), groups: boxes(host.querySelectorAll('.ag-header-group-cell[col-id]:not(.ag-header-group-cell-no-group)')).map((t) => t.replace(/^\S+ /, '')),
    rows: rows.map((el) => `${el.getAttribute('row-index')} ${el.getAttribute('row-id')} ${el.getAttribute('aria-rowindex')} ${el.classList.contains('ag-row-pinned')} | ${boxes(el.querySelectorAll('.ag-cell')).join(' | ')} | ${text(el.querySelector('.ag-cell[col-id="a"]'))}`),
    count: [api.getPinnedTopRowCount(), api.getPinnedBottomRowCount(), api.getPinnedTopRow(0)?.data.a].join(),
  };
}

const cols = (e: any) => e.columns?.map((c: any) => c.getColId()).join();
export const flat = (type: string, e: any) => {
  if (type === 'columnResized') return `${type} ${cols(e)} ${e.finished} ${e.source} flex:${e.flexColumns?.map((c: any) => c.getColId())}`;
  if (type === 'columnMoved') return `${type} ${cols(e)} ${e.column?.getColId()} ${e.finished} ${e.toIndex} ${e.source}`;
  if (type === 'columnPinned') return `${type} ${cols(e)} ${e.pinned} ${e.source}`;
  if (type === 'columnVisible') return `${type} ${cols(e)} ${e.visible} ${e.source}`;
  return type;
};

export async function layouts(libs: Lib[], from: number, runs: number, steps: number): Promise<{ name: string; failed: string | null }[]> {
  // what a drag is over goes by what is on the screen, so they all have a place there
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:fixed;left:0;top:0;display:grid;grid-template-columns:auto auto;gap:22px 20px';
  document.body.append(wrap);
  const out: { name: string; failed: string | null }[] = [];
  const ends: (() => void)[] = [];
  const one = async (seed: number) => {
    const r = dice(seed);
    const groups = seed % 2 === 0;
    const defs = columnDefs(r, groups);
    const own = {
      ...(r.chance(0.2) ? { colResizeDefault: 'shift' } : {}), ...(r.chance(0.2) ? { suppressDragLeaveHidesColumns: true } : {}), ...(r.chance(0.2) ? { suppressMoveWhenColumnDragging: true } : {}), ...(r.chance(0.05) ? { suppressMovableColumns: true } : {}),
      pinnedTopRowData: r.chance(0.5) ? data(1 + r.int(2), 50) : undefined, pinnedBottomRowData: r.chance(0.4) ? data(1, 60) : undefined,
    };
    const box = document.createElement('div');
    box.style.cssText = 'display:contents';
    wrap.append(box);
    const sides = libs.map(({ createGrid }): Side => {
      const host = document.createElement('div');
      host.style.cssText = `width:${WIDTH}px;height:${HEIGHT}px`;
      box.append(host);
      const events: string[] = [];
      const api = createGrid(host, { theme: 'legacy', rowHeight: 30, headerHeight: 40, groupHeaderHeight: 30, animateRows: false, suppressColumnMoveAnimation: true, columnDefs: structuredClone(defs), rowData: data(30), ...structuredClone(own) });
      api.addGlobalListener((type: string, e: any) => { if (WATCH.has(type)) events.push(flat(type, e)); });
      return { api, host, events };
    });
    await wait(400);
    for (const s of sides) s.events.length = 0;
    const history = [`options ${show(own)} ${show(defs)}`];
    let failed: string | null = null;
    const compare = (what: string) => {
      const [a, b] = sides.map(look);
      // AG Grid may get to letting go of pinned columns only when something else happens
      const late = a.events.some((e: string) => e.endsWith('viewportSizeFeature')) && !b.events.some((e: string) => e.endsWith('viewportSizeFeature'));
      if (late) return LATE;
      // AG Grid tells of moving no columns at all when those it drags may not be in that section
      for (let i; (i = a.events.findIndex((e: string) => e.startsWith('columnMoved  '))) >= 0;) a.events.splice(i > 0 && a.events[i - 1] === 'displayedColumnsChanged' ? i - 1 : i, i > 0 && a.events[i - 1] === 'displayedColumnsChanged' ? 2 : 1);
      for (const k of Object.keys(a)) {
        if (show(a[k]) === show(b[k])) continue;
        const i = Array.isArray(a[k]) ? a[k].findIndex((x: any, j: number) => show(x) !== show(b[k][j])) : -1;
        return `${what}: ${k}\n    ag:  ${show(i < 0 ? a[k] : a[k].slice(i, i + 6)).slice(0, 900)}\n    own: ${show(i < 0 ? b[k] : b[k].slice(i, i + 6)).slice(0, 900)}\n  before: ${a.state.join(', ')}\n  after: ${[history[0].slice(0, 1800), ...history.slice(1).slice(-Number((globalThis as any).STEPS ?? 4))].join('\n         ')}`;
      }
      return null;
    };
    failed = compare('at first');
    for (let k = 0; k < steps && failed === null; k++) {
      const s = step(r, groups);
      if (s.can && !sides.every(s.can)) continue;
      history.push(s.name);
      await Promise.all(sides.map(async (side) => { try { await s.run(side); } catch (e) { side.events.push(`threw ${(e as Error).message}`); } }));
      await settle();
      failed = compare(`step ${k}`);
    }
    if (failed === LATE) failed = null;
    // the others keep their place until all are through
    if (!(globalThis as any).KEEP) ends.push(() => { for (const { api } of sides) api.destroy(); box.remove(); });
    out.push({ name: `run ${seed}`, failed });
  };
  for (let at = 0; at < runs; at += 3) await Promise.all(Array.from({ length: Math.min(3, runs - at) }, (_, i) => one(from + at + i))).then(() => { for (const f of ends.splice(0)) f(); });
  if (!(globalThis as any).KEEP) wrap.remove();
  return out;
}
