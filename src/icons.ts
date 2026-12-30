/** The signs on buttons and in menus, as strokes on 16 by 16 pixels. They take the colour of the text around them. */
const ICONS: Record<string, string> = {
  asc: 'M8 13V3M4 7l4-4 4 4',
  desc: 'M8 3v10M4 9l4 4 4-4',
  none: 'M5 6l3-3 3 3M5 10l3 3 3-3',
  pin: 'M5.5 2.5h5M6.5 2.5v4L4.5 9h7l-2-2.5v-4M8 9v5',
  tick: 'M3 8.5l3.5 3.5L13 4.5',
  aggregation: 'M12 5V3H4l4.5 5L4 13h8v-2',
  loading: 'M8 2v3M8 11v3M2 8h3M11 8h3M3.8 3.8l2 2M10.2 10.2l2 2M3.8 12.2l2-2M10.2 5.8l2-2',
  group: 'M3 3.5h6M6 8h7M6 12.5h7M3.5 3.5v9H6M3.5 8H6',
  pivot: 'M2.5 3h11v10h-11zM2.5 6.5h11M6.5 3v10',
  left: 'M13 8H3M7 4L3 8l4 4',
  right: 'M3 8h10M9 4l4 4-4 4',
  up: 'M8 13V3M4 7l4-4 4 4',
  down: 'M8 3v10M4 9l4 4 4-4',
  columns: 'M2.5 3h11v10h-11zM6.2 3v10M9.8 3v10',
  filter: 'M2.5 4h11M4.5 8h7M6.5 12h3',
  cut: 'M4.5 2.5l6 8M11.5 2.5l-6 8M6 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  copy: 'M6 6h7.5v7.5H6zM10 6V2.5H2.5V10H6',
  paste: 'M5.5 3.5h-2v10h9v-10h-2M5.5 2.5h5v2.5h-5z',
  save: 'M8 2.5v7.5M4.8 7L8 10.2 11.2 7M3 13.5h10',
  csv: 'M4 2.5h5l3 3v8H4zM9 2.5v3h3M6 8.5h4M6 11h4',
  excel: 'M4 2.5h5l3 3v8H4zM9 2.5v3h3M6.2 8l3.5 4M9.7 8l-3.5 4',
  menu: 'M3 4.5h10M3 8h10M3 11.5h10',
  'menu-alt': 'M8 3.5v.01M8 8v.01M8 12.5v.01',
  grip: 'M6 4v.01M6 8v.01M6 12v.01M10 4v.01M10 8v.01M10 12v.01',
  cancel: 'M5 5l6 6M11 5l-6 6',
  cross: 'M4 4l8 8M12 4l-8 8',
  'small-right': 'M6 4l4 4-4 4',
  'small-left': 'M10 4L6 8l4 4',
  'small-down': 'M4 6l4 4 4-4',
  'small-up': 'M4 10l4-4 4 4',
  'eye-slash': 'M3 3l10 10M6.3 4c.5-.2 1.1-.3 1.7-.3 4 0 6.5 4.3 6.5 4.3a11 11 0 0 1-2 2.4M4.3 5.3A11 11 0 0 0 1.5 8S4 12.3 8 12.3c1 0 1.9-.3 2.7-.7',
  arrows: 'M8 2v12M2 8h12M6 4l2-2 2 2M6 12l2 2 2-2M4 6L2 8l2 2M12 6l2 2-2 2',
  'not-allowed': 'M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0zM3.8 3.8l8.4 8.4',
  'column-arrow': 'M2.5 3h4v10h-4zM9 8h5M11.5 5.5L14 8l-2.5 2.5',
  first: 'M11.5 4l-4 4 4 4M4.5 4v8',
  previous: 'M10 4L6 8l4 4',
  next: 'M6 4l4 4-4 4',
  last: 'M4.5 4l4 4-4 4M11.5 4v8',
  search: 'M11 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM10 10l3.5 3.5',
  'tree-open': 'M4 6l4 4 4-4',
  'tree-closed': 'M6 4l4 4-4 4',
  'tree-indeterminate': 'M4 8h8',
  eye: 'M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8zM10 8a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
};
const wide = new Set(['menu-alt', 'grip']);
const draw = (name: string, d: string, width = 1.5) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="#000" stroke-width="${wide.has(name) ? 2.4 : width}" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`)}")`;

const name = (n: string) => `.ag-icon-${n}`;
const all = (width?: number): string => Object.entries(ICONS).map(([n, d]) => `${name(n)}{--gs-icon:${draw(n, d, width)}}`).join('\n');
/** An icon as an image in CSS, and the rules for all of them with strokes of some width. */
export const drawn = Object.assign((n: string) => (n === 'minus' ? draw(n, 'M4.5 8h7', 2) : draw(n, ICONS[n], 2)), { all });
export const ICON_CSS = `
:where(.gridstart,.gridstart-popup,.gridstart-ghost) :where(.ag-icon){display:inline-block;flex:none;width:var(--ag-icon-size);height:var(--ag-icon-size);line-height:var(--ag-icon-size);color:var(--ag-icon-color);text-align:center;vertical-align:middle}
:where(.gridstart,.gridstart-popup,.gridstart-ghost) :where(${Object.keys(ICONS).map(name).join()})::before{content:'';display:block;width:100%;height:100%;background:currentColor;-webkit-mask:var(--gs-icon) center/contain no-repeat;mask:var(--gs-icon) center/contain no-repeat}
${Object.entries(ICONS).map(([n, d]) => `:where(.gridstart,.gridstart-popup,.gridstart-ghost) :where(${name(n)}){--gs-icon:${draw(n, d)}}`).join('\n')}
`;
