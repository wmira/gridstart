/** What is in a grid as a file: CSV, and sheets for Excel. */
import { Book, el, letters } from '../../src/xlsx';
import { toTable } from './clip';
import type { GroupLine, Kind, Taken } from './core';

/** A column as it goes into a file. */
export interface FileColumn { title: string; under: string[]; kind: Kind; width: number; format(v: any): string; group: boolean }
export interface CsvOptions { by?: string; titles?: boolean; /** Has values as they show, not as they are. */ formatted?: boolean }
export interface ExcelOptions { sheet?: string; titles?: boolean; /** Formats of numbers by column, as Excel writes them. */ formats?: Record<string, string>; /** Keeps the titles in view. */ freeze?: boolean }
export interface FileData { names: string[]; columns: FileColumn[]; taken: Taken }

const label = (g: GroupLine | undefined): string => (g ? `${g.foot ? 'Total ' : ''}${g.key}` : '');
const depth = ({ columns }: FileData) => columns.reduce((n, c) => Math.max(n, c.under.length), 0);

export function csv(data: FileData, { by = ',', titles = true, formatted = false }: CsvOptions = {}): string {
  const { columns, taken } = data, rows: string[][] = [];
  if (titles) {
    for (let l = 0; l < depth(data); l++) rows.push(columns.map((c, i) => (c.under[l] !== undefined && (i === 0 || columns[i - 1].under[l] !== c.under[l]) ? c.under[l] : '')));
    rows.push(columns.map((c) => c.title));
  }
  taken.lines.forEach((_, i) => rows.push(columns.map((c, k) => {
    if (c.group) return label(taken.groups[i]);
    const v = taken.values[k][i];
    return v === null ? '' : formatted || c.kind === 'date' ? c.format(v) : String(v);
  })));
  return toTable(rows, by);
}

/** One sheet for each of these. */
export function excel(sheets: { data: FileData; options?: ExcelOptions }[]): Blob {
  const book = new Book(), S = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  book.using([]);
  for (const { data, options: { sheet = 'Sheet1', titles = true, formats = {}, freeze = true } = {} } of sheets) {
    const { columns, names, taken } = data, rows: string[] = [], merges: string[] = [], levels = titles ? depth(data) : 0;
    const head = book.look({ id: 'h', font: { bold: true }, interior: { color: '#F3F5F7', pattern: 'Solid' } }), bold = book.look({ id: 'b', font: { bold: true } });
    const looks = columns.map((c, i) => { const f = formats[names[i]] ?? (c.kind === 'date' ? 'yyyy-mm-dd' : undefined); return f === undefined ? [0, bold] : [book.look({ id: 'f', numberFormat: { format: f } }), book.look({ id: 'g', font: { bold: true }, numberFormat: { format: f } })]; });
    const text = (r: string, s: number, t: string) => (t === '' ? '' : el('c', { r, s: s || undefined, t: 's' }, `<v>${book.text(t)}</v>`));
    const line = (cells: string[], level = 0) => rows.push(el('row', { r: rows.length + 1, outlineLevel: level || undefined }, cells));
    let deepest = 0;
    if (titles) {
      for (let l = 0; l < levels; l++) {
        const r = rows.length + 1;
        line(columns.map((c, i) => {
          if (c.under[l] === undefined || (i > 0 && columns[i - 1].under[l] === c.under[l])) return '';
          let j = i;
          while (columns[j + 1]?.under[l] === c.under[l]) j++;
          if (j > i) merges.push(`${letters(i)}${r}:${letters(j)}${r}`);
          return text(`${letters(i)}${r}`, head, c.under[l]);
        }));
      }
      line(columns.map((c, i) => text(`${letters(i)}${rows.length + 1}`, head, c.title)));
    }
    let level = 0;
    taken.lines.forEach((_, i) => {
      const g = taken.groups[i], r = rows.length + 1;
      if (g) level = Math.min(7, g.level); else if (i === 0) level = 0;
      const own = g ? level : Object.keys(taken.groups).length > 0 ? Math.min(7, above(taken, i) + 1) : 0;
      deepest = Math.max(deepest, own);
      line(columns.map((c, k) => {
        const at = `${letters(k)}${r}`, s = looks[k][g && !g.leaf ? 1 : 0], v = c.group ? null : taken.values[k][i];
        if (c.group) return text(at, bold, label(g));
        if (v === null || v === '') return '';
        if (typeof v === 'boolean') return el('c', { r: at, s: s || undefined, t: 'b' }, `<v>${Number(v)}</v>`);
        // days since the end of 1899
        if (typeof v === 'number') return Number.isFinite(v) ? el('c', { r: at, s: s || undefined }, `<v>${c.kind === 'date' ? v / 864e5 + 25569 : v}</v>`) : '';
        return text(at, s, String(v));
      }), own);
    });
    const n = rows.length, top = levels + 1;
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${el('worksheet', { xmlns: S }, [
      el('sheetPr', {}, el('outlinePr', { summaryBelow: 0 })),
      el('dimension', { ref: `A1:${letters(Math.max(0, columns.length - 1))}${Math.max(1, n)}` }),
      el('sheetViews', {}, el('sheetView', { workbookViewId: 0 }, titles && freeze ? el('pane', { ySplit: top, topLeftCell: `A${top + 1}`, activePane: 'bottomLeft', state: 'frozen' }) : '')),
      el('sheetFormatPr', { defaultRowHeight: 15, outlineLevelRow: deepest || undefined }),
      columns.length > 0 ? el('cols', {}, columns.map((c, i) => el('col', { min: i + 1, max: i + 1, width: Math.max(4, c.width / 7).toFixed(1), customWidth: 1 }))) : '',
      el('sheetData', {}, rows), merges.length > 0 ? el('mergeCells', { count: merges.length }, merges.map((ref) => el('mergeCell', { ref }))) : '',
    ])}`;
    book.sheets.push({ name: book.sheetName(sheet), xml, images: [], table: null, tableName: '' });
  }
  return book.file(book.sheets, { author: 'gridnext' });
}
/** The level of the group that a line is in. */
function above({ groups }: Taken, i: number): number { for (let k = i; k >= 0; k--) if (groups[k] && !groups[k].foot) return groups[k].level; return -1; }

export function download(name: string, what: Blob): void {
  const a = document.createElement('a'), url = URL.createObjectURL(what);
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
