/**
 * The ticking page. ?grid= picks the grid (feed, ag, ag-tuned, gridstart) and &group=1 groups it, &group=pivot pivots it;
 * &select=1 adds checkboxes and selects every other row; the page code is the same for all of them. The runner drives it through globalThis.bench. With &rate= it runs by itself.
 */
import * as gridstart from '../src/index';

const query = new URLSearchParams(location.search);
const name = query.get('grid') ?? 'gridstart';
const pivoted = query.get('group') === 'pivot';
const grouped = query.get('group') === '1' || pivoted;
const live = Number(query.get('rate'));
const selecting = query.get('select') === '1';

const ROWS = 100_000, COLS = 20, HOT = 500, MAX_TICKS = 40_000;
const SECTOR = 1, DESK = 2, PRICE = 3, SIZE = 4, PROBE = 5, MIN = 500;
const SECTORS = ['Energy', 'Metals', 'Banks', 'Tech', 'Health', 'Retail', 'Autos', 'Telecom'], DESKS = 25;
const desk = (v: number) => `Desk ${String(v + 1).padStart(2, '0')}`;
/** Lifts the probe's batch number over everything else in its column, so it is its group's max. */
const PROBE_BASE = grouped ? 100_000 : 0;

let seed = 12345;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

// The feed's own truth, column by column. Row 0 is a probe kept on top by its price.
const cur = Array.from({ length: COLS }, (_, c) => Float64Array.from({ length: ROWS }, (_, r) => {
  if (c === 0) return r;
  if (c === SECTOR) return r === 0 ? 0 : Math.floor(rnd() * SECTORS.length);
  if (c === DESK) return r === 0 ? 0 : Math.floor(rnd() * DESKS);
  if (r === 0) return c === PROBE ? PROBE_BASE : grouped && c === PRICE ? 200_000 : 9999;
  return c === PRICE && r <= HOT ? 1000 + rnd() * 1000 : rnd() * 1000;
}));
const fields = Array.from({ length: COLS }, (_, c) => (c === 0 ? 'symbol' : c === SECTOR ? 'sector' : c === DESK ? 'desk' : c === PRICE ? 'price' : c === SIZE ? 'size' : `f${c}`));
const cellOf = (r: number, c: number) => (c === 0 ? `S${String(r).padStart(6, '0')}` : c === SECTOR ? SECTORS[cur[c][r]] : c === DESK ? desk(cur[c][r]) : cur[c][r]);
const makeRow = (r: number) => Object.fromEntries(fields.map((f, c) => [f, cellOf(r, c)]));
const AGGS = fields.map((_, c) => (c < PRICE ? '' : c === PRICE ? 'sum' : c === PROBE ? 'max' : ['sum', 'avg', 'min', 'max'][c % 4]));

/** Pivoting: a line per desk, and for each sector the totals of these. */
const VALUES = [PRICE, SIZE, PROBE, 6];
const pivotId = (sector: string, c: number) => `pivot_sector_${sector}_${fields[c]}`;

// ── the page: ordinary AG Grid code ──────────────────────────────────────────────────────────────

const host = document.getElementById('grid')!;
const options = () => ({
  rowData: Array.from({ length: ROWS }, (_, r) => makeRow(r)),
  getRowId: (p: any) => p.data.symbol,
  rowHeight: 28,
  defaultColDef: { width: live ? 104 : 74 },
  columnDefs: fields.map((field, c) => ({
    field,
    ...(c >= PRICE ? { type: 'rightAligned', valueFormatter: (p: any) => (p.value == null ? '' : Number(p.value).toFixed(2)) } : {}),
    ...(c === PRICE && !pivoted ? { sort: 'desc' as const } : {}),
    ...(c === SIZE ? { filter: 'agNumberColumnFilter' } : {}),
    ...(pivoted && c === SECTOR ? { pivot: true } : grouped && (c === SECTOR || c === DESK) ? { rowGroup: true, hide: true } : {}),
    ...(grouped && c >= PRICE && (!pivoted || VALUES.includes(c)) ? { aggFunc: AGGS[c] } : {}),
  })),
  ...(pivoted ? { pivotMode: true } : {}),
  ...(grouped ? { groupDefaultExpanded: 1, autoGroupColumnDef: { width: live ? 220 : 170 } } : {}),
  ...(selecting || live ? { rowSelection: { mode: 'multiRow', enableClickSelection: true, ...(grouped ? { groupSelects: 'descendants', checkboxLocation: 'autoGroupColumn' } : {}) } } : {}),
  ...(name === 'ag-tuned' ? { deltaSort: true, animateRows: false } : {}),
});

