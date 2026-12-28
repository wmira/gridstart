import { NONE, type Engine } from '../engine/types';

/** Applies an engine's patch list to a fixed pool of recycled row elements. No grid logic here. */
export class Painter {
  private rows: HTMLDivElement[] = [];
  private texts: Text[] = [];
  /** One toggle per slot, shown over the first columns while the slot holds a group row. */
  private toggles: HTMLButtonElement[] = [];
  private slotNode: Uint32Array;
  private slotOpen: Uint8Array;
  private slotPos: Uint32Array;
  private body: HTMLDivElement;
  private shown = -1;

  constructor(
    private host: HTMLElement,
    private engine: Engine,
    private opts: { cols: number; maxView: number; rowHeight: number; colWidth: number; overscan: number; format: (col: number, v: number) => string; group?: (level: number, key: number, rows: number) => string },
  ) {
    const { cols, maxView, rowHeight, colWidth } = opts;
    this.slotPos = new Uint32Array(maxView).fill(NONE);
    this.slotNode = new Uint32Array(maxView).fill(NONE);
    this.slotOpen = new Uint8Array(maxView);
    this.body = document.createElement('div');
    this.body.className = 'gs-body';
    this.body.style.width = `${cols * colWidth}px`;
    for (let s = 0; s < maxView; s++) {
      const row = document.createElement('div');
      row.className = 'gs-row';
      row.style.cssText = `height:${rowHeight}px;display:none`;
      for (let c = 0; c < cols; c++) {
        const cell = document.createElement('div');
        cell.className = 'gs-cell';
        cell.style.cssText = `left:${c * colWidth}px;width:${colWidth}px;line-height:${rowHeight - 1}px`;
        const t = document.createTextNode('');
        cell.appendChild(t);
        this.texts.push(t);
        row.appendChild(cell);
      }
      const toggle = document.createElement('button');
      toggle.className = 'gs-toggle';
      toggle.style.cssText = `width:${3 * colWidth}px;display:none`;
      toggle.onclick = () => {
        engine.setExpanded(this.slotNode[s], this.slotOpen[s] === 0);
        this.frame();
      };
      this.toggles.push(toggle);
      row.appendChild(toggle);
      this.rows.push(row);
      this.body.appendChild(row);
    }
    host.classList.add('gs-host');
    host.appendChild(this.body);
  }

  /** Reads the scroll position, reindexes, and paints what changed. */
  frame(): void {
    const { engine: e, opts, rows, texts, slotPos, host } = this;
    const first = Math.max(0, Math.floor(host.scrollTop / opts.rowHeight) - opts.overscan);
    const last = Math.ceil((host.scrollTop + host.clientHeight) / opts.rowHeight) + opts.overscan;
    e.setViewport(first, last - first);
    e.flush();
    const { moves, heads, headKeys, cells, vals } = e;
    for (let i = 0; i < e.nHeads; i++) {
      const slot = heads[4 * i];
      const node = heads[4 * i + 1];
      const state = heads[4 * i + 2];
      const toggle = this.toggles[slot];
      this.slotNode[slot] = node;
      this.slotOpen[slot] = state >>> 8;
      rows[slot].classList.toggle('gs-group', node !== NONE);
      toggle.style.display = node === NONE ? 'none' : '';
      if (node === NONE) continue;
      toggle.textContent = opts.group!(state & 255, headKeys[i], heads[4 * i + 3]);
      toggle.setAttribute('aria-expanded', String(state >>> 8 === 1));
      toggle.style.paddingLeft = `${8 + (state & 255) * 16}px`;
    }
    for (let i = 0; i < e.nCells; i++) {
      const at = cells[i];
      const col = at & 255;
      texts[(at >>> 8) * opts.cols + col].data = Number.isNaN(vals[i]) ? '' : opts.format(col, vals[i]);
    }
    for (let i = 0; i < e.nMoves; i++) {
      const slot = moves[2 * i];
      const pos = moves[2 * i + 1];
      const style = rows[slot].style;
      if (pos === NONE) style.display = 'none';
      else {
        style.transform = `translateY(${pos * opts.rowHeight}px)`;
        if (slotPos[slot] === NONE) style.display = '';
      }
      slotPos[slot] = pos;
    }
    if (e.displayed !== this.shown) {
      this.shown = e.displayed;
      this.body.style.height = `${e.displayed * opts.rowHeight}px`;
    }
  }

  text(pos: number, col: number): string | undefined {
    const slot = this.slotPos.indexOf(pos);
    return slot < 0 ? undefined : this.texts[slot * this.opts.cols + col].data;
  }
}
