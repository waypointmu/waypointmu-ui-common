import { useEffect, useState } from 'react';
import { useUi } from '../../state/stores';
import { onlineHost, PUBLIC_VIA } from '../../lib/online';

const KEY = 'wpmu-quick-route';

function remembered(): string {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

/**
 * Quick Connect's route: the last one picked here. Until one is picked, where new worlds open (a
 * relay group's "Open new worlds on"), and otherwise Direct.
 */
export function useQuickRoute(): [string, (via: string) => void] {
  const engine = useUi((s) => s.engine);
  const squatters = useUi((s) => s.squatters);
  // signed out there is no public relay to go back to (a host with no sign-in keeps what it had)
  const signedOut = onlineHost()?.useInfo().signedIn === false;
  const [picked, setPicked] = useState(remembered);
  const [fallback, setFallback] = useState('');
  useEffect(() => {
    if (!engine) return;
    let live = true;
    void engine
      .connectSettings()
      .then((cs) => live && setFallback(cs.via ?? ''))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine]);
  const known = (via: string): boolean => via === 'direct' || (via === PUBLIC_VIA && !signedOut) || squatters.some((q) => q.id === via && q.paired);
  const route = known(picked) ? picked : known(fallback) ? fallback : 'direct';
  const pick = (via: string): void => {
    setPicked(via);
    try {
      localStorage.setItem(KEY, via);
    } catch {
      /* the choice lasts as long as the window */
    }
  };
  return [route, pick];
}
