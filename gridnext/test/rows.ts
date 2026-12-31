/** The page of test/rows.mjs: scrolls and changes rows of elements, which have to look like ones made afresh each time, and show what is in the frame. */
import { isDetail } from '../../src/engine';
import { STUB } from '../src/core';
import { valueOf } from '../src/paint';
import { Rows } from '../src/rows';
import { addStyles, applyTheme } from '../src/theme';
import { GROUP, LIGHT, MARKS, scenes, W, type Step } from './scenes';

const host = (left: number) => { const el = document.createElement('div'); el.className = 'gridnext'; el.style.cssText = `position:absolute;left:${left}px;top:0;width:${W}px;height:200px`; applyTheme(el, LIGHT); document.body.append(el); addStyles(el); return el; };
const one = host(0), two = host(W + 20);

/** Some columns that the page fills, in two of three runs. An element has to stay with its column, as a page only changes what it once made. */
let strayed = '';
const filled = (run: number) => new Map(run % 3 === 1 ? [] : [2, 4, 6].map((c) => [c, (el: HTMLElement, v: any, key: string) => {
  const b = el.querySelector('b') ?? el.appendChild(document.createElement('b'));
  if ((b.dataset.of ??= String(c)) !== String(c)) strayed = `what column ${b.dataset.of} made went to column ${c}`;
  b.textContent = `${key} ${v}`;
}]));

/** All that can be seen, from the top left. */
function seen(rows: Rows): string[] {
  const all: string[] = [], box = rows.el.getBoundingClientRect();
  for (const lane of rows.el.children) {
    const { left, right } = lane.getBoundingClientRect();
    if (right <= left) continue;
    for (const el of lane.querySelectorAll<HTMLElement>('.gn-line,.gn-value,.gn-edge,.gn-cell')) {
      const r = el.getBoundingClientRect(), css = getComputedStyle(el), text = !el.matches('.gn-value') ? '' : [...el.querySelectorAll<HTMLElement>('.gn-box')].map((b) => (b.hidden ? '' : b.className)).join() + el.textContent, back = css.backgroundColor;
      if (r.width === 0 || r.height === 0 || r.right <= left || r.left >= right || r.bottom <= box.top || r.top >= box.bottom) continue;
      if (el.matches('.gn-value') && text === '' && back === 'rgba(0, 0, 0, 0)' && !el.matches('.gn-waits')) continue;
      all.push([Math.round((r.x - box.x) * 100) / 100, Math.round((r.y - box.y) * 100) / 100, r.width, r.height, el.className, text, back, css.color, css.borderBottomColor, css.paddingInlineStart, el.dataset.column ?? el.dataset.key ?? '', el.getAttribute('aria-rowindex') ?? el.getAttribute('aria-colindex')].join(' '));
    }
  }
  return all.sort();
}
/** What the frame has, and is not shown. */
function missing({ run, scene: { frame, top, spot, height }, columns }: Step, rows: Rows): string | null {
  if (!frame) return null;
  for (let line = Math.floor(top / LIGHT.rowHeight); line < Math.ceil((top + height) / LIGHT.rowHeight); line++) {
    const i = line - frame.first;
    if (i < 0 || i >= frame.lines.length || isDetail(frame.lines[i]) || frame.lines[i] >= STUB) continue;
    for (const c of columns.inView(spot)) {
      if (c === GROUP || c === MARKS || columns.at(c).box || (columns.at(c).side === null && spot.right <= spot.left)) continue;
      const v = valueOf(frame, i, c, frame.columns.indexOf(c), false), want = filled(run).has(c) && !frame.groups[i] ? `${frame.keys[i]} ${v}` : v === null ? '' : columns.at(c).format(v), got = rows.cell(c, frame.keys[i]!)?.textContent ?? '';
      if (got !== want) return `line ${line}, column ${c}: "${got}", not "${want}"`;
    }
  }
  return null;
}
Object.assign(globalThis, { ready: true, check(from: number, runs: number) {
  let steps = 0, cells = 0, all = 0, made = 0, rows!: Rows;
  for (const step of scenes(runs, from)) {
    const { columns, line, grip, scene, anew } = step;
    if (step.step === 0) { rows = new Rows(LIGHT, columns, GROUP, MARKS, grip); rows.line = line; rows.fills = filled(step.run); one.replaceChildren(rows.el); }
    if (anew) rows.forget();
    if (step.step % 13 === 12) rows.refill();
    rows.draw(scene);
    const other = new Rows(LIGHT, columns, GROUP, MARKS, grip);
    other.line = line;
    other.fills = filled(step.run);
    for (const [id, l] of (rows as any).lit) (other as any).lit.set(id, l);
    two.replaceChildren(other.el);
    other.draw(scene);
    cells += rows.cells;
    all += other.cells;
    const a = seen(rows), b = seen(other), bad = a.findIndex((x, i) => x !== b[i]), gone = missing(step, rows), at = `seed ${from}, run ${step.run}, step ${step.step}`;
    if (bad >= 0 || a.length !== b.length) { const k = bad < 0 ? a.length : bad; return { failed: `${at}: there is "${a[k]}", not "${b[k]}"` }; }
    if (strayed) return { failed: `${at}: ${strayed}` };
    if (gone) return { failed: `${at}: ${gone}` };
    if (rows.blank !== other.blank) return { failed: `${at}: ${rows.blank} blank lines, not ${other.blank}` };
    made = Math.max(made, one.querySelectorAll('.gn-line').length);
    steps++;
  }
  return { steps, share: cells / all, made };
} });
