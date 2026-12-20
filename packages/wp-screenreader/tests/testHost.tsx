// A host for the package's tests: the shared UI's own parts (the same that the desktop adapter hands over), no desktop extras.
// Import this FIRST in a test file: the package reads the host when its modules load.
import type { ScreenReaderHost } from '../src/host';
import { registerHost } from '../src/host';
import * as announceMod from '../../../src/a11y/announce';
import * as cue from '../../../src/a11y/cue';
import * as activity from '../../../src/a11y/activity';
import * as forward from '../../../src/a11y/forward';
import * as a11yStore from '../../../src/a11y/store';
import * as verbosity from '../../../src/a11y/verbosity';
import * as reconnect from '../../../src/a11y/reconnect';
import * as speechfilter from '../../../src/a11y/speechfilter';
import * as filterCatalog from '../../../src/a11y/filter/catalog';
import * as filterDraft from '../../../src/a11y/filter/draft';
import * as filterSettings from '../../../src/a11y/filter/settings';
import * as filterSources from '../../../src/a11y/filter/sources';
import * as filterView from '../../../src/a11y/filter/view';
import * as filterSuggestions from '../../../src/a11y/filter/suggestions';
import { markLog, openManager, runAccessibilityCommand } from '../../../src/a11y/commands';
import * as debuglog from '../../../src/a11y/debuglog';
import * as debuglogio from '../../../src/a11y/debuglogio';
import { DEFAULT_SETTINGS } from '../../../src/api/types';
import { Dialog } from '../../../src/components/dialogs/Dialog';
import { DEFAULT_TEMPLATE, blank, validateWorld } from '../../../src/components/dialogs/WorldManager';
import { ConsoleView } from '../../../src/components/console/ConsoleView';
import { InputLine } from '../../../src/components/input/InputLine';
import { SessionOutput } from '../../../src/components/session/SessionView';
import { StatusBar } from '../../../src/components/statusbar/StatusBar';
import { canType } from '../../../src/lib/tfcontrol';
import { handleMenuAction, showConnected } from '../../../src/state/controller';
import { useControllerRef } from '../../../src/state/controller-context';
import { useSessions, useSettings, useUi } from '../../../src/state/stores';
import { allThemes } from '../../../src/themes';
import { contrastRatio } from '../../../src/themes/contrast';

export function testHost(over: Partial<ScreenReaderHost['capabilities']> = {}): ScreenReaderHost {
  return {
    components: { Dialog, InputLine, SessionOutput, ConsoleView, StatusBar },
    capabilities: { quit: true, checkForUpdates: true, bugReport: true, ...over },
    stores: { useSessions, useUi, useSettings },
    controller: { showConnected, handleMenuAction, useControllerRef },
    a11y: {
      announce: announceMod.announce,
      store: a11yStore,
      commands: { openManager, runAccessibilityCommand, markLog },
      debuglog,
      debuglogio,
      forward,
      cue,
      activity,
      verbosity,
      reconnect,
      speechfilter,
      filter: { catalog: filterCatalog, draft: filterDraft, settings: filterSettings, sources: filterSources, view: filterView, suggestions: filterSuggestions },
    },
    app: { DEFAULT_SETTINGS, worlds: { DEFAULT_TEMPLATE, blank, validateWorld }, themes: { allThemes, contrastRatio }, quickAccessModifier: 'ctrl', canType },
  };
}

registerHost(testHost());
