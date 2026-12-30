import type { Column } from './columns';
import { download, fileName, lonely, Reader, write } from './export';
import type { Grid } from './grid';
import type { RowNode } from './node';
import type { ExcelExportMultipleSheetParams, ExcelExportParams, ExcelHeaderFooter, ExcelRow, ExcelSheetPageSetup, ExcelSheetProtection, ExcelStyle } from './types';
import { list } from './view';
import { warnOnce } from './warn';
import { Book, colour, el, esc, letters, type Drawn, type Sheet } from './xlsx';

/** The numbers that the standard has for sizes of paper. */
const PAPER: Record<NonNullable<ExcelSheetPageSetup['pageSize']>, number> = {
  'Letter': 1, 'Letter Small': 2, 'Tabloid': 3, 'Ledger': 4, 'Legal': 5, 'Statement': 6, 'Executive': 7, 'A3': 8, 'A4': 9, 'A4 Small': 10, 'A5': 11, 'A6': 70, 'B4': 12, 'B5': 13, 'Folio': 14,
  'Envelope': 20, 'Envelope DL': 27, 'Envelope C5': 28, 'Envelope B5': 34, 'Envelope C3': 29, 'Envelope C4': 30, 'Envelope C6': 31, 'Envelope Monarch': 37, 'Japanese Postcard': 43, 'Japanese Double Postcard': 69,
};
/** What can be let through in a sheet that is locked. */
const ALLOWED = ['autoFilter', 'deleteColumns', 'deleteRows', 'formatCells', 'formatColumns', 'formatRows', 'insertColumns', 'insertHyperlinks', 'insertRows', 'pivotTables', 'sort'] as const;

const numeric = (v: any): boolean => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v));
const pad = (n: number, k = 2) => String(n).padStart(k, '0');
/** A moment as the clock on the wall has it, as cells do. */
const moment = (v: any): string => (v instanceof Date && !Number.isNaN(v.getTime())
  ? `${pad(v.getFullYear(), 4)}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}T${pad(v.getHours())}:${pad(v.getMinutes())}:${pad(v.getSeconds())}` : String(v));

/** Columns get no narrower than this unless they are asked to. */
const NARROWEST = 75;
/** Columns of a sheet are as wide as so many digits. */
const digits = (px: number) => Math.max(1, Math.ceil((px - 12) / 7 + 1));

