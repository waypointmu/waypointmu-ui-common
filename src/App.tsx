import { can } from './lib/caps';
import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
import { GplusFrame } from './gplus/GplusFrame';
import { BarSlot } from './gplus/barSlot';
import { LayoutSettings } from './gplus/LayoutSettings';
import { followGplus, isAlone, useGplus } from './gplus/store';
import { followPopouts } from './gplus/popouts';
import type { EngineAPI } from './api/types';
import { autoConnect, startController } from './state/controller';
import type { Controller } from './state/controller';
import { ControllerContext } from './state/controller-context';
import { useSessions, useSettings, useUi } from './state/stores';
import { useTheme } from './state/hooks';
import { usePublishTheme } from './state/publishTheme';
import { applyTheme } from './themes';
import { reducedTransparency } from './themes/effects';
import { ThemeOfferHost } from './components/dialogs/ThemeOffer';
import './themes/effects.css';
import { applyThemeLayout } from './widgets/store';
import { LiveRegion } from './components/output/LiveRegion';
import { BusyAnnouncer } from './components/busy/BusyIndicator';
import { Announcer } from './a11y/Announcer';
import { A11yWatchers } from './a11y/Watchers';
import { DebugLog } from './a11y/DebugTaps';
import { FirstRunDialog } from './a11y/FirstRun';
import { SCREEN_READER_DIALOGS, ScreenReaderContext, useScreenReaderLoader, useScreenReaderParts } from './a11y/screenReader';
import { RulesDialog } from './a11y/rules/RulesDialog';
import { TableDialog } from './a11y/tables/TableDialog';
import { useA11y } from './a11y/store';
import { useTextScale } from './state/textScale';
import { windowTitle } from './a11y/title';
import { TABPANEL_ID, tabId } from './a11y/AccessibleTabs';
import { FocusTips } from './a11y/FocusTips';
import { focusInput } from './a11y/forward';
import { applyBusy, followConnecting } from './state/busy';
import { followTransfers } from './state/transfer';
import { getOutput } from './components/output/handle';
import { ConsoleView } from './components/console/ConsoleView';
import { SessionView } from './components/session/SessionView';
import { StatusBar } from './components/statusbar/StatusBar';
import { SlotsFeed } from './slots/SlotsFeed';
import { SurfacesFeed } from './surfaces/SurfacesFeed';
import { AddonCommandsBar } from './components/AddonCommandsBar';
import { TabBar } from './components/tabs/TabBar';
import { useMenuShortcuts } from './components/menu/worldMenus';
import { detectPlatform } from './lib/platform';
import { uiOverrides } from './lib/ui';
import { Pass, parts } from './parts';
import { QuickConnect } from './components/dialogs/QuickConnect';
import { SettingsDialog } from './components/dialogs/SettingsDialog';
import { WorldManager } from './components/dialogs/WorldManager';
import { SessionSettings } from './components/dialogs/SessionSettings';
import { AboutDialog } from './components/dialogs/AboutDialog';
import { DiagnosticsDialog } from './components/dialogs/DiagnosticsDialog';
import { DiagLogDialog } from './components/dialogs/DiagLogDialog';
import { BugReportDialog } from './components/dialogs/BugReportDialog';
import { ScriptLogDialog } from './components/dialogs/ScriptLogDialog';
import { LibrariesDialog, checkLibrariesAtStart } from './components/dialogs/LibrariesDialog';
import { TrustDialog } from './components/dialogs/TrustDialog';
import { RenameDialog } from './components/dialogs/RenameDialog';
import { RelayHistoryDialog } from './components/dialogs/RelayHistoryDialog';
import { AwayDialog } from './components/dialogs/AwayDialog';
import HistoryBrowser from './components/history/HistoryBrowser';
import { UploadHost } from './components/upload/UploadDialog';
import { FormHost } from './components/dialogs/FormDialog';
import { handleDialogEvent } from './dialogEvent';
import { MudletRepoBrowser, PackageConsentHost, PackageManager } from './components/dialogs/PackageDialogs';
import { PermissionPromptHost } from './components/dialogs/PermissionPrompt';
import { AskPromptHost } from './components/dialogs/AskPrompt';
import { PackagePromptHost } from './components/dialogs/PackagePrompt';
import { SpeechConsentHost, useListeningTitle } from './components/input/SpeechConsent';
import { TlsPromptHost } from './components/dialogs/TlsPrompt';
import { useGlobalKeys } from './global-keys';
import { insertIntoInput, openHelp } from './help/command';
import { applyTfVar } from './lib/tfvars';
import { GfxProvider } from './gfx/GfxHost';
import { setScriptKeys } from './lib/scriptkeys';
import { setTfBindings } from './lib/tfkeys';
import { setMudletBindings } from './mudlet/keys';
import { DockFrame, hasPanels } from './model/ModelWindows';
import { followModel, useModel } from './model/store';
import { WidgetManager } from './widgets/WidgetManager';
import { useWidgetSpace } from './widgets/owned';
import { besideScreen } from './widgets/beside';
import { useUserWidgets } from './widgets/userWidgets';
import {
  isTitleBarDrag,
  syncTitleBarColours,
  titleBarDoubleClick,
  titleBarMenu,
  useTitleBar,
} from './lib/titlebar';
import { loadHintSettings } from './devtools/hints';
import { ScreenHost } from './screens/ScreenHost';
import './styles/app.css';
// the WaypointMU theme's glass chrome: after app.css, so its rules win ties
import './components/brand/theme-waypointmu.css';
// accessibility rules over everything above (focus indicators, target sizes, contrast and forced-colour modes)
import './styles/a11y.css';

