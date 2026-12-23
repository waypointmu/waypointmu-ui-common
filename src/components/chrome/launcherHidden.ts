// The launcher items the player hid ("Hide this item"). The engine keeps the list with the client settings
// (Engine.launcherHidden / setLauncherHidden, the "launcher-hidden" event) so every window, the Package
// Manager and the native menus agree. A host whose engine has no such setting keeps it in local storage.
import { useCallback, useEffect, useState } from 'react';
import type { MenuSection, MenuSectionItem } from '../../api/types';
import { useUi } from '../../state/stores';

/** Where the list lived before the engine kept it; read once and moved into the engine. */
export const LEGACY_HIDDEN_KEY = 'wpmu.launcher.hidden';

/** The id of one launcher item: "<package>/<section>/<item>" (a manifest item's section is "manifest"). */
export const launcherItemKey = (s: Pick<MenuSection, 'package' | 'id'>, it: Pick<MenuSectionItem, 'id'>): string => `${s.package}/${s.id}/${it.id}`;

function readStored(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(LEGACY_HIDDEN_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeStored(ids: string[]): void {
  try {
    if (ids.length > 0) localStorage.setItem(LEGACY_HIDDEN_KEY, JSON.stringify(ids));
    else localStorage.removeItem(LEGACY_HIDDEN_KEY);
  } catch {
    /* storage refused: hidden until the window closes */
  }
}

/** The hidden ids, and how to hide or show one. */
export function useLauncherHidden(): { hidden: string[]; hide(id: string): void; unhide(id: string): void } {
  const engine = useUi((s) => s.engine);
  const native = !!engine?.launcherHidden && !!engine.setLauncherHidden;
  const [hidden, setHidden] = useState<string[]>(() => (native ? [] : readStored()));

  useEffect(() => {
    if (!engine) return undefined;
    if (!engine.launcherHidden || !engine.setLauncherHidden) {
      setHidden(readStored());
      return undefined;
    }
    let live = true;
    const off = engine.on('launcher-hidden', (l) => live && setHidden(l ?? []));
    void (async () => {
      let cur = await engine.launcherHidden!();
      const legacy = readStored();
      if (legacy.length > 0) {
        // the old browser-side list: move it into the engine once, then forget it
        cur = [...new Set([...cur, ...legacy])];
        await engine.setLauncherHidden!(cur);
        writeStored([]);
      }
      if (live) setHidden(cur);
    })().catch(() => undefined);
    return () => {
      live = false;
      off();
    };
  }, [engine]);

  const put = useCallback(
    (next: string[]) => {
      setHidden(next);
      if (engine?.setLauncherHidden) void engine.setLauncherHidden(next).catch((e: unknown) => useUi.getState().toast('error', String(e instanceof Error ? e.message : e)));
      else writeStored(next);
    },
    [engine],
  );
  const hide = useCallback((id: string) => put(hidden.includes(id) ? hidden : [...hidden, id]), [hidden, put]);
  const unhide = useCallback((id: string) => put(hidden.filter((x) => x !== id)), [hidden, put]);
  return { hidden, hide, unhide };
}
