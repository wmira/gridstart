/** What functions of the page that make totals are given, and what they find in the groups while they run, on two grids one after the other. */
import { dice } from './layout';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const ids = (nodes: any[] | null | undefined): string => (nodes ?? []).map((n) => n.id.replace('row-group-', '#')).join();
const passing = (node: any): any[] => node.childrenAfterFilter.flatMap((x: any) => (x.group ? passing(x) : [x]));

async function play(lib: Lib, seed: number, steps: number): Promise<{ name: string; state: string[] }[]> {
  const r = dice(seed + 900);
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:900px;background:#fff';
  document.body.replaceChildren(host);
  const pivotMode = r.chance(0.3);
  const unbalanced = r.chance(0.5);
  let next = 0;
  const make = (id = `r${next++}`) => ({ id, g: unbalanced && r.chance(0.2) ? null : r.pick(['a', 'b', 'c']), h: r.chance(0.25) ? null : r.pick(['x', 'y']), k: r.pick(['k', 'l']), q: r.int(50), p: r.chance(0.2) ? null : r.int(30) });
  let rows = Array.from({ length: r.pick([4, 12, 20]) }, () => make());
  // a total starts with how many it is made of, so that it stays short a level up
  const given = (p: any): string => `${p.values.length}<${p.values.map((v: any) => (v == null ? '-' : String(v).split('<')[0])).join()}|${ids(p.aggregatedChildren)}`;
  const found = (p: any): string => {
    // while pivoting the total of a column only follows what is in it
    if (pivotMode) return `${p.values.length}`;
    const sum = (nodes: any[]) => nodes.reduce((s, x) => s + x.data.q, 0);
    return `${p.values.length}<${sum(p.rowNode.allLeafChildren)} ${sum(passing(p.rowNode))} ${ids(p.rowNode.childrenAfterGroup)}`;
  };
  const options: any = { pivotMode, ...(unbalanced && { groupAllowUnbalanced: true }), ...(!pivotMode && r.chance(0.4) && { suppressAggFilteredOnly: true }), ...(r.chance(0.3) && { grandTotalRow: 'bottom' }), ...(r.chance(0.3) && { groupTotalRow: 'bottom' }) };
  const api = lib.createGrid(host, {
    theme: 'legacy', animateRows: false, groupDefaultExpanded: -1, getRowId: (p: any) => p.data.id, rowData: rows,
    columnDefs: [{ field: 'g', rowGroup: true }, { field: 'h', rowGroup: r.chance(0.7) }, { field: 'k', pivot: pivotMode }, { field: 'q', filter: 'agNumberColumnFilter' }, { colId: 'given', field: 'p', aggFunc: given }, { colId: 'found', field: 'q', aggFunc: found }],
    ...options,
  });
  const out: { name: string; state: string[] }[] = [];
  const totals = (n: any) => JSON.stringify(Object.entries(n.aggData ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)));
  const look = (name: string) => {
    const state: string[] = [];
    // AG Grid also makes totals for groups that the filter left empty
    const tell = (n: any) => { if (n.group && passing(n).length > 0) state.push(`${n.id} ${totals(n)} after ${ids(n.childrenAfterFilter)} / ${ids(n.childrenAfterGroup)}`); };
    api.forEachNodeAfterFilter(tell);
    const grand = api.getDisplayedRowCount() > 0 ? api.getDisplayedRowAtIndex(api.getDisplayedRowCount() - 1) : null;
    if (options.grandTotalRow && grand?.footer) state.push(`total ${totals(grand)}`);
    out.push({ name, state });
  };
  await wait(60);
  look(`at first, ${JSON.stringify(options)}`);
  for (let i = 0; i < steps; i++) {
    let name: string;
    const kind = r.int(10);
    if (kind < 3) {
      const model = r.chance(0.3) ? null : { q: { filterType: 'number', type: 'greaterThan', filter: r.int(45) } };
      name = `filter ${JSON.stringify(model)}`;
      api.setFilterModel(model);
    } else if (kind < 5 && rows.length > 0) {
      const shown: any[] = [];
      api.forEachNodeAfterFilter((n: any) => { if (!n.group) shown.push(n); });
      const [x, value] = [r.int(1000), r.int(50)];
      name = 'nothing';
      if (shown.length > 0) { const node = shown[x % shown.length]; name = `${node.id} p = ${value}`; node.setDataValue('given', value); }
    } else {
      const gone = rows.filter(() => r.chance(0.15));
      const update = rows.filter((x) => !gone.includes(x) && r.chance(0.3)).map((x) => make(x.id));
      const add = Array.from({ length: r.int(4) }, () => make());
      rows = [...rows.filter((x) => !gone.includes(x)).map((x) => update.find((u) => u.id === x.id) ?? x), ...add];
      name = `rows +${add.map((x) => x.id)} -${gone.map((x) => x.id)} ~${update.map((x) => x.id)}`;
      api.applyTransaction({ add, update, remove: gone.map((x) => ({ id: x.id })) });
    }
    await wait(20);
    look(name);
  }
  api.destroy();
  return out;
}

export async function customTotals(libs: Lib[], from: number, runs: number, steps: number): Promise<{ name: string; failed: string | null }[]> {
  const out: { name: string; failed: string | null }[] = [];
  for (let seed = from; seed < from + runs; seed++) {
    let failed: string | null = null;
    try {
      const [a, b] = [await play(libs[0], seed, steps), await play(libs[1], seed, steps)];
      const k = a.findIndex((s, i) => JSON.stringify(s) !== JSON.stringify(b[i]));
      if (k >= 0) {
        const all = Array.from({ length: Math.max(a[k].state.length, b[k].state.length) }, (_, i) => i).filter((i) => a[k].state[i] !== b[k].state[i]).slice(0, 3);
        failed = `step ${k}, ${a[k].name}\n${all.map((i) => `    ag:  ${a[k].state[i]}\n    own: ${b[k].state[i]}`).join('\n')}\n  ${a[0].name}\n  after: ${a.slice(Math.max(1, k - 5), k).map((s) => s.name).join('\n         ')}`;
      }
    } catch (e) { failed = `threw ${(e as Error).stack ?? e}`; }
    out.push({ name: `run ${seed}`, failed });
  }
  return out;
}
