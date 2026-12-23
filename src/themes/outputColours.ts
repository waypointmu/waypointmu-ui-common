/*
 * Output colours: how the game's own ANSI colours are painted in the text area.
 *
 * A theme controls the chrome, the textport background and the default foreground, cursor and selection. It does NOT recolour
 * what the game sends. By default indices 0-15 are the standard palette below (xterm's), 16-255 are the xterm cube and greys
 * (lib/palette.ts) and truecolor is exactly as sent. A theme still defines an `ansi` array, which is used for its own chrome
 * (syntax colours, row accents) and, only when the player chooses "Theme palette", for the game's 0-15 as well.
 *
 * This is the ONE place that decides the 16 colours: the text area, the input line prompt, the chat widgets and the Object
 * Editor all resolve through it (lib/runs.ts resolveStyle takes the palette this returns), and the host publishes the
 * result to packages as client.ansi (themeAnsi is the theme's own, outputColours the mode).
 */
import type { Theme } from './schema';

export type OutputColours = 'game' | 'theme' | 'game-readable';

/** Standard (xterm default) palette: 0-7 normal, 8-15 bright. The standard values live here and nowhere else. */
export const STANDARD_ANSI: readonly string[] = [
  '#000000', '#cd0000', '#00cd00', '#cdcd00', '#0000ee', '#cd00cd', '#00cdcd', '#e5e5e5',
  '#7f7f7f', '#ff0000', '#00ff00', '#ffff00', '#5c5cff', '#ff00ff', '#00ffff', '#ffffff',
];

/** "Game colours, fix unreadable": a foreground under this contrast against its background has its lightness moved (hue kept). */
export const FIX_UNREADABLE_RATIO = 3;

export const OUTPUT_COLOURS_DEFAULT: OutputColours = 'game';

export const OUTPUT_COLOURS_MODES: readonly { id: OutputColours; label: string }[] = [
  { id: 'game', label: 'Game colours (standard palette)' },
  { id: 'theme', label: 'Theme palette' },
  { id: 'game-readable', label: 'Game colours, fix unreadable' },
];

/** A stored value as a mode; anything unknown or empty is the default. */
export function asOutputColours(v: unknown): OutputColours {
  return v === 'theme' || v === 'game-readable' || v === 'game' ? v : OUTPUT_COLOURS_DEFAULT;
}

/** The mode in force: the world's own when it has one ('' or absent follows the client's setting). */
export function effectiveOutputColours(global: unknown, world?: unknown): OutputColours {
  return world === 'theme' || world === 'game-readable' || world === 'game' ? world : asOutputColours(global);
}

/** The 16 colours the game's indices 0-15 are painted with. */
export function outputAnsi(theme: Pick<Theme, 'ansi'>, mode: OutputColours): readonly string[] {
  return mode === 'theme' ? theme.ansi : STANDARD_ANSI;
}

/** Whether a foreground that fails FIX_UNREADABLE_RATIO is nudged. */
export const fixesUnreadable = (mode: OutputColours): boolean => mode === 'game-readable';
