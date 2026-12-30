/** Cells that light up when they change: the same ones, for as long, after random changes to both grids. With groups and copying only against Enterprise. */
import { dice } from './layout';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
interface Side { api: any; host: HTMLElement }
type Step = [string, (s: Side) => void, ((s: Side) => void)?];
const frame = () => new Promise((ok) => requestAnimationFrame(ok));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const STAY = 160, FADE = 140;
const MARKS: [string, string][] = [['ag-cell-data-changed', 'L'], ['ag-cell-data-changed-animation', 'f'], ['ag-cell-highlight', 'H'], ['ag-cell-highlight-animation', 'h']];
const INSIDE: [string, string][] = [['.ag-value-change-delta-up', 'up'], ['.ag-value-change-delta-down', 'down'], ['.ag-value-change-value-highlight', 'mark'], ['.ag-value-slide-out', 'slide']];

function look({ api, host }: Side, moved: Map<string, number>): string[] {
  const out: string[] = [];
  for (const row of host.querySelectorAll('.ag-row')) for (const el of row.querySelectorAll<HTMLElement>('.ag-cell')) {
    const marks = MARKS.filter(([c]) => el.classList.contains(c)).map(([, m]) => m).join('') + INSIDE.filter(([q]) => el.querySelector(q)?.textContent).map(([, m]) => ` ${m}`).join('');
    const col = el.getAttribute('col-id')!;
    const text = ` ${el.textContent!.replace(/\s/g, '')}`;
    // AG Grid lights up cells without values whenever it looks at their row again, even after an edit that was cancelled
    if (col === 'none') continue;
    // nor does it always keep the renderers of a row that went to another group, which forget what they were showing
    if (/^(slid|delta)$/.test(col) && Date.now() < (moved.get(row.getAttribute('row-id')!) ?? 0)) continue;
    if (marks !== '' || text !== '') out.push(`${row.getAttribute('row-index')} ${col}: ${marks}${text}`);
  }
  void api;
  return out.sort();
}