async function library(): Promise<{ createGrid: (host: HTMLElement, options: any) => any }> {
  if (!name.startsWith('ag')) return gridstart;
  await new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = '/ag-grid.js';
    s.onload = ok;
    s.onerror = no;
    document.head.append(s);
  });
  return (globalThis as any).agGrid;
}
const lib = await library();
const began = performance.now();
const api = name === 'feed' ? null : lib.createGrid(host, options());
api?.setFilterModel({ size: { filterType: 'number', type: 'greaterThan', filter: MIN } });
let chosen = 0;
if (selecting) {
  const nodes: any[] = [];
  api.forEachLeafNode((n: any) => { if (nodes.length * 2 < ROWS && Number(n.id.replace(/\D/g, '')) % 2 === 0) nodes.push(n); });
  api.setNodesSelected({ nodes, newValue: true });
  chosen = nodes.length;
}
if (pivoted) api.applyColumnState({ state: [{ colId: pivotId(SECTORS[0], PRICE), sort: 'desc' }] });
await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
const loadMs = performance.now() - began;
await new Promise((ok) => setTimeout(ok, 300));
const textIn = (pos: number, id: string) => host.querySelector(`.ag-row[row-index="${pos}"] [col-id="${id}"]`)?.textContent ?? undefined;
const text = (pos: number, c: number) => textIn(pos, pivoted ? pivotId(SECTORS[0], c) : fields[c]);

// ── feed ─────────────────────────────────────────────────────────────────────────────────────────

let timer = 0, batch = 0, sent = 0;
const sentAt: number[] = [0];
function start(rate: number): void {
  let last = performance.now(), owed = 0;
  timer = setInterval(() => {
    const now = performance.now();
    // Chrome slows the timers of a hidden page to one a minute; what it missed then is not made up for on return
    owed = Math.min(rate, owed + ((now - last) / 1000) * rate);
    last = now;
    const n = Math.min(MAX_TICKS, Math.floor(owed));
    if (n === 0) return;
    owed -= n;
    const changed = new Set([0]);
    for (let i = 0; i < n; i++) {
      // half the stream hits the hot rows, which are the ones sorted to the top
      const r = 1 + Math.floor(rnd() * (rnd() < 0.5 ? HOT : ROWS - 1));
      // grouped: one tick in a hundred moves the row to another desk
      const c = grouped && rnd() < 0.01 ? DESK : PRICE + Math.floor(rnd() * (COLS - PRICE));
      const xs = cur[c];
      xs[r] = c === DESK ? Math.floor(rnd() * DESKS) : c === PRICE ? xs[r] * (1 + (rnd() - 0.5) * 0.004) : Math.max(0, xs[r] + (rnd() - 0.5) * 10);
      changed.add(r);
    }
    cur[PROBE][0] = PROBE_BASE + ++batch;
    if (watched !== null) {
      cur[PROBE][watched.row] = watched.from + (batch - watched.batch) / 100;
      changed.add(watched.row);
    }
    sentAt[batch] = now;
    sent += n;
    const update = Array.from(changed, makeRow);
    api?.applyTransactionAsync({ update });
  }, 5) as unknown as number;
}

// ── measurement ──────────────────────────────────────────────────────────────────────────────────

/** The live page scrolled away from the probe: a drawn row that goes up by a cent with every batch. */
let watched: { row: number; from: number; batch: number } | null = null;
const probeOf = (row: number) => host.querySelector(`.ag-row[row-id="${cellOf(row, 0)}"] .ag-cell[col-id="${fields[PROBE]}"]`)?.textContent ?? undefined;
function watch(): void {
  if (grouped || text(0, PROBE) !== undefined) { watched = null; return; }
  if (watched !== null && probeOf(watched.row) !== undefined) return;
  const drawn = [...host.querySelectorAll('.ag-row[row-id]')].map((el) => Number(el.getAttribute('row-id')!.slice(1))).filter((r) => probeOf(r) !== undefined);
  const row = drawn[drawn.length >> 1];
  watched = row === undefined ? null : { row, from: Math.round(cur[PROBE][row] * 100) / 100, batch };
  seen = batch;
}

let frames: number[] = [], waits: number[] = [], seen = 0, prev = 0;
const after = new MessageChannel();
after.port1.onmessage = () => {
  // runs once this frame is painted: which feed batch is on screen now?
  const t = watched === null ? text(0, PROBE) : probeOf(watched.row);
  if (t === undefined) return;
  const now = performance.now(), b = watched === null ? Number(t) - PROBE_BASE : watched.batch + Math.round((Number(t) - watched.from) * 100);
  for (let i = seen + 1; i <= b; i++) waits.push(now - sentAt[i]);
  seen = Math.max(seen, b);
};
requestAnimationFrame(function tick(t) {
  if (prev) frames.push(t - prev);
  prev = t;
  after.port2.postMessage(0);
  requestAnimationFrame(tick);
});

