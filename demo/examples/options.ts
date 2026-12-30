import type { Page } from './page';

/** What frame.ts says about the options it was given. */
export interface Report { rows: number; columns: number; madeUp: boolean; said: string[]; error: string | null }

const START = `const gridOptions = {
  columnDefs: [
    { field: 'team', rowGroup: true, hide: true },
    { field: 'name', filter: 'agTextColumnFilter' },
    { field: 'age', filter: 'agNumberColumnFilter', aggFunc: 'avg',
      valueFormatter: (p) => p.value == null ? '' : Number(p.value).toFixed(0) },
    { field: 'salary', editable: true, aggFunc: 'sum', enableCellChangeFlash: true },
    { field: 'start', tooltipField: 'name', spanRows: true },
  ],
  defaultColDef: { flex: 1, sortable: true, floatingFilter: true },
  groupDefaultExpanded: 1,
  cellSelection: true,
  sideBar: 'columns',
};
`;

export function start(host: HTMLElement, page: Page) {
  const bench = document.createElement('div');
  bench.className = 'bench';
  bench.innerHTML = `<div class="paper"><label for="pasted">Your grid options, in JavaScript</label><textarea id="pasted" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea><div class="verdict" role="status"></div></div><div class="stage"></div>`;
  host.append(bench);
  const text = bench.querySelector('textarea')!, verdict = bench.querySelector<HTMLElement>('.verdict')!, stage = bench.querySelector<HTMLElement>('.stage')!;
  text.value = START;

  let frame: HTMLIFrameElement | null = null, late = 0;
  function run(): void {
    // a new frame each time, shut off from this page: what is pasted can do nothing but draw a grid in it
    frame = document.createElement('iframe');
    frame.title = 'Your grid';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.src = 'frame.html';
    stage.replaceChildren(frame);
    verdict.textContent = 'Trying it…';
    clearTimeout(late);
    late = window.setTimeout(() => { verdict.textContent = 'No answer after five seconds. Is there a loop without an end in the code?'; }, 5000);
  }

  function hear(e: MessageEvent): void {
    if (frame === null || e.source !== frame.contentWindow) return;
    if (e.data === 'ready') { frame.contentWindow!.postMessage(text.value, '*'); return; }
    clearTimeout(late);
    const r = e.data as Report;
    verdict.replaceChildren();
    const say = (tag: string, words: string, into: HTMLElement = verdict) => { const el = document.createElement(tag); el.textContent = words; into.append(el); return el; };
    if (r.error !== null) { say('strong', 'It does not run yet.'); say('p', r.error); }
    else say('strong', r.said.length === 0 ? 'It runs, and everything in it is supported.' : `It runs, but gridstart has something to say about ${r.said.length === 1 ? 'one thing' : `${r.said.length} things`}:`);
    if (r.said.length > 0) { const ul = say('ul', ''); for (const s of r.said) say('li', s, ul); }
    if (r.madeUp) say('p', 'There was no rowData, so the rows are made up from the names of the fields.');
  }
  addEventListener('message', hear);

  page.button('Try it', run).classList.add('main');
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); } });
  page.note('Ctrl+Enter tries it too. The code runs in your browser, in a frame that is shut off from this page, and is sent nowhere.');
  run();
  return { destroy() { clearTimeout(late); removeEventListener('message', hear); } };
}
