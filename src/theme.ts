import { drawn } from './icons';
import { warnOnce } from './warn';

/**
 * Themes as objects, with AG Grid's API and names for the parameters. A parameter is a CSS variable
 * on the grid, and one that the page sets with CSS around the grid counts for more.
 *
 * The default values of the parameters are those of AG Grid Community:
 * MIT License, Copyright (c) 2015-2026 AG GRID LTD. See THIRD-PARTY.md.
 */

type Ref = { ref: string; mix?: number; onto?: string };
type Border = { style?: string | Ref; width?: number | string | object; color?: string | Ref };
type Shadow = { offsetX?: number | string | object; offsetY?: number | string | object; radius?: number | string | object; spread?: number | string | object; color?: string | Ref; inset?: boolean };
type Font = string | { googleFont: string };
/** What a parameter can be. Which kind of value it takes goes by the end of its name, as in `accentColor` or `rowBorder`. */
export type ThemeValue = string | number | boolean | Ref | { calc: string } | Border | Shadow | Shadow[] | Font | Font[] | { svg: string } | { url: string };
export type ThemeParams = { [K in keyof typeof SHARED | keyof typeof CORE | 'primaryColor']?: ThemeValue } & { [param: string]: ThemeValue | undefined };
export interface PartOptions { feature?: string; params?: ThemeParams; modeParams?: Record<string, ThemeParams>; css?: string | (() => string); cssImports?: string[] }

