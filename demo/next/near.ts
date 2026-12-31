import type { Grid } from 'gridnext';
import { HOT } from '../market';

/** The ids of the rows around those in view, for `changes`: there are too many contracts to see much of a change to any of them. */
export function follow() {
  let first = 0, near: string[] = [], looked = -Infinity, asking = false;
  return {
    /** For the grid's option of that name. */
    drawn: (info: { first: number }) => { first = info.first; },
    of(grid: Grid): string[] {
      if (!asking && performance.now() - looked > 200) {
        asking = true;
        looked = performance.now();
        const from = Math.max(0, first - HOT / 2);
        // the rows are in the worker, so this is known a little later; a grid that was closed meanwhile never tells
        void grid.lines(from, from + HOT).then((lines) => { near = lines.flatMap((l) => l.key ?? []); asking = false; });
      }
      return near;
    },
  };
}