// The help browser and its content load on first use, keeping the main bundle small.
const HelpBrowser = lazy(() => import('./components/help/HelpBrowser'));

function Dialogs() {
  const d = useUi((s) => s.dialog);
  const a11y = useA11y((s) => s.enabled);
  const sr = useScreenReaderParts();
  // Accessibility mode: Worlds, Preferences and the Accessibility manager are the accessible shell's own pages
  if (a11y && sr && d && SCREEN_READER_DIALOGS.includes(d)) return <sr.ScreenReaderDialog id={d} />;
  // Accessibility mode: these are not mounted at all (docs/accessibility-mode.md); openDialog refuses them too
  if (a11y && (d === 'files' || d === 'widget-manager' || d === 'gplus')) return null;
  switch (d) {
    case 'worlds':
      return <WorldManager />;
    case 'quick':
      return <QuickConnect />;
    case 'settings': {
      const Prefs = uiOverrides().Preferences;
      return Prefs ? <Prefs /> : <SettingsDialog />;
    }
    case 'rename':
      return <RenameDialog />;
    case 'help':
      return (
        <Suspense fallback={null}>
          <HelpBrowser />
        </Suspense>
      );
    case 'away':
      return <AwayDialog />;
    case 'relayhistory':
      return <RelayHistoryDialog />;
    case 'history':
      return <HistoryBrowser />;
    case 'session':
      return <SessionSettings />;
    case 'about':
      return <AboutDialog />;
    case 'diagnostics':
      return <DiagnosticsDialog />;
    case 'diaglog':
      return <DiagLogDialog />;
    case 'bugreport':
      return <BugReportDialog />;
    case 'libraries':
      return <LibrariesDialog />;
    case 'trust':
      return <TrustDialog />;
    case 'gplus':
      return <LayoutSettings />;
    case 'scriptlog':
      return <ScriptLogDialog />;
    case 'packages':
      return <PackageManager />;
    case 'mudletrepo':
      return <MudletRepoBrowser />;
    case 'widget-manager':
      return <WidgetManager />;
    case 'a11y-rules':
      return a11y ? <RulesDialog /> : null;
    case 'a11y-table':
      return a11y ? <TableDialog /> : null;
    case 'files': {
      const Files = can('fileBrowser') ? parts().FileManager : undefined;
      return Files ? <Files onClose={() => useUi.getState().openDialog(null)} /> : null;
    }
    default:
      return null;
  }
}

function Toasts() {
  const toasts = useUi((s) => s.toasts);
  const a11y = useA11y((s) => s.enabled);
  // a screen reader user reads at their own pace: messages stay longer, and an error stays until it is dismissed
  const lasting = (level: string): number => (a11y ? (level === 'info' ? 20000 : 0) : 6000);
  useEffect(() => {
    if (toasts.length === 0) return;
    const t = toasts[0];
    const ms = lasting(t.level);
    if (!ms) return;
    const h = setTimeout(() => useUi.getState().dismissToast(t.id), ms);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toasts, a11y]);
  /** the first words of a message: the Dismiss button is named after it, so two messages have two names */
  const subject = (text: string): string => {
    const w = text.replace(/\s+/g, ' ').trim().split(' ');
    return w.length > 5 ? `${w.slice(0, 5).join(' ')}...` : w.join(' ');
  };
  const dismiss = (id: number, focused: boolean): void => {
    useUi.getState().dismissToast(id);
    if (focused) focusInput(); // the button that had the focus is gone: play continues in the input line
  };
  const row = (t: (typeof toasts)[number]) => (
    // Escape in a message dismisses it (Alt+Shift+X dismisses the newest from anywhere)
    <div
      key={t.id}
      className={`toast ${t.level}`}
      role={t.level === 'error' ? 'alert' : undefined}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          dismiss(t.id, true);
        }
      }}
    >
      {t.text}
      {a11y ? (
        <button type="button" aria-label={`Dismiss: ${subject(t.text)}`} onClick={() => dismiss(t.id, !!document.activeElement?.closest('.toast'))}>
          Dismiss
        </button>
      ) : (
        <button type="button" aria-label="Dismiss message" onClick={() => useUi.getState().dismissToast(t.id)}>
          &times;
        </button>
      )}
    </div>
  );
  // errors are alerts (spoken at once); the rest are polite status messages
  return (
    <div className="toasts">
      <div role="status" aria-live="polite">
        {toasts.filter((t) => t.level !== 'error').map(row)}
      </div>
      {toasts.filter((t) => t.level === 'error').map(row)}
    </div>
  );
}

