/** Keeps a grid's data off the page's thread, and tells it what to show, never faster than it draws. */
import { Core, type Cells, type ColumnSpec, type Frame, type Lists, type State, type View } from './core';

export type Ask =
  | { do: 'start'; columns: ColumnSpec[]; key: string }
  | { do: 'put'; lists: Lists } | { do: 'change'; cells: Cells } | { do: 'remove'; keys: string[] }
  | { do: 'set'; state: Partial<State> } | { do: 'toggle'; line: number }
  | { do: 'view'; view: View }
  | { do: 'choose'; what: { line: number } | { at: number } | null }
  | { do: 'read'; keys: string[]; id: number }
  /** The last frame is on screen. */
  | { do: 'seen' };
/** `took` is how many milliseconds the frame was worked on, and `asked` how many messages it takes into account. */
export type Answer = { frame: Frame; took: number; asked: number } | { error: string } | { id: number; rows: (Record<string, any> | null)[] };

const scope = globalThis as unknown as { onmessage: (e: { data: Ask }) => void; postMessage(x: Answer, move?: Transferable[]): void };
let core: Core, view: View = { first: 0, count: 0, columns: [] };
let free = true, stale = false, planned = false, asked = 0, busy = 0;

function plan(): void {
  if (planned || !free || !stale) return;
  planned = true;
  setTimeout(() => {
    planned = stale = false;
    const t = performance.now();
    const frame = core.look(view);
    const took = busy + performance.now() - t;
    busy = 0;
    free = false;
    scope.postMessage({ frame, took, asked }, [frame.lines.buffer, frame.numbers.buffer] as Transferable[]);
  });
}
scope.onmessage = ({ data: m }) => {
  const t = performance.now();
  try {
    switch (m.do) {
      case 'start': core = new Core(m.columns, m.key); break;
      case 'put': core.put(m.lists); break;
      case 'change': core.change(m.cells); break;
      case 'remove': core.remove(m.keys); break;
      case 'set': core.set(m.state); break;
      case 'toggle': core.toggle(m.line); break;
      case 'view': view = m.view; break;
      case 'choose': core.choose(m.what); break;
      case 'read': scope.postMessage({ id: m.id, rows: core.read(m.keys) }); break;
      case 'seen': free = true; break;
    }
  } catch (e) { scope.postMessage({ error: String(e instanceof Error ? e.message : e) }); }
  busy += performance.now() - t;
  if (m.do !== 'seen') { asked++; stale = true; }
  plan();
};
