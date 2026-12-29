/** Rows and headers as high as what is in them: the same heights and places in both grids, after random changes to either. */
import { dice } from './layout';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
interface Side { api: any; host: HTMLElement }
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const WORDS = 'the quick brown fox jumps over a lazy dog while seven extraordinarily tall giraffes look on'.split(' ');
const IDS = ['a', 'b', 'c', 'd'];

const port = ({ host }: Side) => (host.querySelector('.ag-grid-viewport') ?? host.querySelector('.ag-body-viewport')) as HTMLElement;

/** The line above the last pinned rows is below them in AG Grid. `down` is how much of the rows can be seen: AG Grid's own scrollbar is a pixel higher than the browser's in ours. */
function look(s: Side, down: number) {
  const { api, host } = s;
  const box = port(s).getBoundingClientRect();
  const head = host.querySelector('.ag-header')!.getBoundingClientRect();
  const all = [...host.querySelectorAll<HTMLElement>('.ag-row')].map((el) => ({ id: el.getAttribute('row-index')!, y: Math.round(el.getBoundingClientRect().top - box.top), h: el.offsetHeight }));
  const nodes = Array.from({ length: api.getDisplayedRowCount() }, (_, i) => api.getDisplayedRowAtIndex(i));
  return {
    scroll: Math.round(port(s).scrollTop), header: Math.round(head.height),
    headers: [...host.querySelectorAll<HTMLElement>('.ag-header-cell,.ag-header-group-cell')].map((e) => `${e.getAttribute('col-id')} ${Math.round(e.getBoundingClientRect().top - head.top)} ${e.offsetHeight}`).sort(),
    // what is in view
    rows: all.filter(({ id, y, h }) => y + h > head.height && (id.startsWith('b') || y < down)).sort((a, b) => (a.id < b.id ? -1 : 1)).map(({ id, y, h }) => `${id} ${id.startsWith('b') ? y + h - port(s).clientHeight + (host.querySelector('.ag-grid-viewport') ? 1 : 0) : y} ${h}`),
    heights: nodes.map((n) => n.rowHeight).join(' '),
    fit: nodes.every((n, i) => i === 0 || nodes[i - 1].rowTop + nodes[i - 1].rowHeight === n.rowTop),
  };
}

