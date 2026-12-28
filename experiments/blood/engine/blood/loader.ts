import { defaultBlocks, type AggKind, type Engine, type GridConfig } from '../types';

interface Exports {
  memory: WebAssembly.Memory;
  __wasm_call_ctors?(): void;
  blood_alloc(len: number, align: number): number;
  gc_new(rows: number, cols: number, maxView: number, blocks: number): bigint;
  gc_load(h: bigint, col: number, ptr: number, len: number): void;
  gc_configure(h: bigint, sortCol: number, dir: number, filterCol: number, min: number): void;
  gc_groups(h: bigint, cp: number, cn: number, ap: number, an: number, openLevels: number): void;
  gc_expand(h: bigint, node: number, open: number): void;
  gc_viewport(h: bigint, first: number, count: number): void;
  gc_tick(h: bigint, rp: number, rn: number, cp: number, cn: number, vp: number, vn: number): void;
  gc_flush(h: bigint, mp: number, mn: number, hp: number, hn: number, hkp: number, hkn: number, cp: number, cn: number, vp: number, vn: number, kp: number, kn: number): void;
}

export async function loadBlood(bytes: BufferSource, c: GridConfig): Promise<Engine> {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  return new BloodEngine(instance.exports as unknown as Exports, c);
}

class BloodEngine implements Engine {
  readonly name = 'blood';
  tickRow!: Uint32Array;
  tickCol!: Uint32Array;
  tickVal!: Float64Array;
  moves!: Uint32Array;
  heads!: Uint32Array;
  headKeys!: Float64Array;
  cells!: Uint32Array;
  vals!: Float64Array;
  nMoves = 0;
  nHeads = 0;
  nCells = 0;
  displayed = 0;
  private counts!: Uint32Array;
  private column!: Float64Array;
  private seen: ArrayBuffer | null = null;
  private h: bigint;
  private p: { row: number; col: number; val: number; moves: number; heads: number; headKeys: number; cells: number; vals: number; counts: number; column: number };

  constructor(private x: Exports, private c: GridConfig) {
    x.__wasm_call_ctors?.();
    const alloc = (bytes: number) => {
      const p = x.blood_alloc(bytes, 16) >>> 0;
      if (p === 0) throw new Error(`wasm out of memory allocating ${bytes} bytes`);
      return p;
    };
    const cells = c.maxView * c.cols;
    this.p = {
      row: alloc(c.maxTicks * 4),
      col: alloc(c.maxTicks * 4),
      val: alloc(c.maxTicks * 8),
      moves: alloc(c.maxView * 16),
      heads: alloc(c.maxView * 16),
      headKeys: alloc(c.maxView * 8),
      cells: alloc(cells * 4),
      vals: alloc(cells * 8),
      counts: alloc(16),
      column: alloc(Math.max(c.rows * 8, c.cols * 8)),
    };
    this.h = x.gc_new(c.rows, c.cols, c.maxView, c.blocks ?? defaultBlocks(c.rows));
    this.refresh();
  }

  /** memory.grow detaches every view, so remake them whenever the buffer changed. */
  private refresh(): void {
    const b = this.x.memory.buffer;
    if (b === this.seen) return;
    this.seen = b;
    const { p, c } = this;
    const cells = c.maxView * c.cols;
    this.tickRow = new Uint32Array(b, p.row, c.maxTicks);
    this.tickCol = new Uint32Array(b, p.col, c.maxTicks);
    this.tickVal = new Float64Array(b, p.val, c.maxTicks);
    this.moves = new Uint32Array(b, p.moves, c.maxView * 4);
    this.heads = new Uint32Array(b, p.heads, c.maxView * 4);
    this.headKeys = new Float64Array(b, p.headKeys, c.maxView);
    this.cells = new Uint32Array(b, p.cells, cells);
    this.vals = new Float64Array(b, p.vals, cells);
    this.counts = new Uint32Array(b, p.counts, 4);
    this.column = new Float64Array(b, p.column, c.rows);
  }

  loadColumn(col: number, xs: Float64Array): void {
    this.column.set(xs);
    this.x.gc_load(this.h, col, this.p.column, xs.length);
    this.refresh();
  }

  configure(sortCol: number, dir: 1 | -1, filterCol: number, filterMin: number): void {
    this.x.gc_configure(this.h, sortCol, dir, filterCol, filterMin);
    this.refresh();
  }

  configureGroups(groupCols: number[], aggs: AggKind[], openLevels: number): void {
    // the column buffer doubles as scratch for these two short lists
    const { x, p, h } = this;
    const at = p.column + groupCols.length * 4;
    new Uint32Array(x.memory.buffer, p.column, groupCols.length).set(groupCols);
    new Uint32Array(x.memory.buffer, at, aggs.length).set(aggs);
    x.gc_groups(h, p.column, groupCols.length, at, aggs.length, openLevels);
    this.refresh();
  }

  setExpanded(node: number, open: boolean): void {
    this.x.gc_expand(this.h, node, open ? 1 : 0);
  }

  setViewport(first: number, count: number): void {
    this.x.gc_viewport(this.h, first, count);
  }

  tick(n: number): void {
    const { p } = this;
    this.x.gc_tick(this.h, p.row, n, p.col, n, p.val, n);
    this.refresh();
  }

  flush(): void {
    const { p, c } = this;
    const cells = c.maxView * c.cols;
    this.x.gc_flush(this.h, p.moves, c.maxView * 4, p.heads, c.maxView * 4, p.headKeys, c.maxView, p.cells, cells, p.vals, cells, p.counts, 4);
    this.refresh();
    this.nMoves = this.counts[0];
    this.nHeads = this.counts[1];
    this.nCells = this.counts[2];
    this.displayed = this.counts[3];
  }
}
