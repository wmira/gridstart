import * as binance from './examples/binance';
import * as book from './examples/book';
import * as budget from './examples/budget';
import * as data from './examples/data';
import * as details from './examples/details';
import * as live from './examples/live';
import * as log from './examples/log';
import * as million from './examples/million';
import * as options from './examples/options';
import * as pivot from './examples/pivot';
import * as race from './examples/race';
import * as server from './examples/server';
import * as tree from './examples/tree';
import { show, type Example } from './shell';

const EXAMPLES: Example[] = [
  { id: 'live', name: 'Live prices', hint: 'These are 100,000 option contracts, sorted by profit as it changes. Turn up the slider, then scroll, sort, group or filter while they move.', ...live },
  { id: 'binance', name: 'Binance', hint: 'Every pair on the Binance exchange, as it trades right now. Prices flash when they change: sort, group or filter while they do.', ...binance },
  { id: 'race', name: 'Race', hint: 'The same page code on gridstart and on AG Grid Community, one after the other, on your own computer. Pick a speed with the slider and start the race.', ...race },
  { id: 'pivot', name: 'Pivot', hint: 'The same live contracts, summed up by desk. Click a header to sort by it, or pick other columns to sum up by.', ...pivot },
  { id: 'million', name: 'Million rows', hint: 'A pivot over a million sales. Change what is in the rows and columns: every change goes over all of them, and the time it took is below.', ...million },
  { id: 'book', name: 'Order book', hint: 'What is bid and asked at each price, on three venues. Every bar is drawn by a component of the page, not by the grid.', ...book },
  { id: 'log', name: 'Log', hint: 'New lines come in on top and the oldest go, so that the latest 20,000 are there. Filter them, or hold them still to read.', ...log },
  { id: 'budget', name: 'Editing', hint: 'Type into any month, or over a team’s total to share it out among its lines. Drag the corner of a selection to fill, and copy to or from a spreadsheet.', ...budget },
  { id: 'tree', name: 'Tree', hint: 'The files gridstart is made of, with lines and sizes added up by folder. Try a filter: folders keep only what matches.', ...tree },
  { id: 'server', name: 'Server rows', hint: 'A pretend server holds 200,000 parcels and takes a moment to answer. Open a carrier and scroll: only the rows you get to are loaded.', ...server },
  { id: 'details', name: 'Details', hint: 'Open an order to see its parts in a grid of their own. The Excel file gets them too.', ...details },
  { id: 'data', name: 'Your data', hint: 'Open a CSV file, or drop one on the grid. Then drag columns to group and pivot, filter, and take it along to Excel.', ...data },
  { id: 'options', name: 'Your options', hint: 'Will your grid work? Paste the options you have for AG Grid and see it run here, with a list of what is not supported yet.', ...options },
];
show('examples', EXAMPLES);
