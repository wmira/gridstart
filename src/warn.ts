const said = new Set<string>();
/** Says something once per page, so a feed cannot flood the console. */
export function warnOnce(message: string): void {
  if (said.has(message)) return;
  said.add(message);
  console.warn(`gridstart: ${message}`);
}
