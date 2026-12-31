// Packages (waypointmu pkg/mpkg through app_mudlet.go and internal/engine library.go): the install
// question every install puts to the player first, the app-wide Package Manager (waypointmu
// docs/design/25 5.1: the whole library, client extensions included, with each package's page),
// the client-level prompt (7.2), and the browser of Mudlet's package repository. Everything
// installs on this computer, for attached (relayed) worlds too (5.3); what a relay itself runs is
// listed read only, with "Install on this computer".
import { pinnedFirst } from '../../lib/pinned';
import { can } from '../../lib/caps';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { create } from 'zustand';
import { Dialog } from './Dialog';
import { useSessions, useUi } from '../../state/stores';
import { openExternal } from '../../api/wails';
import { showMudlet } from '../../lib/features';
import { hostHidesPackageAction, packagesWhere } from '../../lib/host';
import type {
  LibraryItem,
  LibraryOp,
  PackageConsent,
  PackageData,
  PackageInfo,
  PackageWhere,
  RegistryItem,
  RepoListing,
  RepoPackage,
} from '../../api/mudlet';
import { isAttachedWorld, PACKAGE_FILE } from '../../api/mudlet';
import './packages.css';
import { PackageSettingsSection } from './PackageSettings';
import { BatchOffersDialog, batchOffers, useOfferBatch } from './BatchOffers';
import { RegistryBrowse, SourceBar, canBrowseRegistry, useRegistry } from './PackageBrowse';
import { DetailPane, buildModel, type PaneActions, type PaneTab } from './PackageDetailPane';
import { usePkgContrib } from './usePkgContrib';
import { RemoveDialog } from './PackageRemove';
import { rowMenu } from './PackageMenu';
import { MANAGED_HINT, mergeDetail, pkgProblem, worldClosed } from '../../lib/pkgState';
import { dependentsOf, orderUpdates, removalOrder, sameId } from '../../lib/pkgDeps';
import { ApplyDialog, Results, fromLibrary, fromRegistry, type ApplyEntry, type Outcome, type Verb } from './PackageApply';
import { Chip, PkgRow, SkeletonRows, Tabs, panelIds, type ChipSpec, type MenuItem, type TabSpec } from './PackageRow';
import { Ask, UpdateAll, VersionControls, type Question } from './PackageVersion';
import { SCREEN_ITEMS_TREE } from '../../api/types';
import { displayWorldName } from '../../lib/worldName';
import { shortNames } from '../../lib/shortName';

// ---------------------------------------------------------------- the install question

interface ConsentStore {
  queue: PackageConsent[];
  /** questions the player closed without answering: they wait behind the world's banner */
  deferred: number[];
  later(id: number): void;
  review(id: number): void;
  add(q: PackageConsent): void;
  remove(id: number): void;
  set(qs: PackageConsent[]): void;
}

export const usePackageConsents = create<ConsentStore>((set, get) => ({
  queue: [],
  deferred: [],
  later: (id) => set({ deferred: [...get().deferred.filter((x) => x !== id), id] }),
  review: (id) => {
    // one Review brings back every offer of that game, which show as one dialog
    const me = get().queue.find((x) => x.id === id);
    const same = get().queue.filter((x) => me && x.offer && (x.session ?? x.world) === (me.session ?? me.world)).map((x) => x.id);
    set({ deferred: get().deferred.filter((x) => x !== id && !same.includes(x)) });
  },
  add: (q) => {
    if (!get().queue.some((x) => x.id === q.id)) set({ queue: [...get().queue, q] });
  },
  remove: (id) => set({ queue: get().queue.filter((q) => q.id !== id) }),
  set: (qs) => set({ queue: [...qs], deferred: [] }),
}));

const bytes = (n: number): string =>
  n >= 1 << 20
    ? `${(n / (1 << 20)).toFixed(1)} MiB`
    : n >= 1024
      ? `${(n / 1024).toFixed(1)} KiB`
      : `${n} bytes`;

/** A button's label from what an answer does: "Use Mudlet's own Lua library (download ...)" is "Use Mudlet's own Lua library". */
export function buttonLabel(text: string | undefined, fallback: string): string {
  const t = (text ?? '').trim();
  if (!t) return fallback;
  const i = t.indexOf(' (');
  return i > 0 ? t.slice(0, i) : t;
}

