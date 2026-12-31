/**
 * Shows a frame as elements. There are only as many rows as fit, and those that leave at one end come back at the other.
 * Scrolling moves all of them with one style, and only cells that have something else to show are touched.
 */
import { isDetail } from '../../src/engine';
import type { Columns, Side, Spot } from './columns';
import { STUB, type Frame, type GroupLine } from './core';
import { make, type Fill } from './layer';
import { Body, STEPS, type Scene } from './paint';
import type { Theme } from './theme';

interface Value { el: HTMLElement; /** What changes in it: its text, or the box of a mark. */ text: Text | null; sign: Text | null; box: HTMLElement | null; mode: string; lane: number; column: number; x: number; width: number; back: string; color: string;
  /** What the page fills in it. As a page may only change what it once made there, it is always of the same column. */
  own: { el: HTMLElement; column: number; key: string | null; value: any } | null }
/** How deep a line is among the groups, from 1 on, or nothing without groups. */
function levelOf(frame: Frame, i: number, group: GroupLine | null): number | '' {
  if (group) return group.level + 1;
  if (frame.parents === null) return '';
  const p = frame.parents[i];
  if (p < 0) return 1;
  const over = p >= frame.first ? frame.groups[p - frame.first] : frame.outer.find((o) => o.at === p)?.group;
  return over ? over.level + 2 : '';
}

interface Row {
  /** Has everything in it looked at again. */
  stale: boolean;
  /** Which row of the data or which group it shows, as frames number them. */
  id: number;
  line: number; key: string | null; kind: string; look: string; y: number;
  /** What screen readers are told of it: where it is, how deep, whether it is open and whether it is selected. */
  told: string;
  /** One for the part that scrolls sideways, and one for each side. */
  els: (HTMLElement | null)[];
  values: any[]; levels: number[];
  /** By number of the column. */
  cells: (Value | undefined)[];
  /** Of columns that are not in view any more. */
  spare: Value[];
}

const laneOf = (side: Side): number => (side === null ? 0 : side === 'left' ? 1 : 2);
const holds = (row: Row, busy: Element | null): boolean => busy !== null && row.els.some((el) => el?.contains(busy));
/** How far lines may be from where the counting starts, as positions get less exact far out. */
const FAR = 1_000_000;

export class Rows extends Body {
  readonly el = make('gn-body');
  private readonly lanes = [make('gn-lane'), make('gn-lane'), make('gn-lane')];
  private readonly runs = this.lanes.map(() => make('gn-run'));
  private readonly edges = [null, make('gn-edge'), make('gn-edge')];
  private readonly rows = new Map<number, Row>();
  private readonly pool: Row[] = [];
  /** A row that is out of view while someone is busy in one of its cells. Its elements stay as they are, or that would end. */
  private parked: Row | null = null;
  /** Columns out of view of which a row still has a cell, for the same reason. */
  private readonly late = new Set<number>();
  /** Has the page fill the cells of some columns. */
  fills: ReadonlyMap<number, Fill> = new Map();
  private shown: number[] = [];
  private places = '';
  private base = 0;

  constructor(theme: Theme, columns: Columns, group: number, marks: number, grip = false) {
    super(theme, columns, group, marks, grip);
    this.lanes.forEach((lane, i) => { lane.append(this.runs[i]); if (this.edges[i]) lane.append(this.edges[i]); });
    this.el.append(...this.lanes);
    this.forget();
  }
  forget(theme = this.theme): void {
    const high = Math.round((Number(/([\d.]+)px/.exec(theme.font)?.[1]) || 13) * 1.35);
    this.theme = theme;
    // those that wait to be used again as well
    for (const row of this.all()) { row.stale = true; for (const cell of row.spare) cell.column = -1; }
    this.el.style.setProperty('--gn-high', `${high}px`);
    this.el.style.setProperty('--gn-most', String(Math.max(1, Math.floor((theme.rowHeight - 4) / high))));
  }

