/** Scrolls and changes a grid on a make-believe canvas, which has to look like one drawn afresh each time. SEED=n tries others. */
import { Painter } from '../src/paint';
import { GROUP, H, LIGHT, MARKS, scenes, W } from './scenes';

/** Knows which color each pixel in some columns of pixels has, and which texts are on it, each by a few of its pixels. */
class Fake {
  font = ''; globalAlpha = 1; fillStyle = ''; textAlign = 'left'; textBaseline = ''; canvas = this;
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
  fillRect(x: number, y: number, w: number, h: number) { this.each(x, y, x + w, y + h, (i) => { this.px[i] = this.globalAlpha === 1 ? this.fillStyle : `${this.px[i]}+${this.globalAlpha}${this.fillStyle}`; }); }
  measureText(t: string) { return { width: t.length * 7 }; }
  // a text is a block of pixels that each know which part of it they are
  fillText(t: string, x: number, y: number) { this.texts++; const w = t.length * 7, x0 = this.textAlign === 'right' ? x - w : x; this.each(x0, y - 6, x0 + w, y + 6, (i, px, py) => { this.px[i] = `${this.fillStyle}${t}${px - x0},${py - y}`; }); }
  drawImage(from: Fake, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number) { const old = from.px.slice(); this.each(dx, dy, dx + sw, dy + sh, (i, x, y) => { this.px[i] = old[(y - dy + sy) * W + (x - dx + sx)]; }); }
}

let steps = 0, cells = 0, all = 0;
let pen = new Fake(), painter!: Painter;
for (const { run, step, columns, line, grip, scene, anew } of scenes(25, Number(process.env.SEED ?? 1))) {
  if (step === 0) { pen = new Fake(); painter = new Painter(pen as any, LIGHT, columns, GROUP, MARKS, grip); painter.line = line; }
  if (anew) painter.forget();
  painter.draw(scene);
  const fresh = new Fake(), other = new Painter(fresh as any, LIGHT, columns, GROUP, MARKS, grip);
  other.line = line;
  // what fades is known only to the one that saw the change
  for (const [id, l] of (painter as any).lit) (other as any).lit.set(id, l);
  other.draw(scene);
  cells += painter.cells;
  all += other.cells;
  const bad = pen.px.findIndex((p, i) => p !== fresh.px[i]);
  if (bad >= 0) { console.log(`FAILED run ${run} step ${step}: at ${bad % W},${Math.floor(bad / W)} there is "${pen.px[bad]}", not "${fresh.px[bad]}"`, scene); process.exit(1); }
  steps++;
}
console.log(`gridnext paint: ${steps} drawings ok, with ${Math.round((cells / all) * 100)}% of the cells drawn`);