/** The install question: unsigned, where from, size and sha256 said plainly; nothing is installed without Yes. */
export function PackageConsentHost() {
  const engine = useUi((s) => s.engine);
  const q = usePackageConsents((s) => s.queue.find((x) => !s.deferred.includes(x.id)));
  const batchN = usePackageConsents((s) => batchOffers(s.queue, s.deferred).length);
  const leftover = useOfferBatch((s) => Object.keys(s.kept).length > 0);
  useEffect(() => {
    if (!engine) return;
    const off = engine.on('package.consent', (p) =>
      usePackageConsents.getState().add({ ...p, lines: p.lines ?? [] }),
    );
    const offGone = engine.on('package.consent.gone', (p) => usePackageConsents.getState().remove(p.id));
    void engine
      .pendingPackageConsents()
      .then((qs) => qs.forEach((x) => usePackageConsents.getState().add(x)))
      .catch(() => undefined);
    return () => {
      off();
      offGone();
    };
  }, [engine]);
  // two or more waiting install offers of a game (or the outcome of a batch just answered) are one dialog
  if (batchN >= 2 || leftover) return <BatchOffersDialog />;
  if (!q) return null;
  const answer = (yes: boolean): void => {
    usePackageConsents.getState().remove(q.id);
    void engine?.answerPackageConsent(q.id, yes).catch(() => undefined);
  };
  // a game's question is answered by its buttons only: Escape, the cross or a click outside must not
  // refuse the game's screens, so it waits behind the world's banner
  const close = (): void => (q.offer ? usePackageConsents.getState().later(q.id) : answer(false));
  const closing = q.offer
    ? 'Closing this dialog decides nothing: Review, above the game’s text, brings it back.'
    : null;
  if (!q.question && q.name === 'developer' && q.kind === 'mudcpk')
    // developer mode's one question (the package manager asks it; there is no second one)
    return (
      <Dialog
        title="Developer mode"
        onClose={() => answer(false)}
        footer={
          <>
            {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the dialog opens with focus on its safe or primary control on purpose; the dialog restores focus when it closes */}
            <button type="button" onClick={() => answer(false)} autoFocus>
              Cancel
            </button>
            <button type="button" className="primary" onClick={() => answer(true)}>
              Turn it on
            </button>
          </>
        }
      >
        <div className="pkg-consent" data-testid="developer-question">
          <p className="pkg-consent-title">
            <strong>{q.title}</strong>
          </p>
          <p className="pkg-warn" role="alert">
            {q.warn}
          </p>
        </div>
      </Dialog>
    );
  // a web certificate (waypointmu pkg/mpkg/certask.go): "no" has the focus, and trusting a changed one is never
  // the highlighted button
  const isCert = q.question === 'certificate' || q.question === 'certificate-changed';
  const safeNo = isCert || q.question === 'trust-game';
  if (q.question)
    // not an install: a choice whose answers say what they do ('lua-library': which Lua library a
    // Mudlet package runs on; waypointmu 25 4.5), so the buttons carry them
    return (
      <Dialog
        title={
          q.question === 'lua-library'
            ? 'Which Lua library?'
            : q.question === 'trust-game'
              ? "Trust this game's packages?"
              : q.question === 'certificate'
                ? 'New certificate'
                : q.question === 'certificate-changed'
                  ? 'Certificate changed'
                  : 'A package asks'
        }
        onClose={close}
        footer={
          <>
            {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the dialog opens with focus on its safe or primary control on purpose; the dialog restores focus when it closes */}
            <button type="button" onClick={() => answer(false)} title={q.no} autoFocus={safeNo}>
              {buttonLabel(q.no, 'No')}
            </button>
            {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the dialog opens with focus on its safe or primary control on purpose; the dialog restores focus when it closes */}
            <button type="button" className={q.question === 'certificate-changed' ? undefined : 'primary'} onClick={() => answer(true)} title={q.yes} autoFocus={!safeNo}>
              {buttonLabel(q.yes, 'Yes')}
            </button>
          </>
        }
      >
        <div className="pkg-consent" data-testid="package-question">
          <p className="pkg-consent-title">
            <strong>{q.title}</strong>
          </p>
          {q.lines.length > 0 && (
            <ul className="pkg-lines">
              {q.lines.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          )}
          <p className="hint">{closing ?? `Closing this dialog answers “${buttonLabel(q.no, 'No')}”.`}</p>
        </div>
      </Dialog>
    );
  const unsigned = q.kind === 'mudlet' || !!q.warn;
  return (
    <Dialog
      title={
        q.offer
          ? 'The game offers a package'
          : q.host
            ? `Install a package on ${q.host}`
            : 'Install a package'
      }
      onClose={close}
      footer={
        <>
          {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the dialog opens with focus on its safe or primary control on purpose; the dialog restores focus when it closes */}
          <button type="button" onClick={() => answer(false)} autoFocus>
            No
          </button>
          <button type="button" className="primary" onClick={() => answer(true)}>
            Yes, install it
          </button>
        </>
      }
    >
      <div className="pkg-consent" data-testid="package-consent">
        <p className="pkg-consent-title">
          <strong>{q.title}</strong>
        </p>
        {unsigned && q.kind === 'mudcpk' && (
          <p className="pkg-warn" role="alert">
            {q.warn}
          </p>
        )}
        {unsigned && q.kind !== 'mudcpk' && (
          <p className="pkg-warn" role="alert">
            {q.warn || 'This package is not signed: nobody vouches for what it does.'} It runs in{' '}
            {(q.host && q.hostWorld ? `${q.hostWorld} on ${q.host}` : q.world) || 'this world'} with every
            right a Mudlet script has there.
          </p>
        )}
        {!q.host && q.world.startsWith('@') && (
          <p className="pkg-where" data-testid="consent-where">
            It installs {packagesWhere()} for world {q.world}; nothing is installed on the relay.
          </p>
        )}
        {q.host && (
          <p className="pkg-where" data-testid="consent-where">
            It installs on <strong>{q.host}</strong>, in its world {displayWorldName(q.hostWorld || q.world)}, where this
            world&rsquo;s scripts run; nothing is installed {packagesWhere()}.
          </p>
        )}
        <dl className="pkg-facts">
          <dt>World</dt>
          <dd>{q.hostWorld && q.host ? `${displayWorldName(q.hostWorld)} on ${q.host}` : displayWorldName(q.world)}</dd>
          <dt>From</dt>
          <dd className="pkg-break">{q.source}</dd>
          <dt>Size</dt>
          <dd>{bytes(q.size)}</dd>
          {q.sha256 && (
            <>
              <dt>SHA-256</dt>
              <dd className="pkg-break mono">{q.sha256}</dd>
            </>
          )}
        </dl>
        {q.lines.length > 0 && (
          <ul className="pkg-lines">
            {q.lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        )}
        {closing && <p className="hint">{closing}</p>}
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------- shared

const KIND: Record<string, string> = {
  mudlet: 'Mudlet',
  wpk: 'WaypointMU',
  extension: 'Extension',
  lib: 'Library',
  mudcpk: 'Package',
};
const ORIGIN: Record<string, string> = {
  file: 'file',
  url: 'URL',
  'mudlet-repo': 'Mudlet repository',
  registry: 'WaypointMU registry',
  repository: 'a package repository',
  game: 'the game',
  script: 'a script',
  link: 'linked folder',
  rule: 'auto-add rule',
};
const TRUST: Record<string, string> = {
  official: 'official',
  user: 'you installed it',
  game: 'a game sent it',
};

/** "Mudlet", "Extension (JS)", "WaypointMU (TF)". */
function kindText(kind: string, lang?: string): string {
  const k = KIND[kind] ?? kind;
  return lang && kind !== 'mudlet' && can('localFiles') ? `${k} (${lang.toUpperCase()})` : k;
}

const errText = (e: unknown): string => String(e instanceof Error ? e.message : e).replace(/^Error: /, '');
const clean = (m: string): string => m.replace(/^%\s*/, '');

/** The world the install buttons act on by default: the foreground session. */
function useWorld(): string {
  return useSessions((s) => s.fg ?? '');
}

/** Where a world's packages install and run: always this computer (for an attached world: its relay is named). */
export function useWhere(world: string): PackageWhere | null {
  const engine = useUi((s) => s.engine);
  const [where, setWhere] = useState<PackageWhere | null>(null);
  useEffect(() => {
    if (!engine || !world) {
      setWhere(null);
      return;
    }
    let dead = false;
    void engine
      .packageWhere(world)
      .then((w) => {
        if (!dead) setWhere(w);
      })
      .catch(() => {
        if (!dead) setWhere(null);
      });
    return () => {
      dead = true;
    };
  }, [engine, world]);
  return where;
}

/** A world's name for the lists that hold its id (the id itself when it has none). */
function useWorldLabel(): (id: string) => string {
  const worlds = useUi((s) => s.worlds);
  return (id) => displayWorldName(worlds.find((x) => x.id === id)?.name || id);
}

/** One line saying where packages go: this computer. */
function WhereLine({ where }: { where: PackageWhere | null }) {
  if (!where) return null;
  return (
    <p className="pkg-where" data-testid="pkg-where">
      {where.text.charAt(0).toUpperCase() + where.text.slice(1)}.
    </p>
  );
}

/** Installs into the world, reporting the outcome as a toast. */
export async function installPackage(world: string, arg: string, origin = ''): Promise<void> {
  const ui = useUi.getState();
  if (!ui.engine) return;
  if (!world) {
    ui.toast('error', 'Open a world first: packages are installed into a world.');
    return;
  }
  try {
    const msg = await ui.engine.packageInstall(world, arg, origin);
    if (msg) ui.toast('info', clean(msg));
  } catch (e) {
    ui.toast('error', errText(e));
  }
}

/** A package file dropped on the window: read and installed into the foreground world (asked first). */
export async function installDroppedPackage(file: File): Promise<void> {
  const ui = useUi.getState();
  const world = useSessions.getState().fg;
  if (!ui.engine) return;
  if (!world) {
    ui.toast('error', `${file.name} is a package: open a world first, packages are installed into a world.`);
    return;
  }
  if (!PACKAGE_FILE.test(file.name)) return;
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  try {
    const msg = await ui.engine.packageInstallData(world, file.name, btoa(bin));
    if (msg) ui.toast('info', clean(msg));
  } catch (e) {
    ui.toast('error', errText(e));
  }
}

// ---------------------------------------------------------------- the Package Manager (app-wide, 25 5.1)

/** What the Package Manager shows when it opens: a world filter (from a world's Packages section) and a package's page. */
interface PkgNav {
  world: string;
  selected: string;
  /** a list filter to open on: 'widgets' shows the packages that are widgets */
  filter: '' | 'widgets';
  /** a tab to open on ('updates': the update strip's Review) */
  tab: '' | 'updates';
  /** a registry package to show on the Browse tab (a wpmu://package link) */
  browse?: string;
  /** Opens the Package Manager on a world (its filter) or a package's page, or on the widget packages. */
  open(world?: string, selected?: string, filter?: '' | 'widgets'): void;
  set(p: Partial<Pick<PkgNav, 'world' | 'selected' | 'filter' | 'tab' | 'browse'>>): void;
}

export const usePkgNav = create<PkgNav>((set) => ({
  world: '',
  selected: '',
  filter: '',
  tab: '',
  open: (world = '', selected = '', filter = '') => {
    set({ world, selected, filter, tab: '', browse: '' });
    useUi.getState().openDialog('packages');
  },
  set: (p) => set(p),
}));

type Show = 'all' | 'client' | 'world' | 'widgets';

// only a real error is a problem (see lib/pkgState): waiting is starting, and a world that is not open never counts
const problem = pkgProblem;

/** The library, the known worlds and a reload, kept current by the engine's "packages" events. */
function useLibrary(): {
  items: LibraryItem[] | null;
  worlds: string[];
  err: string;
  reload(): void;
} {
  const engine = useUi((s) => s.engine);
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [worlds, setWorlds] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const reload = useCallback(() => {
    if (!engine) return;
    void Promise.all([engine.library(), engine.packageWorlds()])
      .then(([l, w]) => {
        setItems(l);
        const saved = useUi.getState().worlds;
        setWorlds(pinnedFirst(w, (n) => saved.find((x) => x.name === n || x.id === n)));
        setErr('');
      })
      .catch((e: unknown) => setErr(errText(e)));
  }, [engine]);
  useEffect(() => {
    reload();
    if (!engine) return;
    const off1 = engine.on('packages', () => reload());
    const off2 = engine.on('extensions', () => reload());
    return () => {
      off1();
      off2();
    };
  }, [engine, reload]);
  return { items, worlds, err, reload };
}

/** Runs an engine call with busy, message and error state. */
function useRun(after: () => void): {
  busy: string;
  msg: string;
  err: string;
  run(what: string, f: () => Promise<string>): Promise<boolean>;
  setErr(e: string): void;
} {
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const run = async (what: string, f: () => Promise<string>): Promise<boolean> => {
    setBusy(what);
    setErr('');
    setMsg('');
    try {
      setMsg(clean(await f()));
      return true;
    } catch (e) {
      setErr(errText(e));
      return false;
    } finally {
      setBusy('');
      after();
    }
  };
  return { busy, msg, err, run, setErr };
}

/** A package's chips: what it is and what state it is in, one look for every list and its page (colour says the meaning, the word says it too). */
export function libraryChips(p: LibraryItem): ChipSpec[] {
  const c: ChipSpec[] = [];
  if (p.managed) c.push({ text: 'Managed', tone: 'ok', title: MANAGED_HINT });
  if (p.builtin) c.push({ text: 'Built-in' });
  if (p.widget) c.push({ text: 'Widget', title: 'This package is a widget: it is listed in the Widget Manager' });
  if (p.kind === 'lib') c.push({ text: 'Library', title: 'Shared code other packages need; it does nothing alone' });
  else if (p.kind === 'mudlet') c.push({ text: 'Mudlet' });
  if (p.scope === 'global' || p.kind === 'extension') c.push({ text: 'Client-wide', title: 'Runs once for every world' });
  if (p.trust === 'game') c.push({ text: 'From a game', title: 'A game sent this package' });
  if (p.linked) c.push({ text: 'Linked folder', tone: 'warn', title: 'Runs the files of a folder on this computer, unchecked' });
  if (p.pinned) c.push({ text: 'Pinned', tone: 'warn', title: `Pinned at ${p.pinned}: updates leave it alone` });
  if (p.state === 'suspended') c.push({ text: 'Off', tone: 'warn', title: 'Switched off: it does nothing until you switch it on' });
  if (problem(p)) c.push({ text: 'Failed', tone: 'bad', title: 'It is broken or failed to start' });
  if (p.screen)
    // a package that is not the client's own, holding a screen permission beyond its own windows, until it is revoked
    c.push({ text: p.screen.label, tone: 'warn', title: p.screen.warning, className: `pkg-badge-screen pkg-badge-screen-${p.screen.level}` });
  return c;
}

function Badges({ p }: { p: LibraryItem }) {
  return (
    <>
      {libraryChips(p).map((c) => (
        <Chip key={c.text} {...c} />
      ))}
    </>
  );
}

/** The player's say over everything a package puts on screen (wpmu.ui.target, wpmu.ui.slot, wpmu.ui.bar): on unless switched off here. */
function OnScreenItems({ p }: { p: LibraryItem }) {
  const engine = useUi((s) => s.engine);
  const fg = useSessions((s) => s.fg ?? '');
  const [on, setOn] = useState(p.screenItems !== false);
  useEffect(() => setOn(p.screenItems !== false), [p.screenItems, p.id]);
  if (p.screenItems === undefined && !p.screen) return null;
  const set = (v: boolean): void => {
    setOn(v);
    void engine?.activate(fg, { tree: SCREEN_ITEMS_TREE, node: '', event: 'set', value: { package: p.id, on: v } }).catch(() => undefined);
  };
  return (
    <section aria-label="On-screen items" className="pkg-sec">
      <h3>On-screen items</h3>
      <label>
        <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /> Allow this package to put items on the screen
      </label>
      {p.screen && (
        <p className={`hint pkg-screen-warning pkg-screen-warning-${p.screen.level}`}>
          <strong>{p.screen.label}.</strong> {p.screen.warning} Revoke its permission in Preferences, Security, to remove this label.
        </p>
      )}
    </section>
  );
}

type Tab = 'installed' | 'browse' | 'updates' | 'problems';

/** The three words, said once at the foot of the window. */
function Terms() {
  return (
    <p className="pkg-terms dim small" data-testid="pkg-terms">
      <strong>Package</strong>: anything you install to add features. <strong>Widget</strong>: a package that puts a window or panel on
      screen. <strong>Library</strong>: shared code that packages need; it does nothing alone.
    </p>
  );
}

/** "3 updates are ready", with Review and Update all; shown on Installed and Browse. */
function UpdatesBanner({ n, review, all, offline }: { n: number; review(): void; all(): void; offline?: boolean }) {
  const id = useId();
  return (
    <div className="pkg-banner pkg-banner-update" role="region" aria-labelledby={id} data-testid="pkg-updates-banner">
      <strong id={id}>
        {n} {n === 1 ? 'update is' : 'updates are'} ready.
      </strong>
      <span className="grow" />
      <button type="button" onClick={review}>
        Review
      </button>
      <button type="button" className="primary" onClick={all} disabled={offline} title={offline ? 'Cannot reach the registry' : undefined}>
        Update all
      </button>
    </div>
  );
}

/** The app-wide Package Manager: Installed, Browse registry, Updates and (only when something is wrong) Problems, over one row and one source bar. */
export function PackageManager() {
  const wl = useWorldLabel();
  const engine = useUi((s) => s.engine);
  const fg = useWorld();
  const nav = usePkgNav();
  const { items: libItems, worlds, err: loadErr, reload } = useLibrary();
  // the engine records why a package is on (its manifest default, a game-type rule, the player's own switch) in defaultState and widgetOn
  const items = libItems;
  const contribOfPkg = usePkgContrib();
  const [paneTabRaw, setPaneTab] = useState<{ id: string; tab: PaneTab }>({ id: '', tab: 'overview' });
  const [askClientWide, setAskClientWide] = useState('');
  const canBrowse = canBrowseRegistry();
  const reg = useRegistry(canBrowse);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<Tab>(nav.tab === 'updates' ? 'updates' : 'installed');
  const [show, setShow] = useState<Show>(nav.world ? 'world' : nav.filter === 'widgets' ? 'widgets' : 'all');
  const [world, setWorld] = useState(nav.world || fg);
  const [apply, setApply] = useState<{ entries: ApplyEntry[]; verb: Verb } | null>(null);
  const [installFrom, setInstallFrom] = useState(false);
  const [done, setDone] = useState<{ results: Outcome[]; notTried: number; notTriedTitles?: string[] } | null>(null);
  const [paneId, setPaneId] = useState('');
  const [paneNote, setPaneNote] = useState<{ text: string; bad?: boolean } | undefined>();
  const [removing, setRemoving] = useState('');
  const [opBusy, setOpBusy] = useState(false);
  const tabsId = useId();
  const close = (): void => {
    usePkgNav.getState().set({ world: '', selected: '', filter: '', tab: '' });
    useUi.getState().openDialog(null);
  };
  useEffect(() => {
    if (nav.world) {
      setWorld(nav.world);
      setShow('world');
      setTab('installed');
    }
  }, [nav.world]);
  useEffect(() => {
    if (nav.tab === 'updates') {
      setTab('updates');
      usePkgNav.getState().set({ tab: '' });
    }
  }, [nav.tab]);
  useEffect(() => {
    if (nav.filter === 'widgets') {
      setShow('widgets');
      setTab('installed');
    }
  }, [nav.filter]);
  useEffect(() => {
    if (!nav.browse) return;
    setTab('browse');
    setPaneId(nav.browse);
    usePkgNav.getState().set({ browse: '' });
  }, [nav.browse]);
  const sel = nav.selected;
  const select = (id: string): void => usePkgNav.getState().set({ selected: id });
  const problems = useMemo(() => (items ?? []).filter(problem), [items]);
  const updates = useMemo(() => {
    // a managed package is part of the app: it changes when the app does, so it is never an update here
    const fromReg = (reg.list?.items ?? []).filter((i) => i.installed && i.update && !i.managed).map(fromRegistry);
    const have = new Set(fromReg.map((e) => e.id));
    const fromLib = (items ?? []).filter((p) => !p.managed && !have.has(p.id)).map(fromLibrary).filter((e) => e.worlds.length > 0);
    // libraries first, then the packages that need them (the order the run goes in)
    return orderUpdates([...fromReg, ...fromLib]);
  }, [items, reg.list]);
  const [details, setDetails] = useState<Record<string, RegistryItem>>({});
  const baseReg = useMemo(() => reg.list?.items ?? [], [reg.list]);
  // permissions and the changelog come from the package's archive: read once, when its detail is opened
  useEffect(() => {
    const it = paneId ? baseReg.find((r) => sameId(r.id, paneId)) : undefined;
    if (!it || details[it.id] || !engine?.registryItemDetail) return;
    void engine
      .registryItemDetail(it.id)
      .then((d) => setDetails((cur) => ({ ...cur, [it.id]: d })))
      .catch(() => setDetails((cur) => ({ ...cur, [it.id]: it })));
  }, [paneId, baseReg, details, engine]);
  const regItems = useMemo(() => baseReg.map((r) => (details[r.id] ? { ...mergeDetail(r, details[r.id]), installed: r.installed, installedVersion: r.installedVersion, update: r.update } : r)), [baseReg, details]);
  const updateOf = useMemo(() => new Map(updates.map((e) => [e.id, e])), [updates]);
  // Problems is a tab only while something is wrong; Browse only where the client can browse
  const active: Tab = tab === 'problems' && problems.length === 0 ? 'installed' : tab === 'browse' && !canBrowse ? 'installed' : tab;
  const match = (p: LibraryItem): boolean => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hay = `${p.id} ${p.title} ${p.description ?? ''} ${p.kind} ${p.where}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  };
  const shown = useMemo(
    () =>
      (items ?? []).filter((p) => {
        if (!match(p)) return false;
        switch (show) {
          case 'client':
            return p.scope === 'global' || p.kind === 'extension';
          case 'world':
            return (
              p.worlds.some((w) => w.world === world) ||
              !!p.widgetOn?.includes(world) ||
              (!!p.global?.on && !p.global.excluded?.includes(world)) ||
              !!p.global?.included?.includes(world) ||
              // a game's library has no switch of its own: it is listed with the world whose game sent it
              (p.trust === 'game' && !!p.originWorlds?.includes(world))
            );
          case 'widgets':
            return !!p.widget;
        }
        return true;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- match reads q
    [items, q, show, world],
  );
  const doneApply = (results: Outcome[], notTried: number, notTriedTitles?: string[]): void => {
    setDone({ results, notTried, notTriedTitles });
    reload();
    reg.reload();
  };
  const cur = items?.find((p) => p.id === sel);
  if (cur?.restorable && engine) {
    return (
      <Dialog title={`Package Manager › ${cur.title}`} onClose={close} wide>
        <RestoreCard p={cur} reload={reload} back={() => select('')} />
      </Dialog>
    );
  }
  if (cur && engine) {
    return (
      <Dialog title={`Package Manager › ${cur.title}`} onClose={close} wide>
        <PackageDetails p={cur} worlds={worlds} reload={reload} back={() => select('')} />
      </Dialog>
    );
  }
  const named = shortNames((items ?? []).map((p) => p.id));
  const row = (p: LibraryItem, versionHere?: string): ReactNode => {
    const up = updateOf.get(p.id);
    const chips = libraryChips(p);
    if (up) chips.unshift({ text: 'Update available', tone: 'update' });
    const ver = versionHere || p.version || '';
    const users = dependentsOf(p.id, items ?? [], regItems);
    const use =
      users.length > 0
        ? `Needed by ${users.map((u) => u.title).join(', ')}`
        : p.kind === 'lib' && !p.builtin
          ? 'Nothing installed needs it'
          : '';
    return (
      <PkgRow
        key={p.id}
        testId={`pkg-row-${p.id}`}
        icon={p.kind === 'lib' ? '▦' : (p.title.trim().charAt(0) || '?').toUpperCase()}
        lib={p.kind === 'lib'}
        title={p.title}
        id={named(p.id)}
        chips={chips}
        line={[problem(p) ? p.stateText : '', p.description, p.kind === 'lib' || problem(p) ? '' : p.stateText, p.kind === 'lib' || problem(p) ? '' : p.stateText.toLowerCase().includes(p.where.toLowerCase()) ? '' : p.where, use].filter(Boolean).join(' · ')}
        onSelect={() => (p.restorable ? select(p.id) : setPaneId(p.id))}
        selected={paneId === p.id}
        menuItems={menuFor(p.id)}
        version={
          up && up.from && up.to ? (
            <span>
              {up.from} <span aria-hidden="true">→</span>
              <span className="sr-only"> to </span> {up.to}
            </span>
          ) : (
            ver
          )
        }
        action={
          up ? (
            <button type="button" className="primary" aria-label={`Update ${p.title}`} onClick={() => setApply({ entries: [up], verb: 'Update' })}>
              Update
            </button>
          ) : p.restorable ? (
            <button type="button" aria-label={`Restore ${p.title}`} onClick={() => select(p.id)}>
              Restore
            </button>
          ) : p.state === 'suspended' ? (
            <button type="button" aria-label={`Switch on ${p.title}`} onClick={() => void setOff(p.id, false)}>
              Switch on
            </button>
          ) : problem(p) ? (
            <button type="button" aria-label={`Review ${p.title}`} onClick={() => setPaneId(p.id)}>
              Review
            </button>
          ) : undefined
        }
      />
    );
  };
  const model = paneId ? buildModel(paneId, items, regItems) : null;
  const paneTab: PaneTab = paneTabRaw.id === paneId ? paneTabRaw.tab : 'overview';
  const flash = (text: string, bad?: boolean): void => setPaneNote({ text, bad });
  const setOff = async (id: string, off: boolean): Promise<void> => {
    if (!engine) return;
    setOpBusy(true);
    try {
      flash((await engine.libraryOp({ op: off ? 'suspend' : 'resume', id })).replace(/^%\s*/, '') || (off ? 'Switched off.' : 'Switched on.'));
    } catch (e) {
      flash(errText(e), true);
    }
    setOpBusy(false);
    reload();
  };
  const pin = async (id: string, on: boolean): Promise<void> => {
    if (!engine) return;
    setOpBusy(true);
    try {
      flash((await engine.libraryOp(on ? { op: 'pin', id } : { op: 'pin', id, arg: 'off' })).replace(/^%\s*/, ''));
    } catch (e) {
      flash(errText(e), true);
    }
    setOpBusy(false);
    reload();
  };
  const paneActions = (m: NonNullable<typeof model>): PaneActions => ({
    apply: (verb) => {
      const up = updateOf.get(m.id);
      const entry = verb === 'Update' && up ? up : m.reg ? fromRegistry(m.reg) : undefined;
      if (entry) setApply({ entries: [entry], verb });
    },
    remove: () => setRemoving(m.id),
    setOff: (off) => void setOff(m.id, off),
    pin: (on) => void pin(m.id, on),
    manage: () => select(m.id),
    openTab: (t, o) => {
      setPaneNote(undefined);
      setPaneId(m.id);
      setPaneTab({ id: m.id, tab: t });
      setAskClientWide(o?.clientWide ? m.id : '');
    },
    pick: (id) => {
      setPaneNote(undefined);
      setAskClientWide('');
      setPaneId(id);
    },
    copyId: () => {
      void navigator.clipboard?.writeText(m.id).then(
        () => flash(`Copied ${m.id}.`),
        () => flash(`Could not copy: the id is ${m.id}.`, true),
      );
      setPaneId(m.id);
    },
    showWhere: () => {
      setPaneNote(undefined);
      setPaneTab({ id: m.id, tab: 'overview' });
      setPaneId(m.id);
      setTimeout(() => document.getElementById('pkg-where')?.scrollIntoView?.({ block: 'start' }), 50);
    },
    close: () => {
      setPaneId('');
    },
  });
  const offlineNow = !!reg.err;
  const menuFor = (id: string): MenuItem[] => {
    const m = buildModel(id, items, regItems);
    return m ? rowMenu(m, paneActions(m), { offline: offlineNow, busy: opBusy }) : [];
  };
  const tabs: TabSpec[] = [
    { key: 'installed', label: 'Installed' },
    ...(canBrowse ? [{ key: 'browse', label: 'Browse registry' }] : []),
    { key: 'updates', label: 'Updates', count: updates.length, tone: updates.length ? ('update' as const) : ('neutral' as const) },
    ...(problems.length ? [{ key: 'problems', label: 'Problems', count: problems.length, tone: 'warn' as const }] : []),
  ];
  const updateAll = (): void => setApply({ entries: updates, verb: 'Update' });
  const Banner =
    updates.length > 0 && active !== 'updates' ? <UpdatesBanner n={updates.length} review={() => setTab('updates')} all={updateAll} offline={!!reg.err} /> : null;
  return (
    <Dialog title="Package Manager" onClose={close} wide size="prefs">
      <div className="pkg-manager">
        <Tabs tabs={tabs} active={active} onPick={(k) => setTab(k as Tab)} label="Package Manager" idBase={tabsId} />
        {canBrowse && <SourceBar reg={reg} />}
        {Banner}
        <div className={`pkg-body${model ? ' has-pane' : ''}`}>
        <div className="pkg-panel" role="tabpanel" {...panelIds(tabsId, active)}>
          {active === 'browse' && (
            <RegistryBrowse
              reg={reg}
              busy={false}
              onApply={(entries, verb) => setApply({ entries, verb })}
              selected={paneId}
              menuFor={menuFor}
              onSelect={(id) => {
                setPaneNote(undefined);
                setPaneId(id);
              }}
            />
          )}
          {active === 'updates' && (
            <section className="pkg-pane" aria-label="Updates">
              <div className="pkg-toolbar">
                <span className="grow dim">
                  {updates.length ? `${updates.length} ${updates.length === 1 ? 'package has' : 'packages have'} a newer version.` : ''}
                </span>
                <button type="button" className="primary" disabled={updates.length === 0 || !!reg.err} title={reg.err ? 'Cannot reach the registry' : undefined} onClick={updateAll}>
                  Update all
                </button>
              </div>
              {reg.err && (
                <p className="hint" data-testid="pkg-updates-offline">
                  The registry cannot be reached, so only updates of what is already in your library are listed. {reg.checkedAt ? '' : 'Try Check now.'}
                </p>
              )}
              {updates.length === 0 && (
                <div className="pkg-empty">
                  <p>Everything is up to date.</p>
                  {canBrowse && (
                    <button type="button" disabled={reg.loading} onClick={() => reg.reload(true)}>
                      Check now
                    </button>
                  )}
                </div>
              )}
              <ul className="pkg-list" aria-label="Updates">
                {updates.map((e) => (
                  <PkgRow
                    key={e.id}
                    testId={`update-row-${e.id}`}
                    icon={e.kind === 'library' ? '▦' : (e.title.trim().charAt(0) || '?').toUpperCase()}
                    lib={e.kind === 'library'}
                    title={e.title}
                    id={named(e.id)}
                    chips={[
                      { text: 'Update available', tone: 'update' },
                      ...(e.widget ? [{ text: 'Widget' }] : []),
                      ...(e.scope === 'global' ? [{ text: 'Client-wide' }] : []),
                    ]}
                    line={e.description}
                    onSelect={() => setPaneId(e.id)}
                    selected={paneId === e.id}
                    menuItems={menuFor(e.id)}
                    version={
                      e.from && e.to ? (
                        <span>
                          {e.from} <span aria-hidden="true">→</span>
                          <span className="sr-only"> to </span> {e.to}
                        </span>
                      ) : (
                        (e.to ?? '')
                      )
                    }
                    action={
                      <button type="button" className="primary" aria-label={`Update ${e.title}`} onClick={() => setApply({ entries: [e], verb: 'Update' })}>
                        Update
                      </button>
                    }
                  />
                ))}
              </ul>
            </section>
          )}
          {active === 'problems' && (
            <section className="pkg-pane" aria-label="Problems">
              <p className="hint">These packages are broken or failed to start. Open one for the reason and what to do.</p>
              <ul className="pkg-list" aria-label="Packages with problems">
                {problems.map((p) => row(p))}
              </ul>
            </section>
          )}
          {active === 'installed' && (
            <section className="pkg-pane" aria-label="Installed">
              <div className="pkg-toolbar">
                <input type="search" aria-label="Search packages" placeholder="Search installed packages…" value={q} onChange={(e) => setQ(e.target.value)} />
                <label className="pkg-filter-ctl">
                  Show{' '}
                  <select aria-label="Show" value={show} onChange={(e) => setShow(e.target.value as Show)}>
                    <option value="all">All packages</option>
                    <option value="client">Client-wide</option>
                    <option value="world">In a world</option>
                    <option value="widgets">Widgets</option>
                  </select>
                </label>
                {show === 'world' && (
                  <select aria-label="World filter" value={world} onChange={(e) => setWorld(e.target.value)}>
                    {!worlds.includes(world) && <option value={world}>{(world && wl(world)) || '(choose a world)'}</option>}
                    {worlds.map((w) => (
                      <option key={w} value={w}>
                        {wl(w)}
                      </option>
                    ))}
                  </select>
                )}
                <span className="grow" />
                <button type="button" onClick={() => setInstallFrom(true)}>
                  Install from…
                </button>
              </div>
              {!items && !loadErr && (
                <>
                  <p aria-busy="true">Reading the library…</p>
                  <SkeletonRows label="Reading the library" />
                </>
              )}
              {loadErr && (
                <p role="alert" className="err">
                  {loadErr}
                </p>
              )}
              {items && (
                <ul className="pkg-list" aria-label="Packages">
                  {shown.map((p) => row(p, (show === 'world' && p.worlds.find((w) => w.world === world)?.ver?.running) || undefined))}
                </ul>
              )}
              {items && shown.length === 0 && (
                <div className="pkg-empty">
                  {items.length === 0 ? (
                    <>
                      <p>Nothing installed yet. Browse the registry, or install from a file.</p>
                      {canBrowse && (
                        <button type="button" className="primary" onClick={() => setTab('browse')}>
                          Browse registry
                        </button>
                      )}
                    </>
                  ) : q.trim() ? (
                    <>
                      <p>No packages match “{q.trim()}”.</p>
                      <button type="button" onClick={() => setQ('')}>
                        Clear search
                      </button>
                    </>
                  ) : (
                    <p>
                      {show === 'world' && world
                        ? `No packages in ${wl(world)}. Install one with Install from…, or add one from your library in the world's Packages section.`
                        : 'No packages match.'}
                    </p>
                  )}
                </div>
              )}
              {show === 'world' && world && (
                <UpdateAll key={world} world={world} disabled={!(items ?? []).some((p) => p.worlds.some((w) => w.world === world))} />
              )}
              <RelayPackages worlds={worlds} after={reload} />
            </section>
          )}
          {done && <Results results={done.results} notTried={done.notTried} notTriedTitles={done.notTriedTitles} />}
        </div>
        {model ? (
          <DetailPane
            m={model}
            lib={items}
            reg={regItems}
            actions={paneActions(model)}
            busy={opBusy}
            offline={offlineNow}
            note={paneNote}
            tab={paneTab}
            onTab={(t) => {
              setPaneTab({ id: model.id, tab: t });
              setAskClientWide('');
            }}
            contrib={contribOfPkg(model.id)}
            tabBody={
              model.lib && !model.lib.restorable && paneTab !== 'overview' ? (
                <PackageDetails
                  key={`${model.id}-${paneTab}-${askClientWide}`}
                  p={model.lib}
                  worlds={worlds}
                  reload={reload}
                  back={() => setPaneId('')}
                  part={paneTab}
                  startClientWide={askClientWide === model.id}
                />
              ) : null
            }
          />
        ) : (
          <div className="pkg-detail pkg-detail-empty dim" data-testid="pkg-detail-empty">
            <p>Select a package to see what it is, what it needs and what it may do.</p>
          </div>
        )}
        </div>
        <Terms />
      </div>
      {apply && (
        <ApplyDialog
          entries={apply.entries}
          verb={apply.verb}
          worlds={worlds}
          initialWorld={world || fg}
          worldLabel={wl}
          registry={regItems}
          installed={items ?? []}
          onClose={() => setApply(null)}
          onDone={doneApply}
        />
      )}
      {removing && (() => {
        const rm = buildModel(removing, items, regItems);
        return rm ? (
          <RemoveDialog
            m={rm}
            dependents={removalOrder(rm.id, items ?? [], regItems)}
            onClose={() => setRemoving('')}
            onDone={(text, bad) => {
              flash(text, bad);
              reload();
              reg.reload();
            }}
          />
        ) : null;
      })()}
      {installFrom && (
        <Dialog title="Install from…" onClose={() => setInstallFrom(false)} size="small">
          <InstallBar worlds={worlds} initial={show === 'world' && world ? world : fg} after={reload} />
        </Dialog>
      )}
    </Dialog>
  );
}

