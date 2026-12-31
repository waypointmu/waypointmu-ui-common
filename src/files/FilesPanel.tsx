/* eslint-disable react-hooks/exhaustive-deps -- ported intact from the web client; the dependency lists are deliberate */
// SPDX-License-Identifier: GPL-3.0-or-later
// The file manager: the root of a FileBackend, one folder at a time with a path bar, and a tabbed editor. It talks to storage only
// through FileBackend and to its shell only through ShellCapabilities. File names and contents are untrusted and are only ever
// rendered as text.
import { useHoldSideways } from './holdSideways';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type DragEvent, type KeyboardEvent , type ReactNode, useSyncExternalStore } from 'react';
import { useContextMenu, type MenuItem } from './ContextMenu';
import { FileList, sizeText, sortEntries, type ListMode, type Sort, type SortKey } from './FileList';
import { IconButton } from './IconButton';
import * as I from './icons';
import { Tooltip } from './Tooltip';
import { EditorStatus, Hint } from './EditorStatus';
import { CommandPalette, type PaletteCommand } from './CommandPalette';
import { GotoFolder } from './GotoFolder';
import { ShortcutsHelp } from './ShortcutsHelp';
import { NavHistory, isMac, navAction, type GotoTarget } from './finderNav';
import { IconForward, IconKeys } from './navIcons';
import { existingIn, gather, saveInto } from './exportFolder';
import { canPickDirectory, fromDirectoryHandle, fromFolderList, pickDirectory, planFolderImport, writePlan, type Progress } from './importFolder';
import { Ask, type Answer, type Question } from './Ask';
import { TrashView } from './TrashView';
import { caseTwin, decideClashes, freeName, importWithClashes, type ClashChoice, type Decision } from './clashes';
import {
  baseName,
  joinPath,
  parentOf,
  safePath,
  shown,
  within,
  type FileBackend,
  type FileEntry,
  type TrashItem,
} from './backend';
import { FILE_TYPES, formatsFor, hasKnownType, moveTypes, rememberedType, rememberType, type FormatAction } from './fileTypes';
import { fromDrop, fromList, type Gathered } from './incoming';
import { LazyCodeArea } from './LazyCodeArea';
import type { CodeAreaProps } from './CodeArea';
import {
  AdaptiveWorkbench,
  layoutOf,
  SHORT_BELOW,
  useBox,
  ProjectSidebar,
  ResultsPane,
  ResultsStrip,
  useProject,
  type IncludeNode,
  type ProjectModel,
} from './project';
import { noCapabilities, type ShellCapabilities } from './capabilities';
import { filesExtensions, projectPlugin, type Finding, type WorkbenchHost, type WorkbenchParts } from './extensions';
import { useWindowFrame, type WindowSize } from './useWindowFrame';
import './files.css';

export interface FilesPanelProps {
  backend: FileBackend;
  onClose(): void;
  /** What the shell adds; see capabilities.ts. Keep it the same object between renders. */
  capabilities?: ShellCapabilities;
  /** The heading. Default "Files". */
  title?: string;
  /** A line under the heading (where the files are kept). */
  blurb?: string;
  /**
   * Pick-a-file mode (a widget's script file): activating a file whose name ends in one of accept calls
   * choose with its path, instead of opening it in the editor. cancel closes the panel unanswered.
   */
  pick?: { title: string; accept: string[]; choose(path: string): void; cancel(): void };
  /** Shows this folder (a new n is a new request): a shell that made a project there points the panel at it. */
  openFolder?: { path: string; n: number; /** the path is a file: open it */ file?: boolean };
  /**
   * A key for the backend (the shell's folder id). With it the panel comes back where it was when it is closed and
   * opened again: folder, selection, search, open tabs with their unsaved edits, cursors and scroll. Closing then never
   * asks about unsaved edits: they are kept. (Nothing survives an app restart beyond what the panel always kept.)
   */
  stateKey?: string;
  /**
   * A window inside the app instead of the whole of it: centred, moved by its heading, resized from the bottom
   * right corner and kept inside the app window. The host keeps the size the user gives it.
   */
  windowed?: WindowSize;
  /** The host's own controls, in a bar at the bottom of the panel. */
  footer?: ReactNode;
}

const noChanges = (): (() => void) => () => {};
const noVersion = (): number => 0;
const EDIT_BYTES = 2 << 20;
const WALK_LIMIT = 5000;
export const PASSWORD_NOTE = 'Files can contain game passwords (tiny.world does). Keep an exported zip private.';

export const isTfFile = (path: string): boolean => /(\.(tf|tfrc|world)|(^|\/)tfrc)$/i.test(path);

interface Tab {
  path: string;
  /** a new number for every load, so the editor starts again with an empty undo history */
  id: number;
  /** what is on disk, as far as we know */
  bytes: Uint8Array;
  /** why it cannot be edited, or null */
  note: string | null;
  eol: '\n' | '\r\n';
  saved: string;
  /** what is in the editor */
  text: string;
  typeId: string;
  /** a locked path: a notice card, never the file's contents (nothing was read) */
  locked?: boolean;
  /** what the file holds on disk now, when it changed while the panel was away and this tab has unsaved edits */
  diskBytes?: Uint8Array | 'gone';
}

/** What the panel keeps while its dialog is closed, by the shell's key for the backend: it comes back where it was. */
interface Snapshot {
  cwd: string;
  selected: string;
  multi: string[];
  query: string;
  tabs: Tab[];
  active: number | null;
  /** the cursor of each file, for the status bar */
  cursors: Record<string, { line: number; col: number }>;
  /** the folders visited, for Back and Forward */
  history: NavHistory | null;
}
const memory = new Map<string, Snapshot>();
/** Forgets what a panel kept (a test, or a shell that switched folder). */
export const forgetFilesState = (key?: string): void => void (key === undefined ? memory.clear() : memory.delete(key));

const unsavedTab = (t: Tab): boolean => t.note === null && t.text !== t.saved;
/** The findings of a workbench and of the shell's findings extension, one list; the same line and message once. */
const mergeFindings = (a: Finding[] | undefined, b: Finding[] | undefined): Finding[] | undefined => {
  if (!a) return b;
  if (!b?.length) return a;
  return [...a, ...b.filter((f) => !a.some((x) => x.line === f.line && x.message === f.message))];
};
const noWorkbench = (_host: WorkbenchHost): WorkbenchParts | null => null;

/** null when the bytes are not UTF-8 text. A byte order mark stays part of the text. */
function decodeText(bytes: Uint8Array): string | null {
  if (bytes.includes(0)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

const plural = (n: number, what: string): string => `${n} ${what}${n === 1 ? '' : 's'}`;

const nameList = (paths: string[]): string =>
  paths.slice(0, 8).map(shown).join(', ') + (paths.length > 8 ? ` and ${paths.length - 8} more` : '');

/** Hands bytes to the browser as a download; octet-stream so that nothing is ever rendered. */
function download(name: string, data: Uint8Array): void {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: 'application/octet-stream' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const readBlob = async (b: Blob): Promise<Uint8Array> =>
  new Uint8Array(
    b.arrayBuffer
      ? await b.arrayBuffer()
      : await new Promise<ArrayBuffer>((ok, fail) => {
          const r = new FileReader();
          r.onload = () => ok(r.result as ArrayBuffer);
          r.onerror = () => fail(r.error);
          r.readAsArrayBuffer(b);
        }),
  );

/** The entries of one folder: folders first and then by name. */
async function listDir(backend: FileBackend, dir: string): Promise<FileEntry[]> {
  return (
    (await backend.list(dir))
      // the backend should never say otherwise; an entry that does not belong here is not shown
      .filter((e) => safePath(e.path) && parentOf(e.path) === dir && e.name === baseName(e.path))
      .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name))
  );
}

/** How many items are below a folder (for the delete question). */
async function countInside(backend: FileBackend, dir: string): Promise<number> {
  let n = 0;
  const visit = async (d: string): Promise<void> => {
    for (const e of await listDir(backend, d)) {
      if (n >= WALK_LIMIT) return;
      n++;
      if (e.dir) await visit(e.path);
    }
  };
  await visit(dir);
  return n;
}

/** "Home / projects / x" */
export const crumbPath = (dir: string, root = 'Home'): string => [root, ...(dir ? dir.split('/') : [])].map(shown).join(' / ');
const CWD_KEY = 'wpf-cwd';
const EXPANDED_KEY = 'wpf-expanded';
const VIEW_KEY = 'wpf-view';
const SORT_KEY = 'wpf-sort';
const COLLAPSE_KEY = 'wpf-collapse-on-open';
const ccopy = (text: string): Promise<boolean> =>
  (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard'))).then(
    () => true,
    () => false,
  );
const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const dateStamp = (): string => new Date().toISOString().slice(0, 10);
const SORT_NAMES: [SortKey, string][] = [
  ['name', 'Name'],
  ['size', 'Size'],
  ['mtime', 'Modified'],
  ['type', 'Type'],
];
const HIDDEN_KEY = 'wpf-hidden';
const stored = (key: string): string | null => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key: string, value: string): void => {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    /* private mode: the folder is just not remembered */
  }
};

const includesFile = (n: IncludeNode, path: string): boolean =>
  n.path === path || n.children.some((c) => includesFile(c, path));

const partOf = (model: ProjectModel, path: string): boolean =>
  model.main === path || model.result.trace?.sources[path] !== undefined || includesFile(model.tree, path);

/** The editor on the shown file; while a tab without text is shown, it stays on the last one it had. */
function CodeTabs({
  tabs,
  open,
  ...rest
}: { tabs: Tab[]; open: Tab | null } & Pick<CodeAreaProps, 'onChange' | 'offLines' | 'findings' | 'goto' | 'insert' | 'command' | 'onMessage' | 'hooks' | 'onCursor' | 'syntaxKey' | 'stateKey'>) {
  const last = useRef<number | null>(null);
  const texts = tabs.filter((t) => t.note === null);
  const tab = (open?.note === null ? open : texts.find((t) => t.id === last.current)) ?? texts[0];
  last.current = tab.id;
  return (
    <LazyCodeArea
      id={tab.id}
      open={texts.map((t) => t.id)}
      value={tab.text}
      typeId={tab.typeId}
      ariaLabel={`Contents of ${shown(tab.path)}`}
      path={tab.path}
      {...rest}
    />
  );
}

