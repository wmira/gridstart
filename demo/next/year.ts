import { serve } from 'gridnext/serve';

// The worker of the budget. Functions for sorting, totals, filters and columns that are worked out run here, next to the rows.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
serve({ compute: { year: (get) => MONTHS.reduce((sum, m) => sum + (get(m) ?? 0), 0) } });
