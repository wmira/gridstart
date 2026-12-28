/**
 * Engine-only timing, no DOM: ticks plus a flush per frame, and full rebuilds.
 * `npm run micro` runs it in Node, from the project folder.
 */
import { readFileSync } from 'node:fs';
import { Agg, type AggKind, type Engine } from '../engine/types.ts';
import { TsEngine } from '../engine/ts/engine.ts';
import { loadBlood } from '../engine/blood/loader.ts';

const rows = 100_000, cols = 20, view = 45;
const bytes = readFileSync('engine/gridcore.wasm');
let s = 7;
const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
const cfg = { rows, cols, maxView: view, maxTicks: 20_000 };
const engines: Engine[] = [new TsEngine(cfg), await loadBlood(bytes, cfg)];
for (let c = 0; c < cols; c++) {
  const xs = Float64Array.from({ length: rows }, () => (c === 1 ? Math.floor(r() * 8) : c === 2 ? Math.floor(r() * 25) : r() * 1000));
  for (const e of engines) e.loadColumn(c, xs);
}
const all = (f: (c: number) => AggKind) => Array.from({ length: cols }, (_, c) => (c < 3 ? Agg.none : f(c)));
const setups: [string, number[], AggKind[]][] = [
  ['flat', [], all(() => Agg.none)],
  ['200 groups, 17 sums', [1, 2], all(() => Agg.sum)],
  ['200 groups, mixed', [1, 2], all((c) => ([Agg.sum, Agg.avg, Agg.min, Agg.max] as const)[c % 4])],
  // the scan-heavy worst case: any lost extreme rereads a group of about 6,250 rows
  ['8 groups, 17 maxes', [1], all(() => Agg.max)],
];
const pct = (xs: number[], q: number) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length * q)];
const cell = (a: number, b: number, d: number) => `${a.toFixed(d).padStart(8)} ${b.toFixed(d).padStart(8)}  ${(a / b).toFixed(2)}x`;
console.log('                                   ts    blood  ts/blood');
for (const [name, groups, aggs] of setups) {
  const full: number[][] = [[], []];
  for (let k = 0; k < 11; k++)
    for (const i of k & 1 ? [1, 0] : [0, 1]) {
      const a = performance.now();
      engines[i].configureGroups(groups, aggs, 1);
      full[i].push(performance.now() - a);
    }
  for (const e of engines) { e.configure(3, -1, 4, 500); e.setViewport(0, view); e.flush(); }
  console.log(`\n${name}\n  full rebuild, ms       p50 ${cell(pct(full[0], 0.5), pct(full[1], 0.5), 1)}`);
  for (const perFrame of [17, 167, 833, 10_000]) {
    const t: number[][] = [[], []];
    const warm = 60, frames = perFrame > 1000 ? 200 : 500;
    for (let f = 0; f < warm + frames; f++) {
      const row = Uint32Array.from({ length: perFrame }, () => r() * rows);
      const col = Uint32Array.from({ length: perFrame }, () => (r() < 0.01 ? 2 : 3 + r() * 17));
      const val = Float64Array.from(col, (c) => (c === 2 ? Math.floor(r() * 25) : r() * 1000));
      for (const i of f & 1 ? [1, 0] : [0, 1]) {
        const e = engines[i];
        e.tickRow.set(row); e.tickCol.set(col); e.tickVal.set(val);
        const a = performance.now();
        e.tick(perFrame);
        e.flush();
        if (f >= warm) t[i].push((performance.now() - a) * 1000);
      }
    }
    console.log(`  ${String(perFrame).padStart(6)} ticks/frame, us  p50 ${cell(pct(t[0], 0.5), pct(t[1], 0.5), 0)}   p99 ${cell(pct(t[0], 0.99), pct(t[1], 0.99), 0)}`);
  }
}
