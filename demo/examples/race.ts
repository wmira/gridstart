import { createGrid } from 'gridstart';
import { changes, contracts, type Contract } from '../market';
import type { Page } from './page';

/** Loads AG Grid Community the first time it is needed. */
let loading: Promise<any> | null = null;
const agGrid = () => (loading ??= new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = 'ag-grid-community.min.js';
  s.onload = () => ok((globalThis as any).agGrid);
  s.onerror = () => { loading = null; no(new Error('AG Grid did not load')); };
  document.head.append(s);
}));

const RACERS = {
  own: { name: 'gridstart', library: async () => ({ createGrid }), extra: {} },
  ag: { name: 'AG Grid', library: agGrid, extra: {} },
  tuned: { name: 'AG Grid, tuned', library: agGrid, extra: { deltaSort: true, animateRows: false } },
};
type Racer = keyof typeof RACERS;
const WARM_UP = 1500, RUN = 4000;

/** The top row is a clock: its volume is the number of the batch it came with, so what the screen shows tells how old it is. */
const clock = (batch: number): Contract => ({ id: 'Clock', underlying: '', sector: '', desk: '', type: '', expiry: '', strike: 0, last: 0, change: 0, position: 0, volume: batch, pnl: 1e12 });

const whole = new Intl.NumberFormat('en');
const options = () => ({
  rowData: [clock(0), ...contracts()],
  getRowId: (p: any) => p.data.id,
  rowHeight: 30,
  defaultColDef: { width: 120 },
  columnDefs: [
    { field: 'id', headerName: 'Contract', width: 200 },
    { field: 'volume', type: 'rightAligned' },
    { field: 'pnl', headerName: 'Profit', type: 'rightAligned', sort: 'desc' as const, valueFormatter: (p: any) => (p.value === 1e12 ? '' : whole.format(p.value)) },
    { field: 'last', type: 'rightAligned', valueFormatter: (p: any) => p.value.toFixed(2) },
    { field: 'change', type: 'rightAligned', valueFormatter: (p: any) => `${p.value.toFixed(2)}%` },
    { field: 'position', type: 'rightAligned', valueFormatter: (p: any) => whole.format(p.value) },
    { field: 'sector' }, { field: 'desk' }, { field: 'type' }, { field: 'expiry' },
  ],
});

