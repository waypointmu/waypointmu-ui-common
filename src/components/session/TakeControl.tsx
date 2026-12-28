import { useState } from 'react';
import type { SessionInfo } from '../../api/types';
import { useControllerRef } from '../../state/controller-context';
import { useUi } from '../../state/stores';
import { replaceEnded } from '../tabs/reconnect';
import './takeControl.css';

/** In place of the input line while another of the player's devices has the game. */
export function TakeControl({ session, label }: { session: SessionInfo; label: string }) {
  const engine = useUi((s) => s.engine);
  const controller = useControllerRef();
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');

  const take = async (): Promise<void> => {
    if (!engine || busy) return;
    setBusy(true);
    setWhy('');
    try {
      // this tab's own game, not whatever else is open at the same address
      await replaceEnded(engine, controller, session, () => engine.reconnect(session.id));
    } catch (e) {
      setWhy(String(e).replace(/^Error: /, ''));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="takecontrol" data-testid="take-control">
      <span className="where" role="status">
        {label ? `Playing on: ${label}` : 'Playing on another device'}
      </span>
      {why && (
        <span className="err" role="alert">
          {why}
        </span>
      )}
      <button type="button" disabled={busy} onClick={() => void take()}>
        {busy ? 'Connecting...' : 'Take Control From Other Session'}
      </button>
    </div>
  );
}
