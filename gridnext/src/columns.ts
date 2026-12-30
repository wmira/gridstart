/** The columns a grid shows: in which order, how wide, and where that puts them. */
import type { Kind } from './core';

export type Side = 'left' | 'right' | null;
/** What is known of a column besides its values. Its place in the list is its number in the core. */
export interface Shape {
  name: string; title: string; kind: Kind;
  width: number; min: number;
  /** Takes this share of the room that is left. */
  flex: number;
  side: Side; hidden: boolean;
  /** Left out by the grid itself, as with a column that rows are grouped by. */
  away?: boolean;
  /** Numbers and what else goes to the right end of a cell. */
  end: boolean;
  /** Headers over this one, from the top. */
  under: string[];
  /** Only shows while the header over it is open, or closed. */
  when?: 'open' | 'closed';
  format(value: any): string;
  /** The color of a value's text and of what is behind it, or nothing for the usual one. */
  color?(value: any): string | undefined;
  back?(value: any): string | undefined;
  wrap?: boolean;
  flash?: boolean;
  /** The page fills its cells itself. */
  html?: boolean;
  /** Yes and no as a box with a tick. */
  box?: boolean;
  /** Its totals are counts, and not written as its values are. */
  count?: boolean;
  /** Neither moved, sorted nor totalled: the marks for selecting. */
  fixed?: boolean;
}
/** Where columns are in what is seen: `x` of each, the width of the ones on the left, and where those on the right start. */
export interface Spot { x: number[]; left: number; right: number; width: number; left0: number }

export class Columns {
  readonly all: (Shape | undefined)[] = [];
  /** All of them, from left to right within their side. */
  order: number[] = [];
  /** Those that show, from left to right. */
  shown: number[] = [];
  /** Closed headers, by the way to them. */
  readonly closed = new Set<string>();
  /** Distances from where each side starts. */
  private readonly offset: number[] = [];
  readonly wide = { left: 0, centre: 0, right: 0 };
  private room = -1;

  add(index: number, shape: Shape): void {
    this.all[index] = shape;
    if (!this.order.includes(index)) this.order.push(index);
  }
  drop(index: number): void { this.all[index] = undefined; this.order = this.order.filter((i) => i !== index); }
  at(index: number): Shape { return this.all[index]!; }
  /** The number of a column, or -1. */
  find(name: string): number { return this.all.findIndex((c) => c?.name === name); }

  private shows(c: Shape): boolean {
    if (c.hidden || c.away) return false;
    for (let n = 1; n <= c.under.length; n++) {
      const closed = this.closed.has(c.under.slice(0, n).join('\n'));
      if (n === c.under.length ? c.when !== undefined && closed !== (c.when === 'closed') : closed) return false;
    }
    return true;
  }
  /** Puts them in place, in so much room. */
  layout(room = this.room): void {
    this.room = room;
    const seen = this.order.filter((i) => this.shows(this.at(i)));
    const sides = (['left', null, 'right'] as Side[]).map((side) => seen.filter((i) => this.at(i).side === side));
    this.shown = sides.flat();
    const flexing = sides[1].filter((i) => this.at(i).flex > 0);
    if (flexing.length > 0 && room > 0) {
      let left = room - this.shown.reduce((n, i) => n + (flexing.includes(i) ? 0 : this.at(i).width), 0), open = flexing;
      // those that would get too narrow get what they need, and the others share the rest
      for (;;) {
        const all = open.reduce((n, i) => n + this.at(i).flex, 0), tight = open.filter((i) => (left * this.at(i).flex) / all < this.at(i).min);
        if (tight.length === 0) { for (const i of open) this.at(i).width = Math.floor((left * this.at(i).flex) / all); break; }
        for (const i of tight) { this.at(i).width = this.at(i).min; left -= this.at(i).min; }
        open = open.filter((i) => !tight.includes(i));
        if (open.length === 0) break;
      }
    }
    const put = (list: number[]) => list.reduce((x, i) => { this.offset[i] = x; return x + this.at(i).width; }, 0);
    [this.wide.left, this.wide.centre, this.wide.right] = sides.map(put);
  }
  get width(): number { return this.wide.left + this.wide.centre + this.wide.right; }
  spot(scrolled: number, width: number): Spot {
    const x: number[] = [], { left } = this.wide, right = Math.max(left, width - this.wide.right);
    for (const i of this.shown) { const { side } = this.at(i); x[i] = side === 'left' ? this.offset[i] : side === 'right' ? right + this.offset[i] : left + this.offset[i] - scrolled; }
    return { x, left: Math.min(left, width), right: Math.min(right, width), width, left0: scrolled };
  }
  /** The columns with anything in view, and with `more` pixels on either side. */
  inView(spot: Spot, more = 0): number[] {
    return this.shown.filter((i) => { const { side, width } = this.at(i), x = spot.x[i]; return side !== null ? x < spot.width + more : x + width > spot.left - more && x < spot.right + more; });
  }
  /** The column at a distance from the left, or -1. */
  under(at: number, spot: Spot): number {
    return this.shown.find((i) => { const { side, width } = this.at(i), x = spot.x[i]; return at >= x && at < x + width && (side !== null || (at >= spot.left && at < spot.right)) && (side !== 'left' || at < spot.right || spot.right === spot.left); }) ?? -1;
  }
  /** Makes those that show as wide as the room there is, each by its share. */
  fill(): void {
    const some = this.shown.filter((i) => !this.at(i).fixed), all = some.reduce((n, i) => n + this.at(i).width, 0), room = this.room - (this.width - all);
    if (all > 0 && room > 0) for (const i of some) { const c = this.at(i); c.flex = 0; c.width = Math.max(c.min, Math.floor((c.width * room) / all)); }
  }
  /** How far to scroll sideways for a column to be all in view. */
  reach(index: number, scrolled: number, width: number): number {
    const { side, width: w } = this.at(index);
    if (side !== null) return scrolled;
    const room = Math.max(0, width - this.wide.left - this.wide.right), x = this.offset[index];
    return x < scrolled || w > room ? x : x + w > scrolled + room ? x + w - room : scrolled;
  }
  /** Puts columns in front of another one, or at the end of a side. */
  move(indexes: number[], before: number | null, side: Side): void {
    for (const i of indexes) this.at(i).side = side;
    const rest = this.order.filter((i) => !indexes.includes(i));
    const at = before === null ? rest.length : rest.indexOf(before);
    rest.splice(at, 0, ...indexes);
    this.order = rest;
  }
}
