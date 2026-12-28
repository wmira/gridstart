/**
 * One page, one contender, chosen by ?engine=. Every contender gets the same data and the same tick
 * stream on the main thread; the runner drives start/measure/stop over the DevTools protocol.
 */
import { Agg, type AggKind, type Engine } from '../../engine/types';
import { TsEngine } from '../../engine/ts/engine';
import { loadBlood } from '../../engine/blood/loader';
import { Painter } from '../../shell/painter';

const ROWS = 100_000, COLS = 20, HOT = 500;
const SORT = 3, FILTER = 4, PROBE = 5, MIN = 500;
const ROW_H = 28, COL_W = 74, MAX_TICKS = 40_000;
const id = new URLSearchParams(location.search).get('engine') ?? 'ts-cells';

let seed = 12345;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const symbol = (row: number) => `S${String(row).padStart(6, "0")}`;

// the grouped page: column 1 is a sector, column 2 a desk, and every other column has a total
const grouped = id.endsWith('-grouped');
const SECTORS = ['Energy', 'Metals', 'Banks', 'Tech', 'Health', 'Retail', 'Autos', 'Telecom'], DESKS = 25;
const AGGS: AggKind[] = Array.from({ length: COLS }, (_, c) =>
  c < SORT ? Agg.none : c === SORT ? Agg.sum : c === PROBE ? Agg.max : ([Agg.sum, Agg.avg, Agg.min, Agg.max] as const)[c % 4]);
/** Lifts the probe's batch number over every other value in its column, so it is always the max. */
const PROBE_BASE = grouped ? 100_000 : 0;
const desk = (v: number) => `Desk ${String(v + 1).padStart(2, '0')}`;

const format = (col: number, v: number) =>
  col === 0 ? symbol(v) : grouped && col === 1 ? SECTORS[v] : grouped && col === 2 ? desk(v) : v.toFixed(2);

// The feed's own truth, column by column. Row 0 is a probe pinned to the top by its price.
const cur = Array.from({ length: COLS }, (_, c) =>
  Float64Array.from({ length: ROWS }, (_, r) => {
    if (c === 0) return r;
    if (grouped && c === 1) return r === 0 ? 0 : Math.floor(rnd() * SECTORS.length);
    if (grouped && c === 2) return r === 0 ? 0 : Math.floor(rnd() * DESKS);
    // grouped: enough to keep the probe's sector and desk first by sum
    if (r === 0) return c === PROBE ? PROBE_BASE : grouped && c === SORT ? 200_000 : 9999;
    if (c === SORT) return r <= HOT ? 1000 + rnd() * 1000 : rnd() * 1000;
    return rnd() * 1000;
  }),
);

type Row = Record<string, number | string>;
const keys = Array.from({ length: COLS }, (_, c) => `c${c}`);
const makeRow = (r: number): Row => {
  const o: Row = {};
  for (let c = 0; c < COLS; c++) o[keys[c]] = c === 0 ? symbol(r) : cur[c][r];
  return o;
};

interface Contender {
  /** n ticks, `rowOf`/`colOf` hold where; `cur` already holds the new values. */
  push(n: number): void;
  /** Text of a displayed cell. */
  text(pos: number, col: number): string | undefined;
}
const rowOf = new Uint32Array(MAX_TICKS);
const colOf = new Uint32Array(MAX_TICKS);

/** The changed rows as fresh objects, once each: what a real transaction feed would hand over. */
let objects: Row[] = [];
const stamp = new Uint32Array(ROWS);
let stampId = 0;
function changedRows(n: number): Row[] {
  stampId++;
  const out: Row[] = [];
  for (let i = 0; i < n; i++) {
    const r = rowOf[i];
    if (stamp[r] === stampId) continue;
    stamp[r] = stampId;
    out.push(makeRow(r));
  }
  return out;
}

