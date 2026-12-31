/** A private headless Firefox, driven over WebDriver BiDi, with what the tests use of chrome.mjs. It takes the same commands for keys and clicks. */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const KEYS = { Shift: '\uE008', Control: '\uE009', Alt: '\uE00A', Meta: '\uE03D', Enter: '\uE007', Tab: '\uE004', Escape: '\uE00C', Backspace: '\uE003', Delete: '\uE017', ArrowLeft: '\uE012', ArrowUp: '\uE013', ArrowRight: '\uE014', ArrowDown: '\uE015', Home: '\uE011', End: '\uE010', PageUp: '\uE00E', PageDown: '\uE00F', F2: '\uE032' };
/** By their bit in `modifiers`. */
const MODIFIERS = [[1, '\uE00A'], [2, '\uE009'], [4, '\uE03D'], [8, '\uE008']];
const BUTTONS = { left: 0, middle: 1, right: 2 };
const PREFS = {
  'focusmanager.testmode': true, // every window acts as if it had the focus
  'widget.windows.overlay-scrollbars.enabled': false, 'widget.non-native-theme.use-theme-accent': false, // scrollbars that take room, as in Chrome
  'layout.css.devPixelsPerPx': '1.0', 'general.smoothScroll': false, 'browser.shell.checkDefaultBrowser': false, 'browser.aboutwelcome.enabled': false,
  'datareporting.policy.dataSubmissionEnabled': false, 'toolkit.telemetry.reportingpolicy.firstRun': false, 'app.update.disabledForTesting': true, 'dom.disable_open_during_load': false,
};

