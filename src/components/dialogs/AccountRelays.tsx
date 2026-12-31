/** Relays listed in the player's Waypoint Online account, in Manage Relays (hosts with `online.relays`). */
import { useEffect } from 'react';
import type { SquatterConfig } from '../../api/types';
import { certificateDiffers, pairedAs, type AccountRelays } from '../../lib/online';
import { useUi } from '../../state/stores';

/** The account's relays this device has not paired with: nothing when there are none. */
export function AccountRelayList({ relays, onDone }: { relays: AccountRelays; onDone(id: string): void }) {
  const listed = relays.useList();
  const squatters = useUi((s) => s.squatters);
  useEffect(() => relays.refresh(), [relays]);
  const open = listed.filter((l) => !pairedAs(l, squatters));
  if (!open.length) return null;
  return (
    <fieldset className="wm-sec wide">
      <legend>Relays in your account</legend>
      <p className="hint wide">Pair with the passphrase set on the relay. No pairing code is needed.</p>
      <ul className="account-relays wide">
        {open.map((l) => (
          <li key={l.relay}>
            <span>{l.name}</span>
            <button type="button" aria-label={`Pair ${l.name}`} onClick={() => relays.pair(l.relay, { done: onDone })}>
              Pair…
            </button>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

/** For a paired relay: the certificate its listing names is not the one pinned here. */
export function AccountRelayWarning({ relays, relay }: { relays: AccountRelays; relay: SquatterConfig }) {
  const listed = relays.useList();
  if (!certificateDiffers(relay, listed)) return null;
  return (
    <div className="wide">
      <p role="alert" className="err">
        The certificate your account lists for {relay.name} differs from the one this device pinned. It may have been
        renewed or replaced. If you did not expect that, do not pair again.
      </p>
      <button type="button" onClick={() => relays.pair(relay.accountRelay!, { replace: relay.id })}>
        Pair again with the passphrase…
      </button>
    </div>
  );
}
