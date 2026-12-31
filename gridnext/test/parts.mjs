/** Goes through the features of gridnext's page with real clicks and keys in a private headless Chrome: node gridnext/test/parts.mjs [kind …]. BODY=canvas has the cells on one. */
import { spawnSync } from 'node:child_process';
import { launch, serve, sleep } from '../../scripts/chrome.mjs';

const root = new URL('../..', import.meta.url), body = process.env.BODY ?? 'html', out = `gridnext/bench/dist/parts-${body}`;
const built = spawnSync(process.platform === 'win32' ? 'bun.exe' : 'bun', ['build', './gridnext/test/parts.ts', './gridnext/src/worker.ts', '--root', './gridnext', '--target', 'browser', '--outdir', `./${out}`, ...(process.env.COVERAGE ? ['--sourcemap=inline'] : [])], { cwd: root, encoding: 'utf8' });
if (built.status !== 0) throw new Error(built.stderr);
const server = await serve({
  '/': ['text/html', () => '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>body{margin:0}</style><div id="grid" style="width:1100px;height:560px"></div><script type="module" src="/page.js"></script>'],
  '/page.js': ['text/javascript', new URL(`${out}/test/parts.js`, root)], '/worker.js': ['text/javascript', new URL(`${out}/src/worker.js`, root)],
});
const firefox = process.env.BROWSER === 'firefox';
// windows of one Firefox take drags from each other, so there each page has a Firefox of its own
const chrome = firefox ? null : await launch();
let bad = 0, good = 0;
const check = (part) => (what, got, should) => { if (JSON.stringify(got) === JSON.stringify(should)) good++; else { bad++; console.log(`FAILED ${part}, ${what}: ${JSON.stringify(got)}, not ${JSON.stringify(should)}`); } };
const codes = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, End: 35, Home: 36, PageDown: 34, Delete: 46, F2: 113, ' ': 32 };
const CTRL = 2, SHIFT = 8, ALT = 1;