const ref = (name: string, mix?: number, onto?: string): Ref => ({ ref: name, ...(mix === undefined ? {} : { mix }), ...(onto ? { onto } : {}) });
const calc = (expression: string) => ({ calc: expression });
const BACK = ref('backgroundColor'), FRONT = ref('foregroundColor'), ACCENT = ref('accentColor'), TEXT = ref('textColor');
const front = (mix: number) => ref('foregroundColor', mix), accent = (mix: number) => ref('accentColor', mix);
/** Some of the foreground in the background, so nothing shines through. */
const solid = (mix: number) => ref('foregroundColor', mix, 'backgroundColor');
const FONTS: Font[] = ['-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'Oxygen-Sans', 'Ubuntu', 'Cantarell', 'Helvetica Neue', 'sans-serif'];

const LIGHT = { backgroundColor: '#fff', foregroundColor: '#181d1f', borderColor: front(0.15), chromeBackgroundColor: solid(0.02), browserColorScheme: 'light' };
const DARK = {
  ...LIGHT, backgroundColor: 'hsl(217, 0%, 17%)', foregroundColor: '#FFF', chromeBackgroundColor: solid(0.05), browserColorScheme: 'dark', cellBatchEditTextColor: '#f3d0b3',
  rowHoverColor: accent(0.15), selectedRowBackgroundColor: accent(0.2), menuBackgroundColor: solid(0.1), popupShadow: '0 0px 20px #000A', cardShadow: '0 1px 4px 1px #000A',
  filterPanelApplyButtonColor: FRONT, columnPanelApplyButtonColor: FRONT, checkboxUncheckedBorderColor: solid(0.4), toggleButtonOffBackgroundColor: solid(0.4), rowBatchEditBackgroundColor: solid(0.1),
};
const DARK_BLUE = { ...DARK, backgroundColor: '#1f2836' };

const SHARED = {
  ...LIGHT, textColor: FRONT, accentColor: '#2196f3', rowHoverColor: accent(0.08), invalidColor: '#e02525', fontFamily: FONTS, subtleTextColor: ref('textColor', 0.5), borderWidth: 1, borderRadius: 4, spacing: 8,
  fontSize: 14, fontWeight: 400, focusShadow: { spread: 3, color: accent(0.5) }, focusErrorShadow: { spread: 3, color: ref('invalidColor', 0.5, 'backgroundColor') }, popupShadow: '0 0 16px #00000026',
  cardShadow: '0 1px 4px 1px #00000018', dropdownShadow: ref('cardShadow'), listItemHeight: calc('max(iconSize, dataFontSize) + widgetVerticalSpacing'),
  dragAndDropImageBackgroundColor: BACK, dragAndDropImageBorder: true, dragAndDropImageNotAllowedBorder: { color: ref('invalidColor', 0.5, 'dragAndDropImageBackgroundColor') }, dragAndDropImageShadow: ref('popupShadow'),
  iconSize: 16, iconColor: 'inherit', scrollbarThumbColor: 'unset', scrollbarTrackColor: 'unset', scrollbarWidth: 'unset',
  toggleButtonWidth: 28, toggleButtonHeight: 18, toggleButtonOnBackgroundColor: ACCENT, toggleButtonOffBackgroundColor: solid(0.3), toggleButtonSwitchBackgroundColor: BACK, toggleButtonSwitchInset: 2,
  tooltipBackgroundColor: ref('chromeBackgroundColor'), tooltipErrorBackgroundColor: ref('invalidColor', 0.1, 'backgroundColor'), tooltipTextColor: TEXT, tooltipErrorTextColor: ref('invalidColor'), tooltipBorder: true,
  tooltipErrorBorder: { color: ref('invalidColor', 0.25, 'backgroundColor') }, panelBackgroundColor: BACK, panelTitleBarHeight: ref('headerHeight'), panelTitleBarBackgroundColor: ref('headerBackgroundColor'),
  panelTitleBarIconColor: ref('headerTextColor'), panelTitleBarTextColor: ref('headerTextColor'), panelTitleBarFontFamily: ref('headerFontFamily'), panelTitleBarFontSize: ref('headerFontSize'),
  panelTitleBarFontWeight: ref('headerFontWeight'), panelTitleBarBorder: true, pickerFieldHeight: calc('max(iconSize, fontSize) + spacing * 2'), dialogShadow: ref('popupShadow'), dialogBorder: { color: front(0.2) },
  widgetContainerHorizontalPadding: calc('spacing * 1.5'), widgetContainerVerticalPadding: calc('spacing * 1.5'), widgetHorizontalSpacing: calc('spacing * 1.5'), widgetVerticalSpacing: ref('spacing'),
  dataFontSize: ref('fontSize'), headerBackgroundColor: ref('chromeBackgroundColor'), headerFontFamily: ref('fontFamily'), headerFontSize: ref('fontSize'), headerFontWeight: 500,
  // the first of these had this name before there were theme objects
  headerTextColor: 'var(--ag-header-foreground-color, var(--ag-text-color))', headerHeight: calc('max(iconSize, headerFontSize) + spacing * 4 * headerVerticalPaddingScale'), headerVerticalPaddingScale: 1,
  menuBorder: { color: front(0.2) }, menuBackgroundColor: solid(0.03), menuTextColor: solid(0.95), menuShadow: ref('popupShadow'), menuSeparatorColor: ref('borderColor'),
};

const CORE = {
  wrapperBorder: true, bodyScrollbarBorder: false, rowBorder: 'solid var(--ag-border-width) var(--ag-row-border-color, var(--ag-border-color))', headerRowBorder: true, footerRowBorder: ref('rowBorder'), grandTotalRowBorder: false,
  columnBorder: 'solid 1px transparent', headerColumnBorder: false, headerColumnBorderHeight: '100%', pinnedColumnBorder: true, pinnedRowBorder: true, sidePanelBorder: true, sideBarPanelWidth: 250,
  sideBarBackgroundColor: ref('chromeBackgroundColor'), sideButtonBarBackgroundColor: ref('sideBarBackgroundColor'), sideButtonBarTopPadding: 0, sideButtonSelectedUnderlineWidth: 2,
  sideButtonSelectedUnderlineColor: 'transparent', sideButtonSelectedUnderlineTransitionDuration: 0, sideButtonBackgroundColor: 'transparent', sideButtonTextColor: TEXT,
  sideButtonHoverBackgroundColor: ref('sideButtonBackgroundColor'), sideButtonHoverTextColor: ref('sideButtonTextColor'), sideButtonSelectedBackgroundColor: BACK, sideButtonSelectedTextColor: ref('sideButtonTextColor'),
  sideButtonBorder: 'solid 1px transparent', sideButtonSelectedBorder: true, sideButtonLeftPadding: ref('spacing'), sideButtonRightPadding: ref('spacing'), sideButtonVerticalPadding: calc('spacing * 3'),
  cellFontFamily: ref('fontFamily'), cellFontSize: ref('dataFontSize'), cellFontWeight: ref('fontWeight'), cellTextColor: TEXT, headerCellHoverBackgroundColor: 'transparent',
  headerCellMovingBackgroundColor: ref('headerCellHoverBackgroundColor'), headerCellBackgroundTransitionDuration: '0.2s', rangeSelectionBorderStyle: 'solid', rangeSelectionBorderColor: ACCENT,
  rangeSelectionBackgroundColor: accent(0.2), rangeSelectionHighlightColor: accent(0.5), rangeHeaderHighlightColor: ref('foregroundColor', 0.08, 'headerBackgroundColor'), columnHoverColor: accent(0.05),
  columnHeaderHoverColor: ref('columnHoverColor'), columnHeaderEditHighlightColor: accent(0.12), rowHeaderHoverColor: ref('rowHoverColor'), rowNumbersSelectedColor: accent(0.5), selectedRowBackgroundColor: accent(0.12), modalOverlayBackgroundColor: ref('backgroundColor', 0.66), dataBackgroundColor: BACK, oddRowBackgroundColor: ref('dataBackgroundColor'), wrapperBackgroundColor: BACK,
  wrapperBorderRadius: 8, cellHorizontalPadding: calc('spacing * 2 * cellHorizontalPaddingScale'), cellWidgetSpacing: calc('spacing * 1.5'), cellHorizontalPaddingScale: 1, autoHeightMinBodyHeight: 150,
  rowGroupIndentSize: calc('cellWidgetSpacing + iconSize'), valueChangeDeltaUpColor: '#43a047', valueChangeDeltaDownColor: '#e53935', valueChangeValueHighlightBackgroundColor: '#16a08580',
  rowHeight: calc('max(iconSize, cellFontSize) + spacing * 3.25 * rowVerticalPaddingScale'), rowVerticalPaddingScale: 1, paginationPanelHeight: calc('pickerFieldHeight + spacing * 1.25'), dragHandleColor: front(0.7),
  headerColumnResizeHandleHeight: '30%', headerColumnResizeHandleWidth: 2, headerColumnResizeHandleColor: ref('borderColor'), iconButtonColor: ref('iconColor'), iconButtonHoverColor: ref('iconButtonColor'),
  iconButtonHoverBackgroundColor: front(0.1), iconButtonActiveColor: ACCENT, iconButtonBackgroundColor: 'transparent', iconButtonBackgroundSpread: 4, iconButtonBorderRadius: 1, iconButtonActiveBackgroundColor: accent(0.28),
  iconButtonActiveIndicatorColor: ACCENT, filterPanelCardSubtleColor: ref('textColor', 0.7), filterPanelCardSubtleHoverColor: TEXT, setFilterIndentSize: ref('iconSize'), cellEditingBorder: { color: ACCENT }, cellEditingShadow: ref('cardShadow'),
  fullRowEditInvalidBackgroundColor: ref('invalidColor', 0.25, 'backgroundColor'), cellBatchEditBackgroundColor: 'rgba(220 181 139 / 16%)', cellBatchEditTextColor: '#422f00',
  rowBatchEditBackgroundColor: ref('cellBatchEditBackgroundColor'), rowBatchEditTextColor: ref('cellBatchEditTextColor'), columnSelectIndentSize: ref('iconSize'), toolPanelSeparatorBorder: true,
  columnDropCellBackgroundColor: front(0.07), columnDropCellTextColor: TEXT, columnDropCellDragHandleColor: TEXT, columnDropCellBorder: { color: front(0.13) }, selectCellBackgroundColor: front(0.07),
  selectCellBorder: { color: front(0.13) }, filterPanelApplyButtonColor: BACK, filterPanelApplyButtonBackgroundColor: ACCENT, columnPanelApplyButtonColor: BACK, columnPanelApplyButtonBackgroundColor: ACCENT,
  filterToolPanelGroupIndent: ref('spacing'), rowLoadingSkeletonEffectColor: front(0.15), statusBarLabelColor: FRONT, statusBarLabelFontWeight: 500, statusBarValueColor: FRONT, statusBarValueFontWeight: 500,
  pinnedSourceRowTextColor: TEXT, pinnedSourceRowBackgroundColor: ref('dataBackgroundColor'), pinnedSourceRowFontWeight: 600, pinnedRowFontWeight: 600, pinnedRowBackgroundColor: ref('dataBackgroundColor'), pinnedRowTextColor: TEXT, rowDragIndicatorColor: ref('rangeSelectionBorderColor'), rowDragIndicatorWidth: 2,
  columnDragIndicatorColor: ACCENT, columnDragIndicatorWidth: 2,
};

const BUTTON = {
  buttonTextColor: 'inherit', buttonFontWeight: 'normal', buttonBackgroundColor: 'transparent', buttonBorder: false, buttonBorderRadius: ref('borderRadius'), buttonHorizontalPadding: calc('spacing * 2'), buttonVerticalPadding: ref('spacing'),
  buttonHoverTextColor: ref('buttonTextColor'), buttonHoverBackgroundColor: ref('buttonBackgroundColor'), buttonHoverBorder: ref('buttonBorder'), buttonActiveTextColor: ref('buttonHoverTextColor'),
  buttonActiveBackgroundColor: ref('buttonHoverBackgroundColor'), buttonActiveBorder: ref('buttonHoverBorder'), buttonDisabledTextColor: ref('inputDisabledTextColor'), buttonDisabledBackgroundColor: ref('inputDisabledBackgroundColor'),
  buttonDisabledBorder: ref('inputDisabledBorder'),
};
const INPUT = {
  inputBackgroundColor: 'transparent', inputBorder: false, inputBorderRadius: 0, inputTextColor: TEXT, inputPlaceholderTextColor: ref('inputTextColor', 0.5), inputPaddingStart: 0,
  inputHeight: calc('max(iconSize, fontSize) + spacing * 2'), inputFocusBackgroundColor: ref('inputBackgroundColor'), inputFocusBorder: ref('inputBorder'), inputFocusShadow: 'none', inputFocusTextColor: ref('inputTextColor'),
  inputDisabledBackgroundColor: ref('inputBackgroundColor'), inputDisabledBorder: ref('inputBorder'), inputDisabledTextColor: ref('inputTextColor'), inputInvalidBackgroundColor: ref('inputBackgroundColor'),
  inputInvalidBorder: ref('inputBorder'), inputInvalidTextColor: ref('inputTextColor'), inputIconColor: ref('inputTextColor'), pickerButtonBorder: false, pickerButtonBorderRadius: ref('borderRadius'),
  pickerButtonFocusBorder: ref('inputFocusBorder'), pickerButtonBackgroundColor: BACK, pickerButtonFocusBackgroundColor: BACK, pickerListBorder: false, pickerListBackgroundColor: BACK,
};
const TAB = {
  tabBarBackgroundColor: 'transparent', tabBarHorizontalPadding: 0, tabBarTopPadding: 0, tabBackgroundColor: 'transparent', tabTextColor: TEXT, tabHorizontalPadding: ref('spacing'), tabTopPadding: ref('spacing'),
  tabBottomPadding: ref('spacing'), tabSpacing: 0, tabHoverBackgroundColor: ref('tabBackgroundColor'), tabHoverTextColor: ref('tabTextColor'), tabSelectedBackgroundColor: ref('tabBackgroundColor'),
  tabSelectedTextColor: ref('tabTextColor'), tabSelectedBorderWidth: ref('borderWidth'), tabSelectedBorderColor: 'transparent', tabSelectedUnderlineColor: 'transparent', tabSelectedUnderlineWidth: 0,
  tabSelectedUnderlineTransitionDuration: 0, tabBarBorder: false,
};

// ── values as CSS ────────────────────────────────────────────────────────────────────────────

const variable = (param: string): string => `--ag-${param.replace(/[A-Z]|\d+/g, (c) => `-${c.toLowerCase()}`)}`;
const use = (param: string): string => `var(${variable(param)})`;
const KINDS = ['colorScheme', 'color', 'length', 'scale', 'borderStyle', 'border', 'shadow', 'image', 'fontFamily', 'fontWeight', 'duration', 'scrollbarWidth'] as const;
const kindOf = (param: string) => KINDS.find((k) => param.toLowerCase().endsWith(k.toLowerCase())) ?? 'length';
const quoted = (font: string): string => (/^[\w-]+$|\w\(/.test(font) ? font : JSON.stringify(font));

function toLength(v: any): string | null {
  if (typeof v === 'number') return `${v}px`;
  if (typeof v?.calc === 'string') return `calc(${v.calc.replace(/ ?[*/+] ?/g, ' $& ').replace(/-?\b[a-z][a-z0-9]*\b(?![-(])/gi, (p: string) => (p[0] === '-' ? p : ` ${use(p)} `))})`;
  return null;
}
function toColour(v: any): string | null {
  if (typeof v?.ref !== 'string') return null;
  if (v.mix == null) return use(v.ref);
  return `color-mix(in srgb, ${v.onto ? use(v.onto) : 'transparent'}, ${use(v.ref)} ${Math.max(0, Math.min(100, v.mix * 100))}%)`;
}
/** A value as CSS, or null if the parameter has no use for it. */
export function toCss(param: string, v: any, kind: (typeof KINDS)[number] = kindOf(param)): string | null {
  if (kind === 'fontFamily' && typeof v === 'string') return v.includes(',') ? v : quoted(v);
  if (typeof v === 'string') return v;
  if (kind === 'color') return toColour(v);
  if (typeof v?.ref === 'string') return use(v.ref);
  switch (kind) {
    case 'length': return toLength(v);
    case 'border': {
      if (v === false) return param === 'columnBorder' ? 'solid 1px transparent' : 'none';
      if (v !== true && (v === null || typeof v !== 'object')) return null;
      const { style = 'solid', width = { ref: 'borderWidth' }, color = { ref: 'borderColor' } } = v === true ? {} : v;
      return `${toCss('', style, 'borderStyle')} ${toCss('', width, 'length')} ${toCss('', color, 'color')}`;
    }
    case 'shadow': {
      if (v === false) return 'none';
      if (v === null || typeof v !== 'object') return null;
      return (Array.isArray(v) ? v : [v]).map((s) => [s.offsetX, s.offsetY, s.radius, s.spread].map((n) => toCss('', n ?? 0, 'length')).join(' ') + ` ${toCss('', s.color ?? FRONT, 'color')}${s.inset ? ' inset' : ''}`).join(', ');
    }
    case 'fontFamily':
      if (Array.isArray(v)) return v.map((f) => quoted(f?.googleFont ?? f)).join(', ');
      return typeof v?.googleFont === 'string' ? quoted(v.googleFont) : null;
    case 'image':
      if (typeof v?.svg === 'string') return `url(${JSON.stringify(`data:image/svg+xml,${encodeURIComponent(v.svg)}`)})`;
      return typeof v?.url === 'string' ? `url(${JSON.stringify(v.url)})` : null;
    case 'duration': return typeof v === 'number' ? `${v}s` : null;
    default: return typeof v === 'number' ? String(v) : null;
  }
}

// ── parts and themes ─────────────────────────────────────────────────────────────────────────

const ALWAYS = '$default';
/** On the element around a grid, which themes the grids in it have. */
const AROUND = 'data-gridstart';
const outer = (v: string): string => v.replace('--ag-', '--ag-inherited-');
let count = 0;

/** `css` is for within an element with the class `name`, and `imports` come before all other rules. */
interface Rules { name: string; css: string; imports: string }

export class Part {
  readonly feature?: string;
  /** By mode, with those for every mode first. */
  readonly modeParams: Record<string, ThemeParams>;
  readonly css?: string | (() => string);
  private made: Rules | null | undefined;
  constructor(private options: PartOptions) {
    this.feature = options.feature;
    this.css = options.css;
    this.modeParams = { [ALWAYS]: { ...options.modeParams?.[ALWAYS], ...options.params }, ...Object.fromEntries(Object.entries(options.modeParams ?? {}).filter(([m]) => m !== ALWAYS)) };
  }
  /** Its CSS, for within an element with a class of its own. */
  get rules(): Rules | null {
    if (this.made !== undefined) return this.made;
    const css = typeof this.css === 'function' ? this.css() : this.css;
    if (!css) return (this.made = null);
    const name = `gridstart-theme-${this.feature ?? 'part'}-${++count}`;
    return (this.made = { name, css: `:where(.${name}){${css}}`, imports: (this.options.cssImports ?? []).map((u) => `@import url(${JSON.stringify(u)});\n`).join('') });
  }
}
export const createPart = (options: PartOptions): Part => new Part(options);

export class Theme {
  private made?: { name: string; classes: string[]; css: string; fonts: string[] };
  constructor(private readonly parts: readonly Part[] = []) {}
  withPart(part: Part | (() => Part)): Theme {
    const p = typeof part === 'function' ? part() : part;
    if (!(p instanceof Part)) { warnOnce('withPart takes a part made with createPart; leaving this one out'); return this; }
    return new Theme([...this.parts, p]);
  }
  withoutPart(feature: string): Theme { return this.withPart(createPart({ feature })); }
  withParams(params: ThemeParams, mode: string = ALWAYS): Theme { return this.withPart(createPart({ modeParams: { [mode]: params } })); }

  /** Of parts with the same feature the last one counts, at its own place. */
  private get effective(): Part[] { return this.parts.filter((p, i) => !p.feature || this.parts.findLastIndex((x) => x.feature === p.feature) === i); }
  private get params(): Record<string, ThemeParams> {
    const all: Record<string, ThemeParams> = { [ALWAYS]: { ...SHARED } };
    for (const part of this.effective)
      for (const [mode, params] of Object.entries(part.modeParams)) {
        const given = Object.entries(params).filter(([, v]) => v !== undefined);
        Object.assign((all[mode] ??= {}), Object.fromEntries(given));
        // said for every mode, it goes for those too that said something else before
        if (mode === ALWAYS) for (const [m, other] of Object.entries(all)) if (m !== ALWAYS) for (const [k] of given) delete other[k];
      }
    return all;
  }
  /** The variables it gives a value. */
  get names(): Set<string> { return new Set(Object.values(this.params).flatMap((p) => Object.keys(p).map(variable))); }
  /** Its classes, their CSS and the Google fonts it names. */
  get styles(): { name: string; classes: string[]; css: string; fonts: string[] } {
    if (this.made) return this.made;
    const name = `gridstart-theme-params-${++count}`;
    const fonts = new Set<string>();
    let own = '';
    const names = new Set<string>();
    for (const [mode, params] of Object.entries(this.params)) {
      let set = '';
      for (const [param, value] of Object.entries(params).sort(([a], [b]) => (a < b ? -1 : 1))) {
        const css = toCss(param, value);
        if (css === null) { warnOnce(`the theme has a value for "${param}" that it cannot be: ${JSON.stringify(value)}`); continue; }
        const v = variable(param);
        names.add(v);
        set += `${v}:var(${outer(v)},${css});`;
        for (const f of Array.isArray(value) ? value : [value]) if (typeof (f as any)?.googleFont === 'string') fonts.add((f as any).googleFont);
      }
      own += `:where(${mode === ALWAYS ? '' : `:is(html,body,.ag-theme-mode)[data-ag-theme-mode=${JSON.stringify(mode)}] `}.${name}){${set}}\n`;
    }
    // what the page sets around the grid is taken in one element further out, as a variable cannot refer to itself
    const around = `:where([${AROUND}~="${name}"]){${[...names].map((v) => `${outer(v)}:var(${v});`).join('')}}\n`;
    const parts = this.effective.map((p) => p.rules).filter((r) => r !== null);
    return (this.made = { name, classes: [...parts.map((p) => p.name), name], css: parts.map((p) => p.imports).join('') + own + around + parts.map((p) => p.css).join('\n'), fonts: [...fonts] });
  }
}
export const createTheme = (): Theme => new Theme().withParams(CORE);

// ── the parts there are ──────────────────────────────────────────────────────────────────────

const scheme = (params: ThemeParams, modeParams?: Record<string, ThemeParams>) => createPart({ feature: 'colorScheme', params, modeParams });
export const colorSchemeLight = scheme(LIGHT);
export const colorSchemeLightWarm = scheme({ ...LIGHT, foregroundColor: '#000000de', borderColor: '#60300026', chromeBackgroundColor: '#60300005' });
export const colorSchemeLightCold = scheme({ ...LIGHT, foregroundColor: '#000', chromeBackgroundColor: '#f3f8f8' });
export const colorSchemeDark = scheme(DARK);
export const colorSchemeDarkWarm = scheme({ backgroundColor: 'hsl(29, 10%, 17%)', foregroundColor: '#FFF', browserColorScheme: 'dark' });
export const colorSchemeDarkBlue = scheme(DARK_BLUE);
export const colorSchemeVariable = scheme(LIGHT, { light: LIGHT, dark: DARK, 'dark-blue': DARK_BLUE });

export const checkboxStyleDefault = createPart({
  feature: 'checkboxStyle',
  params: {
    checkboxBorderWidth: 1, checkboxBorderRadius: ref('borderRadius'), checkboxUncheckedBackgroundColor: BACK, checkboxUncheckedBorderColor: solid(0.3), checkboxCheckedBackgroundColor: ACCENT,
    checkboxCheckedBorderColor: ref('checkboxCheckedBackgroundColor'), checkboxCheckedShapeColor: BACK, checkboxIndeterminateBackgroundColor: solid(0.3), checkboxIndeterminateBorderColor: ref('checkboxIndeterminateBackgroundColor'),
    checkboxIndeterminateShapeColor: BACK, checkboxCheckedShapeImage: drawn('tick'), checkboxIndeterminateShapeImage: drawn('minus'), radioCheckedShapeImage: { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="3.5"/></svg>' },
  },
});

const button = (params: ThemeParams = {}) => createPart({ feature: 'buttonStyle', params: { ...BUTTON, ...params } });
export const buttonStyleBase = button();
export const buttonStyleQuartz = button({ buttonBackgroundColor: BACK, buttonBorder: true, buttonHoverBackgroundColor: ref('rowHoverColor'), buttonActiveBorder: { color: ACCENT } });
export const buttonStyleAlpine = button({ buttonBackgroundColor: BACK, buttonBorder: { color: ACCENT }, buttonFontWeight: 600, buttonTextColor: ACCENT, buttonHoverBackgroundColor: ref('rowHoverColor'), buttonActiveBackgroundColor: ACCENT, buttonActiveTextColor: BACK });
export const buttonStyleBalham = button({ buttonBorder: { color: FRONT, width: 2, style: 'outset' }, buttonActiveBorder: { color: FRONT, width: 2, style: 'inset' }, buttonBackgroundColor: solid(0.07), buttonHoverBackgroundColor: BACK, buttonVerticalPadding: calc('spacing * 0.5') });

const input = (params: ThemeParams = {}, css?: string) => createPart({ feature: 'inputStyle', params: { ...INPUT, ...params }, css });
export const inputStyleBase = input();
export const inputStyleBordered = input({
  inputBackgroundColor: BACK, inputBorder: true, inputBorderRadius: ref('borderRadius'), inputPaddingStart: ref('spacing'), inputFocusBorder: { color: ACCENT }, inputFocusShadow: ref('focusShadow'), inputDisabledBackgroundColor: solid(0.06),
  inputDisabledTextColor: ref('textColor', 0.5), inputInvalidBorder: { color: ref('invalidColor') }, pickerButtonBorder: true, pickerListBorder: true,
});
export const inputStyleUnderlined = input({
  inputBorder: { width: 2, color: front(0.3) }, inputPaddingStart: ref('spacing'), inputFocusBorder: 'solid 2px var(--ag-accent-color)', inputDisabledTextColor: ref('textColor', 0.5), inputDisabledBorder: 'solid 1px var(--ag-border-color)',
  inputInvalidBorder: { width: 2, color: ref('invalidColor', 0.3) },
}, '.ag-input-field-input:not([type=checkbox],[type=radio]){border-top:none;border-left:none;border-right:none}');

const tab = (params: ThemeParams = {}, css?: string) => createPart({ feature: 'tabStyle', params: { ...TAB, ...params }, css });
export const tabStyleBase = tab();
export const tabStyleQuartz = tab({ tabBarBorder: true, tabBarBackgroundColor: front(0.05), tabTextColor: ref('textColor', 0.7), tabSelectedTextColor: TEXT, tabHoverTextColor: TEXT, tabSelectedBorderColor: ref('borderColor'), tabSelectedBackgroundColor: BACK });
export const tabStyleMaterial = tab({ tabBarBackgroundColor: ref('chromeBackgroundColor'), tabSelectedUnderlineColor: ref('primaryColor'), tabSelectedUnderlineWidth: 2 });
export const tabStyleAlpine = tab({ tabBarBorder: true, tabBarBackgroundColor: ref('chromeBackgroundColor'), tabHoverTextColor: ACCENT, tabSelectedTextColor: ACCENT, tabSelectedUnderlineColor: ACCENT, tabSelectedUnderlineWidth: 2, tabSelectedUnderlineTransitionDuration: '0.3s' });
export const tabStyleRolodex = tab({
  tabBarBackgroundColor: ref('chromeBackgroundColor'), tabBarHorizontalPadding: ref('spacing'), tabBarTopPadding: ref('spacing'), tabBarBorder: true, tabHorizontalPadding: calc('spacing * 2'), tabSpacing: ref('spacing'),
  tabSelectedBorderColor: ref('borderColor'), tabSelectedBackgroundColor: BACK,
}, '.ag-tab{flex:none;border-top:var(--ag-tab-selected-border-width) solid transparent}.ag-tab-selected{border-top-color:var(--ag-tab-selected-border-color)}');

const drop = (css: string) => createPart({ feature: 'columnDropStyle', css });
export const columnDropStyleBordered = drop('.ag-column-drop-vertical-empty-message{border:dashed var(--ag-border-width) var(--ag-border-color)}');
export const columnDropStylePlain = drop('.ag-column-drop-vertical-empty-message{border:none;color:var(--ag-subtle-text-color);font-weight:600}');

// there is one set of icons, drawn for this grid; the strokes can be thinner or thicker
export const iconSetQuartz = ({ strokeWidth = 1.5 }: { strokeWidth?: number } = {}): Part => createPart({ feature: 'iconSet', css: strokeWidth === 1.5 ? undefined : () => drawn.all(strokeWidth) });
export const iconSetQuartzLight = iconSetQuartz({ strokeWidth: 1 });
export const iconSetQuartzRegular = iconSetQuartz();
export const iconSetQuartzBold = iconSetQuartz({ strokeWidth: 2 });
export const iconSetAlpine = iconSetQuartzRegular, iconSetBalham = iconSetQuartzRegular, iconSetMaterial = iconSetQuartzRegular;

type IconOverrides = { cssImports?: string[] } & (
  | { type: 'image'; mask?: boolean; icons: Record<string, string | { svg: string } | { url: string }> }
  | { type: 'font'; family?: Font | Font[]; weight?: string | number; color?: string | Ref; icons: Record<string, string> });
/** Pictures or the characters of a font in place of some icons. */
export function iconOverrides(options: IconOverrides): Part {
  const bare = 'background-color:transparent;-webkit-mask:none;mask:none';
  const rules = Object.entries(options.icons).map(([name, icon]) => {
    const at = `.ag-icon.ag-icon-${name}::before`;
    if (options.type === 'font') return `${at}{content:${JSON.stringify(icon)};${bare};${options.family ? `font-family:${toCss('', options.family, 'fontFamily')};` : ''}${options.weight ? `font-weight:${options.weight};` : ''}${options.color ? `color:${toCss('', options.color, 'color')}` : ''}}`;
    const image = toCss('', icon, 'image');
    return options.mask ? `${at}{content:'';display:block;width:100%;height:100%;background:currentColor;-webkit-mask:${image} center/contain no-repeat;mask:${image} center/contain no-repeat}` : `${at}{content:'';display:block;width:100%;height:100%;${bare};background:${image} center/contain no-repeat}`;
  });
  return createPart({ css: rules.join('\n'), cssImports: options.cssImports });
}

// ── the themes there are ─────────────────────────────────────────────────────────────────────

const build = (parts: Part[], params: ThemeParams): Theme => parts.reduce((t, p) => t.withPart(p), createTheme()).withParams(params);

export const themeQuartz = build([buttonStyleQuartz, checkboxStyleDefault, colorSchemeVariable, iconSetQuartzRegular, tabStyleQuartz, inputStyleBordered, columnDropStyleBordered], { fontFamily: [{ googleFont: 'IBM Plex Sans' }, ...FONTS] });

export const themeAlpine = build([buttonStyleAlpine, checkboxStyleDefault, colorSchemeVariable, iconSetAlpine, tabStyleAlpine, inputStyleBordered, columnDropStyleBordered], {
  accentColor: '#2196f3', selectedRowBackgroundColor: accent(0.3), inputFocusBorder: { color: accent(0.4) }, focusShadow: { radius: 2, spread: 1.6, color: accent(0.4) }, iconButtonHoverBackgroundColor: 'transparent', iconButtonActiveBackgroundColor: 'transparent',
  checkboxUncheckedBorderColor: solid(0.45), checkboxIndeterminateBackgroundColor: solid(0.45), checkboxIndeterminateBorderColor: solid(0.45), checkboxBorderWidth: 2, checkboxBorderRadius: 2, fontSize: 13, dataFontSize: 14,
  headerFontWeight: 700, borderRadius: 3, wrapperBorderRadius: 3, tabSelectedUnderlineColor: ACCENT, tabSelectedBorderWidth: 0, tabSelectedUnderlineTransitionDuration: 0.3, sideButtonSelectedUnderlineColor: ACCENT,
  sideButtonSelectedUnderlineTransitionDuration: 0.3, sideButtonBorder: false, sideButtonSelectedBorder: false, sideButtonBarTopPadding: calc('spacing * 3'), sideButtonSelectedBackgroundColor: 'transparent',
  sideButtonHoverTextColor: ACCENT, iconButtonHoverColor: ACCENT, toggleButtonSwitchInset: 1, toggleButtonOffBackgroundColor: solid(0.45),
});

export const themeBalham = build([buttonStyleBalham, checkboxStyleDefault, colorSchemeVariable, iconSetBalham, tabStyleRolodex, inputStyleBordered, columnDropStylePlain], {
  accentColor: '#0091ea', borderColor: front(0.2), spacing: 4, widgetVerticalSpacing: calc('max(8px, spacing)'), borderRadius: 2, wrapperBorderRadius: 2, headerColumnResizeHandleColor: 'transparent', headerColumnBorder: true,
  headerColumnBorderHeight: '50%', oddRowBackgroundColor: ref('chromeBackgroundColor', 0.5), checkboxBorderRadius: 2, checkboxBorderWidth: 1, checkboxUncheckedBackgroundColor: BACK, checkboxUncheckedBorderColor: solid(0.5),
  checkboxCheckedBackgroundColor: BACK, checkboxCheckedBorderColor: ACCENT, checkboxCheckedShapeColor: ACCENT, checkboxIndeterminateBackgroundColor: BACK, checkboxIndeterminateBorderColor: solid(0.5),
  checkboxIndeterminateShapeColor: solid(0.5), focusShadow: { radius: 2, spread: 1, color: ACCENT }, headerTextColor: front(0.6), iconButtonHoverBackgroundColor: 'transparent', iconButtonActiveBackgroundColor: 'transparent', fontSize: 12, tabSelectedBackgroundColor: BACK,
  headerFontWeight: 'bold', toggleButtonWidth: 32, toggleButtonHeight: 16, toggleButtonSwitchInset: 1, toggleButtonOffBackgroundColor: solid(0.5), sideButtonBorder: true, sideButtonBarTopPadding: calc('spacing * 4'),
  popupShadow: '5px 5px 10px rgba(0, 0, 0, 0.3)', statusBarLabelColor: front(0.54), statusBarLabelFontWeight: 600, statusBarValueFontWeight: 600, panelTitleBarIconColor: FRONT,
});

const PRIMARY = ref('primaryColor');
const material = (own: ThemeParams): ThemeParams => ({
  primaryColor: '#3f51b5', tabSelectedUnderlineColor: PRIMARY, sideButtonSelectedUnderlineColor: PRIMARY, buttonTextColor: PRIMARY, rangeSelectionBackgroundColor: ref('primaryColor', 0.2), rangeSelectionBorderColor: PRIMARY,
  rangeSelectionHighlightColor: ref('primaryColor', 0.5), rangeHeaderHighlightColor: front(0.08), rowNumbersSelectedColor: ref('primaryColor', 0.5), inputFocusBorder: { width: 2, color: PRIMARY }, pickerButtonFocusBorder: { width: 1, color: PRIMARY }, cellEditingBorder: { color: PRIMARY },
  menuBackgroundColor: BACK, sideButtonBarBackgroundColor: BACK, sideButtonSelectedBackgroundColor: 'transparent', sideButtonBarTopPadding: calc('spacing * 4'), headerColumnResizeHandleColor: 'none', headerBackgroundColor: BACK,
  rowHoverColor: front(0.08), columnHoverColor: front(0.08), headerCellHoverBackgroundColor: front(0.05), headerTextColor: front(0.615), statusBarLabelColor: front(0.63), statusBarLabelFontWeight: 600, statusBarValueFontWeight: 600,
  valueChangeValueHighlightBackgroundColor: '#00acc1', panelTitleBarIconColor: FRONT, filterPanelApplyButtonColor: ref('buttonTextColor'), filterPanelApplyButtonBackgroundColor: ref('buttonBackgroundColor'),
  columnPanelApplyButtonColor: ref('buttonTextColor'), columnPanelApplyButtonBackgroundColor: ref('buttonBackgroundColor'), rowDragIndicatorColor: PRIMARY, columnDragIndicatorColor: PRIMARY, ...own,
});
const MATERIAL_LIGHT = material({ foregroundColor: '#000D', accentColor: '#ff4081', checkboxUncheckedBorderColor: FRONT, checkboxIndeterminateBackgroundColor: FRONT, toggleButtonOffBackgroundColor: FRONT, selectedRowBackgroundColor: 'rgba(33, 150, 243, 0.3)' });
const MATERIAL_DARK = material({ foregroundColor: '#fffD', accentColor: '#bb86fc', checkboxUncheckedBorderColor: solid(0.5), checkboxIndeterminateBackgroundColor: solid(0.5), toggleButtonOffBackgroundColor: solid(0.5), selectedRowBackgroundColor: '#bb86fc33' });
export const styleMaterial = createPart({ feature: 'styleMaterial', params: MATERIAL_LIGHT, modeParams: { light: MATERIAL_LIGHT, dark: MATERIAL_DARK, 'dark-blue': MATERIAL_DARK }, css: '.ag-standard-button{text-transform:uppercase}' });
export const themeMaterial = build([buttonStyleBase, checkboxStyleDefault, colorSchemeVariable, iconSetMaterial, tabStyleMaterial, inputStyleUnderlined, columnDropStylePlain, styleMaterial], {
  rowHeight: calc('max(iconSize, cellFontSize) + spacing * 3.75 * rowVerticalPaddingScale'), headerHeight: calc('max(iconSize, headerFontSize) + spacing * 4.75 * headerVerticalPaddingScale'), widgetVerticalSpacing: calc('spacing * 1.75'),
  cellHorizontalPadding: calc('spacing * 3'), buttonHorizontalPadding: ref('spacing'), widgetContainerVerticalPadding: calc('spacing * 2'), fontSize: 13, iconSize: 18, borderRadius: 0, wrapperBorderRadius: 0, wrapperBorder: false,
  menuBorder: false, dialogBorder: false, panelTitleBarBorder: false, tabSelectedBorderWidth: 0, tabSelectedUnderlineTransitionDuration: 0.3, sidePanelBorder: false, sideButtonSelectedBorder: false,
  sideButtonSelectedUnderlineTransitionDuration: 0.3, sideButtonBorder: false, buttonBorder: false, buttonDisabledBorder: false, focusShadow: { spread: 4, color: front(0.16) }, fontFamily: [{ googleFont: 'Roboto' }, ...FONTS],
  inputHeight: calc('max(iconSize, fontSize) + spacing * 3'), pickerButtonBorder: { width: 1, color: 'transparent' }, headerFontWeight: 600, headerFontSize: calc('fontSize - 1px'), checkboxBorderWidth: 2, checkboxBorderRadius: 2,
  toggleButtonWidth: 34, toggleButtonSwitchInset: 1, cardShadow: '0 3px 1px -2px rgba(0, 0, 0, 0.2), 0 2px 2px 0 rgba(0, 0, 0, 0.14), 0 1px 5px 0 rgba(0, 0, 0, 0.12)', popupShadow: '5px 5px 10px rgba(0, 0, 0, 0.3)',
});

/** For pages with one of AG Grid's old stylesheets, whose variables had other names for some of this. */
const legacy = themeQuartz.withParams({
  spacing: 'var(--ag-grid-size, 8px)', accentColor: 'var(--ag-alpine-active-color, var(--ag-balham-active-color, var(--ag-material-accent-color, #2196f3)))', fontFamily: FONTS, pinnedRowFontWeight: ref('fontWeight'),
  cellTextColor: 'var(--ag-data-color, var(--ag-text-color))', chromeBackgroundColor: 'var(--ag-control-panel-background-color, color-mix(in srgb, var(--ag-background-color), var(--ag-foreground-color) 2%))',
  inputBorder: 'solid 1px var(--ag-input-border-color, var(--ag-border-color))', pickerButtonBorder: ref('inputBorder'), inputFocusBorder: 'solid 1px var(--ag-input-focus-border-color, var(--ag-accent-color))',
  inputFocusShadow: 'var(--ag-input-focus-box-shadow, var(--ag-focus-shadow))', inputInvalidBorder: 'solid 1px var(--ag-input-border-color-invalid, var(--ag-invalid-color))',
  checkboxUncheckedBorderColor: 'var(--ag-checkbox-unchecked-color, var(--ag-border-color))', checkboxCheckedBackgroundColor: 'var(--ag-checkbox-checked-color, var(--ag-accent-color))',
  checkboxIndeterminateBackgroundColor: 'var(--ag-checkbox-indeterminate-color, var(--ag-accent-color))',
});

// ── on a grid ────────────────────────────────────────────────────────────────────────────────

/** Says which theme the options ask for. */
export function themeOf(option: unknown): Theme {
  if (option instanceof Theme) return option;
  if (option === 'legacy') return legacy;
  if (option !== undefined && option !== null) warnOnce('theme takes one of the theme objects or "legacy"; using themeQuartz');
  return themeQuartz;
}

interface ThemeOptions { theme?: unknown; themeStyleContainer?: HTMLElement | (() => HTMLElement | undefined); themeCssLayer?: string; loadThemeGoogleFonts?: boolean; styleNonce?: string }
/** What the theme says that the code has to know in pixels. */
const SIZES = { rowHeight: 42, headerHeight: 48, listItemHeight: 24, rowBorder: 1, pinnedRowBorder: 1, headerRowBorder: 1 };
type Sizes = typeof SIZES;
/** The styles put in a place, by what is in them. */
const placed = new WeakMap<Node, Set<string>>();

/** The theme of one grid: puts its styles in the page and keeps an eye on the sizes that come from it. */
export class Look {
  readonly sizes: Sizes = { ...SIZES };
  /** The classes that give an element the parameters. */
  classes: string[] = [];
  private theme: Theme | null = null;
  private name = '';
  private rulers = new Map<keyof Sizes, HTMLElement>();
  private observer = new ResizeObserver(() => { if (this.measure()) this.changed(); });
  private options: ThemeOptions = {};

  constructor(private root: HTMLElement, private host: HTMLElement, private changed: () => void) {
    const box = document.createElement('div');
    box.className = 'gridstart-rulers';
    box.setAttribute('aria-hidden', 'true');
    for (const k of Object.keys(SIZES) as (keyof Sizes)[]) {
      const el = document.createElement('div');
      const value = `var(${variable(k)})`;
      // one more pixel tells a size of nothing from no size
      if (k.endsWith('Border')) Object.assign(el.style, { borderLeft: value, width: '1px', boxSizing: 'content-box' });
      else el.style.width = `calc(${value} + 1px)`;
      this.rulers.set(k, el);
      box.append(el);
    }
    root.append(box);
  }
  /** Takes the theme from the options. True if that makes something another size. */
  use(options: ThemeOptions): boolean {
    const theme = themeOf(options.theme);
    if (theme === this.theme) return false;
    this.options = options;
    this.theme = theme;
    const { name, classes, css, fonts } = theme.styles;
    this.place(css, name);
    if (options.loadThemeGoogleFonts) for (const f of fonts) this.place(`@import url("https://fonts.googleapis.com/css2?family=${encodeURIComponent(f)}:wght@100;200;300;400;500;600;700;800;900&display=swap");`, f, true);
    this.leave();
    this.name = name;
    this.host.setAttribute(AROUND, [...this.around(), name].join(' '));
    this.root.classList.remove(...this.classes);
    this.classes = classes;
    this.root.classList.add(...classes);
    const other = this.measure();
    for (const el of this.rulers.values()) this.observer.observe(el, { box: 'border-box' });
    return other;
  }
  /** Gives an element that is not next to the grid the same parameters. Returns the box to put in its place. */
  dress(el: HTMLElement): HTMLElement {
    const box = document.createElement('div');
    box.style.display = 'contents';
    // the parameters around the grid do not get there by themselves
    const at = getComputedStyle(this.host);
    for (const v of this.theme!.names) { const value = at.getPropertyValue(outer(v)); if (value !== '') box.style.setProperty(outer(v), value); }
    el.classList.add(...this.classes);
    box.append(el);
    return box;
  }
  destroy(): void { this.observer.disconnect(); this.leave(); }

  private around(): string[] { return (this.host.getAttribute(AROUND) ?? '').split(' ').filter(Boolean); }
  private leave(): void {
    if (!this.name) return;
    const others = this.around();
    others.splice(others.indexOf(this.name), 1);
    if (others.length > 0) this.host.setAttribute(AROUND, others.join(' '));
    else this.host.removeAttribute(AROUND);
    this.name = '';
  }
  private place(css: string, id: string, whole = false): void {
    const { themeStyleContainer: given, themeCssLayer: layer, styleNonce } = this.options;
    const top = this.root.getRootNode();
    const into: Node = (typeof given === 'function' ? given() : given) ?? (top instanceof ShadowRoot ? top : top === document ? document.head : this.root);
    const key = `${layer ?? ''} ${id}`;
    let there = placed.get(into);
    if (!there) placed.set(into, (there = new Set()));
    if (there.has(key)) return;
    there.add(key);
    const style = document.createElement('style');
    if (styleNonce) style.nonce = styleNonce;
    // imports are only taken at the start
    const [, imports, rest] = /^((?:@import [^\n]*\n?)*)([\s\S]*)$/.exec(css)!;
    style.textContent = imports + (layer && !whole && rest ? `@layer ${layer}{${rest}}` : rest);
    // ahead of the page's own styles, which are to win
    into.insertBefore(style, into.firstChild);
  }
  private measure(): boolean {
    let other = false;
    for (const [k, el] of this.rulers) {
      // it says nothing while it is not on display
      if (el.offsetWidth === 0) return false;
      const size = el.offsetWidth - 1;
      if (this.sizes[k] !== size) { this.sizes[k] = size; other = true; }
    }
    return other;
  }
}
