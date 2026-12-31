# gridnext

A data grid with an API of its own, beside [gridstart](../README.md), which has AG Grid's. A worker keeps the rows,
sorts, filters, groups and adds them up, and sends the page only what is on screen. The page shows that as HTML. So
the page keeps most of its time for itself, however much the data moves. TypeScript, no dependencies, 74 KB gzipped for the page
and 24 KB for the worker.

**[Try the demo](https://wmira.github.io/gridstart/gridnext.html)**, with both grids next to each other on your own computer.
How much of the code the tests run is on the [coverage page](https://wmira.github.io/gridstart/coverage.html#gridnext).

```ts
import { createGrid } from 'gridnext';

const grid = createGrid(document.getElementById('grid')!, {
  key: 'symbol',
  columns: {
    symbol: { title: 'Symbol', pin: 'left' },
    sector: 'text',
    price: { type: 'number', total: 'avg', format: (v) => v.toFixed(2), flash: true },
  },
  data,
  group: ['sector'],
  sort: '-price',
});
feed.onBatch((rows) => grid.update(rows));
```

It is not on npm: you build it from the source, which you can [check first](../VERIFY.md). `npm run build` in the project makes a package of it in `dist/gridnext`, to install from there or to copy
to a server: `index.js`, `worker.js`, `serve.js`, their types, and the same files smaller in `min/`. The grid looks for `worker.js`
beside its own script. If your bundler puts the script somewhere else, copy `worker.js` along or give its address as `worker`.
The element needs a height.

## Which one to take

| | gridstart | gridnext |
|---|---|---|
| API | AG Grid's, so that a page can change over | its own, smaller |
| Cells | HTML, with your components and CSS | HTML, with your CSS and your own elements in the columns that ask for it, or all drawn on a canvas |
| Rows | on the page, as your objects | in a worker, by column |
| Callbacks for sorting, filters, totals | anywhere on the page | in a worker of yours |
| Rows of different heights, Excel styles, rich set filters | yes | no |

## Data

`data` and `update` take a list of rows, or lists by column: `{ symbol: ['A', 'B'], price: new Float64Array(2) }`. The second
is quicker and takes less memory. Types are `text`, `number`, `date` (milliseconds) and `bool`; `null` is no value.

- `update(data)` adds rows and changes those whose key is there. Columns and rows that are left out stay as they are.
- `remove(keys)`, `move(keys, to, after)`.
- `get(keys)`, `lines(from, to)` and `values(column)` ask the worker, so they give promises. So does `settled()`, which is kept once
  everything asked for so far is on screen.

## What is shown

These can be options, and change at any time with `grid.set({ … })`:

- `sort: '-price'` or several. `filter: { price: { over: 10 }, sector: { has: ['Tech'] } }`, with `min`, `max`, `over`, `under`, `has`, `lacks`,
  `contains`, `starts`, `ends`, `blank`, `not` and `any`. `search: 'some words'` looks through all texts.
- `group: ['sector', 'desk']` with `open` levels, `totals` (`sum`, `avg`, `min`, `max`, `count`, `first`, `last` or your own), `foot` for a line of
  totals in each group, `grand` for one of all rows, `having` for filters on totals, `skipSingle` and `skipBlank`.
- `pivot: ['year']` makes columns of values. They can be sorted by like any other.
- `tree: 'parent'`, by the key of the row that each is in, or `tree: { path: 'file', by: '/' }`. `label` is the column to name them by.
- `page: { size: 50, at: 0 }`, `select: 'one' | 'many'`, and rows of your own in `top` and `bottom`.

All of it stays right while rows change.

## Columns

`title`, `width`, `min`, `flex`, `pin`, `hidden`, `under` for headers above it (`when` says whether it shows with them open or
closed), `format`, `color`, `back`, `wrap`, `flash`, `tip`, `total` and `totals`. Users can drag, resize, pin
and hide them. `sort: false`, `filter: false` and `group: false` keep them from doing those by a column.

`cell: (el, value, key) => { … }` fills an element for each cell in view, for buttons, bars or pictures. The element is used
again for other rows of the same column, so change what is in it instead of adding to it. It moves along with its row, and with the focus in it, it is kept
while the row is out of view.

Editing takes `edit: true`. `parse` reads what was typed, `check` says what is wrong with it, `choices` is a list to choose from, `long` a box with several
lines, and `editor` one of yours. With `spread` a total can be edited too, and says how its rows share it: `ratio`, `even`, `add` or `set`.

## HTML or canvas

Cells are HTML if you say nothing. Rows have their key in `data-key` and cells the name of their column in `data-column`, for CSS and
for tests: `[data-key="AAPL"] [data-column="price"]`. Only rows and columns on screen have elements, and scrolling uses them again for
others, so look them up each time. Colours that depend on the data are better in `row`, `color` and `back`.

With `body: 'canvas'` they are drawn on a canvas. It looks and works nearly the same, and scrolling takes the page less time, which shows on
large screens. In exchange the cells are no elements, but for those that `cell` fills. These are placed one by one over the canvas, which is slow
with many of them, and do not take over the text colour of their row. It is chosen when the grid is made.

## Around it

`filterRow`, `bar` to drag columns to for grouping, `side` with panels for columns and filters or your own, `status`, `pageSizes`, `menu`, `boxes`,
`drag` for rows, `row` for how whole rows look, `detail: { height, fill }` for what a row opens to, `theme`: `'light'`, `'dark'`, `'auto'`, `COMPACT` or any
part of a theme, `undo` steps, and `hold` to keep edits until `commit()` or `rollback()`.

Below a title, users can type `>5`, `5..10`, `=Tech`, `!Tech`, `Te*`, `2026-02`, `empty`, or several with `|` between.

It tells the page through `edited`, `clicked`, `chosen`, `picked`, `changed`, `dropped`, `drawn` and `failed`. `edited` may answer `false` to turn a change down.

`copy`, `paste`, `undo`, `redo`, `csv` and `excel` are methods, `excelOf([a, b])` makes a file of several sheets, and `save()` and
`restore(state)` keep how a user left the grid. For tests, `cell(key, column)` says what a cell shows and where it is on the page.

All options and methods are described where they are declared, at the top of [src/index.ts](src/index.ts).

## Functions of your own

Sorting, totals, filters and worked-out columns happen in the worker, which cannot see the page. Make one with your functions, and
name them in the columns:

```ts
// prices.worker.ts
import { serve } from 'gridnext/serve';
serve({
  compute: { value: (get) => get('price') * get('count') },
  compare: { size: (a, b) => SIZES.indexOf(a) - SIZES.indexOf(b) },
  totals: { spread: (values) => Math.max(...values) - Math.min(...values) },
  tests: { near: (value, by) => Math.abs(value - by) < 5 },
});

// the page
createGrid(host, { worker: new URL('./prices.worker.js', import.meta.url), columns: { value: { type: 'number', compute: 'value' } }, … });
```

## Rows from a server

```ts
import { createGrid, remote } from 'gridnext';

const rows = remote({ load: async (query, signal) => (await fetch('/rows', { method: 'POST', body: JSON.stringify(query), signal })).json() });
createGrid(host, { worker: rows, … });
```

`query` has `first`, `count`, `sort`, `filter`, `search`, and for groups `by` and `path`. The answer has `rows`, and if they are known `total`, `sizes`,
`grand` and `pivots`. Only blocks in view are loaded. `rows.refresh()` loads them again, with those that failed.

## Security policies

It runs under `default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'`: it adds no style elements and makes no code from
text. The worker has to come from the page's own site.

## What it does not do

- Rows all have the same height. Only details are higher.
- Columns are set when the grid is made. Their title, width, place, pin and whether they show can change later.
- There are no filters made of several others, trees in filters, rows edited as a whole, several group columns, or right-to-left layout.
- Excel files get values, formats of numbers, groups and frozen titles, but no colours, pictures or tables.
- Groups at the top change places without sliding.
- With rows from a server, there are no total lines in groups, no moving of rows and no sharing out of totals.
- A pivot column whose name starts with a minus cannot be sorted by reliably.
- A browser's own search only finds text in rows that are on screen, and none in rows on a canvas. `search` looks through all.
- Headers, rows and cells are marked up for screen readers, what is in the chosen cell is said to them, and `title` names the grid. It was
  tried with NVDA in Chrome. On a canvas, only the headers and the chosen cell are there for them.
- With dozens of `cell` columns on a 4K screen, fast scrolling takes all of the page's time and may drop frames.
- It is tested in Chrome, Edge and Firefox, but not in Safari.

## Speed

100,000 rows of 100 columns with 50,000 changes a second, in headless Chrome at 1600 × 900, one run of
`node gridnext/bench/run.mjs gridstart:100000:100:normal,gridnext:100000:100:normal,canvas:100000:100:normal`:

| | gridstart | gridnext | gridnext on a canvas |
|---|---|---|---|
| Page busy, standing still | 49% | 9% | 8% |
| Page busy, scrolling down | 76% | 27% | 15% |
| Page busy, scrolling sideways | 83% | 24% | 16% |
| Sorted: on screen after | 61 ms | 37 ms | 39 ms |
| Sorted: page stood still for | 51 ms | 6 ms | 6 ms |
| Grouped: on screen after | 205 ms | 79 ms | 79 ms |
| Grouped: page stood still for | 201 ms | 16 ms | 15 ms |
| Made and first shown after | 524 ms | 719 ms | 570 ms |

All hold 60 fps. gridnext's worker is busy 5% on top. On a 4K window with 50 columns, scrolling down keeps gridnext's page busy 68% of the time, or 48% on a
canvas, still at 60 fps.

It is not quicker at everything. Rows have to be copied to the worker, so the first rows can take longer to show, and so can a sort or a new
grouping of few columns. The page goes on meanwhile. The demo shows both.

Memory with one column sorted, after a full garbage collection, on the page and in the worker, one run of `node gridnext/bench/memory.mjs`:

| | AG Grid Community, with the page's rows | gridstart, with the page's rows | gridnext |
|---|---|---|---|
| 100,000 rows, 50 columns | 236 MB | 223 MB | 51 MB |
| 1,000,000 rows, 10 columns | 408 MB | 297 MB | 151 MB |

The first two use the objects the page has anyway. Without those, AG Grid takes 26 and 213 MB, and gridstart 13 and 102 MB. A page that keeps its own
rows next to gridnext has both. What the browser needs to paint is not in these numbers.

## Working on it

```
npm run test:next    # everything below, at the same time, in under a minute
```

| Path | What |
|---|---|
| `src/core.ts` | Rows by column, on gridstart's `src/engine.ts`. Knows nothing of the page |
| `src/serve.ts`, `src/worker.ts`, `src/remote.ts` | What the page and the worker tell each other, and a server in the worker's place |
| `src/index.ts` | Options, methods, and what is drawn when |
| `src/rows.ts`, `src/paint.ts` | The cells as HTML and on a canvas |
| `src/layer.ts`, `src/columns.ts`, `src/theme.ts` | What lies over the cells, where columns are, and how it all looks |
| `src/head.ts`, `src/filter.ts`, `src/menu.ts`, `src/panel.ts`, `src/drag.ts` | Titles, filters, menus, panels and dragging |
| `src/hand.ts`, `src/clip.ts`, `src/save.ts` | Choosing and editing cells, copying and undoing, CSV and Excel |
| `test/core.ts`, `test/features.ts`, `test/bits.ts` | Random changes against simple ways to do the same. `SEED=2` tries others |
| `test/rows.ts`, `test/paint.ts` | Showing what changed against showing everything anew, as HTML and on a canvas |
| `test/page.mjs`, `test/parts.mjs` | A grid in headless Chrome, with real keys and clicks |
| `bench/` | Speed next to gridstart, and memory next to gridstart and AG Grid Community |