  private *all(): Iterable<Row> { yield* this.rows.values(); yield* this.pool; if (this.parked) yield this.parked; }
  /** Has the page fill its cells again, whatever they show. */
  refill(): void { for (const row of this.all()) { row.stale = true; for (const list of [row.cells, row.spare]) for (const cell of list) if (cell?.own) cell.own.key = null; } }
  /** What the page filled in a cell, while that is on screen. */
  own(column: number, key: string): HTMLElement | undefined { for (const r of this.rows.values()) if (r.key === key) return r.cells[column]?.own?.el; return undefined; }
  /** Where the focus is, if that is in here. */
  private busy(): Element | null { const at = this.fills.size > 0 ? (this.el.getRootNode() as Document | ShadowRoot).activeElement : null; return at && this.el.contains(at) ? at : null; }

  /** The element of a cell, while it is on screen. */
  cell(column: number, key: string): HTMLElement | undefined { for (const r of this.rows.values()) if (r.key === key) return r.cells[column]?.el; return undefined; }

  private style(el: HTMLElement, what: 'left' | 'width' | 'height' | 'transform', v: string): void { if (el.style[what] !== v) el.style[what] = v; }

  /** Where the parts are, which columns are in them, and how wide these are. */
  private arrange(spot: Spot, height: number, bottom: number, busy: Element | null): void {
    const { columns } = this, sides = [[spot.left, spot.right], [0, spot.left], [spot.right, spot.width]], { wide } = columns, widths = [wide.centre, wide.left, wide.right];
    this.style(this.el, 'width', `${spot.width}px`);
    this.style(this.el, 'height', `${height}px`);
    sides.forEach(([a, b], i) => {
      const w = Math.max(0, b - a), edge = this.edges[i];
      this.style(this.lanes[i], 'left', `${a}px`);
      this.style(this.lanes[i], 'width', `${w}px`);
      this.style(this.runs[i], 'width', `${Math.max(widths[i], w)}px`);
      if (edge) { edge.hidden = w === 0 || w >= spot.width; this.style(edge, 'height', `${Math.max(0, Math.min(height, bottom))}px`); }
    });
    // with no room between the sides, nothing is in view there
    const shown = columns.inView(spot).filter((c) => columns.at(c).side !== null || spot.right > spot.left), places = shown.map((c) => `${c}:${this.x(c, spot)}:${columns.at(c).width}`).join();
    if (places === this.places) return;
    this.places = places;
    const now = new Set(shown), gone = [...new Set([...this.shown, ...this.late])].filter((c) => !now.has(c));
    this.shown = shown;
    this.late.clear();
    for (const row of this.all()) {
      for (const c of gone) {
        const cell = row.cells[c];
        delete row.values[c];
        delete row.levels[c];
        if (busy && cell?.el.contains(busy) && columns.shown.includes(c)) { this.late.add(c); this.put(cell, c, spot); continue; }
        if (cell) { delete row.cells[c]; row.spare.push(cell); if (row.stale) cell.column = -1; }
      }
      for (const c of shown) { const cell = row.cells[c]; if (cell) this.put(cell, c, spot); }
    }
  }
  /** From the start of its part. */
  private x(c: number, spot: Spot): number { const { side } = this.columns.at(c), x = spot.x[c]; return side === null ? x - spot.left + spot.left0 : side === 'left' ? x : x - spot.right; }
  private put(cell: Value, c: number, spot: Spot): void {
    const x = this.x(c, spot), { width } = this.columns.at(c);
    if (cell.x !== x) cell.el.style.marginLeft = `${cell.x = x}px`;
    if (cell.width !== width) cell.el.style.width = `${cell.width = width}px`;
  }