/** A package that comes with WaypointMU and is not installed: Restore puts the app's own copy back (no network, no question). */
function RestoreCard({ p, reload, back }: { p: LibraryItem; reload(): void; back(): void }) {
  const engine = useUi((s) => s.engine);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const restore = async (): Promise<void> => {
    if (!engine) return;
    setBusy(true);
    setErr('');
    try {
      setMsg(await engine.libraryOp({ op: 'restore', id: p.id }));
      reload();
    } catch (e) {
      setErr(errText(e));
    }
    setBusy(false);
  };
  return (
    <div className="pkg-details" data-testid="pkg-restore">
      <button type="button" onClick={back}>
        ‹ Back
      </button>
      <h3>{p.title}</h3>
      <p>{p.stateText}. {p.description}</p>
      <p className="hint">{p.note}</p>
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => void restore()}>
          Restore
        </button>
      </div>
      <Status busy={busy ? 'restoring' : ''} msg={msg} err={err} />
    </div>
  );
}

/** Install from a file, a URL, Mudlet's repository or a linked folder, into a world chosen here: always on this computer. */
function InstallBar({ worlds, initial, after }: { worlds: string[]; initial: string; after(): void }) {
  const wl = useWorldLabel();
  const engine = useUi((s) => s.engine);
  const [world, setWorld] = useState(initial);
  const [url, setUrl] = useState('');
  useEffect(() => setWorld(initial), [initial]);
  const { busy, msg, err, run, setErr } = useRun(after);
  const where = useWhere(world);
  const fromFile = async (): Promise<void> => {
    if (!engine) return;
    const p = await engine.pickPackageFile().catch((e: unknown) => {
      setErr(errText(e));
      return '';
    });
    if (p) await run('install', () => engine.packageInstall(world, p, 'file'));
  };
  const link = async (): Promise<void> => {
    if (!engine) return;
    const p = await engine.pickFolder('Link a package folder: choose the folder that holds mudpackage.json (or a Mudlet package\'s config.lua)', '').catch((e: unknown) => {
      setErr(errText(e));
      return '';
    });
    if (p) await run('link', () => engine.packageLink(world, p));
  };
  const none = !world;
  const offWhy = busy ? 'Another package action is running' : none ? 'Open a world first: packages are installed into a world' : undefined;
  return (
    <section className="pkg-install" aria-label="Install">
      <div className="pkg-install-where">
        <label>
          Install into{' '}
          <select aria-label="Install into world" value={world} onChange={(e) => setWorld(e.target.value)}>
            {!worlds.includes(world) && <option value={world}>{(world && wl(world)) || '(choose a world)'}</option>}
            {worlds.map((w) => (
              <option key={w} value={w}>
                {wl(w)}
              </option>
            ))}
          </select>
        </label>{' '}
        <span className="dim" data-testid="pkg-install-where">
          {where
            ? `${where.text.charAt(0).toUpperCase()}${where.text.slice(1)}.`
            : `Installs ${packagesWhere()}.`}
        </span>
      </div>
      <div className="actions">
        {!hostHidesPackageAction('install-file') && (
          <button type="button" disabled={!!busy || none} title={offWhy} onClick={() => void fromFile()}>
            Install from file…
          </button>
        )}
        {showMudlet() && (
          <button
            type="button"
            disabled={!!busy}
            onClick={() => {
              if (world) useSessions.setState({ fg: world });
              useUi.getState().openDialog('mudletrepo');
            }}
          >
            Mudlet repository…
          </button>
        )}
        {!hostHidesPackageAction('link') && (
        <button
          type="button"
          disabled={!!busy || none}
          title={offWhy || "Run a package from a folder on this computer, unsigned, for development. Choose the folder that holds mudpackage.json (your build's dist folder) or a Mudlet package. Developer mode must be on."}
          onClick={() => void link()}
        >
          Link a folder…
        </button>
        )}
      </div>
      <form
        className="pkg-url"
        onSubmit={(e) => {
          e.preventDefault();
          if (url.trim())
            void run('install', () => engine!.packageInstall(world, url.trim(), 'url')).then(() =>
              setUrl(''),
            );
        }}
      >
        <label htmlFor="pkg-url">Install from URL or name</label>
        <input
          id="pkg-url"
          type="text"
          placeholder="https://…/package.mudcpk, or kind/owner/package"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <button type="submit" disabled={!!busy || none || !url.trim()} title={offWhy || (url.trim() ? undefined : 'Type a URL or a package name first')}>
          Install
        </button>
      </form>
      <Status busy={busy} msg={msg} err={err} />
    </section>
  );
}

