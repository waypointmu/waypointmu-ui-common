/*
 * The notice for a world that has disconnected, in the accessible shell: a purpose-built status region, not the standard window's strip.
 * Text "Disconnected from <world>" with no time (the time is only on request), then buttons whose names are their visible text:
 * Reconnect, Dismiss and, last, Close <world> (it ends the session: with unsent text it asks once, in one line). It never takes the
 * focus. The announcer says the disconnect once (a11y/transitions.ts); this region is for browse mode and braille, so it is a
 * live region in role only (aria-live off): a second voice would repeat it. An unexpected loss is role "alert", a deliberate
 * disconnect "status". docs/accessibility-shell.md, docs/accessibility-brevity.md.
 */
import { useState } from 'react';
import { focusInput, reasonShort, reconnectWorld, useControllerRef, useReconnectState, useSessions, useUi } from './deps';
import { say, useLevel } from './strings';

export function DisconnectNotice() {
  useLevel(); // the words follow the Verbosity setting
  const fg = useSessions((s) => s.fg);
  const session = useSessions((s) => (s.fg ? s.sessions[s.fg] : undefined));
  const consoleOpen = useUi((s) => s.consoleOpen);
  const busy = useReconnectState((s) => (session ? !!s.busy[session.id] : false));
  const why = useReconnectState((s) => (session ? s.why[session.id] ?? '' : ''));
  const dismissKey = session ? `${session.id}@${session.endedAt ?? 0}` : '';
  const dismissed = useReconnectState((s) => !!s.dismissed[dismissKey]);
  const controller = useControllerRef();
  const [confirm, setConfirm] = useState(false);
  if (!fg || !session || consoleOpen || session.state !== 'ended' || dismissed) return null;
  const unexpected = session.endReason !== 'client_quit';
  const unsent = (): boolean => (document.querySelector<HTMLInputElement | HTMLTextAreaElement>('.inputline textarea, .inputline input')?.value ?? '').trim() !== '';
  const doClose = (): void => {
    void controller?.closeEnded(session.id).then(() => focusInput());
  };
  return (
    <div className="shell-notice" role={unexpected ? 'alert' : 'status'} aria-live="off" data-testid="disconnect-notice">
      <p>
        {say('dn.text', { w: session.name, why: reasonShort(session.endReason) })}
        {why !== '' && `. ${say('dn.fail', { why })}`}
      </p>
      <button
        type="button"
        aria-disabled={busy || undefined}
        onClick={() => {
          if (busy) return;
          void reconnectWorld(session).then((ok) => ok && focusInput());
        }}
      >
        {say('dn.reconnect')}
      </button>{' '}
      <button type="button" onClick={() => useReconnectState.setState((s) => ({ dismissed: { ...s.dismissed, [dismissKey]: true } }))}>
        {say('dn.dismiss')}
      </button>{' '}
      {confirm ? (
        <>
          <span>{say('dn.warn')}</span>{' '}
          <button type="button" onClick={doClose}>
            {say('dn.closeanyway', { w: session.name })}
          </button>{' '}
          <button type="button" onClick={() => setConfirm(false)}>
            {say('dn.keep')}
          </button>
        </>
      ) : (
        <button type="button" onClick={() => (unsent() ? setConfirm(true) : doClose())}>
          {say('dn.close', { w: session.name })}
        </button>
      )}
    </div>
  );
}
