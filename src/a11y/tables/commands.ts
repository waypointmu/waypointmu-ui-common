/** What opens the Table dialog: the key, the toolbar button and `/accessibility table`. */
import { useSessions, useUi } from '../../state/stores';
import { announce } from '../announce';
import { useA11y } from '../store';
import { say } from '../words';
import { tablesOf } from './store';

export const TABLE_KEY = 'Alt+Shift+D';

/** The hint spoken once with a table that arrives while the review pane is closed. */
export const tableHint = (): string => `${TABLE_KEY} opens it.`;

/** Open the newest table of the world in front (Accessibility mode only). */
export function openTable(): void {
  if (!useA11y.getState().enabled) return void announce(say('mode.needed'));
  const s = useSessions.getState();
  if (tablesOf(s.fg).length === 0) return void announce('No table yet.');
  useUi.getState().openDialog('a11y-table');
}
