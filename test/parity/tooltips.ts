/** Tooltips with a real mouse and real keys: when they show and hide, what they say, where they are, and what the page is asked and told. Each grid plays the whole run by itself. */
import { input } from './focus';
import { dice } from './layout';

type Lib = { createGrid: (host: HTMLElement, options: any) => any };
const frame = () => new Promise((ok) => requestAnimationFrame(ok));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const W = 760, H = 330, SHOW = 240, SWITCH = 200, HIDE = 1060;
const mouse = (type: string, x: number, y: number) => input('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
const CODES: Record<string, number> = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Tab: 9, Escape: 27, Shift: 16 };
async function press(key: string): Promise<void> {
  const all = { key, code: key, windowsVirtualKeyCode: CODES[key] };
  await input('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...all });
  await input('Input.dispatchKeyEvent', { type: 'keyUp', ...all });
}

async function play(lib: Lib, seed: number, steps: number, full: boolean): Promise<{ name: string; state: string }[]> {
  const r = dice(seed + 91000);
  const host = document.createElement('div');
  host.className = 'ag-theme-alpine';
  host.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px;background:#fff`;
  document.body.replaceChildren(host);
  let log: string[] = [];
  const says = (p: any) => `${p.location} ${JSON.stringify(p.value)} ${p.valueFormatted ?? null} ${p.column?.getColId?.() ?? p.column?.getGroupId?.()} ${p.colDef?.headerName ?? p.colDef?.field} ${p.rowIndex} ${p.data?.id} ${p.node?.id} ${p.context?.mine}`;
  class Tip {
    el = document.createElement('div');
    init(p: any) { log.push(`init ${says(p)} ${typeof p.hideTooltipCallback} ${p.extra ?? ''} ${p.own ?? ''}`); this.el.innerHTML = `<b>${p.value}</b> <button style="width:40px">go</button>`; this.el.querySelector('button')!.onclick = p.hideTooltipCallback; this.el.style.cssText = 'width:120px;height:44px;background:#fe8'; }
    getGui() { return this.el; }
  }
  class Slow extends Tip { override init(p: any): any { super.init(p); return wait(30); } }
  const long = 'a rather long text that does not fit';
  const rows = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, a: `a${i}`, b: i * 3, c: i % 3 ? long : `c${i}`, d: i % 4 ? i : null, e: `e${i % 2}`, deep: { x: i % 5 ? `x${i}` : '' }, g: `g${i % 3}` }));
  const kinds: (() => any)[] = [
    () => ({ tooltipField: r.pick(['a', 'b', 'c', 'deep.x']) }),
    () => ({ tooltipValueGetter: (p: any) => { log.push(`getter ${says(p)}`); return p.value == null ? null : `got ${p.value}`; } }),
    () => ({ tooltip: true }), () => ({ tooltip: false, tooltipField: 'a' }), () => ({ tooltip: 'always this' }),
    () => ({ tooltip: (p: any) => { log.push(`tip ${says(p)}`); const n = browser ? Number(p.data?.id.slice(1) ?? 1) : p.rowIndex; return n % 3 === 0 ? undefined : { toString: () => `an object ${n}` }; } }),
    () => ({ tooltipField: 'deep.x', tooltipValueGetter: () => 'fallback' }), () => ({}), () => ({ tooltipComponent: Tip }),
  ];
  const shown: (() => any)[] = [() => ({}), () => ({}), () => ({ tooltipComponent: Tip, ...(r.chance(0.5) ? { tooltipComponentParams: r.chance(0.5) ? { extra: 1 } : (p: any) => ({ extra: `f${p.value}` }) } : {}) }), () => ({ tooltipComponent: 'mine' }), () => ({ tooltipComponent: Slow }),
    () => ({ tooltipComponentSelector: (p: any) => (p.rowIndex % 2 ? { component: Tip, params: { own: 2 } } : undefined) })];
  const heads: (() => any)[] = [() => ({}), () => ({ headerTooltip: 'about this' }), () => ({ headerTooltip: true }), () => ({ headerTooltip: false, headerTooltipValueGetter: () => 'no' }), () => ({ headerTooltip: 'x', headerTooltipValueGetter: (p: any) => { log.push(`head ${says(p)}`); return r2.empty ? null : 'by getter'; } }), () => ({ headerTooltip: (p: any) => { log.push(`headfn ${says(p)}`); return `${p.value}!`; } })];
  const asks = r.chance(0.5) ? undefined : () => r2.empty;
  const looks: (() => any)[] = [() => ({}), () => ({}), () => ({ valueFormatter: (p: any) => (p.value == null ? '' : `<${p.value}>`) }), () => ({ cellRenderer: (p: any) => `<i>${p.value}</i>` }),
    () => ({ cellRenderer: (p: any) => { p.setTooltip(`renderer ${p.value}`, asks); return `${p.value}`; } })];
  const r2 = { empty: r.chance(0.4) };
  const col = (field: string, more: any = {}) => ({ field, width: 40 + r.int(80), editable: true, ...r.pick(kinds)(), ...r.pick(shown)(), ...r.pick(heads)(), ...r.pick(looks)(), ...more });
  const byFocus = r.chance(0.25), useful = r.chance(0.35), browser = r.chance(0.12), track = r.chance(0.3), cut = r.chance(0.3), grouped = full && r.chance(0.6), wide = grouped && r.chance(0.5);
  const how = { byFocus, useful, browser, track, cut, grouped, wide };
  const errors = (p: any) => (String(p.value ?? '').length > 4 ? ['too long', 'really'] : null);
  const api = lib.createGrid(host, {
    rowData: rows.map((x) => ({ ...x, deep: { ...x.deep } })), getRowId: (p: any) => p.data.id, theme: 'legacy', context: { mine: 7 }, components: { mine: Tip }, animateRows: false, defaultColDef: { suppressHeaderMenuButton: true }, suppressColumnVirtualisation: true, tooltipShowDelay: SHOW, tooltipSwitchShowDelay: SWITCH, tooltipHideDelay: HIDE, invalidEditValueMode: r.chance(0.5) ? 'block' : 'revert',
    ...(byFocus ? { tooltipTrigger: 'focus' } : {}), ...(useful ? { tooltipInteraction: true } : {}), ...(browser ? { enableBrowserTooltips: true } : {}), ...(track ? { tooltipMouseTrack: true } : {}), ...(cut ? { tooltipShowMode: 'whenTruncated' } : {}),
    ...(grouped ? { groupDefaultExpanded: -1, ...(wide ? { groupDisplayType: 'groupRows', ...(r.chance(0.4) ? { groupRowRendererParams: { innerRenderer: (p: any) => p.value } } : {}) } : { autoGroupColumnDef: { width: 130, ...r.pick(kinds)(), ...r.pick(heads)() } }) } : {}),
    columnDefs: [
      col('a', { cellEditorParams: { getValidationErrors: errors }, valueFormatter: undefined }), { headerName: 'Both', groupId: 'both', ...(r.chance(0.6) ? { headerTooltip: r.pick(['about both', true, (p: any) => { log.push(`group ${says(p)}`); return 'both!'; }]) } : {}), children: [col('b', grouped ? { aggFunc: 'sum' } : {}), col('c')] },
      col('d'), col('e'), col('deep.x', { colId: 'x' }), ...(grouped ? [{ field: 'g', rowGroup: true, hide: true, ...r.pick(kinds)(), ...r.pick(shown)() }] : [col('g')]),
    ],
    onTooltipShow: (e: any) => log.push(`show ${e.parentGui.getAttribute('col-id') ?? 'row'} ${e.tooltipGui.textContent}`), onTooltipHide: (e: any) => log.push(`hide ${e.parentGui.getAttribute('col-id') ?? 'row'}`),
    postProcessPopup: (p: any) => { if (p.type === 'tooltip') log.push(`popup ${p.column?.getColId?.()} ${p.rowNode?.id} ${p.eventSource?.getAttribute('col-id')} ${p.mouseEvent !== null}`); },
  });
  await wait(200);
  const out: { name: string; state: string }[] = [];
  const at = { x: W + 60, y: H + 60 };
  const tips = () => [...document.querySelectorAll<HTMLElement>('.ag-tooltip,.ag-tooltip-custom')].filter((el) => !el.classList.contains('ag-tooltip-hiding'));
  const state = () => {
    const zero = host.querySelector('.ag-root-wrapper')!.getBoundingClientRect();
    const seen = tips().map((el) => {
      const from = el.id ? host.querySelector(`[aria-describedby~="${el.id}"]`)?.getBoundingClientRect() : undefined;
      const b = el.getBoundingClientRect(), by = el.id ? [...host.querySelectorAll(`[aria-describedby~="${el.id}"]`)].map((x) => x.getAttribute('col-id') ?? 'row') : [];
      return `${[...el.classList].filter((c) => /tooltip/.test(c)).sort()} ${el.getAttribute('role')} "${el.textContent}" by ${by} at ${Math.round(b.left - zero.left)},${b.bottom > zero.bottom - 2 ? 'end' : Math.round(!byFocus || !from ? b.top - at.y : b.top > from.top ? b.top - from.bottom : b.bottom - from.top)} ${Math.round(b.width)}x${Math.round(b.height)}`;
    });
    const titles = browser ? [...host.querySelectorAll<HTMLElement>('.ag-cell[title],.ag-header-cell[title],.ag-header-group-cell[title]')].map((el) => `${el.closest('.ag-row')?.getAttribute('row-index') ?? 'head'} ${el.getAttribute('col-id')} ${el.title}`).sort() : [];
    // when AG Grid works out titles is its own business
    const wrote = browser ? log.filter((l) => !/^(getter|tip|head|headfn|group) /.test(l)) : log;
    log = [];
    const sort = api.getColumnState().filter((c: any) => c.sort).map((c: any) => `${c.colId} ${c.sort}`).join();
    return JSON.stringify({ sort, seen, titles, log: wrote });
  };
  const go = async (el: Element | null, u = 0.5, v = 0.5) => {
    if (!el) return;
    const { left, width } = el.getBoundingClientRect(), b = { left, width: Math.min(width, 600), top: 0, height: 0 };
    // cells are not all as high as their rows
    const { top, height } = (el.closest('.ag-row') ?? el).getBoundingClientRect();
    Object.assign(b, { top, height });
    Object.assign(at, { x: Math.round(b.left + 3 + (b.width - 6) * u), y: Math.round(b.top + 2 + (b.height - 4) * v) });
    await mouse('mouseMoved', at.x, at.y);
  };
  const COLS = ['a', 'b', 'c', 'd', 'e', 'x', ...(grouped ? wide ? [] : ['ag-Grid-AutoColumn'] : ['g'])];
  const cell = (i: number, c: string) => host.querySelector(`.ag-row[row-index="${i}"] .ag-cell[col-id="${c}"]`) ?? host.querySelector(`.ag-row[row-index="${i}"]`);
  const PAUSES: [string, number][] = [['soon', 20], ['shown', SHOW + 130], ['shown', SHOW + 130], ['shown', SHOW + 130], ['over', SHOW + HIDE + 200]];
  const make: (() => [string, () => Promise<void> | void])[] = [
    ...Array.from({ length: 5 }, () => (): [string, () => Promise<void>] => { const i = r.int(7), c = r.pick(COLS), u = r.next(), v = r.next(); return [`to ${i} ${c}`, () => go(cell(i, c), u, v)]; }),
    ...Array.from({ length: 2 }, () => (): [string, () => Promise<void>] => { const c = r.pick(COLS), u = r.next(); return [`to header ${c}`, () => go(host.querySelector(`.ag-header-cell[col-id="${c}"]`), u * 0.8)]; }),
    () => ['to group header', () => go(host.querySelector('.ag-header-group-cell'), 0.3)],
    () => ['away', async () => { Object.assign(at, { x: W + 50, y: H + 50 }); await mouse('mouseMoved', at.x, at.y); }],
    () => { const x = r.int(9) - 4, y = r.int(5) - 2; return [`by ${x},${y}`, async () => { at.x += x; at.y += y; await mouse('mouseMoved', at.x, at.y); }]; },
    () => ['press', async () => { await mouse('mousePressed', at.x, at.y); await mouse('mouseReleased', at.x, at.y); }],
    () => { const key = r.pick(['ArrowDown', 'ArrowRight', 'ArrowUp', 'Shift', 'Escape', 'Tab']); return [`key ${key}`, () => press(key)]; },
    () => { const i = r.int(12), k = r.pick(['a', 'b', 'd', 'e']), v = k === 'b' || k === 'd' ? r.int(50) : `v${r.int(50)}`; return [`set r${i} ${k}=${v}`, () => { if (!wide) api.getRowNode(`r${i}`).setDataValue(k, v); }]; },
    () => { const i = r.int(5), c = r.pick(COLS); return [`focus ${i} ${c}`, () => { if (cell(i, c)?.matches('.ag-cell')) { api.setFocusedCell(i, c); } }]; },
    ...(useful ? [0, 1, 2].map(() => (): [string, () => Promise<void>] => ['into it', async () => { const [el] = tips(); if (el) await go(el, 0.9, 0.9); }]) : []),
    () => { const i = r.int(4), v = r.pick(['ok', 'far too long']), end = r.pick(['open', 'open', 'stop']); return [`edit ${i} ${v} ${end}`, async () => {
      if (!cell(i, 'a')?.matches('.ag-cell')) return;
      api.startEditingCell({ rowIndex: i, colKey: 'a' }); await frame();
      const field = host.querySelector<HTMLInputElement>('.ag-cell-inline-editing input'); if (field) { field.value = v; field.dispatchEvent(new Event('input', { bubbles: true })); }
      await frame(); if (end === 'stop') { api.stopEditing(); await frame(); api.stopEditing(true); } }]; },
    () => ['stop editing', () => api.stopEditing(true)],
  ];
  for (let k = 0; k < steps; k++) {
    const [name, act] = r.pick(make)();
    const [when, ms] = r.pick(PAUSES);
    await act();
    await wait(ms);
    await frame();
    // it also asks about a cell that is about to be edited
    if (byFocus) log = log.filter((l, i) => !l.startsWith('popup') || log[i + 1]?.startsWith('show'));
    if (byFocus && name.startsWith('edit')) log = log.filter((l) => !/^(getter|tip) /.test(l));
    out.push({ name: `${name}, ${when}`, state: state() });
  }
  out[0].name += ` ${JSON.stringify(how)}`;
  await mouse('mouseMoved', W + 90, H + 90);
  await wait(30);
  api.destroy();
  log = [];
  return out;
}

