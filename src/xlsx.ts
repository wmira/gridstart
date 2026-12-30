import type { ExcelBorder, ExcelCustomMetadata, ExcelFont, ExcelImage, ExcelStyle } from './types';

// Workbooks as in ECMA-376, the standard for .xlsx files: XML in a ZIP.

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const TYPE = 'application/vnd.openxmlformats-officedocument';
export const XLSX = `${TYPE}.spreadsheetml.sheet`;

const SIGNS: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
/** Text as it goes into XML. What XML cannot hold is written the way the standard has for it. */
export const esc = (s: string): string => s
  .replace(/_x[0-9a-fA-F]{4}_/g, (m) => `_x005F${m}`)
  .replace(/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, (c) => `_x${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}_`)
  .replace(/[&<>"]/g, (c) => SIGNS[c]);
type Attrs = Record<string, string | number | boolean | null | undefined>;
/** An element. What is null or undefined is left out, and true and false are 1 and 0. */
export function el(name: string, attrs: Attrs = {}, inside: string | string[] = ''): string {
  let s = `<${name}`;
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) s += ` ${k}="${typeof v === 'boolean' ? Number(v) : typeof v === 'number' ? v : esc(v).replace(/\r?\n/g, '&#10;')}"`;
  const body = typeof inside === 'string' ? inside : inside.join('');
  return body === '' ? `${s}/>` : `${s}>${body}</${name}>`;
}

/** The letters of a column, counted from 0. */
export function letters(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

// ── styles ───────────────────────────────────────────────────────────────────────────────────────

const PATTERNS: Record<string, string> = {
  None: 'none', Solid: 'solid', Gray75: 'darkGray', Gray50: 'mediumGray', Gray25: 'lightGray', Gray125: 'gray125', Gray0625: 'gray0625',
  HorzStripe: 'darkHorizontal', VertStripe: 'darkVertical', ReverseDiagStripe: 'darkDown', DiagStripe: 'darkUp', DiagCross: 'darkGrid', ThickDiagCross: 'darkTrellis',
  ThinHorzStripe: 'lightHorizontal', ThinVertStripe: 'lightVertical', ThinReverseDiagStripe: 'lightDown', ThinDiagStripe: 'lightUp', ThinHorzCross: 'lightGrid', ThinDiagCross: 'lightTrellis',
};
/** The formats every program knows by number. */
const FORMATS: Record<string, number> = {
  'General': 0, '0': 1, '0.00': 2, '#,##0': 3, '#,##0.00': 4, '0%': 9, '0.00%': 10, '0.00E+00': 11, '# ?/?': 12, '# ??/??': 13,
  'mm-dd-yy': 14, 'd-mmm-yy': 15, 'd-mmm': 16, 'mmm-yy': 17, 'h:mm AM/PM': 18, 'h:mm:ss AM/PM': 19, 'h:mm': 20, 'h:mm:ss': 21, 'm/d/yy h:mm': 22,
  '#,##0 ;(#,##0)': 37, '#,##0 ;[Red](#,##0)': 38, '#,##0.00;(#,##0.00)': 39, '#,##0.00;[Red](#,##0.00)': 40, 'mm:ss': 45, '[h]:mm:ss': 46, 'mmss.0': 47, '##0.0E+0': 48, '@': 49,
};
const FAMILIES: Record<string, number> = { Automatic: 0, Roman: 1, Swiss: 2, Modern: 3, Script: 4, Decorative: 5 };
const LINES: Record<string, [thin: string, medium: string]> = {
  Continuous: ['thin', 'medium'], Dash: ['dashed', 'mediumDashed'], Dot: ['dotted', 'dotted'], DashDot: ['dashDot', 'mediumDashDot'], DashDotDot: ['dashDotDot', 'mediumDashDotDot'],
  SlantDashDot: ['slantDashDot', 'slantDashDot'], Double: ['double', 'double'],
};

let brush: CanvasRenderingContext2D | null | undefined;
/** Any colour CSS knows as the standard wants it. */
export function colour(c: string): string {
  let hex = c.trim();
  if (!/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) {
    brush ??= document.createElement('canvas').getContext('2d');
    if (brush) { brush.fillStyle = '#000000'; brush.fillStyle = hex; hex = brush.fillStyle; }
    // one that lets something through is told in numbers
    const parts = hex.match(/[\d.]+/g);
    if (hex.startsWith('rgb') && parts) hex = parts.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('');
  }
  hex = hex.replace('#', '');
  return `FF${(hex.length === 3 ? hex.replace(/./g, '$&$&') : hex).toUpperCase()}`;
}

function lineOf(b: ExcelBorder): string | null {
  const kind = b.lineStyle ?? 'Continuous';
  if (kind === 'None') return null;
  const { weight = 1 } = b;
  if (kind === 'Continuous' && (weight === 0 || weight === 3)) return weight === 0 ? 'hair' : 'thick';
  return LINES[kind]?.[weight === 2 ? 1 : 0] ?? 'thin';
}

/** Parts that many cells share, each of them once. */
class Shared {
  readonly list: string[];
  private at = new Map<string, number>();
  constructor(...first: string[]) { this.list = first; first.forEach((s, i) => this.at.set(s, i)); }
  add(s: string): number {
    let i = this.at.get(s);
    if (i === undefined) this.at.set(s, i = this.list.push(s) - 1);
    return i;
  }
}

export interface Drawn { image: ExcelImage; row: number; column: number }
/** A sheet and what it needs of the book. */
export interface Sheet { name: string; xml: string; images: Drawn[]; table: ((id: number, name: string) => string) | null; tableName: string }

/** Sheets with the styles, texts and pictures they share. */
export class Book {
  readonly sheets: Sheet[] = [];
  /** It went into a file, so the next sheet begins another one. */
  done = false;
  private fonts = new Shared();
  private fills = new Shared(el('fill', {}, el('patternFill', { patternType: 'none' })), el('fill', {}, el('patternFill', { patternType: 'gray125' })));
  private borders = new Shared(el('border', {}, '<left/><right/><top/><bottom/><diagonal/>'));
  private formats = new Shared();
  private looks = new Shared(el('xf', { numFmtId: 0, fontId: 0, fillId: 0, borderId: 0, xfId: 0 }));
  private texts = new Map<string, number>();
  private uses = 0;

  constructor(private styles: ExcelStyle[] = []) { this.fonts.add('plain'); }

  /** The styles of the grid that a sheet comes from. */
  using(styles: ExcelStyle[]): void { this.styles = styles; }

  text(s: string): number {
    this.uses++;
    let i = this.texts.get(s);
    if (i === undefined) this.texts.set(s, i = this.texts.size);
    return i;
  }

  /** What these styles make together, the later ones over the earlier. */
  merged(ids: string[]): ExcelStyle | null {
    let out: any = null;
    for (const id of ids) for (const s of this.styles) {
      if (s.id !== id) continue;
      out ??= {};
      for (const [k, v] of Object.entries(s)) out[k] = v !== null && typeof v === 'object' ? { ...out[k], ...v } : v;
    }
    return out;
  }

  /** The number of a style. */
  look(s: ExcelStyle): number {
    const { alignment: a, borders: b, font: f, interior, numberFormat, protection: p } = s;
    const n = numberFormat?.format;
    const fontId = f && Object.keys(f).length > 0 ? this.fonts.add(JSON.stringify(f)) : 0;
    const fillId = interior ? this.fills.add(el('fill', {}, el('patternFill', { patternType: PATTERNS[interior.pattern] ?? 'solid' }, [
      interior.color ? el('fgColor', { rgb: colour(interior.color) }) : '', interior.patternColor ? el('bgColor', { rgb: colour(interior.patternColor) }) : '',
    ]))) : 0;
    const side = (name: string, line?: ExcelBorder) => { const style = line ? lineOf(line) : null; return style === null ? `<${name}/>` : el(name, { style }, el('color', { rgb: colour(line!.color ?? '#000000') })); };
    const borderId = b ? this.borders.add(el('border', {}, [side('left', b.borderLeft), side('right', b.borderRight), side('top', b.borderTop), side('bottom', b.borderBottom), '<diagonal/>'])) : 0;
    const numFmtId = !n ? 0 : FORMATS[n] ?? 164 + this.formats.add(n);
    const lower = (v?: string) => (!v || v === 'Automatic' ? undefined : v[0].toLowerCase() + v.slice(1));
    const align = a && el('alignment', {
      horizontal: a.horizontal === 'CenterAcrossSelection' ? 'centerContinuous' : a.horizontal === 'JustifyDistributed' ? 'distributed' : lower(a.horizontal),
      vertical: a.vertical === 'JustifyDistributed' ? 'distributed' : lower(a.vertical),
      // those that lean the other way go on from 90
      textRotation: !a.rotate ? undefined : a.rotate < 0 ? 90 - a.rotate : a.rotate,
      wrapText: a.wrapText, indent: a.indent, justifyLastLine: a.horizontal === 'JustifyDistributed' || a.vertical === 'JustifyDistributed' || undefined, shrinkToFit: a.shrinkToFit,
      readingOrder: a.readingOrder && { Context: 0, LeftToRight: 1, RightToLeft: 2 }[a.readingOrder],
    });
    const lock = p && el('protection', { locked: p.protected, hidden: p.hideFormula });
    return this.looks.add(el('xf', {
      numFmtId, fontId, fillId, borderId, xfId: 0, applyNumberFormat: numFmtId > 0 || undefined, applyFont: fontId > 0 || undefined, applyFill: fillId > 0 || undefined,
      applyBorder: borderId > 0 || undefined, applyAlignment: align ? true : undefined, applyProtection: lock ? true : undefined,
    }, [align ?? '', lock ?? '']));
  }

  private fontXml(key: string, size: number): string {
    const f: ExcelFont = key === 'plain' ? {} : JSON.parse(key);
    const on = (name: string, yes?: boolean) => (yes ? `<${name}/>` : '');
    return el('font', {}, [
      on('b', f.bold), on('i', f.italic), on('strike', f.strikeThrough), on('outline', f.outline), on('shadow', f.shadow),
      f.underline ? el('u', { val: f.underline.toLowerCase() }) : '', f.verticalAlign ? el('vertAlign', { val: f.verticalAlign.toLowerCase() }) : '',
      el('sz', { val: f.size ?? size }), el('color', { rgb: colour(f.color ?? '#000000') }), el('name', { val: f.fontName ?? 'Calibri' }),
      f.family || !f.fontName ? el('family', { val: FAMILIES[f.family ?? 'Swiss'] ?? 0 }) : '',
    ]);
  }

  private stylesXml(size: number): string {
    const all = (name: string, list: string[]) => el(name, { count: list.length }, list);
    return HEAD + el('styleSheet', { xmlns: MAIN }, [
      this.formats.list.length > 0 ? all('numFmts', this.formats.list.map((formatCode, i) => el('numFmt', { numFmtId: 164 + i, formatCode }))) : '',
      all('fonts', this.fonts.list.map((f) => this.fontXml(f, size))), all('fills', this.fills.list), all('borders', this.borders.list),
      all('cellStyleXfs', [el('xf', { numFmtId: 0, fontId: 0, fillId: 0, borderId: 0 })]), all('cellXfs', this.looks.list),
      all('cellStyles', [el('cellStyle', { name: 'Normal', xfId: 0, builtinId: 0 })]),
    ]);
  }

  /** A name that no other sheet has, no longer than programs take and without the signs they do not. */
  sheetName(wanted: string): string {
    const base = wanted.replace(/[\\/?*[\]:]/g, '_').replace(/^'|'$/g, '_').slice(0, 31) || `Sheet${this.sheets.length + 1}`;
    const taken = new Set(this.sheets.map((s) => s.name.toLowerCase()));
    let name = base;
    for (let i = 1; taken.has(name.toLowerCase()); i++) name = `${base.slice(0, 30 - String(i).length)}_${i}`;
    return name;
  }

  /** The file with these sheets of the book. */
  file(sheets: Sheet[], { active = 0, author, size = 11, meta, mimeType = XLSX }: { active?: number; author?: string; size?: number; meta?: ExcelCustomMetadata; mimeType?: string }): Blob {
    this.done = true;
    const files: [string, string | Uint8Array][] = [];
    const overrides: string[] = [];
    const defaults = new Map([['rels', 'application/vnd.openxmlformats-package.relationships+xml'], ['xml', 'application/xml']]);
    const part = (name: string, type: string, text: string) => { files.push([name, text]); overrides.push(el('Override', { PartName: `/${name}`, ContentType: type })); };
    const links = (name: string, list: [type: string, target: string][]) => files.push([name, HEAD + el('Relationships', { xmlns: `${PACKAGE}/relationships` }, list.map(([Type, Target], i) => el('Relationship', { Id: `rId${i + 1}`, Type: Type.includes(':') ? Type : `${REL}/${Type}`, Target })))]);
    const media = new Map<string, string>();
    const tables = new Set<string>();
    let drawings = 0;

    const others: [string, string][] = [];
    links('_rels/.rels', [['officeDocument', 'xl/workbook.xml'], [`${PACKAGE}/relationships/metadata/core-properties`, 'docProps/core.xml'], ...(meta ? [['custom-properties', 'docProps/custom.xml'] as [string, string]] : [])]);
    part('xl/workbook.xml', `${TYPE}.spreadsheetml.sheet.main+xml`, HEAD + el('workbook', { xmlns: MAIN, 'xmlns:r': REL }, [
      el('bookViews', {}, el('workbookView', { activeTab: Math.max(0, Math.min(active, sheets.length - 1)) })),
      el('sheets', {}, sheets.map((s, i) => el('sheet', { name: s.name, sheetId: i + 1, 'r:id': `rId${i + 1}` }))),
    ]));
    sheets.forEach((s, i) => {
      part(`xl/worksheets/sheet${i + 1}.xml`, `${TYPE}.spreadsheetml.worksheet+xml`, s.xml);
      others.push(['worksheet', `worksheets/sheet${i + 1}.xml`]);
      const own: [string, string][] = [];
      if (s.images.length > 0) {
        const id = ++drawings;
        const used: string[] = [];
        part(`xl/drawings/drawing${id}.xml`, `${TYPE}.drawing+xml`, drawing(s.images, (image) => {
          const kind = image.imageType === 'jpg' ? 'jpeg' : image.imageType;
          const data = image.base64.slice(image.base64.indexOf(',') + 1);
          let name = media.get(data);
          if (name === undefined) {
            media.set(data, name = `image${media.size + 1}.${kind}`);
            files.push([`xl/media/${name}`, Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]);
            defaults.set(kind, `image/${kind}`);
          }
          if (!used.includes(name)) used.push(name);
          return used.indexOf(name) + 1;
        }));
        links(`xl/drawings/_rels/drawing${id}.xml.rels`, used.map((n) => ['image', `../media/${n}`]));
        own.push(['drawing', `../drawings/drawing${id}.xml`]);
      }
      if (s.table !== null) {
        let name = s.tableName;
        for (let k = 1; tables.has(name.toLowerCase()); k++) name = `${s.tableName}_${k}`;
        tables.add(name.toLowerCase());
        part(`xl/tables/table${tables.size}.xml`, `${TYPE}.spreadsheetml.table+xml`, s.table(tables.size, name));
        own.push(['table', `../tables/table${tables.size}.xml`]);
      }
      if (own.length > 0) links(`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, own);
    });
    part('xl/styles.xml', `${TYPE}.spreadsheetml.styles+xml`, this.stylesXml(size));
    part('xl/sharedStrings.xml', `${TYPE}.spreadsheetml.sharedStrings+xml`, HEAD + el('sst', { xmlns: MAIN, count: this.uses, uniqueCount: this.texts.size }, [...this.texts.keys()].map((s) => el('si', {}, `<t xml:space="preserve">${esc(s)}</t>`))));
    links('xl/_rels/workbook.xml.rels', [...others, ['styles', 'styles.xml'], ['sharedStrings', 'sharedStrings.xml']]);
    const now = new Date().toISOString();
    part('docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml', HEAD + el('cp:coreProperties', {
      'xmlns:cp': `${PACKAGE}/metadata/core-properties`, 'xmlns:dc': 'http://purl.org/dc/elements/1.1/', 'xmlns:dcterms': 'http://purl.org/dc/terms/', 'xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance',
    }, [el('dc:creator', {}, esc(author ?? 'gridstart')), el('dc:title', {}, 'Workbook'), ...['created', 'modified'].map((k) => el(`dcterms:${k}`, { 'xsi:type': 'dcterms:W3CDTF' }, now))]));
    if (meta) part('docProps/custom.xml', `${TYPE}.custom-properties+xml`, HEAD + el('Properties', {
      xmlns: 'http://schemas.openxmlformats.org/officeDocument/2006/custom-properties', 'xmlns:vt': 'http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes',
    }, Object.entries(meta).map(([name, v], i) => el('property', { fmtid: '{D5CDD505-2E9C-101B-9397-08002B2CF9AE}', pid: i + 2, name }, el('vt:lpwstr', {}, esc(String(v)))))));
    files.unshift(['[Content_Types].xml', HEAD + el('Types', { xmlns: `${PACKAGE}/content-types` }, [...[...defaults].map(([Extension, ContentType]) => el('Default', { Extension, ContentType })), ...overrides])]);
    return new Blob(zip(files), { type: mimeType });
  }
}

/** Points on a screen in the unit of drawings. */
const EMU = 9525;

function drawing(images: Drawn[], idOf: (image: ExcelImage) => number): string {
  const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const at = (name: string, col: number, row: number, x = 0, y = 0) => el(`xdr:${name}`, {}, `<xdr:col>${col}</xdr:col><xdr:colOff>${Math.round(x * EMU)}</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>${Math.round(y * EMU)}</xdr:rowOff>`);
  return HEAD + el('xdr:wsDr', { 'xmlns:xdr': 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing', 'xmlns:a': A, 'xmlns:r': REL }, images.map(({ image, row, column }, i) => {
    const { position: p = {}, width, height, recolor } = image;
    const sized = !image.fitCell && width !== undefined && height !== undefined;
    const ext = { cx: Math.round((sized ? width : 0) * EMU), cy: Math.round((sized ? height : 0) * EMU) };
    const from = at('from', column, row, image.fitCell ? 0 : p.offsetX, image.fitCell ? 0 : p.offsetY);
    const tint = recolor === 'Grayscale' ? '<a:grayscl/>'
      : recolor === 'Sepia' ? '<a:duotone><a:prstClr val="black"/><a:srgbClr val="D9C3A5"><a:tint val="50000"/><a:satMod val="180000"/></a:srgbClr></a:duotone>'
        : recolor === 'Washout' ? '<a:lum bright="70000" contrast="-70000"/>' : '';
    const pic = el('xdr:pic', {}, [
      el('xdr:nvPicPr', {}, [el('xdr:cNvPr', { id: i + 1, name: image.id, descr: image.altText }), '<xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr>']),
      el('xdr:blipFill', {}, [el('a:blip', { 'r:embed': `rId${idOf(image)}` }, [image.transparency ? el('a:alphaModFix', { amt: Math.round((100 - Math.min(Math.max(image.transparency, 0), 100)) * 1000) }) : '', tint]), '<a:stretch><a:fillRect/></a:stretch>']),
      el('xdr:spPr', {}, [el('a:xfrm', { rot: image.rotation ? Math.round(image.rotation * 60000) : undefined }, [el('a:off', { x: 0, y: 0 }), el('a:ext', ext)]), '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>']),
    ]);
    return sized ? el('xdr:oneCellAnchor', {}, [from, el('xdr:ext', ext), pic, '<xdr:clientData/>'])
      : el('xdr:twoCellAnchor', {}, [from, at('to', column + (image.fitCell ? 1 : p.colSpan ?? 1), row + (image.fitCell ? 1 : p.rowSpan ?? 1)), pic, '<xdr:clientData/>']);
  }));
}

// ── the file ─────────────────────────────────────────────────────────────────────────────────────

let crcs: Uint32Array | null = null;
function crc(b: Uint8Array): number {
  crcs ??= Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = crcs[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A ZIP file with everything as it is: packing it smaller takes the browser a promise, and this answers at once. */
function zip(files: [string, string | Uint8Array][]): BlobPart[] {
  const text = new TextEncoder();
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const out: BlobPart[] = [];
  const list: BlobPart[] = [];
  let at = 0;
  let listed = 0;
  for (const [name, content] of files) {
    const n = text.encode(name);
    const data = typeof content === 'string' ? text.encode(content) : content;
    // version, flags (names are UTF-8), no packing, time, date, checksum, both sizes, length of the name, nothing more
    const facts = new DataView(new ArrayBuffer(26));
    facts.setUint16(0, 20, true); facts.setUint16(2, 0x800, true); facts.setUint16(6, time, true); facts.setUint16(8, date, true);
    facts.setUint32(10, crc(data), true); facts.setUint32(14, data.length, true); facts.setUint32(18, data.length, true); facts.setUint16(22, n.length, true);
    out.push(new Uint8Array([0x50, 0x4b, 3, 4]), facts, n as BlobPart, data as BlobPart);
    const where = new DataView(new ArrayBuffer(14));
    where.setUint32(10, at, true);
    list.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), facts, where, n as BlobPart);
    at += 30 + n.length + data.length;
    listed += 46 + n.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, listed, true); end.setUint32(16, at, true);
  return [...out, ...list, end];
}
