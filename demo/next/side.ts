import { createGrid as createNext, type Grid } from 'gridnext';
import { createGrid as createStart, type GridApi } from 'gridstart';
import type { Page } from '../examples/page';
import { changes, contracts, type Contract } from '../market';
import { roboto } from './look';

const FIELDS = ['id', 'sector', 'desk', 'type', 'expiry', 'pnl', 'volume', 'position', 'last', 'strike'] as const;
const NUMBERS = ['pnl', 'volume', 'position', 'last', 'strike'];
const TOTALS = ['pnl', 'volume'];

/** What both have to do, and how each is told to. */
interface Runner { load(host: HTMLElement, rows: Contract[]): void; sort(): void; group(): void; pivot(): void; update(rows: Contract[]): void; shown(): Promise<unknown>; destroy(): void }
const painted = () => new Promise((ok) => requestAnimationFrame(() => setTimeout(ok)));

function gridstart(): Runner {
  let api: GridApi<Contract>;
  return {
    load(host, rowData) {
      api = createStart(host, { rowData, getRowId: (p) => p.data.id, rowHeight: 28, columnDefs: FIELDS.map((field) => ({ field, type: NUMBERS.includes(field) ? 'rightAligned' : undefined, aggFunc: TOTALS.includes(field) ? 'sum' : undefined })) });
    },
    sort: () => api.applyColumnState({ state: [{ colId: 'pnl', sort: 'desc' }] }),
    group: () => api.setRowGroupColumns(['sector', 'desk']),
    pivot: () => { api.setGridOption('pivotMode', true); api.setPivotColumns(['type', 'expiry']); },
    update: (rows) => api.applyTransactionAsync({ update: rows }),
    shown: painted,
    destroy: () => api.destroy(),
  };
}
function gridnext(): Runner {
  let grid: Grid;
  return {
    load(host, data) {
      grid = createNext(host, { key: 'id', theme: roboto(), data, columns: Object.fromEntries(FIELDS.map((f) => [f, { type: NUMBERS.includes(f) ? 'number' : 'text', total: TOTALS.includes(f) ? 'sum' : undefined }])) });
    },
    sort: () => grid.set({ sort: '-pnl' }),
    group: () => grid.set({ group: ['sector', 'desk'] }),
    pivot: () => grid.set({ pivot: ['type', 'expiry'] }),
    update: (rows) => grid.update(rows),
    shown: () => grid.settled().then(painted),
    destroy: () => grid.destroy(),
  };
}

const STEPS: [name: string, act: 'load' | 'sort' | 'group' | 'pivot'][] = [['Load 100,000 rows', 'load'], ['Sort by profit', 'sort'], ['Group by sector and desk', 'group'], ['Pivot by type and expiry', 'pivot']];

export function start(host: HTMLElement, page: Page) {
  let runner: Runner | null = null, ready = false, over = false;
  page.pace('Price changes per second', (n) => { if (ready) runner!.update(changes(n)); });

  const table = document.createElement('table');
  table.className = 'lanes';
  table.innerHTML = `<thead><tr><th></th><th>gridstart, on screen after</th><th>page stood still</th><th>gridnext, on screen after</th><th>page stood still</th></tr></thead><tbody>${STEPS.map(([name]) => `<tr><th>${name}</th>${'<td class="num">–</td>'.repeat(4)}</tr>`).join('')}</tbody>`;
  page.head.append(table);
  const cells = [...table.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('.num')]);

  // comes back as often as the page has time, so the longest gap is how long it had none
  let last = 0, gap = 0, watching = false;
  const turn = new MessageChannel();
  turn.port1.onmessage = () => { if (!watching) return; const now = performance.now(); gap = Math.max(gap, now - last); last = now; turn.port2.postMessage(0); };

  async function compare(): Promise<void> {
    go.disabled = true;
    page.lock(true);
    for (const cell of cells.flat()) cell.textContent = '–';
    for (const [k, { name: whose, make }] of [{ name: 'gridstart', make: gridstart }, { name: 'gridnext', make: gridnext }].entries()) {
      for (const [i, [name, act]] of STEPS.entries()) {
        page.note(`${whose}: ${name.toLowerCase()}`);
        const rows = act === 'load' ? contracts() : [];
        if (act === 'load') { ready = false; runner?.destroy(); host.replaceChildren(); runner = make(); }
        await new Promise((ok) => setTimeout(ok, 700));
        if (over) return;
        const began = (last = performance.now());
        gap = 0;
        watching = true;
        turn.port2.postMessage(0);
        if (act === 'load') runner!.load(host, rows); else runner![act]();
        await runner!.shown();
        const took = performance.now() - began;
        // what the step put off counts too
        await new Promise((ok) => setTimeout(ok, 100));
        watching = false;
        if (over) return;
        ready = true;
        cells[i][k * 2].textContent = `${Math.round(took)} ms`;
        cells[i][k * 2 + 1].textContent = `${Math.round(gap)} ms`;
      }
    }
    page.note('Each step was done once, with the price changes going on. A screen that shows 60 pictures a second has 17 ms for each. The second grid stays here to try.');
    page.lock(false);
    go.disabled = false;
  }
  const go = page.button('Compare', () => { compare().catch((e) => { if (!over) { page.note(`The comparison stopped: ${(e as Error).message}`); page.lock(false); go.disabled = false; } }); });
  go.classList.add('main');
  runner = gridnext();
  runner.load(host, contracts());
  ready = true;
  return { destroy() { over = true; watching = false; runner?.destroy(); } };
}
