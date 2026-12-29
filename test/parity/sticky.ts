/** Groups and total rows that stay in view while the grid scrolls, against AG Grid Enterprise. */
import { dice } from './layout';

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const H = 20;
/** A row that sticks is the same to a pixel, as AG Grid's border around the rows is on another side. */
const near = (a: any, b: any) => a.top.length === b.top.length && a.bottom.length === b.bottom.length && a.focus === b.focus && Math.abs(a.scroll - b.scroll) <= 2
  && (['top', 'bottom'] as const).every((k) => a[k].every(([id, y]: [string, number], i: number) => id === b[k][i][0] && Math.abs(y - b[k][i][1]) <= 2));

function look({ api, host }: { api: any; host: HTMLElement }) {
  const port = host.querySelector<HTMLElement>('.ag-grid-viewport') ?? host.querySelector<HTMLElement>('.ag-body-viewport')!;
  const from = port.getBoundingClientRect().top;
  const rows = (where: string) => [...host.querySelectorAll(`.ag-grid-sticky-${where}-rows-container .ag-row`)]
    .map((el) => [el.getAttribute('row-id'), Math.round(el.getBoundingClientRect().top - from)] as [string, number]).sort((a, b) => a[1] - b[1]);
  const at = api.getFocusedCell();
  const down = port.clientHeight - 3;
  // a sliver of a row at the edge, or below another, does not count
  const seen = (all: [string, number][], up: boolean) => all.filter(([, y], i) => (up ? i === 0 || y > all[i - 1][1] + 2 : y < (all[i + 1]?.[1] ?? down) - 2));
  return { scroll: Math.round(port.scrollTop), top: seen(rows('top'), true), bottom: seen(rows('bottom'), false), focus: at && `${at.rowIndex} ${at.column.getColId()}` };
}

async function run(LIBS: any[], seed: number, steps: number): Promise<string | null> {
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
  const box = document.createElement('div');
  box.style.cssText = 'display:flex;gap:8px';
  document.body.append(box);
  const sides = LIBS.map(({ createGrid }, i) => {
    const host = document.createElement('div');
    // a pixel more, for the border on the other side
    host.style.cssText = `width:700px;height:${height + i}px;flex:none`;
    box.append(host);
    const columnDefs = [...['a', 'b', 'c'].map((field) => ({ field, width: 80, rowGroup: group.includes(field), hide: group.includes(field) })), { field: 'v', width: 80, aggFunc: 'sum' }];
    return { host, api: createGrid(host, { theme: 'legacy', rowHeight: H, headerHeight: 30, animateRows: false, columnDefs, rowData: structuredClone(data), getRowId: (p: any) => p.data.id, ...options }) };
  });
  await wait(400);
  const history = [`options ${JSON.stringify({ height, group, rows: data.length, ...options })}`];
  const port = (s: (typeof sides)[number]) => (s.host.querySelector('.ag-grid-viewport') ?? s.host.querySelector('.ag-body-viewport'))!;
  let failed: string | null = null;
  let n = 1000;
  // with one run only, what each key did
  let told: string[] = [];
  for (let k = 0; k < steps && failed === null; k++) {
    const kind = r.int(20);
    const lines = sides[0].api.getDisplayedRowCount();
    const at = r.int(Math.max(1, lines));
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
    if (a.scroll !== b.scroll && (/ open or close$/.test(name) || (!/^scroll/.test(name) && Math.abs(a.scroll - b.scroll) < H))) {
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
    const twice = a.top.filter(([id]) => /^row-group-a-[^-]+$/.test(id)).length > 1;
    if (failed === null && !twice && !near(a, b)) failed = `step ${k} ${name}\n    ag:  ${JSON.stringify(a)}\n    own: ${JSON.stringify(b)}${told.map((t) => `\n      ${t}`).join('')}`;
  }
  for (const { api } of sides) api.destroy();
  box.remove();
  return failed && `${failed}\n    ${history.join('\n    ')}`;
}

export const sticky = (LIBS: any[], from: number, runs: number, steps: number) => Promise.all(Array.from({ length: runs }, async (_, i) => ({ name: `run ${from + i}`, failed: await run(LIBS, from + i, steps).catch((e) => `threw ${e.message}`) })));
