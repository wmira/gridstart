/** Grids that scroll and change at random, to see whether what is drawn over what was there looks like something drawn afresh. */
import { detailOf } from '../../src/engine';
import { Columns, type Shape } from '../src/columns';
import { STUB, type Frame } from '../src/core';
import type { LineLook, Scene } from '../src/paint';
import { LIGHT as BASE } from '../src/theme';

export const W = 420, H = 200, N = 7, GROUP = N, MARKS = N + 1, LIGHT = { ...BASE, odd: '#fafafa' };
export interface Step { run: number; step: number; columns: Columns; line: LineLook | null; grip: boolean; scene: Scene; /** The columns are not what they were: all has to be drawn. */ anew: boolean }

export function* scenes(runs: number, from = 1): Generator<Step> {
  let seed = from * 104729;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296), pick = (n: number) => Math.floor(rnd() * n);
  for (let run = 0; run < runs; run++) {
    const total = 5 + pick(120), data = Array.from({ length: total }, (_, r) => Array.from({ length: 7 }, (_, c) => (c === 0 ? `R${r}` : pick(10))) as any[]);
    const isGroup = (line: number) => run % 3 === 0 && line % 7 === 0;
    const frame = (first: number, count: number): Frame => {
      const n = Math.max(0, Math.min(count, total - first)), some = [0, 1, 2, 3, 4, 5, 6], numbers = new Float64Array(n * 7).fill(NaN);
      const f: Frame = { first, total, columns: some, lines: Int32Array.from({ length: n }, (_, i) => first + i), keys: Array.from({ length: n }, (_, i) => `R${first + i}`), marks: [], numbers, texts: { 0: [] }, groups: {}, parents: null, outer: [], grand: null, picked: Uint8Array.from({ length: n }, (_, i) => data[first + i][3] % 3), counts: { rows: total, shown: total, picked: 0, pages: 1, page: 0 } };
      for (let i = 0; i < n; i++) {
        const line = first + i;
        // details of a row take three lines, and other rows are still to come
        if (run % 5 === 2 && line % 11 > 7) { const of = line - (line % 11) + 7; f.lines[i] = detailOf(of); f.keys[i] = `R${of}`; f.texts[0][i] = null; continue; }
        if (run % 5 === 3 && line % 4 === 1 && data[line][6] > 3) { f.lines[i] = STUB + line; f.keys[i] = null; f.texts[0][i] = null; continue; }
        if (isGroup(line)) f.groups[i] = { key: `G${data[line][1]}`, level: line % 2, size: data[line][2], open: data[line][3] > 5 };
        f.texts[0][i] = isGroup(line) ? null : data[line][0];
        for (let c = 1; c < 7; c++) if (data[line][c] !== 9) numbers[i * 7 + c] = c === 5 ? data[line][c] % 2 : data[line][c];
      }
      return f;
    };
    const columns = makeColumns(run), line = run % 4 === 1 ? { uses: [2], back: (get: any) => (get(2) > 6 ? 'pink' : undefined), color: (get: any) => (get(2) < 2 ? 'blue' : undefined) } : null;
    let top = 0, left = 0, now = 0, late = frame(0, 30);
    for (let k = 0; k < 40; k++) {
      for (let n = pick(6); n > 0; n--) data[pick(total)][1 + pick(6)] = pick(10);
      const most = Math.max(0, total * LIGHT.rowHeight - 200);
      if (rnd() < 0.6) top = Math.max(0, Math.min(most, top + pick(161) - 80));
      if (rnd() < 0.1) top = pick(most + 1);
      if (rnd() < 0.15) left = pick(150);
      if (rnd() < 0.05) { columns.at(1 + pick(6)).width = 60 + pick(60); columns.layout(W); }
      const anew = rnd() < 0.05;
      if (anew) { const c = columns.at(1 + pick(6)); c.side = ([null, 'left', 'right'] as const)[pick(3)]; c.end = !c.end; columns.layout(W); }
      now += 100;
      // now and then the values come later than the scrolling
      if (rnd() < 0.8) late = frame(Math.max(0, Math.floor(top / LIGHT.rowHeight) - pick(4)), 12);
      const scene: Scene = { frame: late, top, spot: columns.spot(left, W), height: H, scale: 1, now };
      yield { run, step: k, columns, line, grip: run % 2 === 0, scene, anew };
    }
  }
}

const shape = (name: string, more: Partial<Shape>): Shape => ({ name, title: name, kind: 'number', width: 80, min: 20, flex: 0, side: null, hidden: false, end: true, under: [], format: String, ...more });
/** One column at the left, one at the right, and others between them that scroll. */
function makeColumns(run: number): Columns {
  const columns = new Columns();
  columns.add(MARKS, shape('marks', { side: 'left', width: 34, fixed: true, away: run % 4 > 1 }));
  columns.add(GROUP, shape('group', { kind: 'text', end: false, width: 90, side: run % 2 ? 'left' : null, away: run % 3 > 0 }));
  columns.add(0, shape('Name', { kind: 'text', end: false, width: 90, side: 'left' }));
  for (let i = 0; i < 6; i++) columns.add(i + 1, shape(`C${i}`, {
    end: i % 2 === 0, side: i === 5 && run % 2 ? 'right' : null, wrap: i === 3, flash: i === 2 && run % 5 === 0, format: (v) => (i === 3 ? `${v} and more than fits` : String(v)),
    color: i === 1 ? (v) => (v > 5 ? 'red' : undefined) : undefined, back: i === 0 ? (v) => (v > 7 ? 'gold' : undefined) : undefined, kind: i === 4 ? 'bool' : 'number', box: i === 4,
  }));
  columns.layout(W);
  return columns;
}
