import { createGrid } from 'gridnext';
import { changes, contracts } from './market';
import { follow } from './next/near';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const host = $('grid'), hold = $<HTMLButtonElement>('hold'), said = $('said'), slider = $<HTMLInputElement>('rate'), many = $('many');
const RATES = [1_000, 5_000, 10_000, 50_000, 100_000, 200_000];
const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
const upOrDown = (v: number) => (v > 0 ? '#1f7a4d' : v < 0 ? '#bb1f25' : undefined);

const near = follow(), narrow = innerWidth < 760;
const grid = createGrid(host, {
  key: 'id',
  drawn: near.drawn,
  data: contracts(),
  columns: {
    id: { title: 'Contract', width: narrow ? 154 : 190, pin: narrow ? undefined : 'left' },
    pnl: { type: 'number', title: 'Profit', flex: 1, min: narrow ? 74 : 110, format: (v) => whole.format(v), color: upOrDown },
    last: { type: 'number', title: 'Last', flex: 1, min: narrow ? 74 : 90, format: (v) => v.toFixed(2), flash: true },
    change: { type: 'number', title: 'Change', flex: 1, min: 90, format: (v) => `${v.toFixed(2)}%`, color: upOrDown },
    volume: { type: 'number', title: 'Volume', flex: 1, min: 90, format: (v) => whole.format(v) },
    position: { type: 'number', title: 'Position', flex: 1, min: 90, format: (v) => whole.format(v) },
    sector: { title: 'Sector', flex: 1, min: 90 },
    desk: { title: 'Desk', flex: 1, min: 90 },
    expiry: { title: 'Expiry', flex: 1, min: 90 },
  },
  sort: '-pnl',
  theme: { font: '13px Roboto, system-ui, sans-serif', headFont: '600 13px Roboto, system-ui, sans-serif' },
  menu: true,
});

// nothing moves while nobody sees it, and at first not for those who asked for less motion
let going = !matchMedia('(prefers-reduced-motion: reduce)').matches, seen = false, then = 0, second = 0, frames = 0, rate = 0;
new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(host);
function show(): void { hold.textContent = going ? 'Stop' : 'Start'; if (!going) said.textContent = ''; }
hold.onclick = () => { going = !going; second = 0; show(); };
show();
function turn(): void {
  rate = RATES[Number(slider.value)];
  many.textContent = whole.format(rate);
  slider.setAttribute('aria-valuetext', `${whole.format(rate)} a second`);
  slider.style.setProperty('--at', `${(Number(slider.value) / (RATES.length - 1)) * 100}%`);
}
slider.oninput = () => { turn(); if (!going) hold.click(); };
turn();
requestAnimationFrame(function frame(now) {
  requestAnimationFrame(frame);
  const took = now - then;
  then = now;
  // after a pause, what was missed is not made up for
  if (!going || !seen || took > 500) { second = 0; return; }
  grid.update(changes(Math.round((took * rate) / 1000), near.of(grid)));
  if (second === 0) { second = now; frames = 0; return; }
  frames++;
  if (now - second < 1000) return;
  const text = `${Math.round((frames * 1000) / (now - second))} frames a second`;
  if (said.textContent !== text) said.textContent = text;
  second = now;
  frames = 0;
});
