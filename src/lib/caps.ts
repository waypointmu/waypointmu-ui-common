// What the app running this UI can do. Screens ask for the ability they need ("can it read files on
// this device?"), never for the platform ("is this the website?"), so a new shell gets the right
// answers by declaring what it has.
import { host } from './host';

export type Capability =
  /** Its own window: a title bar, window keys, quitting. */
  | 'nativeWindow'
  /** The layout follows the size of the screen: phone, tablet, wide. */
  | 'adaptiveLayout'
  /** Opens TCP and TLS connections to games itself. Without it a relay connects for it. */
  | 'directConnect'
  /** Pairs with relays and squatters that keep their own worlds. */
  | 'pairedRelays'
  /** Folders and files on the device, by path. */
  | 'localFiles'
  /** Running other programs on the device. */
  | 'runPrograms'
  /** Notifications from the operating system itself. */
  | 'osNotifications'
  /** A folder the player grants for reading and writing a project's files. */
  | 'projectFolder'
  /** Showing a file in the file manager, or opening it in its default app. */
  | 'revealFile'
  /** Updating itself from the releases page and restarting (/update, /restart, Settings > Updates). */
  | 'appUpdate'
  /** The code editor: the multi-line editor, script editing and the Object Editor. */
  | 'codeEditor'
  /** The developer tools panel. */
  | 'devTools'
  /** The File Manager. */
  | 'fileBrowser'
  /** The UI for Mudlet scripts and packages (still hidden everywhere: lib/features). */
  | 'mudletScripts'
  /** Packages' immersive screens. */
  | 'immersiveScreens';

export type AppKind = 'desktop' | 'web' | 'phone';

const screens: readonly Capability[] = ['codeEditor', 'devTools', 'fileBrowser', 'mudletScripts', 'immersiveScreens'];

const byKind: Record<AppKind, readonly Capability[]> = {
  desktop: [
    ...screens,
    'nativeWindow',
    'directConnect',
    'pairedRelays',
    'localFiles',
    'runPrograms',
    'osNotifications',
    'projectFolder',
    'revealFile',
    'appUpdate',
  ],
  web: ['adaptiveLayout', ...screens],
  phone: ['adaptiveLayout', 'directConnect'],
};

/** For wording ("this page", "this app"). For anything an app can or cannot do, use can(). */
export function appKind(): AppKind {
  const h = host();
  if (!h) return 'desktop';
  return h.kind ?? 'web';
}

export function can(c: Capability): boolean {
  const own = host()?.capabilities;
  return (own ?? byKind[appKind()]).includes(c);
}