function sheet(grid: Grid, book: Book, params: ExcelExportParams): Sheet {
  book.using(grid.options.excelStyles ?? []);
  const { api, options: { context } } = grid;
  const { rowGroupExpandState: opening = 'expanded', freezeRows, freezeColumns, exportAsExcelTable: asTable, autoConvertFormulas, addImageToCell } = params;
  const reader = new Reader(grid, params, 'excel');
  const rows: string[] = [];
  const merges: string[] = [];
  const images: Drawn[] = [];
  let columns: Column[] = [];
  /** How many columns there are with those that only content of the page has. */
  let wide = 0;
  let deepest = 0;
  let frozen = 0;
  let thawed = false;
  /** Where the headers of a table are, and where its rows end. */
  let headAt = 0;
  let lastAt = 0;
  let names: string[] = [];

  // ── how cells look ──
  const known = new Map<string, { id: number | undefined; type: ExcelStyle['dataType'] }>();
  const order = new Map((grid.options.excelStyles ?? []).map((s, i) => [s.id, i]));
  const look = (ids: string[], middle = false) => {
    const key = `${middle} ${ids.join(' ')}`;
    let l = known.get(key);
    if (l === undefined) {
      let style = book.merged(ids);
      if (middle) style = { id: '', ...style, alignment: { vertical: 'Center', ...style?.alignment } };
      known.set(key, l = { id: style === null ? undefined : book.look(style), type: style?.dataType });
    }
    return l;
  };
  const headLook = (own: any, common: string[], more: object, middle: boolean) => look([...common, ...list(typeof own === 'function' ? own({ api, context, floatingFilter: false, ...more }) : own)], middle);
  const cellLook = (node: RowNode, c: Column, value: any) => {
    const { cellClass, cellClassRules } = c.colDef;
    if (!cellClass && !cellClassRules) return look(['cell']);
    const about = { ...c.params(node), value, rowIndex: node.rowIndex ?? 0 };
    const ids = ['cell', ...list(typeof cellClass === 'function' ? cellClass(about) : cellClass)];
    for (const [names, rule] of Object.entries(cellClassRules ?? {})) if (typeof rule === 'function' && rule(about)) ids.push(...list(names));
    // those of cells count in the order the page lists them in
    return look(ids.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)));
  };

  // ── what is in them ──
  const cell = (at: number, s: number | undefined, type: string | null, inside = '') => (type === null && s === undefined ? '' : el('c', { r: `${letters(at)}${rows.length + 1}`, s, t: type }, inside));
  const written = (at: number, s: number | undefined, v: any, type?: string, styled = true): string => {
    if (v === null || v === undefined || v === '') return cell(at, s, null);
    const formula = () => cell(at, s, 'str', `<f>${esc(String(v).replace(/^=/, ''))}</f>`);
    if (autoConvertFormulas && typeof v === 'string' && /^=./.test(v)) return formula();
    switch (type) {
      case 'Number': case 'n': if (numeric(v) || typeof v === 'boolean') return cell(at, s, 'n', `<v>${Number(v)}</v>`); if (styled) return cell(at, s, null); break;
      case 'Boolean': case 'b': if (/^(true|false|0|1)$/i.test(String(v))) return cell(at, s, 'b', `<v>${/^(true|1)$/i.test(String(v)) ? 1 : 0}</v>`); break;
      // Excel does not open a file with anything else in these
      case 'DateTime': case 'd': if (/^\d{4}-\d\d-\d\d/.test(moment(v))) return cell(at, s, 'd', `<v>${esc(moment(v))}</v>`); break;
      case 'Error': case 'e': if (/^#/.test(String(v))) return cell(at, s, 'e', `<v>${esc(String(v))}</v>`); break;
      case 'Formula': case 'f': return formula();
      case 'empty': return cell(at, s, null);
      case undefined:
        if (numeric(v)) return cell(at, s, 'n', `<v>${Number(v)}</v>`);
    }
    return cell(at, s, 's', `<v>${book.text(String(v))}</v>`);
  };
  const end = (cells: string, { height, level = 0, hidden = false, collapsed = false }: { height?: number; level?: number; hidden?: boolean; collapsed?: boolean } = {}) => {
    deepest = Math.max(deepest, level);
    rows.push(el('row', { r: rows.length + 1, ht: height, customHeight: height !== undefined || undefined, outlineLevel: level || undefined, hidden: hidden || undefined, collapsed: collapsed || undefined }, cells));
  };
  const tall = (h: number | ((p: { rowIndex: number }) => number) | undefined) => (typeof h === 'function' ? h({ rowIndex: rows.length + 1 }) : h);
  const freeze = (node?: RowNode) => {
    if (thawed || !freezeRows) return;
    if (node === undefined || (typeof freezeRows === 'function' ? freezeRows({ api, context, node }) === true : freezeRows === 'headersAndPinnedRows' && node.rowPinned === 'top')) frozen = rows.length;
    else thawed = true;
  };

  // where the groups themselves are not among the rows there is nothing to open
  const outlined = !params.suppressRowOutline && !params.skipRowGroups && !grid.options.groupHideOpenParents && grid.groupColumns.length > 0;
  const closed = (n: RowNode) => opening === 'collapsed' || (opening === 'match' && !n.expanded);

  write<ExcelRow[]>(grid, params, {
    // the headers of a table are all in one row
    tall: !asTable,
    low: true,
    start(list) { columns = list; wide = list.length; },
    custom(content) {
      for (const { cells, height, outlineLevel, hidden, collapsed } of content) {
        let at = 0;
        let out = '';
        for (const c of cells) {
          const s = c.styleId === undefined ? undefined : look([c.styleId].flat()).id;
          if (c.data) out += written(at, s, c.data.value, ({ String: 's', str: 's', inlineStr: 's' } as Record<string, string>)[c.data.type] ?? c.data.type, false);
          else out += cell(at, s, null);
          const more = c.mergeAcross ?? 0;
          if (more > 0) merges.push(`${letters(at)}${rows.length + 1}:${letters(at + more)}${rows.length + 1}`);
          for (let i = 1; i <= more; i++) out += cell(at + i, s, null);
          at += 1 + more;
        }
        wide = Math.max(wide, at);
        end(out, { height: height ?? tall(params.rowHeight), level: outlineLevel, hidden, collapsed });
      }
    },
    head(cells, grouping) {
      let out = '';
      const row = rows.length + 1;
      for (const { column, group, at, across, down, covered } of cells) {
        const high = column !== null && down > 1;
        const own = column ?? (covered ? columns[at] : null);
        const s = own !== null ? headLook(own.colDef.headerClass, ['header'], own.params(null), high || covered).id
          : group !== null ? headLook(group.def.headerClass, ['header', 'headerGroup'], { columnGroup: group, colDef: group.def }, false).id : look(['header', 'headerGroup']).id;
        let title = column !== null ? reader.title(column) : group !== null && !covered ? reader.groupTitle(group) : '';
        if (asTable && column !== null && !grouping) {
          // each column of a table has another name
          const wanted = title || `Column${at + 1}`;
          title = wanted;
          for (let i = 2; names.some((n) => n.toLowerCase() === title.toLowerCase()); i++) title = `${wanted}${i}`;
          names.push(title);
        }
        out += title === '' ? cell(at, s, null) : cell(at, s, 's', `<v>${book.text(title)}</v>`);
        for (let i = 1; i < across; i++) out += cell(at + i, s, null);
        if (high || across > 1) merges.push(`${letters(at)}${row}:${letters(at + across - 1)}${row + (high ? down - 1 : 0)}`);
      }
      end(out, { height: tall(params.headerRowHeight ?? params.rowHeight) });
      if (!grouping) headAt = lastAt = rows.length;
      freeze();
    },
    row(node) {
      let out = '';
      const row = rows.length + 1;
      const height = tall(params.rowHeight);
      return {
        cell(column, at) {
          const { value, text } = reader.cell(node, column, at, row);
          // numbers stay numbers, a style can format them
          let shown = numeric(value) ? value : text ?? value;
          const style = cellLook(node, column, value);
          // a type goes by the value itself
          if (style.type) shown = value;
          const pic = addImageToCell?.(row, column, shown);
          if (pic) {
            images.push({ image: pic.image, row: row - 1, column: at });
            shown = pic.value;
          }
          out += written(at, style.id, shown, style.type);
        },
        end() {
          let level = 0;
          let hidden = false;
          if (outlined && node.rowPinned === null) {
            // a total row is among the rows of its group
            for (let n = node.footer && node.tree !== 0 ? grid.groupNode(node.tree) : node.parent; n !== null && n.tree !== 0; n = n.parent) if ((node.footer && n.tree === node.tree) || !lonely(grid, n)) { level++; hidden ||= closed(n); }
          }
          end(out, { height, level: Math.min(level, 7), hidden, collapsed: outlined && node.isExpandable() && closed(node) });
          lastAt = rows.length;
          freeze(node);
        },
      };
    },
  });

  // ── the sheet around them ──
  const { columnWidth, sheetName, margins: m = {}, pageSetup: page, protectSheet: lock, headerFooterConfig: hf } = params;
  let side = 0;
  if (freezeColumns) while (side < columns.length && (typeof freezeColumns === 'function' ? freezeColumns({ api, context, column: columns[side] }) === true : columns[side].pinned === 'left')) side++;
  const cols: string[] = [];
  let folded = false;
  for (let i = 0; i < wide; i++) {
    const c = columns[i] ?? null;
    if (c === null && columnWidth === undefined) break;
    const px = typeof columnWidth === 'function' ? columnWidth({ column: c, index: i }) : columnWidth ?? Math.max(c!.width, NARROWEST);
    const level = !params.suppressColumnOutline && !params.skipColumnGroupHeaders && c?.colDef.columnGroupShow === 'open' && c.group?.expandable ? 1 : undefined;
    if (level) folded = true;
    if (px) cols.push(el('col', { min: i + 1, max: i + 1, width: digits(px), customWidth: 1, outlineLevel: level }));
  }
  const table = asTable && headAt > 0 && columns.length > 0;
  // it cannot do without a row
  const ref = `A${headAt}:${letters(columns.length - 1)}${Math.max(lastAt, headAt + 1)}`;
  const conf = typeof asTable === 'object' ? asTable : {};
  const filters = conf.showFilterButton ?? 'match';
  const given = typeof sheetName === 'function' ? sheetName({ api, context }) : sheetName;
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${el('worksheet', { xmlns: 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', 'xmlns:r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships' }, [
    el('sheetPr', {}, el('outlinePr', { summaryBelow: 0 })),
    el('sheetViews', {}, el('sheetView', { rightToLeft: params.rightToLeft ? 1 : undefined, workbookViewId: 0 }, frozen > 0 || side > 0
      ? el('pane', { xSplit: side || undefined, ySplit: frozen || undefined, topLeftCell: `${letters(side)}${frozen + 1}`, activePane: side === 0 ? 'bottomLeft' : frozen === 0 ? 'topRight' : 'bottomRight', state: 'frozen' }) : '')),
    el('sheetFormatPr', { baseColWidth: 10, defaultRowHeight: 16, outlineLevelRow: deepest || undefined, outlineLevelCol: folded ? 1 : undefined }),
    cols.length > 0 ? el('cols', {}, cols) : '',
    `<sheetData>${rows.join('')}</sheetData>`,
    lock ? protection(lock) : '',
    merges.length > 0 ? el('mergeCells', { count: merges.length }, merges.map((r) => el('mergeCell', { ref: r }))) : '',
    el('pageMargins', { left: m.left ?? 0.7, right: m.right ?? 0.7, top: m.top ?? 0.75, bottom: m.bottom ?? 0.75, header: m.header ?? 0.3, footer: m.footer ?? 0.3 }),
    page ? el('pageSetup', { paperSize: PAPER[page.pageSize ?? 'Letter'] ?? 1, orientation: page.orientation === 'Landscape' ? 'landscape' : 'portrait' }) : '',
    hf ? el('headerFooter', { differentOddEven: hf.even ? 1 : undefined, differentFirst: hf.first ? 1 : undefined }, [...edges('odd', hf.all), ...edges('even', hf.even), ...edges('first', hf.first)]) : '',
    images.length > 0 ? el('drawing', { 'r:id': 'rId1' }) : '',
    table ? el('tableParts', { count: 1 }, el('tablePart', { 'r:id': `rId${images.length > 0 ? 2 : 1}` })) : '',
  ])}`;
  return {
    name: book.sheetName(given ?? 'grid'), xml, images,
    // names of tables are words
    tableName: (conf.name ?? 'GRID_TABLE').replace(/[^\p{L}\p{N}_.]/gu, '_').replace(/^(?![\p{L}_])/u, '_'),
    table: !table ? null : (id, name) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${el('table', { xmlns: 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', id, name, displayName: name, ref, totalsRowShown: 0 }, [
      el('autoFilter', { ref }, columns.flatMap((c, colId) => ((filters === 'match' ? !!c.colDef.filter : filters) ? [] : [el('filterColumn', { colId, hiddenButton: 1 })]))),
      el('tableColumns', { count: names.length }, names.map((n, i) => el('tableColumn', { id: i + 1, name: n }).replace(/&#10;/g, '_x000a_'))),
      el('tableStyleInfo', { name: 'TableStyleLight1', showFirstColumn: conf.highlightFirstColumn ?? false, showLastColumn: conf.highlightLastColumn ?? false, showRowStripes: conf.showRowStripes ?? true, showColumnStripes: conf.showColumnStripes ?? false }),
    ])}`,
  };
}

