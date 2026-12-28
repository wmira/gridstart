/**
 * Class names and variables follow AG Grid's, so existing selectors and overrides keep working.
 * Layout comes first and is strong enough to hold next to AG Grid's own stylesheets. Looks come
 * after it, wrapped in :where, so any rule of the page's own wins.
 */
export const CSS = `
.gridstart.ag-root-wrapper{display:block;position:relative;height:100%;width:auto;overflow:hidden;box-sizing:border-box}
.gridstart.ag-root-wrapper *{box-sizing:border-box}
.gridstart.gridstart [hidden]{display:none}
.gridstart.gridstart .ag-body-viewport{display:block;position:relative;width:auto;height:100%;overflow:auto;overflow-anchor:none}
.gridstart.gridstart.ag-layout-auto-height{height:auto}
.gridstart.gridstart.ag-layout-auto-height .ag-body-viewport{height:auto;overflow-y:hidden}
.gridstart.gridstart .ag-header{display:block;position:sticky;top:0;z-index:1;min-width:100%;min-height:0;overflow:visible}
.gridstart.gridstart .ag-header-row{display:block;position:relative;width:100%;overflow:visible}
.gridstart.gridstart :is(.ag-header-cell,.ag-header-group-cell){display:flex;position:absolute;top:0;height:100%;align-items:center;overflow:hidden;overflow:clip}
.gridstart.gridstart .ag-header-group-cell-label{display:flex;position:sticky;left:var(--ag-cell-horizontal-padding,16px);flex:none;align-items:center;max-width:100%;min-width:0;overflow:visible}
.gridstart.gridstart .ag-header-cell-label{display:flex;flex:1;align-items:center;align-self:auto;min-width:0;overflow:visible}
.gridstart.gridstart :is(.ag-header-cell-text,.ag-header-group-text){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gridstart.gridstart .ag-right-aligned-header .ag-header-cell-label{flex-direction:row-reverse}
.gridstart.gridstart .ag-sort-indicator-container{display:block;white-space:nowrap}
.gridstart.gridstart .ag-center-cols-container{display:block;position:relative;min-width:100%;min-height:0}
.gridstart.gridstart .ag-row{display:block;position:absolute;left:0;top:0;width:100%;transition:none;contain:strict}
.gridstart.gridstart .ag-cell{display:block;position:absolute;top:0;height:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gridstart.gridstart .ag-cell-wrapper{display:flex;align-items:center;gap:4px;width:auto;height:100%}
.gridstart.gridstart .ag-right-aligned-cell .ag-cell-wrapper{justify-content:flex-end}
.gridstart.gridstart :is(.ag-selection-checkbox,.ag-header-select-all):not([hidden]){display:inline-flex;position:relative;flex:none;width:auto;height:auto;margin:0}
.gridstart.gridstart .ag-header-select-all:not(:last-child){margin-inline-end:8px}
.gridstart.gridstart .ag-selection-checkbox::before,.gridstart.gridstart .ag-header-select-all::before{content:"";position:absolute;inset:-8px}
.gridstart.gridstart :is(.ag-selection-checkbox,.ag-header-select-all) .ag-checkbox-input{position:relative;width:16px;height:16px;margin:0;opacity:1;appearance:auto;accent-color:var(--ag-accent-color,#2196f3);cursor:pointer}
.gridstart.gridstart :is(.ag-selection-checkbox,.ag-header-select-all) .ag-checkbox-input:disabled{cursor:auto}
.gridstart.gridstart .ag-group-value{overflow:hidden;text-overflow:ellipsis}
.gridstart.gridstart .ag-overlay{display:grid;position:absolute;inset:0;place-items:center;pointer-events:none}
.gridstart.gridstart .ag-overlay[hidden]{display:none}

:where(.gridstart){--gs-bg:var(--ag-background-color,#fff);--gs-fg:var(--ag-foreground-color,#181d1f);--gs-line:var(--ag-border-color,#dcdfe2);
  border:1px solid var(--gs-line);border-radius:var(--ag-wrapper-border-radius,8px);
  user-select:none;background:var(--gs-bg);color:var(--gs-fg);font-family:var(--ag-font-family,system-ui,sans-serif);font-size:var(--ag-font-size,14px)}
:where(.gridstart .ag-header){background:var(--ag-header-background-color,#fafafb);color:var(--ag-header-foreground-color,var(--gs-fg));
  border-bottom:1px solid var(--gs-line);font-weight:var(--ag-header-font-weight,500)}
:where(.gridstart .ag-header-cell,.gridstart .ag-header-group-cell,.gridstart .ag-cell){padding:0 var(--ag-cell-horizontal-padding,16px)}
:where(.gridstart .ag-header-cell-label,.gridstart .ag-header-group-cell-label){gap:6px}
:where(.gridstart .ag-header-row-column-group .ag-header-group-cell){border-bottom:1px solid var(--gs-line);border-right:1px solid var(--gs-line)}
:where(.gridstart .ag-header-cell-sortable){cursor:pointer;user-select:none}
:where(.gridstart .ag-header-cell-sortable:focus-visible,.gridstart .ag-group-toggle:focus-visible,.gridstart .ag-header-expand-icon:focus-visible){outline:2px solid var(--ag-accent-color,#2196f3);outline-offset:-2px}
:where(.gridstart .ag-row){border-bottom:1px solid var(--ag-row-border-color,var(--gs-line));background:var(--gs-bg)}
:where(.gridstart .ag-row-odd){background:var(--ag-odd-row-background-color,var(--gs-bg))}
:where(.gridstart .ag-row:hover){background:var(--ag-row-hover-color,color-mix(in srgb,var(--gs-bg),#2196f3 8%))}
:where(.gridstart.ag-selectable){user-select:text}
:where(.gridstart .ag-row-selected){background:var(--ag-selected-row-background-color,color-mix(in srgb,var(--gs-bg),#2196f3 16%))}
:where(.gridstart .ag-row-selected:hover){background:var(--ag-selected-row-background-color,color-mix(in srgb,var(--gs-bg),#2196f3 22%))}
:where(.gridstart .ag-cell:focus-visible){outline:2px solid var(--ag-accent-color,#2196f3);outline-offset:-2px}
:where(.gridstart .ag-right-aligned-cell){text-align:right;font-variant-numeric:tabular-nums}
:where(.gridstart .ag-group-toggle,.gridstart .ag-header-expand-icon){flex:none;width:20px;height:20px;padding:0;border:0;border-radius:3px;background:none;color:inherit;font:inherit;line-height:20px;cursor:pointer}
:where(.gridstart .ag-group-child-count){opacity:.7}
`;
