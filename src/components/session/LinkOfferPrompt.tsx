import { useEffect, useRef } from 'react';
import { useUi } from '../../state/stores';
import { acceptOffer, offerFor, offerKey, useRelayLinks } from '../../state/relayLinks';

/**
 * The strip a relay tab shows when its session could be linked to the saved world it was opened from.
 * It never blocks: the output and the input line keep working. "Link" links the world to the relay's record;
 * "Not now" is remembered for as long as the app runs, so it does not ask again. It is a status region, so a
 * screen reader hears it arrive; both buttons are in the tab order, and Escape inside it means "Not now".
 */
export function LinkOfferPrompt({ sessionId }: { sessionId: string }) {
  const engine = useUi((s) => s.engine);
  const offer = useRelayLinks((s) => offerFor(s.offers, sessionId));
  const busy = useRef(false);
  useEffect(() => {
    busy.current = false;
  }, [offer]);
  if (!offer || !engine) return null;
  const say = useUi.getState().toast;
  const key = offerKey(offer);
  const link = (): void => {
    if (busy.current) return;
    busy.current = true;
    void acceptOffer(engine, offer, say).finally(() => (busy.current = false));
  };
  return (
    // Escape on a button inside it is the keyboard's "Not now"; the strip itself is not a control
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      className="endstrip linkoffer"
      role="status"
      data-testid="link-offer"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          useRelayLinks.getState().ignore(key);
        }
      }}
    >
      <span className="what">Link {offer.name} to this relay world?</span>
      <span className="dim detail">
        {' '}
        · {offer.temp ? 'the relay made it for this connection only' : 'so it keeps its settings and reconnects through the relay'}
      </span>
      <span className="actions">
        <button type="button" onClick={link}>
          Link
        </button>
        <button type="button" onClick={() => useRelayLinks.getState().ignore(key)}>
          Not now
        </button>
      </span>
    </div>
  );
}
