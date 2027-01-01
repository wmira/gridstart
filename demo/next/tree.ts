import { createGrid } from 'gridnext';
import type { Page } from '../examples/page';
import { roboto } from './look';

/** The files of this project, put into the page when it is built. */
interface File { path: string; lines: number; bytes: number }
declare const FILES: File[];

const whole = new Intl.NumberFormat('en');

export function start(host: HTMLElement, page: Page) {
  const grid = createGrid(host, {
    key: 'path',
    theme: roboto(),
    data: FILES.map((f) => ({ ...f, kind: f.path.match(/\.(\w+)$/)?.[1] ?? null })),
    columns: {
      path: { hidden: true },
      kind: { title: 'Kind', width: 130 },
      lines: { type: 'number', title: 'Lines', width: 130, total: 'sum', format: (v) => whole.format(v) },
      bytes: { type: 'number', title: 'Size', width: 130, total: 'sum', format: (v) => `${(v / 1024).toFixed(1)} KB` },
    },
    tree: { path: 'path', by: '/' },
    groups: { title: 'File', width: 380 },
    open: 1,
    sort: '-bytes',
    grand: true,
    filterRow: true,
    menu: true,
  });
  page.button('Open all', () => grid.unfold(true));
  page.button('Close all', () => grid.unfold(false));
  return grid;
}
