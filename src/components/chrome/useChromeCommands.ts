import { useEffect, useState } from 'react';
import type { ChromeCommandSet } from '../../api/types';
import { useUi } from '../../state/stores';

/** The command sets packages registered (wpmu.ui.commands), read at start and replaced by every "chrome-commands" event. */
export function useChromeCommandSets(): ChromeCommandSet[] {
  const engine = useUi((s) => s.engine);
  const [sets, setSets] = useState<ChromeCommandSet[]>([]);
  useEffect(() => {
    if (!engine) return undefined;
    let live = true;
    let heard = false;
    const off = engine.on('chrome-commands', (s) => {
      heard = true;
      setSets(s ?? []);
    });
    void engine
      .chromeCommands?.()
      .then((s) => live && !heard && setSets(s))
      .catch(() => undefined);
    return () => {
      live = false;
      off();
    };
  }, [engine]);
  return sets;
}
