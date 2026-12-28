/** Row id meaning "no row", and the absolute position meaning "hide this slot". */
export const NONE = 0xffffffff;
/** Dirty cells are a 32-bit mask per slot. */
export const MAX_COLS = 32;

/** How a column is summarised on group rows. */
export const Agg = { none: 0, sum: 1, avg: 2, min: 3, max: 4, count: 5 } as const;
export type AggKind = (typeof Agg)[keyof typeof Agg];

export interface GridConfig {
  rows: number;
  cols: number;
  /** Most rows the viewport can ever show; also the number of recycled slots. */
  maxView: number;
  /** Most ticks passed to one `tick` call. */
  maxTicks: number;
  /** Index blocks to allocate; needs at least rows / 256 + 2. Defaults to rows / 128 + 16. */
  blocks?: number;
}
export const defaultBlocks = (rows: number) => Math.floor(rows / 128) + 16;

/**
 * A grid core that owns the data and decides what to paint. Cell values are finite numbers; text
 * columns hold dictionary codes. `flush` answers with a patch list:
 *   moves: pairs of (slot, absolute position), position NONE hides the slot
 *   heads: (slot, group node or NONE for a data row, level | expanded << 8, row count), with the
 *          group's key in `headKeys`; sent when a slot's row kind, group, count or state changed
 *   cells: slot << 8 | col, with the value in `vals`; NaN is a blank cell of a group row
 * The painter applies it without any grid logic of its own.
 */
export interface Engine {
  readonly name: string;
  /** Inputs for `tick`, filled by the caller. Re-read these after any other call. */
  tickRow: Uint32Array;
  tickCol: Uint32Array;
  tickVal: Float64Array;
  moves: Uint32Array;
  heads: Uint32Array;
  headKeys: Float64Array;
  cells: Uint32Array;
  vals: Float64Array;
  nMoves: number;
  nHeads: number;
  nCells: number;
  /** Rows on display: data rows that pass the filter in open groups, plus group rows. */
  displayed: number;

  loadColumn(col: number, xs: Float64Array): void;
  /**
   * dir: 1 ascending, -1 descending. Rows pass when value > filterMin. Ties sort by row id.
   * Groups sort by their aggregate of the sort column, or by group key when it has none.
   */
  configure(sortCol: number, dir: 1 | -1, filterCol: number, filterMin: number): void;
  /**
   * Groups by `groupCols`, outermost first; an empty list ungroups. `aggs` has one entry per column
   * and summarises the rows that pass the filter. Groups above `openLevels` start expanded.
   */
  configureGroups(groupCols: number[], aggs: AggKind[], openLevels: number): void;
  /** `node` is the group node from `heads`. */
  setExpanded(node: number, open: boolean): void;
  setViewport(first: number, count: number): void;
  tick(n: number): void;
  /** Applies the ticks to filter, groups, aggregates and order, then fills the patch list. */
  flush(): void;
}
