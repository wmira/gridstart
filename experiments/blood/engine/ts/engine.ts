import { Agg, NONE, MAX_COLS, defaultBlocks, type AggKind, type Engine, type GridConfig } from '../types';

/** Rows per index block, and how full a rebuild packs them. */
const B = 512;
const FILL = 256;
const MERGE_BELOW = 64;

/** What a changed column means for its row: refile it, or also look up its group again. */
const REFILE = 1;
const REGROUP = 2;

/**
 * Incremental engine.
 *
 * Index: a blocked sorted list of the rows that pass the filter, keyed by (leaf group, key, row).
 * One changed row costs two binary searches and two short memmoves, and each group's rows are
 * contiguous and in display order. Without grouping every row is in group 0, the root.
 *
 * Groups: a tree whose nodes keep a row count, running aggregates and the number of lines they show.
 * A node's id is always higher than its parent's.
 */
export class TsEngine implements Engine {
  readonly name = 'ts';
  tickRow: Uint32Array;
  tickCol: Uint32Array;
  tickVal: Float64Array;
  moves: Uint32Array;
  heads: Uint32Array;
  headKeys: Float64Array;
  cells: Uint32Array;
  vals: Float64Array;
  nMoves = 0;
  nHeads = 0;
  nCells = 0;
  displayed = 0;

  private n: number;
  private cols: number;
  private maxView: number;
  private data: Float64Array;

  private sortCol = 0;
  private dir = 1;
  private filterCol = 0;
  private filterMin = -Infinity;
  private roles: Uint8Array;

  // per row: whether it is in the index, and the key and group it was filed under
  private inIndex: Uint8Array;
  private key: Float64Array;
  private rowLeaf: Uint32Array;
  private dirtyFlag: Uint8Array;
  private dirty: Uint32Array;
  private nDirty = 0;

  // blocked sorted list
  private maxBlocks: number;
  private bRows: Uint32Array;
  private bKeys: Float64Array;
  private bLen: Uint32Array;
  private order: Uint32Array;
  private nBlocks = 0;
  private free: Uint32Array;
  private nFree = 0;

  // group tree; node 0 is the root
  private groupCols: number[] = [];
  private openLevels = 0;
  private aggCols: number[] = [];
  private aggKinds: AggKind[] = [];
  private aggOf: Uint32Array;
  private nNodes = 0;
  private cap = 0;
  private parent = new Uint32Array(0);
  private code = new Float64Array(0);
  private level = new Uint8Array(0);
  private open = new Uint8Array(0);
  private size = new Uint32Array(0);
  /** Lines below the node's own when open, and lines it shows in all. */
  private inner = new Uint32Array(0);
  private lines = new Uint32Array(0);
  private nodeKey = new Float64Array(0);
  /** Per node and aggregate: sum or extreme, and the sum's lost low-order bits. */
  private acc = new Float64Array(0);
  private low = new Float64Array(0);
  private kids: number[][] = [];
  private kidOf: Map<number, number>[] = [];
  private touchedFlag = new Uint8Array(0);
  private touched: number[] = [];
  private rescanFlag = new Uint8Array(0);
  private rescan: number[] = [];
  private movedFlag = new Uint8Array(0);
  private resortFlag = new Uint8Array(0);
  private resort: number[] = [];

  // viewport slots; an id is a row, or n + node for a group row
  private first = 0;
  private count = 0;
  private win: Uint32Array;
  private nWin = 0;
  private skip = 0;
  private idSlot: Uint32Array;
  private slotId: Uint32Array;
  private slotPos: Uint32Array;
  private slotDirty: Uint32Array;
  private slotSeen: Uint32Array;
  private slotNode: Uint32Array;
  private slotState: Uint32Array;
  private slotSize: Uint32Array;
  private slotAgg: Float64Array;
  private freeSlots: Uint32Array;
  private epoch = 0;

