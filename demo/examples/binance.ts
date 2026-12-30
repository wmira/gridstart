import { createGrid, type GridOptions } from 'gridstart';
import type { Page } from './page';

/** A pair of the exchange. `digits` is how many decimals its prices have, `volume` is what was traded in a day in dollars. */
interface Pair {
  id: string; name: string; quote: string; digits: number; tick: number;
  last: number; open: number; high: number; low: number; change: number; traded: number; volume: number | null;
  bid: number | null; ask: number | null; size: number | null; at: number | null;
}

// Binance's servers for market data only: they take no key and know nothing of accounts
const REST = 'https://data-api.binance.vision/api/v3/ticker/24hr?type=MINI', STREAM = 'wss://data-stream.binance.vision/ws';
/** Trades and bids come for this many of the busiest pairs. A connection takes 1,024 streams, and each pair has two. */
const BUSIEST = 400;
const QUOTES = ['USDT', 'USDC', 'FDUSD', 'TUSD', 'USD1', 'BTC', 'ETH', 'BNB', 'TRY', 'EUR', 'BRL', 'JPY', 'MXN', 'ARS', 'COP', 'CZK', 'PLN', 'RON', 'UAH', 'ZAR', 'IDR', 'DOGE', 'TRX', 'XRP', 'SOL', 'DAI', 'GBP', 'AUD', 'EURI', 'U', 'USD', 'RLUSD', 'USDS', 'KZT', 'AED', 'THB'];

const whole = new Intl.NumberFormat('en');
const short = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1, minimumFractionDigits: 1 });
const amount = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 4 });
const decimals = (...prices: string[]) => Math.max(...prices.map((p) => p.replace(/\.?0+$/, '').split('.')[1]?.length ?? 0));

