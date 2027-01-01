import { createGrid } from 'gridnext';
import type { Page } from '../examples/page';
import { roboto } from './look';

const PLACES: Record<string, string[]> = { Africa: ['Ghana', 'Kenya', 'Morocco'], Americas: ['Brazil', 'Canada', 'Mexico'], Asia: ['India', 'Japan', 'Philippines'], Europe: ['France', 'Norway', 'Poland'] };
const REGIONS = Object.keys(PLACES), PRODUCTS = ['Backpacks', 'Boots', 'Lamps', 'Maps', 'Ropes', 'Stoves', 'Tents'], CHANNELS = ['Online', 'Partner', 'Shop'];
const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });

/** A list for each column. Rows as objects work too, but take more memory. */
function sales(n: number) {
  let seed = 11;
  const pick = (to: number) => Math.floor(((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * to);
  const text = () => new Array<string>(n);
  const lists = { id: text(), region: text(), country: text(), product: text(), channel: text(), year: text(), quarter: text(), units: new Float64Array(n), revenue: new Float64Array(n) };
  for (let i = 0; i < n; i++) {
    const region = REGIONS[pick(4)], units = 1 + pick(40);
    lists.id[i] = `S${i}`; lists.region[i] = region; lists.country[i] = PLACES[region][pick(3)]; lists.product[i] = PRODUCTS[pick(7)]; lists.channel[i] = CHANNELS[pick(3)];
    lists.year[i] = String(2022 + pick(5)); lists.quarter[i] = `Q${1 + pick(4)}`; lists.units[i] = units; lists.revenue[i] = units * (8 + pick(200));
  }
  return lists;
}

export function start(host: HTMLElement, page: Page) {
  // phones have less memory
  const rows = page.wide ? 1_000_000 : 200_000;
  let over = false;
  const grid = createGrid(host, {
    key: 'id',
    theme: roboto(),
    columns: {
      id: { title: 'Sale' }, region: { title: 'Region' }, country: { title: 'Country' }, product: { title: 'Product' }, channel: { title: 'Channel' }, year: { title: 'Year' }, quarter: { title: 'Quarter' },
      units: { type: 'number', title: 'Units' },
      revenue: { type: 'number', title: 'Revenue', width: 125, total: 'sum', format: (v) => whole.format(v) },
    },
    groups: { title: 'Sales', pin: 'left' },
    group: ['region', 'country'],
    pivot: ['year'],
    sort: ['region', 'country'],
    open: 1,
    grand: true,
    menu: true,
    side: page.wide,
    empty: 'Making up sales…',
  });

  /** Does something to all rows, and says how long it was until the result was on screen. */
  async function time(what: string, act: () => void): Promise<void> {
    const began = performance.now();
    act();
    await grid.settled();
    if (!over) page.note(`${what}: ${whole.format(performance.now() - began)} ms for ${whole.format(rows)} rows, until it was on screen.`);
  }
  const by = page.choice('Rows by', [['region,country', 'Region, country'], ['product', 'Product'], ['product,country', 'Product, country'], ['channel,product,country', 'Channel, product, country']], 'region,country', (v) => time('New rows', () => grid.set({ group: v.split(',') })));
  const across = page.choice('Columns by', [['year', 'Year'], ['year,quarter', 'Year, quarter'], ['channel', 'Channel'], ['product', 'Product']], 'year', (v) => time('New columns', () => grid.set({ pivot: v.split(',') })));
  let large = false;
  const filter = page.button('Only large orders', () => {
    large = !large;
    filter.textContent = large ? 'All orders' : 'Only large orders';
    time(large ? 'Filter' : 'No filter', () => grid.set({ filter: large ? { units: { over: 30 } } : {} }));
  });

  const lock = (on: boolean) => { for (const s of [by, across, filter]) s.disabled = on; };
  lock(true);
  page.note(`Making up ${whole.format(rows)} sales…`);
  // lets the page show that before it gets to work
  setTimeout(async () => {
    if (over) return;
    const data = sales(rows);
    await time('Loading and first pivot', () => grid.update(data));
    if (!over) lock(false);
  }, 60);
  return { destroy() { over = true; grid.destroy(); } };
}
