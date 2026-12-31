# Feature freeze

Draft of 2026-12-31. It says what gridstart and gridnext are, so that both can be called finished.

**Once frozen**, both grids get fixes for bugs, security, speed and browsers. They get no new options, methods or events, and those
there are keep their names and what they do. Anything else needs a decision to open the list again.

## Before the freeze

| | Grid | What | Why |
|---|---|---|---|
| ☑ | gridstart | Five options were accepted without a warning and did nothing | `unSortIcon`, `suppressRowHoverHighlight`, `suppressLoadingOverlay` and `ensureDomOrder` work now. `animateRows` logs a warning |
| ☑ | gridstart | "Not there yet" in the README named only some of what is missing | It links to the list below |
| ☑ | both | Run in Firefox, and in Edge | All tests pass in Edge 159. In Firefox 162 all but the comparison with AG Grid do. Two bugs of gridstart came up and are fixed: pinned columns moved away in Firefox, and very tall tables were a pixel or two off |
| ☑ | both | One try with a real screen reader | Tried with NVDA 2026.3 in Chrome, by keyboard: cells, headers, sorting, selecting, groups, editing. gridnext read each cell twice and said nothing of selecting rows or opening groups, and gridstart said nothing of those two either. That is fixed. gridstart needs `ensureDomOrder` for right row numbers after scrolling. Not tried: JAWS, Narrator, other browsers |
| ☑ | both | Run the tests on every push | They run on GitHub, and the site is only published from `main` once they pass |

## gridstart

AG Grid's API, for pages that change over. 94.5% of its lines run in its tests.

### In

- **Columns**: getters, formatters, setters, types, renderers, classes and styles, groups, pinning, moving, resizing, auto-size, flex, state.
- **Rows**: transactions, also batched, heights of their own, pinned rows from the page, dragging, pages. Tried with up to 5 million.
- **Sorting and filters**: text, number, date, set and multi filters, floating filters, quick filter, filters of your own.
- **Groups**: totals, group and grand total rows, sticky groups, editing totals, filters on totals, tree data, pivoting.
- **Editing**: seven editors and your own, full rows, checks, batches, undo and redo.
- **Cells**: ranges, fill and range handles, clipboard, flashing, tooltips, keyboard.
- **Around it**: context and column menus, side bar, drop zones, status bar, master and detail, themes.
- **Rows from a server**: the server-side row model with groups, pivots, trees, transactions and selection.
- **Files**: CSV, and Excel with styles, formulas, pictures and tables.

The [README](README.md#what-works) has every option by name.

### Out

Compared with the public types of AG Grid 36.3, these are the ones that pages are most likely to use. Options and events that are out log a warning. Methods that are out are not there, so calling one throws.

| | What is out |
|---|---|
| Headers and cells | `headerComponent`, `headerStyle`, `icons`, `colSpan`, `rowSpan`, `spanRows`, `rowNumbers`, `columnHoverHighlight`, `dataTypeDefinitions`, the rich select editor, string expressions |
| Rows | `postSortRows`, pinning of rows by the user, `embedFullWidthRows`, animation, the infinite and viewport row models |
| Filters | the advanced filter, find, `enableFilterHandlers` with the new filters panel, `agGroupColumnFilter` |
| State | `initialState`, `getState`, `setState`. Column state, group state and filter models each work on their own |
| Overlays | templates and components of your own, `showNoRowsOverlay`, `hideOverlay` |
| Page | `enableRtl`, `alignedGrids`, options for how scrollbars behave, `popupParent` |
| Events | `cellMouseDown`, `cellMouseOver`, `cellMouseOut`, `bodyScrollEnd`, `stateUpdated`, `virtualRowRemoved` and those of what is out |
| Methods | `isRowDataEmpty`, `addRenderedRowListener`, `getCellRendererInstances`, `addAggFuncs`, `setPivotResultColumns`, `dispatchEvent`, displayed column groups |
| Small gaps | `autoSizeStrategy` with `continuous`, the `dateTime`, `dateTimeString` and `bigint` data types, `localeText` for "Loading..." and "No Rows To Show", pictures in the headers and footers of Excel sheets |
| Whole features | charts, PDF, formulas in the grid, calculated columns, notes, "show values as", toolbar |
| Never | wrappers for React, Angular, Vue or others |

### Known limits

- Groups that lose all their rows stay in memory until the grouping changes, and pivot keys until the pivot columns do.
- Everything runs on the page. With millions of rows, a sort or a new grouping stops it for as long as that takes, 2 to 3.5 seconds at 5 million.
- Tables above 8 million pixels scroll with a scrollbar that stands for all rows. Dragging it moves by many rows at once.

## gridnext

Its own API, for new pages. The rows are in a worker. 97.4% of its lines run in its tests.

### In

- **Data**: rows or lists by column, updates by key, removing, moving, four types, columns worked out in the worker.
- **What shows**: sort, filter, search, groups, totals and your own, pivots, trees, pages, selection, rows of your own on top and below.
- **Columns**: pinning, moving, resizing, hiding, headers above headers, formats, colours, flashing, tips, elements of your own.
- **Editing**: parsing, checks, choices, long texts, editors of your own, totals shared out, fill, copy and paste, undo and redo, holding changes back.
- **Around it**: filter row, group bar, side panels, status, menus, row dragging, details, light and dark themes.
- **Rows from a server**, saving and restoring, CSV, and Excel with several sheets.
- **HTML or canvas** for the cells.

All options and methods are declared at the top of [src/index.ts](gridnext/src/index.ts).

### Out

- Rows of different heights. Only details are higher.
- Adding or removing columns after the grid is made.
- Filters made of several others, trees in filters, editing whole rows, several group columns.
- Right-to-left layout, and its own texts in other languages than English.
- Colours, pictures and tables in Excel files.
- With rows from a server: total lines in groups, moving rows, sharing out totals.
- Wrappers for frameworks.

### Known limits

- A pivot column whose name starts with a minus cannot be sorted by reliably.
- With dozens of `cell` columns on a 4K screen, fast scrolling may drop frames.
- The first rows can take longer to show than in gridstart, as they are copied to the worker.
- On a canvas, screen readers only get the headers and the chosen cell.