/** The first screen against a plain filter, sort and total of the feed's truth. */
function wrong(): number {
  if (api === null) return 0;
  const pass: number[] = [];
  for (let r = 0; r < ROWS; r++) if (cur[SIZE][r] > MIN) pass.push(r);
  let bad = 0;
  if (!grouped) {
    pass.sort((a, b) => cur[PRICE][b] - cur[PRICE][a] || a - b);
    for (let p = 0; p < 25; p++)
      if (fields.some((_, c) => text(p, c) !== (c < PRICE ? cellOf(pass[p], c) : cur[c][pass[p]].toFixed(2)))) bad++;
    return bad;
  }
  const total = (rows: number[], c: number) => {
    const xs = rows.map((r) => cur[c][r]);
    if (AGGS[c] === 'min') return xs.reduce((a, b) => Math.min(a, b));
    if (AGGS[c] === 'max') return xs.reduce((a, b) => Math.max(a, b));
    return xs.reduce((a, b) => a + b) / (AGGS[c] === 'avg' ? xs.length : 1);
  };
  const split = (rows: number[], c: number) => [...Map.groupBy(rows, (r) => cur[c][r]).values()].map((xs) => ({ xs, by: total(xs, PRICE) })).sort((a, b) => b.by - a.by);
  if (pivoted) {
    const under = (rows: number[], s: number) => rows.filter((r) => cur[SECTOR][r] === s);
    const lines = [...Map.groupBy(pass, (r) => cur[DESK][r]).values()].map((xs) => ({ xs, by: total(under(xs, 0), PRICE) })).sort((a, b) => b.by - a.by);
    for (const [p, { xs }] of lines.entries()) {
      // columns out of view have no cells
      const drawn = SECTORS.flatMap((s, i) => VALUES.map((c) => ({ got: textIn(p, pivotId(s, c)), i, c }))).filter((x) => x.got !== undefined);
      if (drawn.length < VALUES.length || drawn.some(({ got, i, c }) => !(Math.abs(Number(got) - total(under(xs, i), c)) < 0.0051))) bad++;
    }
    return bad;
  }
  const want = split(pass, SECTOR).flatMap((s) => [s, ...split(s.xs, DESK)]);
  for (let p = 0; p < 25; p++)
    // the page rounds to cents, and the plain sums here drift a little
    if (fields.some((_, c) => c >= PRICE && !(Math.abs(Number(text(p, c)) - total(want[p].xs, c)) < 0.0051))) bad++;
  return bad;
}

Object.assign(globalThis, {
  bench: {
    start,
    loadMs,
    reset() { frames = []; waits = []; sent = 0; },
    read() { return { frames, waits, sent }; },
    async stop() {
      clearInterval(timer);
      await new Promise((ok) => setTimeout(ok, 250));
      // ticks must leave the selection alone
      return wrong() + (selecting ? Math.abs(api.getSelectedNodes().length - chosen) : 0);
    },
  },
});

// ── live view ────────────────────────────────────────────────────────────────────────────────────

if (live > 0) {
  document.body.classList.add('live');
  const bar = document.createElement('div');
  bar.id = 'bar';
  const go = (change: Record<string, string>) => { location.search = String(new URLSearchParams({ grid: name, group: pivoted ? 'pivot' : grouped ? '1' : '0', rate: String(live), ...change })); };
  const pick = (label: string, options: [string, string][], value: string, change: (v: string) => void) => {
    const l = document.createElement('label');
    const s = document.createElement('select');
    for (const [v, shown] of options) s.add(new Option(shown, v, false, v === value));
    s.onchange = () => change(s.value);
    l.append(label, s);
    bar.append(l);
  };
  // AG Grid Community has no row grouping
  pick('Grid ', [['gridstart', 'gridstart'], ['ag', 'AG Grid, defaults'], ['ag-tuned', 'AG Grid, tuned']], name, (grid) => go({ grid, ...(grid === 'gridstart' ? {} : { group: '0' }) }));
  if (name === 'gridstart') pick('Group by ', [['0', 'Nothing'], ['1', 'Sector, desk'], ['pivot', 'Desk, pivoted by sector']], pivoted ? 'pivot' : grouped ? '1' : '0', (group) => go({ group }));
  pick('Ticks per second ', ['100', '1000', '10000', '50000'].map((v) => [v, Number(v).toLocaleString('en')]), String(live), (rate) => go({ rate }));
  const stats = document.createElement('output');
  bar.append(stats);
  document.body.prepend(bar);
  // where slow frames spend their time: in this page's scripts, or in anything else that holds the page up
  let slow = 0, scripts = 0, others = 0;
  if (PerformanceObserver.supportedEntryTypes.includes('long-animation-frame'))
    new PerformanceObserver((list) => {
      for (const f of list.getEntries() as any[]) {
        const own = f.scripts.reduce((sum: number, s: any) => sum + s.duration, 0);
        slow++;
        scripts += own;
        others += f.duration - own;
      }
    }).observe({ type: 'long-animation-frame' });
  setInterval(() => {
    const wait = waits.slice().sort((a, b) => a - b)[waits.length >> 1];
    stats.textContent = `${frames.length} fps, worst frame ${Math.max(0, ...frames).toFixed(0)} ms, tick to screen ${wait === undefined ? (grouped ? 'measured on the first line only' : '-') : `${wait.toFixed(0)} ms`}, ${api?.getSelectedNodes().length.toLocaleString('en') ?? 0} selected${slow > 0 ? `; ${slow} frames over 50 ms: ${(scripts / slow).toFixed(0)} ms page scripts, ${(others / slow).toFixed(0)} ms other` : ''}`;
    slow = scripts = others = 0;
    frames = [];
    waits = [];
    watch();
  }, 1000);
  start(live);
}
