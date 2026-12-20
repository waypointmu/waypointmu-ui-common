/**
 * Dev-only FIGlet generator for the art tests (the `figlet` npm package, MIT, is a devDependency; nothing here ships).
 * All words are invented. Real game banners are never copied into the repository.
 */
import figlet from 'figlet/node';

/** Fonts named in the task; ids are the names figlet knows. */
export const DETECT_FONTS = [
  'Standard', 'Big', 'Slant', 'Banner3', 'Small', 'Block', 'Doom', 'Isometric1', 'Isometric3', 'Colossal', '3-D', 'Graffiti',
  'Larry 3D', 'Ogre', 'Shadow', 'Speed', 'Star Wars', 'Banner', 'Bubble', 'Epic', 'Fuzzy', 'Ghost', 'Cybermedium', 'Univers',
] as const;

export function banner(text: string, font: string, horizontalLayout: 'default' | 'full' | 'fitted' | 'controlled smushing' | 'universal smushing' = 'default'): string[] {
  const s = figlet.textSync(text, { font: font as never, horizontalLayout, width: 1000, whitespaceBreak: false });
  const lines = s.split('\n');
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop();
  return lines;
}

export function figletFonts(): string[] {
  return figlet.fontsSync();
}
