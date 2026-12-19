/**
 * wp-screenreader: the accessible shell of WaypointMU, for people who cannot see the screen. A shell of its own, swapped in by the app
 * while Accessibility mode is on. See README.md and docs/accessibility-shell.md in waypointmu-ui-common.
 *
 *   import { loadScreenReader } from 'wp-screenreader';
 *   const { ScreenReaderShell, ScreenReaderDialog } = await loadScreenReader(host);
 */
import type { ComponentType } from 'react';
import { registerHost } from './host';
import type { ScreenReaderHost } from './host';

export type { ScreenReaderHost } from './host';
export { registerHost } from './host';

export interface ScreenReaderParts {
  /** the whole window while Accessibility mode is on */
  ScreenReaderShell: ComponentType;
  /** the dialogs the shell owns, by the app's dialog id: 'worlds', 'settings', 'a11y-manager' (null for any other) */
  ScreenReaderDialog: ComponentType<{ id: string | null }>;
}

/** Register the host and load the shell (a dynamic import: nothing of the shell is downloaded or run before this is called). */
export async function loadScreenReader(host: ScreenReaderHost): Promise<ScreenReaderParts> {
  registerHost(host);
  const [shell, dialogs] = await Promise.all([import('./ScreenReaderShell'), import('./Dialogs')]);
  return { ScreenReaderShell: shell.ScreenReaderShell, ScreenReaderDialog: dialogs.ScreenReaderDialog };
}
