/**
 * The seam to the accessible shell (packages/wp-screenreader). The app root asks the host app (parts.ts: loadScreenReader) for the
 * package only while Accessibility mode is on; the answer is the shell component and the dialogs it owns. Nothing of it is
 * downloaded or run for a sighted player, and the standard window never imports it. A host that registered no loader keeps the
 * standard window with the mode on.
 */
import { createContext, useContext, useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import { parts } from '../parts';

export interface ScreenReaderParts {
  ScreenReaderShell: ComponentType;
  ScreenReaderDialog: ComponentType<{ id: string | null }>;
}

/** The dialog ids the accessible shell owns. */
export const SCREEN_READER_DIALOGS: readonly string[] = ['worlds', 'settings', 'a11y-manager'];

export const ScreenReaderContext = createContext<ScreenReaderParts | null>(null);
export const useScreenReaderParts = (): ScreenReaderParts | null => useContext(ScreenReaderContext);

let loaded: Promise<ScreenReaderParts> | null = null;
let ready: ScreenReaderParts | null = null;

/** Load the shell once (a dynamic import, by the host); null while the mode is off or when the host has none. */
export function useScreenReaderLoader(modeOn: boolean): ScreenReaderParts | null {
  const [p, setP] = useState<ScreenReaderParts | null>(ready);
  useEffect(() => {
    if (!modeOn || ready) return;
    const load = parts().loadScreenReader;
    if (!load) return;
    let live = true;
    loaded ??= load();
    void loaded.then((x) => {
      ready = x;
      if (live) setP(x);
    });
    return () => {
      live = false;
    };
  }, [modeOn]);
  return modeOn ? p : null;
}

/** Test support. */
export function resetScreenReaderLoader(): void {
  loaded = null;
  ready = null;
}