function Workspace({ engine }: { engine: EngineAPI }) {
  const fg = useSessions((s) => s.fg);
  const session = useSessions((s) => (s.fg ? s.sessions[s.fg] : undefined));
  const consoleOpen = useUi((s) => s.consoleOpen);
  // windows a script or extension opened in this world's window manager (waypointmu ui/wm)
  const hasWindows = useModel(() => (fg ? hasPanels(fg) : false));
  const space = useWidgetSpace((s) => s.on);
  const { MudletFrame = Pass, WidgetSpace } = parts();
  const a11y = useA11y((s) => s.enabled);
  // a screen that says it is the whole console draws chat, room and the rest itself: while it shows,
  // nothing is docked beside it. Hiding the screen brings the player's widgets back as they were.
  const alone = useGplus((s) => !!fg && isAlone(s, fg));
  // unless the player keeps a widget of their own beside it: then that one docks or floats there
  const beside = useUserWidgets((s) => !!fg && besideScreen(s.by[fg]?.widgets).size > 0);
  const [strip, setStrip] = useState<HTMLDivElement | null>(null);
  // the screens' view switch lies over everything the workspace holds, docked widgets included
  const underBar = (view: ReactNode): ReactNode => (
    <BarSlot.Provider value={strip}>
      <div ref={setStrip} className="gpf-strip" />
      {view}
    </BarSlot.Provider>
  );

  // the Console is the screen while no world is open, and whenever its tab is picked
  if (consoleOpen || !fg || !session) return <ConsoleView />;
  // Accessibility mode: one simple layout, the world's output and input and nothing around them
  if (a11y) return <SessionView session={session} />;
  const main = (
    // GMCP+ screens around the output and input line; without any it is just those
    <GplusFrame session={fg}>
      <MudletFrame session={fg}>
        <SessionView session={session} />
      </MudletFrame>
    </GplusFrame>
  );
  // the world's panels docked around its output and floating over it (waypointmu docs/design/19)
  if (alone && !(beside && space && WidgetSpace)) {
    const over = !hasWindows ? (
      main
    ) : (
      <DockFrame
        session={fg}
        floatsOnly
        main={main}
        activate={(sid, a) => void engine.activate(sid, a).catch(() => undefined)}
      />
    );
    return underBar(space && WidgetSpace ? <WidgetSpace session={fg} main={over} floatsOnly /> : over);
  }
  const inner = !hasWindows ? (
    main
  ) : (
    <DockFrame
      session={fg}
      main={main}
      activate={(sid, a) => void engine.activate(sid, a).catch(() => undefined)}
    />
  );
  // the desktop window keeps every docked widget, a package's or a game's, in the player's snap regions
  return underBar(space && WidgetSpace ? <WidgetSpace session={fg} main={inner} onlyBeside={alone} /> : inner);
}

