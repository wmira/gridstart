/** Groups and total rows that stay in view while the grid scrolls, against AG Grid Enterprise. */
import { dice } from './layout';

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const H = 20;
/** A row that sticks is the same to a pixel or two, for the rounding of where it is. */
const near = (a: any, b: any) => a.top.length === b.top.length && a.bottom.length === b.bottom.length && a.focus === b.focus && Math.abs(a.scroll - b.scroll) <= 2
  && (['top', 'bottom'] as const).every((k) => a[k].every(([id, y]: [string, number], i: number) => id === b[k][i][0] && Math.abs(y - b[k][i][1]) <= 2));

function look({ api, host }: { api: any; host: HTMLElement }) {
  // where the edges of rows of all heights are cannot be avoided
  const slack = api.getGridOption('getRowHeight') ? 5 : 2;
  const port = host.querySelector<HTMLElement>('.ag-grid-viewport') ?? host.querySelector<HTMLElement>('.ag-body-viewport')!;
  const from = port.getBoundingClientRect().top;
  const rows = (where: string) => [...host.querySelectorAll(`.ag-grid-sticky-${where}-rows-container .ag-row`)]
    .map((el) => [el.getAttribute('row-id'), Math.round(el.getBoundingClientRect().top - from)] as [string, number]).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  const at = api.getFocusedCell();
  const down = port.clientHeight - 3;
  // a sliver of a row at the edge, or below another, does not count
  const seen = (all: [string, number][], up: boolean) => all.filter(([, y], i) => (up ? i === 0 || y > all[i - 1][1] + slack : y < (all[i + 1]?.[1] ?? down) - slack));
  return { scroll: Math.round(port.scrollTop), top: seen(rows('top'), true), bottom: seen(rows('bottom'), false), focus: at && `${at.rowIndex} ${at.column.getColId()}` };
}

/** How high the rows are, and whether each starts where the one before it ends. */
function heights(api: any) {
  const rows = Array.from({ length: api.getDisplayedRowCount() }, (_, i) => api.getDisplayedRowAtIndex(i));
  return { all: rows.map((n) => n.rowHeight).join(' '), fit: rows.every((n, i) => i === 0 || rows[i - 1].rowTop + rows[i - 1].rowHeight === n.rowTop) };
}