  constructor(c: GridConfig) {
    if (c.cols > MAX_COLS) throw new Error(`at most ${MAX_COLS} columns`);
    const { rows: n, cols, maxView, maxTicks } = c;
    this.n = n;
    this.cols = cols;
    this.maxView = maxView;
    this.data = new Float64Array(n * cols);
    this.tickRow = new Uint32Array(maxTicks);
    this.tickCol = new Uint32Array(maxTicks);
    this.tickVal = new Float64Array(maxTicks);
    this.moves = new Uint32Array(maxView * 4);
    this.heads = new Uint32Array(maxView * 4);
    this.headKeys = new Float64Array(maxView);
    this.cells = new Uint32Array(maxView * cols);
    this.vals = new Float64Array(maxView * cols);
    this.roles = new Uint8Array(cols);
    this.inIndex = new Uint8Array(n);
    this.key = new Float64Array(n);
    this.rowLeaf = new Uint32Array(n);
    this.dirtyFlag = new Uint8Array(n);
    this.dirty = new Uint32Array(n);
    this.maxBlocks = c.blocks ?? defaultBlocks(n);
    this.bRows = new Uint32Array(this.maxBlocks * B);
    this.bKeys = new Float64Array(this.maxBlocks * B);
    this.bLen = new Uint32Array(this.maxBlocks);
    this.order = new Uint32Array(this.maxBlocks);
    this.free = new Uint32Array(this.maxBlocks);
    this.aggOf = new Uint32Array(cols).fill(NONE);
    this.win = new Uint32Array(maxView);
    this.idSlot = new Uint32Array(n).fill(NONE);
    this.slotId = new Uint32Array(maxView).fill(NONE);
    this.slotPos = new Uint32Array(maxView).fill(NONE);
    this.slotDirty = new Uint32Array(maxView);
    this.slotSeen = new Uint32Array(maxView);
    this.slotNode = new Uint32Array(maxView).fill(NONE);
    this.slotState = new Uint32Array(maxView);
    this.slotSize = new Uint32Array(maxView);
    this.slotAgg = new Float64Array(maxView * cols);
    this.freeSlots = new Uint32Array(maxView);
    this.resetTree();
  }

  loadColumn(col: number, xs: Float64Array): void {
    this.data.set(xs, col * this.n);
  }

  configure(sortCol: number, dir: 1 | -1, filterCol: number, filterMin: number): void {
    this.sortCol = sortCol;
    this.dir = dir;
    this.filterCol = filterCol;
    this.filterMin = filterMin;
    this.setRoles();
    this.rebuild();
  }

  configureGroups(groupCols: number[], aggs: AggKind[], openLevels: number): void {
    this.groupCols = groupCols.slice();
    this.openLevels = openLevels;
    this.aggCols = [];
    this.aggKinds = [];
    this.aggOf.fill(NONE);
    if (groupCols.length > 0)
      aggs.forEach((kind, col) => {
        if (kind === Agg.none) return;
        this.aggOf[col] = this.aggCols.length;
        this.aggCols.push(col);
        this.aggKinds.push(kind);
      });
    // node ids start over, so no slot may still claim an old one
    for (let s = 0; s < this.maxView; s++) {
      if (this.slotId[s] !== NONE) this.idSlot[this.slotId[s]] = NONE;
      this.slotId[s] = NONE;
      this.slotDirty[s] = 0;
      this.slotNode[s] = NONE - 1;
    }
    this.setRoles();
    this.resetTree();
    this.rebuild();
  }

  setExpanded(node: number, open: boolean): void {
    this.open[node] = open ? 1 : 0;
    for (let at = node; at !== 0; at = this.parent[at]) this.recountLines(at);
    this.displayed = this.inner[0];
  }

  setViewport(first: number, count: number): void {
    this.first = first;
    this.count = Math.min(count, this.maxView);
  }

  tick(m: number): void {
    const { tickRow, tickCol, tickVal, data, n, roles, aggOf, inIndex, rowLeaf, idSlot, slotDirty, dirtyFlag, dirty } = this;
    for (let i = 0; i < m; i++) {
      const row = tickRow[i];
      const col = tickCol[i];
      const v = tickVal[i];
      const at = col * n + row;
      const old = data[at];
      if (old === v) continue;
      data[at] = v;
      const s = idSlot[row];
      if (s !== NONE) slotDirty[s] |= 1 << col;
      const a = aggOf[col];
      if (a !== NONE && inIndex[row] === 1) this.change(rowLeaf[row], a, old, v);
      const role = roles[col];
      if (role !== 0) {
        if (dirtyFlag[row] === 0) dirty[this.nDirty++] = row;
        dirtyFlag[row] |= role;
      }
    }
  }

  flush(): void {
    this.reindex();
    this.settleGroups();
    this.displayed = this.inner[0];
    this.paint();
  }

  // ── rows to index ────────────────────────────────────────────────────────────────────────────

