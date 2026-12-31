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
.gridstart .gridstart-rulers{position:absolute;width:0;height:0;overflow:hidden;visibility:hidden}
.gridstart.gridstart>.ag-aria-description-container{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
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
.ag-tool-panel-wrapper:where(.gridstart *){box-sizing:border-box}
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
:is(.gridstart,.gridstart-popup) .ag-column-select .ag-checkbox-input-wrapper{flex:none;width:var(--ag-icon-size);height:var(--ag-icon-size)}
:is(.gridstart,.gridstart-popup) .ag-column-select .ag-checkbox-input{width:var(--ag-icon-size);height:var(--ag-icon-size);margin:0;opacity:1}
:is(.gridstart,.gridstart-popup) .ag-column-select .ag-text-field-input{flex:1;min-width:0;width:100%}
:is(.gridstart,.gridstart-popup) .ag-column-select-virtual-list-viewport{position:relative;height:100%;overflow:auto;outline:0}
:is(.gridstart,.gridstart-popup) .ag-column-select-virtual-list-container{position:relative;overflow:hidden}
:is(.gridstart,.gridstart-popup) .ag-column-select-virtual-list-item{position:absolute;width:100%;user-select:none}
:is(.gridstart,.gridstart-popup) :is(.ag-column-select-column,.ag-column-select-column-group){display:flex;position:relative;align-items:center;height:100%}
:is(.gridstart,.gridstart-popup) .ag-column-select-column-label{flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel{display:flex;flex:1 1 0;flex-direction:column;min-width:0;min-height:0;overflow:hidden}
.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-search{display:flex;flex:none;align-items:center}
.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-search-input{flex:1 1 auto;min-width:0}
.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-expand{display:flex;flex:none;cursor:pointer}
.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-expand:not(:has(>.ag-icon:not(.ag-hidden))){display:none}
.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-list-panel{flex:1 1 0;min-height:0;overflow:hidden auto}
.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-instance-body{--ag-indentation-level:0}
.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-header{display:flex;align-items:center;cursor:pointer;user-select:none}
.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-group:not(.ag-has-filter)>.ag-filter-toolpanel-group-title-bar .ag-filter-toolpanel-group-instance-header-icon{display:none}
.gridstart .ag-pivot-mode-panel,.gridstart .ag-column-panel-buttons{display:flex;flex:none}
.gridstart .ag-pivot-mode-select .ag-label{order:1}
.gridstart.gridstart .ag-toggle-button-input-wrapper{display:block;position:relative;flex:none;width:var(--ag-toggle-button-width);height:var(--ag-toggle-button-height);border-radius:var(--ag-toggle-button-height)}
.gridstart.gridstart .ag-toggle-button-input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
:is(.gridstart,.gridstart-popup) :is(.ag-resizer-wrapper,.ag-resizer){position:absolute;left:0;right:0;bottom:0;height:5px;z-index:1;pointer-events:auto}
:is(.gridstart,.gridstart-popup) .ag-resizer{cursor:ns-resize;touch-action:none}
:is(.gridstart,.gridstart-popup) .ag-column-select .ag-tab-guard{position:absolute;width:0;height:0;outline:0}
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
.gridstart.gridstart .ag-header-group-cell-label{display:flex;position:sticky;left:calc(var(--gs-left,0px) + var(--ag-cell-horizontal-padding));flex:none;align-items:center;max-width:100%;min-width:0;overflow:visible}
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
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) :is(.ag-compact-menu-option,.ag-multi-filter-group-title-bar){display:flex;align-items:center;cursor:pointer;user-select:none}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-compact-menu-option-text{flex:1 1 auto}
.gridstart.gridstart :is(.ag-floating-filter-button,.ag-header-cell-filter-button){display:flex;flex:none;align-items:center;justify-content:center;min-width:var(--ag-icon-size);min-height:var(--ag-icon-size);opacity:1}
.gridstart.gridstart .ag-floating-filter .ag-input-field-input{flex:1;min-width:0;width:100%}
.gridstart.gridstart .ag-hidden,.gridstart-popup .ag-hidden{display:none!important}
.gridstart.gridstart .ag-sort-indicator-container{display:flex;align-items:center;gap:calc(var(--ag-spacing)*2);white-space:nowrap}
.gridstart.gridstart .ag-center-cols-container{display:block;position:relative;min-width:100%;min-height:0}
.gridstart.gridstart :is(.ag-grid-pinned-top-rows-container,.ag-grid-pinned-bottom-rows-container){display:block;position:sticky;z-index:1;min-width:100%}
.gridstart.gridstart :is(.ag-grid-pinned-top-rows-container,.ag-grid-pinned-bottom-rows-container)[hidden]{display:none}
.gridstart.gridstart .ag-grid-pinned-bottom-rows-container{bottom:0}
.gridstart.gridstart :is(.ag-grid-sticky-top-rows-container,.ag-grid-sticky-bottom-rows-container){display:block;position:sticky;z-index:1;min-width:100%;height:0;overflow:visible}
.gridstart.gridstart :is(.ag-grid-pinned-left-cells,.ag-grid-pinned-right-cells){display:block;position:sticky;z-index:1;flex:none;height:100%;min-width:0;background:inherit;--gs-left:0px}
.gridstart.gridstart .ag-grid-pinned-left-cells{left:0}
.gridstart.gridstart .ag-grid-pinned-right-cells{right:0;margin-left:auto}
.gridstart.gridstart .gridstart-held>.ag-row>:is(.ag-grid-pinned-left-cells,.ag-full-width-anchor){position:relative;left:var(--gs-from)}
.gridstart.gridstart .gridstart-held>.ag-row>.ag-grid-pinned-right-cells{position:relative;right:var(--gs-to)}
.gridstart.gridstart :is(.ag-grid-pinned-left-cells,.ag-grid-pinned-right-cells)::before{content:"";position:absolute;inset:0;width:auto;height:auto;z-index:-2;background-color:var(--gs-bg)}
.gridstart.gridstart :is(.ag-grid-pinned-left-cells,.ag-grid-pinned-right-cells)::after{content:"";position:absolute;inset:0;width:auto;height:auto;z-index:-1;background:inherit}
.gridstart.gridstart .ag-header-cell-resize{display:block;position:absolute;top:0;right:-3px;z-index:2;width:8px;height:100%;cursor:ew-resize;touch-action:none}
.gridstart.gridstart .ag-header :is(.ag-grid-pinned-left-cells,.ag-grid-pinned-right-cells){z-index:3}
.gridstart.gridstart .ag-column-last .ag-header-cell-resize{right:0;width:5px}
.gridstart.gridstart .ag-grid-pinned-right-cells .ag-header-cell-resize{right:auto;left:-3px}
.gridstart.gridstart .ag-tab-guard{position:absolute;width:0;height:0;outline:0}
.gridstart.gridstart .ag-row{display:flex;position:absolute;left:0;top:0;width:100%;transition:none;contain:strict}
/* Firefox forgets to stick what is in elements that it lays out by themselves, as it does with all of these together */
@supports (-moz-appearance:none){.gridstart.gridstart .ag-row{contain:layout paint style}}
.gridstart.gridstart .ag-cell{display:block;position:absolute;top:0;height:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gridstart.gridstart .ag-cell-wrapper{display:flex;align-items:center;gap:4px;width:auto;height:100%}
/* in line with the text of other cells, which stays at the top of a high row */
.gridstart.gridstart .ag-cell>.ag-cell-wrapper{height:1lh}
.gridstart.gridstart .ag-cell-wrap-text{white-space:normal;word-break:break-word}
.gridstart.gridstart .ag-cell-auto-height .ag-cell-wrapper{height:auto}
.gridstart.gridstart .ag-invisible{visibility:hidden}
.gridstart.gridstart .ag-cell-inline-editing .ag-row-drag{display:none}
.gridstart.gridstart .ag-cell-inline-editing .gridstart-hold{height:100%}
.gridstart.gridstart .ag-cell-wrapper>.ag-cell-value{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.gridstart.gridstart .ag-right-aligned-cell .ag-cell-wrapper{justify-content:flex-end}
.gridstart.gridstart :is(.ag-selection-checkbox,.ag-header-select-all):not([hidden]){display:inline-flex;position:relative;flex:none;width:auto;height:auto;margin:0}
.gridstart.gridstart .ag-header-select-all:not(:last-child){margin-inline-end:8px}
.gridstart.gridstart .ag-selection-checkbox::before,.gridstart.gridstart .ag-header-select-all::before{content:"";position:absolute;inset:-8px}
.gridstart.gridstart :is(.ag-selection-checkbox,.ag-header-select-all) .ag-checkbox-input{position:relative;width:var(--ag-icon-size);height:var(--ag-icon-size);margin:0;opacity:1;cursor:pointer}
.gridstart.gridstart :is(.ag-selection-checkbox,.ag-header-select-all) .ag-checkbox-input:disabled{cursor:auto}
.gridstart.gridstart .ag-full-width-anchor{display:block;position:sticky;left:0;flex:none;width:var(--gs-view,100%);height:100%;overflow:hidden}
.gridstart.gridstart .ag-loading{display:flex;align-items:center;gap:8px;height:100%;padding-left:var(--ag-cell-horizontal-padding)}
.gridstart.gridstart .ag-loading-icon{display:inline-flex}
.gridstart.gridstart .ag-loading-icon .ag-icon{animation:gridstart-turn 1s steps(8) infinite}
.gridstart.gridstart .ag-skeleton-container{display:flex;align-items:center;width:100%;height:100%}
.gridstart.gridstart .ag-skeleton-effect{width:100%;height:1em;border-radius:var(--ag-border-radius);background:currentColor;opacity:.12;animation:gridstart-breathe 1.5s ease-in-out infinite alternate}
@keyframes gridstart-turn{to{transform:rotate(1turn)}}
@keyframes gridstart-breathe{to{opacity:.05}}
@media (prefers-reduced-motion:reduce){.gridstart.gridstart :is(.ag-loading-icon .ag-icon,.ag-skeleton-effect){animation:none}}
.gridstart.gridstart .ag-details-row{width:100%;padding:30px}
.gridstart.gridstart :is(.ag-details-row-fixed-height,.ag-details-grid-fixed-height){height:100%}
.gridstart.gridstart .ag-details-grid{width:100%}
.gridstart.gridstart .ag-full-width-anchor>.ag-cell-wrapper{padding-right:var(--ag-cell-horizontal-padding);border-left:var(--ag-cell-horizontal-padding) solid transparent}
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
.gridstart.gridstart .ag-checkbox-edit .ag-input-field-input{flex:none;width:13px;height:13px;margin:3px 3px 3px 4px;opacity:1}
.gridstart.gridstart .ag-picker-field-display{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gridstart-popup.gridstart-popup{display:contents}
.gridstart-popup .ag-popup-child{z-index:100;box-sizing:border-box}
.gridstart-popup :is(.ag-tooltip,.ag-tooltip-custom){z-index:99999}
.gridstart-popup :is(.ag-tooltip,.ag-tooltip-custom):not(.ag-tooltip-interactive){pointer-events:none}
.gridstart-popup .ag-tooltip{overflow-wrap:break-word;white-space:normal}
.gridstart-popup .ag-tooltip-animate{transition:opacity 1s}
.gridstart-popup .ag-tooltip-animate.ag-tooltip-hiding{opacity:0}
.gridstart-popup .ag-select-list{overflow:hidden auto}
:where(.gridstart-popup .ag-list-item){display:flex;align-items:center;min-height:var(--ag-list-item-height)}
.gridstart-popup textarea{display:block;resize:none;box-sizing:border-box}
.gridstart-popup .ag-filter-menu{display:block;min-width:180px;overflow:auto;resize:both}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) :is(.ag-filter,.ag-filter-wrapper) *{box-sizing:border-box}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-filter{display:block;width:100%}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-filter-body-wrapper{display:flex;flex-direction:column}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) :is(.ag-labeled,.ag-input-wrapper,.ag-picker-field-wrapper){display:flex;align-items:center}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-input-wrapper{position:relative;flex:1 1 auto;min-width:0}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) :is(.ag-checkbox,.ag-radio-button) .ag-input-wrapper{flex:none;width:var(--ag-icon-size);height:var(--ag-icon-size)}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) :is(.ag-checkbox,.ag-radio-button) .ag-input-field-input{width:var(--ag-icon-size);height:var(--ag-icon-size);margin:0;opacity:1}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-label-align-right .ag-label{order:1}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-picker-field{display:flex;align-items:center}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-picker-field-wrapper{flex:1 1 auto;min-width:0}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-picker-field-display{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-filter-condition{display:flex;justify-content:center}
.gridstart-popup .ag-set-filter-list{min-width:max(200px,100%)}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-virtual-list-viewport{position:relative;overflow:auto;width:100%;outline:0}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-virtual-list-container{position:relative;overflow:hidden}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-virtual-list-item{position:absolute;width:100%;outline:0;cursor:default;user-select:none}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-set-filter-item{display:flex;align-items:center;height:100%}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-set-filter-item-checkbox{flex:1;min-width:0;height:100%}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-set-filter-item-checkbox .ag-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-set-filter-group-icons:not(.ag-hidden){display:block;flex:none;width:16px;cursor:pointer}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-filter-apply-panel{display:flex;justify-content:flex-end;overflow:hidden}
:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-input-field-input:not([type=checkbox],[type=radio]){flex:1;min-width:0;width:100%}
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
:is(.gridstart,.gridstart-popup) .ag-input-field-search-icon:not([hidden]){display:flex;position:absolute;inset-inline-start:var(--ag-spacing);top:0;height:100%;align-items:center;pointer-events:none}

:where(.gridstart .ag-cell-inline-editing){padding:0;border:var(--ag-cell-editing-border);background:var(--gs-bg)}
:where(.gridstart .ag-cell-edit-wrapper :is(.ag-input-field-input,.ag-picker-field-wrapper)){padding:0 calc(var(--ag-cell-horizontal-padding) - 1px);border:0;border-radius:0;outline:0;background:transparent;color:inherit;font:inherit}
:where(.gridstart .ag-right-aligned-cell .ag-input-field-input){text-align:right}
:where(.gridstart .ag-checkbox-edit){padding:0 var(--ag-cell-horizontal-padding)}
:where(.gridstart .ag-picker-field-wrapper){cursor:default}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-filter-body-wrapper){gap:var(--ag-widget-vertical-spacing);padding:var(--ag-widget-container-vertical-padding) var(--ag-widget-container-horizontal-padding)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-simple-filter-body-wrapper>:last-child){margin-bottom:var(--ag-widget-vertical-spacing)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-filter-condition){gap:calc(var(--ag-spacing)*2)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-label){user-select:none}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-label-align-right .ag-label){margin-inline:var(--ag-spacing)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) :is(.ag-filter,.ag-filter-wrapper) .ag-input-field-input:not([type=checkbox],[type=radio]),.gridstart .ag-floating-filter .ag-input-field-input){min-height:var(--ag-input-height);padding:0 var(--ag-input-padding-start);border:var(--ag-input-border);border-radius:var(--ag-input-border-radius);outline:0;background:var(--ag-input-background-color);color:var(--ag-input-text-color);font:inherit;font-weight:var(--ag-font-weight)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) :is(.ag-filter,.ag-filter-wrapper) .ag-picker-field-wrapper){min-height:var(--ag-picker-field-height);padding:0 var(--ag-spacing);border:var(--ag-picker-button-border);border-radius:var(--ag-picker-button-border-radius);outline:0;background:var(--ag-picker-button-background-color)}
:where(.gridstart,.gridstart-popup) :where(.ag-input-field-input)::placeholder{color:var(--ag-input-placeholder-text-color)}
:where(.gridstart,.gridstart-popup) :where(.ag-input-field-input:not([type=checkbox],[type=radio])):where(:disabled){border:var(--ag-input-disabled-border);background:var(--ag-input-disabled-background-color);color:var(--ag-input-disabled-text-color)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) :is(.ag-filter,.ag-filter-wrapper) .ag-input-field-input:not([type=checkbox],[type=radio]):focus-visible,.gridstart .ag-floating-filter .ag-input-field-input:focus){border:var(--ag-input-focus-border);box-shadow:var(--ag-input-focus-shadow);background:var(--ag-input-focus-background-color);color:var(--ag-input-focus-text-color)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) :is(.ag-filter,.ag-filter-wrapper) .ag-picker-field-wrapper:focus){border:var(--ag-picker-button-focus-border);box-shadow:var(--ag-focus-shadow);background:var(--ag-picker-button-focus-background-color)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-input-field-input[aria-invalid]){border:var(--ag-input-invalid-border);background:var(--ag-input-invalid-background-color);color:var(--ag-input-invalid-text-color)}
:where(.gridstart,.gridstart-popup) :where(.ag-input-field-clear-button){padding:0 calc(var(--ag-spacing)*0.5);border:0;background:none;color:inherit;font:inherit;opacity:.6;cursor:pointer}
:where(.gridstart,.gridstart-popup) :where(.ag-input-field-search-icon){--ag-icon-color:var(--ag-input-icon-color);opacity:.5}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) :is(.ag-filter,.ag-filter-wrapper) .ag-disabled,.gridstart .ag-floating-filter .ag-disabled){opacity:.5}
:where(.gridstart .ag-header-cell-menu-button){margin-inline-start:var(--ag-spacing);color:var(--ag-icon-button-color);cursor:pointer;transition:opacity .15s}
:where(.gridstart .ag-header-cell-menu-button:not(.ag-header-menu-always-show,.ag-has-menu-open)){opacity:0}
:where(.gridstart .ag-header-cell:hover .ag-header-cell-menu-button){opacity:1}
:where(.gridstart-popup .ag-menu-list){padding:calc(var(--ag-spacing)*0.5) 0}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-filter-separator){height:1px;background:var(--ag-border-color)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) :is(.ag-compact-menu-option,.ag-multi-filter-group-title-bar)){gap:calc(var(--ag-spacing)*0.75);padding:var(--ag-spacing) calc(var(--ag-spacing)*1.5)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) :is(.ag-compact-menu-option-active,.ag-multi-filter-group-title-bar:hover)){background:var(--ag-row-hover-color)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) :is(.ag-compact-menu-option,.ag-multi-filter-group-title-bar):focus-visible){outline:2px solid var(--ag-accent-color);outline-offset:-2px}
:where(.gridstart-popup .ag-tabs-header){gap:var(--ag-tab-spacing);padding:var(--ag-tab-bar-top-padding) var(--ag-tab-bar-horizontal-padding) 0;border-bottom:var(--ag-tab-bar-border);background:var(--ag-tab-bar-background-color)}
:where(.gridstart-popup .ag-tab){position:relative;padding:var(--ag-tab-top-padding) var(--ag-tab-horizontal-padding) var(--ag-tab-bottom-padding);border-inline:var(--ag-tab-selected-border-width) solid transparent;background:var(--ag-tab-background-color);color:var(--ag-tab-text-color)}
:where(.gridstart-popup .ag-tab)::after{content:"";position:absolute;inset:auto 0 0;height:var(--ag-tab-selected-underline-width);background:var(--ag-tab-selected-underline-color);opacity:0;transition:opacity var(--ag-tab-selected-underline-transition-duration)}
:where(.gridstart-popup .ag-tab:hover){background:var(--ag-tab-hover-background-color);color:var(--ag-tab-hover-text-color)}
:where(.gridstart-popup .ag-tab-selected){border-inline-color:var(--ag-tab-selected-border-color);background:var(--ag-tab-selected-background-color);color:var(--ag-tab-selected-text-color)}
:where(.gridstart-popup .ag-tab-selected)::after{opacity:1}
:where(.gridstart-popup .ag-tab:focus-visible){outline:2px solid var(--ag-accent-color);outline-offset:-2px}
:where(.gridstart-popup .ag-menu-option){cursor:pointer}
:where(.gridstart-popup .ag-menu-option-active){background:var(--ag-row-hover-color)}
:where(.gridstart-popup .ag-menu-option-disabled){opacity:.5;cursor:default}
:where(.gridstart-popup .ag-menu-option-part){padding:calc(var(--ag-spacing)*0.875) 0;line-height:16px}
:where(.gridstart-popup .ag-menu-option-icon){width:30px;padding-inline-start:calc(var(--ag-spacing)*1.25)}
:where(.gridstart-popup .ag-menu-option-text){padding-inline:calc(var(--ag-spacing)*0.5) calc(var(--ag-spacing)*2.5)}
:where(.gridstart-popup .ag-menu-option-shortcut){padding-inline-end:var(--ag-spacing);opacity:.6}
:where(.gridstart-popup .ag-menu-option-popup-pointer){width:24px;padding-inline-end:var(--ag-spacing);text-align:right}
:where(.gridstart-popup .ag-menu-separator-part){height:9px}
:where(.gridstart-popup .ag-menu-separator-part)::after{content:"";display:block;height:1px;background:var(--ag-border-color)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-mini-filter){margin:var(--ag-widget-container-vertical-padding) var(--ag-widget-container-horizontal-padding)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-set-filter-list){padding-bottom:var(--ag-spacing)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-filter-no-matches,:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-filter-loading){padding:0 calc(var(--ag-spacing)*1.5) calc(var(--ag-spacing)*1.5)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-set-filter-body-wrapper){gap:0;padding:0}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-set-filter-item){padding:0 var(--ag-widget-container-horizontal-padding) 0 calc(var(--ag-widget-container-horizontal-padding) + var(--ag-indentation-level,0)*var(--ag-set-filter-indent-size))}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-set-filter-group-icons){margin-inline-end:calc(var(--ag-spacing)*0.75)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-set-filter-add-group-indent){padding-inline-start:calc(34px + var(--ag-indentation-level,0)*var(--ag-set-filter-indent-size))}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-filter-virtual-list-item:hover){background:var(--ag-row-hover-color)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-filter-virtual-list-item:focus-visible){box-shadow:inset 0 0 0 2px color-mix(in srgb,transparent,var(--ag-accent-color) 60%)}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-set-filter-item-missing-label){opacity:.6}
:where(:is(.gridstart-popup,.ag-tool-panel-wrapper:where(.gridstart *)) .ag-filter-apply-panel){gap:var(--ag-spacing);padding:var(--ag-widget-container-vertical-padding) var(--ag-widget-container-horizontal-padding);border-top:solid var(--ag-border-width) var(--ag-border-color)}
:where(.gridstart,.gridstart-popup) :where(.ag-standard-button){padding:var(--ag-button-vertical-padding) var(--ag-button-horizontal-padding);border:var(--ag-button-border);border-radius:var(--ag-button-border-radius);background:var(--ag-button-background-color);color:var(--ag-button-text-color);font:inherit;font-weight:var(--ag-button-font-weight);cursor:pointer}
:where(.gridstart,.gridstart-popup) :where(.ag-standard-button:hover){border:var(--ag-button-hover-border);background:var(--ag-button-hover-background-color);color:var(--ag-button-hover-text-color)}
:where(.gridstart,.gridstart-popup) :where(.ag-standard-button:active){border:var(--ag-button-active-border);background:var(--ag-button-active-background-color);color:var(--ag-button-active-text-color)}
:where(.gridstart,.gridstart-popup) :where(.ag-standard-button:focus-visible){outline:0;box-shadow:var(--ag-focus-shadow)}
:where(.gridstart,.gridstart-popup) :where(.ag-standard-button:disabled){border:var(--ag-button-disabled-border);background:var(--ag-button-disabled-background-color);color:var(--ag-button-disabled-text-color);cursor:default}
:where(.gridstart .ag-floating-filter){gap:var(--ag-spacing);padding:0 calc(var(--ag-cell-horizontal-padding) / 2);border-top:var(--ag-header-row-border)}
:where(.gridstart .ag-floating-filter-button-button){padding:0;border:0;background:none;color:var(--ag-icon-button-color);font:inherit;cursor:pointer}
:where(.gridstart .ag-header-label-icon){display:inline-flex;margin-inline-start:var(--ag-spacing)}
:where(.gridstart .ag-header-cell-filter-button){margin-inline-start:var(--ag-spacing);color:var(--ag-icon-button-color);cursor:pointer}
:where(.gridstart) :where(.ag-filter-active,.ag-has-menu-open){border-radius:var(--ag-icon-button-border-radius);background:var(--ag-icon-button-active-background-color);color:var(--ag-icon-button-active-color);box-shadow:0 0 0 var(--ag-icon-button-background-spread) var(--ag-icon-button-active-background-color);opacity:1}
:where(.gridstart .ag-cell-editing-error){box-shadow:inset 0 0 0 1px var(--ag-invalid-color);color:var(--ag-invalid-color)}
:where(.gridstart .ag-cell-batch-edit){background:var(--ag-cell-batch-edit-background-color);color:var(--ag-cell-batch-edit-text-color)}
:where(.gridstart .ag-row-editing-invalid){background:var(--ag-full-row-edit-invalid-background-color)}
:where(.gridstart,.gridstart-popup) :where(.ag-checkbox-input,.ag-radio-button-input){appearance:none;box-sizing:border-box;border:solid var(--ag-checkbox-border-width) var(--ag-checkbox-unchecked-border-color);border-radius:var(--ag-checkbox-border-radius);background-color:var(--ag-checkbox-unchecked-background-color);print-color-adjust:exact;position:relative;width:var(--ag-icon-size);height:var(--ag-icon-size);margin:0;vertical-align:middle}
:where(.gridstart,.gridstart-popup) :where(.ag-radio-button-input){border-radius:50%}
:where(.gridstart,.gridstart-popup) :where(.ag-checkbox-input,.ag-radio-button-input):where(:not(:disabled)){cursor:pointer}
:where(.gridstart,.gridstart-popup) :where(.ag-checkbox-input,.ag-radio-button-input):where(:disabled){opacity:.5;filter:grayscale()}
:where(.gridstart,.gridstart-popup) :where(.ag-checkbox-input,.ag-radio-button-input):where(:focus-visible){outline:0;box-shadow:var(--ag-focus-shadow)}
:where(.gridstart,.gridstart-popup) :where(.ag-checkbox-input,.ag-radio-button-input):where(:checked){border-color:var(--ag-checkbox-checked-border-color);background-color:var(--ag-checkbox-checked-background-color)}
:where(.gridstart,.gridstart-popup) :where(.ag-checkbox-input,.ag-radio-button-input):where(:indeterminate){border-color:var(--ag-checkbox-indeterminate-border-color);background-color:var(--ag-checkbox-indeterminate-background-color)}
:where(.gridstart,.gridstart-popup) :where(.ag-checkbox-input,.ag-radio-button-input):where(:checked,:indeterminate)::before{content:"";display:block;width:100%;height:100%;-webkit-mask:var(--gs-shape) center/contain no-repeat;mask:var(--gs-shape) center/contain no-repeat}
:where(.gridstart,.gridstart-popup) :where(.ag-checkbox-input,.ag-radio-button-input):where(:checked)::before{--gs-shape:var(--ag-checkbox-checked-shape-image);background:var(--ag-checkbox-checked-shape-color)}
:where(.gridstart,.gridstart-popup) :where(.ag-radio-button-input:checked)::before{--gs-shape:var(--ag-radio-checked-shape-image)}
:where(.gridstart,.gridstart-popup) :where(.ag-checkbox-input,.ag-radio-button-input):where(:indeterminate)::before{--gs-shape:var(--ag-checkbox-indeterminate-shape-image);background:var(--ag-checkbox-indeterminate-shape-color)}
@media (forced-colors:active){:where(.gridstart,.gridstart-popup) :where(.ag-checkbox-input,.ag-radio-button-input){appearance:auto}:where(.gridstart,.gridstart-popup) :where(.ag-checkbox-input,.ag-radio-button-input)::before{display:none}}
:where(.gridstart-popup .ag-popup-child){border:var(--ag-menu-border);border-radius:var(--ag-border-radius);background:var(--ag-menu-background-color);color:var(--ag-menu-text-color);font:var(--ag-font-weight) var(--ag-font-size) var(--ag-font-family);color-scheme:var(--ag-browser-color-scheme);box-shadow:var(--ag-menu-shadow)}
:where(.gridstart-popup .ag-popup-child:is(.ag-dialog,.ag-panel)){border:var(--ag-dialog-border);background:var(--ag-panel-background-color);color:var(--ag-text-color);box-shadow:var(--ag-dialog-shadow)}
:where(.gridstart-popup .ag-popup-child:is(.ag-list,.ag-select-list,.ag-virtual-list-viewport)){border:var(--ag-picker-list-border);background:var(--ag-picker-list-background-color);color:var(--ag-text-color);box-shadow:var(--ag-dropdown-shadow)}
:where(.gridstart-popup .ag-tooltip){padding:var(--ag-widget-container-vertical-padding) var(--ag-widget-container-horizontal-padding);border:var(--ag-tooltip-border);border-radius:var(--ag-border-radius);background:var(--ag-tooltip-background-color);color:var(--ag-tooltip-text-color);box-shadow:var(--ag-popup-shadow)}
:where(.gridstart-popup .ag-tooltip.ag-cell-editor-tooltip){border:var(--ag-tooltip-error-border);background:var(--ag-tooltip-error-background-color);color:var(--ag-tooltip-error-text-color);font-weight:500}
:where(.gridstart-popup .ag-tooltip-custom){border:0;border-radius:0;background:none;color:inherit;box-shadow:none}
:where(.gridstart-popup .ag-popup-editor){background:var(--ag-background-color);box-shadow:var(--ag-cell-editing-shadow)}
:where(.gridstart-popup .ag-list-item){padding:0 calc(var(--ag-spacing)*1.5);cursor:default;user-select:none}
:where(.gridstart-popup .ag-active-item){background:var(--ag-row-hover-color)}
:where(.gridstart-popup .ag-cell-edit-wrapper input,.gridstart-popup textarea){padding:var(--ag-spacing);border:0;outline:0;background:transparent;color:inherit;font:inherit}
:where(.gridstart){--gs-bg:var(--ag-data-background-color);--gs-fg:var(--ag-foreground-color);--gs-line:var(--ag-border-color);
  border:var(--ag-wrapper-border);border-radius:var(--ag-wrapper-border-radius);color-scheme:var(--ag-browser-color-scheme);
  user-select:none;background:var(--ag-wrapper-background-color);color:var(--ag-text-color);font-family:var(--ag-font-family);font-size:var(--ag-font-size);font-weight:var(--ag-font-weight)}
