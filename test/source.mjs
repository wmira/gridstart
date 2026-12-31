/**
 * What the code that ships can reach, read from its source: node test/source.mjs. Needs nothing but Node.
 * It looks for words, so it finds what is there in plain sight. That nothing goes past it is what the pages of
 * test/package.mjs are for: they run both grids under a security policy without connections, eval or inline scripts.
 */
import { readdirSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const files = ['src', 'gridnext/src'].flatMap((d) => readdirSync(new URL(`${d}/`, root), { recursive: true }).map((f) => `${d}/${f.replaceAll('\\', '/')}`)).filter((f) => /\.\w+$/.test(f)).sort();

/** What to look for, and how often each file may have it. */
const RULES = [
  ['code from outside the project', /(?:\bfrom\s+|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"])(?!\.{1,2}\/)[^'"\n]*\1/g, {}],
  ['running text as code', /\beval\b\s*\(|\bnew Function\b|\bFunction\s*\(\s*['"`]|\bset(?:Timeout|Interval)\s*\(\s*['"`]|javascript:/g, {}],
  // the page's own `cssImports`, Google's fonts with `loadThemeGoogleFonts`, and the pattern that finds the first of these
  ['network', /\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bWebTransport\b|\bEventSource\b|\bsendBeacon\b|\bRTCPeerConnection\b|\bimportScripts\b|\bserviceWorker\b|@import\b/g, { 'src/theme.ts': 3 }],
  ['addresses, other than names of XML formats', /\bhttps?:\/\/(?!schemas\.openxmlformats\.org\/|www\.w3\.org\/|purl\.org\/)/g, { 'src/theme.ts': 1 }],
  ['keeping things in the browser', /\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b|\bdocument\.cookie\b|\bcookieStore\b|\bcaches\b\./g, {}],
  ['other windows', /\bwindow\.open\b|\bcreateElement\(['"](?:iframe|script|object|embed)['"]\)/g, {}],
  ['text as HTML', /\b(?:inner|outer)HTML\b|\binsertAdjacentHTML\b|\bdocument\.write\b|\bsetHTMLUnsafe\b|\bcreateContextualFragment\b/g, { 'src/columnlist.ts': 1, 'src/details.ts': 2, 'src/menu.ts': 1, 'src/setfilter.ts': 1, 'src/view.ts': 1 }],
  ['workers', /\bnew (?:Shared)?Worker\b/g, { 'gridnext/src/index.ts': 2 }],
  ['the clipboard', /\bclipboard\??\.(?:read|write)\w*\b/g, null],
  ['characters that hide or turn text around', /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, {}],
];

let failed = 0, lines = 0;
const texts = new Map(files.map((f) => [f, readFileSync(new URL(f, root), 'utf8')]));
for (const text of texts.values()) lines += text.split('\n').length - 1;
for (const [what, look, allowed] of RULES) {
  const found = [], wrong = [];
  for (const [f, text] of texts) {
    const at = [...text.matchAll(look)].map((m) => `${f}:${text.slice(0, m.index).split('\n').length}`);
    found.push(...at);
    if (allowed !== null && at.length !== (allowed[f] ?? 0)) wrong.push(`${f} has ${at.length}, not ${allowed[f] ?? 0}`);
  }
  if (wrong.length > 0) failed++;
  console.log(`${wrong.length > 0 ? 'FAILED' : 'ok    '} ${what}: ${found.length === 0 ? 'none' : found.join(', ')}${wrong.length > 0 ? `\n       ${wrong.join('\n       ')}` : ''}`);
}
const { dependencies, scripts } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
const hooks = Object.keys(scripts).filter((s) => /^(pre|post)|^(install|prepare)$/.test(s));
if (dependencies || hooks.length > 0) failed++;
console.log(`${dependencies ? 'FAILED' : 'ok    '} dependencies of what ships: ${dependencies ? Object.keys(dependencies).join(', ') : 'none'}`);
console.log(`${hooks.length > 0 ? 'FAILED' : 'ok    '} scripts that run by themselves on install: ${hooks.join(', ') || 'none'}`);
if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log(`source ok: ${files.length} files, ${lines} lines`);
