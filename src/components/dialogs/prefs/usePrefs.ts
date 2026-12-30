// SPDX-License-Identifier: GPL-3.0-or-later

// What the Preferences window does, apart from how it looks: the rows (buildTabs) with their saving, the scope,
// Undo, and what a row needs fetched first. SettingsDialog draws it; a host with its own settings screen (the
// phone app) reads the same rows.
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useSpeech } from '../../../state/speech';
import { useSessions, useSettings, useUi, setBufferCap } from '../../../state/stores';
import type { DialogId } from '../../../state/stores';
import { seedHistory } from '../../../state/history';
import type { ScriptFolders, Settings, WorldConfig } from '../../../api/types';
import { parseThemeJson, setThemes, useThemeVersion } from '../../../themes';
import { LIMITS, parseLimit } from '../../../lib/scriptLimits';
import type { LimitName } from '../../../lib/scriptLimits';
import { worldOf } from '../../../lib/worldof';
import type { TabDef } from './model';
import { buildTabs, withLimit } from './tabs';
import type { PrefsCtx, Scope } from './tabs';
import { applyWebProfile } from './webProfile';
import { applyHiddenFeatures } from './features';

/** How long Undo stays offered after a change. */
const UNDO_MS = 10_000;

interface UndoRecord {
  /** what changed, to merge a burst of edits of one field into one undo */
  key: string;
  run(): void;
}

export interface PrefsWindow {
  /** go to another row: "security/game-code" */
  goTo(link: string): void;
  /** a row asks for another window; by default it is opened */
  openDialog?(d: DialogId): void;
}

