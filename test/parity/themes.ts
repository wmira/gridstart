/** Themes put together at random: every parameter comes to the same in both grids, and so do the sizes and colours that go by them. */
import { dice } from './layout';

type Lib = Record<string, any>;
interface Side { api: any; host: HTMLElement; lib: Lib }
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const THEMES = ['themeQuartz', 'themeAlpine', 'themeBalham', 'themeMaterial'];
const PARTS = ['colorSchemeLight', 'colorSchemeLightWarm', 'colorSchemeLightCold', 'colorSchemeDark', 'colorSchemeDarkWarm', 'colorSchemeDarkBlue', 'colorSchemeVariable', 'buttonStyleBase', 'buttonStyleQuartz', 'buttonStyleAlpine', 'buttonStyleBalham',
  'inputStyleBase', 'inputStyleBordered', 'inputStyleUnderlined', 'tabStyleBase', 'tabStyleQuartz', 'tabStyleMaterial', 'tabStyleAlpine', 'tabStyleRolodex', 'columnDropStyleBordered', 'columnDropStylePlain', 'checkboxStyleDefault'];
const COLOURS = ['red', '#123456', 'rgb(1 2 3 / 0.4)', { ref: 'accentColor' }, { ref: 'foregroundColor', mix: 0.3 }, { ref: 'accentColor', mix: 0.55, onto: 'backgroundColor' }, 'var(--ag-text-color)'];
const LENGTHS = [0, 1, 3, 7, '5px', '1.5em', { ref: 'spacing' }, { calc: 'spacing * 2 + 1px' }, { calc: 'max(iconSize, spacing*2) - 3px' }];
const BORDERS = [true, false, { width: 2 }, { style: 'dashed', color: 'red' }, { color: { ref: 'accentColor', mix: 0.5 }, width: { ref: 'spacing' } }, 'dotted 3px blue', { ref: 'wrapperBorder' }];
const SHADOWS = [false, { radius: 3 }, { offsetX: 1, offsetY: 2, radius: 3, spread: 4, color: 'red' }, [{ radius: 2 }, { spread: 1, color: { ref: 'accentColor' } }], '0 0 4px green', { ref: 'popupShadow' }];
const FONTS = ['monospace', 'Segoe UI', ['Comic Sans MS', 'serif'], { googleFont: 'Open Sans' }, [{ googleFont: 'Inter' }, 'sans-serif'], 'Arial, sans-serif'];
const WAYS: [RegExp, readonly any[], string][] = [
  [/colorscheme$/i, ['light', 'dark'], 'colorScheme'], [/color$/i, COLOURS, 'color'], [/scale$/i, [0.5, 1, 1.75], 'scale'], [/borderstyle$/i, ['solid', 'dashed'], 'borderTopStyle'], [/border$/i, BORDERS, 'borderLeft'],
  [/shadow$/i, SHADOWS, 'boxShadow'], [/image$/i, [], ''], [/fontfamily$/i, FONTS, 'fontFamily'], [/fontweight$/i, [300, 'bold', 650], 'fontWeight'], [/duration$/i, [0, 0.4, '100ms'], 'transitionDuration'], [/scrollbarwidth$/i, ['thin', 'auto'], 'scrollbarWidth'], [/./, LENGTHS, 'width'],
];
const way = (p: string) => WAYS.find(([end]) => end.test(p))!;
const css = (p: string) => `--ag-${p.replace(/[A-Z]|\d+/g, (c) => `-${c.toLowerCase()}`)}`;
/** Others refer to these, which then cannot refer to anything. */
const BASE = new Set(['accentColor', 'foregroundColor', 'backgroundColor', 'textColor', 'spacing', 'iconSize', 'wrapperBorder', 'popupShadow', 'borderWidth', 'borderColor']);
/** Parts of what AG Grid shows that are not there in ours, or not yet. */
const LEFT_OUT = /^(formula|note|toolbar|calculatedColumn|rangeSelectionChart|advancedFilter|find|chart|colorPicker|filterToolPanel|pillButton|cellSpan)/;

