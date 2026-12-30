/** Dragging rows by their handles: within a grid, to another one and to elsewhere on the page, with what the page is asked and told on the way. Each grid plays the whole run by itself. */
import { dice, point } from './layout';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
const frame = () => new Promise((ok) => requestAnimationFrame(ok));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const W = 520, H = 290;
let pointers = 5000;

async function play(lib: Lib, seed: number, steps: number, full: boolean, theirs: boolean): Promise<{ name: string; state: string }[]> {
  const r = dice(seed + 47000);
  const page = document.createElement('div');
  page.style.cssText = 'position:fixed;left:0;top:0;width:1200px;height:700px;background:#fff';
  document.body.replaceChildren(page);
  const box = (left: number, top: number, w: number, h: number) => { const el = document.createElement('div'); el.className = 'ag-theme-alpine'; el.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:${w}px;height:${h}px`; page.append(el); return el; };
  const host = box(20, 60, W, H), other = box(600, 60, 420, H), yard = box(20, 420, 300, 100);
  let log: string[] = [];
  const grouped = full && r.chance(0.35), tree = full && !grouped && r.chance(0.25), wide = grouped && r.chance(0.4), uneven = r.chance(0.2) && !full, many = r.chance(0.3);
  const managed = r.chance(0.65), both = r.chance(0.35), entire = r.chance(0.2), custom = r.chance(0.2), judged = r.int(8), ranges = full && r.chance(0.3);
  const rows = Array.from({ length: many ? 60 : 9 }, (_, i) => ({ id: `r${i}`, a: `a${i}`, b: (i * 7) % 5, g: `g${i % 3}`, path: i % 4 ? [`p${i - (i % 4)}`, `p${i}`] : [`p${i}`] }));
  /** The end is a pixel further down in one of them, so heights are told from the top of the view. */
  let ended = false;
  const down = (e: any) => { if (e.api === (globalThis as any).__second) return Math.round(e.y); const a = scrolled(host); return ended ? '~' : Math.round(e.y - a); };
  const scroller = (h: HTMLElement) => [...h.querySelectorAll<HTMLElement>('*')].find((e) => e.scrollTop > 0);
  const scrolled = (h: HTMLElement) => { const el = scroller(h); if (!el) return 0; if (el.scrollTop >= el.scrollHeight - el.clientHeight - 1) ended = true; return el.scrollTop; };
  const id = (n: any) => (n ? n.id ?? n.data?.id ?? '?' : String(n));
  const dropOf = (p: any) => p && `${id(p.source)}>${id(p.target)} ${p.position} ${p.pointerPos} ${p.allowed ? 'yes' : 'no'}${p.moved ? ' moved' : ''}${p.rowDragManaged ? ' managed' : ''}${p.sameGrid ? '' : ' foreign'}${p.withinGrid ? '' : ' outside'} over ${p.overIndex} ${id(p.overNode)} y ${down(p)} [${p.rows.map(id)}] in ${id(p.newParent)}`;
  const said = (name: string, e: any) => log.push(`${name} ${id(e.node)} [${e.nodes.map(id)}] over ${e.overIndex} ${id(e.overNode)} y ${down(e)} ${ended ? '~' : e.vDirection} | ${dropOf(e.rowsDrop)}`);
  const judges = [undefined, undefined, undefined, undefined,
    (p: any) => p.overIndex % 3 !== 1, (p: any) => (p.overIndex === 2 ? { position: 'above', highlight: true } : { highlight: p.overIndex > 0 }),
    (p: any) => ({ rows: p.rows.slice(0, 1), allowed: p.position !== 'none' }), (p: any) => (p.target && p.overIndex === 3 ? { target: p.api.getDisplayedRowAtIndex(1), changed: true } : null)];
  const judge = judges[judged];
  const text = (p: any, n: number) => `${n} of ${id(p.rowNode)} ${p.rowNodes?.length} ${p.columns?.[0]?.getColId()} ${p.defaultTextValue}`;
  const EVENTS = ['cellValueChanged', 'rowGroupOpened', 'dragStarted', 'dragStopped', 'dragCancelled', 'rowDragEnter', 'rowDragMove', 'rowDragLeave', 'rowDragEnd', 'rowDragCancel', 'modelUpdated', 'rowDataUpdated', 'cellFocused', 'cellFocusCleared', 'selectionChanged'];
  const hears = (who: string) => Object.fromEntries(EVENTS.map((e) => [`on${e[0].toUpperCase()}${e.slice(1)}`, (p: any) => {
    if (e.startsWith('rowDrag')) said(`${who} ${e}`, p);
    // AG Grid may leave the focus on a group that is gone
    else if (e === 'cellFocusCleared' || (e === 'cellFocused' && p.rowIndex == null)) { if (!grouped) log.push(`${who} no focus`); }
    // and starts dragging out a range as well when a whole row can be dragged
    else if (ranges && e.startsWith('drag')) return;
    else if (e === 'cellValueChanged') log.push(`${who} ${e} ${id(p.node)} ${p.column.getColId()} ${p.oldValue}>${p.newValue} ${p.source}`);
    else if (e === 'rowGroupOpened') log.push(`${who} ${e} ${id(p.node)} ${p.expanded}`);
    else log.push(`${who} ${e} ${p.rowIndex ?? ''} ${p.column?.getColId?.() ?? ''} ${p.forceBrowserFocus ?? ''} ${p.preventScrollOnBrowserFocus ?? ''}`.trim()); }]));
  const fromCell = (p: any) => {
    const el = document.createElement('span'), grab = document.createElement('b');
    grab.className = 'mine'; grab.textContent = '#';
    el.append(grab, ` ${p.value}`);
    p.registerRowDragger(grab, px, undefined, always);
    return el;
  };
  const soon = r.chance(0.5);
  const px = r.pick([undefined, 0, 12]), always = r.chance(0.3);
  const drags = r.pick<any>([true, true, true, (p: any) => (p.data?.b ?? 1) !== 2, undefined]);
  const boxes = r.chance(0.3);
  const start: any = {
    rowData: rows.map((x) => ({ ...x })), getRowId: (p: any) => p.data.id, theme: 'legacy', animateRows: false, rowHeight: 30, headerHeight: 32, suppressColumnVirtualisation: true, domLayout: 'normal', ...(full ? { suppressGroupRowsSticky: true, suppressStickyTotalRow: true } : {}),
    ...(managed ? { rowDragManaged: true } : {}), ...(r.chance(0.3) ? { suppressMoveWhenRowDragging: true } : {}), ...(r.chance(0.5) ? { rowDragMultiRow: true } : {}), ...(entire ? { rowDragEntireRow: true } : {}),
    ...(r.chance(0.25) ? { rowDragText: text } : {}), ...(judge ? { isRowValidDropPosition: (p: any) => { log.push(`may ${dropOf(p)}`); return judge(p); } } : {}),
    rowSelection: { mode: 'multiRow', checkboxes: false, headerCheckbox: false, enableClickSelection: false }, ...(uneven ? { getRowHeight: (p: any) => 24 + ((Number(p.node.id?.match(/\d+$/)?.[0] ?? 0) * 7) % 30) } : {}),
    ...(r.chance(0.15) ? { pinnedTopRowData: [{ id: 'top', a: 'top', b: 1, g: 'g0' }] } : {}), ...(r.chance(0.15) && !tree ? { pagination: true, paginationPageSize: 5, paginationPageSizeSelector: false } : {}),
    ...(ranges ? { cellSelection: true } : {}), ...(r.chance(0.7) ? { refreshAfterGroupEdit: true } : {}), ...(full ? { rowDragInsertDelay: soon ? 1 : 1e6 } : {}),
    ...(grouped ? { groupDefaultExpanded: r.pick([-1, 0, 1]), ...(wide ? { groupDisplayType: 'groupRows', groupRowRendererParams: { rowDrag: r.chance(0.7) } } : { autoGroupColumnDef: { width: 180, rowDrag: r.pick<any>([true, undefined, (p: any) => p.node.group]) } }), ...(r.chance(0.3) ? { groupTotalRow: 'bottom' } : {}) } : {}),
    ...(tree ? { treeData: true, getDataPath: (d: any) => d.path, groupDefaultExpanded: r.pick([-1, 0]), autoGroupColumnDef: { width: 180, rowDrag: r.pick([true, undefined]) } } : {}),
    columnDefs: [
      { field: 'a', width: 150, rowDrag: drags, ...(r.chance(0.2) ? { rowDragText: (p: any, n: number) => `col ${text(p, n)}` } : {}), ...(boxes ? { checkboxSelection: true } : {}), ...(r.chance(0.2) ? { editable: true } : {}), ...(r.chance(0.2) ? { pinned: 'left' } : {}) },
      { field: 'b', width: 100, ...(custom ? { cellRenderer: fromCell } : {}) }, { field: 'g', width: 100, ...(grouped ? { rowGroup: true, hide: true } : {}) },
    ],
    ...hears('A'),
  };
  const api = lib.createGrid(host, start);
  const second = both ? lib.createGrid(other, {
    rowData: rows.slice(0, 3).map((x) => ({ ...x, id: `s${x.id}` })), getRowId: (p: any) => p.data.id, theme: 'legacy', animateRows: false, rowHeight: 30, headerHeight: 32,
    // Enterprise takes in no rows of another grid by itself, Community does, and so does its documentation
    ...(r.chance(0.7) && !full ? { rowDragManaged: true } : {}), ...(r.chance(0.3) ? { suppressMoveWhenRowDragging: true } : {}), columnDefs: [{ field: 'a', width: 150, rowDrag: true }, { field: 'b', width: 100 }], ...hears('B'),
  }) : null;
  const yards = { getContainer: () => yard, ...Object.fromEntries((['Enter', 'Leave', 'ging', 'Stop', 'Cancel'] as const).map((e) => [`onDrag${e}`, (p: any) => said(`yard ${e} ${p.type}`, p)])) };
  (globalThis as any).__second = second;
  if (second) api.addRowDropZone(second.getRowDropZoneParams({ onDragStop: (p: any) => said(`B stop ${p.type}`, p) }));
  if (r.chance(0.4)) api.addRowDropZone(yards);
  // AG Grid only looks at its handles again when something else has changed
  const again = () => { const v = api.getGridOption('suppressRowDrag') === true; api.setGridOption('suppressRowDrag', !v); api.setGridOption('suppressRowDrag', v); };
  again();
  const how = { refresh: start.refreshAfterGroupEdit, soon, managed, both, entire, custom, judged, grouped, tree, wide, uneven, many, ranges, px, always };
  await wait(60);
  const out: { name: string; state: string }[] = [];
  const shown = (el: Element) => { const s = getComputedStyle(el); return el.getBoundingClientRect().width > 0 && s.visibility !== 'hidden'; };
  const rowsIn = (h: HTMLElement) => [...h.querySelectorAll<HTMLElement>('.ag-row[row-index]')].filter((el) => el.closest('.ag-theme-alpine') === h && !/^[tb]-/.test(el.getAttribute('row-index')!) && !el.closest('[class*="pinned-top"],[class*="pinned-bottom"],[class*="floating"]'));
  const listed = (a: any) => { const l: string[] = []; for (let i = 0; i < a.getDisplayedRowCount(); i++) l.push(id(a.getDisplayedRowAtIndex(i))); return l.join(); };
  // a total row that is made anew during a drag takes that over from its group there, and stays that way
  const ownTotal = (el: Element, c: string) => c === 'ag-row-dragging' && el.getAttribute('row-id')!.startsWith('rowGroupFooter_') && el.getAttribute('row-id') !== dragged;
  let dragged: string | null = null;
  /** At the end AG Grid scrolls a pixel further than there is anything to see. */
  const even = async () => {
    for (const h of theirs ? [host, other] : []) { const el = scroller(h); if (el && el.scrollTop > el.scrollHeight - el.clientHeight - 1) el.scrollTop--; }
    await frame(); await frame(); await wait(40);
  };
  const looks = (h: HTMLElement) => rowsIn(h).map((el) => [el.getAttribute('row-index'), el.getAttribute('row-id'), ...[...el.classList].filter((c) => /dragging|highlight/.test(c) && !(theirs && ownTotal(el, c))).sort(),
    ...[...el.querySelectorAll('.ag-row-drag,.mine')].map((g) => (!shown(g) ? 'none' : g.classList.contains('ag-drag-handle-disabled') ? 'off' : 'on'))].join(' ')).sort((a, b) => parseInt(a) - parseInt(b));
  const state = () => {
    const ghost = document.querySelector('.ag-dnd-ghost');
    const spot = api.getRowDropPositionIndicator(), focus = api.getFocusedCell();
    const el = scroller(host);
    scrolled(host);
    const top = ended ? 'some' : el?.scrollTop ?? 0;
    // which rows beyond the view are drawn is each grid's own business
    const seen = (h: HTMLElement) => { const { top: t, bottom: b } = h.getBoundingClientRect(); const near = new Set(rowsIn(h).filter((el) => { const x = el.getBoundingClientRect(); return x.bottom > t + 38 && x.top < b - 6; }).map((el) => el.getAttribute('row-index'))); return looks(h).filter((l) => near.has(l.split(' ')[0])); };
    const s = JSON.stringify({ order: listed(api), second: second && listed(second), rows: seen(host), others: second && seen(other), top, ghost: ghost && `${ghost.textContent!.trim().replace(/^1 rows$/, '1 row')}${ghost.classList.contains('ag-dnd-ghost-not-allowed') ? ' no' : ''}`,
      spot: `${id(spot.row)} ${spot.dropIndicatorPosition}`, focus: focus?.rowIndex != null ? `${focus.rowIndex} ${focus.column.getColId()}` : null, log });
    log = [];
    return s;
  };
  const middle = (el: Element, u = 0.5, v = 0.5): [number, number] => { const b = el.getBoundingClientRect(); return [Math.round(b.left + b.width * u), Math.round(b.top + b.height * v)]; };
  const spots: (() => [string, () => [number, number]])[] = [
    ...Array.from({ length: 9 }, () => (): [string, () => [number, number]] => { const i = r.int(9), v = 0.05 + r.next() * 0.9; return [`row ${i} ${v.toFixed(2)}`, () => { const all = rowsIn(host).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).filter((el) => el.getBoundingClientRect().top >= 60 + 32); const el = all[Math.min(i, all.length - 1)]; return el ? [200, middle(el, 0, v)[1]] : [200, 200]; }]; }),
    () => ['header', () => [150, 60 + 12]], () => ['foot', () => [160, 60 + H - 8]], () => ['foot', () => [160, 60 + H - 6]], () => ['nowhere', () => [597, 200 + r0]], () => ['yard', () => [120, 470]],
    ...(both ? [0, 1, 2, 3].map(() => (): [string, () => [number, number]] => { const i = r.int(4), v = 0.05 + r.next() * 0.9; return [`other ${i}`, () => [700, Math.round(60 + 34 + 30 * (i + v))]]; }) : []),
  ];
  const r0 = r.int(20);
  const drag = async (grab: () => Element | null, path: [string, () => [number, number]][], end: string) => {
    const el = grab();
    if (!el || !shown(el) || el.classList.contains('ag-drag-handle-disabled')) return;
    const more = { pointerId: ++pointers };
    dragged = el.closest('.ag-row')!.getAttribute('row-id');
    // as high up in the row in both
    const [x] = middle(el), [, y] = middle(el.closest('.ag-row')!);
    const { top, bottom } = el.closest('.ag-theme-alpine')!.getBoundingClientRect();
    if (y < top + 45 || y > bottom - 20) return;
    // scrolling at the edges goes by a timer, which has to tick at the same moments in both
    const { setInterval: every, clearInterval: never } = window;
    const timers = new Map<number, () => void>();
    let ids = -1;
    Object.assign(window, {
      setInterval: (f: any, ms?: number, ...args: any[]) => { if (ms !== 100) return every(f, ms, ...args); timers.set(ids, () => f(...args)); return ids--; },
      clearInterval: (n: any) => { if (!timers.delete(n)) never(n); },
    });
    const note = async (name: string) => { await wait(20); await frame(); await frame(); const kindOf = (l: string) => l.split(' ').slice(0, 2).join().replace(/^may.*/, 'may'); if (name === 'tick') log = log.filter((l, i) => !log.slice(i + 1).some((x) => kindOf(x) === kindOf(l))); out.push({ name, state: state() }); };
    let at: [number, number] = [x, y];
    point('pointerdown', el, x, y, more);
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: x, clientY: y, view: window }));
    await note('down');
    point('pointermove', document, x + 2, y + 6, more);
    await note('a bit');
    for (const [name, to] of path) {
      at = to();
      point('pointermove', document, ...at, more);
      await note(`over ${name} ${at}`);
      // they do not scroll as far in one go
      { for (let k = 0; k < 9 && timers.size > 0; k++) { for (const f of [...timers.values()]) f(); await wait(20); await frame(); await frame(); } if (timers.size > 0) timers.clear();
        await even();
        // how many steps it took to the end is left out, and with it what was told on the way
        point('pointermove', document, at[0] + 1, at[1], more);
        await wait(20);
        log = [];
        await note('tick');
      }
    }
    if (end === 'escape') document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    if (end === 'let go') point('pointermove', document, at[0], at[1] + 1, more);
    point('pointerup', document, at[0], at[1] + (end === 'let go' ? 1 : 0), more);
    Object.assign(window, { setInterval: every, clearInterval: never });
  };
  const rowEl = (i: number, h = host) => rowsIn(h).find((el) => el.getAttribute('row-index') === String(i)) ?? null;
  const dragging = (): [string, () => Promise<void> | void] => {
    const i = r.int(9), by = r.pick(['grip', 'grip', 'grip', ...(entire && !ranges ? ['row', 'row'] : []), ...(custom ? ['mine', 'mine'] : []), ...(both ? ['B'] : [])]);
    // when a wait is over, AG Grid takes the mouse to still be where it was, even when it has left the grid since
    const path = Array.from({ length: 1 + r.int(5) }, () => r.pick(full && soon ? spots.slice(0, 12) : spots)()), end = r.pick(['drop', 'drop', 'let go', 'escape']);
    const grab = () => by === 'B' ? rowEl(i % 3, other)?.querySelector('.ag-row-drag') ?? null : by === 'grip' ? rowEl(i)?.querySelector('.ag-row-drag') ?? null : by === 'mine' ? rowEl(i)?.querySelector('.mine') ?? null : rowEl(i)?.querySelector('.ag-cell[col-id="b"]') ?? rowEl(i);
    return [`drag ${i} by ${by} ${path.map(([n]) => n)} ${end}`, () => drag(grab, path, end)];
  };
  let added = 0;
  const make: (() => [string, () => Promise<void> | void])[] = [
    ...Array.from({ length: 10 }, () => dragging),
    () => { const k = r.pick([start.pagination ? 'suppressRowDrag' : 'rowDragManaged', 'suppressRowDrag', 'suppressMoveWhenRowDragging', 'rowDragMultiRow']), v = r.chance(0.6); return [`${k} ${v}`, () => { api.setGridOption(k, v); again(); }]; },
    () => { const sort = r.pick(['asc', null, null, null]); return [`sort ${sort}`, () => api.applyColumnState({ state: [{ colId: 'b', sort }] })]; },
    () => { const q = r.pick(['', '', '1']); return [`filter ${q}`, () => api.setGridOption('quickFilterText', q)]; },
    () => { const ids = [r.int(9), r.int(9), r.int(9)], on = r.chance(0.8); return [`select ${ids} ${on}`, () => api.setNodesSelected({ nodes: ids.map((i) => api.getRowNode(`r${i}`)).filter(Boolean), newValue: on })]; },
    () => { const i = r.int(9), c = r.pick(['a', 'b']); return [`focus ${i} ${c}`, () => {
      // AG Grid leaves a cell that is half behind the header there
      const cell = rowEl(i)?.querySelector(`[col-id="${c}"]`), box = cell?.getBoundingClientRect(), all = host.getBoundingClientRect();
      if (box && box.top >= host.querySelector('.ag-header')!.getBoundingClientRect().bottom + (start.pinnedTopRowData ? 29 : -1) && box.bottom < all.bottom - 24) api.setFocusedCell(i, c);
    }]; },
    () => { const i = r.int(10), p = r.pick(['above', 'below', 'inside', 'none', 'odd']); return [`mark ${i} ${p}`, () => api.setRowDropPositionIndicator({ row: api.getDisplayedRowAtIndex(i) ?? null, dropIndicatorPosition: p })]; },
    () => { const at = r.int(10), n = ++added; return [`add at ${at}`, () => { api.applyTransaction({ add: [{ id: `n${n}`, a: `new ${n}`, b: n % 5, g: `g${n % 4}`, path: [`n${n}`] }], addIndex: tree ? undefined : at }); }]; },
    () => { const i = r.int(9); return [`remove r${i}`, () => { const n = api.getRowNode(`r${i}`); if (n?.data) api.applyTransaction({ remove: [n.data] }); }]; },
    () => { const i = r.int(9), v = r.int(4); return [`set r${i} b=${v}`, () => { api.getRowNode(`r${i}`)?.setDataValue('b', v); }]; },
    () => ['yard off', () => { api.removeRowDropZone(yards); again(); }],
    ...(many ? [() => { const i = r.int(50); return [`scroll to ${i}`, () => { if (i < api.getDisplayedRowCount()) api.ensureIndexVisible(i, 'top'); }] as [string, () => void]; }] : []),
  ];
  // AG Grid draws renderers of your own a little later
  for (let k = 0; k < 40 && custom && !host.querySelector('.mine'); k++) await wait(25);
  for (let k = 0; k < steps; k++) {
    const [name, act] = r.pick(make)();
    const from = out.length;
    await act();
    await even();
    await wait(30);
    await frame();
    await frame();
    out.push({ name, state: state() });
    for (const o of out.slice(from, -1)) o.name = `${name}: ${o.name}`;
  }
  out[0].name += ` ${JSON.stringify(how)}`;
  api.destroy();
  second?.destroy();
  return out;
}

export async function rowDrags(libs: Lib[], from: number, runs: number, steps: number, full = false) {
  const out: { name: string; failed: string | null }[] = [];
  for (let i = from; i < from + runs; i++) {
    const seen = [];
    for (const lib of libs) seen.push(await play(lib, i, steps, full, lib === libs[0]).catch((e) => [{ name: 'threw', state: JSON.stringify({ threw: String(e.stack) }) }]));
    const [ag, own] = seen;
    const k = ag.findIndex((x, n) => x.state !== own[n]?.state);
    let failed: string | null = null;
    if (k >= 0 || ag.length !== own.length) {
      const a = JSON.parse(ag[Math.max(0, k)].state), b = JSON.parse(own[Math.max(0, k)]?.state ?? '{}');
      (globalThis as any).TRACE?.push(...[ag, own].flatMap((l) => [l === ag ? '== AG' : '== own', ...l.slice(Math.max(0, k - 4), k + 2).map((x) => `${x.name}\n    ${JSON.stringify({ ...JSON.parse(x.state), rows: undefined })}`)]));
      failed = `step ${k}, ${ag[Math.max(0, k)].name} / ${own[Math.max(0, k)]?.name}, ${ag[0].name.replace(/^[^{]*/, '')}: ${Object.keys({ ...a, ...b }).filter((p) => JSON.stringify(a[p]) !== JSON.stringify(b[p])).map((p) => {
        if (!Array.isArray(a[p]) || !Array.isArray(b[p])) return `${p}\n   ${JSON.stringify(a[p])}\n   ${JSON.stringify(b[p])}`;
        const at = Array.from({ length: Math.max(a[p].length, b[p].length) }, (_, n) => n).find((n) => a[p][n] !== b[p][n])!;
        return `${p} (${a[p].length}/${b[p].length}) at ${at}\n   ${a[p].slice(at, at + 3).join('\n   ')}\n   --\n   ${b[p].slice(at, at + 3).join('\n   ')}`;
      }).join('\n ')}`;
    }
    out.push({ name: `row drags ${i}`, failed });
  }
  return out;
}
