/** Scrolls and changes a grid on a make-believe canvas, which has to look like one drawn afresh each time. SEED=n tries others. */
import { LIGHT, Painter, type PaintColumn, type Scene } from '../src/paint';
import type { Frame } from '../src/core';

let seed = Number(process.env.SEED ?? 1) * 104729;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296), pick = (n: number) => Math.floor(rnd() * n);
const W = 420, H = 34 + 200;

/** Knows which color each pixel in some columns of pixels has, and which texts are on it, each by a few of its pixels. */
class Fake {
  font = ''; fillStyle = ''; textAlign = 'left'; textBaseline = ''; canvas = this;
  private box = [0, 0, W, H]; private next = [0, 0, 0, 0]; private kept: number[][] = [];
  px: string[] = Array(W * H).fill('');
  texts = 0;
  setTransform() {} beginPath() {}
  save() { this.kept.push(this.box); } restore() { this.box = this.kept.pop()!; }
  rect(x: number, y: number, w: number, h: number) { this.next = [x, y, x + w, y + h]; }
  clip() { const [a, b, c, d] = this.box, n = this.next; this.box = [Math.max(a, n[0]), Math.max(b, n[1]), Math.min(c, n[2]), Math.min(d, n[3])]; }
  private each(x0: number, y0: number, x1: number, y1: number, put: (i: number, x: number, y: number) => void) {
    const [a, b, c, d] = this.box;
    for (let y = Math.max(b, y0); y < Math.min(d, y1); y++) for (let x = Math.max(a, x0); x < Math.min(c, x1); x++) put(y * W + x, x, y);
  }
  fillRect(x: number, y: number, w: number, h: number) { this.each(x, y, x + w, y + h, (i) => { this.px[i] = this.fillStyle; }); }
  measureText(t: string) { return { width: t.length * 7 }; }
  // a text is a block of pixels that each know which part of it they are
  fillText(t: string, x: number, y: number) { this.texts++; const w = t.length * 7, x0 = this.textAlign === 'right' ? x - w : x; this.each(x0, y - 6, x0 + w, y + 6, (i, px, py) => { this.px[i] = `${this.fillStyle}${t}${px - x0},${py - y}`; }); }
  drawImage(from: Fake, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number) { const old = from.px.slice(); this.each(dx, dy, dx + sw, dy + sh, (i, x, y) => { this.px[i] = old[(y - dy + sy) * W + (x - dx + sx)]; }); }
}

const columns: PaintColumn[] = [
  { title: 'Name', width: 90, pinned: true, right: false, format: String },
  ...Array.from({ length: 6 }, (_, i): PaintColumn => ({ title: `C${i}`, width: 80, pinned: false, right: i % 2 === 0, format: (v) => (i === 3 ? `${v} and more than fits` : String(v)), color: i === 1 ? (v) => (v > 5 ? 'red' : undefined) : undefined })),
];
const names = columns.map((c) => c.title);
let steps = 0, cells = 0, all = 0;
for (let run = 0; run < 25; run++) {
  const total = 5 + pick(120), data = Array.from({ length: total }, (_, r) => Array.from({ length: 7 }, (_, c) => (c === 0 ? `R${r}` : pick(10))) as any[]);
  const isGroup = (line: number) => run % 3 === 0 && line % 7 === 0;
  const frame = (first: number, count: number): Frame => {
    const n = Math.max(0, Math.min(count, total - first)), some = [0, 1, 2, 3, 4, 5, 6], numbers = new Float64Array(n * 7).fill(NaN);
    const f: Frame = { first, total, columns: some, lines: Int32Array.from({ length: n }, (_, i) => first + i), keys: [], chosen: -1, numbers, texts: { 0: [] }, groups: {} };
    for (let i = 0; i < n; i++) {
      const line = first + i;
      if (isGroup(line)) f.groups[i] = { key: `G${data[line][1]}`, level: line % 2, size: data[line][2], open: data[line][3] > 5 };
      f.texts[0][i] = isGroup(line) ? null : data[line][0];
      for (let c = 1; c < 7; c++) if (data[line][c] !== 9) numbers[i * 7 + c] = data[line][c];
    }
    return f;
  };
  const pen = new Fake(), painter = new Painter(pen as any, LIGHT, columns);
  let top = 0, left = 0, sort: string[] = [], late = frame(0, 30);
  for (let k = 0; k < 40; k++) {
    for (let n = pick(6); n > 0; n--) data[pick(total)][1 + pick(6)] = pick(10);
    const most = Math.max(0, total * LIGHT.rowHeight - 200);
    if (rnd() < 0.6) top = Math.max(0, Math.min(most, top + pick(161) - 80));
    if (rnd() < 0.1) top = pick(most + 1);
    if (rnd() < 0.15) left = pick(150);
    if (rnd() < 0.1) sort = [[], ['C1'], ['-C2']][pick(3)];
    // now and then the values come later than the scrolling
    if (rnd() < 0.8) late = frame(Math.max(0, Math.floor(top / LIGHT.rowHeight) - pick(4)), 12);
    const scene: Scene = { frame: late, top, left, width: W, height: H, scale: 1, sort, names };
    painter.draw(scene);
    const fresh = new Fake(), other = new Painter(fresh as any, LIGHT, columns);
    other.draw(scene);
    cells += painter.cells;
    all += other.cells;
    const bad = pen.px.findIndex((p, i) => p !== fresh.px[i]);
    // below the last line nothing has been drawn, or what a shift left there
    if (bad >= 0) { console.log(`FAILED run ${run} step ${k}: at ${bad % W},${Math.floor(bad / W)} there is "${pen.px[bad]}", not "${fresh.px[bad]}"`, { top, left, total }); process.exit(1); }
    steps++;
  }
}
console.log(`gridnext paint: ${steps} drawings ok, with ${Math.round((cells / all) * 100)}% of the cells drawn`);
