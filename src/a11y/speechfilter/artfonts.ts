/**
 * The FIGlet font data for the art decoder, loaded on demand. The JSON file (about 200 KB) is a separate chunk: it is fetched
 * only when art decoding is switched on AND a block of art has been found, never at start-up. The filter is synchronous, so the
 * first block that arrives before the data does is announced with the plain art summary; later ones are decoded.
 */
import { loadFonts } from './figlet';
import type { FigFontFile, Font } from './figlet';

let fonts: Font[] | null = null;
let loading: Promise<Font[]> | null = null;

/** The fonts, when they have been loaded. */
export const artFontsLoaded = (): readonly Font[] | null => fonts;

/** Load the bundled fonts (once). Hosts that turn art decoding on may call this up front. */
export function loadArtFonts(): Promise<readonly Font[]> {
  if (fonts) return Promise.resolve(fonts);
  loading ??= import('./fonts/figlet-fonts.json').then((m) => {
    fonts = loadFonts((m as unknown as { default: FigFontFile }).default ?? (m as unknown as FigFontFile));
    return fonts;
  });
  return loading;
}

/** Start loading without waiting, and without an unhandled rejection when the chunk cannot be fetched (the summary is used). */
export function requestArtFonts(): void {
  if (fonts || loading) return;
  loadArtFonts().catch(() => {
    loading = null;
  });
}

/** Use fonts the host has loaded itself (and tests). Pass null to forget them. */
export function setArtFonts(f: readonly Font[] | null): void {
  fonts = f ? [...f] : null;
  loading = null;
}
