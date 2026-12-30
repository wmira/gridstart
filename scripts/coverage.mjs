/**
 * Which of the code in src/ the tests run, as V8 counts it.
 *   node scripts/coverage.mjs            runs every suite and writes coverage.json
 *   node scripts/coverage.mjs --report   only adds up what suites run with COVERAGE=<folder> left in that folder
 * What ran in a bundle is traced back to the source through its source map. `lines` are the lines of code of which any part ran,
 * `code` is the share of all their parts that did, which also sees the half of a condition that never came up.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('..', import.meta.url);

const DIGITS = new Map([...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].map((x, i) => [x, i]));
/** The parts of our own files that a source map knows, as [line, column] of the bundle and "line:column" of the source. Of other files it only passes the numbers. */
function* partsOf({ sources, mappings }) {
  const ours = sources.map((s) => s.replaceAll("\\", "/").match(/(?:^|\/)(src\/\w+\.ts)$/)?.[1] ?? null);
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

/** Adds up what all the suites ran. */
function report(folder) {
  const all = {};
  for (const f of readdirSync(folder).filter((x) => x.endsWith('.json')))
    for (const [file, parts] of Object.entries(JSON.parse(readFileSync(join(folder, f), 'utf8')))) {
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
  const only = process.argv.includes('--report');
  const folder = process.env.COVERAGE ?? mkdtempSync(join(tmpdir(), 'gridstart-coverage-'));
  if (!only) {
    const env = { ...process.env, COVERAGE: folder };
    const run = (...args) => new Promise((ok) => {
      spawn('node', args, { cwd: fileURLToPath(root), env, stdio: ['ignore', 'inherit', 'inherit'] }).on('exit', (code) => {
        if (code !== 0) console.log(`failed: node ${args.join(' ')}`);
        ok(code === 0);
      });
    });
    const parts = ['scripts/coverage-engine.mjs', 'test/parity/run.mjs', 'test/parity/enterprise.mjs'];
    const went = await Promise.all(parts.map((x) => run(x)));
    // some runs look at what is there for a moment only, which goes wrong now and then while the others keep the computer busy
    for (const x of parts.filter((_, i) => !went[i])) if (!(await run(x))) process.exitCode = 1;
  }
  const { files, total } = report(folder);
  for (const f of [...files, total]) console.log(f.file.padEnd(28), share(f.linesRun, f.lines).padStart(7), share(f.codeRun, f.code).padStart(7), String(f.lines).padStart(7));
  const [commit, date] = execFileSync('git', ['log', '-1', '--format=%h %cs', '--', 'src'], { cwd: root, encoding: 'utf8' }).trim().split(' ');
  if (process.exitCode !== 1) writeFileSync(new URL('coverage.json', root), `{"commit":"${commit}","date":"${date}","total":${JSON.stringify(total)},"files":[\n${files.map((f) => JSON.stringify(f)).join(',\n')}\n]}\n`);
}