  draw({ frame, top, spot, height, now }: Scene): void {
    const { columns, theme, rows, pool } = this, { rowHeight } = theme, busy = this.busy();
    this.cells = this.blank = 0;
    if (this.parked && !holds(this.parked, busy)) { pool.push(this.parked); this.parked = null; }
    this.arrange(spot, height, (frame?.total ?? 0) * rowHeight - top, busy);
    if (Math.abs(top - this.base) > FAR) { this.base = Math.floor(top / rowHeight) * rowHeight; for (const r of rows.values()) this.move(r); }
    this.runs.forEach((run, i) => this.style(run, 'transform', `translate(${i === 0 ? -spot.left0 : 0}px,${this.base - top}px)`));

    const from = Math.floor(top / rowHeight), end = Math.ceil((top + height) / rowHeight), to = height > 0 ? from + Math.ceil(height / rowHeight) + 1 : from;
    const there = (line: number) => frame !== null && line >= from && line < to && line >= frame.first && line < frame.first + frame.lines.length;
    if (frame === null) { for (const row of rows.values()) pool.push(row); rows.clear(); } else {
      this.fade(now);
      const slot = new Map(frame.columns.map((c, k) => [c, k])), { shown } = this, before = new Map<string, any[]>();
      const flashing = shown.some((c) => columns.at(c).flash);
      // the lists of values are not changed below, but others take their place
      if (flashing) for (const r of rows.values()) if (r.key !== null) before.set(r.key, r.values);
      this.follow(frame, Math.max(from, frame.first), Math.min(to, frame.first + frame.lines.length), busy);
      for (let line = from; line < to; line++) {
        if (!there(line)) { if (line < end && line < frame.total) this.blank++; continue; }
        this.line1(frame, line, slot, before, spot, now);
      }
    }
    for (const r of pool) if (r.line >= 0) { r.line = -1; r.key = null; for (const el of r.els) if (el) { el.hidden = true; delete el.dataset.key; } }
  }

  /** Has elements go where their row went, so that only their place changes. The others are free for lines that have none. */
  private follow(frame: Frame, from: number, to: number, busy: Element | null): void {
    const { rows, pool } = this;
    // the number of a row that is gone may go to another one, which must not get what someone types here
    const other = (row: Row, line: number) => busy !== null && row.key !== frame.keys[line - frame.first] && holds(row, busy);
    let same = this.parked === null;
    for (const [line, row] of rows) if (line < from || line >= to || frame.lines[line - frame.first] !== row.id || other(row, line)) { same = false; break; }
    if (same) return;
    const at = new Map<number, Row>(), rest = new Set(rows.values());
    if (this.parked) rest.add(this.parked);
    for (const row of [...rest].reverse()) at.set(row.id, row);
    this.parked = null;
    rows.clear();
    for (let line = from; line < to; line++) {
      const row = at.get(frame.lines[line - frame.first]);
      // the lines of a row's details all have the same number
      if (row !== undefined && !other(row, line) && rest.delete(row)) rows.set(line, row);
    }
    for (const row of rest) if (holds(row, busy)) { this.parked = row; row.y = NaN; for (const el of row.els) if (el) el.style.transform = 'translate(-9999px,0)'; } else pool.push(row);
  }

  private move(row: Row): void { const y = row.line * this.theme.rowHeight - this.base; if (row.y === y) return; row.y = y; for (const el of row.els) if (el) el.style.transform = `translateY(${y}px)`; }

