// A package's starting widget layout for a world (wpmu.ui.arrangement.set with {default: true}).
// The engine keeps it and never puts it over the player's own arrangement; the Layout menu asks
// whether there is one to take, and takes it, over the engine's window channel.
import { useEffect, useState } from 'react';
import { useUi } from '../state/stores';

export interface PackageLayout {
  package: string;
  /** the widgets are not as the package laid them out */
  differs: boolean;
}

function send(event: 'query' | 'use', session: string): void {
  void useUi
    .getState()
    .engine?.activate?.('', { tree: 'wpmu-layout', node: '', event: 'activate', value: { event, session } })
    ?.catch(() => undefined);
}

export function usePackageLayout(session: string): (PackageLayout & { use: () => void }) | null {
  const [have, setHave] = useState<PackageLayout | null>(null);
  const engine = useUi((s) => s.engine);
  useEffect(() => {
    setHave(null);
    const off = engine?.on?.('package-layout', (p) => {
      if (p.session === session) setHave(p.package ? { package: p.package, differs: p.differs } : null);
    });
    send('query', session);
    return off;
  }, [engine, session]);
  return have ? { ...have, use: () => send('use', session) } : null;
}
