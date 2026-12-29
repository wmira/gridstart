/**
 * Class names and variables follow AG Grid's, so existing selectors and overrides keep working.
 * Layout comes first and is strong enough to hold next to AG Grid's own stylesheets. Looks come
 * after it, wrapped in :where, so any rule of the page's own wins.
 */
export const CSS = `
.gridstart.ag-root-wrapper{display:flex;flex-direction:column;position:relative;height:100%;width:auto;overflow:hidden;box-sizing:border-box}
.gridstart.ag-root-wrapper *{box-sizing:border-box}
.gridstart.gridstart [hidden]{display:none}
.gridstart.gridstart .ag-body-viewport{display:block;position:relative;flex:1 1 0;min-height:0;width:auto;height:auto;overflow:auto;overflow-anchor:none}
.gridstart.gridstart.ag-layout-auto-height{height:auto}
.gridstart.gridstart.ag-layout-auto-height .ag-body-viewport{flex:none;overflow-y:hidden}
.gridstart.gridstart .ag-header{display:block;position:sticky;top:0;z-index:2;min-width:100%;min-height:0;overflow:visible}
.gridstart.gridstart .ag-header-row{display:flex;position:relative;width:100%;overflow:visible}
.gridstart.gridstart :is(.ag-header-cell,.ag-header-group-cell){display:flex;position:absolute;top:0;height:100%;align-items:center;overflow:hidden;overflow:clip}
.gridstart.gridstart .ag-header-group-cell-label{display:flex;position:sticky;left:calc(var(--gs-left,0px) + var(--ag-cell-horizontal-padding,16px));flex:none;align-items:center;max-width:100%;min-width:0;overflow:visible}
.gridstart.gridstart .ag-header-cell-label{display:flex;flex:1;align-items:center;align-self:auto;min-width:0;overflow:visible}
.gridstart.gridstart :is(.ag-header-cell-text,.ag-header-group-text){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gridstart.gridstart .ag-right-aligned-header .ag-header-cell-label{flex-direction:row-reverse}
.gridstart.gridstart .ag-floating-filter{overflow:visible}
.gridstart.gridstart :is(.ag-floating-filter-body,.ag-floating-filter-full-body){display:flex;position:relative;flex:1 1 auto;align-items:center;height:100%;min-width:0}
.gridstart.gridstart .ag-floating-filter-input{display:flex;flex:1 1 auto;align-items:center;min-width:0;width:100%}
.gridstart.gridstart :is(.ag-floating-filter-input>*,.ag-date-floating-filter-wrapper>*){flex:1 1 auto;min-width:0}
.gridstart.gridstart :is(.ag-floating-filter-button,.ag-header-cell-filter-button){display:flex;flex:none;align-items:center;justify-content:center;min-width:16px;min-height:16px;opacity:1}
.gridstart.gridstart .ag-floating-filter .ag-input-field-input{flex:1;min-width:0;width:100%}
.gridstart.gridstart .ag-hidden,.gridstart-popup .ag-hidden{display:none!important}
.gridstart.gridstart .ag-sort-indicator-container{display:block;white-space:nowrap}
.gridstart.gridstart .ag-center-cols-container{display:block;position:relative;min-width:100%;min-height:0}
.gridstart.gridstart :is(.ag-grid-pinned-top-rows-container,.ag-grid-pinned-bottom-rows-container){display:block;position:sticky;z-index:1;min-width:100%}
.gridstart.gridstart :is(.ag-grid-pinned-top-rows-container,.ag-grid-pinned-bottom-rows-container)[hidden]{display:none}
.gridstart.gridstart .ag-grid-pinned-bottom-rows-container{bottom:0}
.gridstart.gridstart :is(.ag-grid-sticky-top-rows-container,.ag-grid-sticky-bottom-rows-container){display:block;position:sticky;z-index:1;min-width:100%;height:0;overflow:visible}
.gridstart.gridstart :is(.ag-grid-pinned-left-cells,.ag-grid-pinned-right-cells){display:block;position:sticky;z-index:1;flex:none;height:100%;min-width:0;background-color:inherit;--gs-left:0px}
.gridstart.gridstart .ag-grid-pinned-left-cells{left:0}
.gridstart.gridstart .ag-grid-pinned-right-cells{right:0;margin-left:auto}
.gridstart.gridstart :is(.ag-grid-pinned-left-cells,.ag-grid-pinned-right-cells)::before{content:"";position:absolute;inset:0;width:auto;height:auto;z-index:-2;background-color:var(--gs-bg)}
.gridstart.gridstart :is(.ag-grid-pinned-left-cells,.ag-grid-pinned-right-cells)::after{content:"";position:absolute;inset:0;width:auto;height:auto;z-index:-1;background-color:inherit}
.gridstart.gridstart .ag-header-cell-resize{display:block;position:absolute;top:0;right:-3px;z-index:2;width:8px;height:100%;cursor:ew-resize;touch-action:none}
.gridstart.gridstart .ag-header :is(.ag-grid-pinned-left-cells,.ag-grid-pinned-right-cells){z-index:3}
.gridstart.gridstart .ag-column-last .ag-header-cell-resize{right:0}
.gridstart.gridstart .ag-grid-pinned-right-cells .ag-header-cell-resize{right:auto;left:-3px}
.gridstart.gridstart .ag-tab-guard{position:absolute;width:0;height:0;outline:0}
.gridstart.gridstart .ag-row{display:flex;position:absolute;left:0;top:0;width:100%;transition:none;contain:strict}
.gridstart.gridstart .ag-cell{display:block;position:absolute;top:0;height:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gridstart.gridstart .ag-cell-wrapper{display:flex;align-items:center;gap:4px;width:auto;height:100%}
.gridstart.gridstart .ag-right-aligned-cell .ag-cell-wrapper{justify-content:flex-end}
.gridstart.gridstart :is(.ag-selection-checkbox,.ag-header-select-all):not([hidden]){display:inline-flex;position:relative;flex:none;width:auto;height:auto;margin:0}
.gridstart.gridstart .ag-header-select-all:not(:last-child){margin-inline-end:8px}
.gridstart.gridstart .ag-selection-checkbox::before,.gridstart.gridstart .ag-header-select-all::before{content:"";position:absolute;inset:-8px}
.gridstart.gridstart :is(.ag-selection-checkbox,.ag-header-select-all) .ag-checkbox-input{position:relative;width:16px;height:16px;margin:0;opacity:1;appearance:auto;accent-color:var(--ag-accent-color,#2196f3);cursor:pointer}
.gridstart.gridstart :is(.ag-selection-checkbox,.ag-header-select-all) .ag-checkbox-input:disabled{cursor:auto}
.gridstart.gridstart .ag-full-width-anchor{display:block;position:sticky;left:0;flex:none;width:var(--gs-view,100%);height:100%;overflow:hidden}
.gridstart.gridstart .ag-full-width-anchor>.ag-cell-wrapper{padding-right:var(--ag-cell-horizontal-padding,16px);border-left:var(--ag-cell-horizontal-padding,16px) solid transparent}
.gridstart.gridstart .ag-group-value{overflow:hidden;text-overflow:ellipsis}
.gridstart.gridstart :is(.ag-fill-handle,.ag-range-handle){display:block;position:absolute;right:-1px;bottom:-1px;z-index:3;width:6px;height:6px}
.gridstart.gridstart .ag-status-bar{display:flex;flex:none;justify-content:space-between;overflow:hidden}
.gridstart.gridstart :is(.ag-status-bar-left,.ag-status-bar-center,.ag-status-bar-right,.ag-status-panel-aggregations){display:inline-flex;align-items:center}
.gridstart.gridstart .ag-status-bar .ag-hidden{display:none}
.gridstart.gridstart .ag-overlay{display:grid;position:absolute;inset:0;place-items:center;pointer-events:none}
.gridstart.gridstart .ag-overlay[hidden]{display:none}
.gridstart.gridstart .ag-cell>:is(.ag-cell-edit-wrapper,.ag-cell-editor){display:flex;width:100%;height:100%;line-height:normal}
.gridstart.gridstart .ag-cell-edit-wrapper :is(.ag-cell-editor,.ag-wrapper){display:flex;flex:1;align-items:center;min-width:0;width:auto;height:100%}
.gridstart.gridstart .ag-cell-edit-wrapper .ag-input-field-input{flex:1;min-width:0;width:100%;height:100%;margin:0}
.gridstart.gridstart .ag-cell-edit-wrapper input[type=number]:not(.ag-number-field-input-stepper){appearance:textfield}
.gridstart.gridstart .ag-cell-edit-wrapper input[type=number]:not(.ag-number-field-input-stepper)::-webkit-inner-spin-button{appearance:none;margin:0}
.gridstart.gridstart .ag-checkbox-edit{align-items:center}
.gridstart.gridstart .ag-checkbox-edit .ag-input-field-input{flex:none;width:13px;height:13px;margin:3px 3px 3px 4px;opacity:1;appearance:auto;accent-color:var(--ag-accent-color,#2196f3)}
.gridstart.gridstart .ag-picker-field-display{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gridstart-popup.gridstart-popup{display:contents}
.gridstart-popup .ag-popup-child{z-index:100;box-sizing:border-box}
.gridstart-popup .ag-select-list{overflow:hidden auto}
:where(.gridstart-popup .ag-list-item){display:flex;align-items:center;min-height:28px}
.gridstart-popup textarea{display:block;resize:none;box-sizing:border-box}
.gridstart-popup .ag-filter-menu{display:block;min-width:180px;overflow:auto;resize:both}
.gridstart-popup .ag-filter-menu *{box-sizing:border-box}
.gridstart-popup .ag-filter{display:block;width:100%}
.gridstart-popup .ag-filter-body-wrapper{display:flex;flex-direction:column}
.gridstart-popup :is(.ag-labeled,.ag-input-wrapper,.ag-picker-field-wrapper){display:flex;align-items:center}
.gridstart-popup .ag-input-wrapper{position:relative;flex:1 1 auto;min-width:0}
.gridstart-popup :is(.ag-checkbox,.ag-radio-button) .ag-input-wrapper{flex:none;width:16px;height:16px}
.gridstart-popup :is(.ag-checkbox,.ag-radio-button) .ag-input-field-input{width:16px;height:16px;margin:0;opacity:1;appearance:auto;accent-color:var(--ag-accent-color,#2196f3)}
.gridstart-popup .ag-label-align-right .ag-label{order:1}
.gridstart-popup .ag-picker-field{display:flex;align-items:center}
.gridstart-popup .ag-picker-field-wrapper{flex:1 1 auto;min-width:0}
.gridstart-popup .ag-picker-field-display{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gridstart-popup .ag-filter-condition{display:flex;justify-content:center}
.gridstart-popup .ag-set-filter-list{min-width:max(200px,100%)}
.gridstart-popup .ag-virtual-list-viewport{position:relative;overflow:auto;width:100%;outline:0}
.gridstart-popup .ag-virtual-list-container{position:relative;overflow:hidden}
.gridstart-popup .ag-virtual-list-item{position:absolute;width:100%;outline:0;cursor:default;user-select:none}
.gridstart-popup .ag-set-filter-item{display:flex;align-items:center;height:100%}
.gridstart-popup .ag-set-filter-item-checkbox{flex:1;min-width:0;height:100%}
.gridstart-popup .ag-set-filter-item-checkbox .ag-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gridstart-popup .ag-set-filter-group-icons:not(.ag-hidden){display:block;flex:none;width:16px;cursor:pointer}
.gridstart-popup .ag-filter-apply-panel{display:flex;justify-content:flex-end;overflow:hidden}
.gridstart-popup .ag-input-field-input:not([type=checkbox],[type=radio]){flex:1;min-width:0;width:100%}
:is(.gridstart,.gridstart-popup) .ag-input-field-clear-button{display:flex;position:absolute;right:4px;top:0;height:100%;align-items:center}
:is(.gridstart,.gridstart-popup) .ag-floating-filter .ag-input-wrapper{display:flex;position:relative;flex:1;align-items:center;min-width:0;width:100%}
:is(.gridstart,.gridstart-popup) .ag-input-field-search-icon:not([hidden]){display:flex;position:absolute;left:6px;top:0;height:100%;align-items:center;pointer-events:none}

:where(.gridstart .ag-cell-inline-editing){padding:0;background:var(--gs-bg);box-shadow:inset 0 0 0 1px var(--ag-accent-color,#2196f3)}
:where(.gridstart .ag-cell-edit-wrapper :is(.ag-input-field-input,.ag-picker-field-wrapper)){padding:0 calc(var(--ag-cell-horizontal-padding,16px) - 1px);border:1px solid transparent;border-radius:0;outline:0;background:transparent;color:inherit;font:inherit}
:where(.gridstart .ag-right-aligned-cell .ag-input-field-input){text-align:right}
:where(.gridstart .ag-checkbox-edit){padding:0 var(--ag-cell-horizontal-padding,16px)}
:where(.gridstart .ag-picker-field-wrapper){cursor:default}
:where(.gridstart-popup .ag-filter-body-wrapper){gap:8px;padding:12px}
:where(.gridstart-popup .ag-filter-condition){gap:16px}
:where(.gridstart-popup .ag-label){user-select:none}
:where(.gridstart-popup .ag-label-align-right .ag-label){margin-inline-start:6px}
:where(.gridstart-popup .ag-filter-menu .ag-picker-field-wrapper,.gridstart-popup .ag-filter-menu .ag-input-field-input:not([type=checkbox],[type=radio]),.gridstart .ag-floating-filter .ag-input-field-input){min-height:28px;padding:0 8px;border:1px solid var(--ag-input-border-color,var(--ag-border-color,#c3c8cd));border-radius:4px;outline:0;background:var(--ag-input-background-color,transparent);color:inherit;font:inherit;font-weight:400}
:where(.gridstart-popup .ag-filter-menu .ag-picker-field-wrapper:focus,.gridstart-popup .ag-filter-menu .ag-input-field-input:focus-visible,.gridstart .ag-floating-filter .ag-input-field-input:focus){border-color:var(--ag-accent-color,#2196f3);box-shadow:0 0 0 2px color-mix(in srgb,transparent,var(--ag-accent-color,#2196f3) 40%)}
:where(.gridstart-popup .ag-input-field-input[aria-invalid]){border-color:var(--ag-invalid-color,#e02525)}
:where(.gridstart,.gridstart-popup) :where(.ag-input-field-search .ag-input-field-input){padding-left:24px}
:where(.gridstart,.gridstart-popup) :where(.ag-input-field-input-with-clear-button){padding-right:22px}
:where(.gridstart,.gridstart-popup) :where(.ag-input-field-clear-button){padding:0 4px;border:0;background:none;color:inherit;font:inherit;opacity:.6;cursor:pointer}
:where(.gridstart,.gridstart-popup) :where(.ag-input-field-search-icon){opacity:.6}
:where(.gridstart-popup .ag-filter-menu .ag-disabled,.gridstart .ag-floating-filter .ag-disabled){opacity:.5}
:where(.gridstart,.gridstart-popup) :where(.ag-icon-filter)::before{content:'⏷'}
:where(.gridstart,.gridstart-popup) :where(.ag-icon-search)::before{content:'⌕'}
:where(.gridstart-popup) :where(.ag-icon-tree-closed)::before{content:'▸'}
:where(.gridstart-popup) :where(.ag-icon-tree-open)::before{content:'▾'}
:where(.gridstart-popup) :where(.ag-icon-tree-indeterminate)::before{content:'–'}
:where(.gridstart-popup .ag-mini-filter){margin:12px}
:where(.gridstart-popup .ag-set-filter-list){padding-bottom:8px}
:where(.gridstart-popup .ag-filter-no-matches,.gridstart-popup .ag-filter-loading){padding:0 12px 12px}
:where(.gridstart-popup .ag-set-filter-body-wrapper){gap:0;padding:0}
:where(.gridstart-popup .ag-set-filter-item){padding:0 12px 0 calc(12px + var(--ag-indentation-level,0)*var(--ag-set-filter-indent-size,20px))}
:where(.gridstart-popup .ag-set-filter-group-icons){margin-inline-end:6px}
:where(.gridstart-popup .ag-set-filter-add-group-indent){padding-inline-start:calc(34px + var(--ag-indentation-level,0)*var(--ag-set-filter-indent-size,20px))}
:where(.gridstart-popup .ag-filter-virtual-list-item:hover){background:var(--ag-row-hover-color,color-mix(in srgb,var(--ag-background-color,#fff),#2196f3 14%))}
:where(.gridstart-popup .ag-filter-virtual-list-item:focus-visible){box-shadow:inset 0 0 0 2px color-mix(in srgb,transparent,var(--ag-accent-color,#2196f3) 60%)}
:where(.gridstart-popup .ag-set-filter-item-missing-label){opacity:.6}
:where(.gridstart-popup .ag-filter-apply-panel){gap:8px;padding:12px;border-top:1px solid var(--ag-border-color,#dcdfe2)}
:where(.gridstart-popup .ag-standard-button){min-height:28px;padding:0 12px;border:1px solid var(--ag-border-color,#c3c8cd);border-radius:4px;background:var(--ag-background-color,#fff);color:inherit;font:inherit;cursor:pointer}
:where(.gridstart-popup .ag-standard-button:disabled){opacity:.5;cursor:default}
:where(.gridstart .ag-floating-filter){gap:8px;padding:0 calc(var(--ag-cell-horizontal-padding,16px) / 2);border-top:1px solid var(--gs-line)}
:where(.gridstart .ag-floating-filter-button-button){padding:0 2px;border:0;background:none;color:inherit;font:inherit;cursor:pointer;opacity:.6}
:where(.gridstart .ag-header-cell-filter-button){margin-inline-start:6px;cursor:pointer;opacity:.5}
:where(.gridstart) :where(.ag-filter-active,.ag-has-menu-open){color:var(--ag-accent-color,#2196f3);opacity:1}
:where(.gridstart .ag-cell-editing-error){box-shadow:inset 0 0 0 1px var(--ag-invalid-color,#e02525);color:var(--ag-invalid-color,#e02525)}
:where(.gridstart .ag-cell-batch-edit){background:var(--ag-cell-batch-edit-background-color,color-mix(in srgb,var(--gs-bg),#dfb317 18%))}
:where(.gridstart .ag-row-editing-invalid){background:color-mix(in srgb,var(--gs-bg),var(--ag-invalid-color,#e02525) 8%)}
:where(.gridstart .ag-checkbox-input:not(:disabled)){cursor:pointer}
:where(.gridstart-popup .ag-popup-child){background:var(--ag-background-color,#fff);color:var(--ag-foreground-color,#181d1f);font-family:var(--ag-font-family,system-ui,sans-serif);font-size:var(--ag-font-size,14px);border:1px solid var(--ag-border-color,#dcdfe2);border-radius:4px;box-shadow:0 4px 16px #0003}
:where(.gridstart-popup .ag-list-item){padding:0 12px;cursor:default;user-select:none}
:where(.gridstart-popup .ag-active-item){background:var(--ag-row-hover-color,color-mix(in srgb,var(--ag-background-color,#fff),#2196f3 14%))}
:where(.gridstart-popup .ag-cell-edit-wrapper input,.gridstart-popup textarea){padding:8px;border:0;outline:0;background:transparent;color:inherit;font:inherit}
:where(.gridstart){--gs-bg:var(--ag-background-color,#fff);--gs-fg:var(--ag-foreground-color,#181d1f);--gs-line:var(--ag-border-color,#dcdfe2);
  border:1px solid var(--gs-line);border-radius:var(--ag-wrapper-border-radius,8px);
  user-select:none;background:var(--gs-bg);color:var(--gs-fg);font-family:var(--ag-font-family,system-ui,sans-serif);font-size:var(--ag-font-size,14px)}
:where(.gridstart .ag-header){background:var(--ag-header-background-color,#fafafb);color:var(--ag-header-foreground-color,var(--gs-fg));
  border-bottom:1px solid var(--gs-line);font-weight:var(--ag-header-font-weight,500)}
:where(.gridstart .ag-header-cell,.gridstart .ag-header-group-cell,.gridstart .ag-cell:not(.ag-cell-inline-editing)){padding:0 var(--ag-cell-horizontal-padding,16px)}
:where(.gridstart .ag-header-cell-label,.gridstart .ag-header-group-cell-label){gap:6px}
:where(.gridstart .ag-header-row-column-group .ag-header-group-cell){border-bottom:1px solid var(--gs-line);border-right:1px solid var(--gs-line)}
:where(.gridstart .ag-header-cell-sortable){cursor:pointer;user-select:none}
:where(.gridstart .ag-header-cell-sortable:focus-visible,.gridstart .ag-group-toggle:focus-visible,.gridstart .ag-header-expand-icon:focus-visible){outline:2px solid var(--ag-accent-color,#2196f3);outline-offset:-2px}
:where(.gridstart .ag-row){background:var(--gs-bg)}
:where(.gridstart .ag-row)::after{content:"";position:absolute;left:0;right:0;bottom:0;z-index:2;height:1px;background:var(--ag-row-border-color,var(--gs-line));pointer-events:none}
:where(.gridstart .ag-row-odd){background:var(--ag-odd-row-background-color,var(--gs-bg))}
:where(.gridstart .ag-row:hover){background:var(--ag-row-hover-color,color-mix(in srgb,var(--gs-bg),#2196f3 8%))}
:where(.gridstart.ag-selectable){user-select:text}
:where(.gridstart .ag-row-selected){background:var(--ag-selected-row-background-color,color-mix(in srgb,var(--gs-bg),#2196f3 16%))}
:where(.gridstart .ag-row-selected:hover){background:var(--ag-selected-row-background-color,color-mix(in srgb,var(--gs-bg),#2196f3 22%))}
:where(.gridstart .ag-cell:focus-visible){outline:2px solid var(--ag-accent-color,#2196f3);outline-offset:-2px}
:where(.gridstart .ag-header-row){background-color:inherit}
:where(.gridstart .ag-grid-pinned-top-rows-container,.gridstart .ag-grid-pinned-bottom-rows-container){background:var(--gs-bg)}
:where(.gridstart .ag-grid-pinned-top-rows-container){border-bottom:1px solid var(--gs-line)}
:where(.gridstart .ag-grid-pinned-bottom-rows-container){border-top:1px solid var(--gs-line)}
:where(.gridstart .ag-cell-last-left-pinned,.gridstart .ag-header-cell-last-left-pinned,.gridstart .ag-grid-pinned-left-cells>.ag-header-group-cell:last-child){border-right:1px solid var(--gs-line)}
:where(.gridstart .ag-cell-first-right-pinned,.gridstart .ag-header-cell-first-right-pinned,.gridstart .ag-grid-pinned-right-cells>.ag-header-group-cell:first-child){border-left:1px solid var(--gs-line)}
:where(.gridstart .ag-header-cell:focus-visible,.gridstart .ag-header-group-cell:focus-visible,.gridstart .ag-row:focus-visible){outline:2px solid var(--ag-accent-color,#2196f3);outline-offset:-2px}
:where(.gridstart .ag-header-cell-resize)::after{content:"";position:absolute;top:30%;left:3px;width:2px;height:40%;background:var(--gs-line)}
:where(.gridstart .ag-header-cell-moving){opacity:.5}
:where(.gridstart .ag-header-highlight-before)::before,:where(.gridstart .ag-header-highlight-after)::before{content:"";position:absolute;top:0;width:3px;height:100%;background:var(--ag-accent-color,#2196f3)}
:where(.gridstart .ag-header-highlight-before)::before{left:0}
:where(.gridstart .ag-header-highlight-after)::before{right:0}
:where(.gridstart-ghost){position:fixed;z-index:9999;padding:6px 12px;border:1px solid #bdc3c7;border-radius:4px;background:#fff;color:#181d1f;font:500 13px system-ui,sans-serif;box-shadow:0 2px 8px #0003;pointer-events:none}
:where(.gridstart-ghost-hides){opacity:.6;text-decoration:line-through}
:where(.gridstart .ag-right-aligned-cell){text-align:right;font-variant-numeric:tabular-nums}
:where(.gridstart .ag-group-toggle,.gridstart .ag-header-expand-icon){flex:none;width:20px;height:20px;padding:0;border:0;border-radius:3px;background:none;color:inherit;font:inherit;line-height:20px;cursor:pointer}
:where(.gridstart .ag-cell-range-selected){background-color:var(--ag-range-selection-background-color,color-mix(in srgb,transparent,var(--ag-accent-color,#2196f3) 16%))}
:where(.gridstart .ag-cell-range-selected-2){background-color:color-mix(in srgb,transparent,var(--ag-accent-color,#2196f3) 28%)}
:where(.gridstart .ag-cell-range-selected-3){background-color:color-mix(in srgb,transparent,var(--ag-accent-color,#2196f3) 40%)}
:where(.gridstart .ag-cell-range-selected-4){background-color:color-mix(in srgb,transparent,var(--ag-accent-color,#2196f3) 52%)}
:where(.gridstart :is(.ag-cell-range-top,.ag-selection-fill-top)){--gs-t:1px}
:where(.gridstart :is(.ag-cell-range-right,.ag-selection-fill-right)){--gs-r:-1px}
:where(.gridstart :is(.ag-cell-range-bottom,.ag-selection-fill-bottom)){--gs-b:-2px}
:where(.gridstart :is(.ag-cell-range-left,.ag-selection-fill-left)){--gs-l:1px}
:where(.gridstart :is(.ag-cell-range-selected,.ag-selection-fill-top,.ag-selection-fill-right,.ag-selection-fill-bottom,.ag-selection-fill-left)){--gs-edge:var(--ag-range-selection-border-color,var(--ag-accent-color,#2196f3));box-shadow:inset 0 var(--gs-t,0px) var(--gs-edge),inset var(--gs-r,0px) 0 var(--gs-edge),inset 0 var(--gs-b,0px) var(--gs-edge),inset var(--gs-l,0px) 0 var(--gs-edge)}
:where(.gridstart :is(.ag-fill-handle,.ag-range-handle)){background:var(--ag-range-selection-border-color,var(--ag-accent-color,#2196f3))}
:where(.gridstart .ag-fill-handle){cursor:crosshair}
:where(.gridstart .ag-range-handle){cursor:nwse-resize}
:where(.gridstart .ag-header-range-highlight){background:var(--ag-range-header-highlight-color,color-mix(in srgb,var(--gs-bg),var(--ag-accent-color,#2196f3) 24%))}
:where(.gridstart .ag-status-bar:not([hidden])){min-height:32px;padding:0 var(--ag-cell-horizontal-padding,16px);border-top:1px solid var(--gs-line);font-size:.93em}
:where(.gridstart .ag-status-name-value){margin:0 8px;white-space:nowrap}
:where(.gridstart .ag-status-name-value-value){font-weight:600;font-variant-numeric:tabular-nums}
:where(.gridstart .ag-group-child-count){opacity:.7}
`;