  private line1(frame: Frame, line: number, slot: Map<number, number>, before: Map<string, any[]>, spot: Spot, now: number): void {
    const { columns, theme } = this, i = line - frame.first, detail = isDetail(frame.lines[i]), key = detail ? null : frame.keys[i], group = frame.groups[i] ?? null, waits = !detail && frame.lines[i] >= STUB;
    let row = this.rows.get(line);
    if (row === undefined) {
      row = this.pool.pop() ?? { stale: true, id: NaN, line, key: null, kind: '', look: '', y: NaN, told: '', els: [null, null, null], values: [], levels: [], cells: [], spare: [] };
      if (row.line < 0) for (const el of row.els) if (el) el.hidden = false;
      this.rows.set(line, row);
    }
    row.line = line;
    row.id = frame.lines[i];
    const { back, color } = detail ? { back: theme.back, color: '' } : this.lookOf(frame, i, line), under = !detail || i + 1 >= frame.lines.length || frame.lines[i + 1] !== frame.lines[i];
    const look = `${back}|${color}|${under}`, kind = detail ? 'detail' : waits ? 'waits' : group ? (group.leaf ? 'leaf' : 'group') : 'row', other = row.stale || row.kind !== kind, rowKey = key !== row.key;
    let made = false;
    for (let n = 0; n < 3; n++) if (row.els[n] === null && (n === 0 ? spot.right > spot.left : n === 1 ? spot.left > 0 : spot.right < spot.width)) {
      const el = row.els[n] = make('gn-line');
      el.setAttribute('role', 'row');
      this.runs[n].append(el);
      row.y = NaN;
      made = true;
    }
    this.move(row);
    if (made || look !== row.look) { row.look = look; for (const el of row.els) if (el) { el.style.backgroundColor = back; el.style.color = color; el.classList.toggle('gn-open', !under); } }
    if (made || other) for (const el of row.els) el?.classList.toggle('gn-group', kind === 'group');
    const told = `${this.place(line)}|${levelOf(frame, i, group)}|${group && !group.leaf && !group.foot ? group.open : ''}|${frame.picked ? frame.picked[i] === 1 : ''}`;
    if (made || told !== row.told) {
      row.told = told;
      const says = told.split('|');
      for (const el of row.els) if (el) ['aria-rowindex', 'aria-level', 'aria-expanded', 'aria-selected'].forEach((name, n) => { if (says[n] === '') el.removeAttribute(name); else el.setAttribute(name, says[n]); });
    }
    if (made || rowKey) for (const el of row.els) if (el) { if (key === null) delete el.dataset.key; else el.dataset.key = key; }
    row.key = key;
    row.kind = kind;

    const was = key === null ? undefined : before.get(key), old = row.values, values: any[] = [];
    for (const c of this.shown) {
      const v = detail ? null : waits && c !== this.marks ? undefined : this.shows(frame, i, c, slot.get(c), group, key);
      values[c] = v;
      if (was !== undefined && columns.at(c).flash) this.changed(c, key!, v, was[c], now);
      const level = detail ? 0 : this.level(c, key, now), cell = row.cells[c];
      // an element is only made when there is something to show in it, or for the page to decide that
      if (cell === undefined ? v == null && level === 0 && !waits && !(v === null && this.fills.has(c)) : !other && !(rowKey && cell.own) && Object.is(v, old[c]) && level === (row.levels[c] ?? 0)) continue;
      row.levels[c] = level;
      this.fill(row, c, v, level, kind, spot);
    }
    row.values = values;
    row.stale = false;
    for (const { el } of row.spare) if (!el.hidden) el.hidden = true;
  }

