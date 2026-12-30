import { useEffect, useState } from 'react';
import { useUi } from '../../state/stores';
import { useGplus } from '../../gplus/store';
import { usePackageConsents } from '../dialogs/PackageDialogs';

/** Refusals the player closed the strip for; a new connection brings a new one. */
const dismissed = new WeakSet<object>();

/**
 * The strip across the top of a world's output while its game's screens wait for the player's answer
 * ("Review" opens the question again; it answers nothing itself), or when they were not installed: why,
 * and for plain http the button to the developer mode setting.
 */
export function ScreensBanner({ sessionId }: { sessionId: string }) {
  const engine = useUi((s) => s.engine);
  const waiting = usePackageConsents((s) =>
    s.queue.find((q) => q.offer && (q.session ?? q.world) === sessionId),
  );
  const refused = useGplus((s) => s.refused[sessionId]);
  const [, redraw] = useState(0);
  const [developer, setDeveloper] = useState(false);
  useEffect(() => {
    if (!engine || refused?.why !== 'http') return undefined;
    void engine
      .developerMode()
      .then((d) => setDeveloper(d.on))
      .catch(() => undefined);
    return engine.on('gplus.developer', (d) => setDeveloper(d.on));
  }, [engine, refused]);

  if (waiting)
    return (
      <div className="endstrip screens" role="status" data-testid="screens-waiting">
        <span className="what">This game offers screens</span>
        <span className="dim detail"> · they are waiting for your answer</span>
        <span className="actions">
          <button type="button" onClick={() => usePackageConsents.getState().review(waiting.id)}>
            Review
          </button>
        </span>
      </div>
    );
  if (!refused || dismissed.has(refused)) return null;
  const why =
    refused.why === 'http'
      ? developer
        ? 'developer mode is on now: reconnect to get them'
        : `it serves them over plain http, taken only in developer mode (a game on this ${['phone', 'tablet'].includes(document.documentElement.dataset.wpmuForm ?? '') ? 'network' : 'computer'}): turn it on, then reconnect`
      : refused.why === 'declined'
        ? 'you said no: reconnect to be asked again'
        : refused.why === 'off'
          ? 'you switched the package off (Packages switches it on)'
          : refused.text;
  return (
    <div className="endstrip screens" role="status" data-testid="screens-refused">
      <span className="what">This game’s screens are not installed</span>
      <span className="dim detail" title={why}>
        {' '}
        · {why}
      </span>
      <span className="actions">
        {refused.why === 'http' && !developer && (
          <button type="button" onClick={() => useUi.getState().openPrefs('scripting/developer-mode')}>
            Developer mode…
          </button>
        )}
        {refused.why === 'http' && developer && (
          <button type="button" onClick={() => void engine?.reconnect(sessionId).catch((x: unknown) => useUi.getState().toast('error', String(x)))}>
            Reconnect
          </button>
        )}
        <button type="button" className="x" aria-label="Hide" title="Hide" onClick={() => {
          dismissed.add(refused);
          redraw((n) => n + 1);
        }}>
          &times;
        </button>
      </span>
    </div>
  );
}