async function run(LIBS: any[], seed: number, steps: number, cut: () => void): Promise<string | null> {
  const r = dice(seed + 77000);
  const few = r.chance(0.3);
  const data = Array.from({ length: 50 + r.int(150) }, (_, i) => ({ id: `r${i}`, a: `a${r.int(few ? 2 : 6)}`, b: `b${r.int(4)}`, c: `c${r.int(3)}`, v: r.int(100) }));
  const group = r.pick([['a'], ['a', 'b'], ['a', 'b', 'c'], ['a', 'b'], []]);
  const options = {
    groupDefaultExpanded: r.pick([-1, -1, 1, 0]),
    ...(r.chance(0.7) && { groupTotalRow: r.pick(['top', 'bottom', 'bottom']) }), ...(r.chance(0.6) && { grandTotalRow: r.pick(['top', 'bottom', 'bottom', 'pinnedTop', 'pinnedBottom']) }),
    ...(r.chance(0.3) && { groupDisplayType: r.pick(['multipleColumns', 'groupRows']) }), ...(r.chance(0.15) && { groupHideParentOfSingleChild: r.pick([true, 'leafGroupsOnly']) }),
    ...(r.chance(0.1) && { groupHideOpenParents: true }), ...(r.chance(0.15) && { suppressGroupRowsSticky: true }), ...(r.chance(0.3) && { suppressStickyTotalRow: r.pick([true, 'grand', 'group']) }),
    ...(r.chance(0.4) && { stickyRowsMaxViewportRatio: r.pick([0.2, 0.3, 0.7, 1]) }), ...(r.chance(0.15) && { pinnedTopRowData: [{ id: 'p', v: 1 }] }), ...(r.chance(0.15) && { pivotMode: true }),
  } as any;
  // with a pinned total row besides, AG Grid's rows that stick cover one of the pinned ones
  if (/^pinned/.test(options.grandTotalRow)) delete options.pinnedTopRowData;
  const height = 180 + r.int(8) * 20;
  // by the row and a number of ours, so that asking again can give another
  const turn = { at: 0 };
  const tall = r.chance(0.5) ? (n: any) => { if (n.rowPinned) return 25; const k = [...String(n.id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7 + turn.at); return k % 5 === 0 ? undefined : 12 + (k % 7) * 5; } : null;
  if (tall) options.getRowHeight = (p: any) => tall(p.node);
  const box = document.createElement('div');
  box.style.cssText = 'display:flex;gap:8px';
  document.body.append(box);
  const sides = LIBS.map(({ createGrid }) => {
    const host = document.createElement('div');
    host.style.cssText = `width:700px;height:${height}px;flex:none`;
    box.append(host);
    const columnDefs = [...['a', 'b', 'c'].map((field) => ({ field, width: 80, rowGroup: group.includes(field), hide: group.includes(field) })), { field: 'v', width: 80, aggFunc: 'sum' }];
    return { host, api: createGrid(host, { theme: 'legacy', rowHeight: H, headerHeight: 30, animateRows: false, columnDefs, rowData: structuredClone(data), getRowId: (p: any) => p.data.id, ...options }) };
  });
  await wait(400);
  const history = [`options ${JSON.stringify({ height, group, rows: data.length, ...options })}`];
  const port = (s: (typeof sides)[number]) => (s.host.querySelector('.ag-grid-viewport') ?? s.host.querySelector('.ag-body-viewport'))!;
  let failed: string | null = null;
  let twice = false;
  let n = 1000;
  // with one run only, what each key did
  let told: string[] = [];
  for (let k = 0; k < steps && failed === null; k++) {
    const kind = r.int(20);
    const lines = sides[0].api.getDisplayedRowCount();
    const at = r.int(Math.max(1, lines));
    if (tall && r.chance(0.12)) {
      const h = 10 + r.int(50);
      const which = r.int(3);
      if (which === 0) turn.at++;
      history.push(`heights ${which === 0 ? 'again' : `of ${at} ${which === 1 ? h : null}`}`);
      for (const { api } of sides) {
        if (which === 0) api.resetRowHeights();
        else { api.getDisplayedRowAtIndex(at)?.setRowHeight(which === 1 ? h : null); api.onRowHeightChanged(); }
      }
      await wait(60);
    }
    let name = '';
    let act: (s: (typeof sides)[number]) => void;
    if (kind < 10) {
      // away from the edges of rows, so that a pixel does not decide what sticks
      const y = r.int(lines) * H + r.pick([5, 9, 14]);
      name = `scroll ${y}`;
      act = ({ host }) => { (host.querySelector('.ag-grid-viewport') ?? host.querySelector('.ag-body-viewport'))!.scrollTop = y; };
    } else if (kind < 12) { name = `line ${at} open or close`; act = ({ api }) => { const node = api.getDisplayedRowAtIndex(at); if (node?.isExpandable()) node.setExpanded(!node.expanded); }; }
    else if (kind < 14) { const where = r.pick(['top', 'bottom', 'middle', null]); name = `show line ${at} ${where}`; act = ({ api }) => api.ensureIndexVisible(at, where); }
    else if (kind < 15) { const d = { id: `r${n++}`, a: `a${r.int(6)}`, b: `b${r.int(4)}`, c: `c${r.int(3)}`, v: 1 }; name = `add ${JSON.stringify(d)}`; act = ({ api }) => api.applyTransaction({ add: [{ ...d }] }); }
    else { const key = r.pick(['ArrowUp', 'ArrowDown']); const times = r.int(8); name = `focus ${at} and ${times} ${key}`; act = ({ api, host }) => { api.ensureIndexVisible(at); api.setFocusedCell(at, api.getAllDisplayedColumns()[0]); if ((globalThis as any).ONLY) told.push(JSON.stringify(look({ api, host }))); for (let i = 0; i < times; i++) host.querySelector('.ag-cell-focus, .ag-full-width-focus')?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })), (globalThis as any).ONLY && told.push(JSON.stringify(look({ api, host }))); }; }
    history.push(name);
    told = [];
    for (const s of sides) try { act(s); } catch (e) { failed = `step ${k}: ${LIBS.indexOf(s)} threw ${(e as Error).message}`; }
    await wait(60);
    let [a, b] = sides.map(look);
    // While rows slide in and out below the one to show, AG Grid stops looking a few pixels earlier or later. And
    // when a group closes, the rows that stick are for a moment missing from its height, which can scroll it up.
    if (a.scroll !== b.scroll && (tall || twice || / open or close$/.test(name) || (!/^scroll/.test(name) && Math.abs(a.scroll - b.scroll) < H))) {
      port(sides[1]).scrollTop = a.scroll;
      await wait(60);
      b = look(sides[1]);
    }
    if (failed === null && !near(a, b)) {
      // where opening or closing a group did not make it scroll, AG Grid's rows can go on sticking as before; ours are to be right at once
      port(sides[0]).scrollTop = a.scroll > 30 ? a.scroll - 30 : a.scroll + 30;
      await wait(40);
      port(sides[0]).scrollTop = a.scroll;
      await wait(60);
      a = look(sides[0]);
    }
    // after a group whose header is hidden AG Grid lets two groups of the same level stick, one below the other
    twice = a.top.filter(([id]) => /^row-group-a-[^-]+$/.test(id)).length > 1;
    if (tall) {
      const [ag, own] = sides.map((s) => heights(s.api));
      if (failed === null && !own.fit) failed = `step ${k} ${name}: rows that do not fit together`;
      // AG Grid's may not after a group opened or closed. And which rows come close enough to be asked for their height on
      // the way to one further off differs a little, after which nothing is in the same place.
      if (failed === null && (!ag.fit || ag.all !== own.all)) { cut(); break; }
    }
    if (failed === null && !twice && !near(a, b)) failed = `step ${k} ${name}\n    ag:  ${JSON.stringify(a)}\n    own: ${JSON.stringify(b)}${tall ? sides.map((s) => `\n    rows ${port(s).scrollHeight - port(s).clientHeight}: ${Array.from({ length: Math.min(60, s.api.getDisplayedRowCount()) }, (_, i) => s.api.getDisplayedRowAtIndex(i).rowHeight).join(' ')}`).join('') : ''}${told.map((t) => `\n      ${t}`).join('')}`;
  }
  for (const { api } of sides) api.destroy();
  box.remove();
  return failed && `${failed}\n    ${history.join('\n    ')}`;
}

export const sticky = (LIBS: any[], from: number, runs: number, steps: number) => Promise.all(Array.from({ length: runs }, async (_, i) => {
  let cut = false;
  const failed = await run(LIBS, from + i, steps, () => { cut = true; }).catch((e) => `threw ${e.message}`);
  return { name: `run ${from + i}`, failed, cut };
}));
