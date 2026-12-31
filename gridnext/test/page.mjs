/** Clicks and types in gridnext in a private headless Chrome: node gridnext/test/page.mjs. BODY=canvas has the cells on one. */
import { spawnSync } from 'node:child_process';
import { launch, serve, sleep } from '../../scripts/chrome.mjs';

const root = new URL('../..', import.meta.url), body = process.env.BODY ?? 'html', out = `gridnext/bench/dist/test-${body}`;
const built = spawnSync(process.platform === 'win32' ? 'bun.exe' : 'bun', ['build', './gridnext/test/page.ts', './gridnext/src/worker.ts', '--root', './gridnext', '--target', 'browser', '--outdir', `./${out}`, ...(process.env.COVERAGE ? ['--sourcemap=inline'] : [])], { cwd: root, encoding: 'utf8' });
if (built.status !== 0) throw new Error(built.stderr);
const server = await serve({
  '/': ['text/html', () => '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>body{margin:0}</style><div id="grid" style="width:900px;height:434px"></div><script type="module" src="/page.js"></script>'],
  '/page.js': ['text/javascript', new URL(`${out}/test/page.js`, root)], '/worker.js': ['text/javascript', new URL(`${out}/src/worker.js`, root)],
});
const chrome = await launch();
let bad = 0, good = 0;
const is = (what, got, should) => { if (JSON.stringify(got) === JSON.stringify(should)) good++; else { bad++; console.log(`FAILED ${what}: ${JSON.stringify(got)}, not ${JSON.stringify(should)}`); } };
try {
  const tab = await chrome.open(`${server.origin}/?body=${body}`);
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 900, height: 434, deviceScaleFactor: 1, mobile: false });
  await tab.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await tab.ready('ready');
  const $ = (x) => tab.evaluate(x), settle = () => $('grid.settled()');
  const click = async (x, y, n = 1) => { for (let k = 1; k <= n; k++) for (const type of ['mousePressed', 'mouseReleased']) await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: k }); await settle(); };
  const on = async (key, column, n) => { const r = await $(`(() => { const c = grid.cell('${key}', '${column}'); return c && [c.rect.x + 15, c.rect.y + 14]; })()`); if (!r) throw new Error(`${key} ${column} is not there`); await click(r[0], r[1], n); };
  const codes = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, End: 35, Home: 36, PageDown: 34, Delete: 46, F2: 113 };
  const press = async (key, modifiers = 0) => { const p = { key, code: key, windowsVirtualKeyCode: codes[key], modifiers }; await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', ...p, ...(key === 'Enter' ? { text: '\r' } : {}) }); await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', ...p }); await settle(); };
  const type = async (text) => { for (const c of text) { await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', key: c, text: c }); await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', key: c }); } await settle(); };
  const row = (key) => $(`grid.get(['${key}']).then((r) => r[0])`), chosen = () => $('t.chosen()'), typing = () => $(`document.activeElement.matches('.gn-edit:not(.gn-idle)') ? document.activeElement.value : null`);
  await settle();

  // cells of the page
  is('cells of the page', await $('t.wrong()'), { cells: 14, bad: [] });
  const button = await $(`(() => { const r = [...document.querySelectorAll('.gn-cell button')].find((b) => b.textContent.startsWith('R3:')).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  await click(...button);
  is('a click in a cell of the page', await $('clicks'), ['R3']);
  await $('t.tick(true)');
  for (let k = 0; k < 15; k++) { await $(`document.querySelector('.gn-scroll').scrollTop += ${k % 2 ? 217 : 1931}`); await sleep(40); is('cells while it ticks and scrolls', (await $('t.wrong()')).bad, []); }
  await $('t.tick(false)');
  is('cells after ticking', (await $('t.wrong()')).bad, []);
  await $(`grid.set({ sort: '-up' })`);
  is('cells after sorting', (await $('t.wrong()')).bad, []);
  await $(`document.querySelector('.gn-scroll').scrollLeft = 330`);
  await sleep(50);
  is('cells after scrolling sideways', (await $('t.wrong()')).bad, []);
  await $(`document.querySelector('.gn-scroll').scrollLeft = 0; grid.set({ sort: 'price' }); grid.update(Array.from({ length: 5000 }, (_, i) => ({ id: 'R' + i, price: i * 2, up: i % 7 }))); grid.scrollTo(0)`);
  await settle();

  // the chosen cell
  await on('R2', 'name');
  is('chosen by a click', await chosen(), 'R2 name');
  await press('ArrowDown'); await press('ArrowRight');
  is('moved by arrows', await chosen(), 'R3 side');
  await press('Home');
  is('Home', await chosen(), 'R3 id');
  await press('End');
  is('End scrolls sideways', await chosen(), 'R3 e');
  await press('End', 2);
  is('Ctrl+End', await chosen(), 'R4999 e');
  await press('Home', 2);
  is('Ctrl+Home', await chosen(), 'R0 id');
  await press('PageDown');
  is('PageDown', await chosen(), 'R12 id');
  await $(`grid.update([{ id: 'R12', price: 5 }])`); await settle();
  is('it goes along with its row', await chosen(), 'R12 id');
  await $(`grid.update([{ id: 'R12', price: 24 }]); document.querySelector('.gn-scroll').scrollLeft = 0; grid.scrollTo(0)`); await settle();

  // editing
  await on('R4', 'name', 2);
  is('a double click opens the editor', await typing(), 'Name 4');
  await type('Four'); await press('Enter');
  is('Enter takes it', (await row('R4')).name, 'Four');
  is('and goes a row down', await chosen(), 'R5 name');
  is('and the keys go on', await typing(), null);
  await type('Fi');
  is('typing replaces', await typing(), 'Fi');
  await press('Escape');
  is('Escape leaves it', [(await row('R5')).name, await typing(), await chosen()], ['Name 5', null, 'R5 name']);
  await press('F2'); await type('x'); await press('Tab');
  is('Tab takes it and goes on', [(await row('R5')).name, await chosen()], ['x', 'R5 side']);
  await press('Enter');
  is('choices', await $(`[...document.activeElement.options].map((o) => o.value)`), ['Buy', 'Sell']);
  await type('S'); await press('Enter');
  is('a choice taken', (await row('R5')).side, 'Sell');
  await on('R6', 'price'); await type('1,234.5'); await press('Enter');
  is('a number', (await row('R6')).price, 1234.5);
  await on('R7', 'price'); await type('abc'); await press('Enter');
  is('no number keeps the editor open', [await typing(), await $(`document.activeElement.classList.contains('gn-bad')`), (await row('R7')).price], ['abc', true, 14]);
  await press('Escape');
  await on('R7', 'size'); await type('2k'); await press('Enter');
  is('parsed by the page', (await row('R7')).size, 2000);
  await on('R8', 'size'); await press('Delete');
  is('Delete empties it', (await row('R8')).size, null);
  await $('t.refuse(true)'); await on('R9', 'name'); await type('No'); await press('Enter'); await $('t.refuse(false)');
  is('refused by the page', [(await row('R9')).name, (await $('edits')).at(-1)], ['Name 9', { key: 'R9', column: 'name', value: 'No', old: 'Name 9' }]);
  await on('R9', 'id'); await type('No');
  is('not to be edited', [await typing(), await row('No')], [null, null]);
  await on('R9', 'name', 2); await type('Away'); await on('R11', 'id');
  is('a click elsewhere takes it', (await row('R9')).name, 'Away');
  await on('R11', 'up'); await $(`document.querySelector('.gn-idle').focus()`); await press('Enter');
  is('Enter goes into a cell of the page', await $('document.activeElement.textContent'), 'R11: 4');
  await press('Escape');
  is('and Escape out of it', await $(`document.activeElement.matches('.gn-idle')`), true);

  // someone is busy in a cell of the page, and it goes out of view
  await $(`t.busy = [...document.querySelectorAll('.gn-cell button')].find((b) => b.textContent.startsWith('R11:')); t.busy.focus()`);
  const busy = () => $(`(() => { const r = t.busy.getBoundingClientRect(), v = document.querySelector('.gn-layer').getBoundingClientRect(); return [document.activeElement === t.busy, t.busy.textContent, r.right > v.left && r.left < v.right && r.bottom > v.top && r.top < v.bottom]; })()`);
  const scroll = async (what) => { await $(`Object.assign(document.querySelector('.gn-scroll'), ${JSON.stringify(what)})`); await sleep(50); await settle(); is(`other cells after ${JSON.stringify(what)}`, (await $('t.wrong()')).bad, []); };
  is('busy in a cell', await busy(), [true, 'R11: 4', true]);
  await scroll({ scrollTop: 60000 });
  is('busy far below', await busy(), [true, 'R11: 4', false]);
  await $('grid.update([{ id: "R11", up: 8 }])');
  await scroll({ scrollTop: 0 });
  is('busy and back', await busy(), [true, 'R11: 8', true]);
  await $(`grid.set({ sort: '-price' })`); await settle();
  is('busy and sorted to the end', await busy(), [true, 'R11: 8', false]);
  await $(`grid.set({ sort: 'price' }); document.getElementById('grid').style.width = '420px'`); await sleep(50); await settle();
  await scroll({ scrollLeft: 800 });
  is('busy far to the side', await busy(), [true, 'R11: 8', false]);
  await scroll({ scrollTop: 60000 }); await scroll({ scrollTop: 0 });
  is('busy to the side, and its row was away', await busy(), [true, 'R11: 8', false]);
  await scroll({ scrollLeft: 400 });
  is('busy and back from the side', await busy(), [true, 'R11: 8', true]);
  await scroll({ scrollLeft: 800 }); await $('t.busy.blur()'); await scroll({ scrollTop: 60000 }); await scroll({ scrollTop: 30000 }); await scroll({ scrollLeft: 400 });
  await $(`document.getElementById('grid').style.width = '900px'; document.querySelector('.gn-scroll').scrollLeft = 0; grid.scrollTo(0)`); await sleep(50); await settle();
  await $(`t.busy = [...document.querySelectorAll('.gn-cell button')].find((b) => b.textContent.startsWith('R11:')); t.busy.focus(); grid.remove(['R11']); grid.update([{ id: 'R9000', name: 'Name 11', side: 'Buy', price: 22, size: 11, up: 4 }])`); await settle();
  is('its row is gone, and another has its number', await busy(), [true, 'R11: 8', false]);
  is('the other has a cell of its own', await $(`grid.cell('R9000', 'up').text`), 'R9000: 4');
  await $(`t.busy.blur(); grid.remove(['R9000']); grid.update([{ id: 'R11', name: 'Name 11', side: 'Buy', price: 22, size: 11, up: 4 }])`); await settle();
  is('cells after all that', (await $('t.wrong()')).bad, []);

  // `settled` waits for rows that only come into view with what was asked just before
  is('settled after scrolling', await $(`(async () => { const out = []; for (const line of [4000, 10, 2500, 0]) { grid.scrollTo(line); await grid.settled(); out.push([...document.querySelectorAll('#grid .gn-cell button')].filter((b) => grid.cell(b.textContent.split(':')[0], 'up')).length > 10); } return out; })()`), [true, true, true, true]);

  // while the rows move
  await on('R10', 'name', 2);
  await $('t.tick(true)');
  await type('Still'); await sleep(300); await type(' here');
  is('typing while it ticks', await typing(), 'Still here');
  await press('Enter'); await $('t.tick(false)');
  is('it went to its own row', [(await row('R10')).name, (await $('edits')).at(-1).key], ['Still here', 'R10']);
  const others = await $(`grid.get(Array.from({ length: 5000 }, (_, i) => 'R' + i)).then((rs) => rs.filter((r) => r.name === 'Still here').length)`);
  is('and to no other', others, 1);
  await $(`grid.update(Array.from({ length: 5000 }, (_, i) => ({ id: 'R' + i, price: i * 2 }))); grid.scrollTo(0)`); await settle();
  await on('R1', 'name', 2); await $(`grid.remove(['R1'])`); await type('Gone'); await press('Enter');
  is('a removed row does not come back', await row('R1'), null);

  // groups
  await $(`grid.set({ group: ['side'] })`); await settle();
  await click(20, 34 + 14);
  const open = await $(`grid.cell('R0', 'id') !== null || grid.cell('R2', 'id') !== null`);
  is('a click opens a group', open, true);
  await press('Enter');
  is('Enter closes it', await $(`grid.cell('R0', 'id') !== null || grid.cell('R2', 'id') !== null`), false);

  // the page fills the cells of rows without others in them, and nothing else is there
  is('a tree', await $(`t.tree('html')`), ['70', '*b', '*c', '*b', '*c']);
  is('a tree on a canvas', await $(`t.tree('canvas')`), ['70', '*b', '*c']);
  // the titles are the first row
  if (body === 'html') is('the last row is as far down as there are rows', await $(`(async () => { const all = document.querySelector('[role=grid][aria-rowcount]'), rows = Number(all.getAttribute('aria-rowcount')); await grid.scrollTo(rows - 2); await grid.settled(); return rows - Math.max(...[...all.querySelectorAll('.gn-line:not([hidden])')].map((e) => Number(e.getAttribute('aria-rowindex')))); })()`), 0);
  // one font or another rounds the other way
  is('texts line up', (await $('t.level()')).filter((off) => Math.abs(off) > 0.5), []);
  is('errors', tab.errors, []);
} finally {
  await chrome.close();
  server.close();
}
console.log(bad ? `gridnext page on ${body}: ${bad} FAILED, ${good} ok` : `gridnext page on ${body}: ${good} ok`);
process.exit(bad ? 1 : 0);
