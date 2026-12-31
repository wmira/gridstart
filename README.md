# gridstart

**[Overview of both grids](https://wmira.github.io/gridstart/)**

Early work on an open-source, AG Grid compatible data grid. Live updates come first, then the
features AG Grid keeps for Enterprise. TypeScript, no dependencies, 225 KB gzipped.

**[Try the demo](https://wmira.github.io/gridstart/gridstart.html)**: 100,000 live rows, the Binance exchange as it trades, a race against AG Grid Community, a million-row pivot, and a place to paste your own grid options and see whether they work.
**[Test coverage](https://wmira.github.io/gridstart/coverage.html)** of both grids, file by file.

For new pages that need no AG Grid API there is **[gridnext](gridnext/README.md)**, a second grid on the same engine. It keeps the rows in a
worker and sends the page only what is on screen, which leaves the page far more time. [Try it here](https://wmira.github.io/gridstart/gridnext.html).

```ts
import { createGrid } from 'gridstart';

const api = createGrid(document.getElementById('grid')!, {
  columnDefs: [
    { field: 'sector', rowGroup: true, hide: true },
    { field: 'symbol' },
    { field: 'price', aggFunc: 'avg', sort: 'desc', valueFormatter: (p) => Number(p.value).toFixed(2) },
  ],
  rowData,
  getRowId: (p) => p.data.symbol,
});
feed.onBatch((rows) => api.applyTransactionAsync({ update: rows }));
```

Written from AG Grid's public documentation, its MIT-licensed Community edition, and what Enterprise can be
seen to do when it runs. No Enterprise source is used or read, and none may be.

## What works

- **Columns**: `field` (with dots), `valueGetter`, `valueFormatter`, `valueSetter`, `refData`, `defaultColDef`,
  `columnTypes`, `cellRenderer` (function or class), `cellClass`, `cellClassRules`, `cellStyle`, `width`, `flex`,
  `hide`, column state, moving and resizing through the API.
- **Column layout**: pinned left and right (`pinned`, `lockPinned`, `lockPosition`), dragging headers and groups to move,
  pin or hide them, `marryChildren`, dragging or double-clicking an edge to resize, Shift to take the width from the next
  column, `autoSizeColumns`, `sizeColumnsToFit`, `autoSizeStrategy`.
- **Pinned rows**: `pinnedTopRowData` and `pinnedBottomRowData`.
- **Keyboard**: cell and header focus with arrows, Tab, Home, End, Page Up and Page Down, Ctrl with arrows,
  `navigateToNextCell`, `tabToNextCell` and their header versions, `suppressNavigable`, `suppressCellFocus`,
  Shift or Alt with arrows on a header to move or resize it.
- **Rows**: `rowData`, `getRowId`, `applyTransaction`, `applyTransactionAsync`, `setDataValue`, row classes and styles.
- **Row heights**: `getRowHeight`, `setRowHeight`, `resetRowHeights`, `autoHeight` and `wrapText` for cells, and
  `autoHeaderHeight` and `wrapHeaderText` for headers.
- **Pagination**: `pagination` with `paginationPageSize`, `paginationPageSizeSelector`, `paginationAutoPageSize`,
  `paginateChildRows`, `paginationPanels` and the API. Keys, selection and sticky totals go by the page.
- **Master/detail**: `masterDetail` with `isRowMaster`, `isMasterOpenByDefault`, details that are grids or renderers of
  your own, templates, `detailRowHeight` and `detailRowAutoHeight`, the three refresh strategies, `keepDetailRows`,
  `getDetailGridInfo` and `masterSelects`. Open masters stick above their detail, and arrows and Tab go in and out of it.
- **CSV export**: `exportDataAsCsv` and `getDataAsCsv` with all their params, `defaultCsvExportParams`,
  `suppressCsvExport`, `useValueFormatterForExport`, groups, totals and pivots, and the entry in the context menu.
- **Excel export**: `exportDataAsExcel`, `getDataAsExcel`, `getSheetDataForExcel`, `getMultipleSheetsAsExcel` and
  `exportMultipleSheetsAsExcel` with their params, `defaultExcelExportParams` and `suppressExcelExport`: `excelStyles` by the
  classes of cells and headers, data types and formulas, groups that open and close, merged headers, frozen rows and
  columns, sizes, content of your own, pictures in cells, tables, protected sheets, margins, paper, headers and footers.
- **Sorting**: click a header, shift-click for more columns, Enter on a focused header, custom comparators.
- **Filtering**: text, number and date filters with AND/OR, in popups, in floating filters under the headers and by API;
  buttons, `debounceMs`, `closeOnApply`, `readOnly`, `filterOptions` of your own, filter components of your own,
  external filters, and the quick filter with `cacheQuickFilter`, `quickFilterParser` and `quickFilterMatcher`.
- **Set filter**: `agSetColumnFilter` with its search, Select All, trees (`treeList`, dates by year, month and day),
  `excelMode`, values of your own from a list or a function, `keyCreator`, `comparator` and `cellRenderer`. The values and
  what other filters leave of them follow every tick. `filter: true` means this one once `SetFilterModule` or
  `AllEnterpriseModule` is registered, as in AG Grid.
- **Grouping**: `rowGroup`, `aggFunc` (`sum`, `avg`, `min`, `max`, `count`, `first`, `last` or your own), expand and
  collapse, sorting by a total. Totals and group order stay live as rows tick or change group.
- **Group layouts**: `groupDisplayType` (`singleColumn`, `multipleColumns`, `groupRows`, `custom`), `autoGroupColumnDef`,
  `groupHideOpenParents`, `groupHideParentOfSingleChild`, `groupAllowUnbalanced`, `showOpenedGroup`, full width rows, and
  groups that stick to the top while their rows scroll. Dates and objects group by what is shown of them, and groups are
  drawn by the renderer of their column, `innerRenderer` or `cellRendererSelector`.
- **Totals**: `groupTotalRow` and `grandTotalRow`, also pinned, `getGroupRowAgg`, `suppressAggFilteredOnly`,
  `groupAggFiltering`, `groupMaintainOrder`, `initialGroupOrderComparator`, and `getAggregatedChildren`.
- **Editing groups**: `groupRowEditable` and `groupRowValueSetter` share a new total among the rows: evenly, by
  percentage, by increment or as it is, with `precision`, or with a function of yours. Paste, fill and undo work on them.
- **Tree data**: by `getDataPath`, `treeDataParentIdField` or `treeDataChildrenField`, with totals, filters,
  selection, details, exports and everything else groups have. Moving a row takes what is in it along.
- **Server-side row model**: rows, groups, totals and pivots that a server makes, loaded in blocks as they come into
  view (`cacheBlockSize`, `maxBlocksInCache`, `getServerSideGroupLevelParams`), with retries, `refreshServerSide`,
  transactions also in batches, trees, details, group and grand totals, sorting on the page, and a selection that
  holds for rows that were never loaded, as `getServerSideSelectionState` has it.
- **Pivoting**: `pivotMode` with any number of `pivot` and value columns. Result columns appear and go as keys do,
  and their totals tick like any other. Sorting by a result column, `pivotComparator`, `pivotSort`, row totals and
  group totals, `pivotDefaultExpanded`, `pivotMaxGeneratedColumns`, `enableStrictPivotColumnOrder`,
  `processPivotResultColDef` and `processPivotResultColGroupDef`, column state, with AG Grid's column ids.
- **Row selection**: `rowSelection` as an object or the older strings, by checkbox, click, Shift, Ctrl, Space, Ctrl+A
  and API. `isRowSelectable`, header checkbox with `selectAll`, `selectionColumnDef`, `checkboxLocation`, and
  `groupSelects`: `self`, `descendants` or `filteredDescendants`. Survives ticks, sorting, filtering and new row data.
- **Cell ranges**: `cellSelection` (and the older `enableRangeSelection`) by mouse, Shift, Ctrl, Ctrl+A, header clicks
  (`enableColumnSelection`) and API, over pinned rows too, with `enableHeaderHighlight` and `suppressMultiRanges`.
- **Fill and range handles**: series and patterns in all four directions, Alt, double click, `setFillValue`,
  `suppressClearOnFillReduction`.
- **Clipboard**: copy, cut, paste, Ctrl+D and Delete, with or without headers, over several ranges, with all the
  `processCell…` and `process…Header` callbacks, `sendToClipboard`, `valueParser` and `readOnlyEdit`.
- **Editing**: text, large text, number, date, date text, checkbox and select editors, and your own; `editable`, popups,
  `editType: 'fullRow'`, `singleClickEdit`, Enter, F2, Tab, Escape and typing to start, `enterNavigatesVertically`,
  `stopEditingWhenCellsLoseFocus`, `readOnlyEdit`, and `getValidationErrors` with `invalidEditValueMode`.
- **Batch and bulk edits**: `startBatchEdit`, `commitBatchEdit` and `cancelBatchEdit`, also for paste, fill and Delete,
  and Ctrl+Enter to put one value in every selected cell.
- **Undo and redo**: `undoRedoCellEditing`, by Ctrl+Z, Ctrl+Y and API, over edits, pastes, fills and batches.
- **Menus**: the context menu and the column menu, tabbed too with `columnMenu: 'legacy'`, with `getContextMenuItems`,
  `getMainMenuItems`, `contextMenuItems` and `mainMenuItems`, submenus and entries drawn by you. They show once the page
  registers an Enterprise module or gives entries of its own; the API opens them always.
- **Side bar**: `sideBar` with the columns and filters panels and panels of your own, `columnChooserParams` and
  `showColumnChooser`, and dragging columns from the lists to the grid and back. The columns panel can wait for an Apply button.
- **Drop zones**: `rowGroupPanelShow`, `pivotPanelShow` and those in the columns panel, to group, pivot and total by dragging.
- **Multi filter**: `agMultiColumnFilter` with filters one below the other, in accordions or in submenus.
- **Status bar**: row counts and totals of the selected cells, and panels of your own.
- **Themes**: `theme` with `themeQuartz`, `themeAlpine`, `themeBalham` and `themeMaterial`, `withParams`, `withPart`,
  `createTheme` and `createPart`, the parts for colours, icons, buttons, inputs, tabs and checkboxes, and modes by
  `data-ag-theme-mode`. Row, header and list heights follow the theme, also when it changes. `theme: 'legacy'` goes by
  the older stylesheets, and `--ag-…` variables set by the page count for more than either.
- **Flashing cells**: `enableCellChangeFlash`, `flashCells`, `cellFlashDuration`, `cellFadeDuration`,
  `allowShowChangeAfterFilter`, `refreshCells` with `suppressFlash`, and the renderers `agAnimateShowChangeCellRenderer` and
  `agAnimateSlideCellRenderer`. What is copied lights up too.
- **Tooltips**: on cells, headers, group rows, rejected edits, menus, set filters, the columns panel and drop zones, with
  `tooltip`, `tooltipField`, `tooltipValueGetter`, `headerTooltip`, `headerTooltipValueGetter`, `setTooltip` for
  renderers, `tooltipComponent` and its selector, the delays, `tooltipTrigger`, `tooltipMouseTrack`,
  `tooltipShowMode`, `tooltipInteraction` and `enableBrowserTooltips`.
- **Column groups**: nested `children` in the column definitions, `columnGroupShow`, `openByDefault`, group state.
- **Wide grids**: only columns in view have cells, unless `suppressColumnVirtualisation` is set.
- **Events**: the ones listed in `src/types.ts`, delivered later and in AG Grid's order.

Unsupported options and column properties log one warning each, so a page says what it is missing.

- **Dragging rows**: `rowDrag` on columns, group rows and in renderers (`registerRowDragger`), `rowDragManaged`,
  `suppressMoveWhenRowDragging`, `rowDragEntireRow`, `rowDragMultiRow`, `rowDragText`, `isRowValidDropPosition`, the
  `rowDrag` events, drop zones on the page and between grids (`addRowDropZone`, `getRowDropZoneParams`), and
  `dndSource`. With `refreshAfterGroupEdit`, rows can be dragged to other groups, and in trees into other rows; closed
  ones open after `rowDragInsertDelay`.

## Packages

Neither grid is on npm: you build them from the source, so that you can check it first. [VERIFY.md](VERIFY.md) says how, for people and for agents.
`npm run build` makes a package of each in `dist/gridstart` and `dist/gridnext`: ES modules with their
types, readable and in `min/` smaller, and with nothing else to install. It needs `bun` and `tsc` on the PATH, and no `npm install`. Install them from there with
`npm install <folder>`, or copy the files to a server and import them by address.

gridstart runs under `default-src 'none'; script-src 'self'; style-src 'nonce-…'; img-src data:` with the same nonce in the option
`styleNonce`. Its icons are pictures in the styles, which is what `data:` is for.

## Not there yet

`enableFilterHandlers` and with it the new filters panel, pictures in the headers and footers of Excel sheets, the rich select editor, formulas, `autoSizeStrategy` with `continuous`,
`setPivotResultColumns`, `agGroupColumnFilter`,
`groupHierarchy`, the `dateTime`, `dateTimeString` and `bigint` data types, `embedFullWidthRows`, row
animation, the infinite and viewport row models, string expressions, header
components of your own, `localeText` for the "Loading..." and "No Rows To Show" over the grid. [FREEZE.md](FREEZE.md#out) has the
full list.

Headers, rows and cells are marked up for screen readers, and `setGridAriaProperty('label', …)` names the grid for them. It was tried with
NVDA in Chrome. Set `ensureDomOrder: true` for them: without it they can read wrong row numbers after scrolling, as in AG Grid.

Limits: groups that lose all
their rows stay in memory until the grouping changes, and so do pivot keys until the pivot columns change.

Wrappers for React, Angular, Vue and other frameworks are not planned. It is plain JavaScript and TypeScript.

## Different on purpose

- One listener that throws does not stop the others.
- `asyncTransactionWaitMillis` left unset applies batches once per frame, not every 50 ms. A set value is honoured.
- A filter model set before any rows arrive applies at once; AG Grid queues it.
- `getColumnGroupState` lists the groups you defined, without the nameless ones AG Grid adds to fill up its header.
- `min` and `max` pass over `NaN`. In AG Grid they do unless it is the first value of the group.
- When a cell edit changes whether a row can be selected, the header checkbox and the groups follow at once.
- A Shift-click that ends with nothing selected raises `selectionChanged` too, so checkboxes never show an old state.
- `checkboxSelection` and `headerCheckboxSelection` in a column do nothing next to a `rowSelection` object.
- Sorting by the checkbox column orders rows, not groups.
- Tab or Shift+Tab into a grid with nothing to focus goes on to what is next to it. AG Grid may lose the focus.
- Pinning a column keeps the focus on its cell, and all of a header sorts when clicked, up to its edge.
- Ctrl with a sideways arrow in a pinned row asks that row which cells can have the focus, not the row of the same number.
- Pinned columns that get too wide by auto-size are let go of at once. AG Grid may do so at the next change.
- `sizeColumnsToFit` to another width than the grid's, and `setColumnWidths` after it, go by the grid's real width for `flex`.
- An editor keeps the focus, and what is being typed, when its row moves or ticks. AG Grid takes the focus out of it.
- Tab gets into a large text editor, and stays with the row when a whole row is edited.
- The option that a select already shows can be picked in place of an invalid value.
- Hiding a column whose editor is open keeps what was typed.
- Numbers typed with an `e` are validated too.

- What is being typed in a floating filter stays while other columns' filters change. AG Grid may empty the input.
- An open filter goes along with its column when columns before it come or go.
- From the first row of a later page, Arrow Up and Shift+Tab go to the rows pinned above and the header. In AG Grid they
  go nowhere.
- A row pinned to the top shows below the header also when there are no other rows. AG Grid leaves it behind the header.
- `rowPositions` for an export may name pinned rows that are not there. AG Grid throws.

Compared with Enterprise:

- Rows from a server: after `setServerSideSelectionState`, `getSelectedNodes` has those of its rows that are loaded. In AG
  Grid it is empty until somebody selects one.
- Rows from a server: groups in a tree say `group: true`, and a total row always shows the last `grandTotalData`, pinned or not.
- Rows from a server: with `serverSideEnableClientSideSort`, sorting by the group column sorts the groups. AG Grid leaves them.
- Rows from a server: a sort that comes to the same order of columns asks for nothing, nor does a filter that was not accepted.
- Rows from a server: a transaction for a row that is no group any more ends in `StoreNotFound`. AG Grid takes it and shows nothing.
- Rows from a server: a transaction that moves rows into a block that failed to load has it asked for again. In AG Grid the
  rest of it stays failed until `retryServerSideLoads`.
- Rows from a server: a block that lost rows to another is asked for again when it comes into view.
- `onlySelectedAllPages` exports rows of closed groups in the order they have in the grid, not in that they were selected in.
- A pinned grand total and rows from `pinnedTopRowData` or `pinnedBottomRowData` show together. AG Grid drops those rows.
- With `groupHideParentOfSingleChild`, a pivot without row groups keeps its one row of totals when there is one row of data.
- With `groupAllowUnbalanced` and several group columns, each row says which group it is in where AG Grid leaves that blank.
- With `groupHideParentOfSingleChild` on its own, a page that starts inside a group does not repeat that group's header.
- A grand total from another page takes the room of one row, without an empty one after the last.
- With `groupHideOpenParents` the total rows count their rows as they are now, also after a transaction.
- Sticky groups never cover pinned rows, nor each other when two of one level meet.
- Options that only change how groups look, such as `groupTotalRow`, also sort rows that were edited in place.
- With `groupAggFiltering` and no groups, filters on value columns still filter the rows. New totals have all filters
  looked at again, not only those on totals.
- Filters and totals are never left as they were before a transaction, which happens in AG Grid with groups that the
  transaction did not reach.
- Copying a blank total down copies the blank, not 0.
- With `groupRowValueSetter: true`, totals made by an aggregation function of yours cannot be edited. AG Grid opens the
  editor and then drops what was typed.
- Totals follow `setData` at once. AG Grid's wait for the next edit or transaction.
- Groups that the filter left empty have no totals. AG Grid calls your aggregation functions for them with no values.
- An aggregation function that looks beyond the values it gets, say at `rowNode.allLeafChildren`, runs again for every
  change in the group, but while pivoting only for changes in its own column.
- With a filter on totals, `childrenAfterFilter` leaves out the groups that filter hides too.
- After a change of row groups, the groups keep their places. AG Grid's change places once a row next joins one.
- `setSelected(true, true)` on a group that stands for its rows leaves those rows selected; in AG Grid nothing is.
- With `filteredDescendants`, a plain click on a partly selected group selects it. AG Grid leaves nothing selected.
- Removing all row groups drops the groups from the selection, and changing them raises `selectionChanged` where the
  selection changed. AG Grid keeps groups that are gone.
- Changing the pivot columns works with no row groups and a filter that lets nothing through. AG Grid ignores it.
- Value column headers follow `pivotMode` at once, and `expandAll` raises `modelUpdated` once, not twice.
- A filter on a value column goes by rows or by totals as things are now. AG Grid decides when the filter is set.
- The totals in the status bar follow every change of the data. AG Grid's wait until the selection or the rows change.
- A range grows while the grid scrolls at an edge, not only when the mouse moves.
- Filling a column of no type from a number gives numbers. AG Grid makes texts of them.
- After a paste gives a range another size, and after a pull at a handle, Shift goes on from the range as it is now.
- Ctrl+Enter puts a date into other cells as that date, and in a batch puts in what the cell shows where it has no edit
  of its own. AG Grid empties the cells in both cases.
- Undo selects the cells that were selected then. In AG Grid that may have changed with what was selected since.
- When an invalid value keeps the focus in its cell, Tab leaves the selected cells alone too.
- `accumulatedRowIndex` counts rows. AG Grid gives the number of the column.
- In a set filter, the open branches, the focus and the state of the Apply button survive a change of the values. AG Grid
  closes the branches, drops the focus and leaves the button as it was.
- Tree data: filters on totals compare the totals on screen, as numbers. AG Grid compares those from before the last
  change unless `suppressAggFilteredOnly` or `groupAggFiltering` is set, and `count` and `avg` totals as objects, where 4 is not 4.
- Tree data: whether a hidden row starts with its details open is settled when it arrives, not when it first shows.
- A tree's Select All is half ticked when only some of the values under it are chosen, also those other filters hide.
  AG Grid goes by what it drew before.
- In Excel files, `data.type` of content of your own counts, content above the header is frozen with it, total rows go
  with the group they are in, and rows stay on show where the group around them is not shown and so could not be opened.
- Tables in Excel files have names of their own for all columns and at least one row, and there is none without a header.
  Excel has to repair what AG Grid writes then. Text in a cell of the type `Boolean`, `DateTime` or `Error` that is none
  stays text.
- The size of paper in Excel files is the one asked for. From A6 on, AG Grid writes the number of another.
- Merged cells of your own may be wider than the grid. AG Grid throws and puts the sheet in the next file.
- A class with several names in it finds the styles of all of them for Excel.
- Sheets in Excel files get no signs in their names that Excel does not take. They are called `grid` by default.
- With `excelMode: 'mac'`, Enter does not apply the same choice a second time.
- The accordions of a multi filter stay as they were when it is opened from another place. AG Grid folds them.
- The lists of the columns panel keep the focus when the columns change.
- Opening a column menu closes a context menu that is open. AG Grid may leave both.
- A group's checkbox in the columns panel is off when none of its columns can be changed.
- `expandAll` leaves open details, and what was done in them, as they are, and so does another page of details that are
  kept. AG Grid makes them anew.
- The info of a kept detail goes when its row is removed. AG Grid keeps listing it.
- Space on a grand total selects nothing. AG Grid then says that the root of all rows was selected.
- Without Enterprise modules, `showColumnMenu` opens the column menu. AG Grid Community opens the filter, if there is one.
- Rows dragged in from another grid are added with `rowDragManaged` in every setup. AG Grid Enterprise adds none.
- A row dragged into another one in a tree takes everything in it along, also when it goes back. AG Grid may leave a
  stand-in with its children behind.
- `setFocusedCell` brings a cell that is half behind the header into view. AG Grid leaves it there.

## Working on it

```
npm install
npm test             # engine, then page code in headless Chrome; a few minutes
node test/parity/enterprise.mjs   # against Enterprise, see below; skips itself without it
npm run coverage     # which code the tests of both grids run, into coverage.json, which the coverage page shows
npm run test:next    # gridnext
npm run test:firefox # both in Firefox, without the comparison with AG Grid
npm run typecheck
npm run build        # both packages, into dist/
npm run test:source  # what the code that ships can reach
npm run test:package # builds them, then installs, compiles against and runs them like another project
npm run demo         # the demo page, at the address it prints
npm run live         # the grid with a running feed, at the address it prints
npm run bench        # under a minute; --only, --rates, --reps and --ms narrow or repeat it
```

AG Grid Enterprise has a commercial license, so it is not among the dependencies. The comparison with it takes a license
key, of a trial too, as `AG_GRID_LICENSE` in `.env`, and the package, which any later `npm install` or `npm ci` takes
out again:

```
npm install --no-save ag-grid-enterprise@36.3.0
```

Needs [Bun](https://bun.sh), Node, Chrome (`CHROME` sets its path, which can be that of Edge), Firefox for its tests (`FIREFOX`) and a global `tsc` for the typecheck.

| Path | What |
|---|---|
| `src/engine.ts` | Rows, sorting, filtering, groups and totals, kept up to date step by step. Knows nothing of the DOM |
| `src/grid.ts`, `src/api.ts` | Options, transactions, events, column state, and the public API |
| `src/pivot.ts`, `src/groups.ts` | The columns a pivot makes, and column groups |
| `src/view.ts`, `src/css.ts` | Draws the rows in view, touching only cells that changed |
| `src/ranges.ts`, `src/fill.ts`, `src/clipboard.ts`, `src/statusbar.ts` | Selecting cells, the handles, copy and paste, and totals of what is selected |
| `src/filtering.ts`, `src/filterform.ts`, `src/setfilter.ts`, `src/multifilter.ts` | Filters and their looks |
| `src/menu.ts`, `src/tabs.ts` | The context menu and the column menu |
| `src/sidebar.ts`, `src/columnspanel.ts`, `src/columnlist.ts`, `src/filterspanel.ts`, `src/chooser.ts` | The side bar, its panels and the column chooser |
| `src/dropzone.ts`, `src/droppanels.ts`, `src/plan.ts` | Where columns are dropped to group by them, and changes that wait for Apply |
| `src/places.ts`, `src/pages.ts`, `src/details.ts` | Where rows are once heights, pages and details count, the pages, and the details of master rows |
| `src/server.ts`, `src/serverselection.ts` | Rows that a server has: blocks, requests, transactions, and which of them are selected |
| `src/groupedit.ts` | Shares a new total out among the rows it is made of |
| `src/editing.ts`, `src/editors.ts`, `src/popup.ts`, `src/undo.ts` | Edits and batches, the editors, what floats over the grid, and undo |
| `src/tooltip.ts`, `src/flash.ts` | Tooltips, and cells that light up |
| `src/widths.ts`, `src/drag.ts`, `src/focus.ts` | Sizing columns, dragging headers, and focus with the keyboard |
| `src/rowdrag.ts` | Dragging rows, within a grid, to another one and to the page |
| `test/engine.ts` | Random edits against a naive model |
| `test/source.mjs` | Looks through the code that ships for network, storage, eval and the like |
| `test/package.mjs` | The built packages, installed in an empty project and run under a strict security policy |
| `test/pinned.mjs` | Pinned cells stay in place in every frame while scrolling, without a layer for each row |
| `test/options.mjs` | Small options and what screen readers are told, next to AG Grid Community |
| `test/parity/` | The same page code on AG Grid Community and gridstart, compared after every step. Grouping, pivoting, cell ranges and selecting in groups, which Community lacks, are checked against naive models, and by `enterprise.mjs` against Enterprise |
| `gridnext/` | The second grid, with [its own description](gridnext/README.md) |
| `demo/` | The pages of the site: `index.html` with both grids, and a demo of each. Each file in `demo/examples` is a tab of gridstart's, and in `demo/next` of gridnext's |
| `bench/` | The ticking page and its runner |
| `experiments/blood/` | The earlier comparison with a Blood/wasm engine: no faster overall, so it is frozen |

`node test/parity/run.mjs 17` replays one random run, `fixed`, `groups`, `pivots`, `selection`, `selectGroups`, `layout`, `sizes`, `keys`, `edits`, `flashes`, `tooltips` or `rowDrags` one suite, and `FROM=101` picks other seeds. `enterprise.mjs` takes `entGroups`, `entPivots`, `entLayouts`, `entTotals`, `entCustomTotals`, `entSticky`, `entGroupEdits`, `entSelection`, `entRanges`, `entEdits`, `entFilters`, `entPanels`, `entMulti`, `entPages`, `entDetails`, `entExports`, `entExcel`, `entTrees`, `entFlashes`, `entTooltips`, `entRowDrags` or `entServer`, and `ONLY=17` for one run.

## Benchmark

100,000 rows, 20 columns, sorted and filtered, with whole-row updates through `applyTransactionAsync`. Every grid
runs the same page code; `ag-tuned` adds `deltaSort` and turns row animation off. Headless Chrome, 50,000
ticks a second, median of three runs:

| | fps | main thread busy | tick to screen, median |
|---|---|---|---|
| AG Grid Community, defaults | 33 | 71% | 129 ms |
| AG Grid Community, tuned | 46 | 56% | 85 ms |
| gridstart | 56 | 29% | 12 ms |
| gridstart, two group levels with 17 totals | 56 | 31% | 12 ms |
| gridstart, 25 groups pivoted into 32 columns | 56 | 35% | 12 ms |

Part of the difference in tick to screen is AG Grid's 50 ms batch window. The feed itself takes about 9%, and
without any grid the page runs at 56 fps as well.

The same with every other row selected (`--only gridstart,gridstart+select` and so on), an earlier run, median of three:

| | fps | main thread busy | tick to screen, median |
|---|---|---|---|
| AG Grid Community, tuned | 49 | 56% | 85 ms |
| AG Grid Community, tuned, 50,000 rows selected | 38 | 67% | 121 ms |
| gridstart | 59 | 29% | 11 ms |
| gridstart, 50,000 rows selected | 60 | 31% | 12 ms |
| gridstart, two group levels, 50,000 rows selected | 60 | 35% | 12 ms |

How long the page is blocked by a pivot into 20 columns by 3 values, one run of `node bench/rebuild.mjs`:

| | 100,000 rows | 1,000,000 rows |
|---|---|---|
| First pivot | 35 ms | 270 ms |
| Other row groups | 49 ms | 384 ms |
| New filter | 47 ms | 360 ms |
| 1,000 changed rows | 2.6 ms | 3.2 ms |
| Sort by a result column | 2.3 ms | 2.2 ms |

What the grids keep in memory next to the page's own rows of 10 columns, after a full garbage collection, one run of
`node bench/memory.mjs`:

| | 100,000 rows | 1,000,000 rows |
|---|---|---|
| AG Grid Community | 25 MB | 216 MB |
| gridstart | 11 MB | 88 MB |
| gridstart, two group levels with 6 totals | 15 MB | 131 MB |

`node gridnext/bench/memory.mjs` does the same with gridnext as well, see [its README](gridnext/README.md#speed).

Sorting by a column adds about 17 MB per million rows in gridstart. Filtering and scrolling add little, and `destroy()` gives it all back.

## License

[MIT](LICENSE). The themes start from the parameter values of AG Grid Community, also MIT: see
[THIRD-PARTY.md](THIRD-PARTY.md). Otherwise AG Grid is not part of this. The tests and the benchmark install it, and its Enterprise edition has a
license of its own.
