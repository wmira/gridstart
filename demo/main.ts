import type { GridApi } from 'gridstart';
import * as budget from './examples/budget';
import * as details from './examples/details';
import * as live from './examples/live';
import * as pivot from './examples/pivot';
import * as server from './examples/server';
import * as tree from './examples/tree';
import type { Page } from './examples/page';
import { stream } from './market';

/** The source of each example by its id, put in when the page is built. */
declare const SOURCES: Record<string, string>;

interface Example { id: string; name: string; hint: string; start(host: HTMLElement, page: Page): GridApi<any> }
const EXAMPLES: Example[] = [
  { id: 'live', name: 'Live prices', hint: 'These are 100,000 option contracts, sorted by profit as it changes. Turn up the slider, then scroll, sort, group or filter while they move.', ...live },
  { id: 'pivot', name: 'Pivot', hint: 'The same live contracts, summed up by desk. Click a header to sort by it, or pick other columns to sum up by.', ...pivot },
  { id: 'budget', name: 'Editing', hint: 'Type into any month, or over a team’s total to share it out among its lines. Drag the corner of a selection to fill, and copy to or from a spreadsheet.', ...budget },
  { id: 'tree', name: 'Tree', hint: 'The files gridstart is made of, with lines and sizes added up by folder. Try a filter: folders keep only what matches.', ...tree },
  { id: 'server', name: 'Server rows', hint: 'A pretend server holds 200,000 parcels and takes a moment to answer. Open a carrier and scroll: only the rows you get to are loaded.', ...server },
  { id: 'details', name: 'Details', hint: 'Open an order to see its parts in a grid of their own. The Excel file gets them too.', ...details },
];
const RATES = [0, 100, 1_000, 5_000, 10_000, 50_000, 100_000, 200_000];

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const [feed, throttle, controls, note, dialog] = [$('feed'), $<HTMLInputElement>('throttle'), $('controls'), $('note'), $<HTMLDialogElement>('code')];
const tabs = document.querySelector<HTMLElement>('.slots')!;
const whole = new Intl.NumberFormat('en');

// ── the slider ───────────────────────────────────────────────────────────────────────────────

let rate = 0, sent = 0;
function setRate(step: number): void {
  rate = RATES[step];
  throttle.value = String(step);
  throttle.style.setProperty('--at', `${(step / (RATES.length - 1)) * 100}%`);
  throttle.setAttribute('aria-valuetext', rate === 0 ? 'Stopped' : `${whole.format(rate)} a second`);
  $('rate').textContent = rate === 0 ? 'Stopped' : whole.format(rate);
}
throttle.oninput = () => setRate(Number(throttle.value));
setRate(matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 4);

// ── how long the frames take ─────────────────────────────────────────────────────────────────

const canvas = $<HTMLCanvasElement>('frames');
const frames: number[] = [];
let last = 0, second: number[] = [], shownAt = 0, sentThen = 0;
function draw(now: number): void {
  requestAnimationFrame(draw);
  const took = now - last;
  last = now;
  // the first frame, and those after the page was hidden, say nothing
  if (took > 1000 || feed.hidden) { second = []; shownAt = now; sentThen = sent; return; }
  frames.push(took);
  second.push(took);
  const scale = devicePixelRatio, w = Math.round(canvas.clientWidth * scale), h = Math.round(canvas.clientHeight * scale);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const step = 4 * scale, room = Math.floor(w / step);
  while (frames.length > room) frames.shift();
  const c = canvas.getContext('2d')!;
  c.clearRect(0, 0, w, h);
  // the full height is a tenth of a second
  frames.forEach((ms, i) => { c.fillStyle = ms > 50 ? '#ff6b61' : '#f7f8f8'; const tall = Math.max(scale, Math.min(1, ms / 100) * h); c.fillRect(w - (frames.length - i) * step, h - tall, 3 * scale, tall); });
  if (now - shownAt < 1000) return;
  $('stats').textContent = `${Math.round((second.length * 1000) / (now - shownAt))} frames a second, slowest ${Math.round(Math.max(...second))} ms`;
  feed.dataset.sent = String(Math.round(((sent - sentThen) * 1000) / (now - shownAt)));
  second = [];
  shownAt = now;
  sentThen = sent;
}
requestAnimationFrame(draw);

// ── the examples ─────────────────────────────────────────────────────────────────────────────

let api: GridApi<any> | null = null;
let stop: (() => void) | null = null;
let current: Example;

function button(label: string, act: () => void): void {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.onclick = act;
  controls.append(b);
}
const page: Page = {
  wide: innerWidth > 760,
  button,
  choice(label, options, value, change) {
    const l = document.createElement('label'), s = document.createElement('select');
    for (const [v, shown] of options) s.add(new Option(shown, v, false, v === value));
    s.onchange = () => change(s.value);
    l.append(label, s);
    controls.append(l);
  },
  note(text) { note.textContent = text; },
  feed(update) { feed.hidden = false; stop = stream(() => rate, update, (n) => { sent += n; }); },
};

function open(example: Example): void {
  stop?.();
  stop = null;
  api?.destroy();
  $('grid').replaceChildren();
  controls.replaceChildren();
  note.textContent = '';
  feed.hidden = true;
  current = example;
  $('hint').textContent = example.hint;
  for (const t of tabs.children as Iterable<Element> & HTMLCollection) {
    const on = (t as HTMLElement).dataset.id === example.id;
    t.setAttribute('aria-selected', String(on));
    (t as HTMLElement).tabIndex = on ? 0 : -1;
    if (on) { $('panel').setAttribute('aria-labelledby', t.id); t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }
  api = example.start($('grid'), page);
  button('Show code', () => {
    $('code-title').textContent = `${current.name}: examples/${current.id}.ts`;
    dialog.querySelector('code')!.textContent = SOURCES[current.id];
    dialog.showModal();
    dialog.querySelector('pre')!.scrollTop = 0;
  });
  // for a look from the console
  Object.assign(globalThis, { api });
}

for (const example of EXAMPLES) {
  const t = document.createElement('button');
  Object.assign(t, { type: 'button', id: `tab-${example.id}`, textContent: example.name, onclick: () => { location.hash = example.id; } });
  t.setAttribute('role', 'tab');
  t.setAttribute('aria-controls', 'panel');
  t.dataset.id = example.id;
  tabs.append(t);
}
tabs.onkeydown = (e) => {
  const to = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (to === undefined) return;
  const next = EXAMPLES[(EXAMPLES.indexOf(current) + to + EXAMPLES.length) % EXAMPLES.length];
  location.hash = next.id;
  $(`tab-${next.id}`).focus();
};
const wanted = () => EXAMPLES.find((x) => x.id === location.hash.slice(1)) ?? EXAMPLES[0];
addEventListener('hashchange', () => { if (wanted() !== current) open(wanted()); });
open(wanted());

$('close').onclick = () => dialog.close();
dialog.onclick = (e) => { if (e.target === dialog) dialog.close(); };
$('copy').onclick = async () => {
  await navigator.clipboard.writeText(SOURCES[current.id]);
  $('copy').textContent = 'Copied';
  setTimeout(() => { $('copy').textContent = 'Copy'; }, 1500);
};
