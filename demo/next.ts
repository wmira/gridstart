import * as binance from './next/binance';
import * as book from './next/book';
import * as budget from './next/budget';
import * as details from './next/details';
import * as live from './next/live';
import * as million from './next/million';
import * as server from './next/server';
import * as side from './next/side';
import * as tree from './next/tree';
import { show, type Example } from './shell';

const EXAMPLES: Example[] = [
  { id: 'live', name: 'Live prices', hint: 'These are 100,000 option contracts, sorted by profit as it changes. Turn up the slider, then scroll, sort, group or filter while they move.', ...live },
  { id: 'binance', name: 'Binance', hint: 'Every pair on the Binance exchange, as it trades right now. Prices flash when they change: sort, group or filter while they do.', ...binance },
  { id: 'side', name: 'Next to gridstart', hint: 'The same work on both grids, one after the other, on your own computer. It shows how long each step takes, and how long the page cannot answer while it does.', ...side },
  { id: 'million', name: 'Million rows', hint: 'A pivot over a million sales. Change what is in the rows and columns: every change goes over all of them, in the worker.', ...million },
  { id: 'book', name: 'Order book', hint: 'What is bid and asked at each price, on three venues. Each cell with a bar is filled by the page, not by the grid.', ...book },
  { id: 'budget', name: 'Editing', hint: 'Type into any month, or over a team’s total to share it out among its lines. Drag the corner of a selection to fill, and copy to or from a spreadsheet.', ...budget },
  { id: 'tree', name: 'Tree', hint: 'The files this project is made of, with lines and sizes added up by folder. Type below a title to filter.', ...tree },
  { id: 'server', name: 'Server rows', hint: 'A pretend server holds 200,000 parcels and takes a moment to answer. Open a carrier and scroll: only the rows you get to are loaded.', ...server },
  { id: 'details', name: 'Details', hint: 'Open an order to see its parts in a grid of their own.', ...details },
];
show('next', EXAMPLES);
