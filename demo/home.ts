import { createGrid } from 'gridnext';
import { changes, contracts } from './market';
import { follow } from './next/near';

const host = document.getElementById('grid')!, hold = document.getElementById('hold') as HTMLButtonElement, said = document.getElementById('said')!;
const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
const upOrDown = (v: number) => (v > 0 ? '#1f7a4d' : v < 0 ? '#bb1f25' : undefined);

const near = follow();
const grid = createGrid(host, {
  key: 'id',
  drawn: near.drawn,
  data: contracts(),
  columns: {
    id: { title: 'Contract', width: 190, pin: innerWidth > 760 ? 'left' : undefined },
    pnl: { type: 'number', title: 'Profit', flex: 1, min: 110, format: (v) => whole.format(v), color: upOrDown },
    last: { type: 'number', title: 'Last', flex: 1, min: 90, format: (v) => v.toFixed(2), flash: true },
    change: { type: 'number', title: 'Change', flex: 1, min: 90, format: (v) => `${v.toFixed(2)}%`, color: upOrDown },
    volume: { type: 'number', title: 'Volume', flex: 1, min: 90, format: (v) => whole.format(v) },
    sector: { title: 'Sector', flex: 1, min: 90 },
    desk: { title: 'Desk', flex: 1, min: 90 },
  },
  sort: '-pnl',
  menu: true,
});

// nothing moves while nobody sees it, and at first not for those who asked for less motion
let going = !matchMedia('(prefers-reduced-motion: reduce)').matches, seen = false, then = 0, second = 0, frames = 0;
new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(host);
function show(): void { hold.textContent = going ? 'Stop the prices' : 'Start the prices'; if (!going) said.textContent = ''; }
hold.onclick = () => { going = !going; second = 0; show(); };
show();
requestAnimationFrame(function frame(now) {
  requestAnimationFrame(frame);
  const took = now - then;
  then = now;
  // after a pause, what was missed is not made up for
  if (!going || !seen || took > 500) { second = 0; return; }
  grid.update(changes(Math.round(took * 10), near.of(grid)));
  if (second === 0) { second = now; frames = 0; return; }
  frames++;
  if (now - second < 1000) return;
  const text = `${Math.round((frames * 1000) / (now - second))} frames a second`;
  if (said.textContent !== text) said.textContent = text;
  second = now;
  frames = 0;
});