async function ours(kind: string, input: string): Promise<Contender> {
  const cfg = { rows: ROWS, cols: COLS, maxView: 64, maxTicks: MAX_TICKS * (input === 'rows' ? COLS : 1) };
  const e: Engine = kind === 'ts' ? new TsEngine(cfg) : await loadBlood(await (await fetch('/gridcore.wasm')).arrayBuffer(), cfg);
  cur.forEach((xs, c) => e.loadColumn(c, xs));
  e.configure(SORT, -1, FILTER, MIN);
  if (grouped) e.configureGroups([1, 2], AGGS, 1);
  const host = document.getElementById('grid')!;
  const painter = new Painter(host, e, { cols: COLS, maxView: 64, rowHeight: ROW_H, colWidth: grouped ? 96 : COL_W, overscan: 10, format,
    group: (level, key, rows) => `${level === 0 ? SECTORS[key] : desk(key)} (${rows.toLocaleString('en')})` });
  let queued = false;
  const flush = () => { queued = false; painter.frame(); };
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(flush); } };
  painter.frame();

  if (input !== 'rows')
    return {
      text: (p, c) => painter.text(p, c),
      push(n) {
        const { tickRow, tickCol, tickVal } = e;
        for (let i = 0; i < n; i++) {
          tickRow[i] = rowOf[i];
          tickCol[i] = colOf[i];
          tickVal[i] = cur[colOf[i]][rowOf[i]];
        }
        e.tick(n);
        schedule();
      },
    };

  // drop-in path: whole row objects by id, diffed against the last object for that id
  objects = Array.from({ length: ROWS }, (_, r) => makeRow(r));
  const byId = new Map(objects.map((o, r) => [o.c0, r]));
  return {
    text: (p, c) => painter.text(p, c),
    push(n) {
      const { tickRow, tickCol, tickVal } = e;
      let m = 0;
      for (const o of changedRows(n)) {
        const r = byId.get(o.c0)!;
        const old = objects[r];
        for (let c = 1; c < COLS; c++) {
          const v = o[keys[c]];
          if (v === old[keys[c]]) continue;
          tickRow[m] = r;
          tickCol[m] = c;
          tickVal[m++] = v as number;
        }
        objects[r] = o;
      }
      e.tick(m);
      schedule();
    },
  };
}

async function agGrid(variant: string): Promise<Contender> {
  await new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = '/ag-grid.js';
    s.onload = ok;
    s.onerror = no;
    document.head.appendChild(s);
  });
  const tuned = variant.startsWith('tuned');
  const host = document.getElementById('grid')!;
  const ag = (globalThis as any).agGrid;
  const api = ag.createGrid(host, {
    rowData: Array.from({ length: ROWS }, (_, r) => makeRow(r)),
    getRowId: (p: any) => p.data.c0,
    rowHeight: ROW_H,
    headerHeight: 0,
    defaultColDef: { width: COL_W, cellDataType: false },
    columnDefs: keys.map((field, c) => ({
      field,
      ...(c === 0 ? {} : { valueFormatter: (p: any) => p.value.toFixed(2) }),
      ...(c === SORT ? { sort: 'desc' } : {}),
      ...(c === FILTER ? { filter: 'agNumberColumnFilter' } : {}),
    })),
    ...(tuned ? { deltaSort: true, animateRows: false } : {}),
    ...(variant === 'tuned16' ? { asyncTransactionWaitMillis: 16 } : {}),
  });
  api.setFilterModel({ [keys[FILTER]]: { filterType: 'number', type: 'greaterThan', filter: MIN } });
  await new Promise((ok) => setTimeout(ok, 300));
  return {
    text: (p, c) => host.querySelector(`.ag-row[row-index="${p}"] [col-id="c${c}"]`)?.textContent ?? undefined,
    push(n) { api.applyTransactionAsync({ update: changedRows(n) }); },
  };
}

