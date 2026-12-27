import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Dialog } from './Dialog';
import { useUi } from '../../state/stores';
import type { EngineAPI, TrustSettings } from '../../api/types';
import './trust.css';

/** A change waiting for the player's yes. */
interface Pending {
  question: string;
  detail: string;
  label: string;
  run(engine: EngineAPI): Promise<void>;
}

const day = (t?: string): string => (t ? new Date(t).toLocaleDateString() : '');
const errText = (e: unknown): string => String(e instanceof Error ? e.message : e).replace(/^Error: /, '');

/**
 * What packages and connections trust, and forgetting it. Only the player uses this window: nothing here is
 * offered to scripts, packages or tools. Every change asks first.
 */
export function TrustDialog() {
  const engine = useUi((s) => s.engine);
  const [t, setT] = useState<TrustSettings | null>(null);
  const [err, setErr] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);

  const load = useCallback(async (): Promise<void> => {
    if (engine) setT(await engine.trustSettings());
  }, [engine]);
  useEffect(() => {
    void load().catch((e: unknown) => setErr(errText(e)));
  }, [load]);

  const work = async (f: (engine: EngineAPI) => Promise<void>): Promise<void> => {
    if (!engine) return;
    setBusy(true);
    setErr('');
    setWarnings([]);
    try {
      await f(engine);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const refresh = (): void =>
    void work(async (en) => {
      const r = await en.refreshTrust();
      setT(r.settings);
      setWarnings(r.warnings);
    });
  const confirmed = (p: Pending): void => {
    setPending(null);
    void work(async (en) => {
      // what is shown is read again whether or not the change went through
      try {
        await p.run(en);
      } finally {
        await load();
      }
    });
  };

  const action = (p: Pending, about: string): ReactNode => (
    <button type="button" disabled={busy} aria-label={`${p.label} ${about}`} onClick={() => setPending(p)}>
      {p.label}
    </button>
  );
  const forget = (about: string, detail: string, run: Pending['run'], label = 'Forget'): ReactNode =>
    action({ question: `${label} ${about}?`, detail, label, run }, about);

  const moved = t?.names.filter((n) => n.movedFrom) ?? [];

  return (
    <>
      <Dialog title="Package trust" onClose={() => useUi.getState().openDialog(null)} size="large">
        <div className="trust">
          {!t && !err && <p aria-busy="true">Reading…</p>}
          {err && (
            <p role="alert" className="err">
              {err}
            </p>
          )}
          {warnings.length > 0 && (
            <ul role="status" className="err">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          {t && (
            <>
              <Section title="Trust list" empty="">
                {t.roots.length === 0 ? (
                  <p>No root key is in use, so nothing is certified.</p>
                ) : (
                  <p>
                    {t.list.expired ? (
                      <strong>
                        {t.list.present ? 'The trust list cannot be relied on.' : 'No trust list has been accepted.'} Packages
                        ask before they run on a certificate.
                      </strong>
                    ) : (
                      'Current.'
                    )}{' '}
                    {t.list.present && (
                      <span className="dim">
                        Number {t.list.sequence}
                        {t.list.generated && `, made ${day(t.list.generated)}`}
                        {t.list.expires && `, ${t.list.expired ? 'expired' : 'good until'} ${day(t.list.expires)}`}.
                      </span>
                    )}
                  </p>
                )}
                {t.list.problem && <p className="err">{t.list.problem}</p>}
                {t.developer && <p>Developer mode is on: unsigned package files may run code.</p>}
                <button type="button" onClick={refresh} disabled={busy}>
                  {busy ? 'Working…' : 'Refresh now'}
                </button>
              </Section>

              <Section title="Names that changed hands" empty={moved.length === 0 ? 'None.' : ''}>
                <ul>
                  {moved.map((n) => (
                    <li key={n.namespace}>
                      <div>
                        <strong>{n.namespace}</strong> was <code>{n.movedFrom}</code>, now <code>{n.keyId}</code>
                      </div>
                      {action(
                        {
                          question: `Accept the new holder of ${n.namespace}?`,
                          detail: `Packages under ${n.namespace} from the key ${n.keyId} are then treated as coming from the holder of the name. Accept only if you know why it changed.`,
                          label: 'Accept',
                          run: (en) => en.acceptName(n.namespace, n.keyId),
                        },
                        n.namespace,
                      )}
                    </li>
                  ))}
                </ul>
              </Section>

              <Section title="Root keys" empty={t.roots.length === 0 ? 'None.' : ''}>
                <ul>
                  {t.roots.map((r) => (
                    <li key={`${r.version} ${r.keyId}`}>
                      <div>
                        <code>{r.keyId}</code>
                        <div className="dim">
                          Version {r.version}, from {r.from === 'built-in' ? 'the client' : r.from === 'repository' ? 'a repository' : r.from}
                          {r.expires && `, expires ${day(r.expires)}`}
                          {r.reserved.length > 0 && `. Reserves ${r.reserved.join(', ')}`}
                        </div>
                      </div>
                      {r.from === 'repository.json' &&
                        forget(
                          `root key ${r.keyId}`,
                          'The key is taken out of repository.json. Packages certified under it are no longer certified.',
                          (en) => en.removeConfiguredRoot(r.keyId),
                          'Remove',
                        )}
                    </li>
                  ))}
                </ul>
              </Section>

              <Section title="Remembered about roots" empty={t.remembered.length === 0 ? 'Nothing.' : ''}>
                <ul>
                  {t.remembered.map((m) => (
                    <li key={m.id}>
                      <div>
                        <code>{m.id}</code>
                        <div className="dim">
                          {m.current ? 'The root in use. ' : ''}List number {m.sequence}
                        </div>
                      </div>
                      {forget(
                        `what is remembered of root ${m.id}`,
                        'Its trust list, the holders of names and its revocations are dropped. An older list, including one without a revocation, is then accepted again. Do this only if you were told to.',
                        (en) => en.forgetRoot(m.id),
                      )}
                    </li>
                  ))}
                </ul>
              </Section>

              <Section title="Repositories" empty={t.repositories.length === 0 ? 'None added.' : ''}>
                <ul>
                  {t.repositories.map((r) => (
                    <li key={r.name}>
                      <div>
                        <strong>{r.name}</strong> <span className="dim">{r.location}</span>
                        <div className="dim">
                          {[r.trust_code && 'its code is trusted', r.unverified && 'not verified', r.disabled && 'off']
                            .filter(Boolean)
                            .join(', ')}
                        </div>
                      </div>
                      {forget(
                        `repository ${r.name}`,
                        'It is no longer read. Packages installed from it stay.',
                        (en) => en.forgetRepository(r.name),
                      )}
                    </li>
                  ))}
                </ul>
              </Section>

              <Section title="Games" empty={t.games.length === 0 ? 'None.' : ''}>
                <ul>
                  {t.games.map((g) => (
                    <li key={g.origin}>
                      <div>
                        <strong>{g.origin}</strong> <span className="dim">{g.trusted ? 'trusted' : 'key remembered'}</span>
                        {g.originKey && (
                          <div>
                            <code>{g.originKey}</code>
                          </div>
                        )}
                      </div>
                      {forget(
                        `game ${g.origin}`,
                        'Its packages ask again, and whatever key it shows next is remembered as new.',
                        (en) => en.forgetGame(g.origin),
                      )}
                    </li>
                  ))}
                </ul>
              </Section>

              <Section title="Package files" empty={t.files.length === 0 ? 'No author is trusted.' : ''}>
                <ul>
                  {t.files.map((f) => (
                    <li key={f.id}>
                      <div>
                        <strong>{f.id}</strong> <code>{f.keyId}</code>
                      </div>
                      {forget(`the author of ${f.id}`, 'The next file of this package asks again.', (en) => en.forgetTrustedFile(f.id))}
                    </li>
                  ))}
                </ul>
              </Section>

              <Section title="Revocations" empty={t.revoked.length === 0 ? 'None.' : ''}>
                <ul>
                  {t.revoked.map((r) => (
                    <li key={`${r.keyId} ${r.effective} ${r.by}`}>
                      <div>
                        <code>{r.keyId}</code>
                        <div className="dim">
                          {r.game ? "A game's key. " : ''}
                          {r.reason || 'No reason given'}, from {day(r.effective)}, by {r.by}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </Section>

              <Section title="Accepted certificates" empty={t.certificates.length === 0 ? 'None.' : ''}>
                <ul>
                  {t.certificates.map((c) => {
                    const at = `${c.host ?? ''}:${c.port ?? ''}`;
                    return (
                      <li key={`${at} ${c.fingerprint}`}>
                        <div>
                          <strong>{at}</strong> <span className="dim">accepted {day(c.added)}</span>
                          <div>
                            <code>{c.fingerprint}</code>
                          </div>
                        </div>
                        {forget(
                          `the certificate of ${at}`,
                          'The next connection checks the certificate again, and asks if it does not verify.',
                          (en) => en.forgetCertificate(c.host ?? '', c.port ?? ''),
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Section>
            </>
          )}
        </div>
      </Dialog>
      {pending && (
        <Dialog title="Please confirm" onClose={() => setPending(null)} size="small">
          <p>{pending.question}</p>
          <p>{pending.detail}</p>
          <div className="actions">
            <button type="button" data-autofocus onClick={() => setPending(null)}>
              Cancel
            </button>
            <button type="button" className="primary" onClick={() => confirmed(pending)}>
              {pending.label}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

function Section({ title, empty, children }: { title: string; empty: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3>{title}</h3>
      {empty ? <p className="dim">{empty}</p> : children}
    </section>
  );
}
