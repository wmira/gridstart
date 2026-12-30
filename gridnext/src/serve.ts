/** Keeps a grid's data off the page's thread, and tells it what to show, never faster than it draws. */
import { Core, type Cells, type ColumnSpec, type Frame, type Kit, type Lists, type Mark, type State, type View } from './core';

/** Questions that one answer comes back for, with what they are answered with. */
export interface Questions {
  read(keys: string[]): ReturnType<Core['read']>;
  take(...of: Parameters<Core['take']>): ReturnType<Core['take']>;
  stats(...of: Parameters<Core['stats']>): ReturnType<Core['stats']>;
  values(...of: Parameters<Core['values']>): ReturnType<Core['values']>;
  selected(): string[];
  spread(...of: Parameters<Core['spread']>): ReturnType<Core['spread']>;
  lines(keys: string[]): number[];
  homeAt(...of: Parameters<Core['homeAt']>): ReturnType<Core['homeAt']>;
}
export type Ask =
  | { do: 'start'; columns: ColumnSpec[]; key: string }
  | { do: 'put'; lists: Lists } | { do: 'change'; cells: Cells } | { do: 'remove'; keys: string[] }
  | { do: 'set'; state: Partial<State> } | { do: 'toggle'; line: number } | { do: 'unfold'; open: boolean | number } | { do: 'detail'; key: string; lines: number }
  | { do: 'view'; view: View }
  | { do: 'follow'; marks: (Mark | null)[] }
  | { do: 'pick'; what: Parameters<Core['pick']>[0] }
  | { do: 'move'; keys: string[]; to: string; after: boolean }
  | { do: 'ask'; id: number; what: keyof Questions; of: any[] }
  /** The last frame is on screen. */
  | { do: 'seen' };
/** `took` is how many milliseconds the frame was worked on, and `asked` how many messages it takes into account. */
export type Answer = { frame: Frame; took: number; asked: number } | { error: string; id?: number } | { id: number; result: any };
/** Whatever answers a grid: a worker, or something on the page that gets its rows from elsewhere. */
export interface Source { postMessage(m: Ask, move?: Transferable[]): void; onmessage: ((e: { data: Answer }) => void) | null; terminate(): void }

/** Call this in a worker of your own to give the grid functions to use there. */
export function serve(kit: Kit = {}): void {
  const scope = globalThis as unknown as { onmessage: (e: { data: Ask }) => void; postMessage(x: Answer, move?: Transferable[]): void };
  let core: Core, view: View = { first: 0, count: 0, columns: [] };
  let free = true, stale = false, planned = false, asked = 0, busy = 0;

  function plan(): void {
    if (planned || !free || !stale) return;
    planned = true;
    setTimeout(() => {
      planned = stale = false;
      const t = performance.now();
      let frame: Frame;
      try { frame = core.look(view); } catch (e) { scope.postMessage({ error: told(e) }); return; }
      const took = busy + performance.now() - t;
      busy = 0;
      free = false;
      scope.postMessage({ frame, took, asked }, [frame.lines.buffer, frame.numbers.buffer] as Transferable[]);
    });
  }
  const told = (e: unknown) => String(e instanceof Error ? e.message : e);
  scope.onmessage = ({ data: m }) => {
    const t = performance.now();
    try {
      switch (m.do) {
        case 'start': core = new Core(m.columns, m.key, kit); break;
        case 'put': core.put(m.lists); break;
        case 'change': core.change(m.cells); break;
        case 'remove': core.remove(m.keys); break;
        case 'set': core.set(m.state); break;
        case 'toggle': core.toggle(m.line); break;
        case 'unfold': core.unfold(m.open); break;
        case 'detail': core.detail(m.key, m.lines); break;
        case 'view': view = m.view; break;
        case 'follow': core.follow(m.marks); break;
        case 'pick': core.pick(m.what); break;
        case 'move': core.move(m.keys, m.to, m.after); break;
        case 'ask': scope.postMessage({ id: m.id, result: (core[m.what] as (...of: any[]) => any)(...m.of) }); break;
        case 'seen': free = true; break;
      }
    } catch (e) { scope.postMessage(m.do === 'ask' ? { error: told(e), id: m.id } : { error: told(e) }); }
    busy += performance.now() - t;
    if (m.do !== 'seen') { asked++; stale = true; }
    plan();
  };
}
