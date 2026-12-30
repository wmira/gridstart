import type { Engine, TreePlace, TreeSpec } from './engine';
import type { RowNode } from './node';
import { warnOnce } from './warn';

/** How rows say where they are: by the keys on the way to them, by the row they are in, or by the id of that. */
export type TreeForm = 'paths' | 'children' | 'parents';

let named = 0;

/** A place in the tree. It has a row, or stands in for one that others are said to be in. */
export class Place implements TreePlace {
  readonly name = String(++named);
  /** What is in it: by key where rows come with paths, by row id otherwise. */
  kids: Map<string, Place> | null = null;
  /** Its row, or -1. */
  row = -1;
  /** Other rows with the same path, which do not show. */
  spare: number[] | null = null;
  /** Its place in source order, as last asked for; NaN is not known. */
  known = NaN;
  /** What its parent has it by, which is its key unless something else there has the same. */
  slot: string;

  constructor(private readonly tree: Tree<any>, public key: string, public parent: Place | null) { this.slot = key; }

  get filled(): boolean { return this.kids !== null && this.kids.size > 0; }
  /** A stand-in goes where the first row in it is. */
  get rank(): number {
    if (this.row >= 0) return this.tree.engine.orderOf(this.row);
    if (this.known !== this.known) {
      let first = Infinity;
      if (this.kids !== null) for (const kid of this.kids.values()) first = Math.min(first, kid.rank);
      this.known = first;
    }
    return this.known;
  }
}

/** The rows as a tree. It hears of every row that comes, goes or changes, and sorts out where they are when `settle` is called. */
export class Tree<T = any> implements TreeSpec {
  private readonly root = new Place(this, '', null);
  /** By row number. */
  private places: (Place | undefined)[] = [];
  private news = new Set<number>();
  private left: { row: number; place: Place }[] = [];
  /** Places that rows have left, which may be needed again. */
  private empty: Place[] = [];
  readonly moved = new Set<TreePlace>();
  /** Rows that came, or got another way to them, or children, or lost these, for whoever keeps something about that to look at and empty. */
  readonly turned = new Set<number>();
  /** Rows whose parent is not there, by its id. */
  private orphans = new Map<string, Set<number>>();
  /** Rows that would be in themselves, and those not put anywhere yet. */
  private loops = new Set<number>();
  private todo = new Set<number>();
  /** For children in their parents' data: whose they are. */
  private within = new Map<T, T>();

  /** `find` looks up a row by id. */
  constructor(readonly engine: Engine, readonly form: TreeForm, private rows: readonly RowNode<T>[], private read: (row: RowNode<T>) => unknown, private find: (id: string) => RowNode<T> | undefined) {}

  /** The keys on the way to a row, its own last, or null for one that is not to be seen. */
  way(row: number): string[] | null {
    const place = this.at(row);
    if (place === null) return null;
    const way: string[] = [];
    for (let at: Place | null = place; at !== null && at !== this.root; at = at.parent) way.unshift(at.key);
    return way;
  }
  /** Whether a test holds for a place, for one that it is in with `below`, or for one in it, stand-ins only with `below`. */
  near(place: Place, test: (at: Place) => boolean, below: boolean): boolean {
    if (test(place)) return true;
    if (below) for (let at = place.parent; at !== null && at !== this.root; at = at.parent) if (test(at)) return true;
    const inIt = (p: Place): boolean => { if (p.kids !== null) for (const kid of p.kids.values()) if (((below || kid.row >= 0) && test(kid)) || inIt(kid)) return true; return false; };
    return inIt(place);
  }
  /** The place a row is at, unless another one is seen there. */
  at(row: number): Place | null {
    const place = this.places[row];
    return place !== undefined && place.row === row ? place : null;
  }

  rowIn(row: number): void { this.news.add(row); }
  rowOut(row: number): void {
    this.news.delete(row);
    const place = this.places[row];
    this.places[row] = undefined;
    if (place) this.left.push({ row, place });
  }
  /** Source order was changed for more than single rows. */
  reordered(): void {
    const forget = (p: Place) => { p.known = NaN; if (p.kids !== null) for (const kid of p.kids.values()) if (kid.kids !== null) forget(kid); };
    forget(this.root);
  }

  /** Rows with children in them as a list, each before its children. */
  flatten(data: T[], childrenOf: (d: T) => unknown): T[] {
    const out: T[] = [];
    this.within = new Map();
    const add = (list: T[], parent: T | null) => {
      for (const d of list) {
        out.push(d);
        if (parent !== null) this.within.set(d, parent);
        const kids = childrenOf(d);
        if (Array.isArray(kids)) add(kids, d);
      }
    };
    add(data, null);
    return out;
  }