function Status({ busy, msg, err }: { busy: string; msg: string; err: string }) {
  return (
    <>
      {busy && <p aria-busy="true">Working: {busy}…</p>}
      {msg && <p role="status">{msg}</p>}
      {err && (
        <p role="alert" className="err">
          {err}
        </p>
      )}
    </>
  );
}

/** Packages a relay itself runs for attached worlds (installed there earlier or by its owner): read only, with "Install on this computer". */
function RelayPackages({ worlds, after }: { worlds: string[]; after(): void }) {
  const engine = useUi((s) => s.engine);
  const attachedWorlds = useMemo(() => worlds.filter(isAttachedWorld), [worlds]);
  const [lists, setLists] = useState<
    { world: string; host: string; list: PackageInfo[]; old: PackageInfo[] }[]
  >([]);
  const { busy, msg, err, run } = useRun(after);
  useEffect(() => {
    if (!engine || attachedWorlds.length === 0) {
      setLists([]);
      return;
    }
    let dead = false;
    void Promise.all(
      attachedWorlds.map(async (w) => {
        const [list, where, old] = await Promise.all([
          engine.relayPackages(w).catch(() => [] as PackageInfo[]),
          engine.packageWhere(w).catch(() => null),
          engine.oldAttachedPackages(w).catch(() => [] as PackageInfo[]),
        ]);
        return { world: w, host: where?.host ?? 'the relay', list, old };
      }),
    ).then((l) => {
      if (!dead) setLists(l.filter((x) => x.list.length > 0 || x.old.length > 0));
    });
    return () => {
      dead = true;
    };
  }, [engine, attachedWorlds]);
  if (lists.length === 0) return null;
  return (
    <section className="pkg-relay" aria-label="Relay packages" data-testid="pkg-relay">
      <h3>Relay packages</h3>
      <p className="hint">
        These run on the relay itself, not {packagesWhere()}. Manage them there; removing one from a relay is
        done on the relay. To run one here instead, install it {packagesWhere()}.
      </p>
      {lists.map(({ world, host, list, old }) => (
        <div key={world}>
          {old.length > 0 && (
            <div data-testid="pkg-old-attached">
              <h4>
                Installed by an earlier version for world {displayWorldName(world)}{' '}
                <span className="dim">(under its old name, so it does not run)</span>
              </h4>
              <ul>
                {old.map((p) => (
                  <li key={p.name}>
                    <strong>{p.title !== p.name ? `${p.title} (${p.name})` : p.name}</strong>{' '}
                    {p.version ?? ''}{' '}
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => void run('install', () => engine!.installOldPackageHere(world, p.name))}
                    >
                      Install {packagesWhere()}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {list.length > 0 && (
            <h4>
              Runs on {host}: manage it there <span className="dim">(world {displayWorldName(world)})</span>
            </h4>
          )}
          <ul>
            {list.map((p) => (
              <li key={p.name}>
                <strong>{p.title !== p.name ? `${p.title} (${p.name})` : p.name}</strong> {p.version ?? ''}{' '}
                <span className="dim">
                  {KIND[p.kind] ?? p.kind}, from {ORIGIN[p.origin] ?? p.origin}, {p.enabled ? 'on' : 'off'}
                </span>{' '}
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => void run('install', () => engine!.installRelayPackageHere(world, p.name))}
                >
                  Install {packagesWhere()}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <Status busy={busy} msg={msg} err={err} />
    </section>
  );
}

// ---------------------------------------------------------------- a package's page

/** The client-level capabilities a package declares, one line each in the engine's words (25 7.2). */
function CapLines({ caps }: { caps?: LibraryItem['clientCaps'] }) {
  if (!caps || caps.length === 0) return null;
  return (
    <ul className="pkg-caps" aria-label="What it can do across your client" data-testid="client-caps">
      {caps.map((c) => (
        <li key={c.cap}>
          {c.wording} <span className="dim mono">({c.cap})</span>
        </li>
      ))}
    </ul>
  );
}

/** The client-level prompt (25 7.2): its own look, no default button, Run only after the acknowledgement is ticked. */
export function ClientLevelPrompt({
  p,
  onCancel,
  onApprove,
  onWorldInstead,
  inline,
}: {
  p: Pick<
    LibraryItem,
    'id' | 'title' | 'version' | 'author' | 'signer' | 'kind' | 'lang' | 'linked' | 'canWorld' | 'clientCaps'
  >;
  onCancel(): void;
  onApprove(): void;
  onWorldInstead?(): void;
  /** shown in place, in the package's own tab, instead of over the window */
  inline?: boolean;
}) {
  const [ok, setOk] = useState(false);
  const tf = p.lang === 'tf';
  const buttons = (
    <>
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
      <button type="button" className="danger" disabled={!ok} onClick={onApprove}>
        Run client-wide
      </button>
    </>
  );
  const wrap = (children: ReactNode): ReactNode =>
    inline ? (
      <div className="pkg-inline-confirm" role="group" aria-label="Run client-wide?" data-testid="client-prompt-inline">
        {children}
        <div className="actions">{buttons}</div>
      </div>
    ) : (
      <Dialog title="Run a CLIENT EXTENSION" onClose={onCancel} footer={buttons}>
        {children}
      </Dialog>
    );
  return wrap(
      <div className="pkg-client-prompt" data-testid="client-prompt">
        <p>
          <strong>
            {p.title} {p.version ?? ''}
          </strong>{' '}
          {p.author ? `by ${p.author}` : ''}{' '}
          <span className="dim">{p.signer ? `signed by ${p.signer}` : 'unsigned'}</span>
        </p>
        <p className="pkg-warn">
          This is not a package for one game. It runs once for your whole client and can see and act in EVERY
          world you play, including what you type there
          {p.kind === 'mudlet'
            ? ' (Mudlet’s API gives it every world’s input and output, and sending to any world)'
            : ''}
          .
        </p>
        {tf && can('localFiles') && (
          <p className="pkg-warn" role="alert">
            It can run programs on this computer (TF has /sh).
          </p>
        )}
        {(p.linked || !p.signer) && <p className="pkg-warn">Nobody has checked this code.</p>}
        <CapLines caps={p.clientCaps} />
        <p>It cannot read your passwords or change security settings.</p>
        {p.canWorld && onWorldInstead && (
          <p>
            Run it in worlds instead? Its manifest allows that.{' '}
            <button type="button" onClick={onWorldInstead}>
              Run in worlds instead
            </button>
          </p>
        )}
        <label>
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> I understand this
          extension can read and act in all my worlds.
        </label>
      </div>,
  );
}

const dataSize = (n: number): string =>
  n >= 1 << 20
    ? `${(n / (1 << 20)).toFixed(1)} MiB`
    : n >= 1024
      ? `${Math.round(n / 1024)} KB`
      : `${n} bytes`;

/**
 * A package's data in one world (waypointmu 25 1.3, 1.4): its size, Open data folder and Reset this
 * world's data (after a confirm: the package sees its own files again, other worlds keep theirs).
 */
export function WorldDataRow({ world, id, title }: { world: string; id: string; title: string }) {
  const engine = useUi((s) => s.engine);
  const [data, setData] = useState<PackageData | null>(null);
  const [ask, setAsk] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const load = useCallback(() => {
    if (!engine) return;
    void engine
      .packageData(world, id)
      .then(setData)
      .catch(() => setData(null));
  }, [engine, world, id]);
  useEffect(() => load(), [load]);
  const fail = (e: unknown): void =>
    setErr(String(e instanceof Error ? e.message : e).replace(/^Error: /, ''));
  return (
    <div className="pkg-data" data-testid={`pkg-data-${world}`}>
      <span>
        {displayWorldName(world)} data: {data ? (data.files ? dataSize(data.size) : 'none yet') : '-'}
      </span>{' '}
      {!hostHidesPackageAction('data-folder') && (
        <>
          <button
            type="button"
            title={data?.dir}
            onClick={() => void engine?.openPackageData(world, id).catch(fail)}
          >
            Open data folder
          </button>{' '}
        </>
      )}
      <button type="button" disabled={!data} onClick={() => setAsk(true)}>
        Reset this world&rsquo;s data…
      </button>
      {ask && (
        <Ask
          q={{
            text: `Reset ${title}'s data in ${displayWorldName(world)}? What it saved there (settings, downloads, caches) is deleted and it starts again with its own files. Other worlds keep theirs.`,
            yes: `Reset its data in ${displayWorldName(world)}`,
            run: () =>
              void engine
                ?.resetPackageData(world, id)
                .then((m) => {
                  setMsg(m.replace(/^%\s*/, ''));
                  load();
                })
                .catch(fail),
          }}
          onNo={() => setAsk(false)}
        />
      )}
      {msg && <span role="status"> {msg}</span>}
      {err && (
        <span role="alert" className="err">
          {' '}
          {err}
        </span>
      )}
    </div>
  );
}

const STATE_TEXT: Record<string, string> = {
  running: 'running',
  waiting: 'waiting',
  failed: 'failed',
  breached: 'switched off (limits)',
  stopped: 'stopped (scripts off)',
  excluded: 'excluded',
  inactive: 'not active',
};

export function stateLine(state: string, why?: string): string {
  const s = STATE_TEXT[state] ?? state;
  return why ? `${s}: ${why}` : s;
}

/** The parts of a package's page the detail pane shows as its own tabs; 'all' is the whole old page. */
export type ManagePart = 'all' | 'settings' | 'worlds' | 'permissions' | 'versions';

/**
 * A package's page: overview, activation per world (order, auto-add rule, scope), suspend, uninstall here or everywhere.
 * In the detail pane one tab shows one part of it (the same controls); the old full page shows them all.
 */
export function PackageDetails({
  p,
  worlds,
  reload,
  back,
  part = 'all',
  startClientWide,
}: {
  p: LibraryItem;
  worlds: string[];
  reload(): void;
  back(): void;
  part?: ManagePart;
  /** open with the client-wide question already asked (the row menu's "Run client-wide…") */
  startClientWide?: boolean;
}) {
  const all = part === 'all';
  const inPane = !all;
  const on = (...ps: ManagePart[]): boolean => all || ps.includes(part);
  const engine = useUi((s) => s.engine)!;
  const { busy, msg, err, run } = useRun(reload);
  const [ask, setAsk] = useState<Question | null>(null);
  const [prompt, setPrompt] = useState(!!startClientWide && p.scope !== 'global' && p.canGlobal);
  const [keep, setKeep] = useState(true);
  const op = (o: LibraryOp): Promise<boolean> => run(o.op, () => engine.libraryOp(o));
  const ext = p.kind === 'extension';
  const lib = p.kind === 'lib';
  const allWorlds = useMemo(
    () =>
      pinnedFirst(
        [...new Set([...worlds, ...p.worlds.map((w) => w.world)])].sort((a, b) => a.localeCompare(b)),
        (n) => useUi.getState().worlds.find((x) => x.name === n || x.id === n),
      ),
    [worlds, p.worlds],
  );
  const activate = async (world: string): Promise<void> => {
    const notice = await engine.adoptionNotice(world, p.id).catch(() => '');
    if (notice)
      setAsk({
        text: notice,
        yes: `Add it to ${displayWorldName(world)}`,
        run: () => void op({ op: 'activate', id: p.id, world }),
      });
    else await op({ op: 'activate', id: p.id, world });
  };
  const goGlobal = (): void => setPrompt(true);
  const approveGlobal = async (): Promise<void> => {
    setPrompt(false);
    // a re-activation (25 2.1): it stops in its worlds and runs client-wide (Manager.Rescope)
    await op({ op: 'scope', id: p.id, arg: 'global', approved: true });
  };
  const rule = p.autoAdd && (p.autoAdd.all || p.autoAdd.gameTypes.length) ? p.autoAdd : undefined;
  const [ruleMode, setRuleMode] = useState<'off' | 'all' | 'types'>(
    rule ? (rule.all ? 'all' : 'types') : 'off',
  );
  const [types, setTypes] = useState(rule?.gameTypes.join(', ') ?? '');
  const uninstall = (): void => {
    const here = p.worlds.map((w) => w.world);
    setAsk({
      text:
        here.length > 0
          ? `Uninstall ${p.title} everywhere? It is in ${here.join(', ')}; it is deactivated there first${keep ? ' and each world’s data is kept' : ' and each world’s data is deleted'}. To take it out of one world only, use Remove from that world.`
          : `Uninstall ${p.title} from ${packagesWhere().replace(/^on /, '')}?`,
      yes: 'Uninstall everywhere',
      run: () => void op({ op: 'uninstall', id: p.id, keepData: keep }).then((ok) => ok && back()),
    });
  };
  return (
    <div className={`pkg-details${inPane ? ' pkg-details-tab' : ''}`} data-testid={inPane ? `pkg-tab-${part}` : 'pkg-details'}>
      {all && (
        <div className="pkg-details-head">
          <button type="button" onClick={back}>
            ‹ Back
          </button>{' '}
          <strong>
            {p.title} {p.version ?? ''}
          </strong>{' '}
          <Badges p={p} />
          {p.description && <span className="dim"> “{p.description}”</span>}
          {p.author && <span className="dim"> by {p.author}</span>}
        </div>
      )}
      {ask && <Ask q={ask} onNo={() => setAsk(null)} />}
      {prompt && (
        <ClientLevelPrompt
          p={p}
          inline={inPane}
          onCancel={() => setPrompt(false)}
          onApprove={() => void approveGlobal()}
          onWorldInstead={() => setPrompt(false)}
        />
      )}
      {on('permissions') && <OnScreenItems p={p} />}
      {part === 'permissions' && (p.kind === 'extension' || p.clientCaps?.length) ? (
        <section aria-label="Client reach" className="pkg-sec">
          <h3>Client reach</h3>
          <CapLines caps={p.clientCaps} />
          {p.kind === 'extension' && <p className="hint">This extension can act on your whole client.</p>}
        </section>
      ) : null}
      {all && (
      <section aria-label="Overview" className="pkg-sec">
        <h3>Overview</h3>
        <dl className="pkg-facts">
          <dt>Kind</dt>
          <dd>{kindText(p.kind, p.lang)}</dd>
          <dt>State</dt>
          <dd data-testid="pkg-state">{p.stateText}</dd>
          {p.defaultState?.declared || p.defaultState?.on ? (
            <>
              <dt>Default</dt>
              <dd data-testid="pkg-default">
                {p.defaultState.text}
                {p.defaultState.reason ? `: ${p.defaultState.reason}` : ''}
              </dd>
            </>
          ) : null}
          <dt>Active</dt>
          <dd data-testid="pkg-where-active">{p.where}</dd>
          <dt>Trust</dt>
          <dd>
            {TRUST[p.trust] ?? p.trust}
            {p.signer ? `, signed by ${p.signer}` : p.kind === 'mudlet' ? ', unsigned' : ''}
          </dd>
          {p.originWorlds && p.originWorlds.length > 0 && (
            <>
              <dt>Delivered by</dt>
              <dd>the game of world {p.originWorlds.join(', ')}</dd>
            </>
          )}
          <dt>From</dt>
          <dd className="pkg-break">
            {ORIGIN[p.origin ?? ''] ?? p.origin} {p.source && p.source !== p.origin ? p.source : ''}
          </dd>
          {p.path && (
            <>
              <dt>Files</dt>
              <dd className="pkg-break">{p.path}</dd>
            </>
          )}
          {p.sha256 && (
            <>
              <dt>SHA-256</dt>
              <dd className="pkg-break mono">{p.sha256}</dd>
            </>
          )}
          {p.installed ? (
            <>
              <dt>Installed</dt>
              <dd>{new Date(p.installed).toLocaleString()}</dd>
            </>
          ) : null}
          {p.versions.length > 1 && (
            <>
              <dt>Versions</dt>
              <dd>{p.versions.join(', ')}</dd>
            </>
          )}
        </dl>
        {p.note && <p className="hint">{p.note}</p>}
      </section>
      )}

      {on('versions') && !ext && !lib && <VersionSection p={p} run={run} busy={!!busy} />}

      {on('worlds') && lib && (
        <section aria-label="Activation" className="pkg-sec">
          <h3>Activation</h3>
          <p>A library: the packages that need it load it. It is not activated by itself.</p>
        </section>
      )}

      {on('worlds') && ext && p.global && (
        <section aria-label="Activation" className="pkg-sec">
          <h3>Activation</h3>
          <label>
            <input
              type="checkbox"
              checked={p.global.on}
              disabled={!!busy}
              onChange={() => void op({ op: p.global!.on ? 'global-off' : 'global-on', id: p.id })}
            />{' '}
            Run client-wide
          </label>
          <p className="hint">
            Except in these worlds (it may not act there):
          </p>
          <ul className="pkg-worlds">
            {allWorlds.map((w) => {
              const excluded = p.global!.excluded.includes(w);
              return (
                <li key={w}>
                  <label>
                    <input
                      type="checkbox"
                      checked={excluded}
                      disabled={!!busy}
                      aria-label={`Exclude ${w}`}
                      onChange={() =>
                        void op({ op: excluded ? 'global-include' : 'global-exclude', id: p.id, world: w })
                      }
                    />{' '}
                    {w}
                  </label>
                </li>
              );
            })}
          </ul>
          {all && <p className="hint">This extension can act on your whole client.</p>}
          {all && <CapLines caps={p.clientCaps} />}
        </section>
      )}

      {on('worlds') && !ext && !lib && (
        <section aria-label="Activation" className="pkg-sec">
          <h3>Activation</h3>
          <p>
            Scope: <strong>{p.scope === 'global' ? 'Client-wide' : 'World'}</strong>{' '}
            {p.scope === 'global' ? '(one context for the whole client)' : '(one jailed copy per world)'}{' '}
            {p.scope !== 'global' &&
              (p.canGlobal ? (
                inPane ? (
                  <label className="pkg-toggle">
                    <input type="checkbox" checked={prompt} disabled={!!busy} onChange={() => (prompt ? setPrompt(false) : goGlobal())} /> Run client-wide
                  </label>
                ) : (
                  <button type="button" disabled={!!busy} onClick={goGlobal}>
                    Run client-wide…
                  </button>
                )
              ) : (
                <span className="dim">
                  {p.trust === 'game'
                    ? '(a game’s package runs only in worlds)'
                    : '(not offered: its manifest lists world only)'}
                </span>
              ))}
            {p.scope === 'global' && p.canWorld && (
              <button
                type="button"
                disabled={!!busy}
                onClick={() => void op({ op: 'scope', id: p.id, arg: 'world' })}
              >
                Run in worlds instead
              </button>
            )}
          </p>
          {p.scope === 'global' && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={!!p.global?.on}
                  disabled={!!busy}
                  onChange={() => (p.global?.on ? void op({ op: 'global-off', id: p.id }) : goGlobal())}
                />{' '}
                Run client-wide
              </label>
              {p.global?.on && (
                <ul className="pkg-worlds" aria-label="Except in these worlds">
                  {allWorlds.map((w) => {
                    const excluded = p.global!.excluded.includes(w);
                    return (
                      <li key={w}>
                        <label>
                          <input
                            type="checkbox"
                            checked={excluded}
                            aria-label={`Exclude ${w}`}
                            onChange={() =>
                              void op({
                                op: excluded ? 'global-include' : 'global-exclude',
                                id: p.id,
                                world: w,
                              })
                            }
                          />{' '}
                          except {w}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
          {p.scope !== 'global' && (
            <>
              <table className="pkg-table" aria-label={`Worlds of ${p.id}`}>
                <tbody>
                  {allWorlds.map((w) => {
                    const a = p.worlds.find((x) => x.world === w);
                    const on = !!a && a.state !== 'inactive';
                    const game = p.trust === 'game' && !(p.originWorlds ?? []).includes(w);
                    return (
                      <tr key={w} data-testid={`pkg-world-${w}`}>
                        <td>
                          <label>
                            <input
                              type="checkbox"
                              checked={on}
                              disabled={!!busy || p.state === 'suspended'}
                              aria-label={`Active in ${displayWorldName(w)}`}
                              onChange={() =>
                                void (on ? op({ op: 'deactivate', id: p.id, world: w }) : activate(w))
                              }
                            />{' '}
                            {displayWorldName(w)}
                          </label>
                          {game && !a && (
                            <span className="dim small"> (delivered by another world’s game)</span>
                          )}
                        </td>
                        <td>{a ? (worldClosed(a) ? 'Not open' : stateLine(a.state, a.why)) : '-'}</td>
                        <td>
                          {a?.position ? `position ${a.position} of ${a.of}` : ''}
                          {a?.rule ? ' · added by rule' : ''}
                          {a?.adoptedFrom?.length ? ` · adopted from ${a.adoptedFrom.join(', ')}` : ''}
                        </td>
                        <td className="pkg-row-acts">
                          {a && (
                            <>
                              <button
                                type="button"
                                aria-label={`Move up in ${w}`}
                                disabled={!!busy || (a.position ?? 1) <= 1}
                                onClick={() =>
                                  void op({ op: 'order', id: p.id, world: w, pos: (a.position ?? 1) - 1 })
                                }
                              >
                                ▲
                              </button>
                              <button
                                type="button"
                                aria-label={`Move down in ${w}`}
                                disabled={!!busy || (a.position ?? 1) >= (a.of ?? 1)}
                                onClick={() =>
                                  void op({ op: 'order', id: p.id, world: w, pos: (a.position ?? 1) + 1 })
                                }
                              >
                                ▼
                              </button>
                              {a.state === 'breached' && (
                                <button
                                  type="button"
                                  onClick={() => void op({ op: 'reenable', id: p.id, world: w })}
                                >
                                  Re-enable
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={!!busy}
                                onClick={() =>
                                  setAsk({
                                    text: p.shipped
                                      ? `Disable ${p.title} in ${w}? It comes with WaypointMU, so it stays in the Package Manager and its data is kept; Enable switches it on again.`
                                      : `Remove ${p.title} from ${displayWorldName(w)} only? Its data there goes; other worlds keep it.`,
                                    yes: p.shipped ? `Disable in ${w}` : `Remove from ${w}`,
                                    run: () => void op({ op: 'remove', id: p.id, world: w }),
                                  })
                                }
                              >
                                {p.shipped ? `Disable in ${w}` : `Remove from ${w}`}
                              </button>
                            </>
                          )}
                          {!a && p.autoAdd?.excluded.includes(w) && (
                            <button
                              type="button"
                              onClick={() => void op({ op: 'autoadd-include', id: p.id, world: w })}
                            >
                              Include again
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {p.trust !== 'game' && (
                <fieldset className="pkg-rule">
                  <legend>Add automatically</legend>
                  <label>
                    <input
                      type="radio"
                      name="pkg-rule"
                      checked={ruleMode === 'off'}
                      onChange={() => setRuleMode('off')}
                    />{' '}
                    Off (only where you add it)
                  </label>{' '}
                  <label>
                    <input
                      type="radio"
                      name="pkg-rule"
                      checked={ruleMode === 'all'}
                      onChange={() => setRuleMode('all')}
                    />{' '}
                    Every world, including new ones
                  </label>{' '}
                  <label>
                    <input
                      type="radio"
                      name="pkg-rule"
                      checked={ruleMode === 'types'}
                      onChange={() => setRuleMode('types')}
                    />{' '}
                    Worlds of these game types
                  </label>{' '}
                  <input
                    aria-label="Game types"
                    placeholder="pennmush, cobramush, mush"
                    value={types}
                    disabled={ruleMode !== 'types'}
                    onChange={(e) => setTypes(e.target.value)}
                  />{' '}
                  <button
                    type="button"
                    disabled={!!busy || (ruleMode === 'types' && !types.trim())}
                    onClick={() =>
                      void op({
                        op: 'autoadd',
                        id: p.id,
                        arg: ruleMode === 'types' ? types.replace(/\s+/g, '') : ruleMode,
                      })
                    }
                  >
                    Apply
                  </button>
                  <p className="hint">
                    Each world gets its own copy, confined to that world. Removing it from one world keeps the
                    rule from adding it there again.
                  </p>
                </fieldset>
              )}
            </>
          )}
          <div className="actions">
            {p.state === 'suspended' ? (
              <button type="button" disabled={!!busy} onClick={() => void op({ op: 'resume', id: p.id })}>
                Resume
              </button>
            ) : (
              <button type="button" disabled={!!busy} onClick={() => void op({ op: 'suspend', id: p.id })}>
                Suspend everywhere
              </button>
            )}
          </div>
        </section>
      )}

      {on('settings') && !lib && <PackageSettingsSection key={p.id} p={p} worlds={allWorlds} />}

      {on('worlds') && !ext && !lib && p.worlds.some((w) => w.state !== 'inactive') && (
        <section aria-label="Data" className="pkg-sec">
          <h3>Data</h3>
          <p className="hint">Each world keeps its own data for this package.</p>
          {p.worlds
            .filter((w) => w.state !== 'inactive')
            .map((w) => (
              <WorldDataRow key={w.world} world={w.world} id={p.id} title={p.title} />
            ))}
        </section>
      )}

      {on('worlds') && !ext && !lib && !p.shipped && (
        <section aria-label="Uninstall" className="pkg-sec">
          <div className="actions">
            <button type="button" className="danger" disabled={!!busy} onClick={uninstall}>
              Uninstall…
            </button>
            <label>
              <input type="checkbox" checked={!keep} onChange={(e) => setKeep(!e.target.checked)} /> also
              delete its data in every world
            </label>
          </div>
        </section>
      )}
      <Status busy={busy} msg={msg} err={err} />
    </div>
  );
}

/** A package's page, Version: the pin, and Update, Reload, Pin and Roll back in each world that has it. */
function VersionSection({
  p,
  run,
  busy,
}: {
  p: LibraryItem;
  run(what: string, f: () => Promise<string>): Promise<boolean>;
  busy: boolean;
}) {
  const engine = useUi((s) => s.engine)!;
  const rows = p.worlds.filter((w) => w.ver);
  return (
    <section aria-label="Version" className="pkg-sec">
      <h3>Version</h3>
      <p>
        Newest in your library: <strong>{p.version || 'unnumbered'}</strong>.{' '}
        {p.pinned ? `Pinned at ${p.pinned}: updates leave it alone in every world.` : 'Not pinned.'}
      </p>
      {rows.map((w) => (
        <VersionControls key={w.world} id={p.id} title={p.title} world={w.world} ver={w.ver!} />
      ))}
      {rows.length === 0 && (
        <>
          <p className="hint">
            {p.scope === 'global'
              ? 'Update, Reload and Roll back act on a world’s copy, and this one runs client-wide.'
              : 'It is in no world. Update, Reload and Roll back act on a world’s copy: add it to one first.'}
          </p>
          <div className="actions">
            {p.pinned ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run('unpin', () => engine.libraryOp({ op: 'pin', id: p.id, arg: 'off' }))}
              >
                Unpin
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || p.linked}
                title={p.linked ? 'A linked folder always runs the folder’s files.' : undefined}
                onClick={() => void run('pin', () => engine.libraryOp({ op: 'pin', id: p.id }))}
              >
                Pin at {p.version || 'this version'}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

/** Opens a Mudlet repository page in the browser after the player agrees. */
function openPage(url: string): void {
  if (!/^https:\/\/packages\.mudlet\.org\//.test(url)) return;
  if (window.confirm(`Open ${url} in your browser?`)) openExternal(url);
}

// ---------------------------------------------------------------- Mudlet's repository

const icons = new Map<string, string | null>();

function RepoIcon({ world, p }: { world: string; p: RepoPackage }) {
  const engine = useUi((s) => s.engine);
  const [src, setSrc] = useState<string | null | undefined>(icons.get(p.name));
  useEffect(() => {
    if (!p.icon || !engine || icons.has(p.name)) return;
    let dead = false;
    void engine
      .mudletRepoIcon(world, p.name)
      .then((u) => {
        icons.set(p.name, u);
        if (!dead) setSrc(u);
      })
      .catch(() => {
        icons.set(p.name, null);
        if (!dead) setSrc(null);
      });
    return () => {
      dead = true;
    };
  }, [engine, world, p.icon, p.name]);
  if (!p.icon || !src) return <span className="pkg-icon pkg-icon-none" aria-hidden="true" />;
  return <img className="pkg-icon" src={src} alt="" />;
}

/** Mudlet's package repository: searchable, with icons, and an Install button per package. */
export function MudletRepoBrowser() {
  const engine = useUi((s) => s.engine);
  const world = useWorld();
  const [repo, setRepo] = useState<RepoListing | null>(null);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const where = useWhere(world);
  const close = (): void => useUi.getState().openDialog(null);
  const load = useCallback(
    (refresh: boolean) => {
      if (!engine) return;
      setErr('');
      void engine
        .mudletRepo(world, refresh)
        .then(setRepo)
        .catch((e: unknown) => setErr(errText(e)));
    },
    [engine, world],
  );
  useEffect(() => load(false), [load]);
  useEffect(() => {
    if (!engine) return;
    return engine.on('packages', (p) => {
      if (p.world === world) load(false);
    });
  }, [engine, world, load]);
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (repo?.packages ?? []).filter((p) => {
      const hay = `${p.name} ${p.title} ${p.author} ${p.description}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [repo, q]);
  const install = async (p: RepoPackage): Promise<void> => {
    setBusy(p.name);
    try {
      await installPackage(world, p.name, 'mudlet-repo');
    } finally {
      setBusy('');
      load(false);
    }
  };
  return (
    <Dialog title="Mudlet package repository" onClose={close} wide>
      <div className="pkg-repo">
        <div className="pkg-repo-bar">
          <input
            type="search"
            aria-label="Search Mudlet's packages"
            placeholder="Search packages"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the dialog opens with focus on its safe or primary control on purpose; the dialog restores focus when it closes
            autoFocus
          />
          <button type="button" onClick={() => load(true)}>
            Refresh
          </button>
        </div>
        {!world && <p className="hint">Open a world to install into it.</p>}
        {world && <WhereLine where={where} />}
        {!repo && !err && <p aria-busy="true">Loading Mudlet&rsquo;s repository…</p>}
        {err && (
          <p role="alert" className="err">
            {err}
          </p>
        )}
        <ul className="pkg-repo-list" aria-label="Packages">
          {shown.map((p) => (
            <li key={p.name} className="pkg-repo-item">
              <RepoIcon world={world} p={p} />
              <div className="pkg-repo-text">
                <div>
                  <strong>{p.title}</strong> <span className="dim">{p.version}</span>{' '}
                  <span className="dim">by {p.author || 'unknown'}</span>
                </div>
                <div className="pkg-desc">{p.description}</div>
                <button type="button" className="linkish small" onClick={() => openPage(p.page)}>
                  {p.page.replace(/^https:\/\//, '')}
                </button>
              </div>
              <div className="pkg-repo-act">
                {p.installed && <span className="dim small">installed {p.installed}</span>}
                <button
                  type="button"
                  className="primary"
                  disabled={!world || !!busy}
                  onClick={() => void install(p)}
                  aria-label={`Install ${p.title}`}
                >
                  {busy === p.name ? 'Installing…' : p.installed ? 'Reinstall' : 'Install'}
                </button>
              </div>
            </li>
          ))}
        </ul>
        {repo && (
          <p className="dim small">
            {shown.length} of {repo.packages.length} packages
            {repo.updated ? ` · index of ${repo.updated}` : ''}
          </p>
        )}
      </div>
    </Dialog>
  );
}
