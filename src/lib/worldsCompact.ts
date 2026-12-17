// What the Worlds dialog and its phone screens both need to agree on.
import { createContext } from 'react';

export type WorldsMode = 'phone' | 'portrait' | 'split';
export const PlainSections = createContext(false);
export const CompactCtx = createContext(false);

export interface CardItem {
  key: string;
  name: string;
  sub: string;
  kind?: string;
  live?: boolean;
  unread?: number;
  selected?: boolean;
  note?: string;
  connectLabel?: string;
}