export function usePrefs(ui: PrefsWindow) {
  const engine = useUi((s) => s.engine);
  const settings = useSettings((s) => s.settings);
  const worlds = useUi((s) => s.worlds);
  const fg = useSessions((s) => s.fg);
  const fgWorldId = useSessions((s) => (s.fg ? worldOf(s.sessions[s.fg]) || undefined : undefined));
  const fgWorld = worlds.find((w) => w.id === fgWorldId) ?? null;
  const [scope, setScope] = useState<Scope>('global');
  const [err, setErr] = useState('');
  const [limitErr, setLimitErr] = useState<Partial<Record<LimitName, string>>>({});
  const [undo, setUndo] = useState<UndoRecord | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useThemeVersion((s) => s.version); // re-render when the themes folder changes
  const [themesDir, setThemesDir] = useState('');
  const [stored, setStored] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [folders, setFolders] = useState<ScriptFolders | null>(null);
  const speech = useSpeech((x) => x.info);
  const world = scope === 'world' ? fgWorld : null;
  const effScope: Scope = world ? 'world' : 'global';

  useEffect(() => {
    if (!engine) return;
    void engine
      .scriptFolders()
      .then(setFolders)
      .catch(() => undefined);
    void engine
      .themesDir()
      .then(setThemesDir)
      .catch(() => undefined);
    // a file may have been dropped in since the last look
    void engine
      .listThemes()
      .then(setThemes)
      .catch(() => undefined);
  }, [engine]);

  // how many commands the foreground world has stored (refreshed when the size setting changes)
  useEffect(() => {
    if (!engine || !fg) {
      setStored(null);
      return;
    }
    let live = true;
    void engine
      .history(fg, '', { limit: 1 })
      .then((p) => live && setStored(p.total))
      .catch(() => live && setStored(null));
    return () => {
      live = false;
    };
  }, [engine, fg, settings.historyMax]);

  useEffect(() => () => void (undoTimer.current && clearTimeout(undoTimer.current)), []);

  const remember = (key: string, run: () => void): void => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    // a burst of edits of one field (typing a font name) undoes as one change
    setUndo((cur) => (cur && cur.key === key ? cur : { key, run }));
    undoTimer.current = setTimeout(() => setUndo(null), UNDO_MS);
  };
  const runUndo = (): void => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    const u = undo;
    setUndo(null);
    u?.run();
  };

  // ---- saving: settings apply at once and persist through the engine
  const apply = (next: Settings): void => {
    useSettings.getState().set(next);
    if (next.scrollbackLines) setBufferCap(next.scrollbackLines);
    void engine?.saveSettings(next).catch((e: unknown) => setErr(String(e)));
  };
  const update = (patch: Partial<Settings>): void => {
    const prev = useSettings.getState().settings;
    apply({ ...prev, ...patch });
    setErr('');
    remember(`s:${Object.keys(patch).sort().join(',')}`, () => apply(prev));
  };

  const storeWorld = (next: WorldConfig): Promise<WorldConfig | void> =>
    engine
      ? engine.saveWorld(next).then((saved) => {
          const ui = useUi.getState();
          ui.setWorlds(ui.worlds.map((x) => (x.id === saved.id ? saved : x)));
          return saved;
        })
      : Promise.resolve();
  const updateWorld = (patch: Partial<WorldConfig>): void => {
    const prev = useUi.getState().worlds.find((x) => x.id === world?.id);
    if (!prev) return;
    setErr('');
    void storeWorld({ ...prev, ...patch })
      .then(() =>
        remember(`w:${prev.id}:${Object.keys(patch).sort().join(',')}`, () => void storeWorld(prev)),
      )
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  };

  /** One script limit: checked here for its form, then saved (globally or on the world); Go validates the rest. */
  const saveLimit = (name: LimitName, text: string): void => {
    const def = LIMITS.find((d) => d.name === name);
    if (!def) return;
    const r = parseLimit(def, text);
    const fail = (msg: string): void => setLimitErr((cur) => ({ ...cur, [name]: msg }));
    const ok = (): void =>
      setLimitErr((cur) => {
        const { [name]: _gone, ...rest } = cur;
        return rest;
      });
    if (r.error) return fail(r.error);
    const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));
    if (world) {
      const prev = useUi.getState().worlds.find((x) => x.id === world.id) ?? world;
      const lim = withLimit(prev.scriptLimits, name, r.value);
      void storeWorld({ ...prev, scriptLimits: Object.keys(lim).length ? lim : undefined })
        .then(() => {
          ok();
          remember(`w:${prev.id}:limit:${name}`, () => void storeWorld(prev));
        })
        .catch((e: unknown) => fail(why(e)));
      return;
    }
    const prev = useSettings.getState().settings;
    const next = { ...prev, scriptLimits: withLimit(prev.scriptLimits, name, r.value) };
    if (!engine) return;
    void engine
      .saveSettings(next)
      .then(() => {
        useSettings.getState().set(next);
        ok();
        remember(`s:limit:${name}`, () => apply(prev));
      })
      .catch((e: unknown) => fail(why(e)));
  };

  // ---- folders and files
  const openFolder = (path: string): void => {
    void engine?.openFolder(path).catch((e: unknown) => setErr(String(e)));
  };
  const changeThemesDir = (dir: string): void => {
    const next = { ...useSettings.getState().settings, themesDir: dir };
    useSettings.getState().set(next);
    void engine
      ?.saveSettings(next)
      .then(() => engine.themesDir())
      .then(setThemesDir)
      .catch((e: unknown) => setErr(String(e)));
  };
  const browseThemes = (): void => {
    void engine
      ?.pickFolder('Choose the themes folder', settings.themesDir || themesDir)
      .then((p) => p && changeThemesDir(p))
      .catch((e: unknown) => setErr(String(e)));
  };
  const browseScripts = (): void => {
    void engine
      ?.pickFolder('Choose the scripts folder', settings.scriptsDir ?? '')
      .then((p) => p && update({ scriptsDir: p }))
      .catch((e: unknown) => setErr(String(e)));
  };
  const importTheme = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const t = parseThemeJson(await f.text());
      if (!engine) throw new Error('not connected to the engine');
      await engine.saveTheme(t.id, JSON.stringify(JSON.parse(await f.text()), null, 2));
      setThemes(await engine.listThemes());
      update({ theme: t.id });
      setErr('');
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    }
    e.target.value = '';
  };
  const clearHistory = (): void => {
    if (!engine || !fg) return;
    void engine
      .clearHistory(fg)
      .then(() => {
        setStored(0);
        setConfirmClear(false);
        void seedHistory(engine, fg);
      })
      .catch((e: unknown) => setErr(String(e)));
  };

  const ctx: PrefsCtx = {
    engine,
    settings,
    scope: effScope,
    world,
    update,
    updateWorld,
    setErr,
    openFolder,
    openDialog: ui.openDialog ?? ((d) => useUi.getState().openDialog(d)),
    goTo: ui.goTo,
    themesDir,
    changeThemesDir,
    browseThemes,
    importTheme: (e) => void importTheme(e),
    exportTheme: (id) => {
      void engine?.exportTheme?.(id).catch((e: unknown) => setErr(String(e)));
    },
    folders,
    browseScripts,
    history: { fg, stored, confirm: confirmClear, setConfirm: setConfirmClear, clear: clearHistory },
    speech,
    limitErr,
    saveLimit,
  };
  const tabs: TabDef[] = applyWebProfile(applyHiddenFeatures(buildTabs(ctx)));
  return { tabs, scope: effScope, setScope, fgWorld, world, err, canUndo: !!undo, runUndo };
}
