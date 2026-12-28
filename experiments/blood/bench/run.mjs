/**
 * Runs every contender in a private headless Chrome and prints one table.
 *   node bench/run.mjs [--only a,b] [--rates 1000,10000] [--reps 1] [--ms 1000]
 * The frozen Blood engine is left out by default: blood-rows, blood-cells, blood-grouped.
 * Contenders run one at a time on purpose: parallel browsers would disturb each other's frames.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from './server.mjs';

const root = new URL('..', import.meta.url);
const file = (p) => new URL(p, root);
const arg = (name, d) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? d : process.argv[i + 1]; };
const contenders = arg('only', 'null-rows,ag-default,ag-tuned,ag-tuned16,ts-rows,ts-cells,null-grouped,ts-grouped').split(',');
const rates = arg('rates', '1000,10000,50000').split(',').map(Number);
const reps = Number(arg('reps', 1)), ms = Number(arg('ms', 1000));
const chromePath = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (t) => new Promise((ok) => setTimeout(ok, t));

const { origin, close: closeServer } = await serve();

const profile = mkdtempSync(join(tmpdir(), 'gridstart-chrome-'));
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--disable-extensions', '--window-size=1600,1000', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const browserWs = await new Promise((ok, no) => {
  let log = '';
  chrome.stderr.on('data', (d) => { log += d; const m = log.match(/ws:\/\/\S+/); if (m) ok(m[0]); });
  chrome.once('exit', () => no(new Error(`chrome exited: ${log}`)));
});
const devtools = `http://${new URL(browserWs).host}`;

async function open(url) {
  const tab = await (await fetch(`${devtools}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let next = 0;
  const waiting = new Map(), errors = [];
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { waiting.get(m.id)(m); waiting.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value).join(' '));
  };
  const send = (method, params = {}) => new Promise((ok) => { waiting.set(++next, ok); ws.send(JSON.stringify({ id: next, method, params })); });
  const evaluate = async (expression) => {
    const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  await send('Runtime.enable');
  await send('Performance.enable');
  const metrics = async () => Object.fromEntries((await send('Performance.getMetrics')).result.metrics.map((m) => [m.name, m.value]));
  const close = async () => { ws.close(); await fetch(`${devtools}/json/close/${tab.id}`); };
  return { evaluate, metrics, close, errors };
}

const q = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : NaN; };
const results = [];
try {
  for (let rep = 0; rep < reps; rep++) {
    for (const name of rep % 2 ? [...contenders].reverse() : contenders) {
      const page = await open(`${origin}/?engine=${name}`);
      for (let i = 0; !(await page.evaluate('!!globalThis.bench')); i++) {
        if (i > 200) throw new Error(`${name} never loaded: ${page.errors.join('\n')}`);
        await sleep(50);
      }
      for (const rate of rates) {
        await page.evaluate(`bench.start(${rate})`);
        await sleep(400);
        await page.evaluate('bench.reset()');
        const a = await page.metrics();
        await sleep(ms);
        const b = await page.metrics();
        const { frames, waits, sent } = await page.evaluate('bench.read()');
        const wrong = await page.evaluate('bench.stop()');
        const wall = b.Timestamp - a.Timestamp;
        const share = (k) => ((b[k] - a[k]) / wall) * 100;
        results.push({
          name, rate, rep, wrong,
          sentRate: sent / wall,
          busy: share('TaskDuration'), script: share('ScriptDuration'), layout: share('LayoutDuration') + share('RecalcStyleDuration'),
          fps: frames.length / wall, frame95: q(frames, 0.95), frameMax: Math.max(...frames),
          late: (frames.filter((f) => f > 25).length / frames.length) * 100,
          wait50: q(waits, 0.5), wait95: q(waits, 0.95),
        });
      }
      if (page.errors.length) console.error(`${name}: ${page.errors.slice(0, 3).join(' | ')}`);
      await page.close();
    }
  }
} finally {
  chrome.kill();
  closeServer();
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
}
writeFileSync(file('bench/results.json'), JSON.stringify(results, null, 1));

const f = (x, d = 0, w = 7) => (Number.isFinite(x) ? x.toFixed(d) : '-').padStart(w);
for (const rate of rates) {
  console.log(`\n${rate} ticks/s                 busy%  script%  layout%    fps  frame p95  worst  late%  wait p50  wait p95  sent/s  wrong`);
  for (const name of contenders)
    for (const r of results.filter((r) => r.name === name && r.rate === rate))
      console.log(`  ${name.padEnd(12)} rep ${r.rep}   ${f(r.busy, 1)} ${f(r.script, 1)}  ${f(r.layout, 1)} ${f(r.fps)}   ${f(r.frame95, 1)} ${f(r.frameMax)} ${f(r.late, 1, 6)}  ${f(r.wait50, 0, 8)}  ${f(r.wait95, 0, 8)} ${f(r.sentRate)} ${f(r.wrong, 0, 6)}`);
}
