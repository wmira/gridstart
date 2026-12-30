/** Copying, pasting, filling and undoing. */
import type { Change, Desk } from './hand';
import { toValue } from './hand';
import type { Block } from './layer';

/** Rows of cells as spreadsheets have them: tabs and line ends between, with quotes around what has these in it. */
export function toTable(rows: string[][], by = '\t'): string {
  return rows.map((r) => r.map((t) => (/["\n\r]/.test(t) || t.includes(by) ? `"${t.replaceAll('"', '""')}"` : t)).join(by)).join('\r\n');
}
export function fromTable(text: string, by = '\t'): string[][] {
  const rows: string[][] = [[]];
  let i = 0;
  for (;;) {
    let cell = '';
    if (text[i] === '"') {
      for (i++; i < text.length; i++) { if (text[i] !== '"') cell += text[i]; else if (text[i + 1] === '"') { cell += '"'; i++; } else { i++; break; } }
      // something behind the quote belongs to the cell as well
      while (i < text.length && text[i] !== by && text[i] !== '\n' && text[i] !== '\r') cell += text[i++];
    } else while (i < text.length && text[i] !== by && text[i] !== '\n' && text[i] !== '\r') cell += text[i++];
    rows[rows.length - 1].push(cell);
    if (i >= text.length) break;
    if (text[i] === by) { i++; continue; }
    if (text[i] === '\r' && text[i + 1] === '\n') i++;
    i++;
    // a line end behind the last row starts no other one
    if (i >= text.length) break;
    rows.push([]);
  }
  return rows;
}
/** Goes on with some values: numbers along the straight line that fits them best, a single one and texts by repeating them. */
export function goOn(values: any[], n: number, step = false): any[] {
  if (values.length === 1 && step && typeof values[0] === 'number') return Array.from({ length: n }, (_, i) => values[0] + i + 1);
  if (values.length < 2 || !values.every((v) => typeof v === 'number')) return Array.from({ length: n }, (_, i) => values[i % values.length]);
  const m = values.length, mx = (m - 1) / 2, my = values.reduce((s, v) => s + v, 0) / m;
  let up = 0, down = 0;
  values.forEach((v, x) => { up += (x - mx) * (v - my); down += (x - mx) ** 2; });
  const digits = Math.min(12, Math.max(...values.map((v) => (/\.(\d+)$/.exec(String(v))?.[1] ?? '').length)));
  return Array.from({ length: n }, (_, i) => Number((my + (m + i - mx) * (up / down)).toFixed(digits)));
}

export class Clip {
  private done: Change[][] = [];
  private undone: Change[][] = [];
  constructor(private readonly d: () => Desk, private readonly ranges: () => { columns: number[]; block: Block | null; marks: [number, number] }[], private readonly most: number) {}

  /** Keeps changes to be undone. */
  keep(changes: Change[]): void { if (changes.length === 0 || this.most === 0) return; this.done.push(changes); if (this.done.length > this.most) this.done.shift(); this.undone = []; }
  /** Undoes the last change, or does the last one again that was undone. */
  undo(again = false): boolean {
    const [from, to] = again ? [this.undone, this.done] : [this.done, this.undone], last = from.pop();
    if (!last) return false;
    to.push(last);
    this.d().write(last.map((c) => (again ? c : { ...c, value: c.old, old: c.value })).map((c) => Object.assign(c, { undoing: true })));
    return true;
  }
  forget(): void { this.done = []; this.undone = []; }

  /** Copies the ranges as text, one below the other. */
  async copy(titles = false, cut = false): Promise<string> {
    const d = this.d(), list = this.ranges();
    if (list.length === 0) return '';
    const text = this.text(titles);
    // a promise, as the clipboard only opens right after a key or a click
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then((t) => new Blob([t], { type: 'text/plain' })) })]); } catch {
      const t = await text, old = (e: ClipboardEvent) => { e.clipboardData?.setData('text/plain', t); e.preventDefault(); e.stopImmediatePropagation(); };
      window.addEventListener('copy', old, true);
      document.execCommand('copy');
      window.removeEventListener('copy', old, true);
    }
    if (cut) await this.empty();
    d.say(cut ? 'Cut' : 'Copied');
    return text;
  }
  /** What copying would put on the clipboard. */
  async text(titles = false): Promise<string> {
    const { columns, query } = this.d(), rows: string[][] = [];
    for (const r of this.ranges()) {
      if (titles) rows.push(r.columns.map((c) => columns.at(c).title));
      const got = await query('take', { marks: r.marks }, r.columns);
      got.lines.forEach((_, i) => rows.push(r.columns.map((c, k) => { const v = got.values[k][i]; return v === null ? '' : columns.at(c).kind === 'date' ? columns.at(c).format(v) : String(v); })));
    }
    return toTable(rows);
  }
  private async change(at: number, make: (row: number, column: number, old: any) => any): Promise<Change[]> {
    const { query, rule } = this.d(), r = this.ranges()[at], out: Change[] = [];
    if (!r) return out;
    const got = await query('take', { marks: r.marks }, r.columns);
    got.keys.forEach((key, i) => { if (key !== null) r.columns.forEach((column, k) => {
      const own = rule(column);
      if (!own.editable) return;
      const old = got.values[k][i], value = make(i, k, old);
      if (value !== undefined && value === value && value !== old && !own.check?.(value, key)) out.push({ key, column, value, old });
    }); });
    return out;
  }
  /** Empties what is selected. */
  async empty(): Promise<void> { await this.put(null); }
  /** Puts one value in all that is selected. */
  async put(value: any): Promise<void> {
    const all: Change[] = [], seen = new Set<string>();
    for (let i = 0; i < this.ranges().length; i++) for (const c of await this.change(i, () => value)) { const id = `${c.column}|${c.key}`; if (!seen.has(id)) { seen.add(id); all.push(c); } }
    this.d().write(all);
  }
  /** Puts a table in from the first cell of the last range on. One that is smaller than the range is repeated. */
  async paste(text: string): Promise<void> {
    const d = this.d(), list = this.ranges(), r = list[list.length - 1], rows = fromTable(text);
    if (!r?.block || text === '') return;
    const { shown } = d.columns, high = r.block.to - r.block.from + 1, wide = r.columns.length, tall = rows.length, across = Math.max(...rows.map((x) => x.length));
    const fits = high % tall === 0 && wide % across === 0, h = fits ? high : tall, start = shown.indexOf(r.columns[0]), cols = fits ? r.columns : shown.slice(start, start + across);
    const got = await d.query('take', { from: r.block.from, to: r.block.from + h - 1 }, cols), out: Change[] = [];
    got.keys.forEach((key, i) => { if (key !== null) cols.forEach((column, k) => {
      const t = rows[i % tall]?.[k % across], rule = d.rule(column);
      if (t === undefined || !rule.editable) return;
      const value = toValue(t, rule), old = got.values[k][i];
      if (value !== undefined && value === value && value !== old && !rule.check?.(value, key)) out.push({ key, column, value, old });
    }); });
    d.write(out);
  }
  /** Copies the first row of what is selected to the others. */
  async fillDown(): Promise<void> {
    const r = this.ranges().at(-1);
    if (!r) return;
    const first = await this.d().query('take', { marks: r.marks }, r.columns);
    this.d().write(await this.change(this.ranges().length - 1, (_, k) => first.values[k][0]));
  }
  /** Goes on with what is in a block in another one next to it. */
  async fill(from: Block, to: Block, step: boolean): Promise<void> {
    const d = this.d(), { shown } = d.columns, down = from.left === to.left && from.right === to.right, back = down ? to.from < from.from : to.left < from.left, out: Change[] = [];
    const cols = (b: Block) => shown.slice(b.left, b.right + 1);
    const [old, news] = await Promise.all([d.query('take', { from: from.from, to: from.to }, cols(from)), d.query('take', { from: to.from, to: to.to }, cols(to))]);
    const along = <T>(xs: T[]) => (back ? xs.slice().reverse() : xs), n = down ? news.keys.length : cols(to).length;
    const add = (i: number, k: number, value: any) => {
      const key = news.keys[i], column = cols(to)[k], rule = d.rule(column), was = news.values[k][i];
      if (key === null || !rule.editable) return;
      const v = value === null ? null : rule.kind === 'text' ? String(value) : typeof value === 'string' ? toValue(value, rule) : value;
      if (v !== undefined && v === v && v !== was && !rule.check?.(v, key)) out.push({ key, column, value: v, old: was });
    };
    if (down) cols(to).forEach((_, k) => along(goOn(along(old.values[k].filter((__, i) => old.keys[i] !== null)), n, step)).forEach((v, i) => add(i, k, v)));
    else news.keys.forEach((_, i) => along(goOn(along(old.values.map((c) => c[i])), n, step)).forEach((v, k) => add(i, k, v)));
    d.write(out);
  }
}
