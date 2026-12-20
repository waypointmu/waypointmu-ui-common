import data from '../../../src/a11y/speechfilter/fonts/figlet-fonts.json';
import { loadFonts } from '../../../src/a11y/speechfilter/figlet';
import type { FigFontFile, Font } from '../../../src/a11y/speechfilter/figlet';

export const BUNDLED_FONTS: Font[] = loadFonts(data as unknown as FigFontFile);
export const font = (id: string): Font => BUNDLED_FONTS.find((f) => f.id === id)!;
