// Listens for the engine's "slots" events once, for the whole window, and asks for the current
// entries of each session it has not heard about (a tab opened, or the window reloaded, after the
// package put its buttons there: the event was sent before this listened).
import { useEffect } from 'react';
import { useUi } from '../state/stores';
import { useSlots } from './store';

export function SlotsFeed(): null {
  const engine = useUi((s) => s.engine);
  useEffect(() => {
    if (!engine) return undefined;
    let live = true;
    const known = new Set<string>(); // sessions an event or a fetch already settled
    const fetchFor = (id: string): void => {
      if (!engine.slots || known.has(id)) return;
      known.add(id);
      engine
        .slots(id)
        .then((slots) => {
          // an event that came while this was on its way is newer
          if (live && Array.isArray(slots) && slots.length > 0 && !useSlots.getState().by[id]) useSlots.getState().apply(id, slots);
        })
        .catch(() => undefined);
    };
    const offSlots = engine.on('slots', (v) => {
      if (v && typeof v.session === 'string') {
        known.add(v.session);
        useSlots.getState().apply(v.session, Array.isArray(v.slots) ? v.slots : []);
      }
    });
    const offSession = engine.on('session', (info) => {
      if (info && typeof info.id === 'string') fetchFor(info.id);
    });
    engine
      .listSessions()
      .then((all) => {
        if (live) for (const s of all) fetchFor(s.id);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      offSlots();
      offSession();
    };
  }, [engine]);
  return null;
}