export async function launchFirefox() {
  const profile = mkdtempSync(join(tmpdir(), 'gridstart-firefox-'));
  writeFileSync(join(profile, 'user.js'), Object.entries(PREFS).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n'));
  const firefox = spawn(process.env.FIREFOX ?? (process.platform === 'win32' ? 'C:/Program Files/Mozilla Firefox/firefox.exe' : 'firefox'), ['--headless', '--no-remote', '--remote-debugging-port=0', '--profile', profile, 'about:blank'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const address = await new Promise((ok, no) => {
    let log = '';
    for (const s of [firefox.stdout, firefox.stderr]) s.on('data', (d) => { log += d; const m = log.match(/BiDi listening on (ws:\/\/\S+)/); if (m) ok(m[1]); });
    firefox.once('error', no);
    firefox.once('exit', () => no(new Error(`firefox exited: ${log}`)));
  });
  const ws = new WebSocket(`${address}/session`);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  const waiting = new Map(), tabs = new Map();
  let calls = 0;
  const bidi = (method, params = {}) => new Promise((ok, no) => { waiting.set(++calls, { ok, no: (m) => no(new Error(`${method}: ${m.error} ${m.message}`)) }); ws.send(JSON.stringify({ id: calls, method, params })); });
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.type === 'success') w?.ok(m.result); else w?.no(m); return; }
    const tab = tabs.get(m.params?.source?.context);
    if (m.method === 'log.entryAdded') (m.params.level === 'error' ? tab?.errors : tab?.logs)?.push(m.params.text ?? '');
    if (m.method === 'script.message') tab?.asked(JSON.parse(m.params.data.value));
  };
  await bidi('session.new', { capabilities: {} });
  await bidi('session.subscribe', { events: ['log.entryAdded', 'script.message'] });

  async function open(url) {
    const { context } = await bidi('browsingContext.create', { type: 'window' });
    const errors = [], logs = [];
    let held = 0, pressed = 0, spot = '', turn = Promise.resolve();
    const act = (type, id, actions, more = {}) => bidi('input.performActions', { context, actions: [{ type, id, actions, ...more }] });
    /** Presses and lets go of Shift and the like, which are keys of their own here. */
    const hold = async (want) => {
      const actions = MODIFIERS.filter(([bit]) => (held & bit) !== (want & bit)).map(([bit, value]) => ({ type: want & bit ? 'keyDown' : 'keyUp', value }));
      held = want;
      if (actions.length > 0) await act('key', 'keys', actions);
    };
    const input = {
      async 'Input.dispatchKeyEvent'({ type, key, modifiers = 0 }) {
        const value = KEYS[key] ?? key;
        if (type === 'keyUp') { await act('key', 'keys', [{ type: 'keyUp', value }]); await hold(0); return; }
        await hold(modifiers);
        await act('key', 'keys', [{ type: 'keyDown', value }]);
      },
      async 'Input.dispatchMouseEvent'({ type, x, y, button = 'left', clickCount = 1, modifiers = 0, deltaX = 0, deltaY = 0 }) {
        const at = { x: Math.round(x), y: Math.round(y) };
        await hold(modifiers);
        if (type === 'mouseWheel') { await act('wheel', 'wheel', [{ type: 'scroll', ...at, deltaX, deltaY }]); await hold(0); return; }
        // a move in between makes two clicks of a double one
        const actions = spot === `${at.x} ${at.y}` ? [] : [{ type: 'pointerMove', ...at }];
        spot = `${at.x} ${at.y}`;
        // two clicks are only a double one if they come together, so both come with the second press
        if (clickCount === 2) {
          const click = [{ type: 'pointerDown', button: BUTTONS[button] }, { type: 'pointerUp', button: BUTTONS[button] }];
          if (type === 'mousePressed') await act('pointer', 'mouse', [...actions, ...click, ...click], { parameters: { pointerType: 'mouse' } });
          if (type === 'mouseReleased') await hold(0);
          return;
        }
        if (type === 'mousePressed') {
          // it counts clicks by the time between them, wherever they are
          await sleep(Math.max(0, pressed + 520 - performance.now()));
          pressed = performance.now();
          actions.push({ type: 'pointerDown', button: BUTTONS[button] });
        }
        if (type === 'mouseReleased') actions.push({ type: 'pointerUp', button: BUTTONS[button] });
        if (actions.length > 0) await act('pointer', 'mouse', actions, { parameters: { pointerType: 'mouse' } });
        if (type === 'mouseReleased') await hold(0);
      },
      'Emulation.setDeviceMetricsOverride': ({ width, height, deviceScaleFactor }) => bidi('browsingContext.setViewport', { context, viewport: { width, height }, devicePixelRatio: deviceScaleFactor }),
      'Page.captureScreenshot': async () => (await bidi('browsingContext.captureScreenshot', { context })),
      'Emulation.setFocusEmulationEnabled': async () => {}, 'Page.enable': async () => {},
      // characters that no key gives, as far as pages can tell
      'Input.insertText': ({ text }) => act('key', 'keys', [...text].flatMap((value) => [{ type: 'keyDown', value }, { type: 'keyUp', value }])),
    };
    const send = async (method, params = {}) => {
      if (!input[method]) throw new Error(`${method} is not to be had in Firefox`);
      const now = turn.then(() => input[method](params));
      turn = now.catch(() => {});
      return { result: await now };
    };
    const evaluate = async (expression) => {
      const r = await bidi('script.evaluate', { expression: `Promise.resolve((0, eval)(${JSON.stringify(expression)})).then((x) => JSON.stringify(x))`, target: { context }, awaitPromise: true });
      if (r.type === 'exception') throw new Error(r.exceptionDetails.text);
      return r.result.value === undefined ? undefined : JSON.parse(r.result.value);
    };
    const asked = async ({ id, method, params }) => {
      if (!/^Input\.dispatch(Key|Mouse)Event$/.test(method)) throw new Error(`not input: ${method}`);
      await send(method, params);
      await evaluate(`inputDone(${Number(id)})`);
    };
    tabs.set(context, { errors, logs, asked });
    const takeInput = () => bidi('script.callFunction', { functionDeclaration: '(tell) => { globalThis.askInput = tell; }', arguments: [{ type: 'channel', value: { channel: 'input' } }], target: { context }, awaitPromise: false });
    await bidi('browsingContext.setViewport', { context, viewport: { width: 1600, height: 1000 } });
    await bidi('browsingContext.navigate', { context, url, wait: 'complete' });
    const ready = async (what) => {
      for (let i = 0; !(await evaluate(`!!globalThis.${what}`)); i++) {
        if (i > 200) throw new Error(`${url} never got ready: ${errors.join('\n')}`);
        await sleep(50);
      }
    };
    return { evaluate, ready, send, takeInput, errors, logs, close: () => bidi('browsingContext.close', { context }) };
  }

  async function close() {
    await Promise.race([bidi('browser.close').catch(() => {}), sleep(3000)]);
    firefox.kill();
    await sleep(500);
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows may still hold it */ }
  }
  return { open, close };
}
