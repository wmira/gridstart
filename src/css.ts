import { ICON_CSS } from './icons';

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
.gridstart.gridstart .ag-root-wrapper-body{display:flex;position:relative;flex:1 1 0;min-height:0;overflow:hidden}
.gridstart.gridstart .ag-root{display:flex;position:relative;flex:1 1 0;flex-direction:column;min-width:0;min-height:0;overflow:hidden}
.gridstart.gridstart.ag-layout-auto-height{height:auto}
.gridstart.gridstart.ag-layout-auto-height>.ag-root-wrapper-body,.gridstart.gridstart.ag-layout-auto-height>.ag-root-wrapper-body>.ag-root>.ag-body-viewport{flex:none}
.gridstart.gridstart.ag-layout-auto-height>.ag-root-wrapper-body>.ag-root>.ag-body-viewport{overflow-y:hidden}
.gridstart.gridstart .ag-column-drop-wrapper{display:flex;flex:none;overflow:hidden}
.gridstart.gridstart .ag-column-drop-horizontal{display:flex;flex:1 1 100%;align-items:center;min-width:0;overflow:hidden;white-space:nowrap}
.gridstart.gridstart .ag-column-drop-horizontal-half-width{flex-basis:50%;width:50%}
.gridstart.gridstart .ag-column-drop-horizontal .ag-column-drop-list{display:flex;flex:1;align-items:center;min-width:0;height:100%;overflow:auto hidden;scrollbar-width:none}
.gridstart.gridstart .ag-column-drop-cell{display:flex;flex:none;align-items:center;outline-offset:-1px;cursor:pointer}
.gridstart.gridstart .ag-column-drop-cell-text{flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gridstart.gridstart :is(.ag-column-drop-cell-drag-handle,.ag-column-drop-cell-button,.ag-sort-indicator-container){flex:none}
.gridstart.gridstart .ag-column-drop-vertical{display:flex;position:relative;flex:1 1 0;flex-direction:column;min-height:50px;overflow:hidden}
.gridstart.gridstart .ag-column-drop-title-bar{display:flex;flex:none;align-items:center}
.gridstart.gridstart .ag-column-drop-vertical .ag-column-drop-list{display:flex;position:relative;flex:1 1 0;flex-direction:column;align-items:stretch;min-height:0;overflow:hidden auto}
.gridstart.gridstart .ag-side-bar{display:flex;position:relative;flex:none;flex-direction:row-reverse;min-height:0}
.gridstart.gridstart .ag-side-bar-left{order:-1;flex-direction:row}
.gridstart.gridstart .ag-side-buttons{display:block;position:relative;flex:none;overflow:hidden}
.gridstart.gridstart .ag-side-button-button{display:flex;position:relative;flex-direction:column;align-items:center;cursor:pointer}
.gridstart.gridstart .ag-side-button-label{writing-mode:vertical-lr}
.ag-tool-panel-wrapper{box-sizing:border-box}
.gridstart.gridstart .ag-tool-panel-wrapper{display:flex;position:relative;flex:none;min-width:0}
.gridstart.gridstart .ag-tool-panel-content{display:flex;flex:1 1 0;flex-direction:column;min-width:0;height:100%;overflow:hidden auto}
.gridstart.gridstart .ag-tool-panel-horizontal-resize{position:absolute;top:0;z-index:1;width:5px;height:100%;cursor:ew-resize;touch-action:none}
.gridstart.gridstart .ag-side-bar-right .ag-tool-panel-horizontal-resize{left:-3px;right:auto}
.gridstart.gridstart .ag-side-bar-left .ag-tool-panel-horizontal-resize{left:auto;right:-3px}
:is(.gridstart,.gridstart-popup) .ag-column-panel{display:flex;flex:1 1 0;flex-direction:column;min-height:0;overflow:hidden}
:is(.gridstart,.gridstart-popup) .ag-column-select{display:flex;position:relative;flex:3 1 0;flex-direction:column;min-height:50px;overflow:hidden}
:is(.gridstart,.gridstart-popup) .ag-column-select-header{display:flex;flex:none;align-items:center}
:is(.gridstart,.gridstart-popup) :is(.ag-column-select-header-icon,.ag-column-group-icons,.ag-column-select-header-checkbox,.ag-column-select-checkbox){flex:none;cursor:pointer}
:is(.gridstart,.gridstart-popup) .ag-column-select-header-filter-wrapper{flex:1 1 auto;min-width:0}
:is(.gridstart,.gridstart-popup) .ag-column-select-list{position:relative;flex:1 1 0;min-height:0;overflow:hidden}
:is(.gridstart,.gridstart-popup) .ag-column-select :is(.ag-labeled,.ag-input-wrapper),.gridstart .ag-pivot-mode-select{display:flex;align-items:center}
:is(.gridstart,.gridstart-popup) .ag-column-select .ag-input-wrapper{position:relative;flex:1 1 auto;min-width:0}
:is(.gridstart,.gridstart-popup) .ag-column-select .ag-checkbox-input-wrapper{flex:none;width:16px;height:16px}
:is(.gridstart,.gridstart-popup) .ag-column-select .ag-checkbox-input{width:16px;height:16px;margin:0;opacity:1;appearance:auto;accent-color:var(--ag-accent-color,#2196f3)}
:is(.gridstart,.gridstart-popup) .ag-column-select .ag-text-field-input{flex:1;min-width:0;width:100%}
:is(.gridstart,.gridstart-popup) .ag-column-select-virtual-list-viewport{position:relative;height:100%;overflow:auto;outline:0}
:is(.gridstart,.gridstart-popup) .ag-column-select-virtual-list-container{position:relative;overflow:hidden}
:is(.gridstart,.gridstart-popup) .ag-column-select-virtual-list-item{position:absolute;width:100%;user-select:none}
:is(.gridstart,.gridstart-popup) :is(.ag-column-select-column,.ag-column-select-column-group){display:flex;position:relative;align-items:center;height:100%}
:is(.gridstart,.gridstart-popup) .ag-column-select-column-label{flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ag-tool-panel-wrapper .ag-filter-toolpanel{display:flex;flex:1 1 0;flex-direction:column;min-width:0;min-height:0;overflow:hidden}
.ag-tool-panel-wrapper .ag-filter-toolpanel-search{display:flex;flex:none;align-items:center}
.ag-tool-panel-wrapper .ag-filter-toolpanel-search-input{flex:1 1 auto;min-width:0}
.ag-tool-panel-wrapper .ag-filter-toolpanel-expand{display:flex;flex:none;cursor:pointer}
.ag-tool-panel-wrapper .ag-filter-toolpanel-expand:not(:has(>.ag-icon:not(.ag-hidden))){display:none}
.ag-tool-panel-wrapper .ag-filter-list-panel{flex:1 1 0;min-height:0;overflow:hidden auto}
.ag-tool-panel-wrapper .ag-filter-toolpanel-instance-body{--ag-indentation-level:0}
.ag-tool-panel-wrapper .ag-filter-toolpanel-header{display:flex;align-items:center;cursor:pointer;user-select:none}
.ag-tool-panel-wrapper .ag-filter-toolpanel-group:not(.ag-has-filter)>.ag-filter-toolpanel-group-title-bar .ag-filter-toolpanel-group-instance-header-icon{display:none}
.gridstart .ag-pivot-mode-panel,.gridstart .ag-column-panel-buttons{display:flex;flex:none}
.gridstart .ag-pivot-mode-select .ag-label{order:1}
.gridstart.gridstart .ag-toggle-button-input-wrapper{display:block;position:relative;flex:none;width:28px;height:18px;border-radius:9px}
.gridstart.gridstart .ag-toggle-button-input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
:is(.gridstart,.gridstart-popup) :is(.ag-resizer-wrapper,.ag-resizer){position:absolute;left:0;right:0;bottom:0;height:5px;z-index:1;pointer-events:auto}
:is(.gridstart,.gridstart-popup) .ag-resizer{cursor:ns-resize;touch-action:none}
.ag-column-select .ag-tab-guard{position:absolute;width:0;height:0;outline:0}
.gridstart-popup .ag-dialog{display:flex;flex-direction:column;overflow:hidden}
.gridstart-popup .ag-panel-title-bar{display:flex;flex:none;align-items:center;cursor:move;touch-action:none}
.gridstart-popup .ag-panel-title-bar-title{flex:1 1 auto}
.gridstart-popup .ag-panel-title-bar-button{cursor:pointer}
.gridstart-popup .ag-panel-content-wrapper{display:flex;flex:1 1 0;flex-direction:column;min-height:0}
.gridstart-popup .ag-select-agg-func-popup{max-height:200px;overflow:hidden auto}
.gridstart-popup .ag-select-agg-func-virtual-list-item{position:static}
.gridstart.gridstart .ag-header{display:block;position:sticky;top:0;z-index:2;min-width:100%;min-height:0;overflow:visible}
.gridstart.gridstart .ag-header-row{display:flex;position:relative;width:100%;overflow:visible}
.gridstart.gridstart :is(.ag-header-cell,.ag-header-group-cell){display:flex;position:absolute;top:0;height:100%;align-items:center;overflow:hidden;overflow:clip}
.gridstart.gridstart .ag-header-group-cell-label{display:flex;position:sticky;left:calc(var(--gs-left,0px) + var(--ag-cell-horizontal-padding,16px));flex:none;align-items:center;max-width:100%;min-width:0;overflow:visible}
.gridstart.gridstart .ag-header-cell-label{display:flex;flex:1;align-items:center;align-self:auto;min-width:0;overflow:visible}
.gridstart.gridstart :is(.ag-header-cell-text,.ag-header-group-text){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gridstart.gridstart .ag-header-cell-wrap-text :is(.ag-header-cell-text,.ag-header-group-text){white-space:normal}
.gridstart.gridstart .ag-right-aligned-header .ag-header-cell-label{flex-direction:row-reverse}
.gridstart.gridstart .ag-floating-filter{overflow:visible}
.gridstart.gridstart :is(.ag-floating-filter-body,.ag-floating-filter-full-body){display:flex;position:relative;flex:1 1 auto;align-items:center;height:100%;min-width:0}
.gridstart.gridstart .ag-floating-filter-input{display:flex;flex:1 1 auto;align-items:center;min-width:0;width:100%}
.gridstart.gridstart :is(.ag-floating-filter-input>*,.ag-date-floating-filter-wrapper>*){flex:1 1 auto;min-width:0}
.gridstart.gridstart .ag-multi-floating-filter{display:flex;flex:1 1 auto;min-width:0}
.gridstart.gridstart .ag-multi-floating-filter>*{flex:1 1 auto;min-width:0}
:is(.gridstart-popup,.ag-tool-panel-wrapper) :is(.ag-compact-menu-option,.ag-multi-filter-group-title-bar){display:flex;align-items:center;cursor:pointer;user-select:none}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-compact-menu-option-text{flex:1 1 auto}
.gridstart.gridstart :is(.ag-floating-filter-button,.ag-header-cell-filter-button){display:flex;flex:none;align-items:center;justify-content:center;min-width:16px;min-height:16px;opacity:1}
.gridstart.gridstart .ag-floating-filter .ag-input-field-input{flex:1;min-width:0;width:100%}
.gridstart.gridstart .ag-hidden,.gridstart-popup .ag-hidden{display:none!important}
.gridstart.gridstart .ag-sort-indicator-container{display:block;min-width:16px;text-align:center;white-space:nowrap}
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
.gridstart.gridstart .ag-column-last .ag-header-cell-resize{right:0;width:5px}
.gridstart.gridstart .ag-grid-pinned-right-cells .ag-header-cell-resize{right:auto;left:-3px}
.gridstart.gridstart .ag-tab-guard{position:absolute;width:0;height:0;outline:0}
.gridstart.gridstart .ag-row{display:flex;position:absolute;left:0;top:0;width:100%;transition:none;contain:strict}
.gridstart.gridstart .ag-cell{display:block;position:absolute;top:0;height:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gridstart.gridstart .ag-cell-wrapper{display:flex;align-items:center;gap:4px;width:auto;height:100%}
.gridstart.gridstart .ag-cell-wrap-text{white-space:normal;word-break:break-word}
.gridstart.gridstart .ag-cell-auto-height>.ag-cell-wrapper{height:auto}
.gridstart.gridstart .ag-cell-wrapper>.ag-cell-value{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.gridstart.gridstart .ag-right-aligned-cell .ag-cell-wrapper{justify-content:flex-end}
.gridstart.gridstart :is(.ag-selection-checkbox,.ag-header-select-all):not([hidden]){display:inline-flex;position:relative;flex:none;width:auto;height:auto;margin:0}
.gridstart.gridstart .ag-header-select-all:not(:last-child){margin-inline-end:8px}
.gridstart.gridstart .ag-selection-checkbox::before,.gridstart.gridstart .ag-header-select-all::before{content:"";position:absolute;inset:-8px}
.gridstart.gridstart :is(.ag-selection-checkbox,.ag-header-select-all) .ag-checkbox-input{position:relative;width:16px;height:16px;margin:0;opacity:1;appearance:auto;accent-color:var(--ag-accent-color,#2196f3);cursor:pointer}
.gridstart.gridstart :is(.ag-selection-checkbox,.ag-header-select-all) .ag-checkbox-input:disabled{cursor:auto}
.gridstart.gridstart .ag-full-width-anchor{display:block;position:sticky;left:0;flex:none;width:var(--gs-view,100%);height:100%;overflow:hidden}
.gridstart.gridstart .ag-loading{display:flex;align-items:center;gap:8px;height:100%;padding-left:var(--ag-cell-horizontal-padding,16px)}
.gridstart.gridstart .ag-loading-icon{display:inline-flex}
.gridstart.gridstart .ag-loading-icon .ag-icon{animation:gridstart-turn 1s steps(8) infinite}
.gridstart.gridstart .ag-skeleton-container{display:flex;align-items:center;width:100%;height:100%}
.gridstart.gridstart .ag-skeleton-effect{width:100%;height:1em;border-radius:4px;background:currentColor;opacity:.12;animation:gridstart-breathe 1.5s ease-in-out infinite alternate}
@keyframes gridstart-turn{to{transform:rotate(1turn)}}
@keyframes gridstart-breathe{to{opacity:.05}}
@media (prefers-reduced-motion:reduce){.gridstart.gridstart :is(.ag-loading-icon .ag-icon,.ag-skeleton-effect){animation:none}}
.gridstart.gridstart .ag-details-row{width:100%;padding:30px}
.gridstart.gridstart :is(.ag-details-row-fixed-height,.ag-details-grid-fixed-height){height:100%}
.gridstart.gridstart .ag-details-grid{width:100%}
.gridstart.gridstart .ag-full-width-anchor>.ag-cell-wrapper{padding-right:var(--ag-cell-horizontal-padding,16px);border-left:var(--ag-cell-horizontal-padding,16px) solid transparent}
.gridstart.gridstart .ag-group-value{overflow:hidden;text-overflow:ellipsis}
.gridstart.gridstart :is(.ag-fill-handle,.ag-range-handle){display:block;position:absolute;right:-1px;bottom:-1px;z-index:3;width:6px;height:6px}
.gridstart.gridstart .ag-status-bar{display:flex;flex:none;justify-content:space-between;overflow:hidden}
.gridstart.gridstart :is(.ag-status-bar-left,.ag-status-bar-center,.ag-status-bar-right,.ag-status-panel-aggregations){display:inline-flex;align-items:center}
.gridstart.gridstart .ag-paging-panel{display:flex;flex:none;align-items:center;overflow:auto hidden;scrollbar-width:thin;user-select:none}
.gridstart.gridstart :is(.ag-paging-panel,.ag-paging-page-size,.ag-paging-panel .ag-hidden).ag-hidden{display:none}
.gridstart .ag-paging-panel *{box-sizing:border-box}
.gridstart .ag-paging-panel-content{display:flex;flex:0 0 auto;align-items:center;justify-content:flex-end;min-width:100%}
.gridstart :is(.ag-paging-page-summary-panel,.ag-paging-page-numbers-panel,.ag-paging-page-numbers,.ag-paging-page-number,.ag-paging-page-number-ellipsis,.ag-paging-page-size .ag-picker-field,.ag-paging-page-size .ag-picker-field-wrapper){display:flex;align-items:center}
.gridstart :is(.ag-paging-page-number,.ag-paging-page-number-ellipsis){justify-content:center}
.gridstart :is(.ag-paging-description,.ag-paging-row-summary-content,.ag-paging-page-size){white-space:nowrap}
.gridstart .ag-paging-description .ag-paging-number{display:inline-block}
.gridstart .ag-paging-row-summary-panel{display:inline-grid;white-space:nowrap}
.gridstart .ag-paging-row-summary-panel::before{grid-area:1/1;visibility:hidden;content:var(--ag-internal-pagination-width-string)}
.gridstart.gridstart :is(.ag-paging-page-size,.ag-paging-row-summary-panel,.ag-paging-page-summary-panel,.ag-paging-button,.ag-paging-page-number){margin:0}
.gridstart .ag-paging-row-summary-content{grid-area:1/1;justify-self:center}
.gridstart .ag-paging-panel input{appearance:textfield}
.gridstart .ag-paging-panel input::-webkit-inner-spin-button{appearance:none;margin:0}
.gridstart.gridstart :is(.ag-status-bar.ag-hidden,.ag-status-bar .ag-hidden){display:none}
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
:is(.gridstart-popup,.ag-tool-panel-wrapper) :is(.ag-filter,.ag-filter-wrapper) *{box-sizing:border-box}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-filter{display:block;width:100%}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-filter-body-wrapper{display:flex;flex-direction:column}
:is(.gridstart-popup,.ag-tool-panel-wrapper) :is(.ag-labeled,.ag-input-wrapper,.ag-picker-field-wrapper){display:flex;align-items:center}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-input-wrapper{position:relative;flex:1 1 auto;min-width:0}
:is(.gridstart-popup,.ag-tool-panel-wrapper) :is(.ag-checkbox,.ag-radio-button) .ag-input-wrapper{flex:none;width:16px;height:16px}
:is(.gridstart-popup,.ag-tool-panel-wrapper) :is(.ag-checkbox,.ag-radio-button) .ag-input-field-input{width:16px;height:16px;margin:0;opacity:1;appearance:auto;accent-color:var(--ag-accent-color,#2196f3)}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-label-align-right .ag-label{order:1}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-picker-field{display:flex;align-items:center}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-picker-field-wrapper{flex:1 1 auto;min-width:0}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-picker-field-display{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-filter-condition{display:flex;justify-content:center}
.gridstart-popup .ag-set-filter-list{min-width:max(200px,100%)}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-virtual-list-viewport{position:relative;overflow:auto;width:100%;outline:0}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-virtual-list-container{position:relative;overflow:hidden}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-virtual-list-item{position:absolute;width:100%;outline:0;cursor:default;user-select:none}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-set-filter-item{display:flex;align-items:center;height:100%}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-set-filter-item-checkbox{flex:1;min-width:0;height:100%}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-set-filter-item-checkbox .ag-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-set-filter-group-icons:not(.ag-hidden){display:block;flex:none;width:16px;cursor:pointer}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-filter-apply-panel{display:flex;justify-content:flex-end;overflow:hidden}
:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-input-field-input:not([type=checkbox],[type=radio]){flex:1;min-width:0;width:100%}
.gridstart-popup .ag-menu{max-height:100%;overflow:hidden auto;user-select:none}
.gridstart-popup .ag-tabs{display:flex;flex-direction:column;min-width:220px;overflow:hidden}
.gridstart-popup .ag-tabs-header{display:flex;flex:none}
.gridstart-popup .ag-tab{display:flex;flex:1 1 auto;align-items:center;justify-content:center;cursor:pointer}
.gridstart-popup .ag-menu-body{flex:1 1 auto;min-height:0;overflow:auto}
.gridstart-popup .ag-menu-column-select-wrapper{display:flex;width:280px;height:260px}
.gridstart-popup .ag-menu-list{display:table;width:100%;cursor:default}
.gridstart-popup :is(.ag-menu-option,.ag-menu-separator){display:table-row;outline:0}
.gridstart-popup :is(.ag-menu-option-part,.ag-menu-separator-part){display:table-cell;vertical-align:middle;white-space:nowrap}
.gridstart.gridstart .ag-header-cell-menu-button{display:flex;flex:none;align-items:center;justify-content:center;width:16px}
:is(.gridstart,.gridstart-popup) .ag-input-field-clear-button{display:flex;position:absolute;right:4px;top:0;height:100%;align-items:center}
:is(.gridstart,.gridstart-popup) .ag-floating-filter .ag-input-wrapper{display:flex;position:relative;flex:1;align-items:center;min-width:0;width:100%}
:is(.gridstart,.gridstart-popup) .ag-input-field-search-icon:not([hidden]){display:flex;position:absolute;left:6px;top:0;height:100%;align-items:center;pointer-events:none}

:where(.gridstart .ag-cell-inline-editing){padding:0;background:var(--gs-bg);box-shadow:inset 0 0 0 1px var(--ag-accent-color,#2196f3)}
:where(.gridstart .ag-cell-edit-wrapper :is(.ag-input-field-input,.ag-picker-field-wrapper)){padding:0 calc(var(--ag-cell-horizontal-padding,16px) - 1px);border:1px solid transparent;border-radius:0;outline:0;background:transparent;color:inherit;font:inherit}
:where(.gridstart .ag-right-aligned-cell .ag-input-field-input){text-align:right}
:where(.gridstart .ag-checkbox-edit){padding:0 var(--ag-cell-horizontal-padding,16px)}
:where(.gridstart .ag-picker-field-wrapper){cursor:default}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-filter-body-wrapper){gap:8px;padding:12px}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-filter-condition){gap:16px}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-label){user-select:none}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-label-align-right .ag-label){margin-inline-start:6px}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) :is(.ag-filter,.ag-filter-wrapper) .ag-picker-field-wrapper,:is(.gridstart-popup,.ag-tool-panel-wrapper) :is(.ag-filter,.ag-filter-wrapper) .ag-input-field-input:not([type=checkbox],[type=radio]),.gridstart .ag-floating-filter .ag-input-field-input){min-height:28px;padding:0 8px;border:1px solid var(--ag-input-border-color,var(--ag-border-color,#c3c8cd));border-radius:4px;outline:0;background:var(--ag-input-background-color,transparent);color:inherit;font:inherit;font-weight:400}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) :is(.ag-filter,.ag-filter-wrapper) .ag-picker-field-wrapper:focus,:is(.gridstart-popup,.ag-tool-panel-wrapper) :is(.ag-filter,.ag-filter-wrapper) .ag-input-field-input:focus-visible,.gridstart .ag-floating-filter .ag-input-field-input:focus){border-color:var(--ag-accent-color,#2196f3);box-shadow:0 0 0 2px color-mix(in srgb,transparent,var(--ag-accent-color,#2196f3) 40%)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-input-field-input[aria-invalid]){border-color:var(--ag-invalid-color,#e02525)}
:where(.gridstart,.gridstart-popup) :where(.ag-input-field-search .ag-input-field-input){padding-left:24px}
:where(.gridstart,.gridstart-popup) :where(.ag-input-field-input-with-clear-button){padding-right:22px}
:where(.gridstart,.gridstart-popup) :where(.ag-input-field-clear-button){padding:0 4px;border:0;background:none;color:inherit;font:inherit;opacity:.6;cursor:pointer}
:where(.gridstart,.gridstart-popup) :where(.ag-input-field-search-icon){opacity:.6}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) :is(.ag-filter,.ag-filter-wrapper) .ag-disabled,.gridstart .ag-floating-filter .ag-disabled){opacity:.5}
:where(.gridstart .ag-header-cell-menu-button){margin-inline-start:6px;cursor:pointer;opacity:.5;transition:opacity .15s}
:where(.gridstart .ag-header-cell-menu-button:not(.ag-header-menu-always-show,.ag-has-menu-open)){opacity:0}
:where(.gridstart .ag-header-cell:hover .ag-header-cell-menu-button){opacity:1}
:where(.gridstart-popup .ag-menu-list){padding:4px 0}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-filter-separator){height:1px;background:var(--ag-border-color,#dcdfe2)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) :is(.ag-compact-menu-option,.ag-multi-filter-group-title-bar)){gap:6px;padding:8px 12px}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) :is(.ag-compact-menu-option-active,.ag-multi-filter-group-title-bar:hover)){background:var(--ag-row-hover-color,color-mix(in srgb,var(--ag-background-color,#fff),#2196f3 14%))}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) :is(.ag-compact-menu-option,.ag-multi-filter-group-title-bar):focus-visible){outline:2px solid var(--ag-accent-color,#2196f3);outline-offset:-2px}
:where(.gridstart-popup .ag-tabs-header){border-bottom:1px solid var(--ag-border-color,#dcdfe2)}
:where(.gridstart-popup .ag-tab){padding:8px;border-bottom:2px solid transparent;opacity:.6}
:where(.gridstart-popup .ag-tab:hover){opacity:1}
:where(.gridstart-popup .ag-tab-selected){border-bottom-color:var(--ag-accent-color,#2196f3);opacity:1}
:where(.gridstart-popup .ag-tab:focus-visible){outline:2px solid var(--ag-accent-color,#2196f3);outline-offset:-2px}
:where(.gridstart-popup .ag-menu-option){cursor:pointer}
:where(.gridstart-popup .ag-menu-option-active){background:var(--ag-row-hover-color,color-mix(in srgb,var(--ag-background-color,#fff),#2196f3 14%))}
:where(.gridstart-popup .ag-menu-option-disabled){opacity:.5;cursor:default}
:where(.gridstart-popup .ag-menu-option-part){padding:7px 0;line-height:16px}
:where(.gridstart-popup .ag-menu-option-icon){width:30px;padding-inline-start:10px}
:where(.gridstart-popup .ag-menu-option-text){padding-inline:4px 20px}
:where(.gridstart-popup .ag-menu-option-shortcut){padding-inline-end:8px;opacity:.6}
:where(.gridstart-popup .ag-menu-option-popup-pointer){width:24px;padding-inline-end:8px;text-align:right}
:where(.gridstart-popup .ag-menu-separator-part){height:9px}
:where(.gridstart-popup .ag-menu-separator-part)::after{content:"";display:block;height:1px;background:var(--ag-border-color,#dcdfe2)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-mini-filter){margin:12px}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-set-filter-list){padding-bottom:8px}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-filter-no-matches,:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-filter-loading){padding:0 12px 12px}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-set-filter-body-wrapper){gap:0;padding:0}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-set-filter-item){padding:0 12px 0 calc(12px + var(--ag-indentation-level,0)*var(--ag-set-filter-indent-size,20px))}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-set-filter-group-icons){margin-inline-end:6px}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-set-filter-add-group-indent){padding-inline-start:calc(34px + var(--ag-indentation-level,0)*var(--ag-set-filter-indent-size,20px))}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-filter-virtual-list-item:hover){background:var(--ag-row-hover-color,color-mix(in srgb,var(--ag-background-color,#fff),#2196f3 14%))}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-filter-virtual-list-item:focus-visible){box-shadow:inset 0 0 0 2px color-mix(in srgb,transparent,var(--ag-accent-color,#2196f3) 60%)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-set-filter-item-missing-label){opacity:.6}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-filter-apply-panel){gap:8px;padding:12px;border-top:1px solid var(--ag-border-color,#dcdfe2)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-standard-button){min-height:28px;padding:0 12px;border:1px solid var(--ag-border-color,#c3c8cd);border-radius:4px;background:var(--ag-background-color,#fff);color:inherit;font:inherit;cursor:pointer}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper) .ag-standard-button:disabled){opacity:.5;cursor:default}
:where(.gridstart .ag-floating-filter){gap:8px;padding:0 calc(var(--ag-cell-horizontal-padding,16px) / 2);border-top:1px solid var(--gs-line)}
:where(.gridstart .ag-floating-filter-button-button){padding:0 2px;border:0;background:none;color:inherit;font:inherit;cursor:pointer;opacity:.6}
:where(.gridstart .ag-header-label-icon){display:inline-flex;margin-inline-start:6px;opacity:.7}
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
:where(.gridstart .ag-cell-last-left-pinned,.gridstart .ag-grid-pinned-left-cells>.ag-header-group-cell:last-child){border-right:1px solid var(--gs-line)}
:where(.gridstart .ag-header-cell-last-left-pinned){box-shadow:inset -1px 0 var(--gs-line)}
:where(.gridstart .ag-header-cell-first-right-pinned){box-shadow:inset 1px 0 var(--gs-line)}
:where(.gridstart .ag-cell-first-right-pinned,.gridstart .ag-grid-pinned-right-cells>.ag-header-group-cell:first-child){border-left:1px solid var(--gs-line)}
:where(.gridstart .ag-header-cell:focus-visible,.gridstart .ag-header-group-cell:focus-visible,.gridstart .ag-row:focus-visible){outline:2px solid var(--ag-accent-color,#2196f3);outline-offset:-2px}
:where(.gridstart .ag-header-cell-resize)::after{content:"";position:absolute;top:30%;left:3px;width:2px;height:40%;background:var(--gs-line)}
:where(.gridstart .ag-header-cell-moving){opacity:.5}
:where(.gridstart .ag-header-highlight-before)::before,:where(.gridstart .ag-header-highlight-after)::before{content:"";position:absolute;top:0;width:3px;height:100%;background:var(--ag-accent-color,#2196f3)}
:where(.gridstart .ag-header-highlight-before)::before{left:0}
:where(.gridstart .ag-header-highlight-after)::before{right:0}
:where(.gridstart .ag-column-drop-wrapper){border-bottom:1px solid var(--gs-line);background:var(--ag-header-background-color,#fafafb)}
:where(.gridstart .ag-column-drop-horizontal){height:var(--ag-column-drop-height,42px);padding-inline-start:var(--ag-cell-horizontal-padding,16px);gap:8px}
:where(.gridstart .ag-column-drop-horizontal+.ag-column-drop-horizontal:not(.ag-hidden)){border-inline-start:1px solid var(--gs-line)}
:where(.gridstart .ag-column-drop-horizontal .ag-column-drop-list){gap:4px}
:where(.gridstart .ag-column-drop-cell){gap:4px;height:26px;padding:0 6px;border:1px solid transparent;border-radius:13px;background:var(--ag-column-drop-cell-background-color,color-mix(in srgb,var(--gs-bg),var(--gs-fg) 7%))}
:where(.gridstart .ag-column-drop-cell:focus-visible){border-color:var(--ag-accent-color,#2196f3);outline:0}
:where(.gridstart .ag-column-drop-cell-ghost){opacity:.5}
:where(.gridstart,.gridstart-popup) :where(.ag-drag-handle){color:var(--ag-drag-handle-color,inherit);cursor:grab}
:where(.gridstart,.gridstart-popup) :where(.ag-drag-handle.ag-column-select-column-readonly){opacity:.5;cursor:default}
:where(.gridstart .ag-column-drop-cell-button){opacity:.6}
:where(.gridstart .ag-column-drop-cell-button:hover){opacity:1}
:where(.gridstart .ag-column-drop-empty-message){opacity:.6}
:where(.gridstart .ag-column-drop-vertical){padding:0 12px 8px;border-top:1px solid var(--gs-line)}
:where(.gridstart .ag-column-drop-vertical .ag-column-drop-title-bar){gap:6px;padding:10px 0}
:where(.gridstart .ag-column-drop-vertical .ag-column-drop-list){gap:6px}
:where(.gridstart .ag-side-bar){background:var(--ag-side-bar-background-color,var(--ag-chrome-background-color,#fafafb))}
:where(.gridstart .ag-side-bar-right){border-inline-start:1px solid var(--gs-line)}
:where(.gridstart .ag-side-bar-left){border-inline-end:1px solid var(--gs-line)}
:where(.gridstart .ag-side-buttons){width:32px;padding-top:12px}
:where(.gridstart .ag-side-button-button){gap:6px;width:100%;padding:10px 0;border:0;background:none;color:inherit;font:inherit}
:where(.gridstart .ag-side-button-button:focus-visible){outline:2px solid var(--ag-accent-color,#2196f3);outline-offset:-2px}
:where(.gridstart .ag-side-button.ag-selected){background:var(--gs-bg)}
:where(.gridstart .ag-tool-panel-wrapper){width:var(--ag-side-bar-panel-width,250px)}
:where(.gridstart .ag-side-bar-right .ag-tool-panel-wrapper){border-inline-end:1px solid var(--gs-line)}
:where(.gridstart .ag-side-bar-left .ag-tool-panel-wrapper){border-inline-start:1px solid var(--gs-line)}
:where(.gridstart .ag-pivot-mode-panel){padding:12px;border-bottom:1px solid var(--gs-line)}
:where(.gridstart .ag-pivot-mode-select){gap:8px}
:where(.gridstart .ag-toggle-button-input-wrapper){background:color-mix(in srgb,var(--gs-bg),var(--gs-fg) 30%);transition:background .1s}
:where(.gridstart .ag-toggle-button-input-wrapper)::before{content:"";position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:7px;background:var(--gs-bg);transition:left .1s;pointer-events:none}
:where(.gridstart .ag-toggle-button-input-wrapper.ag-checked){background:var(--ag-accent-color,#2196f3)}
:where(.gridstart .ag-toggle-button-input-wrapper.ag-checked)::before{left:12px}
:where(.gridstart .ag-toggle-button-input-wrapper:focus-within){box-shadow:0 0 0 2px color-mix(in srgb,transparent,var(--ag-accent-color,#2196f3) 40%)}
:where(.gridstart,.gridstart-popup) :where(.ag-column-select-header){gap:8px;padding:12px}
:where(.gridstart,.gridstart-popup) :where(.ag-column-select .ag-text-field-input){min-height:28px;padding-block:0;border:1px solid var(--ag-border-color,#c3c8cd);border-radius:4px;outline:0;background:var(--ag-background-color,#fff);color:inherit;font:inherit}
:where(.gridstart,.gridstart-popup) :where(.ag-column-select .ag-text-field-input:focus){border-color:var(--ag-accent-color,#2196f3)}
:where(.gridstart,.gridstart-popup) :where(.ag-column-select-column,.ag-column-select-column-group){gap:6px;padding-inline:calc(12px + var(--ag-indentation-level,0)*var(--ag-column-select-indent-size,22px)) 12px}
:where(.gridstart,.gridstart-popup) :where(.ag-column-select-virtual-list-item:hover){background:var(--ag-row-hover-color,color-mix(in srgb,var(--ag-background-color,#fff),#2196f3 8%))}
:where(.gridstart,.gridstart-popup) :where(.ag-column-select-virtual-list-item:focus-visible){outline:2px solid var(--ag-accent-color,#2196f3);outline-offset:-2px}
:where(.gridstart,.gridstart-popup) :where(.ag-column-select .ag-disabled){opacity:.5}
:where(.gridstart,.gridstart-popup) :where(.ag-column-select-no-matches){padding:0 12px}
:where(.gridstart,.gridstart-popup) :where(.ag-item-highlight-top){box-shadow:inset 0 2px var(--ag-accent-color,#2196f3)}
:where(.gridstart,.gridstart-popup) :where(.ag-item-highlight-bottom){box-shadow:inset 0 -2px var(--ag-accent-color,#2196f3)}
:where(.ag-tool-panel-wrapper .ag-filter-toolpanel-search){gap:8px;padding:12px}
:where(.ag-tool-panel-wrapper .ag-filter-toolpanel-search .ag-text-field-input){min-height:28px;padding-block:0;border:1px solid var(--ag-border-color,#c3c8cd);border-radius:4px;outline:0;background:var(--ag-background-color,#fff);color:inherit;font:inherit}
:where(.ag-tool-panel-wrapper .ag-filter-toolpanel-search .ag-text-field-input:focus){border-color:var(--ag-accent-color,#2196f3)}
:where(.ag-tool-panel-wrapper .ag-filter-toolpanel-header){gap:6px;padding:7px 12px 7px calc(12px + var(--ag-indentation-level,0)*var(--ag-filter-tool-panel-group-indent,16px))}
:where(.ag-tool-panel-wrapper .ag-filter-toolpanel-header:hover){background:var(--ag-row-hover-color,color-mix(in srgb,var(--ag-background-color,#fff),#2196f3 8%))}
:where(.ag-tool-panel-wrapper .ag-filter-toolpanel-header:focus-visible){outline:2px solid var(--ag-accent-color,#2196f3);outline-offset:-2px}
:where(.ag-tool-panel-wrapper .ag-filter-toolpanel-group-level-0){border-top:1px solid var(--ag-border-color,#dcdfe2)}
:where(.ag-tool-panel-wrapper .ag-last-group-visible .ag-filter-toolpanel-group-level-0){border-bottom:1px solid var(--ag-border-color,#dcdfe2)}
:where(.ag-tool-panel-wrapper .ag-filter-toolpanel-group-title){font-weight:500}
:where(.ag-tool-panel-wrapper .ag-filter-toolpanel-instance-filter){margin:0 0 4px;border-block:1px solid var(--ag-border-color,#dcdfe2);background:var(--ag-background-color,#fff)}
:where(.ag-tool-panel-wrapper .ag-filter-toolpanel-group-instance-header-icon,.ag-tool-panel-wrapper .ag-filter-toolpanel-instance-header-icon){color:var(--ag-accent-color,#2196f3)}
:where(.ag-tool-panel-wrapper .ag-filter-toolpanel-no-matches){padding:0 12px}
:where(.gridstart .ag-column-panel-buttons){gap:8px;justify-content:flex-end;padding:12px;border-top:1px solid var(--gs-line)}
:where(.gridstart .ag-column-panel-buttons .ag-standard-button){min-height:28px;padding:0 12px;border:1px solid var(--gs-line);border-radius:4px;background:var(--gs-bg);color:inherit;font:inherit;cursor:pointer}
:where(.gridstart .ag-column-panel-buttons .ag-standard-button:disabled){opacity:.5;cursor:default}
:where(.gridstart-popup .ag-panel-title-bar){padding:10px 12px;border-bottom:1px solid var(--ag-border-color,#dcdfe2);font-weight:500}
:where(.gridstart-popup .ag-select-agg-func-popup){padding:4px 0}
:where(.gridstart-popup .ag-select-agg-func-item){padding:4px 10px;line-height:16px}
:where(.gridstart-popup .ag-select-agg-func-virtual-list-item:focus){outline:0;background:var(--ag-row-hover-color,color-mix(in srgb,var(--ag-background-color,#fff),#2196f3 14%))}
:where(.gridstart-ghost){display:flex;align-items:center;gap:6px;position:fixed;z-index:9999;padding:6px 12px;border:1px solid #bdc3c7;border-radius:4px;background:#fff;color:#181d1f;font:500 13px system-ui,sans-serif;box-shadow:0 2px 8px #0003;pointer-events:none}
:where(.gridstart-ghost-hides){opacity:.6;text-decoration:line-through}
:where(.gridstart .ag-right-aligned-cell){text-align:right;font-variant-numeric:tabular-nums}
:where(.gridstart .ag-group-toggle){display:inline-flex;align-items:center;justify-content:center}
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
:where(.gridstart .ag-status-bar:not(.ag-hidden)){min-height:32px;padding:0 var(--ag-cell-horizontal-padding,16px);border-top:1px solid var(--gs-line);font-size:.93em}
:where(.gridstart .ag-status-name-value){margin:0 8px;white-space:nowrap}
:where(.gridstart .ag-status-name-value-value){font-weight:600;font-variant-numeric:tabular-nums}
:where(.gridstart .ag-group-child-count){opacity:.7}
:where(.gridstart .ag-paging-panel){height:var(--ag-pagination-panel-height,42px);border-top:1px solid var(--gs-line)}
:where(.gridstart .ag-paging-panel-content){gap:32px;padding:0 var(--ag-cell-horizontal-padding,16px)}
:where(.gridstart .ag-paging-page-summary-panel){gap:12px}
:where(.gridstart .ag-paging-page-numbers-panel){gap:12px}
:where(.gridstart .ag-paging-page-numbers){gap:4px}
:where(.gridstart :is(.ag-paging-page-number,.ag-paging-page-number-ellipsis)){min-width:16px;padding:8px;border-radius:var(--ag-border-radius,4px);line-height:1;font-variant-numeric:tabular-nums}
:where(.gridstart .ag-paging-page-number-ellipsis){min-width:0;padding:0}
:where(.gridstart :is(.ag-paging-page-number,.ag-paging-button)){cursor:pointer}
:where(.gridstart .ag-paging-page-number:hover){background:var(--ag-row-hover-color,color-mix(in srgb,transparent,var(--ag-accent-color,#2196f3) 8%))}
:where(.gridstart .ag-paging-page-number-current){background:color-mix(in srgb,transparent,currentColor 6%);font-weight:600;cursor:default}
:where(.gridstart .ag-paging-button.ag-disabled){opacity:.5;cursor:default}
:where(.gridstart :is(.ag-paging-button,.ag-paging-page-number,.ag-paging-page-size .ag-picker-field-wrapper):focus-visible){outline:0;border-radius:var(--ag-border-radius,4px);box-shadow:0 0 0 2px color-mix(in srgb,transparent,var(--ag-accent-color,#2196f3) 47%)}
:where(.gridstart :is(.ag-paging-number,.ag-paging-row-summary-panel-number,.ag-paging-row-summary-panel)){font-weight:500;font-variant-numeric:tabular-nums}
:where(.gridstart :is(.ag-paging-row-summary-content,.ag-paging-number input)){font-weight:400}
:where(.gridstart .ag-paging-page-size .ag-label){margin-inline-end:8px}
:where(.gridstart .ag-paging-page-size .ag-picker-field-wrapper){min-width:50px;min-height:24px;padding:0 6px;gap:4px;border:1px solid var(--ag-input-border-color,var(--ag-border-color,#c3c8cd));border-radius:var(--ag-border-radius,4px);background:var(--gs-bg)}
:where(.gridstart .ag-paging-page-size .ag-picker-field-display){flex:1;min-height:1.2em}
:where(.gridstart .ag-paging-panel .ag-input-field-input){height:24px;padding:0 4px;border:1px solid var(--ag-input-border-color,var(--ag-border-color,#c3c8cd));border-radius:var(--ag-border-radius,4px);outline:0;background:var(--gs-bg);color:inherit;font:inherit;text-align:end}
:where(.gridstart .ag-paging-panel .ag-input-field-input:focus){border-color:var(--ag-accent-color,#2196f3);box-shadow:0 0 0 2px color-mix(in srgb,transparent,var(--ag-accent-color,#2196f3) 47%)}
${ICON_CSS}`;