async function on(kind, run) {
  if (process.argv.length > 2 && !process.argv.slice(2).includes(kind)) return;
  const is = check(kind);
  const browser = chrome ?? await launch(), tab = await browser.open(`${server.origin}/?on=${kind}&body=${body}`);
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 560, deviceScaleFactor: 1, mobile: false });
  await tab.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await tab.ready('ready');
  const $ = (x) => tab.evaluate(x), settle = async () => { await $('grid.settled()'); await sleep(30); await $('grid.settled()'); };
  const mouse = (type, x, y, more = {}) => tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more });
  const click = async (x, y, { n = 1, modifiers = 0, button = 'left' } = {}) => { for (let k = 1; k <= n; k++) for (const type of ['mousePressed', 'mouseReleased']) await mouse(type, x, y, { clickCount: k, modifiers, button, buttons: type === 'mousePressed' ? (button === 'left' ? 1 : 2) : 0 }); await settle(); };
  const drag = async ([x0, y0], [x1, y1], modifiers = 0) => {
    await mouse('mousePressed', x0, y0);
    for (let k = 1; k <= 5; k++) { await mouse('mouseMoved', x0 + ((x1 - x0) * k) / 5, y0 + ((y1 - y0) * k) / 5, { modifiers }); await sleep(20); }
    await sleep(60);
    await mouse('mouseReleased', x1, y1, { modifiers });
    await settle();
  };
  const cellAt = async (key, column) => { const r = await $(`(() => { const c = grid.cell('${key}', '${column}'); return c && [c.rect.x + c.rect.width / 2, c.rect.y + 14]; })()`); if (!r) throw new Error(`${key} ${column} is not there`); return r; };
  /** The middle of an element, by a selector and maybe its text. */
  const spot = async (css, text) => { const r = await $(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(css)})].find((e) => ${text === undefined ? 'true' : `e.textContent.trim().startsWith(${JSON.stringify(text)})`}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`); if (!r) throw new Error(`no ${css} ${text ?? ''}`); return r; };
  const press = async (key, modifiers = 0) => {
    const p = { key, code: key.length === 1 && key !== ' ' ? `Key${key.toUpperCase()}` : key, windowsVirtualKeyCode: codes[key] ?? key.toUpperCase().charCodeAt(0), modifiers };
    const commands = modifiers === CTRL && key === 'v' ? { commands: ['paste'] } : {};
    await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', ...p, ...commands, ...(key === 'Enter' ? { text: '\r' } : key.length === 1 && modifiers === 0 ? { text: key } : {}) });
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', ...p });
    await settle();
  };
  const type = async (text) => { for (const c of text) { await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', key: c, text: c }); await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', key: c }); } await settle(); };
  const h = {
    is, $, settle, mouse, click, drag, cellAt, spot, press, type,
    cell: async (key, column, more) => click(...await cellAt(key, column), more),
    title: async (text, more) => click(...await spot('.gn-title', text), more),
    item: async (text) => click(...await spot('.gn-item', text)),
    row: (key) => $(`grid.get(['${key}']).then((r) => r[0])`),
    keys: (n = 5) => $(`grid.lines(0, ${n - 1}).then((ls) => ls.map((l) => l.key ?? (l.group.foot ? 'Total ' : '') + l.group.key))`),
    heard: () => $('heard.splice(0)'),
    tab,
  };
  try {
    await settle();
    await run(h);
    is('errors', tab.errors, []);
    is('failures heard', await $(`heard.filter((x) => x.startsWith('failed'))`), []);
  } catch (e) { bad++; console.log(`FAILED ${kind}: ${e.stack}`); }
  await tab.close();
  if (!chrome) await browser.close();
}

try {
  // each on a page of its own, at the same time
  await Promise.all([
  on('flat', async ({ is, $, click, cell, title, item, row, keys, press, type, drag, cellAt, spot, heard, settle, mouse, tab }) => {
    // what screen readers are told, as it was heard with one: each thing once, and numbers in the order of the page
    const said = async () => { await sleep(150); return (await $(`document.querySelector('.gn-said').textContent`)).replace('\u200b', ''); }, field = () => $(`[document.querySelector('.gn-edit').getAttribute('aria-label'), document.querySelector('.gn-edit').getAttribute('aria-roledescription')]`);
    await $(`document.querySelector('.gn-edit').focus()`);
    is('nothing chosen is said', await said(), 'No cell chosen');
    await press('ArrowDown');
    is('a cell is said', [await said(), await field()], ['ID: R0, row 1 of 2000', ['Cells', 'grid']]);
    await press(' ');
    is('selecting is said', await said(), 'selected');
    await press(' ');
    is('and taking it back', await said(), 'not selected');
    await press('ArrowDown', SHIFT);
    is('a range is said', await said(), '2 rows, 1 column chosen');
    await press('End', CTRL);
    is('a cell far away is said once it is there', [(await said()).endsWith(', row 2000 of 2000'), (await said()).includes('empty')], [true, true]);
    await press('Home', CTRL);
    await press('ArrowRight');
    await press('F2');
    is('an editor is named by its column', await field(), ['Company', null]);
    await press('Escape');
    is('and the cells are again after it', [await said(), await field()], ['Company: Company 0, row 1 of 2000', ['Cells', 'grid']]);
    is('the header comes first', await $(`[!!(document.querySelector('.gn-head').compareDocumentPosition(document.querySelector('.gn-scroll')) & 4), [...document.querySelectorAll('.gn-head [role=columnheader]')].map((e) => +e.getAttribute('aria-colindex')).every((n, i, all) => i === 0 || n > all[i - 1])]`), [true, true]);
    is('titles are named without their menu', await $(`[...document.querySelectorAll('.gn-title')].filter((e) => e.textContent.startsWith('Price')).map((e) => [e.getAttribute('aria-label'), e.getAttribute('aria-description')])`), [['Price', 'Numbers']]);
    await $('grid.clear?.()');
    // titles
    await title('Price');
    is('a click sorts', [await $('grid.settings.sort'), (await keys(2))], [['price'], ['R0', 'R500']]);
    await title('Price');
    is('and down', await $('grid.settings.sort'), ['-price']);
    await title('Size', { modifiers: SHIFT });
    is('Shift adds one', await $('grid.settings.sort'), ['-price', 'size']);
    is('they say so', await $(`[...document.querySelectorAll('.gn-title')].filter((t) => t.getAttribute('aria-sort') !== 'none' && t.querySelector('.gn-sort')).map((t) => t.querySelector('.gn-sort').textContent)`), ['↓1', '↑2']);
    await title('Price');
    is('and off again', await $('grid.settings.sort'), []);
    is('changes are heard', (await heard()).filter((x) => x === 'changed').length, 4);
    const edge = await $(`(() => { const t = [...document.querySelectorAll('.gn-title')].find((e) => e.textContent.startsWith('Company')).getBoundingClientRect(); return [t.right - 1, t.y + 17]; })()`);
    await drag(edge, [edge[0] + 40, edge[1]]);
    is('dragging an edge sizes', await $(`grid.save().columns.find((c) => c.name === 'name').width`), 190);
    await click(...await $(`(() => { const t = [...document.querySelectorAll('.gn-title')].find((e) => e.textContent.startsWith('Company')).getBoundingClientRect(); return [t.right - 1, t.y + 17]; })()`), { n: 2 });
    is('a double click fits', await $(`(() => { const w = grid.save().columns.find((c) => c.name === 'name').width; return w > 80 && w < 130; })()`), true);
    const [cx, cy] = await spot('.gn-title', 'Company');
    await drag(await spot('.gn-title', 'Size'), [cx + 20, cy]);
    is('dragging a title moves', (await $('grid.shown()')).slice(0, 4), ['id', 'name', 'size', 'sector']);
    await drag(await spot('.gn-title', 'Since'), await $(`(() => { const t = document.querySelector('.gn-title:nth-child(1)'); const id = [...document.querySelectorAll('.gn-title')].find((e) => e.textContent.startsWith('ID')).getBoundingClientRect(); return [id.x + 8, id.y + 17]; })()`));
    is('and pins', [(await $('grid.shown()')).slice(0, 2), await $(`grid.save().columns.find((c) => c.name === 'since').pin`)], [['since', 'id'], 'left']);
    await click(...await spot('.gn-over', 'Where'));
    is('a header closes', await $(`grid.shown().includes('country')`), false);
    await click(...await spot('.gn-over', 'Where'));
    is('and opens', await $(`grid.shown().includes('country')`), true);
    await title('ID', { button: 'right' });
    await item('Back to how');
    is('everything back', await $('grid.shown()'), ['id', 'name', 'sector', 'country', 'price', 'size', 'since', 'active', 'note']);

    // menus
    await title('Company', { button: 'right' });
    await item('Pin'); await item('Right');
    is('pinned right by the menu', (await $('grid.shown()')).at(-1), 'name');
    await title('Company', { button: 'right' });
    await item('Hide');
    is('hidden by the menu', await $(`grid.shown().includes('name')`), false);
    await $(`grid.column('name', { hidden: false, pin: null }); grid.arrange(['id', 'name'])`); await settle();
    is('shown by the page', (await $('grid.shown()')).slice(0, 2), ['id', 'name']);
    await title('Company', { button: 'right' });
    await press('ArrowDown'); await press('Enter');
    is('keys go through a menu', await $('grid.settings.sort'), ['-name']);
    await $('grid.set({ sort: [] })'); await settle();

    // filters
    const find = async (name, text) => { await click(...await spot(`[aria-label="Filter ${name}"]`), { n: 3 }); await type(text); await press('Enter'); };
    await find('Price', '10..50');
    is('a range', await $('grid.settings.filter'), { price: { min: 10, max: 50 } });
    is('what is left', await $(`document.querySelector('.gn-foot span').textContent`), '164 of 2,000 rows');
    await find('Sector', '=Tech');
    is('and a text', [await $('grid.settings.filter.sector'), (await keys(2))], [{ has: ['Tech'] }, ['R14', 'R82']]);
    await find('Size', 'abc');
    is('what makes no sense', await $(`[document.querySelector('[aria-label="Filter Size"]').classList.contains('gn-bad'), 'size' in grid.settings.filter]`), [true, false]);
    await press('Escape');
    await title('Country', { button: 'right' }); await item('Filter');
    is('a list of values', await $(`[...document.querySelectorAll('.gn-list label')].map((l) => l.textContent)`), ['(all)', 'Chile667', 'Japan666', 'Norway667']);
    await click(...await spot('.gn-list label', 'Chile'));
    is('without one', await $('grid.settings.filter.country'), { has: ['Japan', 'Norway'] });
    await press('Escape');
    is('Escape closes it', await $(`document.querySelectorAll('.gn-popup').length`), 0);
    await $(`grid.set({ filter: {}, search: 'company 19 bank' })`); await settle();
    is('the search', await keys(3), ['R193', 'R197', 'R1193']);
    await $(`grid.set({ search: '' })`); await settle();

    // selecting
    const box = async (key) => { const [, y] = await cellAt(key, 'id'); return [17, y]; };
    await click(...await box('R1'));
    await click(...await box('R4'), { modifiers: SHIFT });
    is('boxes', await $('grid.selected()'), ['R1', 'R2', 'R3', 'R4']);
    await click(...await box('R2'));
    is('one less', await $('grid.selected()'), ['R1', 'R3', 'R4']);
    is('it is heard', await heard().then((x) => x.filter((y) => y.startsWith('picked'))), ['picked 1', 'picked 4', 'picked 3']);
    await click(17, (await spot('.gn-title', 'ID'))[1]);
    is('all of them', await $('grid.selected().then((s) => s.length)'), 2000);
    await click(17, (await spot('.gn-title', 'ID'))[1]);
    is('and none', await $('grid.selected()'), []);
    await cell('R5', 'id'); await press(' ');
    is('Space', await $('grid.selected()'), ['R5']);

    // ranges
    await drag(await cellAt('R1', 'price'), await cellAt('R3', 'size'));
    is('a range is copied', await $('grid.copy()'), '37\t1\r\n74\t2\r\n111\t3');
    await sleep(250);
    is('and added up', await $(`document.querySelectorAll('.gn-foot span')[2].textContent`), 'Cells 6   Sum 228   Average 38   Lowest 1   Highest 111');
    await cell('R6', 'price', { modifiers: CTRL });
    is('and one more', [await $(`document.querySelectorAll('.gn-range:not([hidden])').length`), await $('grid.copy(true)')], [2, 'Price\tSize\r\n37\t1\r\n74\t2\r\n111\t3\r\nPrice\r\n222']);
    await cell('R1', 'name'); await press('ArrowDown', SHIFT); await press('ArrowRight', SHIFT);
    is('by keys', await $('grid.copy()'), 'Company 1\tBanks\r\nCompany 2\tTech');

    // filling
    await drag(await cellAt('R1', 'size'), await cellAt('R2', 'size'));
    await drag(await spot('.gn-handle'), await cellAt('R6', 'size'));
    is('a series', (await $(`grid.get(['R3', 'R4', 'R5', 'R6', 'R7'])`)).map((r) => r.size), [3, 4, 5, 6, 7]);
    await $(`grid.update([{ id: 'R2', size: 11 }])`); await settle();
    await drag(await cellAt('R1', 'size'), await cellAt('R2', 'size'));
    await drag(await spot('.gn-handle'), await cellAt('R5', 'size'));
    is('in steps of ten', (await $(`grid.get(['R3', 'R4', 'R5', 'R6'])`)).map((r) => r.size), [21, 31, 41, 6]);
    await press('z', CTRL);
    is('undone', (await $(`grid.get(['R3', 'R4', 'R5'])`)).map((r) => r.size), [3, 4, 5]);
    await press('y', CTRL);
    is('done again', (await $(`grid.get(['R3', 'R4', 'R5'])`)).map((r) => r.size), [21, 31, 41]);
    await press('z', CTRL);
    await drag(await cellAt('R1', 'name'), await cellAt('R3', 'name'));
    await press('d', CTRL);
    is('Ctrl+D', (await $(`grid.get(['R1', 'R2', 'R3', 'R4'])`)).map((r) => r.name), ['Company 1', 'Company 1', 'Company 1', 'Company 4']);
    await press('Delete');
    is('Delete', (await $(`grid.get(['R1', 'R3'])`)).map((r) => r.name), [null, null]);
    await type('All'); await press('Enter', CTRL);
    is('Ctrl+Enter', (await $(`grid.get(['R1', 'R2', 'R3', 'R4'])`)).map((r) => r.name), ['All', 'All', 'All', 'Company 4']);
    await cell('R7', 'name');
    await $(`grid.paste('One\\tBanks\\r\\n"T ""w"" o"\\tNowhere')`); await settle();
    is('pasted', (await $(`grid.get(['R7', 'R8'])`)).map((r) => [r.name, r.sector]), [['One', 'Banks'], ['T "w" o', 'Nowhere']]);
    await cell('R9', 'price'); await $(`grid.paste('-5')`); await settle();
    is('nothing that is wrong', (await row('R9')).price, 333);

    // editors
    await cell('R1', 'price'); await type('-3'); await press('Enter');
    is('what is wrong stays open', await $(`[document.activeElement.value, document.activeElement.title]`), ['-3', 'A price is never below 0']);
    await press('Escape');
    await cell('R1', 'active');
    is('a box is flipped', (await row('R1')).active, false);
    await press(' ');
    is('and by Space', (await row('R1')).active, true);
    await cell('R1', 'since'); await press('F2');
    is('a date', await $(`[document.activeElement.type, document.activeElement.value]`), ['date', '2020-02-02']);
    await $(`document.activeElement.value = '2021-05-06'`); await press('Enter');
    is('another date', (await row('R1')).since, Date.UTC(2021, 4, 6));
    await cell('R1', 'note'); await press('Enter');
    is('a long text', await $('document.activeElement.tagName'), 'TEXTAREA');
    await type('a'); await press('Enter', SHIFT); await type('b'); await press('Enter');
    is('with two lines', (await row('R1')).note.replace('\r', ''), 'a\nb');
    is('page and data agree', await $(`grid.cell('R1', 'since').text`), '2021-05-06');
    // an input method, which only Chrome can be told to use
    if (!firefox) {
      await cell('R10', 'name');
      await tab.send('Input.imeSetComposition', { text: 'に', selectionStart: 1, selectionEnd: 1 }); await settle();
      await tab.send('Input.imeSetComposition', { text: 'にほ', selectionStart: 2, selectionEnd: 2 }); await settle();
      is('composing opens the editor', await $(`[document.activeElement.className, document.activeElement.value]`), ['gn-edit', 'にほ']);
      await tab.send('Input.insertText', { text: '日本' }); await settle(); await press('Enter');
      is('and it is taken', (await row('R10')).name, '日本');
    }

    // holding changes back
    await $('grid.hold(); edits.length = 0');
    await cell('R3', 'price'); await type('7'); await press('Enter'); await cell('R4', 'price'); await type('8'); await press('Enter');
    is('held', [await $('edits.length'), (await row('R3')).price], [0, 7]);
    await $('grid.rollback()'); await settle();
    is('taken back', [(await row('R3')).price, (await row('R4')).price], [111, 148]);
    await $('grid.hold()'); await cell('R3', 'price'); await type('9'); await press('Enter');
    await $('grid.commit()'); await settle();
    is('committed', [await $('edits'), (await row('R3')).price], [[{ key: 'R3', column: 'price', value: 9, old: 111 }], 9]);

    // the context menu, and grouping by dragging
    await cell('R3', 'price', { button: 'right' });
    is('its menu', (await $(`[...document.querySelectorAll('.gn-item')].map((e) => e.firstChild.nextSibling.textContent)`)).slice(0, 4), ['Copy', 'Copy with titles', 'Cut', 'Paste']);
    await press('Escape');
    is('the keys are back', await $(`document.activeElement.classList.contains('gn-idle')`), true);
    await drag(await spot('.gn-title', 'Sector'), await spot('.gn-zone'));
    is('grouped by dragging', [await $('grid.settings.group'), await keys(4)], [['sector'], ['Energy', 'Banks', 'Tech', 'Health']]);
    await $(`document.querySelector('.gn-chip button').focus()`);
    await click(...await spot('.gn-chip button'));
    is('the focus stays in the bar', await $(`document.activeElement.getAttribute('aria-label')`), 'Drag a column here to group by it');
    is('and not any more', await $('grid.settings.group'), []);

    // state, files, tooltips, theme
    await $(`grid.set({ sort: '-price' }); grid.column('note', { hidden: true }); globalThis.kept = grid.save(); grid.set({ sort: [] }); grid.column('note', { hidden: false }); grid.restore(kept)`); await settle();
    is('restored', [await $('grid.settings.sort'), await $(`grid.shown().includes('note')`)], [['-price'], false]);
    is('CSV', (await $('grid.csv()')).split('\r\n').slice(0, 3), [',,Where,,Numbers,,,', 'ID,Company,Sector,Country,Price,Size,Since,Active', 'R27,Company 27,Health,Norway,499,27,2020-04-28,true']);
    is('Excel', await $(`grid.excel().then(async (b) => [new Uint8Array(await b.arrayBuffer()).slice(0, 2).join(), b.size > 50000])`), ['80,75', true]);
    await $(`grid.set({ sort: [] }); grid.column('note', { hidden: false })`); await settle();
    const [tx, ty] = await cellAt('R10', 'note');
    await mouse('mouseMoved', tx, ty, { button: 'none', buttons: 0 }); await sleep(800);
    is('a tip for what does not fit', await $(`document.querySelector('.gn-tip')?.textContent.slice(0, 18)`), 'Pays its dividends');
    await $(`grid.theme('dark')`); await settle();
    is('dark', await $(`getComputedStyle(grid.element).backgroundColor`), 'rgb(23, 27, 32)');
    // on the titles by keys
    await cell('R0', 'name'); await press('ArrowUp');
    is('up to the titles', await $('document.activeElement.textContent.slice(0, 7)'), 'Company');
    await press('ArrowRight', SHIFT);
    is('Shift moves', (await $('grid.shown()')).slice(0, 3), ['id', 'sector', 'name']);
    await press('Enter');
    is('Enter sorts', await $('grid.settings.sort'), ['name']);
    await press('ArrowDown');
    is('and down to the cells', await $(`document.activeElement.classList.contains('gn-idle')`), true);
  }),

  on('groups', async ({ is, $, click, cell, keys, press, type, row, spot, drag, settle }) => {
    is('groups', await keys(5), ['Energy', 'Norway', 'Chile', 'Japan', 'Banks']);
    const said = async () => { await sleep(150); return (await $(`document.querySelector('.gn-said').textContent`)).replace('\u200b', ''); };
    await $(`document.querySelector('.gn-edit').focus()`);
    await press('ArrowDown'); await press('ArrowDown');
    is('a group is said', await said(), 'Group: Norway, closed, row 2 of 16');
    await press('Enter');
    is('opening is said', await said(), 'open');
    await press('Enter');
    is('and closing', await said(), 'closed');
    await $(`document.querySelector('.gn-chip button').focus()`); await press('Enter');
    is('the focus goes to the next chip', [await $('grid.settings.group'), await $(`document.activeElement.getAttribute('aria-label')`)], [['country'], 'Take Country out']);
    await $(`grid.set({ group: ['sector', 'country'] })`); await settle();
    const line = async (n) => (await $(`document.querySelector('.gn-scroll').getBoundingClientRect().y`)) + 28 * n + 14;
    await click(34 + 16 + 16, await line(1));
    is('a click opens one', (await keys(4)), ['Energy', 'Norway', 'R0', 'R12']);
    await $(`document.querySelector('.gn-scroll').scrollTop = 28 * 40`); await settle();
    is('its groups stay', await $(`document.querySelector('.gn-stuck').offsetHeight`), 56);
    is('at the top', await $(`document.querySelector('.gn-stuck').style.display`), 'block');
    await click(120, await line(1));
    is('a click on one goes to it', await $(`document.querySelector('.gn-scroll').scrollTop`), 0);
    // over the totals
    const at = await $(`(() => { const p = [...document.querySelectorAll('.gn-title')].find((e) => e.textContent.startsWith('Size')).getBoundingClientRect(); return p.x + p.width / 2; })()`);
    await click(at, await line(1)); await type('8064'); await press('Enter');
    is('a total is shared out', (await $('grid.lines(1, 3)')).map((l) => l.values.size), [8064, 0, 24]);
    await click(66, await line(1), {});
    await click(17, await line(1));
    // each row says how deep it is, whether it is open and whether it is selected, all as one tree
    if (body === 'html') {
      const { values, apart, ...said } = await $(`(() => { const all = [...document.querySelectorAll('.gn-line:not([hidden])')].filter((e) => e.textContent), of = (e) => ['level', 'expanded', 'selected'].map((k) => e.getAttribute('aria-' + k)).join(); return { role: document.querySelector('.gridnext').getAttribute('role'), values: all.map(of), apart: all.filter((e) => [...e.querySelectorAll('[role=gridcell]')].length > 0 && !(Number(e.getAttribute('aria-rowindex')) > 1 && Number(e.getAttribute('aria-rowindex')) <= Number(document.querySelector('.gridnext').getAttribute('aria-rowcount')))).map(of) }; })()`);
      is('a tree', said, { role: 'treegrid' });
      is('levels said', [values.some((v) => /^1,(true|false),/.test(v)), values.some((v) => /^2,/.test(v)), values.some((v) => /,true$/.test(v)), apart], [true, true, true, []]);
    }
    is('a group is selected', await $('grid.selected().then((s) => s.length)'), 167);
    is('its parent half', await $(`document.querySelector('.gn-title input').indeterminate`), true);
    is('the panel', await $(`[...document.querySelectorAll('.gn-side li')].length`), 9);
    await click(...await spot('.gn-side .gn-check', 'Company'));
    is('hides a column', await $(`grid.shown().includes('name')`), false);
    await drag(await spot('.gn-side li', 'Country'), await spot('.gn-side .gn-zone', 'Make'));
    is('pivots by dragging', [await $('grid.settings.pivot'), (await $('grid.shown()')).slice(0, 3)], [['country'], ['(group)', 'Chile|price', 'Chile|size']]);
    await $(`grid.set({ pivot: [], group: ['country'], open: 0 })`); await settle();
    is('grouped otherwise', await keys(3), ['Norway', 'Chile', 'Japan']);
    await $('grid.unfold(true)'); await settle();
    is('all open', (await keys(3)), ['Norway', 'R0', 'R3']);
    await $(`grid.scrollTo('R1999')`); await settle();
    is('goes to a row', await $(`grid.cell('R1999', 'id') !== null`), true);
    is('grand total in the file', (await $(`grid.set({ group: ['sector'], open: 0 }); grid.csv()`)).split('\r\n').length, 6);
    await click(...await spot('.gn-tabs button', 'Filters'));
    is('the filters panel', await $(`document.querySelectorAll('.gn-side details').length`), 9);
    await click(...await spot('.gn-side summary', 'Sector')); await sleep(100);
    await click(...await spot('.gn-side .gn-list label', 'Banks'));
    is('filters', [await $('grid.settings.filter.sector.has'), await keys(3)], [['Energy', 'Health', 'Tech'], ['Energy', 'Tech', 'Health']]);
    void row; void cell;
  }),

  on('pivot', async ({ is, $, keys, settle, click, spot }) => {
    is('columns of a pivot', await $('grid.shown()'), ['(group)', 'Chile|price', 'Chile|size', 'Japan|price', 'Japan|size', 'Norway|price', 'Norway|size']);
    is('their values', (await $('grid.lines(0, 0)'))[0].values['Japan|size'], 3968);
    await click(...await $(`(() => { const t = [...document.querySelectorAll('.gn-title')].filter((e) => e.textContent.startsWith('Size'))[1].getBoundingClientRect(); return [t.x + t.width / 2, t.y + 17]; })()`));
    is('sorted by one', [await $('grid.settings.sort'), await keys(4)], [['Japan|size'], ['Energy', 'Tech', 'Health', 'Banks']]);
    await $(`grid.update([{ id: 'new', sector: 'Energy', country: 'Peru', price: 4, size: 5 }])`); await settle();
    is('a new one', (await $('grid.shown()')).slice(-2), ['Peru|price', 'Peru|size']);
    await $(`grid.set({ totals: { size: 'sum' } })`); await settle();
    is('one total', [await $('grid.shown()'), await $(`document.querySelectorAll('.gn-over').length`)], [['(group)', 'Chile|size', 'Japan|size', 'Norway|size', 'Peru|size'], 0]);
    void spot;
  }),

  on('drag', async ({ is, $, cellAt, drag, keys, click, heard, press, cell, settle }) => {
    const grip = async (key, dy = 0) => { const [, y] = await cellAt(key, 'id'); return [8, y + dy]; };
    await drag(await grip('R1'), await grip('R4', 10));
    is('a row is dragged', await keys(5), ['R0', 'R2', 'R3', 'R4', 'R1']);
    await click(29, (await grip('R2'))[1]); await click(29, (await grip('R3'))[1]);
    await drag(await grip('R3'), await grip('R0', -10));
    is('and two', await keys(5), ['R2', 'R3', 'R0', 'R4', 'R1']);
    await click(48 + 15, (await grip('R3'))[1]);
    is('details open', [await $(`document.querySelector('.gn-detail').textContent`), await $(`document.querySelector('.gn-detail').getBoundingClientRect().height`)], ['All about R3', 112]);
    is('below their row', await $(`Math.round(document.querySelector('.gn-detail').getBoundingClientRect().y - grid.cell('R3', 'id').rect.bottom)`), 0);
    await cell('R3', 'id'); await press('ArrowDown');
    is('keys pass them', await $(`grid.cell('R0', 'id').rect.y - 1 < document.querySelector('.gn-ring').getBoundingClientRect().y`), true);
    await $(`document.querySelector('.gn-scroll').scrollTop = 28 * 3 + 14`); await settle();
    is('half of them', await $(`Math.round(document.querySelector('.gn-detail').getBoundingClientRect().y - document.querySelector('.gn-scroll').getBoundingClientRect().y)`), -42);
    await $(`document.querySelector('.gn-scroll').scrollTop = 0`); await settle();
    await click(48 + 15, (await grip('R3'))[1]);
    is('and close', [await $(`document.querySelector('.gn-detail')`), (await heard()).filter((x) => / R3$/.test(x))], [null, ['open R3', 'close R3']]);
  }),

  on('tree', async ({ is, $, keys, drag, settle, row }) => {
    is('a tree', await keys(5), ['R0', 'R1', 'R4', 'R13', 'R14']);
    const y0 = await $(`document.querySelector('.gn-scroll').getBoundingClientRect().y`);
    await drag([8, y0 + 3 * 28 + 14], [8, y0 + 1 * 28 + 14]);
    is('into another row', (await row('R13')).boss, 'R1');
    await $(`grid.unfold(1)`); await settle();
    is('one level', await keys(5), ['R0', 'R1', 'R2', 'R3']);
    await $(`grid.set({ filter: { name: { contains: 'company 39' } } }); grid.unfold(true)`); await settle();
    is('filtered, with the way there', await keys(9), ['R0', 'R3', 'R12', 'R39']);
  }),

  on('pages', async ({ is, $, keys, click, spot, press, cell, settle }) => {
    is('a page', [await $(`document.querySelector('.gn-pages span').textContent`), (await keys(99)).length], ['Page 1 of 100', 20]);
    await click(...await spot('[aria-label="Next page"]'));
    is('the next', [await $(`document.querySelector('.gn-pages span').textContent`), (await keys(1))], ['Page 2 of 100', ['R20']]);
    await click(...await spot('[aria-label="Last page"]'));
    is('the last', await keys(1), ['R1980']);
    await $(`grid.set({ filter: { sector: { has: ['Tech'] } } })`); await settle();
    is('fewer', await $(`document.querySelector('.gn-pages span').textContent`), 'Page 25 of 25');
    void press; void cell;
  }),

  on('remote', async ({ is, $, keys, click, settle, cell, press, row, type }) => {
    await sleep(60); await settle();
    is('groups of a server', await keys(4), ['Energy', 'Banks', 'Tech', 'Health']);
    const y0 = await $(`document.querySelector('.gn-scroll').getBoundingClientRect().y`);
    await click(34 + 16, y0 + 28 + 14); await sleep(60); await settle();
    is('one opens', (await $('grid.lines(0, 3)')).map((l) => l.key ?? l.group.key), ['Energy', 'Banks', 'R1', 'R5']);
    is('what it asked for', await $(`(({ first, count, by, path }) => ({ first, count, by, path }))(queries.at(-2))`), { first: 0, count: 50, by: null, path: ['Banks'] });
    const before = await $('queries.length');
    await $(`document.querySelector('.gn-scroll').scrollTop = 28 * 300`); await settle(); await sleep(80); await settle();
    is('only what is in view', [(await $('queries.length')) - before, await $(`grid.cell('R1201', 'id') !== null`)], [2, true]);
    is('its group stays', await $(`document.querySelector('.gn-stuck').offsetHeight`), 28);
    await $(`document.querySelector('.gn-scroll').scrollTop = 0; grid.set({ sort: '-price' })`); await settle(); await sleep(80); await settle();
    is('sorted there', await $(`grid.lines(0, 2).then((ls) => ls.map((l) => l.key ?? l.group.key))`), ['Energy', 'Banks', 'R81']);
    await cell('R81', 'price'); await type('5'); await press('Enter');
    is('edited', [(await row('R81')).price, await $('edits.at(-1).value')], [5, 5]);
    await click(17, y0 + 2 * 28 + 14);
    is('selected', await $('grid.selected()'), ['R81']);
  }),
  ]);
} finally {
  await chrome?.close();
  server.close();
}
console.log(bad ? `gridnext parts on ${body}: ${bad} FAILED, ${good} ok` : `gridnext parts on ${body}: ${good} ok`);
process.exit(bad ? 1 : 0);