/** What every parameter comes to where the grid is. */
function values({ host }: Side, params: string[]): Record<string, string> {
  const probe = document.createElement('div');
  probe.style.position = 'absolute';
  host.querySelector('.ag-root-wrapper')!.append(probe);
  const at = getComputedStyle(probe);
  const all: Record<string, string> = {};
  for (const p of params) {
    const [, , property] = way(p);
    if (property === '') continue;
    if (property === 'scale') { all[p] = getComputedStyle(probe).getPropertyValue(css(p)).trim(); continue; }
    (probe.style as any)[property] = `var(${css(p)})`;
    all[p] = property === 'borderLeft' ? `${at.borderLeftStyle} ${at.borderLeftWidth} ${at.borderLeftColor}` : (at as any)[property];
    (probe.style as any)[property] = '';
  }
  probe.remove();
  return all;
}
const say = (el: Element | null, ...of: string[]) => { if (!el) return 'none'; const at = getComputedStyle(el); return of.map((k) => `${k} ${(at as any)[k]}`).join('; '); };
/** What there is to see. */
/** AG Grid goes on with the line below the header as wide as in its first theme. */
function look({ api, host }: Side, first: boolean): Record<string, unknown> {
  const root = host.querySelector('.ag-root-wrapper')!;
  const one = (s: string) => host.querySelector(s);
  const TEXT = ['color', 'fontFamily', 'fontSize', 'fontWeight'];
  const height = (s: string) => Math.round(one(s)?.getBoundingClientRect().height ?? -1);
  const inner = (s: string) => { const el = one(s) as HTMLElement | null; if (!el) return 'none'; const range = document.createRange(); range.selectNodeContents(el); return Math.round(range.getBoundingClientRect().left - el.getBoundingClientRect().left); };
  return {
    root: say(root, 'borderLeftStyle', 'borderLeftWidth', 'borderLeftColor', 'borderTopLeftRadius', 'backgroundColor', 'colorScheme'),
    headerBack: say([one('.ag-header')!, ...host.querySelectorAll('.ag-header *')].find((e) => !/^(rgba\(0, 0, 0, 0\)|transparent)$/.test(getComputedStyle(e).backgroundColor)) ?? null, 'backgroundColor'),
    header: say(one('.ag-header'), ...TEXT, 'borderBottomStyle', 'borderBottomWidth'), headerHeight: first ? height('.ag-header') : height('.ag-header-cell[col-id="a"]'),
    row: say(one('.ag-row[row-index="0"]'), ...TEXT, 'backgroundColor'), odd: say(one('.ag-row[row-index="1"]'), 'backgroundColor'),
    heights: api.getRenderedNodes().slice(0, 3).map((n: any) => `${n.rowHeight} ${n.rowTop}`), padding: inner('.ag-row[row-index="0"] .ag-cell[col-id="a"]'), headerPadding: inner('.ag-header-cell[col-id="a"] .ag-header-cell-text') === 0 ? 0 : 1,
    pinned: `${height('.ag-row[row-index="t-0"]')} ${say(one('.ag-row[row-index="t-0"]'), ...TEXT, 'backgroundColor')}`,
    lines: Math.round(parseFloat(getComputedStyle(one('.ag-row[row-index="0"] .ag-cell[col-id="a"]')!).lineHeight)),
  };
}

