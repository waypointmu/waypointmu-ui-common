import { useUi } from "../../state/stores";
import { runControl, useControl } from "../../state/control";

/**
 * The strip a relay tab shows while another client of the player asks for control of the session this window holds.
 * It never blocks: the output and the input line keep working. "Hand over" gives control to that client (the engine's
 * GrantControl); "Ignore" sends nothing, so the asking client keeps waiting and this window keeps control. It is a status
 * region, so a screen reader hears it arrive; both buttons are in the tab order and Escape inside it means "Ignore".
 * It names no device: the engine does not tell one.
 */
export function ControlRequestPrompt({ sessionId }: { sessionId: string }) {
  const engine = useUi((s) => s.engine);
  const req = useControl((s) =>
    s.requests.find((r) => r.session === sessionId),
  );
  if (!req || !engine?.controlAnswer) return null;
  const say = useUi.getState().toast;
  const answer = (accept: boolean): void => {
    useControl.getState().dropRequest(req.session, req.from);
    void runControl(
      engine,
      (e) => e.controlAnswer?.(req.session, req.from, accept),
      say,
    );
  };
  return (
    // Escape on a button inside it is the keyboard's "Ignore"; the strip itself is not a control
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      className="endstrip controlrequest"
      role="status"
      data-testid="control-request"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          answer(false);
        }
      }}
    >
      <span className="what">
        Another client of yours asks for control of this session.
      </span>
      <span className="dim detail">
        {" "}
        · {req.relay} runs its scripts only while no client controls it
      </span>
      <span className="actions">
        <button type="button" onClick={() => answer(true)}>
          Hand over
        </button>
        <button type="button" onClick={() => answer(false)}>
          Ignore
        </button>
      </span>
    </div>
  );
}
