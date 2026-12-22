import { useLost } from '../../state/lost';

/**
 * The strip a tab shows when the relay lost its game (the relay stopped with the game open): what happened and what was kept.
 * Reusable: any host that sees the `lost` frame or close 4410 calls `applyLost` (state/lost.ts) and this shows it. It is a
 * status region, so a screen reader hears it arrive; "Dismiss" hides it for this tab.
 */
export function LostGameLine({ sessionId }: { sessionId: string }) {
  const info = useLost((s) => s.bySession[sessionId]);
  if (!info) return null;
  return (
    <div className="endstrip lostgame" role="status" data-testid="lost-game">
      <span className="what">Game connection lost.</span>
      <span className="detail wrap">{info.text}</span>
      <span className="actions">
        <button type="button" onClick={() => useLost.getState().dismiss(sessionId)}>
          Dismiss
        </button>
      </span>
    </div>
  );
}