  private take(row: Row, c: number, lane: number, own: boolean): Value {
    const at = row.spare.findIndex((x) => x.lane === lane && (own ? x.own?.column === c : x.own === null));
    let cell: Value;
    if (at >= 0) cell = row.spare.splice(at, 1)[0];
    else {
      const el = make('gn-value');
      el.setAttribute('role', 'gridcell');
      row.els[lane]!.append(el);
      cell = { el, text: null, sign: null, box: null, mode: '', lane, column: -1, x: NaN, width: NaN, back: '', color: '', own: null };
      if (own) { cell.own = { el: make('gn-cell'), column: c, key: null, value: undefined }; el.append(cell.own.el); el.className = cell.mode = 'gn-value gn-own'; }
    }
    if (cell.column !== c) { cell.column = c; this.name(cell.el, c); }
    return (row.cells[c] = cell);
  }
  private name(el: HTMLElement, c: number): void { el.dataset.column = this.columns.at(c).name; el.setAttribute('aria-colindex', String(this.columns.shown.indexOf(c) + 1)); }
  /** Has a cell show a value. */
  private fill(row: Row, c: number, v: any, level: number, kind: string, spot: Spot): void {
    const { theme } = this, column = this.columns.at(c), lane = laneOf(column.side), there = v !== undefined && v !== null, single = kind !== 'group', own = c !== this.group && c !== this.marks;
    const page = v !== undefined && !this.flat && row.key !== null && (kind === 'row' || kind === 'leaf') ? this.fills.get(c) : undefined;
    let cell = row.cells[c];
    if (cell && (cell.lane !== lane || (cell.own !== null) !== (page !== undefined))) { row.spare.push(cell); cell.column = -1; cell = undefined; }
    if (!cell) { cell = this.take(row, c, lane, page !== undefined); cell.el.hidden = false; }
    this.put(cell, c, spot);
    if (row.stale) this.name(cell.el, c);
    this.cells++;

    const counted = column.count && !single && typeof v === 'number';
    const mode = kind === 'waits' && c !== this.marks ? 'waits' : !there ? 'text' : !own ? (c === this.marks ? 'marks' : 'group') : column.box && typeof v === 'boolean' ? 'tick' : column.wrap && !counted ? 'wrap' : 'text';
    const css = `gn-value${mode === 'text' && column.end ? ' gn-end' : mode === 'text' ? '' : ` gn-${mode}`}`;
    if (!cell.own && cell.mode !== css) { this.shape(cell, mode); cell.el.className = cell.mode = css; }

    const plain = own && there && kind !== 'group' && kind !== 'leaf' ? column.back?.(v) : undefined, lit = level > 0 ? this.lit.get(`${c}|${row.key}`) : undefined;
    const back = lit ? `color-mix(in srgb,${lit.color} ${Math.round((level / STEPS) * 100)}%,${plain ?? 'transparent'})` : plain ?? '', color = own && there && single ? column.color?.(v) ?? '' : '';
    if (cell.back !== back) cell.el.style.backgroundColor = cell.back = back;
    if (cell.color !== color) cell.el.style.color = cell.color = color;

    if (cell.own) {
      const { own } = cell, { key } = row;
      own.el.classList.toggle('gn-end', column.end);
      if (own.key === key && Object.is(own.value, v)) return;
      own.key = key;
      own.value = v;
      page!(own.el, v, key!);
      return;
    }
    if (mode === 'marks' || mode === 'tick') {
      const box = cell.box!, n = Number(v);
      box.className = `gn-box${n === 1 ? ' gn-yes' : n === 2 ? ' gn-half' : ''}`;
      box.hidden = n < 0;
      return;
    }
    if (mode === 'waits') return;
    let text = '';
    if (mode === 'group') {
      const [deep, sign, ...rest] = String(v).split('|');
      cell.el.style.paddingInlineStart = `${theme.padding + Number(deep) * 16}px`;
      if (cell.sign!.nodeValue !== sign) cell.sign!.nodeValue = sign;
      text = rest.join('|');
    } else if (there) text = counted ? v.toLocaleString('en') : column.format(v);
    if (cell.text!.nodeValue !== text) cell.text!.nodeValue = text;
  }
  /** Makes what is in a cell of some kind. */
  private shape(cell: Value, mode: string): void {
    const { el } = cell;
    cell.text = cell.sign = cell.box = null;
    el.style.paddingInlineStart = '';
    if (mode === 'waits') { el.replaceChildren(); return; }
    if (mode === 'marks' || mode === 'tick') {
      cell.box = make('gn-box', 'i');
      if (mode === 'marks' && this.grip) { const grip = make('gn-grip', 'i'); grip.textContent = '⠿'; el.replaceChildren(grip, cell.box); } else el.replaceChildren(cell.box);
      return;
    }
    cell.text = document.createTextNode('');
    if (mode === 'text') { el.replaceChildren(cell.text); return; }
    const inner = make(mode === 'group' ? 'gn-sign' : 'gn-lines', 'span');
    if (mode === 'group') { cell.sign = document.createTextNode(''); inner.append(cell.sign); el.replaceChildren(inner, cell.text); } else { inner.append(cell.text); el.replaceChildren(inner); }
  }
}
