import { Dialog } from '../components/dialogs/Dialog';
import { announce } from './announce';
import { useA11y } from './store';
import { REVIEW_KEY } from './keys';

/**
 * The question asked once when the system says a screen reader is running (setting: Preferences > Accessibility >
 * "When a screen reader is detected"). It is a plain dialog: the first control (Turn on) has the focus, every
 * choice is a button with its meaning in its own name, and the answer is kept.
 */
export function FirstRunDialog() {
  const open = useA11y((s) => s.askOpen);
  if (!open) return null;
  const answer = (patch: Partial<ReturnType<typeof useA11y.getState>>, say: string): void => {
    const a = useA11y.getState();
    a.setAskOpen(false);
    a.set({ asked: true, ...patch });
    if (patch.enabled) a.setEnabled(true);
    announce(say);
  };
  return (
    <Dialog
      title="A screen reader is running"
      size="small"
      onClose={() => useA11y.getState().setAskOpen(false)}
      footer={
        <>
          <button type="button" onClick={() => answer({ enabled: false }, 'Accessibility mode stays off. Preferences, Accessibility, turns it on.')}>
            No, keep the full interface
          </button>
          <button
            type="button"
            onClick={() => answer({ enabled: true, detect: 'auto' }, 'Accessibility mode is on, and will turn on by itself whenever a screen reader is running.')}
          >
            Turn on now and every time
          </button>
          <button
            type="button"
            className="primary"
            data-autofocus
            onClick={() => answer({ enabled: true }, `Accessibility mode is on. ${REVIEW_KEY} opens the review pane. Alt+Shift+A turns the mode off.`)}
          >
            Turn on Accessibility mode
          </button>
        </>
      }
    >
      <p>
        WaypointMU can switch to Accessibility mode: one simple layout, new game text read as it arrives, a review pane to read back through
        earlier text, and no editors, maps or animations. It is built for playing with a screen reader.
      </p>
      <p className="hint">
        You can change this any time in Preferences, Accessibility, with the command /accessibility, or with Alt+Shift+A. Escape asks again next
        time.
      </p>
    </Dialog>
  );
}
