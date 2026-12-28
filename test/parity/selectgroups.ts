/**
 * Selecting in groups has no counterpart in AG Grid Community either: here a plain model says who is selected.
 * `enterprise.mjs` compares it with AG Grid Enterprise itself, for those with a licence key.
 */
import { createGrid, type GridApi, type RowNode } from '../../src/index';

const frame = () => new Promise((ok) => requestAnimationFrame(ok));
const settle = async () => { await new Promise((ok) => setTimeout(ok, 15)); await frame(); await frame(); };
function dice(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (n: number) => Math.floor(next() * n);
  return { int, chance: (p: number) => next() < p, pick: <X,>(xs: readonly X[]): X => xs[int(xs.length)] };
}
interface Data { id: string; a: string; b: string; n: number }
type Groups = 'self' | 'descendants' | 'filteredDescendants';
type State = boolean | undefined;

async function run(seed: number, steps: number): Promise<string | null> {
  const r = dice(seed);
  let made = 0;
  const make = (): Data => ({ id: `r${made++}`, a: r.pick(['x', 'y', 'z']), b: r.pick(['p', 'q']), n: r.int(20) });
  // ── the model
  const rows = new Map(Array.from({ length: [5, 16, 50][seed % 3] }, () => { const d = make(); return [d.id, d] as const; }));
  let keys: ('a' | 'b')[] = r.pick([['a'], ['a', 'b']]);
  let min: number | null = null;
  let groups: Groups = r.pick(['self', 'descendants', 'filteredDescendants']);
  let picky = r.chance(0.4);
  let inAuto = r.chance(0.5);
  let on = new Set<string>();
  const can = (d: Data) => !picky || d.n % 4 !== 0;
  const passes = (d: Data) => min === null || d.n > min;
  const pathOf = (d: Data, depth: number) => 'row-group' + keys.slice(0, depth).map((k) => `-${k}-${d[k]}`).join('');
  const under = (id: string, all: boolean) => [...rows.values()].filter((d) => (all || passes(d)) && keys.some((_, i) => pathOf(d, i + 1) === id));
  const isGroup = (id: string) => id.startsWith('row-group');
  const cascades = () => groups !== 'self';
  const stateOf = (id: string): State => {
    if (!isGroup(id) || !cascades()) return on.has(id);
    // rows the filter hides count as well, just as in Community's own code for this
    const those = under(id, true).filter(can);
    const k = those.filter((d) => on.has(d.id)).length;
    return k === 0 ? false : k === those.length ? true : undefined;
  };
  const allowed = (id: string) => (isGroup(id) ? !cascades() || under(id, true).some(can) : can(rows.get(id)!));
  const reach = (id: string) => (isGroup(id) && cascades() ? under(id, groups === 'descendants').filter(can).map((d) => d.id) : allowed(id) ? [id] : []);
  const put = (ids: string[], yes: boolean) => { for (const id of ids) if (yes) on.add(id); else on.delete(id); };
  /** Nothing else stays selected, except what a group stands for: that includes rows the filter hides. */
  const only = (id: string) => { const those = new Set(isGroup(id) && cascades() ? under(id, true).map((d) => d.id) : [id]); on = new Set([...on].filter((x) => those.has(x))); };
  const groupIds = () => new Set([...rows.values()].flatMap((d) => keys.map((_, i) => pathOf(d, i + 1))));
  /** What is gone or may no longer be selected is not. */
  const prune = () => { const g = groupIds(); on = new Set([...on].filter((id) => (isGroup(id) ? !cascades() && g.has(id) : rows.has(id) && can(rows.get(id)!)))); };

  // ── the grid
  const host = document.createElement('div');
  host.style.cssText = 'width:600px;height:460px';
  document.body.append(host);
  const errors: string[] = [];
  const isRowSelectable = (node: RowNode<Data>) => node.group || can(node.data!);
  const selection = () => ({ mode: 'multiRow' as const, enableClickSelection: true, groupSelects: groups, checkboxLocation: inAuto ? 'autoGroupColumn' as const : 'selectionColumn' as const, ...(picky ? { isRowSelectable } : {}) });
  const told = new Map<string, State>();
  let changes = 0;
  const api: GridApi<Data> = createGrid<Data>(host, {
    rowHeight: 30, getRowId: (p) => p.data.id, groupDefaultExpanded: r.pick([0, 1, -1]), rowSelection: selection(), rowData: [...rows.values()],
    columnDefs: [{ field: 'a', rowGroup: keys.includes('a'), hide: true }, { field: 'b', rowGroup: keys.includes('b'), hide: true }, { field: 'id' }, { field: 'n', filter: 'agNumberColumnFilter', aggFunc: 'sum' }],
    onRowSelected: (e: any) => { told.set(e.node.id, e.node.isSelected()); }, onSelectionChanged: () => { changes++; },
  });
  await settle();
  const history: string[] = [`${groups} by ${keys}${picky ? ', picky' : ''}${inAuto ? ', boxes in the group column' : ''}`];
  let quiet = true;
  const check = (): string | null => {
    const ids = api.getSelectedNodes().map((n) => n.id);
    const want = [...on].sort().join();
    if ([...ids].sort().join() !== want) return `selected ${[...ids].sort()}, not ${want}`;
    let bad: string | null = null;
    const counts = { on: 0, off: 0 };
    api.forEachNodeAfterFilter((n) => {
      const id = n.id!;
      if (n.isSelected() !== stateOf(id)) bad ??= `${id} is ${n.isSelected()}, not ${stateOf(id)}`;
      if (n.selectable !== allowed(id)) bad ??= `${id} selectable ${n.selectable}, not ${allowed(id)}`;
      // whoever only listens must have heard of every change
      if (quiet && told.has(id) && told.get(id) !== stateOf(id)) bad ??= `last event of ${id} said ${told.get(id)}, not ${stateOf(id)}`;
    });
    if (bad) return bad;
    const listed: string[] = [];
    api.forEachNode((n) => { listed.push(n.id!); });
    if (listed.sort().join() !== [...groupIds(), ...rows.keys()].sort().join()) return `forEachNode lists ${listed}`;
    for (const id of [...(cascades() ? [] : groupIds()), ...rows.keys()]) if (allowed(id)) counts[on.has(id) ? 'on' : 'off']++;
    const head = host.querySelector<HTMLInputElement>('.ag-header-select-all input')!;
    const all = counts.on === 0 ? 'o' : counts.off === 0 ? 'x' : '?';
    const looks = head.indeterminate ? '?' : head.checked ? 'x' : 'o';
    if (looks !== all) return `header shows ${looks}, not ${all} (${counts.on} on, ${counts.off} off)`;
    for (const el of host.querySelectorAll<HTMLElement>('.ag-row[row-id]')) {
      if (el.style.display === 'none') continue;
      const id = el.getAttribute('row-id')!;
      const state = stateOf(id);
      const boxes = el.querySelectorAll<HTMLInputElement>('.ag-selection-checkbox input');
      const box = boxes[0];
      if (boxes.length !== 1) return `${id} has ${boxes.length} boxes`;
      if (box.closest('.ag-cell')!.getAttribute('col-id') !== (inAuto && keys.length > 0 ? 'ag-Grid-AutoColumn' : 'ag-Grid-SelectionColumn')) return `${id} has its box in ${box.closest('.ag-cell')!.getAttribute('col-id')}`;
      if (el.classList.contains('ag-row-selected') !== (state === true)) return `${id} drawn ${el.className}, is ${state}`;
      if (box.checked !== (state === true) || box.indeterminate !== (state === undefined) || box.disabled !== !allowed(id)) return `${id} box checked ${box.checked} partly ${box.indeterminate} disabled ${box.disabled}, is ${state}`;
    }
    // the shortest way to say it covers the same rows, and names no group along with something in it
    const best = api.getBestCostNodeSelection().map((n) => n.id!);
    if (cascades() && min === null) {
      const covered = best.flatMap((id) => (isGroup(id) ? under(id, true).filter(can).map((d) => d.id) : [id]));
      if (covered.sort().join() !== want) return `best cost ${best} covers ${covered}`;
      for (const g of best.filter(isGroup)) if (best.some((x) => x !== g && x.startsWith(`${g}-`))) return `best cost ${best}`;
      for (const g of groupIds()) if (stateOf(g) === true && !best.some((x) => x === g || g.startsWith(`${x}-`))) return `best cost ${best} leaves out ${g}`;
    }
    return null;
  };
  let failed = check();
  const line = () => { const n = api.getDisplayedRowCount(); return n === 0 ? null : r.int(Math.min(n, 13)); };
  for (let k = 0; k < steps && failed === null; k++) {
    const kind = r.int(16);
    const at = line();
    const node = at === null ? undefined : api.getDisplayedRowAtIndex(at)!;
    const el = at === null ? null : host.querySelector(`.ag-row[row-index="${at}"]`);
    const id = node?.id ?? '';
    const before = new Set(on);
    const n = changes;
    quiet = true;
    let does = 'nothing';
    if (kind < 3 && el) {
      does = `box of ${id}`;
      const partly = stateOf(id) === undefined && groups === 'filteredDescendants';
      // rows in sight that cannot be selected count as not selected
      const yes = partly ? under(id, false).some((d) => !on.has(d.id)) : stateOf(id) !== true;
      put(reach(id), yes);
      el.querySelector<HTMLElement>('.ag-selection-checkbox input')!.click();
    } else if (kind < 5 && el) {
      const ctrlKey = r.chance(0.5);
      does = `click ${id}${ctrlKey ? ' with ctrl' : ''}`;
      if (allowed(id)) {
        // a plain click takes a partly selected group back when all of it that is in sight is selected
        const back = groups === 'filteredDescendants' && stateOf(id) === undefined && under(id, false).every((d) => on.has(d.id));
        const yes = ctrlKey ? stateOf(id) !== true : !back;
        if (yes && !ctrlKey) only(id);
        put(reach(id), yes);
      }
      el.querySelector('.ag-cell[col-id="n"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey }));
    } else if (kind === 5 && node) {
      const [yes, clear] = [r.chance(0.7), r.chance(0.3)];
      does = `${id} setSelected ${yes} ${clear}`;
      const those = reach(id);
      if (yes && clear) only(id);
      put(those, yes);
      node.setSelected(yes, clear);
    } else if (kind === 6) {
      const mode = r.pick(['all', 'filtered'] as const);
      const yes = r.chance(0.5);
      does = `${yes ? 'select' : 'deselect'} ${mode}`;
      const seen = [...rows.values()].filter((d) => mode === 'all' || passes(d));
      const ids = seen.map((d) => d.id).concat(cascades() ? [] : seen.flatMap((d) => keys.map((_, i) => pathOf(d, i + 1)))).filter((x) => allowed(x));
      if (yes) put(ids, true);
      else if (mode === 'all') on.clear();
      else put(ids, false);
      if (yes) api.selectAll(mode); else api.deselectAll(mode);
    } else if (kind === 7) {
      does = 'header box';
      const ids = [...(cascades() ? [] : groupIds()), ...rows.keys()].filter(allowed);
      const full = ids.length > 0 && ids.every((x) => on.has(x));
      if (full) on.clear(); else put(ids, true);
      host.querySelector<HTMLElement>('.ag-header-select-all input')!.click();
    } else if (kind < 11) {
      const some = [...rows.keys()].filter(() => r.chance(0.12));
      const remove = r.chance(0.5) ? some.splice(0, 3) : [];
      const update = some.map((x) => (r.chance(0.5) ? { ...rows.get(x)!, n: r.int(20) } : { ...make(), id: x }));
      const add = r.chance(0.5) ? [make(), make()] : [];
      does = `transaction -${remove} ~${JSON.stringify(update)} +${JSON.stringify(add)}`;
      for (const x of remove) rows.delete(x);
      for (const d of [...update, ...add]) rows.set(d.id, d);
      prune();
      quiet = remove.length === 0;
      api.applyTransaction({ remove: remove.map((x) => ({ id: x }) as Data), update, add });
    } else if (kind === 11) {
      const [x] = [...rows.keys()].filter(() => r.chance(0.2));
      if (x) { const v = r.int(20); does = `${x} set to ${v}`; rows.set(x, { ...rows.get(x)!, n: v }); prune(); api.getRowNode(x)!.setDataValue('n', v); api.refreshClientSideRowModel('group'); }
    } else if (kind === 12) {
      min = r.chance(0.4) ? null : r.int(14);
      does = `filter ${min}`;
      api.setFilterModel(min === null ? null : { n: { filterType: 'number', type: 'greaterThan', filter: min } });
    } else if (kind === 13 && node) {
      const open = r.chance(0.7);
      does = `${id} open ${open}`;
      node.setExpanded(open);
    } else if (kind === 14 && r.chance(0.4)) {
      keys = r.pick([['a'], ['a', 'b'], ['b', 'a'], ['b']] as ('a' | 'b')[][]);
      does = `group by ${keys}`;
      // a group that is there before and after is the same group
      prune();
      quiet = false;
      api.setRowGroupColumns(keys);
    } else if (kind === 15 && r.chance(0.5)) {
      const next = r.pick(['self', 'descendants', 'filteredDescendants'] as const);
      if (next !== groups) on.clear();
      groups = next;
      if (r.chance(0.5)) picky = !picky;
      if (r.chance(0.5)) inAuto = !inAuto;
      does = `${groups}${picky ? ', picky' : ''}${inAuto ? ', boxes in the group column' : ''}`;
      prune();
      quiet = false;
      api.setGridOption('rowSelection', selection());
    }
    history.push(does);
    await settle();
    if (!quiet) told.clear();
    // a group that comes back after it ran out of rows is another one
    const there = groupIds();
    for (const x of told.keys()) if (isGroup(x) && !there.has(x)) told.delete(x);
    failed = check();
    const same = before.size === on.size && [...before].every((x) => on.has(x));
    if (!failed && !same && changes === n) failed = 'no selectionChanged';
    if (failed) failed = `step ${k}: ${failed}\n  after: ${history.slice(0, 1)} … ${history.slice(-6).join('\n         ')}`;
  }
  api.destroy();
  host.remove();
  return failed;
}

/** Cases the random runs seldom come across. */
async function one(options: object, act: (api: GridApi<Data>, host: HTMLElement) => string | null | Promise<string | null>): Promise<string | null> {
  const host = document.createElement('div');
  host.style.cssText = 'width:600px;height:460px';
  document.body.append(host);
  const rowData = [['r0', 'x', 1], ['r1', 'x', 2], ['r2', 'y', 9], ['r3', 'y', 8], ['r4', 'z', 9], ['r5', 'z', 9]].map(([id, a, n]) => ({ id, a, b: 'p', n }) as Data);
  const api = createGrid<Data>(host, { rowHeight: 30, getRowId: (p) => p.data.id, rowData, columnDefs: [{ field: 'a', rowGroup: true, hide: true }, { field: 'id' }, { field: 'n', filter: 'agNumberColumnFilter' }], ...options });
  await settle();
  const failed = await act(api, host);
  api.destroy();
  host.remove();
  return failed;
}
const chosen = (api: GridApi<Data>) => api.getSelectedNodes().map((n) => n.id).sort().join();
const is = (got: string, want: string) => (got === want ? null : `selected ${got}, not ${want}`);
const click = (host: HTMLElement, id: string, keys = {}, inside = '.ag-cell[col-id="n"]') => { host.querySelector(`.ag-row[row-id="${id}"] ${inside}`)!.dispatchEvent(new MouseEvent('click', { bubbles: true, ...keys })); };
const rowSelection = (groupSelects: Groups, more = {}) => ({ rowSelection: { mode: 'multiRow' as const, enableClickSelection: true, groupSelects, ...more } });
const cases: [string, () => Promise<string | null>][] = [
  ['a selected group that loses its last rows behind the filter', () => one(rowSelection('self'), async (api) => {
    api.selectAll();
    api.setFilterModel({ n: { filterType: 'number', type: 'greaterThan', filter: 5 } });
    await settle();
    const before = is(chosen(api), 'r0,r1,r2,r3,r4,r5,row-group-a-x,row-group-a-y,row-group-a-z');
    api.applyTransaction({ remove: [{ id: 'r0' }, { id: 'r1' }] as Data[] });
    await settle();
    return before ?? is(chosen(api), 'r2,r3,r4,r5,row-group-a-y,row-group-a-z');
  })],
  ['a range over a closed group takes the rows in it', () => one({ ...rowSelection('descendants'), groupDefaultExpanded: 1 }, async (api, host) => {
    api.getRowNode('row-group-a-y')!.setExpanded(false);
    await settle();
    click(host, 'r1');
    click(host, 'r4', { shiftKey: true });
    return is(chosen(api), 'r1,r2,r3,r4');
  })],
  ['a range of lines when groups only stand for themselves', () => one(rowSelection('self'), (api, host) => {
    click(host, 'row-group-a-x');
    click(host, 'row-group-a-y', { shiftKey: true });
    return is(chosen(api), 'row-group-a-x,row-group-a-y');
  })],
  ['opening a group does not select it', () => one(rowSelection('descendants'), async (api, host) => {
    click(host, 'row-group-a-x', {}, '.ag-group-toggle');
    await settle();
    return is(chosen(api), '') ?? (api.getRowNode('row-group-a-x')!.expanded ? null : 'still closed');
  })],
  ['one row at a time next to groups', () => one({ rowSelection: { mode: 'singleRow', enableClickSelection: true }, groupDefaultExpanded: 1 }, (api, host) => {
    click(host, 'r1');
    click(host, 'row-group-a-y');
    const group = is(chosen(api), 'row-group-a-y');
    click(host, 'r4');
    return group ?? is(chosen(api), 'r4');
  })],
];

export const selectGroups = async (from: number, runs = 24, steps = 60): Promise<{ name: string; failed: string | null }[]> => [
  ...await Promise.all(cases.map(async ([name, test]) => ({ name, failed: await test().catch((e) => `threw ${e.stack ?? e}`) }))),
  ...await Promise.all(Array.from({ length: runs }, async (_, i) => ({ name: `run ${from + i}`, failed: await run(from + i, steps).catch((e) => `threw ${e.stack ?? e}`) }))),
];
