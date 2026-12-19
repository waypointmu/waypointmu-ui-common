/*
 * What Accessibility mode switches off (docs/accessibility-mode.md, "What the mode turns off").
 * A menu or palette entry for any of these stays in place and says so; choosing it explains instead of acting.
 */
import { a11yOn } from './store';

/** Menu actions (handleMenuAction) with no accessible form: tools for programmers and graphical panels. */
export const UNAVAILABLE_ACTIONS: ReadonlySet<string> = new Set([
  'files', // the File Manager
  'editor', // the Object Editor screen
  'devtools', // developer tools
  'widget-manager',
  'layout-settings',
  'layouts',
  'snap-regions',
  'add-widget',
  'widgets',
]);

export const UNAVAILABLE_NOTE = 'not available in accessibility mode';
export const UNAVAILABLE_TEXT = (what: string): string =>
  `${what} is ${UNAVAILABLE_NOTE}. Turn the mode off in Preferences, Accessibility, to use it.`;

/** Is this action switched off right now? */
export function actionUnavailable(action: string | undefined): boolean {
  return !!action && a11yOn() && UNAVAILABLE_ACTIONS.has(action);
}

/** A menu label with the note added while the mode has the action off. */
export function noted(label: string, action: string | undefined): string {
  return actionUnavailable(action) ? `${label.replace(/\.\.\.$/, '')} (${UNAVAILABLE_NOTE})` : label;
}

const NAMES: Record<string, string> = {
  files: 'The File Manager',
  editor: 'The Object Editor',
  devtools: 'Developer tools',
  'widget-manager': 'The widget manager',
  'layout-settings': 'Layout settings',
  layouts: 'Layouts',
  'snap-regions': 'Widget snap regions',
  'add-widget': 'Widgets',
  widgets: 'Widgets',
};
export const unavailableName = (action: string): string => NAMES[action] ?? 'This';