export function start(host: HTMLElement, page: Page) {
  const pairs = new Map<string, Pair>();
  let socket: WebSocket | null = null, timer = 0, tries = 0, over = false, held = false, heard = 0;

  const price = (p: any) => (p.value == null ? '' : p.value.toFixed(p.data?.digits ?? 2));
  const options: GridOptions<Pair> = {
    loading: true,
    getRowId: (p) => p.data.id,
    rowHeight: 30,
    defaultColDef: { width: 120, filter: 'agNumberColumnFilter', type: 'rightAligned' },
    columnDefs: [
      { field: 'name', headerName: 'Pair', width: 150, pinned: 'left', type: [], filter: 'agTextColumnFilter' },
      { field: 'last', enableCellChangeFlash: true, valueFormatter: price, cellClassRules: { up: (p) => (p.data?.tick ?? 0) > 0, down: (p) => (p.data?.tick ?? 0) < 0 } },
      { field: 'change', headerName: '24h change', aggFunc: 'avg', cellClassRules: { up: (p) => p.value > 0, down: (p) => p.value < 0 }, valueFormatter: (p) => (p.value == null ? '' : `${Number(p.value).toFixed(2)}%`) },
      { field: 'bid', enableCellChangeFlash: true, valueFormatter: price },
      { field: 'ask', enableCellChangeFlash: true, valueFormatter: price },
      { colId: 'spread', headerName: 'Spread', width: 100, valueGetter: ({ data: d }) => (d?.bid && d.ask ? ((d.ask - d.bid) / d.ask) * 100 : null), valueFormatter: (p) => (p.value == null ? '' : `${p.value.toFixed(3)}%`) },
      { field: 'size', headerName: 'Last amount', valueFormatter: (p) => (p.value == null ? '' : amount.format(p.value)) },
      { field: 'at', headerName: 'Last trade', filter: false, valueFormatter: (p) => (p.value == null ? '' : new Date(p.value).toLocaleTimeString()) },
      { field: 'low', headerName: '24h low', valueFormatter: price },
      { field: 'high', headerName: '24h high', valueFormatter: price },
      { field: 'volume', headerName: '24h volume', width: 150, sort: 'desc', aggFunc: 'sum', valueFormatter: (p) => (p.value == null ? '' : `$${short.format(p.value)}`) },
      { field: 'quote', headerName: 'Quote', type: [], filter: 'agSetColumnFilter' },
    ],
    autoGroupColumnDef: { headerName: 'Pair', field: 'name', width: 190, pinned: 'left', type: [], filter: 'agTextColumnFilter' },
    suppressAggFuncInHeader: true,
    cellSelection: true,
    onGridPreDestroyed: () => { over = true; clearTimeout(timer); clearInterval(counter); socket?.close(); },
  };
  const api = createGrid(host, options);

  /** What one of a currency is in dollars, by way of a pair the exchange has for it. */
  function dollars(quote: string): number | null {
    if (/^(USD|FDUSD|TUSD|RLUSD|DAI|U$)/.test(quote)) return 1;
    const last = (id: string) => pairs.get(id)?.last || 0;
    if (last(`${quote}USDT`) > 0) return last(`${quote}USDT`);
    if (last(`USDT${quote}`) > 0) return 1 / last(`USDT${quote}`);
    return last(`BTC${quote}`) > 0 ? last('BTCUSDT') / last(`BTC${quote}`) : null;
  }
  /** Rows are replaced and not changed, so that the grid can tell what is new. */
  function update(id: string, news: Partial<Pair>): void {
    const old = pairs.get(id);
    if (old === undefined) return;
    const pair = { ...old, ...news };
    if (pair.last !== old.last) pair.tick = Math.sign(pair.last - old.last);
    pair.change = pair.open > 0 ? (pair.last / pair.open - 1) * 100 : 0;
    pairs.set(id, pair);
    // the grid puts what comes within a moment together
    if (!held) api.applyTransactionAsync({ update: [pair] });
  }

  function hear(m: any): void {
    if (Array.isArray(m)) for (const x of m) {
      const rate = dollars(pairs.get(x.s)?.quote ?? ''), traded = Number(x.q);
      update(x.s, { last: Number(x.c), open: Number(x.o), high: Number(x.h), low: Number(x.l), traded, volume: rate === null ? null : traded * rate });
    }
    else if (m.e === 'trade') update(m.s, { last: Number(m.p), size: Number(m.q), at: m.T });
    else if (m.b !== undefined) update(m.s, { bid: Number(m.b), ask: Number(m.a) });
  }

  async function load(): Promise<void> {
    const answer = await fetch(REST);
    if (!answer.ok) throw new Error(`Binance answered ${answer.status}`);
    const all: any[] = await answer.json(), now = Date.now();
    pairs.clear();
    // pairs that are not traded any more are still in the list, with an old time or without trades
    for (const x of all) if (x.count > 0 && now - x.closeTime < 3_600_000) {
      const quote = QUOTES.filter((q) => x.symbol.endsWith(q) && x.symbol !== q).sort((a, b) => b.length - a.length)[0] ?? '';
      const base = x.symbol.slice(0, x.symbol.length - quote.length), last = Number(x.lastPrice), open = Number(x.openPrice);
      pairs.set(x.symbol, { id: x.symbol, name: quote ? `${base}/${quote}` : base, quote, digits: decimals(x.lastPrice, x.openPrice, x.highPrice, x.lowPrice), tick: 0,
        last, open, high: Number(x.highPrice), low: Number(x.lowPrice), change: open > 0 ? (last / open - 1) * 100 : 0, traded: Number(x.quoteVolume), volume: null, bid: null, ask: null, size: null, at: null });
    }
    for (const p of pairs.values()) { const rate = dollars(p.quote); p.volume = rate === null ? null : p.traded * rate; }
  }

  async function connect(): Promise<void> {
    try {
      await load();
      if (over) return;
      api.setGridOption('rowData', [...pairs.values()]);
      api.setGridOption('loading', false);
    } catch { again(); return; }
    const ws = socket = new WebSocket(STREAM);
    ws.onopen = () => {
      const busiest = [...pairs.values()].sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0)).slice(0, BUSIEST).map((p) => p.id.toLowerCase());
      // longer messages, or more than five a second, and it hangs up
      const streams = ['!miniTicker@arr', ...busiest.flatMap((id) => [`${id}@trade`, `${id}@bookTicker`])];
      const ask = (from: number) => {
        if (ws.readyState !== WebSocket.OPEN) return;
        ws.send(JSON.stringify({ method: 'SUBSCRIBE', id: from, params: streams.slice(from, from + 200) }));
        if (from + 200 < streams.length) setTimeout(ask, 300, from + 200);
      };
      ask(0);
    };
    ws.onmessage = ({ data }) => { heard++; tries = 0; hear(JSON.parse(data)); };
    // it hangs up after a day in any case
    ws.onclose = () => { if (socket === ws) again(); };
  }
  function again(): void {
    if (over) return;
    socket = null;
    const wait = Math.min(30, 2 ** tries++);
    page.note(`Binance does not answer. Some countries and networks block it. Trying again in ${wait === 1 ? 'a second' : `${wait} seconds`}.`);
    timer = window.setTimeout(connect, wait * 1000);
  }

  const counter = setInterval(() => {
    if (socket?.readyState === WebSocket.OPEN) page.note(`${whole.format(pairs.size)} pairs, ${whole.format(heard)} messages in the last second. Trades and bids are of the ${BUSIEST} busiest. The data comes straight from Binance to your browser; gridstart is not connected with them.`);
    heard = 0;
  }, 1000);

  page.choice('Group by', [['', 'Nothing'], ['quote', 'Quote currency']], '', (value) => {
    api.setRowGroupColumns(value ? [value] : []);
    api.setColumnsVisible(['name', 'quote'], value === '');
  });
  const pause = page.button('Hold still', () => {
    held = !held;
    pause.textContent = held ? 'Go on' : 'Hold still';
    if (!held) api.applyTransactionAsync({ update: [...pairs.values()] });
  });
  void connect();
  return api;
}
