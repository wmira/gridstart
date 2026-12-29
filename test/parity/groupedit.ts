/** New values for groups, by code, typed in, pasted and undone, on two grids one after the other, each going through the whole run by itself. */
import { dice } from './layout';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
type Dice = ReturnType<typeof dice>;
const frame = () => new Promise((ok) => requestAnimationFrame(ok));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

const near = (v: any): any => (typeof v === 'number' ? (Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 + 0 : String(v)) : typeof v === 'bigint' ? `${v}n` : v && typeof v === 'object' ? near(v.value ?? null) : v);
const say = (v: any): string => JSON.stringify(near(v)) ?? 'undefined';

const WAYS = ['uniform', 'percentage', 'increment', 'overwrite'] as const;
const FUNCS = ['sum', 'sum', 'avg', 'avg', 'count', 'min', 'max', 'first', 'last', 'twice', null];
/** What a column says about edits of its groups. */
function setter(r: Dice): any {
  const own = { ...(r.chance(0.4) && { precision: r.pick([0, 1, 2, false]) }), ...(r.chance(0.1) && { getValue: (p: any) => (p.node.group ? p.node.allChildrenCount : p.data.w) }),
    ...(r.chance(0.1) && { setValue: (p: any) => p.node.setDataValue(p.column, typeof p.value === 'number' ? Math.max(0, p.value) : p.value, 'data') }) };
  const entry = (): any => r.pick([...WAYS, ...WAYS, true, false, null, undefined, { distribution: r.pick(WAYS), ...own }, { ...own }, (p: any) => p.aggregatedChildren.length > 0 && p.aggregatedChildren[0].setDataValue(p.column, p.newValue, 'data')]);
  const k = r.int(10);
  if (k < 2) return r.pick([undefined, true, true, false]);
  if (k < 6) return { distribution: r.pick([...WAYS, true, undefined]), ...own, ...(r.chance(0.3) && { default: entry() }) };
  if (k < 9) return { distribution: Object.fromEntries(FUNCS.filter((f) => f !== null && r.chance(0.6)).map((f) => [f, entry()])), ...own, ...(r.chance(0.5) && { default: entry() }) };
  return (p: any) => { let any = false; for (const n of p.aggregatedChildren) any = n.setDataValue(p.column, p.newValue, 'data') || any; return any; };
}