  private setRoles(): void {
    this.roles.fill(0);
    this.roles[this.sortCol] |= REFILE;
    this.roles[this.filterCol] |= REFILE;
    for (const col of this.groupCols) this.roles[col] |= REGROUP;
  }

  private reindex(): void {
    const { nDirty, dirty, dirtyFlag, data, n, inIndex, key, rowLeaf, dir, filterMin } = this;
    if (nDirty === 0) return;
    if (nDirty * 4 > n) {
      this.rebuild();
      return;
    }
    const sortAt = this.sortCol * n;
    const filterAt = this.filterCol * n;
    for (let i = 0; i < nDirty; i++) {
      const row = dirty[i];
      const flag = dirtyFlag[row];
      dirtyFlag[row] = 0;
      const pass = data[filterAt + row] > filterMin;
      const k = dir * data[sortAt + row];
      const was = inIndex[row] === 1;
      if (!was && !pass) continue;
      const old = rowLeaf[row];
      const leaf = pass && (!was || (flag & REGROUP) !== 0) ? this.leafFor(row) : old;
      const stays = was && pass && leaf === old;
      if (stays && k === key[row]) continue;
      if (was) this.remove(old, key[row], row);
      if (was && !stays) this.leave(old, row);
      if (pass) {
        rowLeaf[row] = leaf;
        key[row] = k;
        this.insert(leaf, k, row);
        if (!stays) this.join(leaf, row);
      }
      inIndex[row] = pass ? 1 : 0;
    }
    this.nDirty = 0;
  }

  /** Everything from scratch: first load, a new sort, filter or grouping, or a flush that touched most rows. */
  private rebuild(): void {
    const { n, data, inIndex, key, rowLeaf, dir, filterMin } = this;
    const sortAt = this.sortCol * n;
    const filterAt = this.filterCol * n;
    this.clearTotals();
    const rows = new Uint32Array(n);
    let m = 0;
    for (let row = 0; row < n; row++) {
      const pass = data[filterAt + row] > filterMin;
      inIndex[row] = pass ? 1 : 0;
      if (!pass) continue;
      key[row] = dir * data[sortAt + row];
      rowLeaf[row] = this.leafFor(row);
      rows[m++] = row;
    }
    const sorted = rows
      .subarray(0, m)
      .sort((a, b) => rowLeaf[a] - rowLeaf[b] || key[a] - key[b] || a - b);
    for (let i = 0; i < this.nDirty; i++) this.dirtyFlag[this.dirty[i]] = 0;
    this.nDirty = 0;
    this.pack(sorted, m);
    this.totalUp(sorted);
  }

  // ── blocked sorted list ──────────────────────────────────────────────────────────────────────

  private pack(sorted: ArrayLike<number>, m: number): void {
    const { bRows, bKeys, bLen, order, free, key, maxBlocks } = this;
    let nb = 0;
    for (let i = 0; i < m; i += FILL) {
      const len = Math.min(FILL, m - i);
      const base = nb * B;
      for (let j = 0; j < len; j++) {
        const row = sorted[i + j];
        bRows[base + j] = row;
        bKeys[base + j] = key[row];
      }
      bLen[nb] = len;
      order[nb] = nb;
      nb++;
    }
    this.nBlocks = nb;
    this.nFree = 0;
    for (let b = maxBlocks - 1; b >= nb; b--) free[this.nFree++] = b;
  }

