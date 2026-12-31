/**
 * Which of the code of each grid its own tests run, as V8 counts it.
 *   node scripts/coverage.mjs                      runs every suite and writes coverage.json
 *   node scripts/coverage.mjs gridnext             only the suites of that grid, and leaves the other as it is in coverage.json
 *   node scripts/coverage.mjs gridnext --report    only adds up what its suites run with COVERAGE=<folder> left in that folder
 * What ran in a bundle is traced back to the source through its source map. `lines` are the lines of code of which any part ran,
 * `code` is the share of all their parts that did, which also sees the half of a condition that never came up.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('..', import.meta.url);
/** Where the code of each grid is, and what tests it. What gridnext uses of gridstart's code is counted with gridstart, by gridstart's tests. */
const GRIDS = {
  gridstart: { src: 'src/', suites: [['scripts/coverage-engine.mjs'], ['test/parity/run.mjs'], ['test/parity/enterprise.mjs']] },
  gridnext: { src: 'gridnext/src/', suites: [['scripts/coverage-next.mjs'], ...['page', 'parts', 'rows'].map((t) => [`gridnext/test/${t}.mjs`]), ...['page', 'parts'].map((t) => [`gridnext/test/${t}.mjs`, { BODY: 'canvas' }])] },
};

/** Our files by what is in them: how a source map names them depends on where its bundle is, and both grids have a src/theme.ts. */
const OURS = new Map(Object.values(GRIDS).flatMap(({ src }) => readdirSync(new URL(src, root)).filter((f) => f.endsWith('.ts')).map((f) => [readFileSync(new URL(src + f, root), 'utf8'), src + f])));
const DIGITS = new Map([...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].map((x, i) => [x, i]));
/** The parts of our own files that a source map knows, as [line, column] of the bundle and "line:column" of the source. Of other files it only passes the numbers. */
function* partsOf({ sourcesContent, mappings }) {
  const ours = sourcesContent.map((text) => OURS.get(text) ?? null);
  let source = 0, line = 0, column = 0;
  for (const [row, segments] of mappings.split(';').entries()) {
    let at = 0;
    for (const segment of segments.split(',')) {
      if (segment === '') continue;
      const n = [];
      let value = 0, shift = 0;
      for (const x of segment) {
        const digit = DIGITS.get(x);
        value += (digit & 31) << shift;
        shift += 5;
        if (digit < 32) { n.push(value & 1 ? -(value >> 1) : value >> 1); value = shift = 0; }
      }
      at += n[0];
      if (n.length < 4) continue;
      source += n[1]; line += n[2]; column += n[3];
      if (ours[source]) yield { row, at, file: ours[source], place: `${line + 1}:${column}` };
    }
  }
}

/** Which parts of each of our files ran, by their place in the source. */
export function ran(text, map, functions) {
  const hit = new Uint8Array(text.length).fill(1);
  // from the outside in: what is inside says more
  const ranges = functions.flatMap((f) => f.ranges).sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
  for (const { startOffset, endOffset, count } of ranges) hit.fill(count > 0 ? 1 : 0, startOffset, endOffset);
  const starts = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  const out = {};
  for (const { row, at, file, place } of partsOf(map)) ((out[file] ??= {})[place] ||= hit[starts[row] + at]);
  return out;
}

