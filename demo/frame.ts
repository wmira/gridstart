/** Runs pasted grid options and tells the page around the frame how that went. */
import * as gridstart from '../src/index';
import type { Report } from './examples/options';

const host = document.getElementById('myGrid')!;
const report: Report = { rows: 0, columns: 0, madeUp: false, said: [], error: null };
let api: gridstart.GridApi | null = null;
let due = 0;
/** Things may come up later too, such as when an editor opens. */
function tell(): void {
  clearTimeout(due);
  due = window.setTimeout(() => {
    if (api !== null) { report.rows = api.getDisplayedRowCount(); report.columns = api.getColumns()?.length ?? 0; }
    parent.postMessage(report, '*');
  }, 60);
}
for (const kind of ['warn', 'error'] as const) {
  const real = console[kind].bind(console);
  console[kind] = (...words: unknown[]) => { real(...words); const s = words.map(String).join(' ').replace(/^gridstart: /, ''); if (!report.said.includes(s)) report.said.push(s); tell(); };
}
const fail = (e: unknown) => { report.error ??= e instanceof Error ? `${e.name}: ${e.message}` : String(e); tell(); };
// browsers say this one when a size changes twice within a frame; nothing is wrong then
addEventListener('error', (e) => { if (!/^ResizeObserver loop/.test(e.message)) fail(e.error ?? e.message); });
addEventListener('unhandledrejection', (e) => fail(e.reason));

// ── rows for options without any ─────────────────────────────────────────────────────────────

const NAMES = ['Amara', 'Ines', 'Jonas', 'Mei', 'Noor', 'Pavel', 'Rosa', 'Tomas'], WORDS = ['Birch', 'Cedar', 'Hazel', 'Maple', 'Rowan'];
function valueFor(field: string, kind: unknown, i: number): unknown {
  const n = ((Math.imul(i + field.length * 31, 2654435761) >>> 0) % 1000) + 1;
  if (kind === 'boolean' || /^(is|has)[A-Z]|active|enabled/.test(field)) return n % 2 === 0;
  if (kind === 'number' || /price|amount|cost|total|salary|revenue|value|count|qty|quantity|size|score|gold|silver|bronze|percent|rate|profit|volume/i.test(field)) return n * 10;
  if (/^age$/i.test(field)) return 20 + n % 45;
  if (/year/i.test(field)) return 2018 + n % 9;
  if (/date|start|end|time|created|updated/i.test(field)) { const d = new Date(Date.UTC(2026, n % 12, 1 + n % 28)); return kind === 'date' ? d : d.toISOString().slice(0, 10); }
  if (/^id$/i.test(field)) return i + 1;
  if (/name|owner|user|person|athlete/i.test(field)) return NAMES[n % 8];
  return WORDS[n % 5];
}
function rowsFor(defs: any[]): any[] {
  const leaves: any[] = [];
  (function walk(xs: any[]) { for (const x of xs) if (x?.children) walk(x.children); else if (typeof x?.field === 'string') leaves.push(x); })(defs);
  return Array.from({ length: 60 }, (_, i) => {
    const row: any = {};
    for (const { field, cellDataType } of leaves) {
      const way = field.split('.');
      let at = row;
      for (const k of way.slice(0, -1)) at = at[k] ??= {};
      at[way.at(-1)] = valueFor(way.at(-1), cellDataType, i);
    }
    return row;
  });
}

// ── running it ───────────────────────────────────────────────────────────────────────────────

function createGrid(_host: unknown, options: any, params?: any): gridstart.GridApi {
  if (options === null || typeof options !== 'object') throw new Error('createGrid needs grid options');
  api?.destroy();
  host.replaceChildren();
  if (options.rowData === undefined && !options.serverSideDatasource && options.rowModelType !== 'serverSide' && Array.isArray(options.columnDefs)) { report.madeUp = true; options.rowData = rowsFor(options.columnDefs); }
  api = gridstart.createGrid(host, options, params);
  tell();
  return api;
}
/** Anything AG Grid exports: ours if there is one, and a stand-in for its modules and themes. */
const exported = (name: string): unknown => {
  if (name === 'createGrid') return createGrid;
  if (name in gridstart) return (gridstart as any)[name];
  if (/Module$/.test(name)) return {};
  if (/^(theme|colorScheme|iconSet)/.test(name)) { const theme: any = new Proxy({}, { get: () => () => theme }); return theme; }
  throw new Error(`${name} is imported, and there is nothing by that name here. Only grid options can be tried, without components or files of your own.`);
};

