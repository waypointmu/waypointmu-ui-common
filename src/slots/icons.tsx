// A small built-in set of monochrome icons for the shell's rows of buttons. A slot item's `icon` that is one of these names
// (lower case letters, digits and -) is drawn as an SVG whose strokes are currentColor, so the theme colours it (text, accent or
// the hue of the button); any other icon text (an emoji, a letter) is drawn as the text it is. General: any package may use them.
import type { ReactNode } from 'react';

const P = {
  look: ['M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'],
  inventory: ['M5 9h14l-1 11H6z', 'M9 9V6.5a3 3 0 0 1 6 0V9', 'M9 14h6'],
  who: ['M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6', 'M17 10a2.5 2.5 0 1 0 0-5', 'M17 14c2.8 0 5 2.2 5 5'],
  score: ['M5 20V11', 'M12 20V4', 'M19 20v-6'],
  settings: ['M4 7h9', 'M17 7h3', 'M4 17h3', 'M11 17h9', 'M15 5v4', 'M9 15v4'],
  help: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7', 'M12 17h.01'],
  say: ['M4 5h16v11H9l-5 4z'],
  map: ['M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z', 'M9 4v14', 'M15 6v14'],
  more: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  'arrow-n': ['M12 19V5', 'M6 11l6-6 6 6'],
  'arrow-ne': ['M7 17L17 7', 'M8 7h9v9'],
  'arrow-e': ['M5 12h14', 'M13 6l6 6-6 6'],
  'arrow-se': ['M7 7l10 10', 'M17 8v9H8'],
  'arrow-s': ['M12 5v14', 'M6 13l6 6 6-6'],
  'arrow-sw': ['M17 7L7 17', 'M7 8v9h9'],
  'arrow-w': ['M19 12H5', 'M11 6l-6 6 6 6'],
  'arrow-nw': ['M17 17L7 7', 'M16 7H7v9'],
  'arrow-up': ['M5 4h14', 'M12 20V8', 'M6 14l6-6 6 6'],
  'arrow-down': ['M5 20h14', 'M12 4v12', 'M6 10l6 6 6-6'],
  'arrow-in': ['M3 12h12', 'M10 7l5 5-5 5', 'M19 4v16'],
  'arrow-out': ['M21 12H9', 'M14 7l-5 5 5 5', 'M5 4v16'],
} as const;

export type IconName = keyof typeof P;
export const ICON_NAMES = Object.keys(P) as IconName[];
export const isIconName = (s: string | undefined): s is IconName => !!s && Object.hasOwn(P, s);

/** The icon `name` as an SVG (currentColor strokes), or the text itself when it is not one of the set. */
export function iconNode(icon: string): ReactNode {
  if (!isIconName(icon)) return icon;
  return (
    <svg className="slot-svg" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" focusable="false">
      {P[icon].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