export function App({ engine }: { engine: EngineAPI }) {
  const [controller, setController] = useState<Controller | null>(null);
  const [error, setError] = useState('');
  const theme = useTheme();
  usePublishTheme(engine);
  const view = useUi((s) => s.view);
  const fontFamily = useSettings((s) => s.settings.fontFamily);
  const textScale = useTextScale((s) => s.scale);
  const fontSize = useSettings((s) => s.settings.fontSize) * textScale;
  const unread = useSessions((s) =>
    Object.values(s.sessions).reduce((n, x) => n + (x.id === s.fg ? 0 : x.unread), 0),
  );

  useEffect(() => {
    let c: Controller | null = null;
    let dead = false;
    startController(engine)
      .then((ctl) => {
        if (dead) ctl.dispose();
        else {
          c = ctl;
          setController(ctl);
          void checkLibrariesAtStart(engine);
          void autoConnect(engine); // worlds marked "connect at start", once start-up reached its restore step
        }
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    const off = engine.on('quit', () => window.close());
    const offBusy = engine.on('busy', applyBusy);
    const offConnecting = followConnecting();
    const offTransfers = followTransfers(engine);
    const offHelp = engine.on('help', (p) => openHelp(p.topic));
    const offInput = engine.on('input', (p) => insertIntoInput(p.text));
    const offDialog = engine.on('dialog', handleDialogEvent);
    const offVar = engine.on('tfvar', (p) => applyTfVar(p.name, p.value));
    const offKeys = engine.on('tfkeys', (p) => setTfBindings(p.seqs));
    const offScriptKeys = engine.on('scriptkeys', (p) => setScriptKeys(p.session, p.chords ?? []));
    const offMudletKeys = engine.on('mudletkeys', (p) => setMudletBindings(p.session, p.keys ?? []));
    void engine
      .tfKeyBindings()
      .then(setTfBindings)
      .catch(() => undefined);
    // what a startup file or a command set before this window was listening (the events are not replayed)
    void engine
      .tfVars()
      .then((vars) => Object.entries(vars).forEach(([name, value]) => applyTfVar(name, value)))
      .catch(() => undefined);
    const offModel = followModel(engine);
    const offGplus = followGplus(engine);
    const offPopouts = followPopouts(engine);
    // the hint strip's settings (state.json) and the panels out in windows of their own
    void loadHintSettings(engine).catch(() => undefined);
    void engine
      .panelsPopped()
      .then((ps) => ps.forEach((p) => useModel.getState().setPopped(p, true)))
      .catch(() => undefined);
    const offPopped = engine.on('panel-popped', (p) => useModel.getState().setPopped(p, true));
    const offDocked = engine.on('panel-docked', (p) => useModel.getState().setPopped(p, false));
    return () => {
      dead = true;
      off();
      offBusy();
      offConnecting();
      offTransfers();
      offHelp();
      offInput();
      offDialog();
      offVar();
      offKeys();
      offMudletKeys();
      offScriptKeys();
      offModel();
      offGplus();
      offPopouts();
      offPopped();
      offDocked();
      c?.dispose();
    };
  }, [engine]);

  // the clock the status bar and the tab tooltips read: not in Accessibility mode (the time is said on request)
  const a11yOn = useA11y((s) => s.enabled);
  const sr = useScreenReaderLoader(a11yOn);
  useEffect(() => {
    if (a11yOn) return;
    const tick = setInterval(() => useUi.getState().tick(), 1000);
    return () => clearInterval(tick);
  }, [a11yOn]);

  const noEffects = useSettings((s) => s.settings.noThemeEffects);
  const [solid, setSolid] = useState(() => !!reducedTransparency()?.matches);
  useEffect(() => {
    const q = reducedTransparency();
    const on = (): void => setSolid(!!q?.matches);
    q?.addEventListener?.('change', on);
    return () => q?.removeEventListener?.('change', on);
  }, []);
  const plainChrome = useA11y((s) => s.enabled);

  useEffect(() => {
    applyTheme(theme, document.documentElement, { off: !!noEffects || solid || plainChrome });
    applyThemeLayout(theme.layout);
    syncTitleBarColours(theme); // the window frame follows the theme (titlebar.go)
  }, [theme, noEffects, solid, plainChrome]);
  const tb = useTitleBar();
  const integratedRow = tb.known && tb.mode === 'integrated' && tb.os !== 'darwin';
  // the browser build supplies its own top chrome (brand button + drawer) via the web package
  const TopChrome = uiOverrides().TopChrome;
  const OnlineDialogs = uiOverrides().online?.Dialogs;
  const { TopNotice } = uiOverrides();
  const { DesktopHeader, MenuBar, WindowControls, RemoteControl, DevToolsRow: DevRow = Pass } = parts();
  const DevToolsRow = a11yOn ? Pass : DevRow; // no developer tools row in Accessibility mode
  // the desktop's single-row header (components/chrome); the browser build keeps its own (TopChrome / host adapter)
  const desktopHeader = !!DesktopHeader && can('nativeWindow') && !TopChrome;
  // an empty part of the title bar: double-click does what the system does, right-click (Windows) opens the system menu
  const onTitleBarDouble = (e: React.MouseEvent): void => {
    if (isTitleBarDrag(e.target as Element)) titleBarDoubleClick();
  };
  const onTitleBarMenu = (e: React.MouseEvent): void => {
    if (tb.os !== 'windows' || !isTitleBarDrag(e.target as Element)) return;
    e.preventDefault();
    titleBarMenu();
  };
  // the unread count first; " (listening)" last while the microphone is open (speech to text)
  const front = useSessions((s) => (s.fg ? s.sessions[s.fg] : undefined));
  const consoleOpen = useUi((s) => s.consoleOpen);
  useListeningTitle(windowTitle(consoleOpen ? undefined : front, unread));
  const badgeOn = useSettings((s) => s.settings.iconBadge);
  useEffect(() => {
    void engine?.setBadge(badgeOn ? unread : 0).catch(() => undefined); // the unread count on the taskbar button / Dock icon
  }, [engine, unread, badgeOn]);
  useGlobalKeys(controller, getOutput);
  const platform = useMemo(() => detectPlatform(), []);
  // macOS uses the native menu bar; the browser build has none, so it draws the in-window one.
  const menuPlatform = useMemo<Exclude<ReturnType<typeof detectPlatform>, 'mac'>>(
    () => (platform === 'mac' ? 'linux' : platform),
    [platform],
  );
  useMenuShortcuts(platform === 'mac'); // the world menus' shortcuts (waypointmu 25 3.6)

  return (
    <ControllerContext.Provider value={controller}>
      <ScreenReaderContext.Provider value={sr}>
      <GfxProvider engine={engine}>
        <div
          className={desktopHeader ? 'app dh-app' : 'app'}
          style={
            {
              '--font': fontFamily,
              '--font-size': `${fontSize}px`,
            } as React.CSSProperties
          }
        >
          {sr ? (
            <sr.ScreenReaderShell />
          ) : (
            <>
          <a
            className="skip"
            href="#main-input"
            onClick={(e) => {
              e.preventDefault();
              document.querySelector<HTMLElement>('.inputline textarea, .inputline input')?.focus();
            }}
          >
            Skip to input
          </a>
          {/* macOS: the room under the traffic lights when no tab bar takes it (the editor) */}
          {view !== 'terminal' && !desktopHeader && <div className="titlestrip" aria-hidden="true" />}
          {desktopHeader && DesktopHeader ? (
            <DesktopHeader />
          ) : integratedRow ? (
            // Windows and Linux, integrated: one frameless title row with the menus, the tabs and the window buttons
            <header className="titlebar-row" onDoubleClick={onTitleBarDouble} onContextMenu={onTitleBarMenu}>
              {tb.buttons === 'left' && WindowControls && <WindowControls />}
              {(platform !== 'mac' || !can('nativeWindow')) && MenuBar && <MenuBar platform={menuPlatform} />}
              {view === 'terminal' ? <TabBar /> : <span className="tbspace" />}
              {tb.buttons !== 'left' && WindowControls && <WindowControls />}
            </header>
          ) : TopChrome ? (
            <TopChrome />
          ) : (
            <>
              {(platform !== 'mac' || !can('nativeWindow')) && MenuBar && <MenuBar platform={menuPlatform} />}
              {view === 'terminal' && (
                <header
                  onDoubleClick={
                    tb.os === 'darwin' && tb.mode === 'integrated' ? onTitleBarDouble : undefined
                  }
                >
                  <TabBar />
                </header>
              )}
            </>
          )}
          {TopNotice && <TopNotice />}
          {error ? (
            <p role="alert" className="err pad">
              Failed to start: {error}
            </p>
          ) : view === 'screen' ? null : (
            <DevToolsRow>
              <div role="tabpanel" id={TABPANEL_ID} aria-labelledby={tabId(consoleOpen || !front ? 'console' : front.id)} className="a11y-panel">
                <Workspace engine={engine} />
              </div>
            </DevToolsRow>
          )}
          {/* kept mounted so a screen keeps what it holds while the terminal shows */}
          {!a11yOn && <ScreenHost engine={engine} />}
          <AddonCommandsBar />
          <SlotsFeed />
          <SurfacesFeed />
          <StatusBar />
            </>
          )}
          <Announcer />
          <FocusTips />
          <LiveRegion />
          <A11yWatchers />
          <DebugLog />
          <FirstRunDialog />
          <BusyAnnouncer />
          <Toasts />
          <Dialogs />
          {OnlineDialogs && <OnlineDialogs />}
          <FormHost />
          <UploadHost />
          <PackageConsentHost />
          <PermissionPromptHost />
          <ThemeOfferHost />
          <AskPromptHost />
          <PackagePromptHost />
          <SpeechConsentHost />
          {can('directConnect') && <TlsPromptHost />}
          {RemoteControl && <RemoteControl />}
        </div>
      </GfxProvider>
      </ScreenReaderContext.Provider>
    </ControllerContext.Provider>
  );
}