async function run(libs: Lib[], seed: number, steps: number): Promise<{ failed: string | null; cut: boolean }> {
  const r = dice(seed + 91000);
  const words = (most: number) => Array.from({ length: r.int(most + 1) }, () => r.pick(WORDS)).join(' ');
  const row = (id: number) => ({ id: `r${id}`, a: words(25), b: words(8), c: words(3), d: id });
  const grouped = r.chance(0.35);
  const names = Object.fromEntries([...IDS, 'g'].map((id) => [id, words(7)]));
  const looks = () => Object.fromEntries(IDS.map((field) => [field, {
    field, colId: field, headerName: names[field], ...(r.chance(field === 'a' ? 0.8 : 0.35) ? { autoHeight: true } : {}), ...(r.chance(0.7) ? { wrapText: true } : {}),
    ...(r.chance(0.3) ? { autoHeaderHeight: true } : {}), ...(r.chance(0.4) ? { wrapHeaderText: true } : {}), ...(field === 'd' && r.chance(0.5) ? { renderer: true } : {}),
  }]));
  const widths = { a: 120 + r.int(200), b: 80 + r.int(120), c: 60 + r.int(60), d: 70 } as Record<string, number>;
  const pinned = r.chance(0.3) ? r.pick(IDS) : null;
  // a renderer that is as high as it says
  const tower = (p: any) => { const el = document.createElement('div'); el.style.cssText = `height:${10 + (p.data.d * 13) % 90}px`; el.textContent = p.value; return el; };
  const groupLooks = { ...(r.chance(0.4) ? { autoHeaderHeight: true } : {}), ...(r.chance(0.5) ? { wrapHeaderText: true } : {}) };
  const defs = (all: Record<string, any>) => {
    const cols = IDS.map((id) => { const { renderer, ...d } = all[id]; return { ...d, initialWidth: widths[id], ...(id === pinned ? { pinned: 'left' } : {}), ...(renderer ? { cellRenderer: tower } : {}) }; });
    return grouped ? [cols[0], { headerName: names.g, groupId: 'g', ...groupLooks, children: cols.slice(1, 3) }, cols[3]] : cols;
  };
  let next = 60;
  const start = Array.from({ length: next }, (_, i) => row(i));
  const tall = r.chance(0.3);
  const options = {
    ...(r.chance(0.4) ? { rowHeight: 20 + r.int(40) } : {}), ...(r.chance(0.5) ? { headerHeight: 25 + r.int(40) } : {}),
    ...(r.chance(0.3) ? { pinnedTopRowData: [row(900)] } : {}), ...(r.chance(0.3) ? { pinnedBottomRowData: [row(901)] } : {}),
  };
  const first = looks();
  const height = 260 + r.int(150);
  const box = document.createElement('div');
  box.style.cssText = 'display:flex;gap:8px';
  document.body.append(box);
  const sides: Side[] = libs.map(({ createGrid }) => {
    const host = document.createElement('div');
    host.className = 'ag-theme-alpine';
    host.style.cssText = `width:560px;height:${height}px;flex:none`;
    box.append(host);
    return { host, api: createGrid(host, { theme: 'legacy', animateRows: false, columnDefs: defs(first), rowData: structuredClone(start), getRowId: (p: any) => p.data.id, ...(tall ? { getRowHeight: (p: any) => 16 + (p.data.d * 7) % 60 } : {}), ...structuredClone(options) }) };
  });
  const history = [`options ${JSON.stringify({ height, tall, grouped, pinned, widths, ...options, first })}`];
  let failed: string | null = null;
  let cut = false;
  let walks = 0;
  for (let k = 0; k <= steps && failed === null; k++) {
    let name = 'at first';
    let act: (s: Side) => void = () => {};
    const kind = k === 0 ? -1 : r.int(12);
    const at = r.int(60);
    if (kind >= 0 && kind < 3) { const y = r.int(3000); name = `scroll ${y}`; act = (s) => { port(s).scrollTop = y; }; }
    else if (kind === 3 || kind === 4) { const where = r.pick([null, 'top', 'bottom', 'middle']); name = `show ${at} ${where}`; act = ({ api }) => { if (at < api.getDisplayedRowCount()) api.ensureIndexVisible(at, where); }; }
    else if (kind === 5) { const id = r.pick(['a', 'b', 'c']); const text = words(40); name = `set ${id} of ${at} to ${text.length} letters`; act = ({ api }) => api.getDisplayedRowAtIndex(at)?.setDataValue(id, text); }
    else if (kind === 6) { const key = r.pick(IDS); const newWidth = 60 + r.int(250); name = `${key} ${newWidth} wide`; act = ({ api }) => api.setColumnWidths([{ key, newWidth }]); }
    else if (kind === 7) { const all = looks(); name = `columns ${JSON.stringify(IDS.map((id) => Object.keys(all[id]).slice(3)))}`; act = ({ api }) => api.setGridOption('columnDefs', defs(all)); }
    else if (kind === 8) { const add = [row(next++), row(next++)]; const addIndex = r.int(20); name = `add at ${addIndex}`; act = ({ api }) => { api.applyTransaction({ add: structuredClone(add), addIndex }); }; }
    else if (kind === 9) { name = `remove ${at}`; act = ({ api }) => { const n = api.getDisplayedRowAtIndex(at); if (n) api.applyTransaction({ remove: [n.data] }); }; }
    else if (kind === 10) { const colId = r.pick(IDS); const sort = r.pick(['asc', 'desc', null]); name = `sort ${colId} ${sort}`; act = ({ api }) => api.applyColumnState({ state: [{ colId, sort }], defaultState: { sort: null } }); }
    else if (kind === 11) { const id = r.pick(IDS); const on = r.chance(0.5); name = `${id} ${on ? 'shown' : 'hidden'}`; act = ({ api }) => api.setColumnsVisible([id], on); }
    history.push(name);
    for (const s of sides) act(s);
    await wait(k === 0 ? 300 : 90);
    const both = () => { const down = Math.min(...sides.map((s) => port(s).clientHeight)); return sides.map((s) => look(s, down)); };
    let [ag, own] = both();
    // a row that is asked for scrolls to a place that turns on which heights were known by then
    if (ag.scroll !== own.scroll) { port(sides[1]).scrollTop = ag.scroll; await wait(60); [ag, own] = both(); }
    const of = ({ scroll, header, headers, rows }: ReturnType<typeof look>) => JSON.stringify({ scroll, header, headers, rows });
    // with many grids in one page either may be late
    for (let n = 0; n < 4 && of(ag) !== of(own); n++) { await wait(150); if (ag.scroll !== own.scroll) port(sides[1]).scrollTop = ag.scroll; [ag, own] = both(); }
    if (!own.fit) { failed = `step ${k} ${name}: rows that do not fit together`; break; }
    // One of them may have measured rows on the way that the other did not pass. Past all of them they have to agree.
    if (of(ag) !== of(own) || ag.heights !== own.heights) {
      walks++;
      for (const down of [false, true]) {
        for (const s of sides) port(s).scrollTop = down ? 0 : 1e6;
        await wait(60);
        for (let n = 0; n < 200; n++) {
          const before = sides.map((s) => port(s).scrollTop);
          for (const s of sides) port(s).scrollTop += down ? 150 : -150;
          await wait(25);
          if (sides.every((s, i) => port(s).scrollTop === before[i])) break;
        }
      }
      for (const s of sides) port(s).scrollTop = ag.scroll;
      await wait(150);
      [ag, own] = both();
      for (let n = 0; n < 6 && of(ag) !== of(own); n++) { await wait(150); if (ag.scroll !== own.scroll) port(sides[1]).scrollTop = ag.scroll; [ag, own] = both(); }
      // AG Grid can leave rows where they were after another one changed
      if (!ag.fit) { cut = true; break; }
      if (of(ag) !== of(own) || ag.heights !== own.heights) failed = `differs\n    ag:  ${of(ag)}\n    own: ${of(own)}\n    ag:  ${ag.heights}\n    own: ${own.heights}`;
    }
    if (failed) failed = `step ${k} ${name}: ${failed}`;
  }
  for (const { api } of sides) api.destroy();
  box.remove();
  return { failed: failed && `${failed}\n    ${history.join('\n    ')}`, cut };
}

export const heights = async (libs: Lib[], from: number, runs: number, steps: number) => Promise.all(Array.from({ length: runs }, async (_, i) => ({ name: `run ${from + i}`, ...(await run(libs, from + i, steps).catch((e) => ({ failed: `threw ${e.stack}`, cut: false }))) })));
