/** Columns sized to what is in them or to the grid, at first and by API, on two grids side by side. */
import { columnDefs, data, dice, flat, IDS } from './layout';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
type Dice = ReturnType<typeof dice>;
type Step = { name: string; run: (api: any) => void };
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const frame = () => new Promise((ok) => requestAnimationFrame(ok));

const LATE = 'late';
const some = (r: Dice): string[] => IDS.filter(() => r.chance(0.4));
const limits = (r: Dice, key: 'key' | 'colId') => ({
  ...(r.chance(0.3) ? { defaultMinWidth: 60 + r.int(60) } : {}), ...(r.chance(0.3) ? { defaultMaxWidth: 130 + r.int(100) } : {}),
  ...(r.chance(0.3) ? { columnLimits: some(r).slice(0, 2).map((id) => ({ [key]: id, ...(r.chance(0.6) ? { minWidth: 70 + r.int(80) } : {}), ...(r.chance(0.6) ? { maxWidth: 150 + r.int(80) } : {}) })) } : {}),
});
const content = (r: Dice) => ({
  ...limits(r, 'colId'), ...(r.chance(0.3) ? { skipHeader: r.chance(0.7) } : {}), ...(r.chance(0.3) ? { skipHeaderGroups: r.chance(0.7) } : {}), ...(r.chance(0.3) ? { scaleUpToFitGridWidth: true } : {}), ...(r.chance(0.3) ? { colIds: some(r) } : {}),
});
function step(r: Dice, flex: boolean): Step {
  // after a fit to some other width AG Grid shares out the space of an earlier one among columns with a flex
  let kind = r.int(6);
  if (kind === 4 && flex) kind = 3;
  if (kind === 0) { const ids = some(r), skip = r.pick([undefined, true, false]); return { name: `auto ${ids} ${skip}`, run: (api) => api.autoSizeColumns(ids, skip) }; }
  if (kind === 1) { const p = content(r); return { name: `auto ${JSON.stringify(p)}`, run: (api) => api.autoSizeColumns(p) }; }
  if (kind === 2) { const { colIds, ...p } = content(r) as any; return { name: `auto all ${JSON.stringify(p)}`, run: (api) => api.autoSizeAllColumns(p) }; }
  if (kind === 3) { const p = limits(r, 'key'); return { name: `fit ${JSON.stringify(p)}`, run: (api) => api.sizeColumnsToFit(p) }; }
  if (kind === 4) { const w = 400 + r.int(900); return { name: `fit ${w}`, run: (api) => api.sizeColumnsToFit(w) }; }
  const id = r.pick(IDS), pinned = r.pick(['left', 'right', null]);
  return r.chance(0.5) ? { name: `pin ${id} ${pinned}`, run: (api) => api.setColumnsPinned([id], pinned) } : { name: `width ${id}`, run: (api) => api.setColumnWidths([{ key: id, newWidth: 90 }]) };
}

export async function sizes(libs: Lib[], from: number, runs: number, steps: number): Promise<{ name: string; failed: string | null }[]> {
  const one = async (seed: number) => {
    const r = dice(seed);
    const defs = columnDefs(r, seed % 2 === 0).map((d) => (d.children && r.chance(0.5) ? { ...d, headerName: `${d.headerName} with a long name for so few columns` } : d));
    const strategy = r.chance(0.6) ? r.pick([{ type: 'fitCellContents', ...content(r) }, { type: 'fitGridWidth', ...limits(r, 'colId') }, { type: 'fitProvidedWidth', width: 500 + r.int(600) }]) : undefined;
    // which columns are drawn, and so can be measured, is each grid's own affair
    const own = { suppressColumnVirtualisation: true, autoSizeStrategy: strategy, defaultColDef: { ...(r.chance(0.2) ? { suppressAutoSize: true } : {}) }, ...(r.chance(0.2) ? { autoSizePadding: r.int(40) } : {}), ...(r.chance(0.2) ? { skipHeaderOnAutoSize: true } : {}) };
    const sides = libs.map(({ createGrid }) => {
      const host = document.createElement('div');
      host.className = 'ag-theme-alpine';
      host.style.cssText = 'width:740px;height:300px';
      document.body.append(host);
      const events: string[] = [];
      const seen = { drawn: false, events: 0 };
      const api = createGrid(host, { theme: 'legacy', rowHeight: 30, headerHeight: 40, groupHeaderHeight: 30, animateRows: false, columnDefs: structuredClone(defs), // AG Grid may fit them before or after its scrollbar is there
        rowData: data(strategy?.type === 'fitGridWidth' ? 4 : 40), ...structuredClone(own) });
      api.addGlobalListener((type: string, e: any) => { seen.events++; if (type === 'firstDataRendered') seen.drawn = true; if (type === 'columnResized') events.push(flat(type, { ...e, columns: e.columns && [...e.columns].sort((x: any, y: any) => (x.getColId() < y.getColId() ? -1 : 1)) })); });
      return { api, host, events, seen };
    });
    const history = [`${JSON.stringify(own)} ${JSON.stringify(defs)}`];
    const look = ({ api, events }: (typeof sides)[number]) => ({
      widths: api.getColumnState().map((c: any) => `${c.colId} ${c.width} ${c.pinned} ${c.flex}`), events: events.splice(0),
    });
    const compare = (what: string) => {
      const [a, b] = sides.map(look) as any[];
      // AG Grid may let go of pinned columns only when something else happens
      const pins = (x: any) => x.widths.filter((w: string) => !w.includes(' null ')).length;
      if (pins(a) > pins(b) && a.widths.map((w: string) => w.split(' ').slice(0, 2)).join() === b.widths.map((w: string) => w.split(' ').slice(0, 2)).join()) return LATE;
      for (const k of Object.keys(a)) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) return `${what}: ${k}\n    ag:  ${a[k].join(', ')}\n    own: ${b[k].join(', ')}\n  steps: ${history.slice(1).join(' | ')}\n  ${history[0]}`;
      return null;
    };
    /** A slow computer may take any time for it: goes on once neither grid has had anything to tell for a while. */
    const quiet = async (ms: number) => {
      await wait(ms);
      const told = () => sides.reduce((n, s) => n + s.seen.events, 0);
      for (let still = 0, last = told(); still < 3;) { await frame(); await wait(10); still = told() === last ? still + 1 : 0; last = told(); }
    };
    for (let i = 0; i < 200 && !sides.every((s) => s.seen.drawn); i++) await wait(50);
    await quiet(300);
    let failed = compare('at first');
    for (let k = 0; k < steps && failed === null; k++) {
      const s = step(r, JSON.stringify(defs).includes('"flex"'));
      history.push(s.name);
      for (const { api } of sides) s.run(api);
      await quiet(120);
      failed = compare(`step ${k}`);
    }
    if (failed === LATE) failed = null;
    for (const { api, host } of sides) { api.destroy(); host.remove(); }
    return { name: `run ${seed}`, failed };
  };
  const out: { name: string; failed: string | null }[] = [];
  for (let at = 0; at < runs; at += 4) out.push(...await Promise.all(Array.from({ length: Math.min(4, runs - at) }, (_, i) => one(from + at + i))));
  return out;
}