/** Takes the types out that examples in TypeScript tend to have. It knows no TypeScript, so it is for code that does not run as it is. */
function withoutTypes(code: string): string {
  const TYPE = String.raw`[\w$.]+(?:<[^=;(){}]*>)?(?:\[\])*(?:\s*\|\s*[\w$.]+(?:<[^=;(){}]*>)?(?:\[\])*)*`;
  const inParams = new RegExp(String.raw`([\w$]+)\??\s*:\s*${TYPE}(?=\s*(?:,|=|$))`, 'g');
  return code
    .replace(/^[ \t]*(?:export\s+)?(?:declare\s+)?interface\s+[^{]+\{[^{}]*\}/gm, '')
    .replace(/^[ \t]*(?:export\s+)?type\s+[\w$<>]+\s*=[^;]*;/gm, '')
    .replace(new RegExp(String.raw`\b((?:const|let|var)\s+[\w$]+)!?\s*:\s*${TYPE}(?=\s*[=;\n])`, 'g'), '$1')
    .replace(new RegExp(String.raw`\(([^(){}]*)\)(?:\s*:\s*${TYPE})?(?=\s*(?:=>|\{))`, 'g'), (_all, params: string) => `(${params.replace(inParams, '$1')})`)
    .replace(new RegExp(String.raw`\s+(?:as|satisfies)\s+${TYPE}`, 'g'), '')
    .replace(/([\w$)\]])!(?=\s*[.,;)\[+\-*/?:}&|])/g, '$1')
    .replace(/\b(class\s+[\w$]+(?:\s+extends\s+[\w$.]+)?)(?:<[^{]*>)?\s+implements\s+[^{]+\{/g, '$1 {')
    .replace(/([{;}\n]\s*)(?:(?:private|public|protected|readonly)\s+)+/g, '$1')
    .replace(new RegExp(String.raw`([{;}\n]\s*[\w$]+)[!?]?\s*:\s*${TYPE}(?=\s*[=;])`, 'g'), '$1')
    .replace(/\b(createGrid|querySelector|getElementById)<[^()]*>\(/g, '$1(');
}

function run(code: string): void {
  const named: [string, unknown][] = [];
  // imports become plain variables
  code = code
    .replace(/^[ \t]*import\s+type\b[^;'"]*['"][^'"]+['"];?/gm, '')
    .replace(/^[ \t]*import\s+(?:([^'"]+?)\s+from\s+)?['"]([^'"]+)['"];?/gm, (_all, what: string | undefined) => {
      for (const [, name, , as] of (what?.match(/\{([\s\S]*)\}/)?.[1] ?? '').matchAll(/(?:^|,)\s*(?!type\s)([\w$]+)(\s+as\s+([\w$]+))?/g)) if (!/^[A-Z]\w*(Options|Def|Params|Event|Api)$/.test(name)) named.push([as ?? name, exported(name)]);
      const all = what?.match(/\*\s+as\s+([\w$]+)/)?.[1];
      if (all) named.push([all, agGrid]);
      return '';
    })
    .replace(/^[ \t]*export\s+(default\s+)?/gm, '')
    .trim();
  const has = new Set(named.map(([n]) => n));
  for (const [n, v] of [['agGrid', agGrid], ['createGrid', createGrid]] as [string, unknown][]) if (!has.has(n)) named.push([n, v]);
  const plain = /^[({]/.test(code) && !/^\(\s*(async\s*)?(function|\()/.test(code);
  const body = (code: string) => plain ? `return (${code.replace(/;$/, '')}\n)` : `${code}\n;return typeof gridOptions !== 'undefined' ? gridOptions : typeof options !== 'undefined' ? options : typeof columnDefs !== 'undefined' ? { columnDefs, rowData: typeof rowData !== 'undefined' ? rowData : undefined } : undefined;`;
  const names = named.map(([n]) => n);
  let made: Function;
  try { made = new Function(...names, body(code)); } catch (e) {
    try { made = new Function(...names, body(withoutTypes(code))); } catch { throw e; }
  }
  const options = made(...named.map(([, v]) => v));
  if (api !== null) return;
  if (options === undefined) throw new Error('No grid options found. Call them gridOptions, or paste just the object.');
  createGrid(host, options);
}
const agGrid = new Proxy({}, { get: (_t, name) => (typeof name === 'string' ? exported(name) : undefined) });

// the page is there already, and examples like to wait for that
const listen = document.addEventListener.bind(document);
document.addEventListener = ((type: string, f: any, o: any) => { if (type === 'DOMContentLoaded') f(new Event(type)); else listen(type as any, f, o); }) as typeof document.addEventListener;

addEventListener('message', (e) => { if (e.source !== parent || typeof e.data !== 'string') return; try { run(e.data); } catch (x) { fail(x); } });
parent.postMessage('ready', '*');