async function run(libs: Lib[], seed: number): Promise<{ failed: string | null }> {
  const r = dice(seed + 120000);
  const options = { ...(r.chance(0.2) ? { rowHeight: 20 + r.int(60) } : {}), ...(r.chance(0.2) ? { headerHeight: 20 + r.int(60) } : {}) };
  // the parameters there are, as AG Grid gives them on its own grid
  const known = (lib: Lib) => Object.keys(Object.assign({}, ...Object.values(lib.themeQuartz._getModeParams?.() ?? {}), ...Object.values(lib.themeMaterial._getModeParams?.() ?? {}))) as string[];
  const all = known(libs[0]).filter((p) => !LEFT_OUT.test(p));
  if (all.length < 150) return { failed: `only ${all.length} parameters found` };
  const some = () => Object.fromEntries(Array.from({ length: 1 + r.int(12) }, () => { const p = r.pick(r.chance(0.3) ? ['spacing', 'fontSize', 'iconSize', 'rowHeight', 'headerHeight', 'accentColor', 'foregroundColor', 'backgroundColor', 'borderColor', 'rowBorder', 'headerRowBorder', 'pinnedRowBorder', 'fontFamily', 'cellFontSize'] : all); const vs = way(p)[1].filter((v) => !BASE.has(p) || !/ref|calc|var\(/.test(JSON.stringify(v))).filter((v) => v !== '1.5em' || !/(fontSize|rowHeight|spacing)$/i.test(p)); return [p, vs.length > 0 ? r.pick(vs as any[]) : undefined]; }).filter(([, v]) => v !== undefined));
  type Step = [string, ...any[]];
  const recipe = (): { from: string; steps: Step[] } => ({ from: r.pick(THEMES), steps: Array.from({ length: r.int(4) }, (): Step => (r.chance(0.35) ? ['withPart', r.pick(PARTS)] : r.chance(0.1) ? ['withoutPart', r.pick(['inputStyle', 'tabStyle', 'buttonStyle'])] : ['withParams', some(), ...(r.chance(0.3) ? [r.pick(['dark', 'light', 'own'])] : [])])) });
  const cook = (lib: Lib, { from, steps }: ReturnType<typeof recipe>) => steps.reduce((t, [what, x, mode]) => (what === 'withPart' ? t.withPart(lib[x]) : t[what](x, ...(mode ? [mode] : []))), lib[from]);
  const box = document.createElement('div');
  box.style.cssText = 'display:flex;gap:8px';
  document.body.append(box);
  let made = recipe();
  const sides: Side[] = libs.map((lib) => {
    const host = document.createElement('div');
    host.style.cssText = 'width:560px;height:420px';
    // apart from the other's styles
    const apart = document.createElement('div');
    apart.style.flex = 'none';
    const frame = document.createElement('div');
    frame.className = 'ag-theme-mode';
    frame.append(host);
    apart.attachShadow({ mode: 'open' }).append(frame);
    box.append(apart);
    return { lib, host, api: lib.createGrid(host, { theme: cook(lib, made), animateRows: false, columnDefs: [{ field: 'a', width: 150 }, { field: 'b', width: 120 }], rowData: Array.from({ length: 30 }, (_, i) => ({ a: `a${i}`, b: i })), pinnedTopRowData: [{ a: 'top' }], ...options }) };
  });
  const history = [`options ${JSON.stringify(options)}`];
  let failed: string | null = null;
  for (let k = 0; k < 6 && failed === null; k++) {
    if (k > 0) {
      const kind = r.int(4);
      if (kind === 0) { const mode = r.pick(['dark', 'light', 'dark-blue', 'own', '']); for (const { host } of sides) host.parentElement!.dataset.agThemeMode = mode; history.push(`mode ${mode}`); }
      else if (kind === 1) {
        // from the page's own styles, around the grid
        const p = r.pick(['spacing', 'accentColor', 'rowHeight', 'headerHeight', 'fontSize', 'backgroundColor', 'rowBorder']);
        const v = { spacing: '11px', accentColor: 'lime', rowHeight: '33px', headerHeight: '61px', fontSize: '17px', backgroundColor: 'beige', rowBorder: 'solid 4px red' }[p]!;
        const inside = r.chance(0.5);
        for (const { host } of sides) (inside ? host : box).style.setProperty(css(p), v);
        history.push(`page ${p}: ${v} ${inside}`);
      } else { made = recipe(); history.push('another theme'); for (const { api, lib } of sides) api.setGridOption('theme', cook(lib, made)); }
    }
    if (k === 0 || history.at(-1) === 'another theme') history.push(JSON.stringify(made));
    let theirs: any, ours: any, different: string[] = [];
    // either learns of new sizes a while later
    for (let tries = 0; tries < 8 && (tries === 0 || different.length > 0); tries++) {
      await wait(80);
      [theirs, ours] = sides.map((s) => ({ ...values(s, all), ...look(s, k === 0) }));
      different = Object.keys(theirs).filter((x) => JSON.stringify(theirs[x]) !== JSON.stringify(ours[x]));
    }
    if (different.length > 0) failed = `${history.join('\n  ')}\n${different.slice(0, 12).map((x) => `  ${x}\n    AG Grid   ${JSON.stringify(theirs[x])}\n    gridstart ${JSON.stringify(ours[x])}`).join('\n')}\n  ${different.length} in all`;
  }
  for (const { api } of sides) api.destroy();
  if (failed === null && sides[1].host.getAttributeNames().join() !== 'style') failed = `left behind on the host: ${sides[1].host.outerHTML.slice(0, 200)}`;
  box.remove();
  return { failed };
}

export async function themes(libs: Lib[], from: number, count = 12) {
  const results: { name: string; failed: string | null }[] = [];
  for (let seed = from; seed < from + count; seed++) results.push({ name: `seed ${seed}`, ...(await run(libs, seed)) });
  return results;
}