let written = 0;
/** `text` is a bundle with its source map in its last line. */
export function keep(folder, text, functions) {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${process.pid}-${++written}.json`), JSON.stringify(ran(text, JSON.parse(Buffer.from(text.slice(text.lastIndexOf('base64,') + 7).trim(), 'base64').toString()), functions)));
}

/** Runs a bundle made for node, and keeps what ran of it. Tells whether it went well. */
export async function runCounted(made, args = [], out = 'ignore') {
  const cwd = fileURLToPath(root), dir = mkdtempSync(join(tmpdir(), 'gridstart-v8-')), text = readFileSync(join(cwd, made), 'utf8');
  const code = await new Promise((ok) => { spawn('node', [made, ...args], { cwd, env: { ...process.env, NODE_V8_COVERAGE: dir }, stdio: ['ignore', out, 'inherit'] }).on('exit', ok); });
  for (const f of readdirSync(dir)) for (const s of JSON.parse(readFileSync(join(dir, f), 'utf8')).result) if (s.url.endsWith(`/${made}`)) keep(process.env.COVERAGE, text, s.functions);
  return code === 0;
}

/** Adds up what all the suites ran of the code in a folder. */
function report(folder, src) {
  const all = {};
  for (const f of readdirSync(folder).filter((x) => x.endsWith('.json')))
    for (const [file, parts] of Object.entries(JSON.parse(readFileSync(join(folder, f), 'utf8')))) {
      if (!file.startsWith(src)) continue;
      const sum = (all[file] ??= {});
      for (const place in parts) sum[place] ||= parts[place];
    }
  const files = Object.entries(all).map(([file, parts]) => {
    const lines = new Map();
    for (const place in parts) { const line = parseInt(place, 10), [n, run] = lines.get(line) ?? [0, 0]; lines.set(line, [n + 1, run + parts[place]]); }
    const each = [...lines].sort((a, b) => a[0] - b[0]);
    return {
      file, lines: each.length, linesRun: each.filter(([, [, run]]) => run > 0).length, code: each.reduce((n, [, [c]]) => n + c, 0), codeRun: each.reduce((n, [, [, c]]) => n + c, 0),
      /** Lines that never ran, and those that ran in part. */
      missed: each.filter(([, [, run]]) => run === 0).map(([l]) => l), partly: each.filter(([, [n, run]]) => run > 0 && run < n).map(([l]) => l),
    };
  }).filter((f) => f.lines > 0).sort((a, b) => (a.file < b.file ? -1 : 1));
  const total = { file: 'all', lines: 0, linesRun: 0, code: 0, codeRun: 0 };
  for (const f of files) for (const k of ['lines', 'linesRun', 'code', 'codeRun']) total[k] += f[k];
  return { files, total };
}
const share = (a, b) => `${((a / b) * 100).toFixed(1)}%`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const only = process.argv.includes('--report'), named = process.argv.slice(2).filter((x) => x in GRIDS), made = new URL('coverage.json', root);
  const all = existsSync(made) ? JSON.parse(readFileSync(made, 'utf8')) : {};
  for (const grid of named.length > 0 ? named : Object.keys(GRIDS)) {
    const { src, suites } = GRIDS[grid], folder = process.env.COVERAGE ?? mkdtempSync(join(tmpdir(), `${grid}-coverage-`));
    if (!only) {
      const run = ([file, env = {}]) => new Promise((ok) => {
        spawn('node', [file], { cwd: fileURLToPath(root), env: { ...process.env, COVERAGE: folder, ...env }, stdio: ['ignore', 'inherit', 'inherit'] }).on('exit', (code) => {
          if (code !== 0) console.log(`failed: node ${file}`);
          ok(code === 0);
        });
      });
      const went = await Promise.all(suites.map(run));
      // some runs look at what is there for a moment only, which goes wrong now and then while the others keep the computer busy
      for (const x of suites.filter((_, i) => !went[i])) if (!(await run(x))) process.exitCode = 1;
    }
    const { files, total } = report(folder, src);
    for (const f of [...files, total]) console.log((f === total ? `all of ${grid}` : f.file).padEnd(28), share(f.linesRun, f.lines).padStart(7), share(f.codeRun, f.code).padStart(7), String(f.lines).padStart(7));
    const [commit, date] = execFileSync('git', ['log', '-1', '--format=%h %cs', '--', src], { cwd: root, encoding: 'utf8' }).trim().split(' ');
    all[grid] = { commit, date, total, files };
  }
  const written = Object.keys(GRIDS).filter((g) => all[g]).map((g) => { const { files, ...rest } = all[g]; return `"${g}":${JSON.stringify(rest).slice(0, -1)},"files":[\n${files.map((f) => JSON.stringify(f)).join(',\n')}\n]}`; });
  if (process.exitCode !== 1) writeFileSync(made, `{${written.join(',\n')}}\n`);
}