const [kind, variant] = id.split('-');
const grid: Contender =
  kind === 'null' ? { text: () => undefined, push: variant === 'rows' ? (n) => void changedRows(n) : () => {} }
  : kind === 'ag' ? await agGrid(variant)
  : await ours(kind, variant);

// ── feed ─────────────────────────────────────────────────────────────────────────────────────────
let timer = 0, batch = 0;
let sentAt: number[] = [0];
function start(rate: number): void {
  let last = performance.now(), owed = 0;
  timer = setInterval(() => {
    const now = performance.now();
    owed += ((now - last) / 1000) * rate;
    last = now;
    const n = Math.min(MAX_TICKS - 1, Math.floor(owed));
    if (n === 0) return;
    owed -= n;
    for (let i = 0; i < n; i++) {
      // half the stream hits the hot rows, which are the ones sorted to the top
      const r = 1 + Math.floor(rnd() * (rnd() < 0.5 ? HOT : ROWS - 1));
      // grouped: one tick in a hundred moves the row to another desk
      const c = grouped && rnd() < 0.01 ? 2 : SORT + Math.floor(rnd() * (COLS - SORT));
      const xs = cur[c];
      xs[r] = c === 2 ? Math.floor(rnd() * DESKS) : c === SORT ? xs[r] * (1 + (rnd() - 0.5) * 0.004) : Math.max(0, xs[r] + (rnd() - 0.5) * 10);
      rowOf[i] = r;
      colOf[i] = c;
    }
    cur[PROBE][0] = PROBE_BASE + ++batch;
    sentAt[batch] = now;
    rowOf[n] = 0;
    colOf[n] = PROBE;
    sent += n;
    grid.push(n + 1);
  }, 5) as unknown as number;
}

// ── measurement ──────────────────────────────────────────────────────────────────────────────────
let frames: number[] = [], waits: number[] = [], seen = 0, prev = 0, sent = 0;
const after = new MessageChannel();
after.port1.onmessage = () => {
  // runs once this frame is painted: which feed batch is on screen now?
  const t = grid.text(0, PROBE);
  if (t === undefined) return;
  const now = performance.now(), b = Number(t) - PROBE_BASE;
  for (let i = seen + 1; i <= b; i++) waits.push(now - sentAt[i]);
  seen = Math.max(seen, b);
};
requestAnimationFrame(function tick(t) {
  if (prev) frames.push(t - prev);
  prev = t;
  after.port2.postMessage(0);
  requestAnimationFrame(tick);
});

/** The first group rows against totals counted again from the feed's truth. */
function wrongGroups(): number {
  const members = new Map<string, number[]>();
  for (let r = 0; r < ROWS; r++) {
    if (!(cur[FILTER][r] > MIN)) continue;
    for (const k of [`${cur[1][r]}`, `${cur[1][r]}/${cur[2][r]}`]) {
      if (!members.has(k)) members.set(k, []);
      members.get(k)!.push(r);
    }
  }
  const total = (rows: number[], c: number) => {
    const xs = rows.map((r) => cur[c][r]);
    if (AGGS[c] === Agg.min) return xs.reduce((a, b) => Math.min(a, b));
    if (AGGS[c] === Agg.max) return xs.reduce((a, b) => Math.max(a, b));
    return xs.reduce((a, b) => a + b) / (AGGS[c] === Agg.avg ? xs.length : 1);
  };
  const level = (depth: number, under: string) => [...members].filter(([k]) => k.startsWith(under) && k.split('/').length === depth)
    .map(([k, rows]) => ({ k, rows, by: total(rows, SORT) })).sort((a, b) => b.by - a.by);
  const want = level(1, '').flatMap((s) => [s, ...level(2, `${s.k}/`)]);
  let bad = 0;
  for (let p = 0; p < 25; p++)
    for (let c = SORT; c < COLS; c++) {
      const t = grid.text(p, c);
      // the page rounds to cents; the plain sums here drift a little
      if (t && Math.abs(Number(t) - total(want[p].rows, c)) < 0.0051) continue;
      bad++;
      break;
    }
  return bad;
}

