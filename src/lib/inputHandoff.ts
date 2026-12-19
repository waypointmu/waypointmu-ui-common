/**
 * Unsent single-line text that survives a switch of the window's shell (Accessibility mode on or off): the input line of one shell is
 * replaced by the other's, and what was half typed goes across. Only armed for that switch: a tab switch keeps drafts the way it always did
 * (lib/drafts.ts), and nothing is written to disk.
 */
const ARM_MS = 1500;
let armedUntil = 0;
const held = new Map<string, string>();

/** Called when the shell is about to change. */
export function armHandoff(now = Date.now()): void {
  armedUntil = now + ARM_MS;
}

/** The input line going away offers its text. */
export function stashHandoff(key: string, text: string, now = Date.now()): void {
  if (now <= armedUntil && text !== '') held.set(key, text);
}

/** The input line coming up takes what was left for its world, once. */
export function takeHandoff(key: string): string {
  const t = held.get(key) ?? '';
  held.delete(key);
  return t;
}

export function resetHandoff(): void {
  armedUntil = 0;
  held.clear();
}