function protection(lock: true | ExcelSheetProtection): string {
  const { password, selectLockedCells = true, selectUnlockedCells = true, ...rest } = lock === true ? {} as ExcelSheetProtection : lock;
  return el('sheetProtection', {
    password: password ? hash(password) : undefined, sheet: 1,
    // these tell what is locked
    ...Object.fromEntries(ALLOWED.map((k) => [k, (rest as any)[k] ? 0 : undefined])), selectLockedCells: selectLockedCells ? undefined : 1, selectUnlockedCells: selectUnlockedCells ? undefined : 1,
  });
}
/** The 16 bits that are kept of a password: part 4 of the standard, 14.7.1. */
function hash(password: string): string {
  let h = 0;
  for (let i = password.length - 1; i >= 0; i--) h = (((h >> 14) & 1) | ((h << 1) & 0x7fff)) ^ (password.charCodeAt(i) & 0xff);
  h = (((h >> 14) & 1) | ((h << 1) & 0x7fff)) ^ password.length ^ 0xce4b;
  return h.toString(16).toUpperCase().padStart(4, '0');
}

const FIELDS: Record<string, string> = { Page: '&P', Pages: '&N', Date: '&D', Time: '&T', Tab: '&A', Path: '&Z', File: '&F' };
function edges(which: 'odd' | 'even' | 'first', given?: ExcelHeaderFooter): string[] {
  const out: string[] = [];
  for (const [end, parts] of [['Header', (given as any)?.header], ['Footer', (given as any)?.footer]] as const) {
    if (!parts?.length) continue;
    let s = '';
    let place = '';
    // what is on one side is together
    for (const { value, position = 'Left', font: f, image } of ['Left', 'Center', 'Right'].flatMap((p) => parts.filter((x: any) => (x.position ?? 'Left') === p))) {
      if (image) warnOnce('pictures in the header or footer of a sheet are not supported yet');
      if (position !== place) s += `&${(place = position)[0]}`;
      if (f) {
        const style = [f.bold && 'Bold', f.italic && 'Italic'].filter(Boolean).join(' ') || 'Regular';
        s += `&"${f.fontName ?? 'Calibri'},${style}"`;
        if (f.size) s += `&${f.size}`;
        s += `${f.strikeThrough ? '&S' : ''}${f.verticalAlign === 'Superscript' ? '&X' : f.verticalAlign ? '&Y' : ''}${f.underline === 'Double' ? '&E' : f.underline ? '&U' : ''}${f.outline ? '&O' : ''}${f.shadow ? '&H' : ''}`;
        if (f.color) s += `&K${colour(f.color).slice(2)}`;
      }
      // a number right after the size would be part of it
      const text = value.split(/(&\[\w+\])/).map((t: string, i: number) => (i % 2 === 1 ? FIELDS[t.slice(2, -1)] ?? '' : t.replace(/&/g, '&&'))).join('');
      s += (/&\d+$/.test(s) && /^\d/.test(text) ? ' ' : '') + text;
    }
    out.push(el(`${which}${end}`, {}, esc(s)));
  }
  return out;
}