/** The first rows on screen against a plain filter and sort of the feed's truth. */
function wrongRows(): number {
  if (kind === 'null') return 0;
  if (grouped) return wrongGroups();
  const want: number[] = [];
  for (let r = 0; r < ROWS; r++) if (cur[FILTER][r] > MIN) want.push(r);
  want.sort((a, b) => cur[SORT][b] - cur[SORT][a] || a - b);
  let bad = 0;
  for (let p = 0; p < 25; p++)
    for (let c = 0; c < COLS; c++) if (grid.text(p, c) !== format(c, cur[c][want[p]])) { bad++; break; }
  return bad;
}

(globalThis as any).bench = {
  start,
  reset() { frames = []; waits = []; sent = 0; },
  read() { return { frames, waits, sent }; },
  async stop() {
    clearInterval(timer);
    await new Promise((ok) => setTimeout(ok, 250));
    return wrongRows();
  },
};

// ── live view: ?rate= starts the feed at once and shows controls ─────────────────────────────────
const liveRate = Number(new URLSearchParams(location.search).get('rate'));
if (liveRate > 0) {
  document.body.classList.add('live');
  const bar = document.createElement('div');
  bar.id = 'bar';
  const go = (e: string, r: number) => { location.search = `?engine=${e}&rate=${r}`; };
  const pick = (label: string, options: [string, string][], value: string, change: (v: string) => void) => {
    const l = document.createElement('label');
    const s = document.createElement('select');
    for (const [v, text] of options) s.add(new Option(text, v, false, v === value));
    s.onchange = () => change(s.value);
    l.append(label, s);
    bar.append(l);
  };
  const input = grouped ? 'grouped' : 'cells';
  const engines: [string, string][] = [[`ts-${input}`, 'TypeScript'], [`blood-${input}`, 'Blood']];
  // AG Grid Community has no row grouping
  if (!grouped) engines.push(['ag-default', 'AG Grid, defaults'], ['ag-tuned', 'AG Grid, tuned']);
  pick('Engine ', engines, id, (v) => go(v, liveRate));
  if (kind !== 'ag') pick('Group by ', [['cells', 'Nothing'], ['grouped', 'Sector, desk']], input, (v) => go(`${kind}-${v}`, liveRate));
  pick('Ticks per second ', ['100', '1000', '10000', '50000'].map((v) => [v, Number(v).toLocaleString('en')]), String(liveRate), (v) => go(id, Number(v)));
  const stats = document.createElement('output');
  bar.append(stats);
  document.body.prepend(bar);
  if (kind !== 'ag') {
    const names = ['', 'sum', 'avg', 'min', 'max', 'count'];
    const head = document.createElement('div');
    head.className = 'head';
    head.style.width = `${COLS * (grouped ? 96 : COL_W)}px`;
    for (let c = 0; c < COLS; c++) {
      const cell = document.createElement('span');
      const title = c === 0 ? 'Symbol' : grouped && c === 1 ? 'Sector' : grouped && c === 2 ? 'Desk' : c === SORT ? 'Price' : `Field ${c}`;
      cell.textContent = grouped && c >= SORT ? `${names[AGGS[c]]} ${title}` : title;
      if (c === SORT) cell.textContent += ' ↓';
      head.append(cell);
    }
    document.getElementById('grid')!.prepend(head);
  }
  setInterval(() => {
    const worst = Math.max(0, ...frames), wait = waits.slice().sort((a, b) => a - b)[waits.length >> 1];
    stats.textContent = `${frames.length} fps, worst frame ${worst.toFixed(0)} ms, tick to screen ${wait === undefined ? '-' : wait.toFixed(0) + ' ms'}`;
    frames = [];
    waits = [];
  }, 1000);
  start(liveRate);
}
