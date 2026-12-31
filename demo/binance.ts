/** The pairs of the Binance exchange as they trade, for any grid. */
/** A pair of the exchange. `digits` is how many decimals its prices have, `volume` is what was traded in a day in dollars. */
export interface Pair {
  id: string; name: string; quote: string; digits: number; tick: number;
  last: number; open: number; high: number; low: number; change: number; traded: number; volume: number | null;
  bid: number; ask: number; size: number; at: number | null;
}

export interface Hears {
  /** All pairs, at first and whenever the connection had to be made again. */
  all(pairs: Pair[]): void;
  /** One of them changed. */
  one(pair: Pair): void;
  say(text: string): void;
}

// Binance's servers for market data only: they take no key and know nothing of accounts
const REST = 'https://data-api.binance.vision/api/v3', STREAM = 'wss://data-stream.binance.vision/ws';
/** A connection takes 1,024 streams, and each pair has two: its trades, and the best bid and ask. */
const STREAMS = 1000;
const QUOTES = ['USDT', 'USDC', 'FDUSD', 'TUSD', 'USD1', 'BTC', 'ETH', 'BNB', 'TRY', 'EUR', 'BRL', 'JPY', 'MXN', 'ARS', 'COP', 'CZK', 'PLN', 'RON', 'UAH', 'ZAR', 'IDR', 'DOGE', 'TRX', 'XRP', 'SOL', 'DAI', 'GBP', 'AUD', 'EURI', 'U', 'USD', 'RLUSD', 'USDS', 'KZT', 'AED', 'THB'];

const whole = new Intl.NumberFormat('en');
const decimals = (...prices: string[]) => Math.max(...prices.map((p) => p.replace(/\.?0+$/, '').split('.')[1]?.length ?? 0));

/** What one of a currency is in dollars, by way of a pair the exchange has for it. */
export function dollars(pairs: Map<string, Pair>, quote: string): number | null {
  if (/^(USD|FDUSD|TUSD|RLUSD|DAI|U$)/.test(quote)) return 1;
  const last = (id: string) => pairs.get(id)?.last || 0;
  if (last(`${quote}USDT`) > 0) return last(`${quote}USDT`);
  if (last(`USDT${quote}`) > 0) return 1 / last(`USDT${quote}`);
  return last(`BTC${quote}`) > 0 ? last('BTCUSDT') / last(`BTC${quote}`) : null;
}
export async function get(what: string, signal?: AbortSignal): Promise<any[]> {
  const answer = await fetch(`${REST}/${what}`, { signal });
  if (!answer.ok) throw new Error(`Binance answered ${answer.status}`);
  return answer.json();
}
/** All pairs that are traded. */
export async function markets(): Promise<Map<string, Pair>> {
  const all = await get('ticker/24hr'), now = Date.now(), pairs = new Map<string, Pair>();
  // pairs that are not traded any more are still in the list, with an old time or without trades
  for (const x of all) if (x.count > 0 && now - x.closeTime < 3_600_000) {
    const quote = QUOTES.filter((q) => x.symbol.endsWith(q) && x.symbol !== q).sort((a, b) => b.length - a.length)[0] ?? '';
    const base = x.symbol.slice(0, x.symbol.length - quote.length), last = Number(x.lastPrice), open = Number(x.openPrice);
    pairs.set(x.symbol, { id: x.symbol, name: quote ? `${base}/${quote}` : base, quote, digits: decimals(x.lastPrice, x.openPrice, x.highPrice, x.lowPrice), tick: 0,
      last, open, high: Number(x.highPrice), low: Number(x.lowPrice), change: open > 0 ? (last / open - 1) * 100 : 0, traded: Number(x.quoteVolume), volume: null, bid: Number(x.bidPrice), ask: Number(x.askPrice), size: Number(x.lastQty), at: null });
  }
  for (const p of pairs.values()) { const rate = dollars(pairs, p.quote); p.volume = rate === null ? null : p.traded * rate; }
  return pairs;
}