export async function tooltips(libs: Lib[], from: number, runs: number, steps: number, full = false) {
  const out: { name: string; failed: string | null }[] = [];
  for (let i = from; i < from + runs; i++) {
    const seen = [];
    for (const lib of libs) seen.push(await play(lib, i, steps, full).catch((e) => [{ name: 'threw', state: String(e.stack) }]));
    const [ag, own] = seen;
    const k = ag.findIndex((x, n) => x.state !== own[n]?.state);
    const parts = (s = '{}') => { try { return JSON.parse(s); } catch { return { threw: s }; } };
    let failed: string | null = null;
    if (k >= 0) {
      const a = parts(ag[k].state), b = parts(own[k]?.state);
      failed = `step ${k}, ${ag[k].name} at ${JSON.stringify([a.at, b.at])}: ${Object.keys({ ...a, ...b }).filter((p) => JSON.stringify(a[p]) !== JSON.stringify(b[p])).map((p) => { const less = (x: any, y: any) => JSON.stringify(p === 'titles' && Array.isArray(x) && Array.isArray(y) ? x.filter((t) => !y.includes(t)) : x); return `${p}\n    ag:  ${less(a[p], b[p])}\n    own: ${less(b[p], a[p])}`; }).join('\n  ')}\n    ${ag[0].name.replace(/^[^{]*/, '')}\n    ${ag.slice(Math.max(0, k - 5), k).map((x) => x.name).join('; ')}`;
    }
    out.push({ name: `run ${i}`, failed });
  }
  return out;
}

