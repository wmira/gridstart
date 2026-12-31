/** A private headless Chrome, driven over the DevTools protocol, and a small static server. CHROME=<path> takes Edge, and BROWSER=firefox Firefox. */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { keep } from './coverage.mjs';
import { launchFirefox } from './firefox.mjs';

export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Serves only the given paths: { '/': ['text/html', fileUrl | () => string] }. */
export async function serve(files, port = 0) {
  const server = createServer((q, s) => {
    const hit = files[q.url.split('?')[0]];
    if (!hit) { s.writeHead(404); s.end(); return; }
    s.writeHead(200, { 'content-type': hit[0], 'cache-control': 'no-store' });
    s.end(typeof hit[1] === 'function' ? hit[1]() : readFileSync(hit[1]));
  }).listen(port, '127.0.0.1');
  await new Promise((ok, no) => { server.once('listening', ok); server.once('error', no); });
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

export async function launch() {
  if (process.env.BROWSER === 'firefox') return launchFirefox();
  const profile = mkdtempSync(join(tmpdir(), 'gridstart-chrome-'));
  const chrome = spawn(process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--disable-extensions', '--disable-smooth-scrolling', '--window-size=1600,1000', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const browserWs = await new Promise((ok, no) => {
    let log = '';
    chrome.stderr.on('data', (d) => { log += d; const m = log.match(/ws:\/\/\S+/); if (m) ok(m[0]); });
    chrome.once('error', no);
    chrome.once('exit', () => no(new Error(`chrome exited: ${log}`)));
  });
  const devtools = `http://${new URL(browserWs).host}`;

  const control = new WebSocket(browserWs);
  await new Promise((ok, no) => { control.onopen = ok; control.onerror = no; });
  const asked = new Map();
  control.onmessage = ({ data }) => { const m = JSON.parse(data); asked.get(m.id)?.(m); asked.delete(m.id); };
  let calls = 0;
  /** With COVERAGE=<folder>, what is to be asked of each tab before it goes. */
  const counted = new Set();
  const browser = async (method, params) => {
    const m = await new Promise((ok) => { asked.set(++calls, ok); control.send(JSON.stringify({ id: calls, method, params })); });
    if (m.error) throw new Error(`${method}: ${m.error.message}`);
    return m.result;
  };

  async function open(url) {
    // counting has to start before the page does, and from the same site, or Chrome changes processes in between
    // a window of its own, because a tab behind another one gets hardly any frames
    const { targetId } = await browser('Target.createTarget', { url: process.env.COVERAGE ? new URL('/nothing', url).href : url, newWindow: true, width: 1600, height: 1000 });
    const ws = new WebSocket(`${devtools.replace('http', 'ws')}/devtools/page/${targetId}`);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    let next = 0;
    const waiting = new Map(), errors = [], logs = [];
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.method === 'Target.attachedToTarget') meet(m.params.sessionId);
      else if (m.sessionId && !m.id) return;
      else if (m.id) { waiting.get(m.id)(m); waiting.delete(m.id); }
      else if (m.method === 'Runtime.bindingCalled') pass(JSON.parse(m.params.payload));
      else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      else if (m.method === 'Runtime.consoleAPICalled') (m.params.type === 'error' ? errors : logs).push(m.params.args.map((a) => a.value ?? a.description).join(' '));
    };
    const send = (method, params = {}, sessionId = undefined) => new Promise((ok) => { waiting.set(++next, ok); ws.send(JSON.stringify({ id: next, method, params, sessionId })); });
    const evaluate = async (expression) => {
      const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    };
    /** Lets the page ask for real keys and clicks, as `askInput('{"id":1,"method":"Input.…","params":{}}')`, and tells it through `inputDone(id)`. */
    const pass = async ({ id, method, params }) => {
      if (!/^Input\.dispatch(Key|Mouse)Event$/.test(method)) throw new Error(`not input: ${method}`);
      await send(method, params);
      await send('Runtime.evaluate', { expression: `inputDone(${Number(id)})` });
    };
    const takeInput = async () => { await send('Emulation.setFocusEmulationEnabled', { enabled: true }); await send('Runtime.addBinding', { name: 'askInput' }); };
    await send('Runtime.enable');
    await send('Performance.enable');
    let count = async () => {};
    const workers = [];
    const startCounting = async (session) => { await send('Profiler.enable', {}, session); await send('Profiler.startPreciseCoverage', { callCount: true, detailed: true }, session); };
    /** A new worker waits until this is done, so that nothing of its start is missed. */
    const meet = async (session) => { workers.push(session); if (process.env.COVERAGE) await startCounting(session); await send('Runtime.runIfWaitingForDebugger', {}, session); };
    /** From now on `workers` has a session for each worker that starts, as the last argument of `send`. */
    const meetWorkers = () => send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    if (process.env.COVERAGE) {
      await startCounting();
      await meetWorkers();
      count = async () => {
        counted.delete(count);
        for (const session of [undefined, ...workers]) {
          // a worker that the page has ended has nothing to say any more
          const { result } = await send('Profiler.takePreciseCoverage', {}, session);
          for (const s of result?.result ?? []) if (/\/(page|worker)\.js$/.test(s.url)) keep(process.env.COVERAGE, await (await fetch(s.url)).text(), s.functions);
        }
      };
      counted.add(count);
      await send('Page.navigate', { url });
      await sleep(300);
    }
    const metrics = async () => Object.fromEntries((await send('Performance.getMetrics')).result.metrics.map((m) => [m.name, m.value]));
    const ready = async (what) => {
      for (let i = 0; !(await evaluate(`!!globalThis.${what}`)); i++) {
        if (i > 200) throw new Error(`${url} never got ready: ${errors.join('\n')}`);
        await sleep(50);
      }
    };
    const close = async () => { await count(); ws.close(); await browser('Target.closeTarget', { targetId }); };
    return { evaluate, metrics, ready, close, send, takeInput, meetWorkers, workers, errors, logs };
  }

  async function close() {
    for (const count of [...counted]) await count();
    control.close();
    chrome.kill();
    await sleep(300);
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows may still hold it */ }
  }
  return { open, close };
}