async function play(lib: Lib, seed: number, steps: number): Promise<{ name: string; state: string[] }[]> {
  const r = dice(seed + 400);
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:900px;background:#fff';
  document.body.replaceChildren(host);
  const pivot = r.chance(0.2);
  const levels = r.pick([['g'], ['g', 'h'], ['g', 'h']]);
  const n = r.pick([5, 12, 25]);
  const row = (i: number) => ({ id: `r${i}`, g: r.pick(['a', 'b', 'c']), h: r.pick(['x', 'y']), k: r.pick(['k', 'l']), w: 1 + r.int(5), q: r.chance(0.12) ? null : r.int(60) - 10, p: r.chance(0.12) ? null : r.int(400) / 4, m: r.int(9) });
  const rowData = Array.from({ length: n }, (_, i) => row(i));
  const value = (field: string): any => {
    const groupRowValueSetter = setter(r);
    const def: any = { field, width: 110, filter: 'agNumberColumnFilter', editable: r.chance(0.6), aggFunc: r.pick(FUNCS) ?? undefined, ...(groupRowValueSetter !== undefined && { groupRowValueSetter }) };
    const can = r.pick([true, true, true, false, undefined, (p: any) => p.node.level === 0]);
    if (can !== undefined) def.groupRowEditable = can;
    if (r.chance(0.2)) def.cellEditorParams = r.pick([{ precision: 1 }, { step: 1 }, { step: 0.5 }]);
    // AG Grid keeps values for groups that nothing was said about, though a total goes before them
    if (can === undefined && groupRowValueSetter === undefined) def.groupRowEditable = false;
    return def;
  };
  const columnDefs = [
    ...['g', 'h', 'k'].map((field): any => ({ field, width: 70, rowGroup: levels.includes(field), pivot: pivot && field === 'k', filter: 'agTextColumnFilter' })), { field: 'w', width: 60 }, value('q'), value('p'), value('m'),
  ];
  // of a function of the page AG Grid says that its totals can be edited with `true`, and then does nothing
  for (const c of columnDefs) if (c.aggFunc === 'twice' && c.groupRowValueSetter && /true/.test(JSON.stringify(c.groupRowValueSetter))) c.aggFunc = 'sum';
  const options: any = { ...(!pivot && r.chance(0.3) && { suppressAggFilteredOnly: true }), ...(!pivot && r.chance(0.2) && { groupAggFiltering: true }), ...(r.chance(0.3) && { groupTotalRow: 'bottom' }), ...(r.chance(0.3) && { grandTotalRow: 'bottom' }), ...(r.chance(0.1) && { readOnlyEdit: true }) };
  const events: string[] = [];
  const api = lib.createGrid(host, {
    theme: 'legacy', rowHeight: 20, headerHeight: 30, animateRows: false, groupDefaultExpanded: -1, getRowId: (p: any) => p.data.id, columnDefs, rowData, undoRedoCellEditing: true, undoRedoCellEditingLimit: 20, pivotMode: pivot,
    suppressColumnVirtualisation: true, suppressRowVirtualisation: true, suppressGroupRowsSticky: true, cellSelection: true, aggFuncs: { twice: (p: any) => p.values.reduce((s: number, v: any) => s + (near(v) ?? 0), 0) * 2 }, ...options,
  });
  for (const type of ['cellValueChanged', 'cellEditRequest']) api.addEventListener(type, (e: any) => events.push(`${type} ${e.node.id} ${e.column.getColId()} ${say(e.oldValue)}>${say(e.newValue)} ${e.source} ${e.rowIndex}`));
  for (const type of ['undoStarted', 'undoEnded', 'redoStarted', 'redoEnded', 'cellEditingStarted', 'cellEditingStopped']) api.addEventListener(type, (e: any) => events.push(`${type} ${e.node?.id ?? ''}`));
  const settle = async () => { await wait(40); await frame(); await frame(); };
  await wait(400);
  events.length = 0;

  const lines = (): any[] => Array.from({ length: api.getDisplayedRowCount() }, (_, i) => api.getDisplayedRowAtIndex(i));
  const cols = (): string[] => (pivot ? (api.getPivotResultColumns() ?? []).map((c: any) => c.getColId()) : ['q', 'p', 'm']);
  const amount = (): any => r.pick([r.int(300), r.int(300), r.int(100) - 50, r.int(4000) / 16, r.int(1000) / 7, 0, null, null, undefined, '12']);
  const out: { name: string; state: string[] }[] = [];
  const look = (name: string) => {
    const all: any[] = [];
    api.forEachNode((x: any) => all.push(x));
    const at = all.length === 0 ? null : all[r.int(all.length)];
    const col = cols().length === 0 ? null : r.pick(cols());
    const groups = lines().filter((x) => x.group);
    out.push({ name, state: [
      ...events.splice(0), `undo ${api.getCurrentUndoSize()} ${api.getCurrentRedoSize()}`,
      ...all.filter((x) => !x.group).map((x) => `${x.id} ${say(x.data.q)} ${say(x.data.p)} ${say(x.data.m)}`).sort(), `lines ${lines().map((x) => x.id)}`,
      ...groups.map((x) => `${x.id} ${cols().map((c) => say(x.aggData?.[c]))}`), ...groups.map((x) => `can ${x.id} ${cols().map((c) => api.getColumn(c).isCellEditable(x))}`),
      `made of ${at?.id} ${col} ${at?.getAggregatedChildren(col).map((x: any) => x.id)} / ${at?.getAggregatedChildren(null, true).map((x: any) => x.id)}`,
    ] });
  };
  const told = (x: any) => JSON.stringify(x, (_, v) => (typeof v === 'function' ? String(v).replace(/\s+/g, ' ').slice(0, 60) : v === undefined ? 'undefined' : v));
  look(`at first, ${told(options)} ${pivot ? 'pivoting ' : ''}${columnDefs.slice(4).map(told).join(' ')}`);
  const press = (el: Element, key: string, extra = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key, bubbles: true, cancelable: true, ...extra }));
  const cell = (index: number, col: string) => host.querySelector(`[row-index="${index}"] [col-id="${CSS.escape(col)}"]`);
  for (let i = 0; i < steps; i++) {
    const kind = r.int(20);
    const [x, y, z] = [r.int(1000), r.int(1000), r.int(1000)];
    const all = lines();
    const groups = all.filter((g) => g.group);
    const node = r.chance(0.8) && groups.length > 0 ? groups[x % groups.length] : all[x % all.length];
    const col = cols()[y % cols().length];
    let name = 'nothing';
    if (all.length > 0 && col !== undefined) {
      if (kind < 7) {
        const [v, source] = [amount(), r.pick([undefined, undefined, 'mine'])];
        name = `${node.id} ${col} = ${say(v)} (${source})`;
        events.push(`returned ${node.setDataValue(col, v, source)}`);
      } else if (kind < 10) {
        const text = r.pick([String(r.int(200)), String(r.int(900) / 8), '']);
        const cancel = r.chance(0.15);
        name = `${node.id} ${col} typed ${text}${cancel ? ' and left' : ''}`;
        api.startEditingCell({ rowIndex: node.rowIndex, colKey: col });
        await wait(25);
        const el = host.querySelector<HTMLInputElement>('.ag-cell-inline-editing input');
        // a total a hair below 43.8 is cut to 43.7, and which side it falls on is up to the order of adding
        const total = Number(node.aggData?.[col]);
        const digits = api.getColumn(col)?.getColDef().cellEditorParams?.precision;
        const step = 10 ** -digits;
        const near = el && el.value !== '' && digits != null && Math.abs(total - Math.round(total / step) * step) < 1e-9 && Math.abs(total - Number(el.value)) < step * 1.001;
        if (el) { events.push(`editor has ${el.value === '' ? '' : say(near ? total : Number(el.value))}`); el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); }
        api.stopEditing(cancel);
      } else if (kind === 10 || kind === 11) {
        name = 'undo';
        // AG Grid falls over the rows that are gone
        try { api.undoCellEditing(); } catch { break; }
      }
      else if (kind === 12) { name = 'redo'; try { api.redoCellEditing(); } catch { break; } } else if (kind < 16) {
        const [from, down] = [x % all.length, z % 4];
        const to = Math.min(all.length - 1, from + down);
        api.clearCellSelection();
        api.addCellRange({ rowStartIndex: from, rowEndIndex: to, columns: [col] });
        api.setFocusedCell(from, col);
        await wait(25);
        const el = cell(from, col);
        const what = r.pick(['Delete', 'd', 'v']);
        const text = Array.from({ length: 1 + r.int(3) }, () => String(r.int(100))).join('\n');
        name = `${what}${what === 'v' ? ` ${JSON.stringify(text)}` : ''} on ${from}-${to} ${col}`;
        if (!el) name += ' which is not there';
        // copied down, AG Grid takes a sum of nothing for 0
        else if (what === 'd' && all[from].group && near(all[from].aggData?.[col] ?? null) === null) name += ' which is blank';
        else if (what !== 'v') press(el, what, what === 'd' ? { ctrlKey: true } : {});
        else {
          Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => text, writeText: async () => {} } });
          api.pasteFromClipboard();
          await wait(60);
        }
      } else if (kind === 16) {
        const model = r.pick([null, null, { q: { filterType: 'number', type: 'greaterThan', filter: r.int(40) } }, { g: { filterType: 'text', type: 'notEqual', filter: r.pick(['a', 'b']) } }, { w: { filterType: 'number', type: 'lessThan', filter: 4 } }]);
        name = `filter ${JSON.stringify(model)}`;
        api.setFilterModel(model);
      } else if (kind === 17) {
        const sort = r.pick(['asc', 'desc', null]);
        name = `sort ${col} ${sort}`;
        api.applyColumnState({ state: [{ colId: col, sort }], defaultState: { sort: null } });
      } else if (kind === 18) {
        name = `open or close ${node.id}`;
        if (node.group && !node.footer && node.isExpandable()) node.setExpanded(!node.expanded);
      } else {
        const update = [0, 1].map(() => ({ ...row(r.int(n)) }));
        name = `rows ${JSON.stringify(update)}`;
        api.applyTransaction({ update: update[0].id === update[1].id ? update.slice(1) : update });
      }
    }
    await settle();
    look(name);
  }
  api.destroy();
  return out;
}

