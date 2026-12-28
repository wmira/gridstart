/**
 * Replays random ticks, scrolls, re-sorts, regroupings and expand/collapse through each engine,
 * applies its patch list to a fake screen, and compares that screen with a naive reference that
 * filters, groups, totals and sorts everything again after every flush.
 *
 * With no arguments, runs every case on the TypeScript engine, each in its own process, in parallel.
 * `bun test/crosscheck.ts all` adds the frozen Blood engine.
 * `bun test/crosscheck.ts ts 3` runs one engine and case; COVER=1 also counts engine path calls.
 */
import { Agg, NONE, type AggKind, type Engine } from '../engine/types';
import { TsEngine } from '../engine/ts/engine';

const makers: Record<string, (c: any) => Promise<Engine>> = {
  ts: async (c) => new TsEngine(c),
};
try {
  const { loadBlood } = await import('../engine/blood/loader');
  const bytes = await Bun.file(new URL('../engine/gridcore.wasm', import.meta.url)).arrayBuffer();
  makers.blood = (c) => loadBlood(bytes, c);
} catch (e) {
  console.log(`blood engine not tested: ${(e as Error).message}`);
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Case {
  rows: number; cols: number; view: number; ticks: number; flushes: number; distinct: number; skew: boolean;
  blocks?: number;
  /** Distinct values of the last three columns, the ones grouped by. Absent: never grouped. */
  groups?: number[];
  /** Values with cents instead of whole numbers; totals must then match to about four units in the last place. */
  cents?: boolean;
}
const cases: Case[] = [
  { rows: 1, cols: 3, view: 5, ticks: 3, flushes: 200, distinct: 4, skew: false },
  { rows: 40, cols: 5, view: 12, ticks: 6, flushes: 2000, distinct: 6, skew: false },
  { rows: 3000, cols: 32, view: 30, ticks: 40, flushes: 1500, distinct: 1000, skew: false },
  { rows: 3000, cols: 4, view: 30, ticks: 500, flushes: 1500, distinct: 20, skew: true },
  { rows: 20000, cols: 20, view: 45, ticks: 800, flushes: 600, distinct: 1e6, skew: false },
  { rows: 20000, cols: 4, view: 45, ticks: 9000, flushes: 150, distinct: 1e6, skew: true },
  // barely enough index blocks, so splits run out and the index has to compact
  { rows: 3000, cols: 4, view: 30, ticks: 500, flushes: 1500, distinct: 1000, skew: true, blocks: 14 },
  // grouped: a handful of rows, so groups empty and return all the time
  { rows: 12, cols: 8, view: 10, ticks: 4, flushes: 4000, distinct: 5, skew: false, groups: [3, 2, 2] },
  { rows: 300, cols: 9, view: 25, ticks: 15, flushes: 3000, distinct: 50, skew: false, groups: [4, 6, 3] },
  // more groups than the tree starts with room for, and big ones
  { rows: 4000, cols: 12, view: 40, ticks: 120, flushes: 500, distinct: 1000, skew: true, groups: [5, 300, 4] },
  { rows: 20000, cols: 10, view: 45, ticks: 700, flushes: 150, distinct: 1e6, skew: false, groups: [3, 12, 40] },
  // cents, few rebuilds: rounding errors would pile up in the running sums
  { rows: 500, cols: 8, view: 30, ticks: 200, flushes: 3000, distinct: 1e6, skew: false, groups: [3, 4, 2], cents: true },
];

const [onlyEngine, onlyCase] = process.argv.slice(2);
if (!onlyEngine || onlyEngine === 'all') {
  const jobs = (onlyEngine ? Object.keys(makers) : ['ts']).flatMap((name) => cases.map((_, i) => [name, String(i)]));
  let bad = 0;
  await Promise.all(
    // eight at a time leaves the machine usable
    Array.from({ length: 8 }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift())
        if ((await Bun.spawn([process.execPath, import.meta.path, ...job], { stdout: 'inherit', stderr: 'inherit' }).exited) !== 0) bad++;
    }),
  );
  console.log(bad ? `${bad} FAILED` : 'all ok');
  process.exit(bad ? 1 : 0);
}
const calls: Record<string, number> = {};
if (process.env.COVER) {
  const proto = TsEngine.prototype as any;
  for (const k of ['split', 'shrink', 'dropBlock', 'compact', 'rebuild', 'insert', 'remove', 'join', 'leave', 'change', 'rescanNode', 'resortKids', 'growNodes', 'setExpanded']) {
    const f = proto[k];
    calls[k] = 0;
    proto[k] = function (...a: unknown[]) { calls[k]++; return f.apply(this, a); };
  }
}