async function run(libs: Lib[], seed: number, steps: number, full: boolean): Promise<string | null> {
  const r = dice(seed + 77000);
  const WORDS = ['ann', 'bob', 'cy', 'dee'];
  const one = (id: number) => ({ id: `r${id}`, g: WORDS[r.int(3)], word: r.pick(WORDS), num: r.int(20), slid: r.int(9), delta: r.int(9), quiet: r.int(5), deep: { x: r.int(4) } });
  let rows = Array.from({ length: 9 }, (_, i) => one(i));
  let next = 9;
  const moved = new Map<string, number>();
  const grouped = full && r.chance(0.6), on = r.chance(0.85), lone = r.chance(0.5);
  const flash = { enableCellChangeFlash: true };
  const options = () => ({
    rowData: rows.map((x) => ({ ...x })), getRowId: (p: any) => p.data.id, animateRows: false, theme: 'legacy', suppressColumnVirtualisation: true, rowBuffer: 50,
    ...(r2.stay ? { cellFlashDuration: STAY } : {}), ...(r2.fade ? { cellFadeDuration: FADE } : {}), ...(r2.after ? { allowShowChangeAfterFilter: true } : {}),
    defaultColDef: { width: 90, editable: true, ...(on ? flash : {}) },
    ...(r2.pinned ? { pinnedTopRowData: [{ ...one0 }] } : {}), ...(r2.total ? { grandTotalRow: 'bottom' } : {}),
    ...(full ? { cellSelection: true, ...(r2.rows ? { rowSelection: { mode: 'multiRow', copySelectedRows: true } } : {}) } : {}),
    columnDefs: [
      { field: 'g', ...(grouped ? { rowGroup: true } : {}) }, { field: 'word', filter: 'agTextColumnFilter' }, { field: 'num', filter: 'agNumberColumnFilter', ...(grouped ? { aggFunc: 'sum' } : {}) },
      { colId: 'both', valueGetter: (p: any) => (p.data ? `${p.data.word}${Math.floor(p.data.num / 5)}` : '') }, { colId: 'deep', field: 'deep.x' },
      { field: 'slid', cellRenderer: 'agAnimateSlideCellRenderer' }, { field: 'delta', cellRenderer: 'agAnimateShowChangeCellRenderer', valueFormatter: (p: any) => (p.value == null ? '' : `$${p.value}`) },
      { field: 'quiet', enableCellChangeFlash: false }, ...(lone ? [{ colId: 'none', cellRenderer: (p: any) => p.data?.word ?? '' }] : []),
      { colId: 'same', field: 'num', equals: (a: number, b: number) => Math.floor((a ?? 0) / 10) === Math.floor((b ?? 0) / 10) },
    ],
    ...(grouped ? { groupDefaultExpanded: -1 } : {}),
  });
  const r2 = { stay: r.chance(0.8), fade: r.chance(0.8), after: r.chance(0.3), pinned: r.chance(0.3), total: full && r.chance(0.3), rows: full && r.chance(0.4) }, one0 = one(900);
  const box = document.createElement('div');
  box.style.cssText = 'display:flex;gap:8px';
  document.body.append(box);
  const sides: Side[] = libs.map(({ createGrid }) => {
    const host = document.createElement('div');
    host.className = 'ag-theme-alpine';
    host.style.cssText = 'width:1050px;height:800px;flex:none';
    box.append(host);
    return { host, api: createGrid(host, options()) };
  });
  await wait(250);
  const COLS = ['word', 'num', 'slid', 'delta', 'quiet'];
  const make: (() => Step | null)[] = [
    () => { const x = r.pick(rows), k = r.pick(COLS), v = k === 'word' ? r.pick(WORDS) : r.int(20); (x as any)[k] = v; return [`setDataValue ${x.id} ${k}=${v}`, ({ api }) => api.getRowNode(x.id).setDataValue(k, v)]; },
    () => { const at = [...new Set([r.int(rows.length), r.int(rows.length)])], were = at.map((i) => rows[i].g), news = at.map((i) => (rows[i] = { ...one(0), id: rows[i].id, g: r.chance(0.8) ? rows[i].g : r.pick(WORDS) })), later = r.chance(0.4);
      if (grouped) news.forEach((x, i) => { if (x.g !== were[i]) moved.set(x.id, Date.now() + 3500); });
      return [`${later ? 'async' : 'transaction'} ${JSON.stringify(news)}`, ({ api }) => { const update = news.map((x) => ({ ...x })); if (later) { api.applyTransactionAsync({ update }); api.flushAsyncTransactions(); } else api.applyTransaction({ update }); }]; },
    // AG Grid leaves the totals as they are after these
    () => { if (grouped) return null; const i = r.int(rows.length), how = r.pick(['setData', 'updateData']), x = (rows[i] = { ...one(0), id: rows[i].id, g: rows[i].g }); return [`${how} ${JSON.stringify(x)}`, ({ api }) => api.getRowNode(x.id)[how]({ ...x })]; },
    () => { const i = r.int(rows.length), v = r.pick(WORDS), p = { force: r.chance(0.4), suppressFlash: r.chance(0.3), ...(r.chance(0.5) ? { columns: ['quiet', 'word', 'both'] } : {}), ...(r.chance(0.5) ? { some: true } : {}) } as any; const { id } = rows[i], { some, ...q } = p; rows[i].word = v;
      return [`mutate ${id} word=${v}, refreshCells ${JSON.stringify(p)}`, ({ api }) => { const node = api.getRowNode(id); node.data.word = v; api.refreshCells({ ...q, ...(some ? { rowNodes: [node] } : {}) }); }]; },
    () => { const p = { ...(r.chance(0.6) ? { columns: [r.pick(COLS), 'both'] } : {}), flashDuration: STAY, ...(r.chance(0.8) ? { fadeDuration: r.chance(0.2) ? 0 : FADE } : {}) }, id = r.chance(0.6) ? r.pick(rows).id : null; return [`flashCells ${JSON.stringify(p)} ${id}`, ({ api }) => api.flashCells({ ...p, ...(id ? { rowNodes: [api.getRowNode(id)] } : {}) })]; },
    () => { const n = r.chance(0.3) ? null : { num: { filterType: 'number', type: 'greaterThan', filter: r.int(12) } }; return [`filter ${JSON.stringify(n)}`, ({ api }) => api.setFilterModel(n)]; },
    () => { const sort = r.pick(['asc', 'desc', null]); return [`sort num ${sort}`, ({ api }) => api.applyColumnState({ state: [{ colId: 'num', sort }] })]; },
    () => { rows = rows.map((x) => (r.chance(0.3) ? { ...one(0), id: x.id, g: x.g } : x)); const all = rows.map((x) => ({ ...x })); return [`rowData ${JSON.stringify(all)}`, ({ api }) => api.setGridOption('rowData', all.map((x) => ({ ...x })))]; },
    () => { const x = one(next++); rows.push(x); return [`add ${JSON.stringify(x)}`, ({ api }) => void api.applyTransaction({ add: [{ ...x }], addIndex: 0 })]; },
    () => ['redrawRows', ({ api }) => api.redrawRows()],
    () => { const x = r.pick(rows), v = r.pick(WORDS), keep = r.chance(0.7); if (keep && sides[0].api.getRowNode(x.id).rowIndex !== null) x.word = v;
      return [`edit ${x.id} word=${v}${keep ? '' : ' cancelled'}`, ({ api, host }) => { const node = api.getRowNode(x.id); if (node.rowIndex !== null) api.startEditingCell({ rowIndex: node.rowIndex, colKey: 'word' }); void host; }, ({ api, host }) => { const input = host.querySelector<HTMLInputElement>('.ag-cell-inline-editing input'); if (input) { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); } api.stopEditing(!keep); }]; },
    ...(r2.pinned ? [(): Step => { const v = r.int(20); return [`pinned num=${v}`, ({ api }) => api.getPinnedTopRow(0).setDataValue('num', v)]; }] : []),
    ...(full && r2.rows ? [(): Step => { const ids = [r.pick(rows).id, r.pick(rows).id], what = r.pick(['copyToClipboard', 'copySelectedRowsToClipboard']); return [`select ${ids}, ${what}`, ({ api }) => { api.deselectAll(); for (const id of ids) api.getRowNode(id).setSelected(true); api[what](); }]; }] : []),
    ...(full ? [(): Step => { const from = r.int(5), to = from + r.int(3), columns = r.pick([['word', 'num'], ['num', 'both', 'slid'], ['g']]), headers = r.chance(0.3), what = r.pick(['copyToClipboard', 'copySelectedRangeToClipboard', 'cutToClipboard']);
      return [`${what} ${from}-${to} ${columns}`, ({ api }) => { api.clearCellSelection(); api.addCellRange({ rowStartIndex: from, rowEndIndex: to, columns }); api[what]({ includeHeaders: headers }); }]; }] : []),
  ];
  let failed: string | null = null;
  const history: string[] = [];
  for (let k = 0; k < steps && !failed; k++) {
    const step = r.pick(make)();
    if (!step) continue;
    history.push(step[0]);
    for (const s of sides) step[1](s);
    if (step[2]) { await wait(80); for (const s of sides) step[2](s); }
    const from = performance.now();
    for (const [at, when] of [[70, 'at once'], [STAY + 60, 'fading'], [STAY + FADE + 60, 'after it']] as const) {
      await wait(at - (performance.now() - from) - 20);
      await frame(); await frame();
      const late = performance.now() - from - at;
      const differ = () => { const [ag, own] = sides.map((s) => look(s, moved)); return [ag.filter((x) => !own.includes(x)), own.filter((x) => !ag.includes(x))]; };
      let [a, b] = differ();
      // what ends by itself after two or three seconds may do so a frame apart
      if (a.length + b.length > 0) { await wait(50); [a, b] = differ(); }
      if (a.length + b.length > 0 && when === 'after it') { await wait(200); [a, b] = differ(); }
      // where the page was held up, the two may be on either side of an end
      if (a.length + b.length > 0 && late < 60) { failed = `step ${k}, ${step[0]}: ${when}\n    ag:  ${a.join(' / ')}\n    own: ${b.join(' / ')}\n    options ${JSON.stringify({ ...r2, grouped, on })}\n    ${history.slice(-4, -1).join('\n    ')}`; break; }
    }
    // the slow ones by themselves would run into the next step
    if (!r2.stay || !r2.fade) await wait(1300);
    // a row that was filtered out comes back to what slid or changed in it still being on its way
    if (step[0].startsWith('filter')) await wait(3000);
  }
  for (const { api } of sides) api.destroy();
  box.remove();
  return failed;
}

export const flashes = async (libs: Lib[], from: number, runs: number, steps: number, full = false) => {
  const out: { name: string; failed: string | null }[] = [];
  const left = Array.from({ length: runs }, (_, i) => from + i);
  await Promise.all([0, 1, 2, 3].map(async () => { for (let i = left.shift(); i !== undefined; i = left.shift()) out.push({ name: `run ${i}`, failed: await run(libs, i, steps, full).catch((e) => `threw ${e.stack}`) }); }));
  return out;
};
