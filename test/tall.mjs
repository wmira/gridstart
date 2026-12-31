/** Whether all rows can be reached when they are higher than browsers make anything: node test/tall.mjs */
import { execFileSync } from 'node:child_process';
import { launch, serve } from '../scripts/chrome.mjs';

const root = new URL('../', import.meta.url), out = 'test/parity/dist/tall.js';
execFileSync('bun', ['build', './test/tall.ts', '--target', 'browser', '--outfile', out], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
const server = await serve({ '/': ['text/html', () => '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><div id="grid" style="width:900px;height:640px"></div><script type="module" src="/page.js"></script>'], '/page.js': ['text/javascript', new URL(out, root)] });
const chrome = await launch();
let failed = false;
try {
  const tab = await chrome.open(`${server.origin}/`), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  await tab.ready('ready');
  await tab.evaluate('run()');
  // the wheel and keys as the browser gives them
  const top = () => tab.evaluate('api.getVerticalPixelRange().top');
  for (const by of [120, -120]) {
    const before = await top();
    for (let k = 0; k < 10; k++) { await tab.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 400, y: 300, deltaX: 0, deltaY: by }); await sleep(30); }
    await sleep(400);
    await tab.evaluate(`(whole('after the wheel'), is('the wheel by ${by * 10}', ${await top() - before}, ${by * 10}))`);
  }
  const press = async (key, code, modifiers = 0) => { for (const type of ['keyDown', 'keyUp']) await tab.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code, modifiers }); await sleep(150); };
  const focused = () => tab.evaluate('api.getFocusedCell().rowIndex');
  await tab.evaluate(`(api.setFocusedCell(200000, 'a'), 0)`);
  for (const [key, code, modifiers, row] of [['ArrowDown', 40, 0, 200001], ['End', 35, 0, 499999], ['ArrowUp', 38, 0, 499998], ['Home', 36, 0, 0], ['ArrowDown', 40, 0, 1]]) {
    await press(key, code, modifiers);
    await tab.evaluate(`(whole('${key}'), is('${key}', ${await focused()}, ${row}), is('${key} in view', seen().some((r) => r.index === ${row}), true))`);
  }
  await press('PageDown', 34);
  await tab.evaluate(`(whole('PageDown'), is('PageDown', ${await focused()} > 1 && seen().some((r) => r.index === ${await focused()}), true))`);
  const { bad, checks } = await tab.evaluate('result()');
  failed = bad.length + tab.errors.length > 0;
  console.log(failed ? `tall rows FAILED:\n${[...new Set([...bad, ...tab.errors])].slice(0, 20).join('\n')}` : `tall rows: ${checks} checks ok`);
} finally {
  await chrome.close();
  server.close();
}
process.exit(failed ? 1 : 0);