/** One line of the reference: a data row, or a group with its totals. */
interface Line { row: number; path: string; level: number; open: boolean; key: number; count: number; totals: number[] }

let failed = 0;
for (const [name, make] of Object.entries(makers)) {
  if (name !== onlyEngine) continue;
  for (const [ci, c] of cases.entries()) {
    if (onlyCase !== undefined && ci !== Number(onlyCase)) continue;
    const r = rng(1000 + ci);
    const { rows, cols, view } = c;
    const e = await make({ rows, cols, maxView: view, maxTicks: c.ticks, blocks: c.blocks });
    const firstGroupCol = c.groups ? cols - c.groups.length : cols;
    const value = (col: number, skewed: boolean) => {
      if (col >= firstGroupCol) return Math.floor(r() * c.groups![col - firstGroupCol]);
      const v = skewed ? r() * r() * 3 : r() * c.distinct;
      return c.cents ? Math.round(v * 100) / 100 : Math.floor(v);
    };
    const model = Array.from({ length: cols }, (_, col) => Float64Array.from({ length: rows }, () => value(col, false)));
    model.forEach((xs, i) => e.loadColumn(i, xs));

    let sortCol = 0, dir: 1 | -1 = 1, filterCol = 1, min = -Infinity, first = 0, count = view;
    let groupCols: number[] = [], aggs: AggKind[] = new Array(cols).fill(Agg.none), openLevels = 0;
    const toggled = new Map<string, boolean>();
    e.configure(sortCol, dir, filterCol, min);

    // the fake screen, per slot
    const pos = new Array<number>(view).fill(NONE);
    const text = Array.from({ length: view }, () => new Array<number>(cols).fill(-1));
    const head = Array.from({ length: view }, () => ({ node: NONE, state: 0, count: 0, key: 0 }));

    const total = (ids: number[], col: number) => {
      const xs = model[col];
      switch (aggs[col]) {
        case Agg.count: return ids.length;
        case Agg.min: return ids.reduce((a, i) => Math.min(a, xs[i]), Infinity);
        case Agg.max: return ids.reduce((a, i) => Math.max(a, xs[i]), -Infinity);
        case Agg.none: return NaN;
      }
      // cents: sum whole cents, which is exact
      const sum = c.cents ? ids.reduce((a, i) => a + Math.round(xs[i] * 100), 0) / 100 : ids.reduce((a, i) => a + xs[i], 0);
      return aggs[col] === Agg.avg ? sum / ids.length : sum;
    };
    const lines = (ids: number[], level: number, path: string, out: Line[]): Line[] => {
      const s = model[sortCol];
      if (level === groupCols.length) {
        ids.sort((a, b) => dir * (s[a] - s[b]) || a - b);
        for (const row of ids) out.push({ row, path, level, open: false, key: 0, count: 0, totals: [] });
        return out;
      }
      const byKey = new Map<number, number[]>();
      for (const i of ids) {
        const k = model[groupCols[level]][i];
        if (byKey.has(k)) byKey.get(k)!.push(i);
        else byKey.set(k, [i]);
      }
      const groups = [...byKey].map(([key, members]) => ({ key, members, by: aggs[sortCol] === Agg.none ? 0 : total(members, sortCol) }));
      groups.sort((a, b) => dir * (a.by - b.by) || a.key - b.key);
      for (const g of groups) {
        const p = `${path}/${g.key}`;
        const open = toggled.get(p) ?? level < openLevels;
        out.push({ row: -1, path: p, level, open, key: g.key, count: g.members.length, totals: aggs.map((_, col) => total(g.members, col)) });
        if (open) lines(g.members, level + 1, p, out);
      }
      return out;
    };
    const same = (a: number, b: number) =>
      a === b || (Number.isNaN(a) && Number.isNaN(b)) || (c.cents === true && Math.abs(a - b) <= 1e-15 * Math.abs(b));

    let want: Line[] = [], bad = '';
    for (let f = 0; f < c.flushes && !bad; f++) {
      if (r() < (c.cents ? 0.0005 : 0.02)) {
        sortCol = Math.floor(r() * cols);
        dir = r() < 0.5 ? 1 : -1;
        filterCol = Math.floor(r() * cols);
        min = r() < 0.2 ? c.distinct : Math.floor(r() * c.distinct) - 1; // sometimes nothing passes
        if (r() < 0.4) min = -1;
        e.configure(sortCol, dir, filterCol, min);
      }
      if (c.groups && (f === 0 || r() < (c.cents ? 0.0005 : 0.01))) {
        const pool = c.groups.map((_, i) => firstGroupCol + i).sort(() => r() - 0.5);
        groupCols = pool.slice(0, f === 0 ? 2 : Math.floor(r() * (pool.length + 1)));
        aggs = aggs.map(() => Math.floor(r() * 6) as AggKind);
        openLevels = Math.floor(r() * 4);
        toggled.clear();
        e.configureGroups(groupCols, aggs, openLevels);
        // group ids start over: nothing on the fake screen may be trusted to toggle until the next flush
        want = [];
      }
      if (r() < 0.3 && want.length > 0) {
        const shown = pos.map((p, slot) => ({ p, slot })).filter(({ p, slot }) => p !== NONE && head[slot].node !== NONE);
        if (shown.length > 0) {
          const { p, slot } = shown[Math.floor(r() * shown.length)];
          toggled.set(want[p].path, !want[p].open);
          e.setExpanded(head[slot].node, !want[p].open);
        }
      }
      if (r() < 0.2) {
        first = Math.floor(r() * (want.length + 5));
        count = 1 + Math.floor(r() * view);
      }
      e.setViewport(first, count);
      const m = Math.floor(r() * (c.ticks + 1));
      for (let i = 0; i < m; i++) {
        // skew: drain the index towards one end, so blocks empty, merge and split
        const row = Math.floor(r() * rows), col = Math.floor(r() * cols);
        const v = value(col, c.skew && f % 40 < 20);
        e.tickRow[i] = row; e.tickCol[i] = col; e.tickVal[i] = v;
        model[col][row] = v;
      }
      e.tick(m);
      e.flush();

      for (let i = 0; i < e.nMoves; i++) pos[e.moves[2 * i]] = e.moves[2 * i + 1];
      for (let i = 0; i < e.nHeads; i++) {
        const [slot, node, state, size] = e.heads.subarray(4 * i, 4 * i + 4);
        head[slot] = { node, state, count: size, key: e.headKeys[i] };
      }
      for (let i = 0; i < e.nCells; i++) text[e.cells[i] >>> 8][e.cells[i] & 255] = e.vals[i];

      const ids: number[] = [];
      for (let row = 0; row < rows; row++) if (model[filterCol][row] > min) ids.push(row);
      want = lines(ids, 0, '', []);
      if (e.displayed !== want.length) bad = `flush ${f}: displayed ${e.displayed}, want ${want.length}`;
      const shown = new Map<number, number>();
      pos.forEach((p, slot) => {
        if (p === NONE) return;
        if (shown.has(p)) bad ||= `flush ${f}: two slots at line ${p}`;
        shown.set(p, slot);
      });
      const visible = want.slice(first, first + count);
      if (shown.size !== visible.length) bad ||= `flush ${f}: ${shown.size} slots shown, want ${visible.length}`;
      for (let i = 0; i < visible.length && !bad; i++) {
        const line = visible[i], slot = shown.get(first + i), at = `flush ${f}: line ${first + i}`;
        if (slot === undefined) { bad = `${at} is missing`; break; }
        const h = head[slot], grouped = line.row < 0;
        if ((h.node !== NONE) !== grouped) bad = `${at} should be a ${grouped ? 'group' : 'data row'}`;
        else if ((h.state & 255) !== line.level) bad = `${at} at level ${h.state & 255}, want ${line.level}`;
        else if (grouped && (h.key !== line.key || h.count !== line.count || h.state >>> 8 !== Number(line.open)))
          bad = `${at} says ${h.key} (${h.count}) open=${h.state >>> 8}, want ${line.key} (${line.count}) open=${line.open}`;
        for (let col = 0; col < cols; col++) {
          const v = grouped ? line.totals[col] : model[col][line.row];
          if (!same(text[slot][col], v)) bad ||= `${at} col ${col} shows ${text[slot][col]}, want ${v}${grouped ? ` (group, agg ${aggs[col]})` : ''}`;
        }
      }
    }
    if (bad) failed++;
    console.log(`${bad ? 'FAIL' : 'ok  '} ${name.padEnd(5)} case ${ci} rows=${rows} cols=${cols} flushes=${c.flushes}${c.groups ? ` groups=${c.groups}` : ''}${bad ? '  ' + bad : ''}`);
  }
}
if (process.env.COVER) console.log(`case ${onlyCase} paths ${JSON.stringify(calls)}`);
process.exit(failed ? 1 : 0);