export function start(host: HTMLElement, page: Page) {
  let api: any = null, batch = 0, seen = 0, over = false, racing = false;
  let sentAt = new Map<number, number>();
  let frames: number[] = [], waits: number[] = [];

  page.pace('Price changes per second', (n) => {
    if (api === null) return;
    sentAt.set(++batch, performance.now());
    api.applyTransactionAsync({ update: [clock(batch), ...changes(n)] });
  });

  // after each frame is painted: how long did it take, and which batch does it show?
  let last = performance.now();
  const painted = new MessageChannel();
  painted.port1.onmessage = () => {
    const shown = Number(host.querySelector('.ag-row[row-index="0"] [col-id="volume"]')?.textContent);
    const now = performance.now();
    for (; seen < shown; seen++) { const at = sentAt.get(seen + 1); if (at !== undefined) waits.push(now - at); sentAt.delete(seen + 1); }
  };
  requestAnimationFrame(function frame(now) {
    if (over) return;
    frames.push(now - last);
    last = now;
    painted.port2.postMessage(0);
    requestAnimationFrame(frame);
  });

  const table = document.createElement('table');
  table.className = 'lanes';
  table.innerHTML = `<thead><tr><th>Grid</th><th>Each frame, red when it takes over 50 ms</th><th>Frames a second</th><th>Slowest frame</th><th>Price to screen</th></tr></thead><tbody>${Object.entries(RACERS).map(([id, r]) => `<tr data-id="${id}"><th>${r.name}</th><td class="strip"><canvas></canvas></td><td class="num"></td><td class="num"></td><td class="num"></td></tr>`).join('')}</tbody>`;
  const whose = document.createElement('p');
  whose.className = 'small';
  whose.innerHTML = 'AG Grid is a trademark of AG Grid Ltd, which has no part in this page. AG Grid Community is used here under its <a href="ag-grid-community.LICENSE.txt">MIT licence</a>.';
  page.head.append(table, whose);
  const lane = (id: Racer) => table.querySelector<HTMLElement>(`[data-id=${id}]`)!;

  async function show(id: Racer): Promise<void> {
    const { library, extra } = RACERS[id];
    const lib = await library();
    if (over) return;
    api?.destroy();
    host.replaceChildren();
    batch = seen = 0;
    sentAt = new Map();
    api = lib.createGrid(host, { ...options(), ...extra });
    for (const x of Object.keys(RACERS)) lane(x as Racer).classList.toggle('running', x === id);
  }

  function result(id: Racer): void {
    const [fps, slowest, wait] = lane(id).querySelectorAll('.num');
    const took = frames.reduce((a, b) => a + b, 0);
    waits.sort((a, b) => a - b);
    fps.textContent = String(Math.round((frames.length * 1000) / took));
    slowest.textContent = `${Math.round(Math.max(...frames))} ms`;
    wait.textContent = waits.length > 0 ? `${Math.round(waits[waits.length >> 1])} ms` : '–';
    const canvas = lane(id).querySelector('canvas')!, c = canvas.getContext('2d')!, scale = devicePixelRatio;
    const w = (canvas.width = Math.round(canvas.clientWidth * scale)), h = (canvas.height = Math.round(canvas.clientHeight * scale));
    // the width is time and the full height a tenth of a second, so a slow frame is as wide as it is long
    let at = 0;
    for (const ms of frames) {
      const x = (at / took) * w, wide = (ms / took) * w, tall = Math.min(1, ms / 100) * h;
      c.fillStyle = ms > 50 ? '#ff6b61' : '#f7f8f8';
      c.fillRect(x, h - tall, Math.max(1, wide - scale), tall);
      at += ms;
    }
  }

  const nap = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  async function race(): Promise<void> {
    if (racing || page.rate() === 0) { if (!racing) page.note('Nothing moves yet. Turn up the slider, then start the race.'); return; }
    racing = true;
    go.disabled = true;
    page.lock(true);
    for (const cell of table.querySelectorAll('.num')) cell.textContent = '';
    for (const c of table.querySelectorAll('canvas')) c.width = c.width;
    let hidden = false;
    const away = () => { hidden = true; };
    document.addEventListener('visibilitychange', away);
    try {
      for (const id of Object.keys(RACERS) as Racer[]) {
        page.note(`${RACERS[id].name} is running, ${(WARM_UP + RUN) / 1000} seconds each.`);
        await show(id);
        await nap(WARM_UP);
        frames = [];
        waits = [];
        await nap(RUN);
        if (over) return;
        if (hidden) { page.note('The page was hidden during the race, which slows every grid down. Start it again.'); return; }
        result(id);
      }
      page.note(`At ${whole.format(page.rate())} price changes a second. AG Grid is Community 36.3, and “tuned” is with deltaSort and without row animation. Community has no row groups, so these are plain rows. The clock in the top row shows how old the screen is.`);
      await show('own');
      watch.value = 'own';
    } catch (e) {
      page.note(`The race stopped: ${(e as Error).message}. Check the connection and start it again.`);
    } finally {
      document.removeEventListener('visibilitychange', away);
      racing = false;
      if (!over) { go.disabled = false; page.lock(false); }
    }
  }

  const go = page.button('Start the race', race);
  go.classList.add('main');
  const watch = page.choice('Or just watch', Object.entries(RACERS).map(([id, r]) => [id, r.name]), 'own', (id) => { show(id as Racer).catch(() => page.note('AG Grid did not load. Check the connection and pick it again.')); });
  show('own');
  return { destroy() { over = true; api?.destroy(); } };
}
