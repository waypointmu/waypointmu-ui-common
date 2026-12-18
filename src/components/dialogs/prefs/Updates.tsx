// Settings > General > Updates: the program looking for a newer release, installing it and restarting. /update and
// /restart (the engine's commands) are the same things typed.
import { useCallback, useEffect, useState } from 'react';
import type { UpdateChannel, UpdateInfo } from '../../../api/types';
import { useUi } from '../../../state/stores';

function ago(unix?: number): string {
  if (!unix) return 'never';
  const s = Math.max(0, Date.now() / 1000 - unix);
  if (s < 90) return 'just now';
  if (s < 5400) return `${Math.round(s / 60)} minutes ago`;
  if (s < 129600) return `${Math.round(s / 3600)} hours ago`;
  return `${Math.round(s / 86400)} days ago`;
}

function summary(i: UpdateInfo): string {
  if (i.staged) return `Version ${i.staged} is installed. Restart to use it.`;
  if (i.available) return `Version ${i.latest} is available (this is ${i.version}).`;
  if (i.latest) return `This is the newest version on the ${i.channel} channel (${i.version}).`;
  return `This is version ${i.version}.`;
}

/** The Updates control: status, the two settings, and the buttons that act. */
export function UpdatesControl() {
  const engine = useUi((s) => s.engine);
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [err, setErr] = useState('');
  const [working, setWorking] = useState('');
  // a restart that would end games waits here for the player's word: the names of the games
  const [asking, setAsking] = useState<string[] | null>(null);

  useEffect(() => {
    void engine
      ?.updateInfo?.()
      .then(setInfo)
      .catch((e: unknown) => setErr(String(e)));
  }, [engine]);

  const act = useCallback(
    async (what: string, f: () => Promise<UpdateInfo>) => {
      setErr('');
      setWorking(what);
      try {
        setInfo(await f());
      } catch (e) {
        setErr(String((e as Error)?.message ?? e).replace(/^Error: /, ''));
        void engine?.updateInfo?.().then(setInfo);
      } finally {
        setWorking('');
      }
    },
    [engine],
  );

  const restart = async (force: boolean): Promise<void> => {
    setErr('');
    try {
      if (!force) {
        const ends = (await engine?.restartPlan?.()) ?? [];
        if (ends.length > 0) {
          setAsking(ends);
          return;
        }
      }
      await engine?.restartApp?.(force);
    } catch (e) {
      setErr(String((e as Error)?.message ?? e).replace(/^Error: /, ''));
    }
  };

  if (!info) return <span className="hint">{err || 'Looking...'}</span>;
  const busy = working !== '' || !!info.busy;
  return (
    <div className="pref-updates">
      <p className="hint" aria-live="polite">
        {summary(info)}
        {info.checked ? ` Last looked ${ago(info.checked)}.` : ''}
      </p>
      {!info.supported && info.note && <p className="hint">{info.note}</p>}
      {(err || (info.supported && info.note)) && (
        <p className="pref-err" role="alert">
          {err || info.note}
        </p>
      )}
      <span className="pref-buttons">
        <button
          type="button"
          disabled={busy}
          onClick={() => void act('Looking...', () => engine!.checkForUpdate!())}
        >
          Check for updates
        </button>
        {info.available && !info.staged && info.supported && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void act('Installing...', () => engine!.installUpdate!())}
          >
            Install {info.latest}
          </button>
        )}
        {info.supported && (
          <button type="button" disabled={busy} onClick={() => void restart(false)}>
            {info.staged ? 'Restart to use ' + info.staged : 'Restart WaypointMU'}
          </button>
        )}
        {working && <span className="hint">{working}</span>}
      </span>
      {asking && (
        <div className="pref-confirm" role="alertdialog" aria-label="Restart">
          <p>
            Restarting ends{' '}
            {asking.length === 1 ? 'this game connection' : `these ${asking.length} game connections`}:{' '}
            {asking.join(', ')}. A game held by a relay or squatter stays. You connect again afterwards.
          </p>
          <span className="pref-buttons">
            <button
              type="button"
              onClick={() => {
                setAsking(null);
                void restart(true);
              }}
            >
              Restart anyway
            </button>
            <button type="button" onClick={() => setAsking(null)}>
              Cancel
            </button>
          </span>
        </div>
      )}
      <div className="pref-updates-settings">
        <label>
          Channel{' '}
          <select
            value={info.channel}
            disabled={busy}
            onChange={(e) => {
              const channel = e.target.value as UpdateChannel;
              void engine?.setUpdateChannel?.(channel).then(() => engine.updateInfo?.().then(setInfo));
            }}
          >
            <option value="stable">Stable: final releases only</option>
            <option value="prerelease">Prerelease: alphas and betas too</option>
          </select>
        </label>{' '}
        <label>
          <input
            type="checkbox"
            checked={info.auto}
            onChange={(e) => {
              const auto = e.target.checked;
              void engine?.setUpdateAuto?.(auto).then(() => engine.updateInfo?.().then(setInfo));
            }}
          />{' '}
          Look for an update by itself, once a day
        </label>
      </div>
    </div>
  );
}
