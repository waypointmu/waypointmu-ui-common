import { useEffect } from 'react';
import { Dialog } from '../components/dialogs/Dialog';
import { announce } from './announce';
import { useA11y } from './store';
import { REVIEW_KEY } from './keys';
import { say, useLevel } from './words';

/**
 * The question asked once when the system says a screen reader is running (setting: Preferences > Accessibility >
 * "When a screen reader is detected"). It is a plain dialog: the first control (Turn on) has the focus, every
 * choice is a button with its meaning in its own name, and the answer is kept.
 */
export function FirstRunDialog() {
  const open = useA11y((s) => s.askOpen);
  useLevel(); // the words follow the Verbosity setting
  // The question is the first thing the player meets: while it is up the focus is in it (the input line of a world that
  // connects at start would otherwise take it back a moment after the dialog opened).
  useEffect(() => {
    if (!open) return;
    const primary = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="dialog"] [data-autofocus]');
    const pull = (e?: FocusEvent): void => {
      const t = (e?.target as HTMLElement | null) ?? document.activeElement;
      const mine = primary()?.closest('[role="dialog"]');
      if (mine && !mine.contains(t)) primary()?.focus(); // another start-up dialog opening over it does not keep the focus
    };
    const timers = [0, 100, 400].map((ms) => setTimeout(() => pull(), ms));
    document.addEventListener('focusin', pull);
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener('focusin', pull);
    };
  }, [open]);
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
      title={say('first.title')}
      size="small"
      textualClose
      onClose={() => useA11y.getState().setAskOpen(false)}
      footer={
        <>
          <button type="button" onClick={() => answer({ enabled: false }, say('first.said.no'))}>
            {say('first.no')}
          </button>
          <button
            type="button"
            onClick={() => answer({ enabled: true, detect: 'auto' }, say('first.said.always'))}
          >
            {say('first.always')}
          </button>
          <button
            type="button"
            className="primary"
            data-autofocus
            onClick={() => answer({ enabled: true }, say('mode.on', { key: REVIEW_KEY }))}
          >
            {say('first.yes')}
          </button>
        </>
      }
    >
      {say('first.body') !== '' && <p>{say('first.body')}</p>}
      {say('first.hint') !== '' && <p className="hint">{say('first.hint')}</p>}
    </Dialog>
  );
}