:where(.gridstart .ag-header){background:var(--ag-header-background-color);color:var(--ag-header-text-color);
  border-bottom:var(--ag-header-row-border);font:var(--ag-header-font-weight) var(--ag-header-font-size) var(--ag-header-font-family)}
:where(.gridstart .ag-header-cell,.gridstart .ag-header-group-cell,.gridstart .ag-cell:not(.ag-cell-inline-editing)){padding:0 var(--ag-cell-horizontal-padding)}
:where(.gridstart .ag-cell:not(.ag-cell-inline-editing,.ag-cell-auto-height)){padding-top:1px}
:where(.gridstart .ag-header-cell-label,.gridstart .ag-header-group-cell-label){gap:var(--ag-spacing)}
:where(.gridstart .ag-header-row-column-group .ag-header-group-cell){border-bottom:var(--ag-header-row-border)}
:where(.gridstart .ag-header-cell,.gridstart .ag-header-group-cell)::after{content:"";position:absolute;right:0;top:calc(50% - var(--ag-header-column-border-height)*.5);height:var(--ag-header-column-border-height);border-right:var(--ag-header-column-border);pointer-events:none}
:where(.gridstart .ag-header-cell:not(.ag-floating-filter):hover,.gridstart .ag-header-group-cell:hover){background-image:linear-gradient(var(--ag-header-cell-hover-background-color),var(--ag-header-cell-hover-background-color))}
:where(.gridstart .ag-cell){border-right:var(--ag-column-border)}
:where(.gridstart .ag-header-cell-sortable){cursor:pointer;user-select:none}
:where(.gridstart .ag-header-cell-sortable:focus-visible,.gridstart .ag-group-toggle:focus-visible,.gridstart .ag-header-expand-icon:focus-visible){outline:2px solid var(--ag-accent-color);outline-offset:-2px}
:where(.gridstart .ag-row){background-color:var(--ag-data-background-color);color:var(--ag-cell-text-color);font-family:var(--ag-cell-font-family);font-size:var(--ag-cell-font-size);font-weight:var(--ag-cell-font-weight)}
:where(.gridstart .ag-row)::after{content:"";position:absolute;left:0;right:0;bottom:0;z-index:2;height:0;border-bottom:var(--ag-row-border);pointer-events:none}
:where(.gridstart .ag-row-odd){background-color:var(--ag-odd-row-background-color)}
:where(.gridstart.gs-hover .ag-row:hover){background-image:linear-gradient(var(--ag-row-hover-color),var(--ag-row-hover-color))}
:where(.gridstart.ag-selectable){user-select:text}
:where(.gridstart .ag-row-selected){background-image:linear-gradient(var(--ag-selected-row-background-color),var(--ag-selected-row-background-color))}
:where(.gridstart.gs-hover .ag-row-selected:hover){background-image:linear-gradient(var(--ag-row-hover-color),var(--ag-row-hover-color)),linear-gradient(var(--ag-selected-row-background-color),var(--ag-selected-row-background-color))}
:where(.gridstart .ag-cell:focus-visible){outline:2px solid var(--ag-accent-color);outline-offset:-2px}
:where(.gridstart .ag-header-row){background-color:inherit}
:where(.gridstart .ag-grid-pinned-top-rows-container,.gridstart .ag-grid-pinned-bottom-rows-container){background:var(--gs-bg)}
:where(.gridstart .ag-grid-pinned-top-rows-container){border-bottom:var(--ag-pinned-row-border)}
:where(.gridstart .ag-grid-pinned-bottom-rows-container){border-top:var(--ag-pinned-row-border)}
:where(.gridstart :is(.ag-grid-pinned-top-rows-container,.ag-grid-pinned-bottom-rows-container) .ag-row){background-color:var(--ag-pinned-row-background-color);color:var(--ag-pinned-row-text-color);font-weight:var(--ag-pinned-row-font-weight)}
:where(.gridstart .ag-cell-last-left-pinned){border-right:var(--ag-pinned-column-border)}
:where(.gridstart .ag-header-cell-last-left-pinned,.gridstart .ag-grid-pinned-left-cells>.ag-header-group-cell:last-child)::after{top:0;height:100%;border-right:var(--ag-pinned-column-border)}
:where(.gridstart .ag-header-cell-first-right-pinned,.gridstart .ag-grid-pinned-right-cells>.ag-header-group-cell:first-child)::after{top:0;right:auto;left:0;height:100%;border-right:0;border-left:var(--ag-pinned-column-border)}
:where(.gridstart .ag-cell-first-right-pinned){border-left:var(--ag-pinned-column-border)}
:where(.gridstart .ag-header-cell:focus-visible,.gridstart .ag-header-group-cell:focus-visible,.gridstart .ag-row:focus-visible){outline:2px solid var(--ag-accent-color);outline-offset:-2px}
:where(.gridstart .ag-header-cell-resize)::after{content:"";position:absolute;top:calc(50% - var(--ag-header-column-resize-handle-height)*.5);left:calc(50% - var(--ag-header-column-resize-handle-width));width:var(--ag-header-column-resize-handle-width);height:var(--ag-header-column-resize-handle-height);background-color:var(--ag-header-column-resize-handle-color)}
:where(.gridstart .ag-header-cell-moving){background-image:linear-gradient(var(--ag-header-cell-moving-background-color),var(--ag-header-cell-moving-background-color));opacity:.5}
:where(.gridstart .ag-header-highlight-before)::before,:where(.gridstart .ag-header-highlight-after)::before{content:"";position:absolute;top:0;width:var(--ag-column-drag-indicator-width);height:100%;background:var(--ag-column-drag-indicator-color)}
:where(.gridstart .ag-header-highlight-before)::before{left:0}
:where(.gridstart .ag-header-highlight-after)::before{right:0}
:where(.gridstart .ag-column-drop-wrapper){border-bottom:solid var(--ag-border-width) var(--ag-border-color);background:var(--ag-header-background-color)}
:where(.gridstart .ag-column-drop-horizontal){height:var(--ag-row-height);padding-inline-start:var(--ag-cell-horizontal-padding);gap:var(--ag-spacing)}
:where(.gridstart .ag-column-drop-horizontal+.ag-column-drop-horizontal:not(.ag-hidden)){border-inline-start:solid var(--ag-border-width) var(--ag-border-color)}
:where(.gridstart .ag-column-drop-horizontal .ag-column-drop-list){gap:calc(var(--ag-spacing)*0.5)}
:where(.gridstart .ag-column-drop-cell){gap:calc(var(--ag-spacing)*0.5);height:calc(var(--ag-spacing)*3.25);padding:0 calc(var(--ag-spacing)*0.75);border:var(--ag-column-drop-cell-border);border-radius:500px;background:var(--ag-column-drop-cell-background-color);color:var(--ag-column-drop-cell-text-color)}
:where(.gridstart .ag-column-drop-cell:focus-visible){border-color:var(--ag-accent-color);outline:0}
:where(.gridstart .ag-column-drop-cell-ghost){opacity:.5}
:where(.gridstart .ag-row-drag){display:inline-flex;align-items:center;flex:none;margin-inline-end:var(--ag-cell-widget-spacing);touch-action:none}
:where(.gridstart .ag-drag-handle-disabled){opacity:.35;pointer-events:none}
:where(.gridstart .ag-row-dragging){opacity:.5;cursor:move}
:where(.gridstart .gridstart-drop-line){position:absolute;right:0;z-index:5;height:var(--ag-row-drag-indicator-width);border-radius:calc(var(--ag-row-drag-indicator-width)/2);background:var(--ag-row-drag-indicator-color);pointer-events:none}
:where(.gridstart .ag-row-highlight-above>.gridstart-drop-line){top:0}
:where(.gridstart .ag-row-highlight-below>.gridstart-drop-line){bottom:0}
:where(.gridstart .ag-row-highlight-inside>.gridstart-drop-line){inset:0;height:auto;border:1px solid var(--ag-range-selection-border-color);border-radius:0;background:var(--ag-selected-row-background-color)}
:where(.gridstart,.gridstart-popup) :where(.ag-drag-handle){color:var(--ag-drag-handle-color);cursor:grab}
:where(.gridstart,.gridstart-popup) :where(.ag-drag-handle.ag-column-select-column-readonly){opacity:.5;cursor:default}
:where(.gridstart .ag-column-drop-cell-button){opacity:.6}
:where(.gridstart .ag-column-drop-cell-button:hover){opacity:1}
:where(.gridstart .ag-column-drop-empty-message){opacity:.6}
:where(.gridstart .ag-column-drop-vertical){padding:0 calc(var(--ag-spacing)*1.5);border-top:solid var(--ag-border-width) var(--ag-border-color)}
:where(.gridstart .ag-column-drop-vertical .ag-column-drop-title-bar){gap:calc(var(--ag-spacing)*0.75);padding:calc(var(--ag-spacing)*1.25) 0}
:where(.gridstart .ag-column-drop-vertical .ag-column-drop-list){gap:calc(var(--ag-spacing)*0.75);padding-bottom:var(--ag-spacing)}
:where(.gridstart .ag-side-bar){background:var(--ag-side-bar-background-color)}
:where(.gridstart .ag-side-bar-right){border-inline-start:var(--ag-side-panel-border)}
:where(.gridstart .ag-side-bar-left){border-inline-end:var(--ag-side-panel-border)}
:where(.gridstart .ag-side-buttons){width:32px;padding-top:var(--ag-side-button-bar-top-padding);background:var(--ag-side-button-bar-background-color)}
:where(.gridstart .ag-side-button-button){position:relative;gap:calc(var(--ag-spacing)*0.75);width:100%;padding:var(--ag-side-button-vertical-padding) 0;border:0;background:none;color:inherit;font:inherit}
:where(.gridstart .ag-side-button-button:focus-visible){outline:2px solid var(--ag-accent-color);outline-offset:-2px}
:where(.gridstart .ag-side-button){border-block:var(--ag-side-button-border);background:var(--ag-side-button-background-color);color:var(--ag-side-button-text-color)}
:where(.gridstart .ag-side-button:hover){background:var(--ag-side-button-hover-background-color);color:var(--ag-side-button-hover-text-color)}
:where(.gridstart .ag-side-button.ag-selected){border-block:var(--ag-side-button-selected-border);background:var(--ag-side-button-selected-background-color);color:var(--ag-side-button-selected-text-color)}
:where(.gridstart .ag-side-button-button)::before{content:"";position:absolute;inset-block:0;inset-inline-start:0;width:var(--ag-side-button-selected-underline-width);background:transparent;transition:background var(--ag-side-button-selected-underline-transition-duration)}
:where(.gridstart .ag-side-button.ag-selected .ag-side-button-button)::before{background:var(--ag-side-button-selected-underline-color)}
:where(.gridstart .ag-tool-panel-wrapper){width:var(--ag-side-bar-panel-width)}
:where(.gridstart .ag-side-bar-right .ag-tool-panel-wrapper){border-inline-end:var(--ag-side-panel-border)}
:where(.gridstart .ag-side-bar-left .ag-tool-panel-wrapper){border-inline-start:var(--ag-side-panel-border)}
:where(.gridstart .ag-pivot-mode-panel){padding:var(--ag-widget-container-vertical-padding) var(--ag-widget-container-horizontal-padding);border-bottom:solid var(--ag-border-width) var(--ag-border-color)}
:where(.gridstart .ag-pivot-mode-select){gap:var(--ag-spacing)}
:where(.gridstart .ag-toggle-button-input-wrapper){background:var(--ag-toggle-button-off-background-color);transition:background .1s}
:where(.gridstart .ag-toggle-button-input-wrapper)::before{content:"";position:absolute;left:var(--ag-toggle-button-switch-inset);top:var(--ag-toggle-button-switch-inset);width:calc(var(--ag-toggle-button-height) - var(--ag-toggle-button-switch-inset)*2);height:calc(var(--ag-toggle-button-height) - var(--ag-toggle-button-switch-inset)*2);border-radius:50%;background:var(--ag-toggle-button-switch-background-color);transition:left .1s;pointer-events:none}
:where(.gridstart .ag-toggle-button-input-wrapper.ag-checked){background:var(--ag-toggle-button-on-background-color)}
:where(.gridstart .ag-toggle-button-input-wrapper.ag-checked)::before{left:calc(var(--ag-toggle-button-width) - var(--ag-toggle-button-height) + var(--ag-toggle-button-switch-inset))}
:where(.gridstart .ag-toggle-button-input-wrapper:focus-within){box-shadow:var(--ag-focus-shadow)}
:where(.gridstart,.gridstart-popup) :where(.ag-column-select-header){gap:var(--ag-widget-horizontal-spacing);padding:var(--ag-widget-container-vertical-padding) var(--ag-widget-container-horizontal-padding)}
:where(.gridstart,.gridstart-popup) :where(.ag-column-select .ag-text-field-input){min-height:var(--ag-input-height);padding-block:0;padding-inline:var(--ag-input-padding-start);border:var(--ag-input-border);border-radius:var(--ag-input-border-radius);outline:0;background:var(--ag-input-background-color);color:var(--ag-input-text-color);font:inherit}
:where(.gridstart,.gridstart-popup) :where(.ag-column-select .ag-text-field-input:focus){border:var(--ag-input-focus-border);box-shadow:var(--ag-input-focus-shadow);background:var(--ag-input-focus-background-color);color:var(--ag-input-focus-text-color)}
:where(.gridstart,.gridstart-popup) :where(.ag-column-select-column,.ag-column-select-column-group){gap:calc(var(--ag-spacing)*0.75);padding-inline:calc(var(--ag-widget-container-horizontal-padding) + var(--ag-indentation-level,0)*var(--ag-column-select-indent-size)) var(--ag-widget-container-horizontal-padding)}
:where(.gridstart,.gridstart-popup) :where(.ag-column-select-virtual-list-item:hover){background:var(--ag-row-hover-color)}
:where(.gridstart,.gridstart-popup) :where(.ag-column-select-virtual-list-item:focus-visible){outline:2px solid var(--ag-accent-color);outline-offset:-2px}
:where(.gridstart,.gridstart-popup) :where(.ag-column-select .ag-disabled){opacity:.5}
:where(.gridstart,.gridstart-popup) :where(.ag-column-select-no-matches){padding:0 calc(var(--ag-spacing)*1.5)}
:where(.gridstart,.gridstart-popup) :where(.ag-item-highlight-top){box-shadow:inset 0 2px var(--ag-accent-color)}
:where(.gridstart,.gridstart-popup) :where(.ag-item-highlight-bottom){box-shadow:inset 0 -2px var(--ag-accent-color)}
:where(.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-search){gap:var(--ag-widget-horizontal-spacing);padding:var(--ag-widget-container-vertical-padding) var(--ag-widget-container-horizontal-padding)}
:where(.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-search .ag-text-field-input){min-height:var(--ag-input-height);padding-block:0;padding-inline:var(--ag-input-padding-start);border:var(--ag-input-border);border-radius:var(--ag-input-border-radius);outline:0;background:var(--ag-input-background-color);color:var(--ag-input-text-color);font:inherit}
:where(.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-search .ag-text-field-input:focus){border:var(--ag-input-focus-border);box-shadow:var(--ag-input-focus-shadow);background:var(--ag-input-focus-background-color);color:var(--ag-input-focus-text-color)}
:where(.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-header){gap:calc(var(--ag-spacing)*0.75);padding:calc(var(--ag-spacing)*.875) var(--ag-widget-container-horizontal-padding) calc(var(--ag-spacing)*.875) calc(var(--ag-widget-container-horizontal-padding) + var(--ag-indentation-level,0)*var(--ag-filter-tool-panel-group-indent))}
:where(.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-header:hover){background:var(--ag-row-hover-color)}
:where(.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-header:focus-visible){outline:2px solid var(--ag-accent-color);outline-offset:-2px}
:where(.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-group-level-0){border-top:solid var(--ag-border-width) var(--ag-border-color)}
:where(.ag-tool-panel-wrapper:where(.gridstart *) .ag-last-group-visible .ag-filter-toolpanel-group-level-0){border-bottom:solid var(--ag-border-width) var(--ag-border-color)}
:where(.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-group-title){font-weight:500}
:where(.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-instance-filter){margin:0 0 calc(var(--ag-spacing)*0.5);border-block:solid var(--ag-border-width) var(--ag-border-color);background:var(--ag-background-color)}
:where(.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-group-instance-header-icon,.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-instance-header-icon){color:var(--ag-accent-color)}
:where(.ag-tool-panel-wrapper:where(.gridstart *) .ag-filter-toolpanel-no-matches){padding:0 calc(var(--ag-spacing)*1.5)}
:where(.gridstart .ag-column-panel-buttons){gap:var(--ag-widget-horizontal-spacing);justify-content:flex-end;padding:var(--ag-widget-container-vertical-padding) var(--ag-widget-container-horizontal-padding);border-top:solid var(--ag-border-width) var(--ag-border-color)}
:where(.gridstart-popup .ag-panel-title-bar){min-height:var(--ag-panel-title-bar-height);padding:0 var(--ag-cell-horizontal-padding);border-bottom:var(--ag-panel-title-bar-border);background:var(--ag-panel-title-bar-background-color);color:var(--ag-panel-title-bar-text-color);font:var(--ag-panel-title-bar-font-weight) var(--ag-panel-title-bar-font-size) var(--ag-panel-title-bar-font-family)}
:where(.gridstart-popup .ag-select-agg-func-popup){padding:calc(var(--ag-spacing)*0.5) 0}
:where(.gridstart-popup .ag-select-agg-func-item){padding:calc(var(--ag-spacing)*0.5) calc(var(--ag-spacing)*1.25);line-height:16px}
:where(.gridstart-popup .ag-select-agg-func-virtual-list-item:focus){outline:0;background:var(--ag-row-hover-color)}
:where(.gridstart-ghost){display:flex;align-items:center;gap:calc(var(--ag-spacing)*0.75);position:fixed;z-index:9999;height:max(calc(var(--ag-list-item-height) + var(--ag-spacing)*2),36px);box-sizing:border-box;padding:0 calc(var(--ag-spacing)*1.5);border:var(--ag-drag-and-drop-image-border);border-radius:var(--ag-border-radius);background:var(--ag-drag-and-drop-image-background-color);color:var(--ag-text-color);font:var(--ag-header-font-weight) var(--ag-font-size) var(--ag-font-family);color-scheme:var(--ag-browser-color-scheme);box-shadow:var(--ag-drag-and-drop-image-shadow);white-space:nowrap;pointer-events:none}
:where(.gridstart-ghost-hides){opacity:.6;text-decoration:line-through}
:where(.gridstart .ag-right-aligned-cell){text-align:right;font-variant-numeric:tabular-nums}
:where(.gridstart .ag-group-toggle){display:inline-flex;align-items:center;justify-content:center;margin-inline-end:calc(var(--ag-cell-widget-spacing) - 4px)}
:where(.gridstart .ag-group-toggle,.gridstart .ag-header-expand-icon){flex:none;width:var(--ag-icon-size);height:var(--ag-icon-size);padding:0;border:0;border-radius:var(--ag-border-radius);background:none;color:var(--ag-icon-button-color);font:inherit;line-height:1;cursor:pointer}
:where(.gridstart .ag-cell-range-selected){background-color:var(--ag-range-selection-background-color)}
:where(.gridstart .ag-cell-range-selected-2){background-color:color-mix(in srgb,transparent,var(--ag-accent-color) 28%)}
:where(.gridstart .ag-cell-range-selected-3){background-color:color-mix(in srgb,transparent,var(--ag-accent-color) 40%)}
:where(.gridstart .ag-cell-range-selected-4){background-color:color-mix(in srgb,transparent,var(--ag-accent-color) 52%)}
:where(.gridstart :is(.ag-cell-range-top,.ag-selection-fill-top)){--gs-t:1px}
:where(.gridstart :is(.ag-cell-range-right,.ag-selection-fill-right)){--gs-r:-1px}
:where(.gridstart :is(.ag-cell-range-bottom,.ag-selection-fill-bottom)){--gs-b:-2px}
:where(.gridstart :is(.ag-cell-range-left,.ag-selection-fill-left)){--gs-l:1px}
:where(.gridstart :is(.ag-cell-range-selected,.ag-selection-fill-top,.ag-selection-fill-right,.ag-selection-fill-bottom,.ag-selection-fill-left)){--gs-edge:var(--ag-range-selection-border-color);box-shadow:inset 0 var(--gs-t,0px) var(--gs-edge),inset var(--gs-r,0px) 0 var(--gs-edge),inset 0 var(--gs-b,0px) var(--gs-edge),inset var(--gs-l,0px) 0 var(--gs-edge)}
:where(.gridstart :is(.ag-fill-handle,.ag-range-handle)){background:var(--ag-range-selection-border-color)}
:where(.gridstart .ag-fill-handle){cursor:crosshair}
:where(.gridstart .ag-range-handle){cursor:nwse-resize}
:where(.gridstart .ag-header-range-highlight){background:var(--ag-range-header-highlight-color)}
:where(.gridstart .ag-status-bar:not(.ag-hidden)){min-height:calc(var(--ag-spacing)*4);padding:0 var(--ag-cell-horizontal-padding);border-top:var(--ag-footer-row-border);color:var(--ag-status-bar-label-color);font-weight:var(--ag-status-bar-label-font-weight)}
:where(.gridstart .ag-status-name-value){margin:0 var(--ag-spacing);white-space:nowrap}
:where(.gridstart .ag-status-name-value-value){color:var(--ag-status-bar-value-color);font-weight:var(--ag-status-bar-value-font-weight);font-variant-numeric:tabular-nums}
:where(.gridstart .ag-group-child-count){opacity:.7}
:where(.gridstart .ag-paging-panel){height:var(--ag-pagination-panel-height);border-top:var(--ag-footer-row-border)}
:where(.gridstart .ag-paging-panel-content){gap:calc(var(--ag-spacing)*4);padding:0 var(--ag-cell-horizontal-padding)}
:where(.gridstart .ag-paging-page-summary-panel){gap:calc(var(--ag-spacing)*1.5)}
:where(.gridstart .ag-paging-page-numbers-panel){gap:calc(var(--ag-spacing)*1.5)}
:where(.gridstart .ag-paging-page-numbers){gap:calc(var(--ag-spacing)*0.5)}
:where(.gridstart :is(.ag-paging-page-number,.ag-paging-page-number-ellipsis)){min-width:16px;padding:var(--ag-spacing);border-radius:var(--ag-border-radius);line-height:1;font-variant-numeric:tabular-nums}
:where(.gridstart .ag-paging-page-number-ellipsis){min-width:0;padding:0}
:where(.gridstart :is(.ag-paging-page-number,.ag-paging-button)){cursor:pointer}
:where(.gridstart .ag-paging-page-number:hover){background:var(--ag-row-hover-color)}
:where(.gridstart .ag-paging-page-number-current){background:color-mix(in srgb,transparent,currentColor 6%);font-weight:600;cursor:default}
:where(.gridstart .ag-paging-button.ag-disabled){opacity:.5;cursor:default}
:where(.gridstart :is(.ag-paging-button,.ag-paging-page-number,.ag-paging-page-size .ag-picker-field-wrapper):focus-visible){outline:0;border-radius:var(--ag-border-radius);box-shadow:var(--ag-focus-shadow)}
:where(.gridstart :is(.ag-paging-number,.ag-paging-row-summary-panel-number,.ag-paging-row-summary-panel)){font-weight:500;font-variant-numeric:tabular-nums}
:where(.gridstart :is(.ag-paging-row-summary-content,.ag-paging-number input)){font-weight:400}
:where(.gridstart .ag-paging-page-size .ag-label){margin-inline-end:var(--ag-spacing)}
:where(.gridstart .ag-paging-page-size .ag-picker-field-wrapper){min-width:50px;gap:calc(var(--ag-spacing)*0.5);min-height:var(--ag-picker-field-height);padding:0 var(--ag-spacing);border:var(--ag-picker-button-border);border-radius:var(--ag-picker-button-border-radius);outline:0;background:var(--ag-picker-button-background-color);min-height:calc(var(--ag-spacing)*3)}
:where(.gridstart .ag-paging-page-size .ag-picker-field-display){flex:1;min-height:1.2em}
:where(.gridstart .ag-paging-panel .ag-input-field-input){min-height:var(--ag-input-height);padding:0 var(--ag-input-padding-start);border:var(--ag-input-border);border-radius:var(--ag-input-border-radius);outline:0;background:var(--ag-input-background-color);color:var(--ag-input-text-color);font:inherit;min-height:calc(var(--ag-spacing)*3);text-align:end}
:where(.gridstart .ag-paging-panel .ag-input-field-input:focus){border:var(--ag-input-focus-border);box-shadow:var(--ag-input-focus-shadow);background:var(--ag-input-focus-background-color);color:var(--ag-input-focus-text-color)}
:where(.gridstart,.gridstart-popup) :where(.ag-input-field-search .ag-input-field-input){padding-inline-start:calc(var(--ag-spacing)*2 + var(--ag-icon-size))}
:where(.gridstart,.gridstart-popup) :where(.ag-input-field-input-with-clear-button){padding-inline-end:calc(var(--ag-spacing)*2 + var(--ag-icon-size))}
:where(.gridstart .ag-cell-data-changed-animation,.gridstart .ag-cell-highlight-animation){background-color:transparent}
.gridstart.gridstart .ag-cell-data-changed{background-color:var(--ag-value-change-value-highlight-background-color)!important}
.gridstart.gridstart .ag-cell-highlight{background-color:var(--ag-range-selection-highlight-color)!important}
:where(.gridstart .ag-value-change-delta){padding:0 2px}
:where(.gridstart .ag-value-change-delta-up){color:var(--ag-value-change-delta-up-color)}
:where(.gridstart .ag-value-change-delta-down){color:var(--ag-value-change-delta-down-color)}
:where(.gridstart .ag-value-change-value){padding:0 1px;border-radius:1px;transition:background-color 1s}
:where(.gridstart .ag-value-change-value-highlight){background-color:var(--ag-value-change-value-highlight-background-color);transition-duration:.1s}
:where(.gridstart .ag-value-slide-out){opacity:1;margin-inline-end:5px;transition:opacity 3s linear,margin-inline-end 3s linear}
:where(.gridstart .ag-value-slide-out-end){opacity:0;margin-inline-end:10px}
@media (forced-colors:active){.gridstart.gridstart :is(.ag-cell-data-changed,.ag-cell-highlight,.ag-value-change-value-highlight){background-color:Mark!important;color:MarkText}}
${ICON_CSS}`;