/** What says something beside the cells: the columns panel, the pills of the drop zones, the set filter and menus. */
export async function tipsAround(libs: Lib[]) {
  const long = 'a rather long text that surely does not fit in there at all whatever the width is';
  const see = async (lib: Lib, more: any): Promise<string[]> => {
    const host = document.createElement('div');
    host.className = 'ag-theme-alpine';
    host.style.cssText = 'width:1000px;height:600px;position:fixed;left:0;top:0';
    document.body.replaceChildren(host);
    const out: string[] = [];
    class Tip {
      el = document.createElement('div');
      init({ api: _, context: __, column, colDef, ...rest }: any) { this.el.textContent = JSON.stringify([rest.location, rest.value, rest.valueFormatted, column?.getColId?.() ?? null, colDef?.field ?? null, Object.keys(rest).sort()]); }
      getGui() { return this.el; }
    }
    const api = lib.createGrid(host, {
      theme: 'legacy', tooltipShowDelay: 0, tooltipSwitchShowDelay: 0, ...(more.own ? { components: { agTooltipComponent: Tip } } : {}), ...more.options, rowGroupPanelShow: 'always', sideBar: { toolPanels: ['columns'], defaultToolPanel: 'columns' },
      columnDefs: [
        { field: 'a', headerName: long, enableRowGroup: true, headerTooltip: 'the head tip', filter: 'agSetColumnFilter', filterParams: { showTooltips: true } }, { field: 'b', rowGroup: true, enableRowGroup: true, headerTooltip: 'b tip' }, { field: 'c', rowGroup: true, tooltip: 'cell c' },
        { headerName: `Group ${long}`, headerTooltip: 'grouptip', children: [{ field: 'd', aggFunc: 'sum', enableValue: true, headerTooltip: (p: any) => `${p.location} ${p.value}` }] },
      ],
      rowData: [{ a: 'x', b: 'y', c: 'z', d: 1 }, { a: long, b: 'y', c: 'z', d: 1 }], getContextMenuItems: () => [{ name: 'one', tooltip: 'tip one' }, { name: long }, { name: 'dis', disabled: true, tooltip: 'why' }, { name: 'sub', tooltip: 'subtip', subMenu: [{ name: 'in' }] }],
    });
    await wait(200);
    const all = async (what: string, name: string) => {
      for (const el of document.querySelectorAll(what)) {
        const b = (el.querySelector(name) ?? el).getBoundingClientRect(), x = Math.round(b.left + Math.min(b.width / 2, 20)), y = Math.round(b.top + b.height / 2);
        await mouse('mouseMoved', x, y);
        await wait(70);
        const tip = [...document.querySelectorAll('.ag-tooltip,.ag-tooltip-custom')].find((t) => !t.classList.contains('ag-tooltip-hiding'));
        out.push(`${what} ${el.textContent!.trim().slice(0, 9)}: ${tip ? `${[...tip.classList].filter((c) => c.includes('tooltip')).sort()} ${tip.textContent} ${Math.abs(tip.getBoundingClientRect().top - y - 18) < 2}` : 'nothing'} ${(el.closest('[title]') as HTMLElement | null)?.title ?? ''}`);
        await mouse('mouseMoved', 990, 590);
        await wait(20);
      }
    };
    await all('.ag-column-select-column,.ag-column-select-column-group', '.ag-column-select-column-label');
    await all('.ag-column-drop-cell', '.ag-column-drop-cell-text');
    api.showColumnFilter('a');
    await wait(250);
    await all('.ag-set-filter-item', '.ag-checkbox-label');
    api.hidePopupMenu();
    api.showContextMenu({ rowNode: api.getDisplayedRowAtIndex(0), column: api.getColumn('d'), value: 1, x: 200, y: 200 });
    await wait(150);
    await all('.ag-menu-option', '.ag-menu-option-text');
    api.destroy();
    return out;
  };
  const results: { name: string; failed: string | null }[] = [];
  for (const [name, more] of Object.entries({ plain: {}, own: { own: true }, titles: { options: { enableBrowserTooltips: true } }, cut: { options: { tooltipShowMode: 'whenTruncated' } } })) {
    const [ag, own] = [await see(libs[0], more), await see(libs[1], more)].map((all) => all.map((s) => s.replace('(Selec', '(Select').replace(/\s+/g, ' ')));
    const short = (s = '') => s.replace(/^([^:]*?)\s\S*(?: \S*)*?: /, '$1: ');
    const k = ag.findIndex((s, i) => short(s) !== short(own[i]));
    results.push({ name: `around, ${name}`, failed: k < 0 && ag.length === own.length && ag.length > 12 ? null : `${ag.length} and ${own.length}\n    ag:  ${ag[k]}\n    own: ${own[k]}` });
  }
  return results;
}
