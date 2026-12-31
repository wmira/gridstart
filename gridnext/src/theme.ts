/** How a grid looks. What is HTML gets it as variables, and a canvas as it is. */
export interface Theme {
  /** Which scrollbars and boxes the browser has. */
  scheme: 'light' | 'dark';
  font: string; headFont: string; rowHeight: number; headHeight: number; padding: number;
  back: string; odd: string; text: string; faint: string; line: string; head: string; headText: string; group: string; focus: string;
  picked: string; range: string; hover: string; flash: string; up: string; down: string; bad: string; shadow: string;
}
export const LIGHT: Theme = {
  scheme: 'light',
  font: '13px system-ui, sans-serif', headFont: '600 13px system-ui, sans-serif', rowHeight: 28, headHeight: 34, padding: 10,
  back: '#ffffff', odd: '#ffffff', text: '#1d2329', faint: '#66707a', line: '#e6e9ec', head: '#f3f5f7', headText: '#1d2329', group: '#f8f9fb', focus: '#1f6feb',
  picked: '#e3eefd', range: 'rgba(31,111,235,.13)', hover: 'rgba(29,35,41,.045)', flash: '#ffd866', up: '#7ddba0', down: '#ff9d94', bad: '#c62828', shadow: '0 6px 24px rgba(20,28,38,.18)',
};
export const DARK: Theme = {
  ...LIGHT, scheme: 'dark', back: '#171b20', odd: '#171b20', text: '#dfe5ea', faint: '#93a0ac', line: '#2a3138', head: '#1f252b', headText: '#dfe5ea', group: '#1c2126', focus: '#5a9cff',
  picked: '#1f3350', range: 'rgba(90,156,255,.2)', hover: 'rgba(255,255,255,.05)', flash: '#7a6116', up: '#1f6e41', down: '#8a3029', bad: '#ff8a80', shadow: '0 6px 24px rgba(0,0,0,.55)',
};
export const COMPACT: Partial<Theme> = { font: '12px system-ui, sans-serif', headFont: '600 12px system-ui, sans-serif', rowHeight: 22, headHeight: 26, padding: 6 };
export type ThemeChoice = 'light' | 'dark' | 'auto' | Partial<Theme> | (('light' | 'dark' | 'auto' | Partial<Theme>)[]);

const wide = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
/** Parts of a theme, the later ones over the earlier. */
export function themeOf(choice: ThemeChoice = 'light'): Theme {
  let theme = LIGHT;
  for (const part of Array.isArray(choice) ? choice : [choice]) theme = typeof part === 'object' ? { ...theme, ...part } : part === 'dark' || (part === 'auto' && wide?.matches) ? { ...theme, ...colours(DARK) } : { ...theme, ...colours(LIGHT) };
  return theme;
}
const colours = ({ font: _f, headFont: _h, rowHeight: _r, headHeight: _e, padding: _p, ...rest }: Theme) => rest;
export const followsSystem = (choice: ThemeChoice = 'light'): boolean => (Array.isArray(choice) ? choice : [choice]).includes('auto');
export function onSystem(told: () => void): () => void {
  wide?.addEventListener('change', told);
  return () => wide?.removeEventListener('change', told);
}
export function applyTheme(el: HTMLElement, theme: Theme): void {
  for (const [name, value] of Object.entries(theme)) el.style.setProperty(`--gn-${name}`, typeof value === 'number' ? `${value}px` : value);
}

