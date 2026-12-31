/**
 * The host interface of wp-screenreader: everything the accessible shell needs from the application, handed to it by the app root.
 * The package imports nothing from the app (an architecture test enforces it); `import type` from the app names the data shapes of
 * this contract, values only ever come through the host. A host registers once, before the shell is loaded.
 *
 * What a host gives:
 *   components   the parts the shell shows but does not own: the input line, the output pane, the home console, the status line, dialogs
 *   stores       the app's stores (worlds and sessions, ui, client settings): the shell reads and writes the same ones the standard window does
 *   a11y         the accessibility core of the app (mode state, announcer, commands, the speech filter and its settings)
 *   app          small helpers: world validation, themes, the platform, the title bar
 */
import type { ComponentType } from 'react';
import type * as Announce from '@common/a11y/announce';
import type * as Commands from '@common/a11y/commands';
import type * as Cue from '@common/a11y/cue';
import type * as Activity from '@common/a11y/activity';
import type * as Forward from '@common/a11y/forward';
import type * as A11yStore from '@common/a11y/store';
import type * as Verbosity from '@common/a11y/verbosity';
import type * as Reconnect from '@common/a11y/reconnect';
import type * as Debuglog from '@common/a11y/debuglog';
import type * as DebuglogIo from '@common/a11y/debuglogio';
import type * as Speechfilter from '@common/a11y/speechfilter';
import type * as FilterCatalog from '@common/a11y/filter/catalog';
import type * as FilterDraft from '@common/a11y/filter/draft';
import type * as FilterSettings from '@common/a11y/filter/settings';
import type * as FilterSources from '@common/a11y/filter/sources';
import type * as FilterView from '@common/a11y/filter/view';
import type * as FilterSuggestions from '@common/a11y/filter/suggestions';
import type * as Stores from '@common/state/stores';
import type * as Controller from '@common/state/controller';
import type * as ControllerContext from '@common/state/controller-context';
import type * as WorldManager from '@common/components/dialogs/WorldManager';
import type * as ApiTypes from '@common/api/types';
import type * as Themes from '@common/themes';
import type * as Contrast from '@common/themes/contrast';
import type * as TfControl from '@common/lib/tfcontrol';
import type { Dialog } from '@common/components/dialogs/Dialog';
import type { InputLine } from '@common/components/input/InputLine';
import type { ConsoleView } from '@common/components/console/ConsoleView';
import type { StatusBar } from '@common/components/statusbar/StatusBar';
import type { SessionOutput } from '@common/components/session/SessionView';

export interface ScreenReaderHost {
  components: {
    Dialog: typeof Dialog;
    InputLine: typeof InputLine;
    SessionOutput: typeof SessionOutput;
    ConsoleView: typeof ConsoleView;
    StatusBar: typeof StatusBar;
    /** What the host draws at the end of the banner (the window buttons of a frameless desktop window); none in a browser. */
    WindowChrome?: ComponentType;
  };
  /**
   * What this host can do. A feature whose flag is false or missing is left out of the shell: no menu entry, no command, no text about it.
   *   quit            the application can be quit from the menu (desktop)
   *   checkForUpdates the application updates itself (desktop)
   *   bugReport       the bug report dialog exists
   */
  capabilities: { quit?: boolean; checkForUpdates?: boolean; bugReport?: boolean };
  stores: { useSessions: typeof Stores.useSessions; useUi: typeof Stores.useUi; useSettings: typeof Stores.useSettings };
  controller: { showConnected: typeof Controller.showConnected; handleMenuAction: typeof Controller.handleMenuAction; useControllerRef: typeof ControllerContext.useControllerRef };
  a11y: {
    announce: typeof Announce.announce;
    store: typeof A11yStore;
    commands: Pick<typeof Commands, 'openManager' | 'runAccessibilityCommand' | 'markLog'>;
    /** the accessibility log (a11y/debuglog.ts) and getting it out (copy, save): the manager's Debug log section */
    debuglog: typeof Debuglog;
    debuglogio: Pick<typeof DebuglogIo, 'copyLog' | 'saveLog'>;
    forward: Pick<typeof Forward, 'focusInput' | 'focusOutput'>;
    cue: Pick<typeof Cue, 'playCue'>;
    activity: Pick<typeof Activity, 'CUES' | 'FREQS' | 'FREQ_LABEL' | 'WORLD_FREQS' | 'WORLD_FREQ_LABEL' | 'DEFAULT_TEMPLATE' | 'validateTemplate' | 'renderTemplate'>;
    verbosity: typeof Verbosity;
    /** reconnecting a disconnected world: the state the notice shows, and the actions (by hand and the retry loop live in the app) */
    reconnect: Pick<typeof Reconnect, 'useReconnectState' | 'reconnectWorld' | 'reconnectFront' | 'bindController' | 'reasonShort'>;
    speechfilter: Pick<typeof Speechfilter, 'exportRules' | 'importRules' | 'testRules' | 'validateRule' | 'ROOM_DETAILS' | 'validateRoomTemplate'>;
    filter: {
      catalog: typeof FilterCatalog;
      draft: typeof FilterDraft;
      settings: typeof FilterSettings;
      sources: Pick<typeof FilterSources, 'listSources'>;
      view: Pick<typeof FilterView, 'useReviewView'>;
      /** suggested filters: found in the recent output of each world, in memory only */
      suggestions: Pick<typeof FilterSuggestions, 'useSuggestions' | 'allSuggestions'>;
    };
  };
  /** The host's own menu entries (a sign-in, an account), read each time the menu is drawn. */
  menuExtra?(): readonly { label: string; run(): void }[];
  app: {
    DEFAULT_SETTINGS: typeof ApiTypes.DEFAULT_SETTINGS;
    worlds: Pick<typeof WorldManager, 'DEFAULT_TEMPLATE' | 'blank' | 'validateWorld'>;
    themes: Pick<typeof Themes, 'allThemes'> & Pick<typeof Contrast, 'contrastRatio'>;
    /** the modifier of Quick Access: Command+K on a Mac, Control+K elsewhere; the host knows its platform, the package does not look */
    quickAccessModifier: 'meta' | 'ctrl';
    canType: typeof TfControl.canType;
  };
}

let current: ScreenReaderHost | null = null;

/** Register the host. Call once, before loading the shell. */
export function registerHost(h: ScreenReaderHost): void {
  current = h;
}

export function host(): ScreenReaderHost {
  if (!current) throw new Error('wp-screenreader: no host registered (call registerHost before loading the shell)');
  return current;
}
