/** Filters as somebody types them, and the form for one column. */
import type { Kind, Test } from './core';
import { make } from './layer';

const DAY = 864e5;
/** `2026-03-05`, `2026-03` or `2026`, as the first and the last millisecond of it. */
function span(text: string): [number, number] | null {
  const m = /^(\d{4})(?:-(\d\d?))?(?:-(\d\d?))?$/.exec(text);
  if (!m) { const t = Date.parse(text); return t === t && /\d/.test(text) ? [t, t] : null; }
  const [y, mo, d] = [Number(m[1]), Number(m[2] ?? 1) - 1, Number(m[3] ?? 1)];
  return [Date.UTC(y, mo, d), (m[3] ? Date.UTC(y, mo, d) + DAY : m[2] ? Date.UTC(y, mo + 1, 1) : Date.UTC(y + 1, 0, 1)) - 1];
}
/**
 * What somebody typed as a test, null when that is nothing, or undefined when it makes no sense.
 * `>5`, `<=10`, `5..10`, `=5`, `!5`, and for text `abc`, `=abc`, `!abc`, `abc*`, `*abc`. `empty` and `!empty` go for all, and `|` is or.
 */
export function readTest(text: string, kind: Kind): Test | null | undefined {
  text = text.trim();
  if (text === '') return null;
  if (text.includes('|')) { const any = text.split('|').map((t) => readTest(t, kind)); return any.some((t) => !t) ? undefined : { any: any as Test[] }; }
  if (/^=?\s*empty$/i.test(text)) return { blank: true };
  if (/^!=?\s*empty$/i.test(text)) return { blank: false };
  const m = /^(>=|<=|!=|>|<|=|!)?\s*(.*)$/s.exec(text)!, sign = m[1] ?? '', rest = m[2];
  if (rest === '') return undefined;
  if (kind === 'bool') { const on = /^(yes|true|1|✓)$/i.test(rest) ? true : /^(no|false|0)$/i.test(rest) ? false : null; return on === null ? undefined : { has: [sign.startsWith('!') ? !on : on] }; }
  if (kind === 'text') {
    if (sign === '=') return { has: [rest] };
    if (sign.startsWith('!')) return { not: rest.startsWith('=') ? { has: [rest.slice(1)] } : readTest(rest, kind)! };
    if (sign !== '') return { contains: text };
    return rest.length > 1 && rest.endsWith('*') ? { starts: rest.slice(0, -1) } : rest.length > 1 && rest.startsWith('*') ? { ends: rest.slice(1) } : { contains: rest };
  }
  const read = (t: string): [number, number] | null => { if (kind === 'date') return span(t.trim()); const n = Number(t.replace(/[,\s]/g, '')); return t.trim() !== '' && n === n ? [n, n] : null; };
  const two = /^(.*?)\.\.(.*)$/.exec(rest);
  if (two && sign === '') { const a = two[1].trim() === '' ? [-Infinity, 0] : read(two[1]), b = two[2].trim() === '' ? [0, Infinity] : read(two[2]); return !a || !b ? undefined : { ...(a[0] > -Infinity ? { min: a[0] } : {}), ...(b[1] < Infinity ? { max: b[1] } : {}) }; }
  const v = read(rest);
  if (v === null) return undefined;
  switch (sign) {
    case '>': return { over: v[1] };
    case '>=': return { min: v[0] };
    case '<': return { under: v[0] };
    case '<=': return { max: v[1] };
    case '!': case '!=': return { not: { min: v[0], max: v[1] } };
    default: return { min: v[0], max: v[1] };
  }
}
const day = (t: number) => new Date(t).toISOString().slice(0, 10);
/** A test as somebody would type it, or null when it cannot be. */
export function writeTest(test: Test | undefined, kind: Kind): string | null {
  if (!test) return '';
  const { min, max, over, under, has, contains, starts, ends, blank, not, any } = test, keys = Object.keys(test).sort().join(), v = (n: number) => (kind === 'date' ? day(n) : String(n));
  if (any) { const all = any.map((t) => writeTest(t, kind)); return keys === 'any' && all.every((t) => t) ? all.join(' | ') : null; }
  if (keys === 'blank') return blank ? 'empty' : '!empty';
  if (keys === 'not') { const t = writeTest(not, kind); return t === null ? null : `!${t}`; }
  if (keys === 'has' && has!.length === 1) return kind === 'bool' ? (has![0] ? 'yes' : 'no') : has![0] === null ? 'empty' : `=${has![0]}`;
  if (keys === 'contains') return contains!;
  if (keys === 'starts') return `${starts}*`;
  if (keys === 'ends') return `*${ends}`;
  if (keys === 'over') return `>${v(over!)}`;
  if (keys === 'under') return `<${v(under!)}`;
  if (keys === 'min') return `>=${v(min!)}`;
  if (keys === 'max') return `<=${v(max!)}`;
  if (keys === 'max,min') return v(min!) === v(max!) ? v(min!) : `${v(min!)}..${v(max!)}`;
  return null;
}
export const HINT: Record<Kind, string> = { number: '>5, 5..10, !3', date: '2026-03, >2026-01-31', text: 'part, =all, start*', bool: 'yes or no' };

