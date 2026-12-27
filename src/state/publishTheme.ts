import { useEffect } from 'react';
import type { ClientTheme, EngineAPI } from '../api/types';
import { clientTheme, findTheme, themeIdFor, useThemeVersion } from '../themes';
import { worldOf } from '../lib/worldof';
import { effectiveOutputColours } from '../themes/outputColours';
import { useSessions, useSettings, useUi } from './stores';
import { useTabThemes } from '../themes/tabThemes';

/** Keep the worlds' packages told which theme they are shown in: the All worlds theme, or their world's own. */
export function usePublishTheme(engine: EngineAPI): void {
  const all = useSettings((s) => s.settings.theme);
  const allMode = useSettings((s) => s.settings.outputColours);
  const version = useThemeVersion((s) => s.version);
  const worlds = useUi((s) => s.worlds);
  const tabThemes = useTabThemes((s) => s.by);
  // the tabs and their worlds, as one string: other session changes (unread, lines) don't republish
  const tabs = useSessions((s) =>
    JSON.stringify(Object.values(s.sessions).map((x) => [x.id, worldOf(x)])),
  );
  useEffect(() => {
    const by: Record<string, ClientTheme> = {};
    for (const [id, worldId] of JSON.parse(tabs) as [string, string][]) {
      const w = worlds.find((x) => x.id === worldId);
      // a tab needs its own entry when its world has a theme or an output-colours mode of its own
      const own = w?.theme ?? tabThemes[id];
      if (own || w?.outputColours) by[id] = clientTheme(findTheme(themeIdFor(own, all)), effectiveOutputColours(allMode, w?.outputColours));
    }
    void engine.setClientThemes?.(clientTheme(findTheme(all), effectiveOutputColours(allMode)), by).catch(() => undefined);
  }, [engine, all, allMode, version, worlds, tabs, tabThemes]);
}