  /** Index into `order` of the last block whose first entry is <= (leaf, k, row), or 0. */
  private findBlock(leaf: number, k: number, row: number): number {
    const { order, bKeys, bRows, rowLeaf } = this;
    let lo = 0;
    let hi = this.nBlocks;
    while (hi - lo > 1) {
      const mid = (lo + hi) >>> 1;
      const base = order[mid] * B;
      const r = bRows[base];
      const g = rowLeaf[r];
      const mk = bKeys[base];
      if (g < leaf || (g === leaf && (mk < k || (mk === k && r <= row)))) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  /** First offset in block `b` whose entry is >= (leaf, k, row). */
  private lowerBound(b: number, leaf: number, k: number, row: number): number {
    const { bKeys, bRows, rowLeaf } = this;
    const base = b * B;
    let lo = 0;
    let hi = this.bLen[b];
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      const r = bRows[base + mid];
      const g = rowLeaf[r];
      const mk = bKeys[base + mid];
      if (g < leaf || (g === leaf && (mk < k || (mk === k && r < row)))) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  private insert(leaf: number, k: number, row: number): void {
    const { order, bLen, bRows, bKeys } = this;
    if (this.nBlocks === 0) {
      const b = this.free[--this.nFree];
      order[0] = b;
      this.nBlocks = 1;
      bLen[b] = 1;
      bRows[b * B] = row;
      bKeys[b * B] = k;
      return;
    }
    let o = this.findBlock(leaf, k, row);
    if (bLen[order[o]] === B) {
      if (this.nFree === 0) this.compact();
      else this.split(o);
      o = this.findBlock(leaf, k, row);
    }
    const b = order[o];
    const at = this.lowerBound(b, leaf, k, row);
    const base = b * B;
    const len = bLen[b];
    bRows.copyWithin(base + at + 1, base + at, base + len);
    bKeys.copyWithin(base + at + 1, base + at, base + len);
    bRows[base + at] = row;
    bKeys[base + at] = k;
    bLen[b] = len + 1;
  }

  private remove(leaf: number, k: number, row: number): void {
    const { order, bLen, bRows, bKeys } = this;
    const o = this.findBlock(leaf, k, row);
    const b = order[o];
    const at = this.lowerBound(b, leaf, k, row);
    const base = b * B;
    const len = bLen[b];
    if (at >= len || bRows[base + at] !== row) throw new Error(`index lost row ${row}`);
    bRows.copyWithin(base + at, base + at + 1, base + len);
    bKeys.copyWithin(base + at, base + at + 1, base + len);
    bLen[b] = len - 1;
    if (len - 1 < MERGE_BELOW) this.shrink(o);
  }

  /** Drops an empty block, or folds a small one into its neighbour when they fit half a block. */
  private shrink(o: number): void {
    const { order, bLen, bRows, bKeys } = this;
    if (bLen[order[o]] === 0) {
      this.dropBlock(o);
      return;
    }
    const left = o + 1 < this.nBlocks ? o : o - 1;
    if (left < 0) return;
    const a = order[left];
    const c = order[left + 1];
    if (bLen[a] + bLen[c] > FILL) return;
    bRows.copyWithin(a * B + bLen[a], c * B, c * B + bLen[c]);
    bKeys.copyWithin(a * B + bLen[a], c * B, c * B + bLen[c]);
    bLen[a] += bLen[c];
    this.dropBlock(left + 1);
  }

  private dropBlock(o: number): void {
    const { order } = this;
    this.bLen[order[o]] = 0;
    this.free[this.nFree++] = order[o];
    order.copyWithin(o, o + 1, this.nBlocks);
    this.nBlocks--;
  }

  private split(o: number): void {
    const { order, bLen, bRows, bKeys } = this;
    const b = order[o];
    const c = this.free[--this.nFree];
    const half = B >>> 1;
    bRows.copyWithin(c * B, b * B + half, b * B + B);
    bKeys.copyWithin(c * B, b * B + half, b * B + B);
    bLen[b] = half;
    bLen[c] = B - half;
    order.copyWithin(o + 2, o + 1, this.nBlocks);
    order[o + 1] = c;
    this.nBlocks++;
  }

  /** Repacks the blocks in order, without sorting, when they are too sparse to split. */
  private compact(): void {
    const sorted: number[] = [];
    for (let o = 0; o < this.nBlocks; o++) {
      const b = this.order[o];
      for (let j = 0; j < this.bLen[b]; j++) sorted.push(this.bRows[b * B + j]);
    }
    this.pack(sorted, sorted.length);
  }

  // ── group tree ───────────────────────────────────────────────────────────────────────────────

  private resetTree(): void {
    this.nNodes = 0;
    this.kids = [];
    this.kidOf = [];
    this.touched = [];
    this.rescan = [];
    this.resort = [];
    this.cap = 0;
    this.addNode(0, 0, 0, 1);
  }

  private addNode(parent: number, code: number, level: number, open: number): number {
    const id = this.nNodes++;
    if (id === this.cap) this.growNodes();
    this.parent[id] = parent;
    this.code[id] = code;
    this.level[id] = level;
    this.open[id] = open;
    this.size[id] = this.inner[id] = this.lines[id] = 0;
    this.nodeKey[id] = 0;
    this.touchedFlag[id] = this.rescanFlag[id] = this.movedFlag[id] = this.resortFlag[id] = 0;
    this.clearAggs(id);
    this.kids.push([]);
    this.kidOf.push(new Map());
    return id;
  }

  private growNodes(): void {
    const cap = (this.cap = Math.max(64, this.cap * 2));
    const grow = <T extends Uint8Array | Uint32Array | Float64Array>(old: T, len: number): T => {
      const xs = new (old.constructor as new (len: number) => T)(len);
      xs.set(old.subarray(0, len) as any);
      return xs;
    };
    this.parent = grow(this.parent, cap);
    this.code = grow(this.code, cap);
    this.level = grow(this.level, cap);
    this.open = grow(this.open, cap);
    this.size = grow(this.size, cap);
    this.inner = grow(this.inner, cap);
    this.lines = grow(this.lines, cap);
    this.nodeKey = grow(this.nodeKey, cap);
    this.touchedFlag = grow(this.touchedFlag, cap);
    this.rescanFlag = grow(this.rescanFlag, cap);
    this.movedFlag = grow(this.movedFlag, cap);
    this.resortFlag = grow(this.resortFlag, cap);
    this.acc = grow(this.acc, cap * this.aggCols.length);
    this.low = grow(this.low, cap * this.aggCols.length);
    const slots = new Uint32Array(this.n + cap).fill(NONE);
    slots.set(this.idSlot.subarray(0, Math.min(this.idSlot.length, slots.length)));
    this.idSlot = slots;
  }

  /** The leaf group for a row's current group values, made on first sight. */
  private leafFor(row: number): number {
    const { groupCols, data, n } = this;
    let node = 0;
    for (let l = 0; l < groupCols.length; l++) {
      const code = data[groupCols[l] * n + row];
      let kid = this.kidOf[node].get(code);
      if (kid === undefined) {
        kid = this.addNode(node, code, l, l < this.openLevels ? 1 : 0);
        this.kidOf[node].set(code, kid);
        this.kids[node].push(kid);
        this.markMoved(kid);
      }
      node = kid;
    }
    return node;
  }

  /** Whether the node's lines are data rows rather than groups. */
  private holdsRows(node: number): boolean {
    const depth = this.groupCols.length;
    return depth === 0 || (node !== 0 && this.level[node] === depth - 1);
  }

  private clearAggs(node: number): void {
    const kinds = this.aggKinds;
    const base = node * kinds.length;
    for (let a = 0; a < kinds.length; a++) {
      this.acc[base + a] = kinds[a] === Agg.min ? Infinity : kinds[a] === Agg.max ? -Infinity : 0;
      this.low[base + a] = 0;
    }
  }

  /** Neumaier summation: adding and later subtracting a value leaves no drift behind. */
  private addTo(at: number, v: number): void {
    const s = this.acc[at];
    const t = s + v;
    this.low[at] += Math.abs(s) >= Math.abs(v) ? s - t + v : v - t + s;
    this.acc[at] = t;
  }

  private touch(node: number): void {
    if (this.touchedFlag[node] !== 0) return;
    this.touchedFlag[node] = 1;
    this.touched.push(node);
  }

  private markRescan(node: number): void {
    if (this.rescanFlag[node] !== 0) return;
    this.rescanFlag[node] = 1;
    this.rescan.push(node);
  }

  private markMoved(node: number): void {
    this.movedFlag[node] = 1;
    const p = this.parent[node];
    if (this.resortFlag[p] !== 0) return;
    this.resortFlag[p] = 1;
    this.resort.push(p);
  }

  /** One aggregated value changed on a row that is counted in `leaf`. */
  private change(leaf: number, a: number, old: number, v: number): void {
    const { aggKinds, acc, parent } = this;
    const kind = aggKinds[a];
    const width = aggKinds.length;
    for (let node = leaf; node !== 0; node = parent[node]) {
      const at = node * width + a;
      this.touch(node);
      if (kind === Agg.sum || kind === Agg.avg) {
        this.addTo(at, v);
        this.addTo(at, -old);
      } else if (kind === Agg.min) {
        if (v <= acc[at]) acc[at] = v;
        else if (old === acc[at]) this.markRescan(node);
      } else if (kind === Agg.max) {
        if (v >= acc[at]) acc[at] = v;
        else if (old === acc[at]) this.markRescan(node);
      }
    }
  }

  private join(leaf: number, row: number): void {
    const { aggKinds, aggCols, acc, data, n } = this;
    const width = aggKinds.length;
    for (let node = leaf; node !== 0; node = this.parent[node]) {
      this.touch(node);
      this.size[node]++;
      for (let a = 0; a < width; a++) {
        const v = data[aggCols[a] * n + row];
        const at = node * width + a;
        const kind = aggKinds[a];
        if (kind === Agg.sum || kind === Agg.avg) this.addTo(at, v);
        else if (kind === Agg.min) acc[at] = Math.min(acc[at], v);
        else if (kind === Agg.max) acc[at] = Math.max(acc[at], v);
      }
    }
    this.size[0]++;
    this.touch(0);
  }

  private leave(leaf: number, row: number): void {
    const { aggKinds, aggCols, acc, data, n } = this;
    const width = aggKinds.length;
    for (let node = leaf; node !== 0; node = this.parent[node]) {
      this.touch(node);
      if (--this.size[node] === 0) {
        this.clearAggs(node);
        continue;
      }
      for (let a = 0; a < width; a++) {
        const v = data[aggCols[a] * n + row];
        const at = node * width + a;
        const kind = aggKinds[a];
        if (kind === Agg.sum || kind === Agg.avg) this.addTo(at, -v);
        else if (kind !== Agg.count && v === acc[at]) this.markRescan(node);
      }
    }
    this.size[0]--;
    this.touch(0);
  }

  private aggValue(node: number, a: number): number {
    const kind = this.aggKinds[a];
    if (kind === Agg.count) return this.size[node];
    const at = node * this.aggKinds.length + a;
    const v = this.acc[at] + this.low[at];
    return kind === Agg.avg ? v / this.size[node] : v;
  }

  /** What the node sorts by among its siblings; ties, and unsorted groups, go by group key. */
  private sortKey(node: number): number {
    const a = this.aggOf[this.sortCol];
    return a === NONE || this.size[node] === 0 ? 0 : this.dir * this.aggValue(node, a);
  }

  private before(a: number, b: number): number {
    return this.nodeKey[a] - this.nodeKey[b] || this.code[a] - this.code[b];
  }

  /** Recomputes the lines a node shows and hands the difference to its parent. */
  private recountLines(node: number): void {
    const v = this.size[node] === 0 ? 0 : 1 + (this.open[node] !== 0 ? this.inner[node] : 0);
    this.inner[this.parent[node]] += v - this.lines[node];
    this.lines[node] = v;
  }

  /** Brings extremes, line counts and sibling order up to date with this flush's changes. */
  private settleGroups(): void {
    const { rescan, touched, resort, level } = this;
    const depth = this.groupCols.length;
    for (let l = depth - 1; l >= 0; l--)
      for (const node of rescan) if (level[node] === l) this.rescanNode(node);
    for (const node of rescan) this.rescanFlag[node] = 0;
    rescan.length = 0;

    // children before parents, so a parent sees its final `inner`
    for (let l = depth - 1; l >= 0; l--)
      for (const node of touched) {
        if (node === 0 || level[node] !== l) continue;
        if (l === depth - 1) this.inner[node] = this.size[node];
        this.recountLines(node);
        const k = this.sortKey(node);
        if (k === this.nodeKey[node]) continue;
        this.nodeKey[node] = k;
        this.markMoved(node);
      }
    if (depth === 0) this.inner[0] = this.size[0];
    for (const node of touched) this.touchedFlag[node] = 0;
    touched.length = 0;

    for (const node of resort) {
      this.resortKids(node);
      this.resortFlag[node] = 0;
    }
    resort.length = 0;
  }

  /** Takes the moved children out, sorts just those, and merges them back from the end. */
  private resortKids(node: number): void {
    const { movedFlag } = this;
    const kids = this.kids[node];
    const moved: number[] = [];
    let keep = 0;
    for (const kid of kids) {
      if (movedFlag[kid] !== 0) moved.push(kid);
      else kids[keep++] = kid;
    }
    moved.sort((a, b) => this.before(a, b));
    let at = kids.length;
    let m = moved.length;
    while (m > 0) {
      if (keep > 0 && this.before(kids[keep - 1], moved[m - 1]) > 0) kids[--at] = kids[--keep];
      else kids[--at] = moved[--m];
    }
    for (const kid of moved) movedFlag[kid] = 0;
  }

  /** Min and max lost their extreme: read it again from the node's rows or child groups. */
  private rescanNode(node: number): void {
    const { aggKinds, aggCols, acc, data, n } = this;
    const width = aggKinds.length;
    const base = node * width;
    const isExtreme = (a: number) => aggKinds[a] === Agg.min || aggKinds[a] === Agg.max;
    for (let a = 0; a < width; a++) if (isExtreme(a)) acc[base + a] = aggKinds[a] === Agg.min ? Infinity : -Infinity;
    if (this.size[node] === 0) return;
    if (!this.holdsRows(node)) {
      for (const kid of this.kids[node])
        for (let a = 0; a < width; a++) if (isExtreme(a)) this.widen(base + a, aggKinds[a], acc[kid * width + a]);
      return;
    }
    const { order, bLen, bRows } = this;
    let o = this.findBlock(node, -Infinity, 0);
    let at = this.lowerBound(order[o], node, -Infinity, 0);
    for (let left = this.size[node]; left > 0; o++, at = 0) {
      const b = order[o];
      const end = Math.min(bLen[b], at + left);
      left -= end - at;
      for (; at < end; at++) {
        const row = bRows[b * B + at];
        for (let a = 0; a < width; a++) if (isExtreme(a)) this.widen(base + a, aggKinds[a], data[aggCols[a] * n + row]);
      }
    }
  }

  private widen(at: number, kind: AggKind, v: number): void {
    if (kind === Agg.min ? v < this.acc[at] : v > this.acc[at]) this.acc[at] = v;
  }

  private clearTotals(): void {
    for (let node = 0; node < this.nNodes; node++) {
      this.size[node] = this.inner[node] = this.lines[node] = 0;
      this.clearAggs(node);
    }
  }

  /** Totals the leaf groups from their rows, then rolls every level up and sorts it. */
  private totalUp(rows: ArrayLike<number>): void {
    const { size, inner, open, lines, parent, aggKinds, aggCols, data, n, rowLeaf } = this;
    const width = aggKinds.length;
    size[0] = 0;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const leaf = rowLeaf[row];
      size[leaf]++;
      for (let a = 0; a < width; a++) this.merge(leaf * width + a, aggKinds[a], data[aggCols[a] * n + row], 0);
    }
    for (let node = this.nNodes - 1; node > 0; node--) {
      const p = parent[node];
      if (this.holdsRows(node)) inner[node] = size[node];
      lines[node] = size[node] === 0 ? 0 : 1 + (open[node] !== 0 ? inner[node] : 0);
      inner[p] += lines[node];
      size[p] += size[node];
      this.nodeKey[node] = this.sortKey(node);
      if (p === 0 || size[node] === 0) continue;
      for (let a = 0; a < width; a++)
        this.merge(p * width + a, aggKinds[a], this.acc[node * width + a], this.low[node * width + a]);
    }
    if (this.groupCols.length === 0) inner[0] = size[0];
    for (let node = 0; node < this.nNodes; node++) {
      this.kids[node].sort((a, b) => this.before(a, b));
      this.touchedFlag[node] = this.rescanFlag[node] = this.movedFlag[node] = this.resortFlag[node] = 0;
    }
    this.touched.length = this.rescan.length = this.resort.length = 0;
  }

  private merge(at: number, kind: AggKind, v: number, low: number): void {
    if (kind === Agg.sum || kind === Agg.avg) {
      this.addTo(at, v);
      this.low[at] += low;
    } else if (kind !== Agg.count) this.widen(at, kind, v);
  }

  // ── viewport ─────────────────────────────────────────────────────────────────────────────────

  /** Appends the lines below `node` to the window, after passing over `skip` of them. */
  private walk(node: number): void {
    if (this.holdsRows(node)) {
      this.walkRows(node);
      return;
    }
    const { lines, open, win, n, count } = this;
    for (const kid of this.kids[node]) {
      if (this.nWin >= count) return;
      if (lines[kid] <= this.skip) {
        this.skip -= lines[kid];
        continue;
      }
      if (this.skip === 0) win[this.nWin++] = n + kid;
      else this.skip--;
      if (open[kid] !== 0) this.walk(kid);
    }
  }

  private walkRows(node: number): void {
    const { order, bLen, bRows, win, count, size } = this;
    if (this.skip >= size[node]) {
      this.skip -= size[node];
      return;
    }
    let left = Math.min(size[node] - this.skip, count - this.nWin);
    if (left <= 0) return;
    let o = this.findBlock(node, -Infinity, 0);
    let at = this.lowerBound(order[o], node, -Infinity, 0) + this.skip;
    this.skip = 0;
    while (at >= bLen[order[o]]) at -= bLen[order[o++]];
    for (; left > 0; o++, at = 0) {
      const b = order[o];
      const end = Math.min(bLen[b], at + left);
      left -= end - at;
      while (at < end) win[this.nWin++] = bRows[b * B + at++];
    }
  }

  private paint(): void {
    const { win, idSlot, slotId, slotDirty, slotSeen, freeSlots, slotPos, first, maxView, n, cols } = this;
    this.nWin = 0;
    this.skip = first;
    this.walk(0);
    const w = this.nWin;
    const epoch = (this.epoch = (this.epoch + 1) >>> 0);
    this.nMoves = this.nHeads = this.nCells = 0;
    for (let p = 0; p < w; p++) {
      const id = win[p];
      const s = idSlot[id];
      if (s === NONE) continue;
      slotSeen[s] = epoch;
      this.place(s, first + p);
      this.head(s, id);
      if (id >= n) this.emitGroup(s, id - n, false);
      else if (slotDirty[s] !== 0) this.emitCells(s, id, slotDirty[s]);
      slotDirty[s] = 0;
    }
    let nf = 0;
    for (let s = maxView - 1; s >= 0; s--) {
      if (slotSeen[s] === epoch) continue;
      if (slotId[s] !== NONE) idSlot[slotId[s]] = NONE;
      slotId[s] = NONE;
      slotDirty[s] = 0;
      freeSlots[nf++] = s;
    }
    const all = cols === 32 ? 0xffffffff : (1 << cols) - 1;
    for (let p = 0; p < w; p++) {
      const id = win[p];
      if (idSlot[id] !== NONE) continue;
      const s = freeSlots[--nf];
      idSlot[id] = s;
      slotId[s] = id;
      this.place(s, first + p);
      this.head(s, id);
      if (id >= n) this.emitGroup(s, id - n, true);
      else this.emitCells(s, id, all);
    }
    while (nf > 0) {
      const s = freeSlots[--nf];
      if (slotPos[s] === NONE) continue;
      this.place(s, NONE);
    }
  }

  private place(slot: number, pos: number): void {
    if (this.slotPos[slot] === pos) return;
    this.slotPos[slot] = pos;
    this.moves[2 * this.nMoves] = slot;
    this.moves[2 * this.nMoves++ + 1] = pos;
  }

  /** Tells the painter when a slot turns into another kind of row, or its group row changed. */
  private head(slot: number, id: number): void {
    const { slotNode, slotState, slotSize, heads, n } = this;
    const node = id < n ? NONE : id - n;
    const state = node === NONE ? this.groupCols.length : this.level[node] | (this.open[node] << 8);
    const size = node === NONE ? 0 : this.size[node];
    if (slotNode[slot] === node && slotState[slot] === state && slotSize[slot] === size) return;
    slotNode[slot] = node;
    slotState[slot] = state;
    slotSize[slot] = size;
    const at = 4 * this.nHeads;
    heads[at] = slot;
    heads[at + 1] = node;
    heads[at + 2] = state;
    heads[at + 3] = size;
    this.headKeys[this.nHeads++] = node === NONE ? 0 : this.code[node];
  }

  private emitCells(slot: number, row: number, mask: number): void {
    const { cells, vals, data, n, cols } = this;
    let nc = this.nCells;
    for (let c = 0; c < cols; c++) {
      if ((mask & (1 << c)) === 0) continue;
      cells[nc] = (slot << 8) | c;
      vals[nc++] = data[c * n + row];
    }
    this.nCells = nc;
  }

  /** A new group row gets every cell, blanks included; a kept one only the aggregates that differ. */
  private emitGroup(slot: number, node: number, all: boolean): void {
    const { cells, vals, aggOf, aggCols, slotAgg, cols } = this;
    const base = slot * cols;
    let nc = this.nCells;
    if (all)
      for (let c = 0; c < cols; c++) {
        if (aggOf[c] !== NONE) continue;
        cells[nc] = (slot << 8) | c;
        vals[nc++] = NaN;
      }
    for (let a = 0; a < aggCols.length; a++) {
      const v = this.aggValue(node, a);
      if (!all && v === slotAgg[base + a]) continue;
      slotAgg[base + a] = v;
      cells[nc] = (slot << 8) | aggCols[a];
      vals[nc++] = v;
    }
    this.nCells = nc;
  }
}
