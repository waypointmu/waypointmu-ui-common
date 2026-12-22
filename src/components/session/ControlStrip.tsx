import { automationNote } from '../../state/controlWire';
import { controlActions, controlSegment, runControl, shownControl, useControl } from '../../state/control';
import { useUi } from '../../state/stores';

/**
 * Who controls this relay session, with the buttons: "Take control" while another client or an admin controls (or nobody does and
 * this device may), "Release" while this window does. It also says, in words, when this window's own triggers and timers are
 * paused because someone else controls. Shown only on a relay that shares control; nothing here names a device. The tab menu
 * has the same two actions; this strip is the visible, always-there form, and typing `/assume` and `/release` does the same.
 */
export function ControlStrip({ sessionId }: { sessionId: string }) {
  const engine = useUi((s) => s.engine);
  const raw = useControl((s) => s.views[sessionId]);
  const view = shownControl(raw);
  const acts = controlActions(raw);
  // while the relay controls itself the strip stays out of the way (the tab menu and /assume still take control)
  if (!view || !engine) return null;
  const say = useUi.getState().toast;
  const note = automationNote(raw);
  return (
    <div className="endstrip controlstrip" role="status" data-testid="control-strip">
      <span className="what">{controlSegment(view).replace(/^CONTROL:\s*/i, 'Control: ')}</span>
      <span className="detail wrap" data-testid="control-automation">
        {note || raw.say}
      </span>
      <span className="actions">
        {acts.take && engine.controlAssume && (
          <button type="button" onClick={() => void runControl(engine, (e) => e.controlAssume?.(sessionId), say)}>
            Take control
          </button>
        )}
        {acts.release && engine.controlRelease && (
          <button type="button" onClick={() => void runControl(engine, (e) => e.controlRelease?.(sessionId), say)}>
            Release
          </button>
        )}
      </span>
    </div>
  );
}