  /** Puts rows where they belong by now, and has the engine look at all that are affected. */
  settle(): void {
    if (this.news.size === 0 && this.left.length === 0) return;
    for (const { row, place } of this.left.splice(0)) this.vacate(place, row);
    const news = [...this.news].sort((a, b) => this.engine.orderOf(a) - this.engine.orderOf(b));
    this.news.clear();
    if (this.form !== 'paths') { this.link(news); return; }
    for (const row of news) this.follow(row);
    // only now, so that a stand-in stays the same one when all that was in it is replaced at once
    for (const place of this.empty.splice(0)) this.prune(place);
  }

  /** Puts a row, with all that is in it, somewhere else than it says. It stays there until the row changes. */
  carry(place: Place, to: Place | null): boolean {
    const from = place.parent;
    const up = to ?? this.root;
    if (from === up || from === null) return false;
    from.kids!.delete(place.slot);
    place.parent = up;
    this.add(up, place, (place.slot = up.kids?.has(place.key) ? `${place.key}\0${place.name}` : place.key));
    this.bereft(from);
    this.lookIn(place, new Set());
    this.carried.add(place);
    return true;
  }
  private carried = new Set<Place>();

  // ── paths ────────────────────────────────────────────────────────────────────────────────────

  private follow(row: number): void {
    const path = this.read(this.rows[row]);
    const was = this.places[row];
    if (!Array.isArray(path) || path.length === 0) {
      warnOnce('getDataPath must return an array with at least one key; rows without one do not show');
      if (was) { this.vacate(was, row); this.places[row] = undefined; this.look(row); }
      return;
    }
    let place = this.root;
    // one that was carried away comes back with all that is in it
    const back = was !== undefined && this.carried.delete(was) && was.row === row;
    for (const [i, k] of path.entries()) {
      const key = String(k);
      let kid = place.kids?.get(key);
      if (kid === undefined && back && i === path.length - 1) { this.carry(was, place); this.carried.delete(was); return; }
      if (kid === undefined) { kid = new Place(this, key, place); this.add(place, kid, key); }
      place = kid;
    }
    if (was === place) { this.sooner(place); return; }
    this.places[row] = place;
    if (place.row < 0) this.occupy(place, row);
    else {
      warnOnce(`several rows have the path "${path.join(' > ')}"; only the first of them shows`);
      if (this.engine.orderOf(row) < this.engine.orderOf(place.row)) { (place.spare ??= []).push(place.row); this.look(place.row); this.occupy(place, row); } else { (place.spare ??= []).push(row); this.look(row); }
    }
    if (was) this.vacate(was, row);
  }

  // ── ids ──────────────────────────────────────────────────────────────────────────────────────

  private link(news: number[]): void {
    for (const row of news) {
      if (this.places[row]) continue;
      const place = (this.places[row] = new Place(this, this.rows[row].id, null));
      place.row = row;
    }
    // those that waited for one of these
    const all = new Set(news);
    for (const row of news) {
      const waiting = this.orphans.get(this.rows[row].id);
      if (waiting) for (const w of waiting) if (this.places[w]) all.add(w);
      this.orphans.delete(this.rows[row].id);
    }
    for (const row of this.loops) if (this.places[row]) all.add(row);
    this.loops.clear();
    this.todo = all;
    const moved: Place[] = [];
    for (const row of [...all].sort((a, b) => this.engine.orderOf(a) - this.engine.orderOf(b))) {
      const place = this.places[row]!;
      const up = this.above(row);
      this.todo.delete(row);
      if (up === place.parent) { this.sooner(place); continue; }
      if (place.parent !== null) this.detach(place);
      place.parent = up;
      this.add(up, place, this.rows[row].id);
      moved.push(place);
    }
    // only now, as rows that change places are in each other on the way
    const seen = new Set<Place>();
    for (const place of moved) this.lookIn(place, seen);
  }

