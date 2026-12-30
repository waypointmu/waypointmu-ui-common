// The system's text size, where the host follows it (the phone app: Dynamic Type). 1 elsewhere. It multiplies the
// player's own text size for game text; it is not stored.
import { create } from 'zustand';

export const useTextScale = create<{ scale: number }>(() => ({ scale: 1 }));
