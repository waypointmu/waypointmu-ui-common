import { usePkgNav } from './components/dialogs/PackageDialogs';
import { useUi } from './state/stores';

const ids = [
  'worlds',
  'quick',
  'settings',
  'help',
  'history',
  'about',
  'libraries',
  'gplus',
  'packages',
  'mudletrepo',
  'diagnostics',
  'bugreport',
  'scriptlog',
] as const;

/**
 * The engine's "dialog" event: a world command or script asks for one of the window's dialogs by name.
 * "packages" with args opens the Package Manager on that package's page (wpmu.pkg.settings.open sends
 * section "settings": the page scrolls to its Settings section).
 */
export function handleDialogEvent(p: { name: string; args?: string; section?: string }): void {
  // Preferences deep links: "prefs://security/granted", "prefs:security", "settings:security"
  const link = /^(?:prefs:(?:\/\/)?|settings:)(.+)$/.exec(p.name);
  if (link) return useUi.getState().openPrefs(link[1]);
  // /addworld with no arguments: the World manager on a new world
  if (p.name === 'worlds-add') return useUi.getState().openAddWorld();
  // relays are groups in the World manager (waypointmu docs/design/27)
  if (p.name === 'squatters' || p.name === 'relays') return useUi.getState().openRelays();
  // a package's own page (and its Settings section)
  if (p.name === 'packages' && p.args) return usePkgNav.getState().open('', p.args, '', p.section === 'settings' ? 'settings' : '');
  const id = ids.find((x) => x === p.name);
  if (id) useUi.getState().openDialog(id);
}