const told = (p: ExcelExportParams | ExcelExportMultipleSheetParams) => ({ author: p.author, size: p.fontSize, meta: p.customMetadata, mimeType: p.mimeType });
const allOf = (grid: Grid, params?: ExcelExportParams): ExcelExportParams => ({ ...grid.options.defaultExcelExportParams, ...params });

export function excel(grid: Grid, params?: ExcelExportParams): Blob {
  const all = allOf(grid, params);
  const book = new Book();
  return book.file([sheet(grid, book, all)], told(all));
}

/** The book of the sheets that a page gathers, of one or more grids. */
let gathered: Book | null = null;
export function sheetData(grid: Grid, params?: ExcelExportParams): string {
  if (gathered === null || gathered.done) gathered = new Book();
  const s = sheet(grid, gathered, allOf(grid, params));
  gathered.sheets.push(s);
  return s.xml;
}
export function manySheets({ data, activeSheetIndex, ...rest }: ExcelExportMultipleSheetParams): Blob | undefined {
  const left = [...gathered?.sheets ?? []];
  const sheets = data.flatMap((xml) => { const i = left.findIndex((s) => s.xml === xml); return i < 0 ? [] : left.splice(i, 1); });
  if (sheets.length < data.length) warnOnce('getMultipleSheetsAsExcel takes what getSheetDataForExcel gave since the last file');
  return sheets.length === 0 ? undefined : gathered!.file(sheets, { active: activeSheetIndex, ...told({ data, ...rest }) });
}

export function saveExcel(grid: Grid, params?: ExcelExportParams): void {
  if (grid.options.suppressExcelExport) { warnOnce('exporting to Excel is switched off by suppressExcelExport'); return; }
  download(grid, fileName(grid, allOf(grid, params), 'xlsx'), excel(grid, params));
}
export function saveSheets(grid: Grid, params: ExcelExportMultipleSheetParams): void {
  if (grid.options.suppressExcelExport) { warnOnce('exporting to Excel is switched off by suppressExcelExport'); return; }
  const file = manySheets(params);
  if (file) download(grid, fileName(grid, params, 'xlsx'), file);
}