export async function groupEdits(libs: Lib[], from: number, runs: number, steps: number): Promise<{ name: string; failed: string | null }[]> {
  const out: { name: string; failed: string | null }[] = [];
  for (let seed = from; seed < from + runs; seed++) {
    let failed: string | null = null;
    try {
      const [a, b] = [await play(libs[0], seed, steps), await play(libs[1], seed, steps)];
      const k = a.findIndex((s, i) => i < b.length && JSON.stringify(s) !== JSON.stringify(b[i]));
      if (k >= 0) {
        const at = a[k].name !== b[k].name ? -1 : a[k].state.findIndex((l, i) => l !== b[k].state[i]);
        const lines = Math.max(a[k].state.length, b[k].state.length);
        const all = Array.from({ length: lines }, (_, i) => i).filter((i) => a[k].state[i] !== b[k].state[i]).slice(0, 6);
        failed = `step ${k - 1}, ${a[k].name}${at < 0 ? ` or ${b[k].name}` : ''}\n${all.map((i) => `    ag:  ${a[k].state[i]}\n    own: ${b[k].state[i]}`).join('\n').replaceAll('row-group-', '#')}\n  ${a[0].name}\n  after: ${a.slice(Math.max(1, k - 6), k).map((s) => s.name).join('\n         ')}`;
      }
      // a run on its own is told in full
      if (failed !== null && runs === 1) for (const [who, s] of [['before', a[k - 1]], ['ag', a[k]], ['own', b[k]]] as const) failed += `\n  ${who}: ${s.state.join(' | ').replaceAll('row-group-', '#')}`;
    } catch (e) { failed = `threw ${(e as Error).stack ?? e}`; }
    out.push({ name: `run ${seed}`, failed });
  }
  return out;
}
