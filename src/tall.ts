/**
 * How high the rows get in the page. Browsers stop at some height, Firefox at 17.9 million pixels and Chrome at 33.5, and
 * from 8.4 million on they are off by a pixel or two in where they say that they scrolled to.
 */
export const TALLEST = 8_000_000;

/** This much at both ends is as high as it is, so that scrolling there never needs anything put right. */
const ENDS = 200_000;
/**
 * Goes from where the scrollbar is, of `bar` pixels, to where the rows are, of `rows` pixels, or back with these two the
 * other way around. It is the same at the ends, and what is between them is made to fit.
 */
export function across(at: number, bar: number, rows: number): number {
  if (at <= ENDS) return at;
  if (at >= bar - ENDS) return rows - (bar - at);
  return ENDS + ((at - ENDS) * (rows - 2 * ENDS)) / (bar - 2 * ENDS);
}
export const nearEnd = (at: number, of: number): boolean => at <= ENDS || at >= of - ENDS;
