import { dollars, get, markets } from './binance';

/** What was traded in each minute, with a list for each column. */
export interface Bars {
  id: string[]; pair: string[]; quote: string[]; hour: string[];
  time: Float64Array; open: Float64Array; high: Float64Array; low: Float64Array; close: Float64Array; change: Float64Array; trades: Float64Array; traded: Float64Array;
}
type Numbers = 'time' | 'open' | 'high' | 'low' | 'close' | 'change' | 'trades' | 'traded';
const NUMBERS: Numbers[] = ['time', 'open', 'high', 'low', 'close', 'change', 'trades', 'traded'];

const MINUTE = 60_000, AT_ONCE = 1000;
/** The exchange takes 3,000 of these questions a minute from one address. This leaves room for the other examples. */
const EVERY = 30, OPEN = 24;
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));

/** Asks Binance for the last minutes of every pair, back in time until there are `rows` of them. Those with the most traded come first. */
export async function history(rows: number, signal: AbortSignal, got: (bars: Bars) => void, say: (text: string) => void): Promise<number> {
  const pairs = await markets(), all = [...pairs.values()].sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0));
  const rates = new Map(all.map((p) => [p.quote, dollars(pairs, p.quote) ?? NaN])), end = Math.floor(Date.now() / MINUTE) * MINUTE;
  let count = 0, asked = 0, given = performance.now(), waiting: { pair: typeof all[0]; bars: any[][] }[] = [], held = 0, until = 0;

  function give(): void {
    const n = Math.min(held, rows - count);
    if (n === 0) return;
    const lists = Object.fromEntries(NUMBERS.map((name) => [name, new Float64Array(n)])) as Record<Numbers, Float64Array>;
    const bars: Bars = { id: new Array(n), pair: new Array(n), quote: new Array(n), hour: new Array(n), ...lists };
    let i = 0;
    for (const { pair, bars: some } of waiting) for (const [time, o, h, l, c, , , traded, trades] of some) {
      if (i === n) break;
      const open = Number(o), close = Number(c);
      bars.id[i] = String(count + i);
      bars.pair[i] = pair.name;
      bars.quote[i] = pair.quote;
      bars.hour[i] = HOURS[Math.floor(time / 3_600_000) % 24];
      lists.time[i] = time; lists.open[i] = open; lists.high[i] = Number(h); lists.low[i] = Number(l); lists.close[i] = close;
      lists.change[i] = open > 0 ? (close / open - 1) * 100 : 0; lists.trades[i] = trades; lists.traded[i] = Number(traded) * rates.get(pair.quote)!;
      i++;
    }
    waiting = [];
    held = 0;
    count += n;
    got(bars);
  }
  const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  /** One question at a time, until there is enough. Several of these run at once. */
  async function worker(): Promise<void> {
    while (count + held < rows && !signal.aborted) {
      const at = asked++, pair = all[at % all.length], to = end - Math.floor(at / all.length) * AT_ONCE * MINUTE;
      // back far enough that no pair was there yet
      if (at / all.length > 5000) return;
      for (let tries = 0; ; tries++) {
        const now = performance.now(), turn = until = Math.max(now, until + EVERY);
        if (turn > now) await sleep(turn - now);
        if (signal.aborted) return;
        try {
          const bars = await get(`klines?symbol=${pair.id}&interval=1m&limit=${AT_ONCE}&startTime=${to - AT_ONCE * MINUTE}&endTime=${to - 1}`, signal);
          if (bars.length > 0) { waiting.push({ pair, bars }); held += bars.length; }
          break;
        } catch (e) {
          if (signal.aborted) return;
          if (tries === 3) throw e;
          // it said that this is too much, or it did not answer: nobody asks for a while
          const wait = 15_000 * (tries + 1);
          until = Math.max(until, performance.now() + wait);
          say(`Binance did not answer. Asking again in ${wait / 1000} seconds.`);
        }
      }
      if (held >= 25_000 || performance.now() - given > 500) { given = performance.now(); give(); }
    }
  }
  await Promise.all(Array.from({ length: OPEN }, worker));
  if (!signal.aborted) give();
  return count;
}