export function FilesPanel({ backend, onClose, capabilities = noCapabilities, title = 'Files', blurb, pick: chooser, openFolder, stateKey, windowed, footer }: FilesPanelProps) {
  // what was kept when this panel was last closed (in this session), else what survived the last run
  const [snap] = useState(() => (stateKey ? memory.get(stateKey) : undefined));
  const caps = capabilities;
  useSyncExternalStore(caps.marks?.subscribe ?? noChanges, caps.marks?.version ?? noVersion);
  const rootLabel = caps.rootLabel ?? 'Home';
  const crumbText = (dir: string): string => crumbPath(dir, rootLabel);
  // the shell's app-data folder, if it has one: shown like any folder, but changing it is asked about
  const appDir = caps.appDataDir ?? '';
  const isPrivate = (path: string): boolean => appDir !== '' && within(path, appDir);
  const inDotFolder = (dir: string): boolean => dir !== '' && !isPrivate(dir) && dir.split('/').some((s) => s.startsWith('.'));
  const hiddenEntry = (e: FileEntry): boolean => e.dir && e.name.startsWith('.') && e.path !== appDir;
  const lockedNotice = (path: string): string | null => caps.locked?.(path) ?? null;
  const lockedPath = (path: string): boolean => lockedNotice(path) !== null;
  const lockedSkipped = (verb: string): string => `A locked file cannot be ${verb}. It was skipped.`;
  const onLoadIntoWorld = caps.uploadToWorld?.loadFile;
  const upload = caps.uploadToWorld?.target;
  const readOnly = !!caps.policy?.readOnly;
  const editLimit = Math.min(EDIT_BYTES, caps.policy?.maxBytes ?? EDIT_BYTES);
  /** Every action that changes files starts here: a read-only host never reaches the backend. */
  const mustWrite = (): void => {
    if (readOnly) throw new Error('This location is read only.');
  };
  const trashBin = readOnly ? undefined : backend.trashBin;
  const useTrash = (!!caps.trash || !!caps.policy?.trashOnRemove || !!trashBin) && !!backend.trash;
  const transfer = !!caps.zipImportExport && !!backend.exportZip && !!backend.importZip;
  const writeTransfer = transfer && !readOnly;
  const plugin = projectPlugin();
  const [entries, setEntries] = useState<FileEntry[]>([]);
  // the user's own choice, once made; until then the host's (its app folder shows its dot files)
  const [hiddenChoice, setHiddenChoice] = useState(() => stored(HIDDEN_KEY));
  const showHidden = hiddenChoice === null ? !!caps.showHidden : hiddenChoice === '1';
  const setShowHiddenState = (on: boolean): void => setHiddenChoice(on ? '1' : '0');
  // the folder being looked at, remembered for the session; "" is home
  const [cwd, setCwdState] = useState(() => {
    const dir = snap?.cwd ?? stored(CWD_KEY) ?? '';
    return (dir === '' || safePath(dir)) && (stored(HIDDEN_KEY) === '1' || !inDotFolder(dir)) ? dir : '';
  });
  const cwdRef = useRef(cwd);
  const listing = useRef(0);
  const [selected, setSelectedState] = useState(snap?.selected ?? '');
  const [multi, setMulti] = useState<ReadonlySet<string>>(() => new Set(snap?.multi ?? []));
  const anchor = useRef(snap?.selected ?? '');
  const setSelected = (path: string): void => {
    setSelectedState(path);
    setMulti(path ? new Set([path]) : new Set());
    anchor.current = path;
  };
  const [expanded, setExpandedState] = useState(() => stored(EXPANDED_KEY) === '1');
  const expandedRef = useRef(expanded);
  const [view, setViewState] = useState<'details' | 'grid'>(() => (stored(VIEW_KEY) === 'grid' ? 'grid' : 'details'));
  const [sort, setSortState] = useState<Sort>(() => {
    try {
      const v = JSON.parse(stored(SORT_KEY) ?? '') as Sort;
      return ['name', 'size', 'mtime', 'type'].includes(v.key) ? { key: v.key, desc: v.desc === true } : { key: 'name', desc: false };
    } catch {
      return { key: 'name', desc: false };
    }
  });
  const [collapseOnOpen, setCollapseState] = useState(() => stored(COLLAPSE_KEY) !== '0');
  const collapseRef = useRef(collapseOnOpen);
  // the layout follows the width the dialog has, not the window's or the device's
  const card = useRef<HTMLDivElement>(null);
  const box = useBox(card);
  const frame = useWindowFrame(windowed, title);
  const layout = layoutOf(box.width);
  const phone = layout === 'phone';
  const short = box.height < SHORT_BELOW;
  const [searchOpen, setSearchOpen] = useState(false);
  const searchBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (searchOpen) searchBox.current?.focus();
  }, [searchOpen]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const cancelled = useRef(false);
  const closedTabs = useRef<string[]>([]);
  const [command, setCommand] = useState<CodeAreaProps['command']>();
  const ctx = useContextMenu();
  const setExpanded = (on: boolean): void => {
    expandedRef.current = on;
    setExpandedState(on);
    store(EXPANDED_KEY, on ? '1' : '0');
  };
  const setView = (v: 'details' | 'grid'): void => {
    setViewState(v);
    store(VIEW_KEY, v);
  };
  const setSort = (s: Sort): void => {
    setSortState(s);
    store(SORT_KEY, JSON.stringify(s));
  };
  useHoldSideways();
  const setCollapse = (on: boolean): void => {
    collapseRef.current = on;
    setCollapseState(on);
    store(COLLAPSE_KEY, on ? '1' : '0');
  };
  // an on-screen keyboard takes the bottom of the screen: the dialog follows the part that is visible
  useEffect(() => {
    const vv = window.visualViewport;
    const el = root.current;
    if (!vv || !el) return;
    const fit = (): void => {
      el.style.setProperty('--wpf-top', `${Math.round(vv.offsetTop)}px`);
      el.style.setProperty('--wpf-vh', `${Math.round(vv.height)}px`);
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
    };
  }, []);
  const [query, setQuery] = useState(snap?.query ?? '');
  // the ref is what actions in progress read: it must see the newest editor text, not that of their first render
  const [tabs, setTabState] = useState<Tab[]>(() => snap?.tabs ?? []);
  // nothing open: the file list has the whole window (and the details columns); the editor appears with the first file
  const bare = tabs.length === 0 && !phone;
  const wide = (expanded || bare) && !phone;
  // a `windowed` host: the window is for browsing; with a file open the panel fills the app window,
  // and the window comes back, size and place as they were, when the last file is closed
  const full = !!windowed && tabs.length > 0;

  const tabsRef = useRef<Tab[]>(snap?.tabs ?? []);
  const [activeId, setActiveState] = useState<number | null>(snap?.active ?? null);
  const uid = useId();
  const activeRef = useRef<number | null>(snap?.active ?? null);
  /** the file the project view and the upload are about */
  const [main, setMain] = useState<string | null>(null);
  /** bumped to bring the editor to the front on narrow screens */
  const [showEditor, setShowEditor] = useState(0);
  const [goto, setGoto] = useState<CodeAreaProps['goto']>();
  const [insert, setInsert] = useState<CodeAreaProps['insert']>();
  const requests = useRef(0);
  const [actions, setActions] = useState<{ typeId: string; list: FormatAction[] }>({ typeId: '', list: [] });
  /** what a shell's checker found in the text of the tab `id` */
  const [findings, setFindings] = useState<{ id: number; list: Finding[] }>({ id: -1, list: [] });
  /** what the shell's workspace extension made of the folder being looked at (null: nothing special) */
  const [workspace, setWorkspace] = useState<{ cwd: string; info: unknown } | null>(null);
  const [workspaceTick, setWorkspaceTick] = useState(0);
  const [status, setStatus] = useState<{ text: string; error?: boolean }>({ text: '' });
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState<{ q: Question; n: number; done(a: Answer | null): void } | null>(null);
  const asked = useRef(0);
  const [dropping, setDropping] = useState(false);
  const refreshRef = useRef<() => Promise<void>>(undefined);
  // the Trash view (FileBackend.trashBin): null while the folder view shows
  const [trashView, setTrashView] = useState<{ items: TrashItem[] | null; taken: ReadonlySet<string> } | null>(null);
  // the typed path bar (ShellCapabilities.gotoPath)
  const [typing, setTyping] = useState<string | null>(null);
  const pathBox = useRef<HTMLInputElement>(null);
  // Go to Folder (Cmd+Shift+G), the shortcuts popover, and the folders visited in this window
  const [going, setGoing] = useState(false);
  const [keysHelp, setKeysHelp] = useState(false);
  const history = useRef<NavHistory | null>(null);
  history.current ??= snap?.history ?? new NavHistory(cwd);
  useEffect(() => {
    if (typing !== null) pathBox.current?.select();
  }, [typing === null]);

  const root = useRef<HTMLDivElement>(null);
  const uploadInput = useRef<HTMLInputElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const running = useRef(false);
  const loads = useRef(Math.max(0, ...(snap?.tabs ?? []).map((t) => t.id)));

  const setTabs = (change: (all: Tab[]) => Tab[]): void => {
    tabsRef.current = change(tabsRef.current);
    setTabState(tabsRef.current);
  };
  const activate = (id: number | null): void => {
    activeRef.current = id;
    setActiveState(id);
  };
  const patch = (id: number, change: Partial<Tab>): void =>
    setTabs((all) => all.map((t) => (t.id === id ? { ...t, ...change } : t)));

  const cursors = useRef<Record<string, { line: number; col: number }>>(snap?.cursors ?? {});
  // ---- coming back: the newest state is kept (in memory, for this run of the app) for the next time this panel opens
  const latest = useRef<Snapshot | null>(null);
  latest.current = { cwd, selected, multi: [...multi], query, tabs, active: activeId, cursors: cursors.current, history: history.current };
  useEffect(
    () => () => {
      if (stateKey && latest.current) memory.set(stateKey, latest.current);
    },
    [stateKey],
  );
  const open = tabs.find((t) => t.id === activeId) ?? null;
  const dirty = !!open && unsavedTab(open);
  const anyDirty = tabs.some(unsavedTab);
  const current = (): Tab | null => tabsRef.current.find((t) => t.id === activeRef.current) ?? null;
  const tabAt = (path: string): Tab | undefined => tabsRef.current.find((t) => t.path === path);
  const openType = open?.typeId ?? '';

  const say = (t: string): void => setStatus({ text: t });
  /** The paths without the locked ones; `skipped` says one was among them. */
  const withoutDevice = (paths: string[]): { ok: string[]; skipped: boolean } => {
    const ok = paths.filter((p) => !lockedPath(p));
    return { ok, skipped: ok.length < paths.length };
  };

  const ask = (q: Question): Promise<Answer | null> =>
    new Promise((resolve) =>
      setQuestion({
        q,
        // each question gets its own box, with its own field and focus
        n: ++asked.current,
        done: (a) => {
          setQuestion(null);
          root.current?.focus();
          resolve(a);
        },
      }),
    );

  const setCwd = (dir: string): void => {
    if (dir !== cwdRef.current) caps.quickGoto?.visited?.(dir);
    cwdRef.current = dir;
    setCwdState(dir);
    store(CWD_KEY, dir);
  };

  /** Lists the current folder. One that is gone is left for its nearest parent that is still there. */
  const refresh = useCallback(async (): Promise<void> => {
    const wanted = cwdRef.current;
    const n = ++listing.current;
    let dir = wanted;
    let list: FileEntry[];
    for (;;) {
      try {
        list = await listDir(backend, dir);
        break;
      } catch (e) {
        if (!dir) throw e;
        dir = parentOf(dir);
      }
    }
    if (n !== listing.current) return;
    if (dir !== wanted && cwdRef.current === wanted) {
      setCwd(dir);
      setSelected('');
      setStatus({ text: `${crumbText(wanted)} is gone. Showing ${crumbText(dir)}.` });
    }
    setEntries(list);
  }, [backend]);

  refreshRef.current = refresh;

  /** Into a folder, by the user's choice. */
  const goTo = (dir: string): void => {
    if (dir === cwdRef.current) return;
    history.current?.push(dir);
    setCwd(dir);
    setSelected('');
    setQuery('');
  };

  /** Back or forward through the folders visited. */
  const stepHistory = (by: 1 | -1): void => {
    const dir = history.current?.step(by);
    if (dir == null) return;
    revealHidden(dir);
    setCwd(dir);
    setSelected('');
    setQuery('');
  };
  /** The folder above; from the top, the host's (when it can show one). */
  const goUp = (): void => (cwdRef.current ? goTo(parentOf(cwdRef.current)) : caps.above?.());
  const goHome = (): void => goTo(caps.gotoPath?.resolve('~', cwdRef.current) ?? '');
  /** A folder inside a hidden one is not listable with hidden folders off: turn them on, as the typed path bar does. */
  const revealHidden = (dir: string): void => {
    if (inDotFolder(dir) && !showHidden) {
      setShowHiddenState(true);
      store(HIDDEN_KEY, '1');
    }
  };
  /** Go to Folder succeeded: show the folder, and select (and open) the file that was named. */
  const wentToTarget = async (t: GotoTarget): Promise<void> => {
    revealHidden(t.dir);
    goTo(t.dir);
    setGoing(false);
    if (t.file) {
      if (chooser) setSelected(t.file);
      else openFile(t.file);
    }
  };

  /** The typed path bar: what was typed, resolved by the shell, must be a folder the backend has. */
  const wentTo = useRef(openFolder?.n ?? 0);
  useEffect(() => {
    if (!openFolder || openFolder.n === wentTo.current) return;
    wentTo.current = openFolder.n;
    if (openFolder.file) openFile(openFolder.path);
    else goTo(openFolder.path);
    void refreshRef.current?.();
    setWorkspaceTick((n) => n + 1);
  }, [openFolder?.n]);

  const goToTyped = (typed: string): void =>
    void run(async () => {
      const dir = caps.gotoPath?.resolve(typed.trim(), cwdRef.current) ?? null;
      if (dir === null && caps.gotoPath?.outside) {
        await caps.gotoPath.outside.go(typed.trim(), cwdRef.current);
        setTyping(null);
        return;
      }
      if (dir === null) throw new Error('That folder is not available here.');
      const there = dir === '' ? { dir: true } : safePath(dir) ? await backend.stat(dir) : null;
      if (!there) throw new Error(`There is no folder ${shown(typed)}.`);
      if (!there.dir) throw new Error(`${shown(typed)} is a file.`);
      if (inDotFolder(dir) && !showHidden) {
        setShowHiddenState(true);
        store(HIDDEN_KEY, '1');
      }
      setTyping(null);
      goTo(dir);
    });

  const setShowHidden = (on: boolean): void => {
    setShowHiddenState(on);
    store(HIDDEN_KEY, on ? '1' : '0');
    if (!on) {
      let dir = cwdRef.current;
      while (inDotFolder(dir)) dir = parentOf(dir);
      goTo(dir);
    }
  };

  /** One action at a time; its failure is shown, never swallowed. */
  const run = async (action: () => Promise<void>): Promise<void> => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setStatus({ text: '' });
    try {
      await action();
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  useEffect(() => {
    void refresh().catch((e: unknown) => setStatus({ text: String(e), error: true }));
  }, [refresh, cwd]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    root.current?.focus();
    return () => before?.focus?.();
  }, []);

  // leaving or reloading the page with unsaved text: the browser asks
  useEffect(() => {
    if (!anyDirty) return;
    const warn = (e: BeforeUnloadEvent): void => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [anyDirty]);

  // files are being written in: leaving the page waits for that
  const copying = progress !== null;
  useEffect(() => {
    if (!copying) return;
    const warn = (e: BeforeUnloadEvent): void => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [copying]);

  // the format actions of the shown file's type, if it has any
  useEffect(() => {
    let late = false;
    void formatsFor(openType)
      .then((list) => late || setActions({ typeId: openType, list }))
      .catch(() => {});
    return () => {
      late = true;
    };
  }, [openType]);

  // a file whose name does not say what it is: the shell may know from its first bytes
  const detected = useRef(new Set<number>());
  useEffect(() => {
    const t = open;
    const detect = filesExtensions().detectType;
    if (!t || !detect || t.note !== null || t.locked || detected.current.has(t.id)) return;
    detected.current.add(t.id);
    if (hasKnownType(t.path) || t.typeId !== 'text') return;
    let late = false;
    void detect({ path: t.path, head: t.text.slice(0, 4096) })
      .then((id) => {
        if (!late && id && FILE_TYPES.some((x) => x.id === id) && tabsRef.current.find((x) => x.id === t.id)?.typeId === 'text') patch(t.id, { typeId: id });
      })
      .catch(() => {});
    return () => {
      late = true;
    };
  }, [open?.id]);

  // the shell's findings for the text in the editor, a moment after typing stops
  const openText = open && open.note === null ? open.text : null;
  useEffect(() => {
    const t = open;
    const find = filesExtensions().findings;
    if (!t || !find || openText === null || t.locked) {
      setFindings((f) => (f.list.length || f.id !== -1 ? { id: -1, list: [] } : f));
      return;
    }
    let late = false;
    const timer = setTimeout(() => {
      void find({ path: t.path, typeId: t.typeId, text: openText })
        .then((list) => !late && setFindings({ id: t.id, list: list ?? [] }))
        .catch(() => !late && setFindings({ id: t.id, list: [] }));
    }, 350);
    return () => {
      late = true;
      clearTimeout(timer);
    };
  }, [open?.id, open?.typeId, openText]);

  // is the folder a project of the shell's kind: asked again when its project file appears
  const marker = filesExtensions().workspace?.marker;
  const hasProjectFile = !!marker && entries.some((e) => !e.dir && e.name === marker);
  useEffect(() => {
    const ws = filesExtensions().workspace;
    if (!ws) {
      setWorkspace(null);
      return;
    }
    let late = false;
    void ws
      .probe({ cwd })
      .then((info) => !late && setWorkspace(info === null || info === undefined ? null : { cwd, info }))
      .catch(() => !late && setWorkspace(null));
    return () => {
      late = true;
    };
  }, [cwd, hasProjectFile, workspaceTick]);

  // ---- the open files

  /** The file as a new tab's content: from disk. */
  const readTab = async (path: string): Promise<Tab> => {
    const notice = lockedNotice(path);
    if (notice !== null) {
      // never read: the shell keeps it locked
      return { path, id: ++loads.current, bytes: new Uint8Array(), note: notice, eol: '\n', saved: '', text: '', typeId: 'text', locked: true };
    }
    const bytes = await backend.read(path);
    let note: string | null = null;
    let content = '';
    if (bytes.length > editLimit) note = 'This file is too large to edit here. You can download it.';
    else {
      const decoded = decodeText(bytes);
      if (decoded === null) note = 'This is not a text file. You can download it.';
      else content = decoded;
    }
    const eol = content.includes('\r\n') ? '\r\n' : '\n';
    content = content.replace(/\r\n?/g, '\n');
    return { path, id: ++loads.current, bytes, note, eol, saved: content, text: content, typeId: rememberedType(path) };
  };

  /** Shows the file, in the tab it has or in a new one. */
  const show = async (path: string): Promise<void> => {
    let tab = tabAt(path);
    if (!tab) {
      const read = await readTab(path);
      tab = read;
      setTabs((all) => [...all, read]);
    }
    activate(tab.id);
    setShowEditor((n) => n + 1);
    // a windowed host's expanded list hides the editor, so an opened file always brings it back
    if (expandedRef.current && (collapseRef.current || windowed)) setExpanded(false);
  };

  // ---- files changed behind the panel's back (a workspace pane rewrote them): the open tabs follow. A tab with nothing
  // unsaved shows the new text and says so; a tab with edits keeps them and shows the changed-on-disk notice.
  const recheckTabsRef = useRef<() => Promise<void>>(undefined);
  recheckTabsRef.current = async (): Promise<void> => {
    for (const t of [...tabsRef.current]) {
      if (t.locked || t.note !== null) continue;
      let now: Uint8Array | null = null;
      try {
        now = (await backend.stat(t.path)) ? await backend.read(t.path) : null;
      } catch {
        continue;
      }
      const cur = tabsRef.current.find((x) => x.id === t.id);
      if (!cur || cur.diskBytes !== undefined) continue;
      if (now !== null && sameBytes(now, cur.bytes)) continue;
      if (now !== null && !unsavedTab(cur)) {
        const fresh = await readTab(cur.path);
        patch(cur.id, { bytes: fresh.bytes, text: fresh.text, saved: fresh.saved, eol: fresh.eol, note: fresh.note });
        setStatus({ text: `${shown(cur.path)} changed on disk and was loaded again.` });
      } else patch(cur.id, { diskBytes: now ?? 'gone' });
    }
  };

  // ---- coming back: files that changed on disk while the panel was away
  useEffect(() => {
    if (!stateKey) return;
    let late = false;
    void (async () => {
      if (snap) {
        for (const t of snap.tabs) {
          if (t.locked || t.note !== null) continue;
          let now: Uint8Array | null = null;
          try {
            now = (await backend.stat(t.path)) ? await backend.read(t.path) : null;
          } catch {
            continue;
          }
          if (late) return;
          if (now !== null && sameBytes(now, t.bytes)) continue;
          if (now !== null && !unsavedTab(t)) {
            // nothing of the player's is at stake: the new text is shown, and it is said
            const fresh = await readTab(t.path);
            patch(t.id, { bytes: fresh.bytes, text: fresh.text, saved: fresh.saved, eol: fresh.eol, note: fresh.note });
            setStatus({ text: `${shown(t.path)} changed on disk and was loaded again.` });
          } else patch(t.id, { diskBytes: now ?? 'gone' });
        }
      }
    })();
    return () => {
      late = true;
    };
  }, []);

  // ---- the project view (preprocessor files)

  /** What is in the editor, else what is on disk. */
  const readFile = async (path: string): Promise<string | undefined> => {
    const tab = tabAt(path);
    if (tab) return tab.note === null ? tab.text : undefined;
    const there = await backend.stat(path);
    if (!there || there.dir || there.private || lockedPath(path) || there.size > editLimit) return undefined;
    return decodeText(await backend.read(path))?.replace(/\r\n?/g, '\n');
  };
  const changes = useRef(0);
  const version = useMemo(() => ++changes.current, [tabs, entries]);
  const project = useProject({ main, readFile, version, plugin });
  const model = project.model;

  const openPath = open?.path ?? null;
  useEffect(() => {
    // another file of the same project keeps the main file; anything else is its own
    if (openPath !== null && model && model.main === main && partOf(model, openPath)) return;
    setMain(openPath !== null && plugin.isMainFile(openPath) ? openPath : null);
  }, [openPath]);

  const unsavedPaths = new Set(tabs.filter(unsavedTab).map((t) => t.path));
  // a shell's workbench (project toolbar, include tree, output...): a hook, called the same way on every render
  const cursorSubs = useRef(new Set<(c: { path: string; line: number; col: number }) => void>());
  const subscribeCursor = useCallback((cb: (c: { path: string; line: number; col: number }) => void) => {
    cursorSubs.current.add(cb);
    return () => void cursorSubs.current.delete(cb);
  }, []);
  const onCursor = (c: { id: number; line: number; col: number }): void => {
    const t = tabsRef.current.find((x) => x.id === c.id);
    if (t) cursors.current[t.path] = { line: c.line, col: c.col };
    if (t) for (const f of [...cursorSubs.current]) f({ path: t.path, line: c.line, col: c.col });
  };
  const openAtRef = useRef<(path: string, line?: number) => void>(() => {});
  const useWorkbench = filesExtensions().workbench?.useController ?? noWorkbench;
  const wb = useWorkbench({
    backend,
    cwd,
    openPath: open?.path ?? null,
    openTypeId: open?.typeId ?? '',
    openText: open && open.note === null ? open.text : null,
    unsaved: new Map(tabs.filter(unsavedTab).map((t) => [t.path, t.text] as const)),
    readOnly,
    onOpen: (path, line) => openAtRef.current(path, line),
    onFilesChanged: () => {
      void refreshRef.current?.();
      void recheckTabsRef.current?.();
      setWorkspaceTick((n) => n + 1);
    },
    subscribeCursor,
  });
  const projectUnsaved = !!model && [...unsavedPaths].some((p) => partOf(model, p));
  const showResults = !!open && plugin.isMainFile(open.path) && main !== null;

  const openAt = (path: string, line?: number): void =>
    void run(async () => {
      if (!safePath(path)) return;
      setSelected(path);
      reveal(path);
      await show(path);
      if (line !== undefined) setGoto({ id: tabAt(path)!.id, line, n: ++requests.current });
    });

  openAtRef.current = openAt;

  /** A file the project names but does not have. */
  const addMissing = (path: string, data: () => Promise<Uint8Array>, then: boolean): void =>
    void run(async () => {
      if (!safePath(path)) throw new Error('That name cannot be used.');
      if (await backend.stat(path)) throw new Error(`${shown(path)} already exists.`);
      const bytes = await data();
      if (parentOf(path)) await backend.mkdir(parentOf(path));
      await backend.write(path, bytes);
      await refresh();
      reveal(path);
      project.refresh();
      if (then) await show(path);
    });

  const missing = {
    create: (path: string) => addMissing(path, async () => new Uint8Array(), true),
    dropIn: (path: string, file: File) => addMissing(path, () => readBlob(file), false),
    pick: async (): Promise<string | undefined> => {
      const a = await ask({
        title: 'Use another file',
        message: 'A file you already have, as folder/name.',
        input: '',
        inputLabel: 'Name',
        choices: [{ id: 'ok', label: 'Use it', kind: 'primary' }],
      });
      const path = a?.value.trim();
      if (!path) return undefined;
      const there = safePath(path) ? await backend.stat(path) : null;
      if (there && !there.dir) return path;
      setStatus({ text: `There is no file ${shown(path)}.`, error: true });
      return undefined;
    },
  };

  /** Closes tabs without asking. */
  const drop = (gone: (t: Tab) => boolean): void => {
    const all = tabsRef.current;
    const at = all.findIndex((t) => t.id === activeRef.current);
    for (const t of all) if (gone(t)) closedTabs.current = [t.path, ...closedTabs.current.filter((p) => p !== t.path)].slice(0, 20);
    setTabs((now) => now.filter((t) => !gone(t)));
    if (at >= 0 && gone(all[at])) {
      const next = all.slice(at + 1).find((t) => !gone(t)) ?? all.slice(0, at).reverse().find((t) => !gone(t));
      activate(next?.id ?? null);
    }
  };

  /** false when the user cancelled, or the file was left unsaved because it changed on disk. */
  const save = async (id: number | null = activeRef.current): Promise<boolean> => {
    mustWrite();
    const o = tabsRef.current.find((t) => t.id === id);
    if (!o || o.note !== null) return true;
    const content = o.text;
    if (!(await confirmPrivate([o.path], 'Save'))) return false;
    const now = await backend.stat(o.path);
    if (now && !now.dir && !sameBytes(await backend.read(o.path), o.bytes)) {
      const a = await ask({
        title: 'Changed on disk',
        message: `${shown(o.path)} changed since you opened it. Replace it with your text?`,
        choices: [{ id: 'replace', label: 'Replace', kind: 'danger' }],
      });
      if (!a) return false;
    }
    const bytes = new TextEncoder().encode(o.eol === '\n' ? content : content.replace(/\n/g, o.eol));
    if (parentOf(o.path)) await backend.mkdir(parentOf(o.path));
    await backend.write(o.path, bytes);
    patch(o.id, { bytes, saved: content });
    say(`Saved ${shown(o.path)}`);
    await refresh();
    return true;
  };

  const saveAll = async (which: Tab[]): Promise<boolean> => {
    for (const t of which) if (!(await save(t.id))) return false;
    return true;
  };

  /** Before the text of these tabs is thrown away. false: keep it. */
  const leave = async (which: Tab[]): Promise<boolean> => {
    const unsaved = which.filter(unsavedTab);
    if (!unsaved.length) return true;
    const a = await ask({
      title: 'Unsaved changes',
      message:
        unsaved.length === 1
          ? `${shown(unsaved[0].path)} has changes that are not saved.`
          : `${unsaved.length} files have changes that are not saved: ${nameList(unsaved.map((t) => t.path))}`,
      choices: [
        { id: 'save', label: unsaved.length === 1 ? 'Save' : 'Save all', kind: 'primary' },
        { id: 'discard', label: 'Discard', kind: 'danger' },
      ],
    });
    if (!a) return false;
    if (a.id === 'save') return saveAll(unsaved);
    // discarded: the editor goes back to the saved text
    for (const t of unsaved) patch(t.id, { text: t.saved });
    return true;
  };

  const openFile = (path: string): void =>
    void run(async () => {
      setSelected(path);
      await show(path);
    });

  const closeTab = (id: number): void =>
    void run(async () => {
      const tab = tabsRef.current.find((t) => t.id === id);
      if (tab && (await leave([tab]))) drop((t) => t.id === id);
    });

  const close = (): void =>
    void run(async () => {
      // with a key the panel keeps unsaved edits for the next time, so closing needs no question
      if (stateKey || (await leave(tabsRef.current))) onClose();
    });

  const chooseType = (typeId: string): void => {
    const o = current();
    if (!o) return;
    rememberType(o.path, typeId);
    patch(o.id, { typeId });
  };

  const format = (action: FormatAction): void =>
    void run(async () => {
      const o = current();
      if (!o || o.note !== null) return;
      const r = await action.run(o.text);
      const now = current();
      // typed into meanwhile: the answer is for text that is gone
      if (!now || now.id !== o.id || now.text !== o.text) return say('The text changed while that ran. Nothing was changed.');
      patch(o.id, { text: r.text });
      if (r.note) say(r.note);
    });

  // ---- tree actions

  const sel = entries.find((e) => e.path === selected) ?? null;

  /** Shows the folder the path is in, and the hidden files too when the path needs them. */
  const reveal = (path: string): void => {
    const dir = parentOf(path);
    if (inDotFolder(dir) && !showHidden) {
      setShowHiddenState(true);
      store(HIDDEN_KEY, '1');
    }
    setCwd(dir);
    setQuery('');
  };

  /** A plain warning before the app's own data is changed. false: leave it alone (Cancel is the default). */
  const confirmPrivate = async (paths: string[], verb: string): Promise<boolean> => {
    const mine = paths.filter(isPrivate);
    if (!mine.length) return true;
    const a = await ask({
      title: `${verb} app data?`,
      message:
        `${nameList(mine)} ${mine.length === 1 ? 'is' : 'are'} part of your settings and installed packages. ` +
        `Changing it can break them. Export a backup first if you are not sure.`,
      choices: [{ id: 'go', label: `${verb} anyway`, kind: 'danger' }],
    });
    return !!a;
  };

  /** A new path typed by the user, or null. Never an existing one. `base` is the folder a plain name goes into. */
  const askPath = async (title: string, message: string, start: string, base: string, verb: string): Promise<string | null> => {
    const a = await ask({ title, message, input: start, inputLabel: 'Name', choices: [{ id: 'ok', label: verb, kind: 'primary' }] });
    if (!a) return null;
    const typed = a.value.trim();
    if (typed === '' || typed === start) return null;
    const path = joinPath(base, typed);
    if (!safePath(path)) throw new Error('That name cannot be used.');
    if (await backend.stat(path)) throw new Error(`${shown(path)} already exists.`);
    return path;
  };

  const newEntry = (dir: boolean): void =>
    void run(async () => {
      mustWrite();
      const path = await askPath(
        dir ? 'New folder' : 'New file',
        `A name, or folder/name. It goes into ${crumbText(cwd)}.`,
        '',
        cwd,
        'Create',
      );
      if (!path) return;
      if (dir) await backend.mkdir(path);
      else {
        if (parentOf(path)) await backend.mkdir(parentOf(path));
        await backend.write(path, new Uint8Array());
      }
      reveal(path);
      await refresh();
      setSelected(path);
      if (!dir) await show(path);
    });

  /** open files move with their names, unsaved text and undo history included */
  const applyMove = (from: string, to: string): void => {
    moveTypes(from, to);
    setTabs((all) =>
      all.map((t) => {
        if (!within(t.path, from)) return t;
        const path = to + t.path.slice(from.length);
        return { ...t, path, typeId: rememberedType(path) };
      }),
    );
  };

  const rename = (target?: string): void =>
    void run(async () => {
      mustWrite();
      const from = target ?? sel?.path;
      if (!from) return;
      if (lockedPath(from)) throw new Error('A locked file cannot be renamed or moved.');
      const to = await askPath('Rename or move', 'The new name. A path from Home (Home is your home folder) moves it.', from, '', 'Rename');
      if (!to) return;
      if (within(to, from)) throw new Error('A folder cannot be moved into itself.');
      if (lockedPath(to)) throw new Error('That name belongs to a locked file.');
      if (!(await confirmPrivate([from, to], 'Rename'))) return;
      if (parentOf(to)) await backend.mkdir(parentOf(to));
      await backend.rename(from, to);
      applyMove(from, to);
      reveal(to);
      setSelected(to);
      await refresh();
      say(`Renamed to ${shown(to)}`);
    });

  /** Moves paths into a folder ("" is home). Nothing is overwritten; what cannot move is named. */
  const moveInto = (paths: string[], dir: string): void =>
    void run(async () => {
      mustWrite();
      const { ok, skipped } = withoutDevice(paths);
      if (skipped && !ok.length) throw new Error(lockedSkipped('moved'));
      const moves = ok
        .filter((p) => parentOf(p) !== dir && !within(dir, p))
        .map((p) => [p, joinPath(dir, baseName(p))] as const);
      if (!moves.length) return;
      if (!(await confirmPrivate([...moves.map((m) => m[0]), ...moves.map((m) => m[1])], 'Move'))) return;
      const left: string[] = [];
      let n = 0;
      if (dir) await backend.mkdir(dir);
      for (const [from, to] of moves) {
        if (!safePath(to) || (await backend.stat(to))) {
          left.push(from);
          continue;
        }
        await backend.rename(from, to);
        applyMove(from, to);
        n++;
      }
      setSelected('');
      await refresh();
      say(`Moved ${plural(n, 'item')} to ${crumbText(dir)}.` + (left.length ? ` Not moved, the name is taken: ${nameList(left)}.` : '') + (skipped ? ` ${lockedSkipped('moved')}` : ''));
    });

  const moveTo = (paths: string[]): void =>
    void run(async () => {
      mustWrite();
      const a = await ask({
        title: 'Move to',
        message: `A folder, as a path from Home. Leave it empty for Home. ${plural(paths.length, 'item')} to move.`,
        input: cwd,
        inputLabel: 'Folder',
        choices: [{ id: 'ok', label: 'Move', kind: 'primary' }],
      });
      if (!a) return;
      const dir = a.value.trim().replace(/^\/+|\/+$/g, '');
      if (dir && !safePath(dir)) throw new Error('That name cannot be used.');
      const there = dir ? await backend.stat(dir) : { dir: true };
      if (there && !there.dir) throw new Error(`${shown(dir)} is a file.`);
      moveInto(paths, dir);
    });

  const remove = (targets?: string[]): void =>
    void run(async () => {
      mustWrite();
      const wanted = targets ?? (sel ? [...(multi.size > 1 ? multi : [sel.path])] : []);
      if (!wanted.length) return;
      const { ok: paths, skipped } = withoutDevice(wanted);
      if (skipped && !paths.length) throw new Error(lockedSkipped('deleted'));
      const found = paths.map((p) => entries.find((e) => e.path === p)).filter((e): e is FileEntry => !!e);
      const isDir = found.length === 1 && found[0].dir;
      let inside = 0;
      for (const e of found) if (e.dir) inside += await countInside(backend, e.path);
      const unsaved = tabsRef.current.some((t) => unsavedTab(t) && paths.some((p) => within(t.path, p)));
      if (!(await confirmPrivate(paths, 'Delete'))) return;
      const one = paths.length === 1;
      const a = await ask({
        title: one ? (isDir ? 'Delete folder' : 'Delete file') : 'Delete items',
        message:
          `Delete ${one ? shown(paths[0]) : `${plural(paths.length, 'item')}: ${nameList(paths)}`}` +
          (inside ? ` and ${plural(inside, 'item')} inside` : '') +
          (useTrash ? '? It goes to the Trash.' : `? This cannot be undone.`) +
          (unsaved ? ' Unsaved changes are lost too.' : ''),
        choices: [{ id: 'delete', label: useTrash ? 'Move to trash' : 'Delete', kind: 'danger' }],
      });
      if (!a) return;
      for (const p of paths) {
        await (useTrash ? backend.trash!(p) : backend.remove(p));
        drop((t) => within(t.path, p));
        moveTypes(p, null);
      }
      setSelected('');
      await refresh();
      say(`${useTrash ? 'Moved to the Trash:' : 'Deleted'} ${one ? shown(paths[0]) : plural(paths.length, 'item')}` + (skipped ? `. ${lockedSkipped('deleted')}` : ''));
    });

  const downloadPaths = (targets?: string[]): void =>
    void run(async () => {
      if (!transfer) return;
      const wanted = targets ?? (multi.size > 1 ? [...multi] : sel && !sel.dir ? [sel.path] : []);
      if (!wanted.length) return;
      const { ok: paths, skipped } = withoutDevice(wanted);
      if (skipped && !paths.length) throw new Error(lockedSkipped('downloaded'));
      const one = paths.length === 1 ? entries.find((e) => e.path === paths[0]) : undefined;
      if (one && !one.dir) {
        download(shown(one.name), await backend.read(one.path));
        const tab = tabAt(one.path);
        if (tab && unsavedTab(tab)) say('Downloaded the saved version, without your changes.');
      } else {
        download(`${one ? shown(one.name) : 'files'}-${dateStamp()}.zip`, await backend.exportZip!(paths));
        say('Downloaded as a zip, with the saved versions.');
      }
      if (skipped) say(`Downloaded. ${lockedSkipped('downloaded')}`);
    });

  const duplicate = (path: string): void =>
    void run(async () => {
      mustWrite();
      const e = entries.find((x) => x.path === path);
      if (!e || e.dir) throw new Error('Only files can be duplicated.');
      if (lockedPath(path)) throw new Error('A locked file cannot be duplicated.');
      const dot = e.name.lastIndexOf('.');
      let to = '';
      for (let n = 1; n < 100; n++) {
        const name = dot > 0 ? `${e.name.slice(0, dot)} copy${n > 1 ? ` ${n}` : ''}${e.name.slice(dot)}` : `${e.name} copy${n > 1 ? ` ${n}` : ''}`;
        if (!(await backend.stat(joinPath(parentOf(path), name)))) {
          to = joinPath(parentOf(path), name);
          break;
        }
      }
      if (!to || !(await confirmPrivate([to], 'Duplicate'))) return;
      await backend.write(to, await backend.read(path));
      await refresh();
      setSelected(to);
      say(`Created ${shown(to)}`);
    });

  // ---- the Trash view

  const loadTrash = async (): Promise<void> => {
    if (!trashBin) return;
    const items = await trashBin.list();
    const taken = new Set<string>();
    for (const t of items) if (t.from && safePath(t.from) && (await backend.stat(t.from))) taken.add(t.from);
    setTrashView({ items: items.sort((a, b) => b.deletedAt - a.deletedAt), taken });
  };
  const openTrash = (): void => {
    setTrashView({ items: null, taken: new Set() });
    void run(loadTrash);
  };
  const restoreItem = (t: TrashItem, asCopy: boolean): void =>
    void run(async () => {
      let to: string | undefined;
      if (t.orphan) {
        // no record of where it was: the user names the place
        const a = await ask({
          title: 'Restore to',
          message: `${shown(t.name)} has no record of where it was. Where should it go? A path from ${rootLabel}, including the name.`,
          input: t.name,
          inputLabel: 'Path',
          choices: [{ id: 'ok', label: 'Restore', kind: 'primary' }],
        });
        const typed = a?.value.trim();
        if (!typed) return;
        if (!safePath(typed)) throw new Error('That name cannot be used.');
        to = typed;
      }
      await trashBin!.restore(t.id, asCopy || to ? { ...(asCopy ? { asCopy: true } : {}), ...(to ? { to } : {}) } : undefined);
      await loadTrash();
      await refresh();
      say(`${asCopy ? 'Restored a copy of' : 'Restored'} ${shown(t.name)}${to ? ` to ${shown(to)}` : t.from ? ` to ${crumbText(parentOf(t.from))}` : ''}.`);
    });
  const purgeItem = (t: TrashItem): void =>
    void run(async () => {
      const a = await ask({
        title: 'Delete permanently',
        message: `Delete ${shown(t.name)} for good? This cannot be undone.`,
        choices: [{ id: 'delete', label: 'Delete permanently', kind: 'danger' }],
      });
      if (!a) return;
      await trashBin!.purge(t.id);
      await loadTrash();
      say(`Deleted ${shown(t.name)} permanently.`);
    });
  const emptyTrash = (): void =>
    void run(async () => {
      const a = await ask({
        title: 'Empty trash',
        message: 'Delete everything in the trash for good? This cannot be undone.',
        choices: [{ id: 'empty', label: 'Empty trash', kind: 'danger' }],
      });
      if (!a) return;
      await trashBin!.empty();
      await loadTrash();
      say('The trash is empty.');
    });

  const copyPaths = (paths: string[]): void =>
    void (async () => {
      if (!caps.copyPath) return;
      const text = caps.copyPath(paths);
      const ok = await ccopy(text);
      say(ok ? `Copied ${paths.length === 1 ? text : plural(paths.length, 'path')}` : 'Copying did not work. Select the name instead.');
    })();

  const info = (path: string): void =>
    void run(async () => {
      const e = path ? await backend.stat(path) : { path: '', name: 'Home', dir: true, size: 0, mtime: undefined as number | undefined };
      if (!e) throw new Error(`${shown(path)} is not there.`);
      const inside = e.dir ? await countInside(backend, path) : 0;
      await ask({
        title: 'Properties',
        message:
          `${shown(e.name)}${caps.copyPath ? `\nWhere: ${caps.copyPath([path])}` : ''}\nType: ${I.KIND_NAME[I.kindOf(e.name, e.dir, isPrivate(path) && e.dir)]}` +
          (e.dir ? `\nInside: ${plural(inside, 'item')}` : `\nSize: ${sizeText(e.size)}`) +
          (e.mtime ? `\nModified: ${new Date(e.mtime).toLocaleString()}` : '') +
          (isPrivate(path) ? '\nThis is app data.' : ''),
        choices: [{ id: 'ok', label: 'OK', kind: 'primary' }],
      });
    });

  const loadIntoWorld = (): void =>
    void run(async () => {
      const o = current();
      if (!o || !onLoadIntoWorld) return;
      if (unsavedTab(o)) {
        const a = await ask({
          title: 'Save and load',
          message: `${shown(o.path)} has unsaved changes. The world loads the saved file.`,
          choices: [{ id: 'save', label: 'Save and load', kind: 'primary' }],
        });
        if (!a || !(await save(o.id))) return;
      }
      await onLoadIntoWorld(o.path);
      say(`Loaded ${shown(o.path)}`);
    });

  // ---- open files that change underneath (a file watcher the shell has, or a poll when it has none)

  const askingAbout = useRef(false);
  const watching = !!caps.watch && !!backend.watch;
  useEffect(() => {
    if (!watching) return;
    const look = async (): Promise<void> => {
      if (running.current || askingAbout.current) return;
      for (const t of tabsRef.current) {
        if (t.locked || lockedPath(t.path)) continue;
        const there = await backend.stat(t.path);
        if (there?.dir || (there && there.size > 16 << 20)) continue;
        const disk = there ? await backend.read(t.path) : null;
        const now = tabsRef.current.find((x) => x.id === t.id);
        if (!now || now.path !== t.path || running.current) return;
        if (disk && sameBytes(disk, now.bytes)) continue;
        if (!unsavedTab(now)) {
          if (!disk) drop((x) => x.id === now.id);
          else await reloadIfWritten([now.path]);
          continue;
        }
        askingAbout.current = true;
        try {
          const a = await ask(
            disk
              ? {
                  title: 'Changed outside',
                  message: `${shown(now.path)} was changed somewhere else while you were editing it here. Your text has not been touched.`,
                  choices: [
                    { id: 'mine', label: 'Keep mine', kind: 'primary' },
                    { id: 'both', label: 'Keep both' },
                    { id: 'theirs', label: 'Take theirs', kind: 'danger' },
                  ],
                }
              : {
                  title: 'Deleted outside',
                  message: `${shown(now.path)} was deleted somewhere else while you were editing it here. Your text has not been touched.`,
                  choices: [
                    { id: 'mine', label: 'Keep mine', kind: 'primary' },
                    { id: 'theirs', label: 'Take theirs (close it)', kind: 'danger' },
                  ],
                },
          );
          const tab = tabsRef.current.find((x) => x.id === now.id);
          if (!tab) return;
          const text = new TextEncoder().encode(tab.eol === '\n' ? tab.text : tab.text.replace(/\n/g, tab.eol));
          if (a?.id === 'theirs') {
            if (disk) await reloadIfWritten([tab.path]);
            else drop((x) => x.id === tab.id);
          } else if (a?.id === 'both') {
            const to = await freeName(backend, tab.path);
            await backend.write(to, text);
            await reloadIfWritten([tab.path]);
            say(`Your version is kept as ${shown(to)}`);
          } else {
            // Keep mine (or the question was dismissed): the text stays unsaved, and saving it is now expected
            if (!disk) {
              if (parentOf(tab.path)) await backend.mkdir(parentOf(tab.path));
              await backend.write(tab.path, text);
              patch(tab.id, { bytes: text, saved: tab.text });
            } else patch(tab.id, { bytes: disk });
          }
          await refresh();
        } finally {
          askingAbout.current = false;
        }
      }
    };
    // a watcher event looks at the open files and lists the folder again
    const stop = backend.watch!('', () => {
      void refreshRef.current?.();
      void look().catch(() => {});
    });
    return stop;
  }, [watching, backend]);

  // ---- coming in and going out

  /** After files were written from outside the editor: show what is there now. */
  const reloadIfWritten = async (written: string[]): Promise<void> => {
    for (const old of tabsRef.current.filter((t) => written.includes(t.path))) {
      const next = await readTab(old.path);
      setTabs((all) => all.map((t) => (t.id === old.id ? next : t)));
      if (activeRef.current === old.id) activate(next.id);
    }
  };

  /** What to do with each incoming file whose name is taken. null: the person cancelled. */
  const askClashes = (paths: string[]): Promise<Map<string, ClashChoice> | null> =>
    decideClashes(paths, async (path, left) => {
      const many = left > 1;
      const a = await ask({
        title: 'That name is taken',
        message:
          `${shown(path)} is already here.` +
          (many ? ` ${left - 1} more like this.` : '') +
          ' Keep both adds a number to the new one.',
        choices: [
          { id: 'both', label: 'Keep both', kind: 'primary' },
          { id: 'skip', label: 'Skip' },
          { id: 'replace', label: 'Replace', kind: 'danger' },
          ...(many
            ? ([
                { id: 'both-all', label: 'Keep both for all' },
                { id: 'skip-all', label: 'Skip all' },
                { id: 'replace-all', label: 'Replace all', kind: 'danger' },
              ] as const)
            : []),
        ],
      });
      return a ? (a.id as Decision) : null;
    });

  /** After files came in: the shell may want to know (the web client re-reads its startup files). */
  const syncNote = async (written: string[]): Promise<string> => {
    if (written.length) caps.wrote?.(written);
    return '';
  };

  const receive = async (got: Gathered, into: string): Promise<void> => {
    mustWrite();
    const skipped = [...got.skipped];
    const planned: { path: string; file: Blob; exists: boolean }[] = [];
    for (const f of got.files) {
      let path = joinPath(into, f.path);
      let there = safePath(path) ? await backend.stat(path) : null;
      if (safePath(path) && !there) {
        // "Notes.txt" beside "notes.txt" is one file on most computers: it is asked about like a clash
        const twin = await caseTwin(backend, path);
        if (twin) [path, there] = [twin.path, twin];
      }
      if (!safePath(path) || there?.dir) skipped.push(path);
      else planned.push({ path, file: f.file, exists: !!there });
    }
    const clashes = planned.filter((p) => p.exists).map((p) => p.path);
    const how = await askClashes(clashes);
    if (!how) return;
    const replaced = clashes.filter((p) => how.get(p) === 'replace');
    if (replaced.length && !(await confirmPrivate(replaced, 'Replace'))) return;
    if (replaced.length && !(await leave(tabsRef.current.filter((t) => replaced.includes(t.path))))) return;
    const written: string[] = [];
    cancelled.current = false;
    try {
      for (const [i, p] of planned.entries()) {
        if (cancelled.current) break;
        if (planned.length > 3) setProgress({ done: i, total: planned.length } as Progress);
        const choice = p.exists ? how.get(p.path) : undefined;
        if (choice === 'skip') continue;
        try {
          if (parentOf(p.path)) await backend.mkdir(parentOf(p.path));
          const to = choice === 'both' ? await freeName(backend, p.path) : p.path;
          await backend.write(to, await readBlob(p.file));
          written.push(to);
        } catch {
          skipped.push(p.path);
        }
      }
    } finally {
      setProgress(null);
      await refresh();
    }
    await reloadIfWritten(written);
    say(
      `${cancelled.current ? 'Stopped. ' : ''}Added ${plural(written.length, 'file')}.` +
        (skipped.length ? ` Left out, the name cannot be used here: ${nameList(skipped)}.` : '') +
        (await syncNote(written)),
    );
  };

  const importZip = (file: File): void =>
    void run(async () => {
      const zip = await readBlob(file);
      let plan = await backend.importZip!(zip, 'check');
      // entries under .wpmu are held back unless the user says so, after being told what they are
      let appData = false;
      if (plan.rejected.some((n) => isPrivate(n) && n !== appDir)) {
        const a = await ask({
          title: 'Restore app data?',
          message:
            'This backup contains app data: settings, package permissions and installed packages. Only restore a backup you made yourself.',
          choices: [
            { id: 'restore', label: 'Restore app data', kind: 'danger' },
            { id: 'skip', label: 'Leave app data out' },
          ],
        });
        if (!a) return;
        if (a.id === 'restore') {
          appData = true;
          plan = await backend.importZip!(zip, 'check', { appData });
        }
      }
      const how = await askClashes(plan.conflicts);
      if (!how) return;
      const taken = plan.conflicts.filter((p) => how.get(p) !== 'skip');
      if (taken.length && !(await leave(tabsRef.current.filter((t) => taken.includes(t.path))))) return;
      const done = await importWithClashes(backend, how, () => backend.importZip!(zip, taken.length ? 'overwrite' : 'skip', { appData })).finally(refresh);
      await reloadIfWritten(done.written);
      say(
        `Imported ${plural(done.written.length, 'file')}.` +
          (done.rejected.length ? ` Left out: ${nameList(done.rejected)}.` : '') +
          (await syncNote(done.written)),
      );
    });

  const exportZip = (): void =>
    void run(async () => {
      const unsaved = tabsRef.current.filter(unsavedTab);
      if (unsaved.length) {
        const a = await ask({
          title: 'Unsaved changes',
          message: 'The export holds saved files only.',
          choices: [
            { id: 'save', label: 'Save and export', kind: 'primary' },
            { id: 'skip', label: 'Export without them' },
          ],
        });
        if (!a || (a.id === 'save' && !(await saveAll(unsaved)))) return;
      }
      download(`${caps.exportName ?? 'files'}-${new Date().toISOString().slice(0, 10)}.zip`, await backend.exportZip!());
      say(`Exported. ${PASSWORD_NOTE}`);
    });

  // ---- folders from and to the user's computer

  /** The planned import of a folder (or several), with the confirm, the progress and the cancel. */
  const receiveFolder = async (got: Gathered, into: string): Promise<void> => {
    mustWrite();
    const plan = await planFolderImport(backend, into, got);
    if (!plan.files.length) {
      say(plan.refused.length ? `Nothing to import. Left out: ${nameList(plan.refused.map((r) => r.path))}.` : 'There were no files to import.');
      return;
    }
    let appData = false;
    if (plan.appData) {
      const a = await ask({
        title: 'Restore app data?',
        message:
          'This folder contains app data (it goes into .wpmu): settings, package permissions and installed packages. Only import a folder you made yourself.',
        choices: [
          { id: 'restore', label: 'Restore app data', kind: 'danger' },
          { id: 'skip', label: 'Leave app data out' },
        ],
      });
      if (!a) return;
      appData = a.id === 'restore';
    }
    const why = plan.refused.slice(0, 5).map((r) => `${shown(r.path)} (${r.reason})`).join('; ');
    const message =
      `${plural(plan.files.length, 'file')}, ${sizeText(plan.bytes)}, into ${crumbText(into)}.` +
      (plan.conflicts.length ? ` ${plural(plan.conflicts.length, 'file')} already there: ${nameList(plan.conflicts)}.` : '') +
      (plan.refused.length ? ` Left out: ${plan.refused.length > 5 ? `${plan.refused.length} items, among them ` : ''}${why}.` : '');
    const a = await ask({
      title: 'Import folder?',
      message,
      choices: [{ id: 'go', label: 'Import', kind: 'primary' }],
    });
    if (!a) return;
    const how = await askClashes(plan.conflicts);
    if (!how) return;
    const taken = plan.conflicts.filter((p) => how.get(p) !== 'skip');
    const mode = taken.length ? 'overwrite' : 'skip';
    if (taken.length && !(await leave(tabsRef.current.filter((t) => taken.includes(t.path))))) return;
    cancelled.current = false;
    let done;
    try {
      done = await importWithClashes(backend, how, () => writePlan(backend, plan, mode, readBlob, setProgress, () => cancelled.current, appData));
    } finally {
      setProgress(null);
      await refresh();
    }
    await reloadIfWritten(done.written);
    say(
      `${done.stopped ? 'Stopped. ' : ''}Imported ${plural(done.written.length, 'file')}.` +
        (done.failed.length ? ` Could not write: ${nameList(done.failed)}.` : '') +
        (plan.refused.length ? ` Left out: ${plan.refused.length}.` : '') +
        (await syncNote(done.written)),
    );
  };

  const importFolder = (): void => {
    const into = cwd;
    if (!canPickDirectory()) return void folderInput.current?.click();
    void run(async () => {
      const dir = await pickDirectory('read');
      if (dir) await receiveFolder(await fromDirectoryHandle(dir), into);
    });
  };

  /** Export of files, folders or a selection: a zip, or into a folder of the user's computer. */
  const exportPaths = (selected: string[]): void =>
    void run(async () => {
      const { ok: paths, skipped } = withoutDevice(selected);
      if (!paths.length) {
        if (skipped) throw new Error(lockedSkipped('exported'));
        return;
      }
      const name = paths.length === 1 ? shown(baseName(paths[0])) : 'files';
      const a = await ask({
        title: 'Export',
        message: `${paths.length === 1 ? shown(paths[0]) : plural(paths.length, 'item')}. ${PASSWORD_NOTE}`,
        choices: [
          { id: 'zip', label: 'Download as zip', kind: 'primary' },
          ...(canPickDirectory() ? [{ id: 'folder', label: 'Save to a folder on your computer\u2026' }] : []),
        ],
      });
      if (!a) return;
      const unsaved = tabsRef.current.filter((t) => unsavedTab(t) && paths.some((p) => within(t.path, p)));
      if (unsaved.length) say('The export holds the saved files, without unsaved changes.');
      if (a.id === 'zip') {
        download(`${name}-${dateStamp()}.zip`, await backend.exportZip!(paths));
        say(`Exported ${name}. ${PASSWORD_NOTE}` + (skipped ? ` ${lockedSkipped('exported')}` : ''));
        return;
      }
      // the picker comes first: it needs the click that chose it
      const dir = await pickDirectory('readwrite');
      if (!dir) return;
      const got = await gather(backend, paths);
      const there = await existingIn(dir, got.files);
      let skip = new Set<string>();
      if (there.length) {
        const b = await ask({
          title: 'Replace files?',
          message: `${plural(there.length, 'file')} already in ${shown(dir.name)}: ${nameList(there)}`,
          choices: [
            { id: 'keep', label: 'Skip existing', kind: 'primary' },
            { id: 'replace', label: 'Overwrite', kind: 'danger' },
          ],
        });
        if (!b) return;
        if (b.id === 'keep') skip = new Set(there);
      }
      const r = await saveInto(dir, got.files, skip);
      say(
        `Saved ${plural(r.written, 'file')} to ${shown(dir.name)}.` +
          (r.failed.length ? ` Could not write: ${nameList(r.failed)}.` : '') +
          (got.left.length ? ` Too large or too many, left out: ${nameList(got.left)}.` : '') +
          (skipped ? ` ${lockedSkipped('exported')}` : ''),
      );
    });

  // ---- tabs

  const closeSet = (which: (t: Tab) => boolean): void =>
    void run(async () => {
      const list = tabsRef.current.filter(which);
      if (list.length && (await leave(list))) drop((t) => list.some((x) => x.id === t.id));
    });
  const reopenTab = (): void => {
    const path = closedTabs.current.find((p) => !tabAt(p));
    if (!path) return say('There is no closed tab to reopen.');
    closedTabs.current = closedTabs.current.filter((p) => p !== path);
    openFile(path);
  };
  const revealPath = (path: string): void => {
    reveal(path);
    setSelected(path);
    if (phone) setShowEditor(0);
  };

  // ---- context menus

  const trashLabel = useTrash ? 'Move to trash' : 'Delete';
  const reveal_ = (path: string): void =>
    void run(async () => {
      await caps.reveal?.(path);
    });
  const openWith_ = (path: string): void =>
    void run(async () => {
      await caps.openWith?.(path);
    });
  /** The shell's own items for a context menu, after the panel's, behind a separator. */
  const contributed = (where: 'row' | 'space' | 'tab' | 'editor', paths: string[]): MenuItem[] => {
    if (!caps.contextMenuItems) return [];
    let items: MenuItem[];
    try {
      items = caps.contextMenuItems({
        where,
        paths,
        entries: paths.map((p) => entries.find((e) => e.path === p)).filter((e): e is FileEntry => !!e),
        cwd,
      });
    } catch {
      return [];
    }
    return items.map((it, i) => (i === 0 ? { ...it, separator: true } : it));
  };
  /** Places: Home, the usual folders, other drives, bookmarks, recents, the Trash. A menu under its button. */
  const placesMenu = (el: HTMLElement | null): void =>
    void (async () => {
      const q = caps.quickGoto;
      const places = q ? await q.places() : [];
      const here = places.find((p) => p.kind === 'bookmark' && p.path === cwdRef.current);
      const item = (p: (typeof places)[number]): MenuItem => ({
        label: p.label ?? (p.path ? crumbText(p.path) : rootLabel),
        icon: p.kind === 'bookmark' ? <I.IconHome /> : <I.IconOpenFolder />,
        onSelect: () => goTo(p.path),
      });
      const marks = places.filter((p) => p.kind === 'bookmark').map(item);
      const recents = places.filter((p) => p.kind === 'recent').map(item);
      // the usual folders of the folder being looked at, those that are there
      const usual: MenuItem[] = [];
      for (const name of ['Desktop', 'Documents', 'Downloads']) {
        const at = await backend.stat(name).catch(() => null);
        if (at?.dir) usual.push({ label: name, icon: <I.IconFolder />, onSelect: () => goTo(name) });
      }
      const drives = (await caps.drives?.()) ?? [];
      const list: MenuItem[] = [
        { group: 'Places', label: rootLabel, icon: <I.IconHome />, onSelect: goHome },
        ...usual,
        ...(drives.length ? drives.map((d, i) => ({ ...(i === 0 ? { group: 'Folders and drives' } : {}), label: d.label, icon: <I.IconOpenFolder />, checked: d.current || undefined, onSelect: d.go })) : []),
        ...(marks.length ? marks.map((m, i) => (i === 0 ? { ...m, group: 'Bookmarks' } : m)) : []),
        ...(recents.length ? recents.map((r, i) => (i === 0 ? { ...r, group: 'Recent' } : r)) : []),
        ...(q?.setBookmark
          ? [
              {
                group: 'This folder',
                label: here ? 'Remove bookmark for this folder' : 'Bookmark this folder',
                icon: <I.IconInfo />,
                onSelect: () => void run(async () => void (await q.setBookmark!(cwdRef.current, !here))),
              },
            ]
          : []),
        ...(trashBin ? [{ group: 'Trash', label: 'Show the Trash', icon: <I.IconDelete />, disabled: busy, onSelect: openTrash }] : []),
      ];
      menuFrom(el, list, 'Places');
    })();

  const keyOf = (k: string): string => (/Mac|iP(hone|ad)/.test(navigator.platform) ? k.replace('Ctrl', '\u2318') : k);
  const enter = (e: FileEntry): void => {
    if (e.dir) return goTo(e.path);
    if (!chooser) return openFile(e.path);
    if (chooser.accept.some((x) => e.name.toLowerCase().endsWith(x))) chooser.choose(e.path);
    else say(`Choose a ${chooser.accept.join(' or ')} file.`);
  };

  const sortItems = (): MenuItem[] =>
    SORT_NAMES.map(([key, name], i) => ({
      label: `Sort by ${name}`,
      checked: sort.key === key,
      separator: i === 0,
      onSelect: () => setSort({ key, desc: sort.key === key ? !sort.desc : false }),
    }));
  const viewItems = (): MenuItem[] => [
    { label: 'List view', icon: <I.IconViewList />, checked: view === 'details', separator: true, onSelect: () => setView('details') },
    { label: 'Icon view', icon: <I.IconViewGrid />, checked: view === 'grid', onSelect: () => setView('grid') },
  ];
  const spaceItems = (): MenuItem[] => [
    ...(readOnly ? [] : [
      { label: 'New file', icon: <I.IconNewFile />, keys: 'Alt+N', onSelect: () => newEntry(false) },
      { label: 'New folder', icon: <I.IconNewFolder />, keys: 'Alt+Shift+N', onSelect: () => newEntry(true) },
    ]),
    ...(writeTransfer
      ? [
          { label: 'Upload files\u2026', icon: <I.IconUpload />, onSelect: () => uploadInput.current?.click() },
          { label: 'Import folder\u2026', icon: <I.IconImportFolder />, onSelect: importFolder },
        ]
      : []),
    { label: 'Select all', icon: <I.IconSelectAll />, keys: keyOf('Ctrl+A'), separator: true, onSelect: selectAll },
    { label: 'Refresh', icon: <I.IconRefresh />, onSelect: () => void refresh() },
    ...(caps.copyPath ? [{ label: 'Copy folder path', icon: <I.IconCopy />, onSelect: () => copyPaths([cwd]) }] : []),
    ...(caps.reveal ? [{ label: `Reveal folder in ${caps.revealName ?? 'the file manager'}`, icon: <I.IconOpenFolder />, onSelect: () => reveal_(cwd) }] : []),
    ...sortItems(),
    ...viewItems(),
    ...contributed('space', []),
  ];
  const rowItems = (e: FileEntry): MenuItem[] => {
    const paths = multi.has(e.path) ? [...multi] : [e.path];
    if (!multi.has(e.path)) setSelected(e.path);
    if (paths.length > 1)
      return [
        ...(transfer
          ? [
              { label: 'Download as zip', icon: <I.IconDownload />, onSelect: () => downloadPaths(paths) },
              { label: 'Export\u2026', icon: <I.IconExportZip />, onSelect: () => exportPaths(paths) },
            ]
          : []),
        ...(readOnly ? [] : [{ label: 'Move to\u2026', icon: <I.IconMove />, onSelect: () => moveTo(paths) }]),
        ...(caps.copyPath ? [{ label: 'Copy paths', icon: <I.IconCopy />, onSelect: () => copyPaths(paths) }] : []),
        ...(readOnly ? [] : [{ label: trashLabel, icon: <I.IconDelete />, keys: 'Delete', danger: true, separator: true, onSelect: () => remove(paths) }]),
        ...contributed('row', paths),
      ];
    if (e.private || lockedPath(e.path))
      // listed and shown as a locked card; nothing that would read or change it
      return [
        { label: 'Open', icon: <I.IconOpen />, keys: 'Enter', onSelect: () => enter(e) },
        { label: 'Rename', icon: <I.IconRename />, separator: true, disabled: true },
        { label: 'Duplicate', icon: <I.IconDuplicate />, disabled: true },
        { label: 'Move to\u2026', icon: <I.IconMove />, disabled: true },
        ...(transfer
          ? [
              { label: 'Download', icon: <I.IconDownload />, disabled: true },
              { label: 'Export\u2026', icon: <I.IconExportZip />, disabled: true },
            ]
          : []),
        ...(caps.copyPath ? [{ label: 'Copy path', icon: <I.IconCopy />, separator: true, onSelect: () => copyPaths([e.path]) }] : []),
        { label: 'Properties', icon: <I.IconInfo />, onSelect: () => info(e.path) },
        { label: trashLabel, icon: <I.IconDelete />, keys: 'Delete', danger: true, separator: true, disabled: true },
      ];
    return [
      { label: e.dir ? 'Open folder' : 'Open', icon: e.dir ? <I.IconOpenFolder /> : <I.IconOpen />, keys: 'Enter', onSelect: () => enter(e) },
      ...(e.dir ? [] : [{ label: 'Open in new tab', icon: <I.IconOpen />, onSelect: () => openFile(e.path) }]),
      ...(readOnly
        ? []
        : [
            { label: 'Rename', icon: <I.IconRename />, keys: 'F2', separator: true, onSelect: () => rename(e.path) },
            ...(e.dir ? [] : [{ label: 'Duplicate', icon: <I.IconDuplicate />, onSelect: () => duplicate(e.path) }]),
            { label: 'Move to\u2026', icon: <I.IconMove />, onSelect: () => moveTo([e.path]) },
          ]),
      ...(transfer
        ? [
            { label: 'Download', icon: <I.IconDownload />, onSelect: () => downloadPaths([e.path]) },
            { label: 'Export\u2026', icon: <I.IconExportZip />, onSelect: () => exportPaths([e.path]) },
          ]
        : []),
      ...(caps.reveal ? [{ label: `Reveal in ${caps.revealName ?? 'the file manager'}`, icon: <I.IconOpenFolder />, separator: true, onSelect: () => reveal_(e.path) }] : []),
      ...(caps.openWith && !e.dir ? [{ label: 'Open with\u2026', icon: <I.IconOpen />, onSelect: () => openWith_(e.path) }] : []),
      ...(caps.copyPath ? [{ label: 'Copy path', icon: <I.IconCopy />, separator: !caps.reveal, onSelect: () => copyPaths([e.path]) }] : []),
      { label: 'Properties', icon: <I.IconInfo />, onSelect: () => info(e.path) },
      ...(readOnly ? [] : [{ label: trashLabel, icon: <I.IconDelete />, keys: 'Delete', danger: true, separator: true, onSelect: () => remove([e.path]) }]),
      ...contributed('row', [e.path]),
    ];
  };
  const crumbItems = (dir: string): MenuItem[] => [
    { label: 'Open', icon: <I.IconOpenFolder />, onSelect: () => goTo(dir) },
    ...(caps.copyPath ? [{ label: 'Copy path', icon: <I.IconCopy />, onSelect: () => copyPaths([dir]) }] : []),
    ...(caps.reveal ? [{ label: `Reveal in ${caps.revealName ?? 'the file manager'}`, icon: <I.IconOpenFolder />, onSelect: () => reveal_(dir) }] : []),
    ...(transfer ? [{ label: 'Export\u2026', icon: <I.IconExportZip />, onSelect: () => dir && exportPaths([dir]), disabled: !dir }] : []),
  ];
  const tabItems = (t: Tab): MenuItem[] => {
    const at = tabsRef.current.findIndex((x) => x.id === t.id);
    return [
      { label: 'Close', icon: <I.IconClose />, onSelect: () => closeTab(t.id) },
      { label: 'Close others', onSelect: () => closeSet((x) => x.id !== t.id), disabled: tabs.length < 2 },
      { label: 'Close to the right', onSelect: () => closeSet((x) => tabsRef.current.indexOf(x) > at), disabled: at >= tabs.length - 1 },
      { label: 'Close saved', onSelect: () => closeSet((x) => !unsavedTab(x)) },
      { label: 'Reveal in file list', icon: <I.IconReveal />, separator: true, onSelect: () => revealPath(t.path) },
      ...(caps.copyPath ? [{ label: 'Copy path', icon: <I.IconCopy />, onSelect: () => copyPaths([t.path]) }] : []),
      ...(readOnly ? [] : [{ label: 'Rename', icon: <I.IconRename />, disabled: t.locked, onSelect: () => rename(t.path) }]),
      ...contributed('tab', [t.path]),
    ];
  };
  const tabStripItems = (): MenuItem[] => [
    { label: 'Close all', icon: <I.IconClose />, onSelect: () => closeSet(() => true), disabled: !tabs.length },
    { label: 'Reopen closed tab', icon: <I.IconReopen />, onSelect: reopenTab, disabled: !closedTabs.current.length },
  ];
  const edit = (name: NonNullable<CodeAreaProps['command']>['name']): void => setCommand({ name, n: ++requests.current });
  const paste = (): void =>
    void (async () => {
      try {
        const text = await navigator.clipboard.readText();
        setInsert({ text, n: ++requests.current });
      } catch {
        setStatus({ text: 'The browser would not let the editor read the clipboard. Press Ctrl+V in the editor instead.', error: true });
      }
    })();
  const editorItems = (): MenuItem[] => {
    const o = current();
    const textual = !!o && o.note === null;
    return [
      { label: 'Undo', icon: <I.IconUndo />, keys: keyOf('Ctrl+Z'), onSelect: () => edit('undo'), disabled: !textual },
      { label: 'Redo', icon: <I.IconRedo />, keys: keyOf('Ctrl+Shift+Z'), onSelect: () => edit('redo'), disabled: !textual },
      { label: 'Cut', icon: <I.IconCut />, keys: keyOf('Ctrl+X'), separator: true, onSelect: () => edit('cut'), disabled: !textual },
      { label: 'Copy', icon: <I.IconCopy />, keys: keyOf('Ctrl+C'), onSelect: () => edit('copy'), disabled: !textual },
      { label: 'Paste', icon: <I.IconPaste />, keys: keyOf('Ctrl+V'), onSelect: paste, disabled: !textual },
      { label: 'Select all', icon: <I.IconSelectAll />, keys: keyOf('Ctrl+A'), onSelect: () => edit('selectAll'), disabled: !textual },
      { label: 'Find', icon: <I.IconSearch />, keys: keyOf('Ctrl+F'), separator: true, onSelect: () => edit('find'), disabled: !textual },
      { label: 'Go to line', icon: <I.IconGoto />, keys: keyOf('Ctrl+G'), onSelect: () => edit('gotoLine'), disabled: !textual },
      ...(textual && actions.typeId === o.typeId
        ? actions.list.map((a, i) => ({ label: a.label, icon: <I.IconFormat />, separator: i === 0, onSelect: () => format(a) }))
        : []),
      ...(onLoadIntoWorld && textual && isTfFile(o.path)
        ? [{ label: 'Load into this world', icon: <I.IconLoadWorld />, separator: true, onSelect: loadIntoWorld }]
        : []),
      ...contributed('editor', [o?.path ?? '']),
    ];
  };
  const panelItems = (): MenuItem[] => [
    { label: expanded ? 'Back to the narrow list' : 'Expand the file browser', icon: expanded ? <I.IconCollapse /> : <I.IconExpand />, keys: keyOf('Ctrl+Shift+E'), onSelect: () => setExpanded(!expanded) },
    ...(project.hasIncludes ? [{ label: 'Refresh project', icon: <I.IconRefresh />, onSelect: () => project.refresh() }] : []),
    ...(main && caps.copyPath ? [{ label: 'Copy main file path', icon: <I.IconCopy />, onSelect: () => copyPaths([main]) }] : []),
    { label: 'Refresh file list', icon: <I.IconRefresh />, onSelect: () => void refresh() },
  ];
  /** The File actions dropdown: what the selection can do, and making and moving files. */
  const fileActionItems = (): MenuItem[] => [
    { group: 'Selected item', label: 'Open folder', icon: <I.IconOpenFolder />, keys: 'Enter', disabled: busy || !sel?.dir, onSelect: () => sel && goTo(sel.path) },
    ...(readOnly ? [] : [{ label: 'Rename', icon: <I.IconRename />, keys: 'F2', disabled: busy || !sel || multi.size > 1 || lockedSel, onSelect: () => rename() }]),
    ...(transfer ? [{ label: 'Download', icon: <I.IconDownload />, disabled: busy || !sel || (multi.size < 2 && !!sel.dir) || lockedSel, onSelect: () => downloadPaths() }] : []),
    ...(readOnly ? [] : [{ label: trashLabel, icon: <I.IconDelete />, keys: 'Delete', danger: true, disabled: busy || !sel || lockedSel, onSelect: () => remove() }]),
    ...(readOnly
      ? []
      : [
          { group: `Add to ${crumbText(cwd)}`, label: 'New folder', icon: <I.IconNewFolder />, keys: 'Alt+Shift+N', disabled: busy, onSelect: () => newEntry(true) },
          ...(writeTransfer
            ? [
                { label: 'Upload files\u2026', icon: <I.IconUpload />, disabled: busy, onSelect: () => uploadInput.current?.click() },
                { label: 'Import folder\u2026', icon: <I.IconImportFolder />, disabled: busy, onSelect: importFolder },
                { label: 'Import zip\u2026', icon: <I.IconImportZip />, disabled: busy, onSelect: () => importInput.current?.click() },
              ]
            : []),
        ]),
    ...(transfer
      ? [
          { ...(readOnly ? { group: 'Backup' } : {}), label: 'Export all (zip)', icon: <I.IconExportZip />, disabled: busy, onSelect: exportZip },
          { label: PASSWORD_NOTE, icon: <I.IconInfo />, disabled: true },
        ]
      : []),
    { group: 'About', label: 'Properties', icon: <I.IconInfo />, onSelect: () => info(sel?.path ?? cwd) },
  ];
  /** The Go to dropdown: folders by name, by path, by the keys. */
  const goToItems = (from: HTMLElement | null): MenuItem[] => [
    ...(caps.gotoPath
      ? [
          { group: 'Go to', label: 'Go to Folder\u2026', icon: <I.IconGoto />, keys: caps.gotoShortcut, onSelect: () => setGoing(true) },
          { label: 'Type a path', icon: <I.IconRename />, keys: keyOf('Ctrl+L'), onSelect: () => setTyping(caps.gotoPath!.display(cwd)) },
        ]
      : []),
    { ...(caps.gotoPath ? {} : { group: 'Go to' }), label: 'Home', icon: <I.IconHome />, keys: caps.navKeys ? keyOf('Ctrl+Shift+H') : undefined, onSelect: goHome },
    ...(caps.quickGoto ? [{ label: 'Bookmarks and recent folders\u2026', icon: <I.IconHome />, onSelect: () => placesMenu(from) }] : []),
    ...(caps.navKeys ? [{ label: 'Keyboard shortcuts', icon: <IconKeys />, keys: '?', separator: true, onSelect: () => setKeysHelp(true) }] : []),
  ];
  /** The View dropdown: refresh, hidden files, how the list looks and is sorted. */
  const viewMenuItems = (): MenuItem[] => [
    { group: 'View', label: 'Refresh', icon: <I.IconRefresh />, onSelect: () => void refresh() },
    { label: 'Show hidden files', icon: <I.IconEye />, checked: showHidden, onSelect: () => setShowHidden(!showHidden) },
    ...(phone || bare ? [] : [{ label: expanded ? 'Collapse the file browser' : 'Expand the file browser', icon: expanded ? <I.IconCollapse /> : <I.IconExpand />, keys: keyOf('Ctrl+Shift+E'), onSelect: () => setExpanded(!expanded) }]),
    { label: 'Return to the editor after opening a file', checked: collapseOnOpen, onSelect: () => setCollapse(!collapseOnOpen) },
    ...sortItems(),
    ...viewItems(),
  ];
  /** All of them in one list (the command palette). */
  const moreItems = (from: HTMLElement | null): MenuItem[] => [...fileActionItems(), ...goToItems(from), ...(trashBin ? [{ label: 'Show the Trash', icon: <I.IconDelete />, disabled: busy, onSelect: openTrash }] : []), ...viewMenuItems()];
  /** What the editor's header keeps out of sight: the format actions, find, the language. */
  const editorMoreItems = (from: HTMLElement | null): MenuItem[] => {
    const o = current();
    if (!o || o.note !== null) return [];
    return [
      ...(actions.typeId === o.typeId ? actions.list.map((a, i) => ({ group: i === 0 ? 'Text' : undefined, label: a.label, icon: <I.IconFormat />, disabled: busy, onSelect: () => format(a) })) : []),
      ...(onLoadIntoWorld && isTfFile(o.path) ? [{ label: 'Load into this world', icon: <I.IconLoadWorld />, disabled: busy, onSelect: loadIntoWorld }] : []),
      { group: 'Editor', label: 'Find', icon: <I.IconSearch />, keys: keyOf('Ctrl+F'), onSelect: () => edit('find') },
      { label: 'Go to line', icon: <I.IconGoto />, keys: keyOf('Ctrl+G'), onSelect: () => edit('gotoLine') },
      { label: 'Language\u2026', icon: <I.IconFileText />, onSelect: () => languageMenu(from) },
    ];
  };
  const languageMenu = (from: HTMLElement | null): void => {
    const o = current();
    if (!o) return;
    menuFrom(from, FILE_TYPES.map((t, i) => ({ label: t.name, checked: t.id === o.typeId, separator: i === 0 && false, onSelect: () => chooseType(t.id) })), 'Language');
  };
  /** A menu opened from a button: below it. */
  const menuFrom = (el: HTMLElement | null, items: MenuItem[], label: string): void => {
    const r = el?.getBoundingClientRect();
    ctx.openAt(r ? r.left : 40, r ? r.bottom + 2 : 40, items, label);
  };

  const selectAll = (): void => {
    setMulti(new Set(shownRows.map((e) => e.path)));
    setSelectedState(shownRows[0]?.path ?? '');
  };

  // ---- events

  /**
   * Runs before anything inside the panel sees the key (capture phase), so the editor's own keymap and the
   * webview cannot take the shortcuts first. Go to Folder fires from anywhere except the editor's open search
   * panel (where the same key is find-previous) and the sheet itself; the other folder keys never fire while
   * the user is typing in a field or the editor.
   */
  const onKeyCapture = (e: KeyboardEvent): void => {
    if (question || trashView) return;
    const el = e.target as HTMLElement;
    // the command palette: from anywhere, the editor included
    if ((e.metaKey || e.ctrlKey) && !e.altKey && ((e.key.toLowerCase() === 'k' && !e.shiftKey) || (e.key.toLowerCase() === 'p' && e.shiftKey))) {
      e.preventDefault();
      e.stopPropagation();
      setPalette(true);
      return;
    }
    if (el.closest('.wpf-goto')) return;
    const act = navAction(e.nativeEvent, isMac());
    if (!act) return;
    const editing = !!el.closest('.cm-editor, input, select, textarea, [contenteditable="true"]');
    if (act === 'goto') {
      if (!caps.gotoPath || !caps.gotoShortcut || el.closest('.cm-search')) return;
    } else if (!caps.navKeys || editing || (act === 'help' && !caps.gotoPath)) return;
    e.preventDefault();
    e.stopPropagation();
    if (act === 'goto') setGoing(true);
    else if (act === 'back') stepHistory(-1);
    else if (act === 'forward') stepHistory(1);
    else if (act === 'parent') goUp();
    else if (act === 'home') goHome();
    else setKeysHelp(true);
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    // the app's shortcuts belong to the terminal behind the panel
    e.stopPropagation();
    if (question) return;
    wb?.onKeyDown?.(e);
    if (e.defaultPrevented) return;
    const typing = !!(e.target as HTMLElement).closest('.cm-editor, input, select, textarea');
    if (caps.gotoPath && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      setTyping(caps.gotoPath.display(cwdRef.current));
    } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'e') {
      e.preventDefault();
      setExpanded(!expandedRef.current);
    } else if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      newEntry(e.shiftKey);
    } else if (!typing && e.key === 'F2' && sel) {
      e.preventDefault();
      rename();
    } else if (!typing && e.key === 'Delete' && multi.size) {
      e.preventDefault();
      remove();
    } else if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      const o = current();
      if (o && unsavedTab(o)) void run(async () => void (await save()));
    } else if (e.key === 'Escape' && !e.defaultPrevented && !(e.target as HTMLElement).closest('.cm-editor, input, select')) {
      e.preventDefault();
      close();
    }
  };

  const hasFiles = (e: DragEvent): boolean => Array.from(e.dataTransfer.types).includes('Files');

  const onDragOver = (e: DragEvent): void => {
    if (!transfer || !hasFiles(e)) return;
    // without this the browser opens the dropped file in place of the app
    e.preventDefault();
    e.stopPropagation();
    setDropping(true);
  };

  const onDrop = (e: DragEvent): void => {
    if (!transfer || !hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    setDropping(false);
    if (question || running.current) return;
    // into the folder being looked at
    const into = cwd;
    const gathered = fromDrop(e.dataTransfer);
    // a folder from the computer is planned and confirmed like an imported one
    void run(async () => {
      const got = await gathered;
      await (got.files.some((f) => f.path.includes('/')) ? receiveFolder(got, into) : receive(got, into));
    });
  };

  const needle = query.trim().toLowerCase();
  const shownRows = sortEntries(
    entries.filter((e) => (showHidden || !hiddenEntry(e)) && (!needle || e.name.toLowerCase().includes(needle))),
    sort,
    isPrivate,
  );
  const rows = shownRows;
  const mode: ListMode = wide ? view : 'narrow';

  /** Click, Ctrl/Cmd-click and Shift-click. In the narrow pane a plain click on a file opens it. */
  const pick = (e: FileEntry, mod: { ctrl: boolean; shift: boolean } = { ctrl: false, shift: false }): void => {
    if (mod.shift && anchor.current) {
      const a = rows.findIndex((r) => r.path === anchor.current);
      const b = rows.findIndex((r) => r.path === e.path);
      if (a >= 0 && b >= 0) {
        setMulti(new Set(rows.slice(Math.min(a, b), Math.max(a, b) + 1).map((r) => r.path)));
        setSelectedState(e.path);
        return;
      }
    }
    if (mod.ctrl) {
      const next = new Set(multi);
      if (!next.delete(e.path)) next.add(e.path);
      setMulti(next);
      setSelectedState(next.has(e.path) ? e.path : [...next].pop() ?? '');
      anchor.current = e.path;
      return;
    }
    if (!(expanded && !phone) && !e.dir) return openFile(e.path);
    setSelected(e.path);
  };

  const onListKey = (e: KeyboardEvent): void => {
    if ((e.target as HTMLElement).closest('input')) return;
    const at = rows.findIndex((r) => r.path === (e.target as HTMLElement).closest('[data-path]')?.getAttribute('data-path'));
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      selectAll();
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey && at >= 0) {
      const next = rows[Math.min(rows.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))];
      e.preventDefault();
      if (e.shiftKey) pick(next, { ctrl: false, shift: true });
      else if (!e.ctrlKey && !e.metaKey) setSelected(next.path);
      [...(root.current?.querySelectorAll<HTMLElement>('[data-path]') ?? [])].find((n) => n.getAttribute('data-path') === next.path)?.focus();
    } else if (e.key === 'Backspace' || (e.altKey && e.key === 'ArrowUp')) {
      e.preventDefault();
      goUp();
    } else if (e.key === 'Enter' && sel && at >= 0 && rows[at].path === sel.path) {
      e.preventDefault();
      enter(sel);
    }
  };

  const dragging = useRef<string[]>([]);
  const onDragStartRow = (e: FileEntry, ev: DragEvent): void => {
    dragging.current = withoutDevice(multi.has(e.path) ? [...multi] : [e.path]).ok;
    if (!dragging.current.length) return void ev.preventDefault(); // a locked file is never dragged
    caps.dragOutToSystem?.(dragging.current, ev.nativeEvent);
    ev.dataTransfer?.setData?.('text/plain', dragging.current.join('\n'));
    if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
  };
  const dropInto = (dir: string): void => {
    const paths = dragging.current;
    dragging.current = [];
    if (paths.length && !question) moveInto(paths, dir);
  };

  const crumbs = [''].concat(cwd ? cwd.split('/').map((_, i, a) => a.slice(0, i + 1).join('/')) : []);

  // the identity file alone is selected: nothing that reads or changes it
  const lockedSel = !!sel && multi.size < 2 && (!!sel.private || lockedPath(sel.path));
  const animate = !reducedMotion();
  const HINT_KEY = 'wpf-hint-v1';
  const [hintOff, setHintOff] = useState(() => {
    try {
      return window.localStorage.getItem(HINT_KEY) === '1';
    } catch {
      return false;
    }
  });
  const dismissHint = (): void => {
    setHintOff(true);
    try {
      window.localStorage.setItem(HINT_KEY, '1');
    } catch {
      /* the tip may come back next time */
    }
  };
  const [openResults, setOpenResults] = useState(0);
  const resultsName = wb ? 'Workbench' : 'Results';
  const hint =
    open && open.note === null && !hintOff && !chooser && layout === 'desktop' ? (
      <Hint id="first-use" onDismiss={dismissHint} action={wb ? { label: `Open ${resultsName}`, run: () => setOpenResults((n) => n + 1) } : undefined}>
        {wb
          ? `Project file. The ${resultsName} (bottom right) shows its build and problems.`
          : 'Edit here and press Save (or Ctrl+S). Format, Find and the language are in the ⋯ menu. Pick another file from the list on the left.'}
      </Hint>
    ) : null;
  const [palette, setPalette] = useState(false);
  /** Every action in one list: the menus' items (what is disabled is left out), the editor's, and the workbench's. */
  const paletteCommands = (): PaletteCommand[] => {
    const fromMenu = (items: MenuItem[], group: string): PaletteCommand[] =>
      items
        .filter((m) => m.onSelect && !m.disabled)
        .map((m, i) => ({ id: `${group}-${i}-${m.label}`, label: m.label, group, keys: m.keys, run: () => m.onSelect?.() }));
    const own: PaletteCommand[] = [
      ...(readOnly ? [] : [{ id: 'new-file', label: 'New file', group: 'Files', keys: 'Alt+N', run: () => newEntry(false) }]),
      ...(open && !open.locked && !readOnly && dirty ? [{ id: 'save', label: 'Save', group: 'Editor', keys: keyOf('Ctrl+S'), run: () => void run(async () => void (await save())) }] : []),
      ...fromMenu(moreItems(null), 'Files'),
      ...fromMenu(editorMoreItems(null), 'Editor'),
    ];
    return [...(wb?.commands ?? []).map((c, i) => ({ id: `wb-${i}`, label: c.label, group: resultsName, keys: c.keys, run: c.run })), ...own];
  };
  const editorStatus = open ? (
    <EditorStatus
      feed={subscribeCursor}
      initial={cursors.current[open.path]}
      path={open.path}
      language={open.note === null ? (FILE_TYPES.find((t) => t.id === open.typeId)?.name ?? 'Plain text') : null}
      onLanguage={(el) => languageMenu(el)}
      eol={open.eol}
      readOnly={readOnly}
      unsaved={dirty}
    />
  ) : null;

  const trashPane = trashView && (
    <section className="wpf-side" aria-label="Trash">
      <TrashView
        items={trashView.items}
        taken={trashView.taken}
        busy={busy}
        crumb={crumbText}
        onRestore={restoreItem}
        onPurge={purgeItem}
        onEmpty={emptyTrash}
        onBack={() => setTrashView(null)}
      />
    </section>
  );

  const pane = (
    <section className="wpf-side" aria-label={`${rootLabel} folder`} {...ctx.target(panelItems, 'File browser')}>
      <div className="wpf-pathrow">
        <div className="wpf-navgroup" role="group" aria-label="Go back, forward or up">
          {caps.navKeys && (
            <>
              <IconButton icon={<I.IconBack size={16} />} label="Back" text="Back" keys={keyOf('Ctrl+[')} disabled={!history.current?.canBack} onClick={() => stepHistory(-1)} />
              <IconButton icon={<IconForward size={16} />} label="Forward" text="Forward" keys={keyOf('Ctrl+]')} disabled={!history.current?.canForward} onClick={() => stepHistory(1)} />
            </>
          )}
          <IconButton icon={<I.IconUp size={16} />} label="Up one folder" text="Up" keys="Alt+↑" disabled={!cwd && !caps.above} onClick={goUp} />
        </div>
        {typing !== null && caps.gotoPath ? (
          <form
            className="wpf-path wpf-typed"
            onSubmit={(e) => {
              e.preventDefault();
              goToTyped(typing);
            }}
          >
            <input
              ref={pathBox}
              type="text"
              aria-label="Go to folder"
              value={typing}
              // eslint-disable-next-line jsx-a11y/no-autofocus -- the dialog opens with focus on its safe or primary control on purpose; the dialog restores focus when it closes
              autoFocus
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              onChange={(e) => setTyping(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  setTyping(null);
                }
              }}
            />
          </form>
        ) : (
        <nav className="wpf-path" aria-label="Current folder" ref={(el) => void (el && (el.scrollLeft = el.scrollWidth))} title={crumbText(cwd)}>
          {crumbs.map((dir, i) => (
            <span key={dir} className="wpf-crumb">
              {i > 0 && <span className="wpf-sep" aria-hidden="true">/</span>}
              <Tooltip text={i === 0 ? rootLabel : crumbText(dir)}>
                <button
                  type="button"
                  aria-current={i === crumbs.length - 1 ? 'location' : undefined}
                  aria-label={i === 0 ? (caps.copyPath ? `${rootLabel}: ${caps.copyPath([''])}` : rootLabel) : undefined}
                  onClick={() => goTo(dir)}
                  onDragOver={(e) => {
                    if (!dragging.current.length) return;
                    e.preventDefault();
                    e.currentTarget.classList.add('drop');
                  }}
                  onDragLeave={(e) => e.currentTarget.classList.remove('drop')}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    e.currentTarget.classList.remove('drop');
                    dropInto(dir);
                  }}
                  {...ctx.target(() => crumbItems(dir), 'Folder')}
                >
                  {i === 0 && <I.IconHome size={16} />}
                  <span>{i === 0 ? rootLabel : shown(baseName(dir))}</span>
                </button>
              </Tooltip>
            </span>
          ))}
        </nav>
        )}
        {phone && (
          <IconButton icon={<I.IconSearch size={16} />} label="Search file names" aria-pressed={searchOpen || query !== ''} onClick={() => setSearchOpen(!(searchOpen || query !== ''))} />
        )}
        {phone && tabs.length > 0 && <IconButton icon={<I.IconBack size={16} />} label="Back to editor" onClick={() => setShowEditor((n) => n + 1)} />}
      </div>
      {isPrivate(cwd) && (
        <p className="wpf-private" role="note">
          This is your settings and installed packages. Changing it can break them, so export a backup first.
        </p>
      )}
      <div className="wpf-searchrow">
        <I.IconSearch size={16} style={phone && !searchOpen && query === '' ? { display: 'none' } : undefined} />
        <input
          hidden={phone && !searchOpen && query === ''}
          type="search"
          ref={searchBox}
          className="wpf-search"
          aria-label="Search file names"
          placeholder="Search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
      </div>
      <div className="wpf-icons" role="toolbar" aria-label="File list toolbar">
        <IconButton caret icon={<I.IconHome size={16} />} label="Places" tip="Places: Home, usual folders, drives, bookmarks, recent folders, the Trash" onClick={(e) => placesMenu(e.currentTarget)} />
        {!readOnly && (
          <IconButton className="wpf-new" icon={<I.IconNewFile size={16} />} label="New file" text="New" keys="Alt+N" tip={`New file in ${crumbText(cwd)}`} disabled={busy} onClick={() => newEntry(false)} />
        )}
        <IconButton caret icon={<I.IconOpen size={16} />} label="File actions" tip="File actions: open, rename, download, move to the trash, new folder, upload, import and export" onClick={(e) => menuFrom(e.currentTarget, fileActionItems(), 'File actions')} />
        <IconButton caret icon={<I.IconGoto size={16} />} label="Go to" tip="Go to a folder by name or path, home, bookmarks, shortcuts" onClick={(e) => menuFrom(e.currentTarget, goToItems(e.currentTarget), 'Go to')} />
        <IconButton caret icon={<I.IconViewList size={16} />} label="View" tip="View: refresh, hidden files, sort, list or icons" onClick={(e) => menuFrom(e.currentTarget, viewMenuItems(), 'View')} />
        {wide && (
          <IconButton
            icon={view === 'grid' ? <I.IconViewList size={16} /> : <I.IconViewGrid size={16} />}
            label={view === 'grid' ? 'List view' : 'Icon view'}
            aria-pressed={undefined}
            onClick={() => setView(view === 'grid' ? 'details' : 'grid')}
          />
        )}
        {!phone && !bare && (
          <IconButton
            icon={expanded ? <I.IconCollapse size={16} /> : <I.IconExpand size={16} />}
            label={expanded ? 'Collapse the file browser' : 'Expand the file browser'}
            text={expanded ? 'Collapse' : 'Expand'}
            keys={keyOf('Ctrl+Shift+E')}
            aria-pressed={expanded}
            onClick={() => setExpanded(!expanded)}
          />
        )}
      </div>
      <FileList
        mark={caps.marks?.of}
        onUp={(cwd || caps.above) && !needle ? goUp : undefined}
        rows={rows}
        mode={mode}
        selection={multi}
        primary={selected}
        label={`Files in ${crumbText(cwd)}`}
        sort={sort}
        empty={needle ? 'No match.' : 'This folder is empty.'}
        isApp={isPrivate}
        onSort={(key) => setSort({ key, desc: sort.key === key ? !sort.desc : false })}
        onPick={pick}
        onOpen={enter}
        onClear={() => setSelected('')}
        onKeyDown={(e) => {
          onListKey(e);
          if (!e.defaultPrevented && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) {
            e.preventDefault();
            const el = (e.target as HTMLElement).getBoundingClientRect();
            const ent = rows.find((r) => r.path === (e.target as HTMLElement).getAttribute?.('data-path'));
            ctx.openAt(el.left + 16, el.bottom - 4, ent ? rowItems(ent) : spaceItems());
          }
        }}
        onDragStartRow={onDragStartRow}
        onDropOn={(dir) => dropInto(dir.path)}
        rowMenu={(e) => ctx.target(() => rowItems(e), shown(e.name))}
        spaceMenu={ctx.target(spaceItems, 'Folder')}
      />
      {expanded && !phone ? (
        <p className="wpf-statusline" role="status">
          {plural(rows.length, 'item')}
          {multi.size > 0 ? `, ${multi.size} selected` : ''}
          {multi.size > 0 ? `, ${sizeText(rows.filter((r) => multi.has(r.path)).reduce((n, r) => n + r.size, 0))}` : ''}
        </p>
      ) : (
        <p className="wpf-where">
          New files go into <strong>{crumbText(cwd)}</strong>.{transfer ? ' Drop files or folders here.' : ''} Double-click a folder to open it.
        </p>
      )}
    </section>
  );

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- key handling for a composite widget (dialog, region, toolbar, splitter); focus stays on its children and this only implements the pattern keys
    <div
      className={`wpf wpf-l-${layout}${short ? ' wpf-short' : ''}${dropping ? ' wpf-dropping' : ''}${expanded && !phone ? ' wpf-expanded' : ''}${bare ? ' wpf-bare' : ''}${animate ? ' wpf-anim' : ''}${windowed ? (full ? ' wpf-hosted' : ' wpf-hosted wpf-windowed') : ''}`}
      ref={root}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onKeyDown={onKeyDown}
      onKeyDownCapture={onKeyCapture}
      // anywhere else in the panel the browser's own menu gives way to the panel's (text fields keep theirs)
      onContextMenu={(e) => {
        if (e.defaultPrevented || (e.target as HTMLElement).closest('input, textarea, select')) return;
        e.preventDefault();
        ctx.openAt(e.clientX, e.clientY, panelItems(), title);
      }}
      // the window's own drop target (upload to the game) must not see drags over the panel: it would show
      // its overlay and, the drop being taken here, never take it down again
      onDragEnter={(e) => e.stopPropagation()}
      onDragOver={onDragOver}
      onDragLeave={(e) => {
        e.stopPropagation();
        if (!root.current?.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={onDrop}
    >
      <div className="wpf-card" ref={card} style={full ? undefined : frame.style}>
        {chooser && (
          <div className="wpf-pick" role="status">
            <span>{chooser.title}</span>
            <button type="button" onClick={() => sel && !sel.dir && enter(sel)} disabled={!sel || sel.dir}>
              Choose
            </button>
            <button type="button" onClick={chooser.cancel}>
              Cancel
            </button>
          </div>
        )}
        <div className="wpf-head" {...(full ? {} : frame.head)}>
          <div className="wpf-heading">
            <h2>{title}</h2>
            {blurb && <p title={blurb}>{blurb}</p>}
          </div>
          <IconButton icon={<I.IconClose />} label="Close" keys="Esc" onClick={close} disabled={busy} />
        </div>

        <div className="wpf-main">
          <AdaptiveWorkbench
            expanded={expanded && !phone}
            bare={bare}
            animate={animate}
            box={box}
            toolbar={wb?.toolbar}
            editorStatus={editorStatus}
            statusBar={wb?.status}
            resultsLabel={resultsName}
            openResults={openResults + (wb?.openResults ?? 0)}
            closeResults={wb?.closeResults ?? 0}
            output={wb ? wb.output : undefined}
            resultsDock={wb ? 'bottom' : 'right'}
            toggleOutput={wb?.toggleOutput}
            files={
              <ProjectSidebar
                project={project}
                projectPane={wb?.sidebar}
                current={openPath}
                onOpen={openAt}
                actions={missing}
                unsaved={unsavedPaths}
                folderTree={trashView ? trashPane : pane}
              />
            }
            editor={
                <section
                  className="wpf-edit"
                  aria-label="Editor"
                  {...(tabs.length > 0 && activeId !== null ? { id: `${uid}-editor`, role: 'tabpanel', 'aria-labelledby': `${uid}-tab-${activeId}` } : {})}
                >
                  {tabs.length > 0 && (
                    <div className="wpf-tabrow">
                    {/* eslint-disable-next-line jsx-a11y/interactive-supports-focus -- the tabs inside carry the focus (roving tabindex); this container only moves it with the arrow keys */}
                    <div
                      className="wpf-tabs"
                      role="tablist"
                      aria-label="Open files"
                      {...ctx.target(tabStripItems, 'Tabs')}
                      onKeyDown={(e) => {
                        // roving focus: Left and Right (Up and Down), Home and End move between the tabs; Enter or Space opens one
                        const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
                        if (!keys.includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
                        const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]:not(:disabled)')];
                        const at = all.indexOf(document.activeElement as HTMLElement);
                        if (at < 0) return;
                        e.preventDefault();
                        const to = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (at + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + all.length) % all.length;
                        all[to]?.focus();
                      }}
                    >
                      {tabs.map((t) => (
                        <span key={t.id} className={`wpf-tab${t.id === activeId ? ' selected' : ''}`} {...ctx.target(() => tabItems(t), shown(baseName(t.path)))}>
                          <Tooltip text={shown(t.path)}>
                            <button
                              type="button"
                              role="tab"
                              id={`${uid}-tab-${t.id}`}
                              aria-selected={t.id === activeId}
                              aria-controls={t.id === activeId ? `${uid}-editor` : undefined}
                              tabIndex={t.id === activeId || (activeId === null && t === tabs[0]) ? 0 : -1}
                              disabled={busy}
                              onClick={() => openFile(t.path)}
                            >
                              <I.FileIcon name={baseName(t.path)} dir={false} size={15} />
                              <span className="wpf-name">{shown(baseName(t.path))}</span>
                              {unsavedTab(t) && <span role="img" className="wpf-dot" aria-label="unsaved changes"> *</span>}
                            </button>
                          </Tooltip>
                          <Tooltip text="Close tab">
                            <button
                              type="button"
                              className="wpf-shut"
                              aria-label={`Close ${shown(t.path)}`}
                              // a pointer shortcut kept out of the tab list: the tab's menu (Menu key or Shift+F10) has Close
                              aria-hidden="true"
                              tabIndex={-1}
                              disabled={busy}
                              onClick={() => closeTab(t.id)}
                            >
                              <I.IconClose size={14} />
                            </button>
                          </Tooltip>
                        </span>
                      ))}
                    </div>
                    {open && (
                      <div className="wpf-eact" role="toolbar" aria-label="Editor actions">
                        {!open.locked && !readOnly && (
                          <IconButton
                            icon={<I.IconSave size={16} />}
                            label="Save"
                            keys={keyOf('Ctrl+S')}
                            className="primary wpf-showlbl"
                            disabled={busy || !dirty}
                            onClick={() => void run(async () => void (await save()))}
                          />
                        )}
                        {open.note === null && (
                          <IconButton
                            icon={<I.IconMore size={16} />}
                            label="Editor actions"
                            tip="Expand, collapse, format, find, language"
                            aria-haspopup="menu"
                            onClick={(e) => menuFrom(e.currentTarget, editorMoreItems(e.currentTarget), 'Editor actions')}
                          />
                        )}
                      </div>
                    )}
                    </div>
                  )}
                  {open?.diskBytes !== undefined && (
                    <div className="wpf-changed" role="alert">
                      <span>{open.diskBytes === 'gone' ? `${shown(open.path)} is no longer on disk. Your edits are kept.` : `${shown(open.path)} changed on disk while you were away.`}</span>
                      {open.diskBytes !== 'gone' && (
                        <button
                          type="button"
                          onClick={() =>
                            void run(async () => {
                              const fresh = await readTab(open.path);
                              patch(open.id, { bytes: fresh.bytes, text: fresh.text, saved: fresh.saved, eol: fresh.eol, note: fresh.note, diskBytes: undefined });
                            })
                          }
                        >
                          Reload from disk
                        </button>
                      )}
                      <button type="button" onClick={() => patch(open.id, { bytes: open.diskBytes === 'gone' ? new Uint8Array() : open.diskBytes, diskBytes: undefined })}>
                        Keep my edits
                      </button>
                    </div>
                  )}
                  {hint}
                  {tabs.some((t) => t.note === null) && (
                    // stays while another kind of tab is shown, so that no editor state is lost
                    <div className="wpf-area" hidden={!open || open.note !== null} {...ctx.target(editorItems, 'Editor')}>
                      <CodeTabs
                        tabs={tabs}
                        open={open}
                        onChange={(id, text) => patch(id, { text })}
                        offLines={wb ? wb.offLines : (open && model?.offLines[open.path]) || undefined}
                        findings={mergeFindings(wb?.findings, open && findings.id === open.id ? findings.list : undefined)}
                        hooks={wb?.editor}
                        syntaxKey={wb?.syntaxKey}
                        onCursor={onCursor}
                        stateKey={stateKey}
                        goto={goto}
                        insert={insert}
                        command={command}
                        onMessage={(text) => setStatus({ text, error: true })}
                      />
                    </div>
                  )}
                  {open ? (
                    open.locked ? (
                      <div className="wpf-locked" role="note" aria-label="Locked file">
                        <I.IconFileLocked size={32} />
                        <h3>Locked</h3>
                        <p>{open.note}</p>
                      </div>
                    ) : (
                      open.note !== null && <p className="wpf-note">{open.note}</p>
                    )
                  ) : (
                    <div className="wpf-empty-state">
                      <I.IconFileText size={36} />
                      <p className="wpf-note">Choose a file on the left to edit it.</p>
                      <p className="wpf-note">Double-click a folder to go inside. Drop files anywhere to add them.</p>
                    </div>
                  )}
                </section>
            }
            results={
              wb ? (
                <div role="group" className="wpf-ctxfill" aria-label="Project">{wb.results}</div>
              ) : workspace && workspace.cwd === cwd && !showResults ? (
                <div role="group" className="wpf-ctxfill" aria-label="Project">
                  {(() => {
                    const Panel = filesExtensions().workspace!.Panel;
                    return (
                      <Panel
                        backend={backend}
                        info={workspace.info}
                        cwd={cwd}
                        openPath={openPath}
                        readOnly={readOnly}
                        onOpen={openAt}
                        onFilesChanged={() => {
                          void refreshRef.current?.();
                          void recheckTabsRef.current?.();
                          setWorkspaceTick((n) => n + 1);
                        }}
                        unsavedText={(p) => {
                          const t = tabAt(p);
                          return t && unsavedTab(t) ? t.text : undefined;
                        }}
                      />
                    );
                  })()}
                </div>
              ) : showResults ? (
                <div className="wpf-ctxfill" {...ctx.target(panelItems, 'Project')}>
                  <ResultsPane
                    project={project}
                    onJump={(l) => openAt(l.file, l.line)}
                    upload={upload}
                    unsaved={projectUnsaved}
                  />
                </div>
              ) : null
            }
            // the status bar's toggle is the one way to the project pane; a strip beside the editor only repeats it
            resultsStrip={(show) => (wb || (workspace && workspace.cwd === cwd && !showResults) ? null : <ResultsStrip project={project} onOpen={show} />)}
            onInsert={(text) => setInsert({ text, n: ++requests.current })}
            showEditor={showEditor}
            noFile={!open}
          />
        </div>

        <p className={`wpf-status${status.error ? ' error' : ''}`} role={status.error ? 'alert' : 'status'}>
          {status.text}
        </p>
        {progress && (
          <p className="wpf-progress" role="status">
            Writing {Math.min(progress.done + 1, progress.total)} of {progress.total}...
            <button type="button" onClick={() => (cancelled.current = true)}>
              Cancel
            </button>
          </p>
        )}
        {footer && <div className="wpf-footer">{footer}</div>}
        {!full && frame.grip}
      </div>

      {writeTransfer && (<>
      <input
        ref={uploadInput}
        type="file"
        multiple
        hidden
        data-testid="wpf-upload"
        onChange={(e) => {
          // the list is emptied with the input's value: copy it first
          const got = fromList(e.target.files ?? []);
          e.target.value = '';
          if (got.files.length || got.skipped.length) void run(() => receive(got, cwd));
        }}
      />
      <input
        ref={folderInput}
        type="file"
        multiple
        hidden
        data-testid="wpf-folder"
        {...{ webkitdirectory: '' }}
        onChange={(e) => {
          const got = fromFolderList(Array.from(e.target.files ?? []));
          const into = cwd;
          e.target.value = '';
          if (got.files.length) void run(() => receiveFolder(got, into));
        }}
      />
      <input
        ref={importInput}
        type="file"
        accept=".zip,application/zip"
        hidden
        data-testid="wpf-import"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) importZip(file);
        }}
      />
      </>)}
      {question && <Ask key={question.n} q={question.q} answer={question.done} />}
      {going && caps.gotoPath && (
        <GotoFolder
          backend={backend}
          gotoPath={caps.gotoPath}
          quickGoto={caps.quickGoto}
          cwd={cwd}
          shortcut={caps.gotoShortcut}
          ci={isMac() || /Win/.test(navigator.platform)}
          onGo={wentToTarget}
          onCancel={() => setGoing(false)}
        />
      )}
      {keysHelp && <ShortcutsHelp mac={isMac()} goto={caps.gotoShortcut} onClose={() => setKeysHelp(false)} />}
      {palette && <CommandPalette commands={paletteCommands()} onClose={() => setPalette(false)} />}
      {ctx.element}
    </div>
  );
}