const CSS = `
.gridnext{position:relative;display:flex;flex-direction:column;width:100%;height:100%;overflow:hidden;box-sizing:border-box;font:var(--gn-font);color:var(--gn-text);background:var(--gn-back)}
.gridnext,.gn-popup{color-scheme:var(--gn-scheme)}
.gn-lower{box-shadow:0 -1px var(--gn-line)}
.gridnext *,.gn-popup *,.gn-popup{box-sizing:border-box}
.gn-middle{display:flex;flex:1;min-height:0}
.gn-main{position:relative;flex:1;min-width:0;overflow:hidden}
.gn-main>canvas,.gn-main>.gn-body{position:absolute;left:0;pointer-events:none}
.gn-body{position:absolute;left:0;top:0;overflow:clip;background:var(--gn-back);user-select:none;contain:strict}
.gn-layer>.gn-body{pointer-events:auto}
.gn-lane{position:absolute;top:0;height:100%;overflow:clip}
/* cells are in the flow, each over the one before: thousands of elements with a position of their own take long to paint */
.gn-run{position:absolute;left:0;top:0;height:0;will-change:transform}
.gn-line{position:absolute;left:0;top:0;width:100%;height:var(--gn-rowHeight);border-bottom:1px solid var(--gn-line);contain:strict}
.gn-line.gn-open{border-color:transparent}
.gn-edge{position:absolute;top:0;width:1px;background:var(--gn-line)}
.gn-lane:nth-child(2)>.gn-edge{right:0}.gn-lane:nth-child(3)>.gn-edge{left:0}
.gn-value{height:calc(var(--gn-rowHeight) - 1px);margin-bottom:calc(1px - var(--gn-rowHeight));padding:0 var(--gn-padding);overflow:clip;white-space:pre;text-overflow:ellipsis;line-height:calc(var(--gn-rowHeight) - 2px);contain:size}
.gn-marks,.gn-tick,.gn-waits{position:relative}
.gn-value.gn-end{text-align:right}
.gn-value.gn-own{padding:0;line-height:normal;user-select:text}
.gn-own>.gn-cell{height:100%;padding-bottom:2px;overflow:visible}
.gn-body [hidden]{display:none!important}
.gn-value.gn-wrap{display:flex;align-items:center;white-space:normal;line-height:var(--gn-high)}
.gn-lines{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:var(--gn-most);overflow:hidden}
.gn-sign{display:inline-block;width:16px}
.gn-value>i{position:absolute;font-style:normal}
.gn-grip{left:4px;color:var(--gn-faint)}
.gn-box{left:calc(50% - 7px);top:calc(var(--gn-rowHeight)/2 - 7px);width:14px;height:14px;border:1px solid var(--gn-faint);background:var(--gn-back);line-height:12px;text-align:center;color:var(--gn-back)}
.gn-grip+.gn-box{left:22px}
.gn-box.gn-yes,.gn-box.gn-half{border-color:var(--gn-focus);background:var(--gn-focus)}
.gn-box.gn-yes::before{content:"✓"}
.gn-box.gn-half::before{content:"";position:absolute;left:2px;top:5px;width:8px;height:2px;background:var(--gn-back)}
.gn-waits::before{content:"";position:absolute;left:var(--gn-padding);top:calc(var(--gn-rowHeight)/2 - 4px);width:calc(60% - var(--gn-padding));height:8px;background:var(--gn-line)}
.gn-scroll{position:absolute;left:0;right:0;overflow:auto;outline:none;overflow-anchor:none}
.gn-layer{position:sticky;left:0;top:0;overflow:clip;pointer-events:none}
.gn-part{position:absolute;top:0;height:100%;overflow:clip}
.gn-part>*,.gn-layer>.gn-detail{position:absolute;left:0;top:0}
.gn-cell{display:flex;align-items:center;overflow:hidden;white-space:nowrap;pointer-events:auto;padding:0 var(--gn-padding) 1px}
.gn-cell.gn-end{justify-content:flex-end}
.gn-ring{z-index:3;border:2px solid var(--gn-focus);opacity:.55}
.gridnext:focus-within .gn-ring{opacity:1}
.gn-range{z-index:1;background:var(--gn-range);border:1px solid var(--gn-focus)}
.gn-plan{z-index:2;border:2px dashed var(--gn-focus)}
.gn-hover{background:var(--gn-hover)}
.gn-handle{z-index:4;width:9px;height:9px;background:var(--gn-focus);border:1px solid var(--gn-back);pointer-events:auto;cursor:crosshair}
.gn-drop{z-index:4;height:2px;background:var(--gn-focus)}
.gn-drop.gn-into{height:var(--gn-rowHeight);background:none;border:2px solid var(--gn-focus)}
.gn-edit{z-index:5;margin:0;border:2px solid var(--gn-focus);border-radius:0;outline:none;padding:0 calc(var(--gn-padding) - 2px);font:inherit;color:inherit;background:var(--gn-back);pointer-events:auto}
.gn-edit.gn-idle{opacity:0;pointer-events:none;caret-color:transparent}
.gn-edit.gn-bad,.gn-bad{border-color:var(--gn-bad)!important}
textarea.gn-edit{padding-top:5px;resize:both;min-width:220px;min-height:90px;box-shadow:var(--gn-shadow)}
.gn-detail{pointer-events:auto;overflow:auto;background:var(--gn-back);border-bottom:1px solid var(--gn-line)}
.gn-head{position:absolute;left:0;top:0;right:0;overflow:hidden;background:var(--gn-head);color:var(--gn-headText);font:var(--gn-headFont);border-bottom:1px solid var(--gn-line);user-select:none}
.gn-head .gn-part{overflow:hidden}
.gn-inner{position:absolute;left:0;top:0;height:100%;width:0}
.gn-inner>*{position:absolute}
.gn-title{display:flex;align-items:center;gap:4px;padding:0 var(--gn-padding);overflow:hidden;white-space:nowrap;cursor:default;outline:none}
.gn-title.gn-end{flex-direction:row-reverse}
.gn-title>span{overflow:hidden;text-overflow:ellipsis}
.gn-title:focus-visible,.gn-over:focus-visible{box-shadow:inset 0 0 0 2px var(--gn-focus)}
.gn-title .gn-more{display:none;margin-inline-start:auto;padding:0 3px;border:0;background:var(--gn-head);color:var(--gn-faint);font:inherit;cursor:pointer}
.gn-title.gn-end .gn-more{margin-inline:0 auto}
.gn-title:hover .gn-more,.gn-title:focus .gn-more,.gn-title.gn-filtered .gn-more{display:block}
.gn-title.gn-filtered .gn-more{color:var(--gn-focus)}
.gn-sort{color:var(--gn-focus);flex:none}
.gn-size{z-index:2;width:9px;cursor:col-resize;touch-action:none}
.gn-size::after{content:"";position:absolute;left:4px;top:25%;bottom:25%;width:1px;background:var(--gn-line)}
.gn-size:hover::after{background:var(--gn-focus);top:0;bottom:0}
.gn-over{display:flex;align-items:center;padding:0 var(--gn-padding);border:solid var(--gn-line);border-width:0 1px 1px 0;overflow:hidden;white-space:nowrap;outline:none}
.gn-over>span{overflow:hidden;text-overflow:ellipsis}.gn-over>b{margin-inline-start:5px}
.gn-find{padding:3px 4px}
.gn-find input{width:100%;height:100%}
.gridnext input:not([type=checkbox]):not(.gn-edit),.gn-popup input:not([type=checkbox]),.gridnext .gn-side select,.gn-popup select{font:var(--gn-font);color:var(--gn-text);background:var(--gn-back);border:1px solid var(--gn-line);border-radius:3px;padding:2px 6px;outline-color:var(--gn-focus);min-width:0}
.gn-ghost{position:fixed;z-index:10000;padding:5px 10px;font:var(--gn-headFont);color:var(--gn-text);background:var(--gn-back);border:1px solid var(--gn-focus);border-radius:4px;box-shadow:var(--gn-shadow);pointer-events:none}
.gn-mark{z-index:3;width:2px;background:var(--gn-focus);pointer-events:none}
.gn-popup{position:fixed;z-index:9999;margin:0;padding:4px 0;min-width:180px;max-width:360px;max-height:80vh;overflow:auto;font:var(--gn-font);color:var(--gn-text);background:var(--gn-back);border:1px solid var(--gn-line);border-radius:6px;box-shadow:var(--gn-shadow);outline:none}
.gn-item{display:flex;align-items:center;gap:8px;width:100%;padding:6px 12px;border:0;background:none;color:inherit;font:inherit;text-align:start;cursor:default;white-space:nowrap}
.gn-item:focus,.gn-item:hover{background:var(--gn-hover);outline:none}
.gn-item[disabled]{color:var(--gn-faint);background:none}
.gn-item>i{width:14px;font-style:normal;color:var(--gn-focus)}
.gn-item>small{margin-inline-start:auto;padding-inline-start:18px;color:var(--gn-faint);font-size:.9em}
.gn-popup hr{margin:4px 0;border:0;border-top:1px solid var(--gn-line)}
.gn-form{display:flex;flex-direction:column;gap:7px;padding:8px 12px}
.gn-list{height:176px;overflow:auto;border:1px solid var(--gn-line);border-radius:3px;position:relative}
.gn-list label,.gn-check{display:flex;align-items:center;gap:6px;height:24px;padding:0 6px;white-space:nowrap}
.gn-list label>small{margin-inline-start:auto;color:var(--gn-faint)}
.gn-row{display:flex;gap:6px}.gn-row>*{flex:1}
.gn-button,.gn-chip button{padding:4px 10px;border:1px solid var(--gn-line);border-radius:4px;background:var(--gn-head);color:inherit;font:inherit;cursor:pointer}
.gn-button:disabled{color:var(--gn-faint);cursor:default}
.gn-side{display:flex;flex-direction:column;flex:none;width:230px;padding:10px;gap:10px;overflow:auto;border-inline-start:1px solid var(--gn-line);background:var(--gn-back)}
.gn-side h4{margin:0 0 4px;font:var(--gn-headFont)}
.gn-side li{display:flex;align-items:center;gap:6px;height:26px;list-style:none}
.gn-side ul{margin:0;padding:0}
.gn-tabs{display:flex;gap:4px}.gn-tabs [aria-selected=true]{border-color:var(--gn-focus)}
.gn-bar{display:flex;flex:none;align-items:center;gap:6px;min-height:34px;padding:4px var(--gn-padding);border-bottom:1px solid var(--gn-line);background:var(--gn-head);color:var(--gn-faint)}
.gn-foot{display:flex;flex:none;align-items:center;gap:16px;min-height:30px;white-space:nowrap;overflow:hidden;padding:3px var(--gn-padding);border-top:1px solid var(--gn-line);background:var(--gn-head);color:var(--gn-faint)}
.gn-foot b{color:var(--gn-text);font-weight:600}.gn-pages{display:flex;align-items:center;gap:6px;margin-inline-start:auto}
.gn-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 4px 2px 9px;border:1px solid var(--gn-line);border-radius:12px;background:var(--gn-back);color:var(--gn-text);touch-action:none}
.gn-chip button{padding:0 4px;border:0;background:none;color:var(--gn-faint)}
.gn-zone{min-height:30px;padding:4px;border:1px dashed var(--gn-line);border-radius:4px;color:var(--gn-faint);display:flex;flex-wrap:wrap;gap:4px;align-items:center}
.gn-on{border-color:var(--gn-focus)!important;background:var(--gn-range)!important}
.gn-note{position:absolute;inset:auto 0;top:45%;text-align:center;color:var(--gn-faint);pointer-events:none}
.gn-tip{position:fixed;z-index:10001;max-width:420px;padding:5px 9px;font:var(--gn-font);color:var(--gn-text);background:var(--gn-back);border:1px solid var(--gn-line);border-radius:4px;box-shadow:var(--gn-shadow);pointer-events:none;white-space:pre-wrap;overflow-wrap:anywhere}
.gn-said{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
`;

const sheets = new WeakMap<Document, CSSStyleSheet>();
/**
 * Gives the page the styles, and the shadow root that the grid is in, if any. Not as an element: a page's security
 * policy may forbid those.
 */
export function addStyles(el: HTMLElement): void {
  const doc = el.ownerDocument;
  let sheet = sheets.get(doc);
  if (!sheet) { sheets.set(doc, sheet = new (doc.defaultView ?? window as Window & typeof globalThis).CSSStyleSheet()); sheet.replaceSync(CSS); }
  for (const root of new Set([doc, el.getRootNode()])) {
    if ('adoptedStyleSheets' in root && !(root as Document).adoptedStyleSheets.includes(sheet)) (root as Document).adoptedStyleSheets.push(sheet);
  }
}
