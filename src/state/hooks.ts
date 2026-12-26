import { useMemo } from 'react';
import { worldOf } from '../lib/worldof';
import { findTheme, themeIdFor, useThemeVersion } from '../themes';
import { useTabThemes } from '../themes/tabThemes';
import type { Theme } from '../themes';
import type { RenderOptions, RenderTheme } from '../lib/runs';
import { useSessions, useSettings, useUi } from './stores';
import { useA11y } from '../a11y/store';
import { effectiveOutputColours, fixesUnreadable, outputAnsi } from '../themes/outputColours';
import type { OutputColours } from '../themes/outputColours';

export function useTheme(): Theme {
  const all = useSettings((s) => s.settings.theme);
  // the world in front may have a theme of its own (Preferences > This world)
  const worldId = useSessions((s) => (s.fg ? worldOf(s.sessions[s.fg]) || undefined : undefined));
  const own = useUi((s) => s.worlds.find((w) => w.id === worldId)?.theme);
  const version = useThemeVersion((s) => s.version);
  const fg = useSessions((s) => s.fg);
  const tab = useTabThemes((s) => s.by[fg ?? '']);
  const id = themeIdFor(own ?? tab, all);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => findTheme(id), [id, version]);
}

/** The Output colours mode in force: the world in front's own, else the client's setting. */
export function useOutputColours(): OutputColours {
  const all = useSettings((s) => s.settings.outputColours);
  const worldId = useSessions((s) => (s.fg ? worldOf(s.sessions[s.fg]) || undefined : undefined));
  const own = useUi((s) => s.worlds.find((w) => w.id === worldId)?.outputColours);
  return effectiveOutputColours(all, own);
}

/** What paints the game's text: the theme's background and default foreground, and the palette of the Output colours mode. */
export function useRenderTheme(): RenderTheme {
  const t = useTheme();
  const mode = useOutputColours();
  return useMemo(() => ({ fg: t.fg, bg: t.bg, ansi: outputAnsi(t, mode) }), [t, mode]);
}

export function useRenderOptions(): RenderOptions {
  const boldAsBright = useSettings((s) => s.settings.boldAsBright);
  const minContrast = useSettings((s) => s.settings.minContrast);
  const linkify = useSettings((s) => s.settings.linkify);
  // Accessibility mode on: the shell's own choice; off: the standard window's (default off)
  const readable = useA11y((s) => (s.enabled ? s.readableColours : s.readableColoursStandard));
  const fixUnreadable = fixesUnreadable(useOutputColours());
  return useMemo(
    () => ({ boldAsBright, minContrast, linkify, readable, fixUnreadable }),
    [boldAsBright, minContrast, linkify, readable, fixUnreadable],
  );
}
