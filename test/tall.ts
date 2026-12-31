/** The page of test/tall.mjs: rows that together are three times as high as a browser makes anything. */
import { createGrid } from '../src/index';

const N = 500_000, H = 200, host = document.getElementById('grid')!;
const rows = Array.from({ length: N }, (_, i) => ({ id: `R${i}`, a: i, g: `G${Math.floor(i / 50_000)}` }));
const api: any = createGrid(host, {
  rowData: rows, getRowId: (p: any) => p.data.id, rowHeight: H, defaultColDef: { filter: true, enableRowGroup: true },
  columnDefs: [{ field: 'id', pinned: 'left', width: 120 }, { field: 'a', filter: 'agNumberColumnFilter' }, { field: 'g' }],
} as any);
const scroller = document.querySelector<HTMLElement>('.ag-body-viewport')!;
const frame = () => new Promise<void>((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
const bad: string[] = [];
let checks = 0;
const is = (what: string, got: unknown, want: unknown) => { checks++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); };

/** The rows in view, and where each is below the header. */
function seen(): { index: number; y: number }[] {
  const box = scroller.getBoundingClientRect(), top = box.top + document.querySelector('.ag-header')!.getBoundingClientRect().height, bottom = box.top + scroller.clientHeight;
  return [...document.querySelectorAll('.ag-row[row-index]')].map((e) => ({ index: Number(e.getAttribute('row-index')), r: e.getBoundingClientRect() })).filter(({ r }) => r.bottom > top + 0.5 && r.top < bottom - 0.5)
    .map(({ index, r }) => ({ index, y: Math.round((r.top - top) * 10) / 10 })).sort((a, b) => a.y - b.y);
}
const view = () => scroller.clientHeight - document.querySelector('.ag-header')!.getBoundingClientRect().height;
/** Rows follow each other from edge to edge, where the grid says that they are. Chrome goes a pixel too far at the end of anything this high. */
function whole(when: string): void {
  const all = seen(), { top, bottom } = api.getVerticalPixelRange();
  checks++;
  if (all.length === 0 || all[0].y > 0.5 || all.at(-1)!.y + H < view() - 1.5) { bad.push(`${when}: a gap, with ${JSON.stringify(all)}`); return; }
  if (all.some((r, i) => i > 0 && (r.index !== all[i - 1].index + 1 || Math.abs(r.y - all[i - 1].y - H) > 0.6))) bad.push(`${when}: not in order, ${JSON.stringify(all)}`);
  if (Math.abs(all[0].index * H - top - all[0].y) > 1 || Math.abs(bottom - top - view()) > 1) bad.push(`${when}: from ${top} to ${bottom}, but with ${JSON.stringify(all[0])}`);
}
Object.assign(globalThis, { ready: true, api, scroller, seen, whole, is, frame, view, N, H, result: () => ({ bad, checks }),
  async run() {
    const most = scroller.scrollHeight;
    whole('at first');
    is('the first row', seen()[0], { index: 0, y: 0 });
    scroller.scrollTop = scroller.scrollHeight; await frame(); whole('at the end');
    is('the last row ends where the view does', [seen().at(-1)!.index, Math.abs(seen().at(-1)!.y + H - view()) < 1.5], [N - 1, true]);
    scroller.scrollTop = 0; await frame(); whole('at the top again');
    is('the first row again', seen()[0], { index: 0, y: 0 });
    for (const part of [0.1, 0.5, 0.77]) {
      scroller.scrollTop = part * (scroller.scrollHeight - scroller.clientHeight); await frame(); whole(`at ${part}`);
      const at = seen()[0].index / N;
      is(`${part} of the way down`, Math.abs(at - part) < 0.03, true);
    }
    // to rows by their number
    for (const [index, where] of [[N - 1, 'bottom'], [250_000, 'top'], [123_456, 'middle'], [400_001, 'bottom'], [7, 'top'], [N - 40, 'top'], [260_000, null]] as const) {
      api.ensureIndexVisible(index, where); await frame(); whole(`row ${index} ${where}`);
      const r = seen().find((x) => x.index === index), want = where === 'top' ? 0 : where === 'bottom' ? view() - H : where === 'middle' ? (view() - H) / 2 : null;
      is(`row ${index} at the ${where}`, r !== undefined && (want === null || Math.abs(r.y - want) < 1.5), true);
    }
    // by little steps the rows go exactly as far as the scrollbar, wherever that is
    for (const from of [200_000, 5100, 4950, N - 5100, N - 4950, N - 9]) for (const step of [130, -130]) {
      api.ensureIndexVisible(from, 'top'); await frame();
      let { top } = api.getVerticalPixelRange();
      for (let k = 0; k < 12; k++) {
        const end = N * H - view(), want = Math.max(0, Math.min(end, top + step));
        scroller.scrollTop += step; await frame();
        ({ top } = api.getVerticalPixelRange());
        whole(`${step} from ${from}`);
        if (Math.abs(top - want) > 1.5) { is(`a step of ${step} from row ${from}`, top, want); break; }
      }
    }
    // the last row is reached by little steps, and so is the first
    api.ensureIndexVisible(N - 20, 'top'); await frame();
    for (let k = 0; k < 40; k++) { scroller.scrollTop += 150; await frame(); }
    is('down to the last row', seen().at(-1)!.index, N - 1); whole('down to the last row');
    api.ensureIndexVisible(20, 'top'); await frame();
    for (let k = 0; k < 40; k++) { scroller.scrollTop -= 150; await frame(); }
    is('up to the first row', seen()[0], { index: 0, y: 0 });
    // a cell with the focus stays in the page without making it higher
    api.ensureIndexVisible(300_000, 'top'); api.setFocusedCell(300_000, 'a'); await frame();
    for (const to of [0, 1]) { scroller.scrollTop = to * scroller.scrollHeight; await frame(); whole(`far from the focus, ${to}`); is('as high as before', scroller.scrollHeight, most); }
    is('the last row with the focus elsewhere', seen().at(-1)!.index, N - 1);
    // others come and go, and what is in view stays
    api.ensureIndexVisible(350_000, 'top'); await frame();
    api.applyTransaction({ add: [{ id: 'new', a: -1, g: 'G9' }] }); await frame(); whole('one more row');
    is('stays with one more row', seen()[0], { index: 350_000, y: 0 });
    api.applyTransaction({ remove: [{ id: 'new' }] }); await frame();
    is('stays with one row less', seen()[0], { index: 350_000, y: 0 });
    host.style.height = '700px'; await frame(); await frame(); whole('a higher grid');
    is('stays in a higher grid', seen()[0], { index: 350_000, y: 0 });
    // few enough for the browser, and too many again
    api.setFilterModel({ a: { filterType: 'number', type: 'lessThan', filter: 1000 } }); await frame(); whole('a filter');
    scroller.scrollTop = scroller.scrollHeight; await frame(); whole('the end of the filtered rows');
    is('the last filtered row', seen().at(-1)!.index, 999);
    is('as high as the filtered rows', Math.round(scroller.scrollHeight - 1000 * H) < 200, true);
    api.setFilterModel(null); await frame(); whole('no filter');
    scroller.scrollTop = scroller.scrollHeight; await frame(); is('the last row after a filter', seen().at(-1)!.index, N - 1);
    // the header of a group stays in view over its rows
    api.setRowGroupColumns(['g']); api.expandAll(); await frame(); await frame();
    api.ensureIndexVisible(275_000, 'top'); await frame();
    const head = document.querySelector('.ag-grid-sticky-top-rows-container .ag-row'), at = seen().find((r) => r.index === 275_000);
    is('the group of the rows in view', [head?.textContent?.includes('G5'), at?.y], [true, H]);
    scroller.scrollTop = scroller.scrollHeight; await frame();
    is('the last row in groups', seen().at(-1)!.index, N + 9);
    api.setRowGroupColumns([]); await frame(); await frame();
    api.ensureIndexVisible(200_000, 'top'); await frame();
  },
});