  private parentOf(row: number): RowNode<T> | undefined {
    const node = this.rows[row];
    if (this.form === 'children') return this.holder(node);
    const id = this.read(node);
    const parent = id == null || id === '' ? undefined : this.find(String(id));
    return parent !== undefined && this.places[parent.row] ? parent : undefined;
  }
  /** The place a row says it is in. */
  private above(row: number): Place {
    const node = this.rows[row];
    const parent = this.parentOf(row);
    if (parent === undefined) {
      const id = this.form === 'children' ? null : this.read(node);
      if (id != null && id !== '') {
        warnOnce(`row "${node.id}" says it is in row "${String(id)}", which is not there`);
        const waiting = this.orphans.get(String(id));
        if (waiting) waiting.add(row);
        else this.orphans.set(String(id), new Set([row]));
      }
      return this.root;
    }
    // the first row of a circle opens it, so this goes by what the others are about to say
    const seen = new Set<number>();
    for (let at: number | undefined = parent.row; at !== undefined && at >= 0 && !seen.has(at); at = this.todo.has(at) ? this.parentOf(at)?.row : this.places[at]!.parent?.row) {
      if (at === row) { warnOnce(`row "${node.id}" is in itself, by way of row "${parent.id}"`); this.loops.add(row); return this.root; }
      seen.add(at);
    }
    return this.places[parent.row]!;
  }
  private holder(node: RowNode<T>): RowNode<T> | undefined {
    const data = this.within.get(node.data as T);
    if (data === undefined) return undefined;
    if (this.byData === null) {
      this.byData = new Map();
      for (const n of this.rows) if (n !== undefined && !n.destroyed) this.byData.set(n.data as T, n);
    }
    return this.byData.get(data);
  }
  private byData: Map<T, RowNode<T>> | null = null;
  /** Other data has come: any row may be somewhere else. */
  renew(rows: number[]): void {
    this.byData = null;
    for (const row of rows) this.news.add(row);
  }

  // ── changing it ──────────────────────────────────────────────────────────────────────────────

  private look(row: number): void { this.engine.touchRow(row); this.turned.add(row); }
  /** Everything in a place has got another way to it. */
  private lookIn(place: Place, seen: Set<Place>): void {
    if (seen.has(place)) return;
    seen.add(place);
    if (place.row >= 0) this.look(place.row);
    if (place.kids !== null) for (const kid of place.kids.values()) this.lookIn(kid, seen);
  }

  private add(place: Place, kid: Place, key: string): void {
    const first = !place.filled;
    (place.kids ??= new Map()).set(key, kid);
    // it is a group from now on
    if (first && place.row >= 0) this.look(place.row);
    this.sooner(kid);
  }
  /** Something came or changed, which may be the first in stand-ins around it. */
  private sooner(from: Place): void {
    const { rank } = from;
    for (let at = from.parent; at !== null && at !== this.root && at.row < 0; at = at.parent) {
      if (at.known <= rank) return;
      if (at.known === at.known) { at.known = rank; this.moved.add(at); }
    }
  }
  /** Something went that may have been the first. */
  private later(from: Place | null): void {
    for (let at = from; at !== null && at !== this.root && at.row < 0; at = at.parent) { at.known = NaN; this.moved.add(at); }
  }

  private occupy(place: Place, row: number): void {
    place.row = row;
    this.look(row);
    if (!place.filled) { this.sooner(place); return; }
    this.later(place.parent);
    this.moved.add(place);
  }

  private vacate(place: Place, row: number): void {
    if (place.row !== row) { if (place.spare !== null) place.spare = place.spare.filter((r) => r !== row); return; }
    if (this.form !== 'paths') {
      this.detach(place);
      // what was in it has no parent any more
      if (place.kids !== null) for (const kid of place.kids.values()) { kid.parent = null; if (this.places[kid.row] === kid) this.news.add(kid.row); }
      return;
    }
    place.row = -1;
    if (place.spare !== null && place.spare.length > 0) {
      const next = place.spare.reduce((a, b) => (this.engine.orderOf(b) < this.engine.orderOf(a) ? b : a));
      place.spare = place.spare.filter((r) => r !== next);
      this.occupy(place, next);
      return;
    }
    this.later(place);
    this.empty.push(place);
  }
  /** Ends a place that has neither a row nor anything in it, and those that it was the last of. */
  private prune(place: Place): void { if (place.row < 0 && !place.filled && place.parent !== null) this.detach(place); }
  private detach(place: Place): void {
    const up = place.parent;
    if (up === null) return;
    up.kids!.delete(place.slot);
    this.bereft(up);
  }
  /** Something went out of it. */
  private bereft(up: Place): void {
    if (up !== this.root && !up.filled) {
      // it is a row like any other again
      if (up.row >= 0) this.look(up.row);
      else { this.prune(up); return; }
    }
    this.later(up);
  }
}