/** The filter of one column: something typed, and a list of values to tick. `told` gets the new test, or null for none. */
export function filterForm(kind: Kind, test: Test | undefined, values: Promise<[any, number][] | null>, format: (v: any) => string, told: (test: Test | null) => void): HTMLElement {
  const form = make('gn-form'), input = document.createElement('input'), list = make('gn-list'), search = document.createElement('input'), clear = make('gn-button', 'button') as HTMLButtonElement;
  const typed = writeTest(test, kind), ticks = test?.has !== undefined && typed === null;
  input.placeholder = HINT[kind];
  input.setAttribute('aria-label', 'Condition');
  input.value = ticks ? '' : typed ?? '';
  let late = 0;
  input.addEventListener('input', () => {
    clearTimeout(late);
    late = window.setTimeout(() => { const t = readTest(input.value, kind); input.classList.toggle('gn-bad', t === undefined); if (t !== undefined) { told(t); if (t) draw(null); } }, 250);
  });
  search.placeholder = 'Search the values';
  search.setAttribute('aria-label', 'Search the values');
  clear.type = 'button';
  clear.textContent = 'Clear';
  clear.addEventListener('click', () => { input.value = ''; input.classList.remove('gn-bad'); chosen = null; told(null); draw(null); });
  form.append(input);
  let all: [any, number][] = [], chosen: Set<any> | null = test?.has ? new Set(test.has) : null;
  const HIGH = 24, inner = make('');
  const found = () => { const s = search.value.toLowerCase(); return s === '' ? all : all.filter(([v]) => (v === null ? '(empty)' : format(v)).toLowerCase().includes(s)); };
  const take = (some: Set<any>) => { chosen = some.size === all.length ? null : some; input.value = ''; told(chosen === null ? null : { has: [...chosen] }); draw(chosen); };
  function draw(now: Set<any> | null = chosen): void {
    chosen = now;
    const some = found(), top = Math.max(0, Math.floor(list.scrollTop / HIGH) - 2);
    inner.style.height = `${(some.length + 1) * HIGH}px`;
    inner.style.position = 'relative';
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.at;
    inner.replaceChildren(...[-1, ...some.keys()].slice(top, top + 12).map((i) => {
      const row = document.createElement('label'), box = document.createElement('input');
      row.style.cssText = `position:absolute;left:0;right:0;top:${(i + 1) * HIGH}px`;
      box.type = 'checkbox';
      box.dataset.at = String(i);
      const on = (v: any) => chosen === null || chosen.has(v);
      if (i < 0) {
        const n = some.reduce((m, [v]) => m + Number(on(v)), 0);
        box.checked = n === some.length;
        box.indeterminate = n > 0 && n < some.length;
        box.addEventListener('change', () => { const next = new Set(chosen ?? all.map(([v]) => v)); for (const [v] of some) if (box.checked) next.add(v); else next.delete(v); take(next); });
        row.append(box, search.value === '' ? '(all)' : '(all that were found)');
      } else {
        const [v, n] = some[i];
        box.checked = on(v);
        box.addEventListener('change', () => { const next = new Set(chosen ?? all.map(([x]) => x)); if (box.checked) next.add(v); else next.delete(v); take(next); });
        row.append(box, v === null ? '(empty)' : format(v), Object.assign(document.createElement('small'), { textContent: n.toLocaleString('en') }));
      }
      return row;
    }));
    if (focus !== undefined) inner.querySelector<HTMLElement>(`[data-at="${focus}"]`)?.focus({ preventScroll: true });
  }
  list.append(inner);
  list.addEventListener('scroll', () => draw());
  search.addEventListener('input', () => { list.scrollTop = 0; draw(); });
  void values.then((got) => { if (got === null) return; all = got; clear.before(search, list); draw(); }, () => {});
  form.append(clear);
  return form;
}
