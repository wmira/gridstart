/** What an .xlsx file says, as text to compare: without what only repeats a default, and with styles and texts where they are used. */

const DEFAULTS: Record<string, string> = {
  rightToLeft: '0', hidden: '0', bestFit: '0', collapsed: '0', horizontalDpi: '0', verticalDpi: '0', wrapText: '0', shrinkToFit: '0', indent: '0', textRotation: '0', readingOrder: '0', customWidth: '1', customHeight: '1',
  differentFirst: '0', differentOddEven: '0', showFirstColumn: '0', showLastColumn: '0', showColumnStripes: '0', totalsRowShown: '0', hiddenButton: '0', outlineLevel: '0', space: 'preserve', activePane: '*', orientation: 'portrait', dataCellStyle: '*', count: '*', horizontal: 'general', outlineLevelRow: '*', Ignorable: '*', spans: '*', objects: '*', scenarios: '*',
};

async function unzip(blob: Blob): Promise<Map<string, string>> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const v = new DataView(bytes.buffer);
  const files = new Map<string, string>();
  let e = bytes.length - 22;
  while (v.getUint32(e, true) !== 0x06054b50) e--;
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    const size = v.getUint32(p + 20, true);
    const n = v.getUint16(p + 28, true);
    const at = v.getUint32(p + 42, true);
    const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
    let data: Uint8Array = bytes.slice(from, from + size);
    if (v.getUint16(p + 10, true) === 8) data = new Uint8Array(await new Response(new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    const name = new TextDecoder().decode(bytes.slice(p + 46, p + 46 + n));
    if (!name.endsWith('/')) files.set(name, name.includes('/media/') ? `${data.length} bytes` : new TextDecoder().decode(data));
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return files;
}

const parse = (s: string): Element => {
  const d = new DOMParser().parseFromString(s, 'text/xml');
  const bad = d.querySelector('parsererror');
  if (bad) throw new Error(`not XML: ${bad.textContent!.slice(0, 200)}`);
  return d.documentElement;
};
const flat = (e: Element): string => {
  // a line of a border that is not drawn
  if (/^(left|right|top|bottom|diagonal)$/.test(e.localName) && (e.getAttribute('style') ?? 'none') === 'none') return '';
  if (e.localName === 'filterColumn' && e.getAttribute('hiddenButton') !== '1') return '';
  const value = (a: Attr) => (a.value === 'true' ? '1' : a.value === 'false' ? '0' : a.name === 'rgb' ? a.value.toUpperCase() : a.value);
  const attrs = [...e.attributes].filter((a) => !a.name.startsWith('xmlns') && a.name !== 'xr:uid' && DEFAULTS[a.localName] !== '*' && DEFAULTS[a.localName] !== value(a)).map((a) => ` ${a.localName}=${value(a)}`).sort().join('');
  const kids = [...e.children].map(flat).filter(Boolean);
  // AG Grid has them in another order than the standard
  if (e.localName === 'headerFooter') kids.sort();
  const text = e.children.length === 0 ? e.textContent : '';
  return attrs || kids.length > 0 || text || e.localName === 'autoFilter' ? `${e.localName}${attrs}${kids.length > 0 ? `(${kids.join(' ')})` : ''}${text ? `:${text}` : ''}` : '';
};

/** `more` also tells what is said about the book itself. */
export async function workbook(blob: Blob, more = false): Promise<string> {
  const files = await unzip(blob);
  // every part is XML, and has a type
  for (const [name, text] of files) if (/\.(xml|rels)$/.test(name)) parse(text);
  const styles = parse(files.get('xl/styles.xml')!);
  const kids = (name: string) => [...(styles.querySelector(`:scope > ${name}`)?.children ?? [])];
  const formats = new Map(kids('numFmts').map((e) => [e.getAttribute('numFmtId'), e.getAttribute('formatCode')]));
  const font = (e: Element) => [...e.children].map((c) => (c.localName === 'color' ? `color ${c.getAttribute('rgb')?.toUpperCase()}` : c.localName === 'scheme' || c.localName === 'charset' ? '' : `${c.localName} ${c.getAttribute('val') ?? ''}`)).filter(Boolean).sort().join(',').replace(/family 2,(?=.*Calibri)/, '');
  const fonts = kids('fonts').map(font);
  const fills = kids('fills').map(flat);
  const borders = kids('borders').map(flat);
  const looks = kids('cellXfs').map((x) => {
    const of = (list: string[], k: string) => list[Number(x.getAttribute(k) ?? 0)];
    const n = x.getAttribute('numFmtId') ?? '0';
    return [of(fonts, 'fontId') === fonts[0] ? '' : of(fonts, 'fontId'), Number(x.getAttribute('fillId') ?? 0) === 0 ? '' : of(fills, 'fillId'), of(borders, 'borderId') === borders[0] ? '' : of(borders, 'borderId'),
      n === '0' ? '' : formats.get(n) ?? n, x.getAttribute('quotePrefix') === '1' ? 'quoted' : '', ...[...x.children].map(flat)].filter(Boolean).join('; ');
  });
  const clean = (s: string) => s.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  const texts = [...parse(files.get('xl/sharedStrings.xml')!).children].map((e) => clean([...e.querySelectorAll('t')].map((t) => t.textContent).join('')));
  const out = [`default font ${fonts[0]}`];
  const book = parse(files.get('xl/workbook.xml')!);
  if (more) out.push([...book.querySelectorAll('sheet')].map((e) => e.getAttribute('name')).join('|'), `active ${book.querySelector('workbookView')?.getAttribute('activeTab') ?? 0}`,
    ...(files.has('docProps/custom.xml') ? [flat(parse(files.get('docProps/custom.xml')!))] : []), blob.type);
  for (let i = 1; files.has(`xl/worksheets/sheet${i}.xml`); i++) {
    // every column is there, in order, and AG Grid leaves out where the empty ones are
    const place = (s: string) => s.replace(/ (min|max)=\d+/g, '');
    const d = parse(files.get(`xl/worksheets/sheet${i}.xml`)!);
    out.push(`sheet ${i}`);
    for (const e of d.children) {
      if (e.localName === 'cols' && !e.querySelector('col:not([customWidth="0"])')) continue;
      if (e.localName === 'cols') out.push(`cols ${[...e.children].filter((c) => c.getAttribute('customWidth') !== '0').map((c) => place(flat(c))).join(' | ')}`);
      // where there is nothing in them nobody sees that they are one
      else if (e.localName === 'mergeCells') out.push(`merged ${[...e.children].map((c) => c.getAttribute('ref')!).filter((ref) => d.querySelector(`c[r="${ref.split(':')[0]}"] > v, c[r="${ref.split(':')[0]}"] > f`)).sort().join(' ')}`);
      else if (e.localName === 'sheetData') for (const r of e.children) {
        const { r: at, ht, outlineLevel, hidden, collapsed } = Object.fromEntries([...r.attributes].map((a) => [a.name, a.value]));
        const cells = [...r.children].map((c) => {
          const t = c.getAttribute('t') ?? 'n';
          const v = c.querySelector('v')?.textContent ?? c.querySelector('t')?.textContent;
          const f = c.querySelector('f');
          const look = looks[Number(c.getAttribute('s') ?? 0)];
          // it calls anything a boolean or an error
          if (t === 'b' && !/^(0|1|true|false)$/.test(v ?? '') || t === 'e' && !/^#/.test(v ?? '')) return `${c.getAttribute('r')} ${JSON.stringify(v)}${look ? ` {${look}}` : ''}`;
          const what = f ? `f=${f.textContent}` : v == null ? '' : t === 's' || t === 'inlineStr' ? JSON.stringify(t === 's' ? texts[Number(v)] : clean(v)) : `${t}=${t === 'b' ? Number(v === 'true' || v === '1') : v}`;
          return what || look ? `${c.getAttribute('r')} ${what}${look ? ` {${look}}` : ''}` : '';
        }).filter(Boolean);
        out.push(`${at}${ht ? ` h${ht}` : ''}${Number(outlineLevel ?? 0) > 0 ? ` L${outlineLevel}` : ''}${hidden === '1' ? ' hidden' : ''}${collapsed === '1' ? ' collapsed' : ''}: ${cells.join(' | ')}`);
      } else { const s = flat(e); if (s) out.push(s); }
    }
  }
  for (const [name, text] of files) if (/tables\/|drawings\/drawing/.test(name)) out.push(flat(parse(text)));
  // ours does not bear the name of another product
  return out.join('\n').replace(/\bag-grid\b/g, 'grid').replace(/\bAG_GRID_TABLE\b/g, 'GRID_TABLE');
}
