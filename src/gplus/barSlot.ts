// Where the screens' control bar is drawn: a strip across the whole workspace, above the docked
// widgets on every side, so that it is in the same place in every view. With no provider (undefined)
// the frame draws the bar itself; null is a strip not yet on the page.
import { createContext } from 'react';

export const BarSlot = createContext<HTMLElement | null | undefined>(undefined);
