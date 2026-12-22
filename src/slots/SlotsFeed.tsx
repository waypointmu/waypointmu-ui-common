// Listens for the engine's "slots" events once, for the whole window.
import { useEffect } from 'react';
import { useUi } from '../state/stores';
import { useSlots } from './store';

export function SlotsFeed(): null {
  const engine = useUi((s) => s.engine);
  useEffect(() => {
    if (!engine) return undefined;
    const off = engine.on('slots', (v) => {
      if (v && typeof v.session === 'string') useSlots.getState().apply(v.session, Array.isArray(v.slots) ? v.slots : []);
    });
    return off;
  }, [engine]);
  return null;
}