export function follow({ all: show, one, say }: Hears, grid: string) {
  let pairs = new Map<string, Pair>();
  /** Pairs whose bid and ask came from a stream. */
  const quoted = new Set<string>();
  let sockets: WebSocket[] = [], timer = 0, tries = 0, over = false, held = false, heard = 0;

  /** Rows are replaced and not changed, so that the grid can tell what is new. */
  function update(id: string, news: Partial<Pair>): void {
    const old = pairs.get(id);
    if (old === undefined) return;
    const pair = { ...old, ...news };
    if (pair.last !== old.last) pair.tick = Math.sign(pair.last - old.last);
    pair.change = pair.open > 0 ? (pair.last / pair.open - 1) * 100 : 0;
    pairs.set(id, pair);
    if (!held) one(pair);
  }

  function hear(m: any): void {
    if (Array.isArray(m)) for (const x of m) {
      const rate = dollars(pairs, pairs.get(x.s)?.quote ?? ''), traded = Number(x.q);
      update(x.s, { last: Number(x.c), open: Number(x.o), high: Number(x.h), low: Number(x.l), traded, volume: rate === null ? null : traded * rate });
    }
    else if (m.e === 'trade') update(m.s, { last: Number(m.p), size: Number(m.q), at: m.T });
    else if (m.b !== undefined) { quoted.add(m.s); update(m.s, { bid: Number(m.b), ask: Number(m.a) }); }
  }

  async function connect(): Promise<void> {
    try {
      const now = await markets();
      if (over) return;
      pairs = now;
      quoted.clear();
      show([...pairs.values()]);
    } catch { again(); return; }
    const streams = ['!miniTicker@arr', ...[...pairs.keys()].flatMap((id) => [`${id.toLowerCase()}@trade`, `${id.toLowerCase()}@bookTicker`])];
    for (let i = 0; i < streams.length; i += STREAMS) sockets.push(listen(streams.slice(i, i + STREAMS)));
    // a stream only tells of changes: what changed before it was there is asked for once more
    timer = window.setTimeout(async () => {
      const all = await get('ticker/bookTicker').catch(() => []);
      if (!over) for (const x of all) if (!quoted.has(x.symbol)) update(x.symbol, { bid: Number(x.bidPrice), ask: Number(x.askPrice) });
    }, 4000);
  }
  function listen(streams: string[]): WebSocket {
    const ws = new WebSocket(STREAM);
    // longer messages, or more than five a second, and it hangs up
    const ask = (from: number) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({ method: 'SUBSCRIBE', id: from, params: streams.slice(from, from + 200) }));
      if (from + 200 < streams.length) setTimeout(ask, 300, from + 200);
    };
    ws.onopen = () => ask(0);
    ws.onmessage = ({ data }) => { heard++; tries = 0; hear(JSON.parse(data)); };
    // it hangs up after a day in any case
    ws.onclose = () => { if (sockets.includes(ws)) again(); };
    return ws;
  }
  function hangUp(): void {
    const all = sockets;
    sockets = [];
    for (const ws of all) ws.close();
  }
  function again(): void {
    if (over) return;
    hangUp();
    clearTimeout(timer);
    const wait = Math.min(30, 2 ** tries++);
    say(`Binance does not answer. Some countries and networks block it. Trying again in ${wait === 1 ? 'a second' : `${wait} seconds`}.`);
    timer = window.setTimeout(connect, wait * 1000);
  }

  const counter = setInterval(() => {
    if (sockets.some((ws) => ws.readyState === WebSocket.OPEN)) say(`${whole.format(pairs.size)} pairs, ${whole.format(heard)} messages in the last second. The data comes straight from Binance to your browser; ${grid} is not connected with them.`);
    heard = 0;
  }, 1000);

  say('Asking Binance for its pairs.');
  void connect();
  return {
    get pairs() { return pairs; },
    /** Keeps what comes to itself, or tells of all pairs again. */
    hold(on: boolean): void { held = on; if (!on) for (const p of pairs.values()) one(p); },
    end(): void { over = true; clearTimeout(timer); clearInterval(counter); hangUp(); },
  };
}
