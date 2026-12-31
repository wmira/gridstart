/** The page of test/pinned.mjs: a grid with columns pinned on both sides and full-width rows, wider than its host. */
import { createGrid } from '../src/index';

const host = document.getElementById('grid')!;
const rows = Array.from({ length: 3000 }, (_, i) => ({ id: `R${i}`, a: i, wide: i % 9 === 4 }));
const api: any = createGrid(host, {
  rowData: rows, getRowId: (p: any) => p.data.id, isFullWidthRow: (p: any) => p.rowNode.data?.wide === true, fullWidthCellRenderer: (p: any) => `full ${p.data.id}`,
  columnDefs: [{ field: 'id', pinned: 'left', width: 90 }, ...Array.from({ length: 30 }, (_, i) => ({ colId: `c${i}`, valueGetter: (p: any) => p.data.a + i, width: 110 })), { colId: 'end', valueGetter: () => 'end', pinned: 'right', width: 80 }],
} as any);
const all = (what: string) => [...document.querySelectorAll<HTMLElement>(what)];
const frame = () => new Promise<void>((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function run(): Promise<{ bad: string[]; checks: number }> {
  const scroller = all('*').find((e) => e.scrollHeight > 20_000 && getComputedStyle(e).overflowY !== 'visible')!;
  const bad: string[] = [];
  let checks = 0;
  const see = (when: string, sticky: boolean | null = null) => {
    const box = scroller.getBoundingClientRect(), left = box.left, right = left + scroller.clientWidth;
    const lefts = all('.ag-row>:is(.ag-grid-pinned-left-cells,.ag-full-width-anchor)'), rights = all('.ag-row>.ag-grid-pinned-right-cells');
    if (lefts.length < 10 || rights.length < 10) bad.push(`${when}: only ${lefts.length} and ${rights.length} pinned parts`);
    const off = [...lefts.map((e) => e.getBoundingClientRect().left - left), ...rights.map((e) => e.getBoundingClientRect().right - right)].filter((d) => Math.abs(d) > 0.6);
    if (off.length > 0) bad.push(`${when}: ${off.length} are off, one by ${off[0]}`);
    // a layer for each row in every frame is what this is to avoid
    if (sticky !== null && lefts.some((e) => (getComputedStyle(e).position === 'sticky') !== sticky)) bad.push(`${when}: ${sticky ? 'not ' : ''}sticky`);
    checks++;
  };
  // the scrollbar that the rows bring up is only seen to in the first frame, however long a slow computer takes to get to it
  await frame();
  see('at first', false);
  for (let k = 0; k < 20; k++) { scroller.scrollTop += 370; await frame(); see('going down', false); }
  for (let k = 0; k < 20; k++) { scroller.scrollLeft += 61; await frame(); see('going sideways', true); }
  await wait(300);
  see('after that', false);
  for (let k = 0; k < 10; k++) { scroller.scrollTop += 370; await frame(); see('going down further right', false); }
  api.setColumnWidths([{ key: 'c3', newWidth: 300 }]); await frame(); see('a column wider');
  host.style.width = '700px'; await frame(); await frame(); see('the grid narrower');
  host.style.width = '1300px'; await frame(); await frame(); see('the grid wider');
  const defs = api.getColumnDefs();
  api.setGridOption('columnDefs', [...defs.slice(0, 4), defs.at(-1)]); await frame(); await frame(); see('all columns in view');
  return { bad, checks };
}
Object.assign(globalThis, { ready: true, run });
