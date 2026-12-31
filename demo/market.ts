/** Made-up option contracts, and changes to them. */
export interface Contract { id: string; underlying: string; sector: string; desk: string; type: string; expiry: string; strike: number; last: number; change: number; volume: number; position: number; pnl: number }

const SECTORS = ['Autos', 'Banks', 'Energy', 'Health', 'Metals', 'Retail', 'Tech', 'Telecom'];
export const EXPIRIES = ['Jan 27', 'Mar 27', 'Jun 27', 'Sep 27', 'Dec 27'];
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
export const ROWS = 100_000;
/** Half of all changes hit this many contracts: those with the largest positions, which are on top at first, or those that `changes` is told. */
export const HOT = 500;

let seed = 7;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const cents = (x: number) => Math.round(x * 100) / 100;

let rows: Contract[] | null = null;
let open: Float64Array;
const places = new Map<string, number>();

export function contracts(): Contract[] {
  if (rows !== null) return rows.map((r) => ({ ...r }));
  open = new Float64Array(ROWS);
  rows = Array.from({ length: ROWS }, (_, i) => {
    const u = i % 1000;
    const underlying = LETTERS[(u * 7) % 20] + LETTERS[Math.floor(u / 20) % 20] + LETTERS[(u * 3 + Math.floor(u / 400)) % 20];
    const series = Math.floor(i / 1000);
    const type = series % 2 ? 'Put' : 'Call', expiry = EXPIRIES[Math.floor(series / 2) % 5], strike = 50 + 10 * Math.floor(series / 10) + (u % 9) * 25;
    const last = (open[i] = cents(1 + rnd() * 60));
    const position = Math.round((rnd() - 0.4) * (i < HOT ? 90_000 : 9_000));
    return { id: `${underlying} ${expiry} ${strike} ${type}`, underlying, sector: SECTORS[u % 8], desk: `Desk ${String(1 + (u * 13) % 25).padStart(2, '0')}`, type, expiry, strike, last, change: 0, volume: Math.floor(rnd() * 5000), position, pnl: 0 };
  });
  rows.forEach((r, i) => places.set(r.id, i));
  for (let i = 0; i < ROWS; i++) move(i, 0.05);
  return rows.map((r) => ({ ...r }));
}

function move(i: number, by: number): void {
  const r = rows![i];
  const last = Math.max(0.05, cents(r.last * (1 + (rnd() - 0.498) * by)));
  rows![i] = { ...r, last, change: (last / open[i] - 1) * 100, volume: r.volume + 1 + Math.floor(rnd() * 20), pnl: Math.round((last - open[i]) * r.position) };
}

/** The next so many price changes: the rows as they are after them. Half of them are in `near`, the ids of the rows around those in view. */
export function changes(n: number, near: string[] = []): Contract[] {
  const changed = new Set<number>();
  for (let k = 0; k < n; k++) { const hot = rnd() < 0.5, i = hot && near.length > 0 ? places.get(near[Math.floor(rnd() * near.length)])! : Math.floor(rnd() * (hot ? HOT : ROWS)); move(i, 0.004); changed.add(i); }
  return Array.from(changed, (i) => rows![i]);
}
