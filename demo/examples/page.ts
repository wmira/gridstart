/** What an example can use of the page around the grid. */
export interface Page {
  /** There is room for more than the rows. */
  wide: boolean;
  button(label: string, act: () => void): void;
  choice(label: string, options: [value: string, shown: string][], value: string, change: (value: string) => void): void;
  note(text: string): void;
  /** Calls `update` with the changed rows for as long as the example is open, as fast as the slider says. */
  feed(update: (rows: any[]) => void): void;
}
