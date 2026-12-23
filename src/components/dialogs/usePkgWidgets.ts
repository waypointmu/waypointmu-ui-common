import { useEffect, useState } from 'react';
import { useUi } from '../../state/stores';
import { widgetsOnFrom, type WidgetsOn } from '../../lib/pkgWidgets';

/** Which packages have a widget on, in which worlds; kept current by the "widgets-changed" event. */
export function usePkgWidgets(worlds: string[]): WidgetsOn {
  const engine = useUi((s) => s.engine);
  const [on, setOn] = useState<WidgetsOn>(new Map());
  const key = worlds.join('\n');
  useEffect(() => {
    if (!engine?.userWidgets) return undefined;
    let live = true;
    const load = (): void => {
      void Promise.all(worlds.map((w) => engine.userWidgets!(w).then((u) => ({ world: w, widgets: u.widgets })).catch(() => ({ world: w, widgets: [] }))))
        .then((all) => live && setOn(widgetsOnFrom(all)))
        .catch(() => undefined);
    };
    load();
    const off = engine.on('widgets-changed', load);
    return () => {
      live = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- worlds is read through key
  }, [engine, key]);
  return on;
}
