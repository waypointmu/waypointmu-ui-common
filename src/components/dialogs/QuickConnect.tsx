import { can } from '../../lib/caps';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useUi } from '../../state/stores';
import { showConnected } from '../../state/controller';
import { isLoopback } from '../../lib/loopback';
import { Dialog, Field } from './Dialog';
import { onlineHost, PUBLIC_RELAY, PUBLIC_VIA, routeName } from '../../lib/online';
import { RouteMenu, useRouteChoice } from '../online/RouteMenu';
import { useQuickRoute } from '../online/useQuickRoute';

export function QuickConnect() {
  const engine = useUi((s) => s.engine);
  const squatters = useUi((s) => s.squatters);
  const relays = squatters.filter((q) => q.paired);
  const close = (): void => {
    useUi.setState({ quickPrefill: null });
    useUi.getState().openDialog(null);
  };
  const prefill = useUi.getState().quickPrefill;
  const [host, setHost] = useState(prefill?.host ?? '');
  const [port, setPort] = useState(prefill ? String(prefill.port) : '4201');
  const [tls, setTls] = useState(prefill?.tls ?? false);
  const [character, setCharacter] = useState('');
  const [password, setPassword] = useState('');
  // where the world opens: '' = this computer, else a relay's id: the default its relay group sets ("Open new
  // worlds on" in the World manager); relays are not configured here (waypointmu docs/design/27)
  const [relayDefault, setOn] = useState('');
  // localhost and 127.x always open here, whatever the default relay is
  const here = isLoopback(host);
  // a host with a sign-in has the route on the Connect button instead
  const online = onlineHost();
  const signIn = online?.useInfo().relay !== 'ready';
  const [route, pickRoute] = useQuickRoute();
  const chosen = online ? (route === 'direct' ? '' : route) : relayDefault;
  const on = here ? '' : chosen;
  const choice = useRouteChoice(online, here ? 'direct' : route);
  // a paired relay logs in from its own world; the public relay's worlds log in from here
  const held = on !== '' && on !== PUBLIC_VIA;
  const [err, setErr] = useState('');
  const portNum = Number(port);
  const valid = host.trim() !== '' && Number.isInteger(portNum) && portNum > 0 && portNum < 65536;

  useEffect(() => {
    if (!engine) return;
    let live = true;
    void engine
      .connectSettings()
      .then((cs) => {
        if (live && cs.via && useUi.getState().squatters.some((q) => q.id === cs.via && q.paired))
          setOn(cs.via);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine]);

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!engine || !valid) return;
    if (online && on === PUBLIC_VIA && signIn) {
      setErr(`Sign in to use the ${PUBLIC_RELAY}, or choose another route.`);
      online.signIn();
      return;
    }
    try {
      // with a character, TinyFugue's login hook logs in (and logs in again on Reconnect)
      const info = await engine.connect({
        host: host.trim(),
        port: portNum,
        tls,
        ...(on ? { via: on } : {}),
        ...(!held && character.trim() ? { character: character.trim(), password } : {}),
      });
      close();
      showConnected(engine, info); // the world you connected to is the one in front
    } catch (x) {
      setErr(String(x));
    }
  };

  return (
    <Dialog title="Quick connect" onClose={close}>
      <form onSubmit={(e) => void submit(e)} className="form">
        <Field label="Host">
          <input
            data-autofocus
            required
            aria-required="true"
            aria-invalid={!!err || undefined}
            aria-describedby={err ? 'quick-err' : undefined}
            value={host}
            onChange={(e) => setHost(e.target.value)}
            placeholder="mush.example.com"
          />
        </Field>
        <Field label="Port">
          <input value={port} required aria-required="true" inputMode="numeric" aria-invalid={!!err || undefined} aria-describedby={err ? 'quick-err' : undefined} onChange={(e) => setPort(e.target.value)} />
        </Field>
        <label className="check">
          <input type="checkbox" checked={tls} onChange={(e) => setTls(e.target.checked)} />{' '}
          <span title={!can('directConnect') ? 'The relay connects to the game with TLS. Your browser to the relay is always secure.' : undefined}>
            {!can('directConnect') ? 'TLS to game' : 'Use TLS'}
          </span>
        </label>
        {!online && relays.length > 0 && (
          <p className="hint" data-testid="quick-where">
            {here && relayDefault ? 'This address is this computer, so it ' : ''}
            {here && relayDefault ? 'opens on' : 'Opens on'}{' '}
            {on ? <strong>{relays.find((q) => q.id === on)?.name ?? 'a relay'}</strong> : 'this computer'}.{' '}
            <button
              type="button"
              className="link"
              onClick={() => {
                useUi.setState({ quickPrefill: null });
                useUi.getState().openRelays(on || undefined);
              }}
            >
              Change in the World manager
            </button>
          </p>
        )}
        {held ? (
          <p className="hint">
            The relay holds the connection and keeps it while this computer sleeps. To log in there, define
            the world on the relay (its group in the World manager).
          </p>
        ) : (
          <>
            <Field label="Character (optional)">
              <input value={character} autoComplete="off" onChange={(e) => setCharacter(e.target.value)} />
            </Field>
            <Field label="Password (optional)">
              <input
                type="password"
                value={password}
                autoComplete="off"
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
          </>
        )}
        {err && (
          <p role="alert" className="err" id="quick-err">
            {err}
          </p>
        )}
        <div className="actions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          {online && choice ? (
            <>
              {on !== '' && <span className="split-via">via {routeName(on, squatters)}</span>}
              <span className="split">
                <button type="submit" className="primary" disabled={!valid}>
                  Connect now
                </button>
                <RouteMenu
                  host={online}
                  arrow
                  label="Connect through"
                  value={here ? 'direct' : route}
                  onPick={pickRoute}
                  onManage={() => {
                    useUi.setState({ quickPrefill: null });
                    useUi.getState().openRelays();
                  }}
                />
              </span>
            </>
          ) : (
            <button type="submit" className="primary" disabled={!valid}>
              {online ? 'Connect now' : 'Connect'}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}
