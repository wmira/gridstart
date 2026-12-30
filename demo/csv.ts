/** Text with separated values as rows of texts. Knows quotes, and finds out whether commas, semicolons, tabs or bars separate. */
export function parse(text: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const first = text.slice(0, (text.indexOf('\n') + 1 || text.length + 1) - 1).replace(/"[^"]*"/g, '');
  const by = [',', ';', '\t', '|'].map((c) => ({ c, n: first.split(c).length })).sort((a, b) => b.n - a.n)[0].c;
  const rows: string[][] = [];
  let row: string[] = [], at = 0;
  while (at < text.length) {
    let value: string;
    if (text[at] === '"') {
      let end = at + 1;
      for (;;) { end = text.indexOf('"', end); if (end < 0) { end = text.length; break; } if (text[end + 1] !== '"') break; end += 2; }
      value = text.slice(at + 1, end).replaceAll('""', '"');
      at = end + 1;
      while (at < text.length && text[at] !== by && text[at] !== '\n') at++;
    } else {
      let end = at;
      while (end < text.length && text[end] !== by && text[end] !== '\n') end++;
      value = text.slice(at, end);
      if (value.endsWith('\r')) value = value.slice(0, -1);
      at = end;
    }
    row.push(value);
    if (text[at] === by) { at++; if (at < text.length) continue; row.push(''); }
    else at++;
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = [];
  }
  return rows;
}

export type Kind = 'number' | 'dateString' | 'boolean' | 'text';
const NUMBER = /^-?(\d+|\d{1,3}(,\d{3})+)?(\.\d+)?(e[+-]?\d+)?$/i;
/** What all values of a column are, going by the first thousand. Numbers with zeros in front are codes, not numbers. */
export function kindOf(rows: string[][], c: number): Kind {
  const some = rows.slice(0, 1000).map((r) => (r[c] ?? '').trim()).filter(Boolean);
  if (some.length === 0) return 'text';
  if (some.every((v) => NUMBER.test(v) && !/^-?0\d/.test(v))) return 'number';
  if (some.every((v) => /^\d{4}-\d\d-\d\d$/.test(v))) return 'dateString';
  if (some.every((v) => /^(true|false)$/i.test(v))) return 'boolean';
  return 'text';
}
export function valueOf(text: string | undefined, kind: Kind): string | number | boolean | null {
  const v = (text ?? '').trim();
  if (v === '') return null;
  if (kind === 'number') { const n = Number(v.replaceAll(',', '')); return Number.isNaN(n) ? null : n; }
  return kind === 'boolean' ? v.toLowerCase() === 'true' : kind === 'dateString' ? v : text!;
}
