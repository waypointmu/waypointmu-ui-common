/*
 * What Accessibility mode does not have (docs/accessibility-mode.md, "What the mode shows"). The accessible shell does not draw any
 * of it: no menu entry, no palette entry, no toolbar button, no Preferences row. The only place it is mentioned is here: typing a
 * command (or a shortcut) for one of them gets one plain line.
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
  'packages', // the Package Manager (scripts and add-ons)
]);

/** The one line said when someone asks for one of them. */
export const UNAVAILABLE_TEXT = (what: string): string => `${what} is not part of Accessibility mode.`;

/** Is this action absent right now? */
export function actionUnavailable(action: string | undefined): boolean {
  return !!action && a11yOn() && UNAVAILABLE_ACTIONS.has(action);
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
  packages: 'The Package Manager',
};
export const unavailableName = (action: string): string => NAMES[action] ?? 'This';
