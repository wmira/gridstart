/** What an example can use of the page around the grid. */
export interface Page {
  /** There is room for more than the rows. */
  wide: boolean;
  /** A place between the buttons and the grid. */
  head: HTMLElement;
  button(label: string, act: () => void): HTMLButtonElement;
  choice(label: string, options: [value: string, shown: string][], value: string, change: (value: string) => void): HTMLSelectElement;
  note(text: string): void;
  /** Shows the slider, and calls `due` with how many events it is time for, about a hundred times a second. */
  pace(label: string, due: (events: number) => void): void;
  /** What the slider says, in events per second. */
  rate(): number;
  /** Keeps the slider and the choices as they are. */
  lock(on: boolean): void;
}
