// One dialog for every package a game offers at once (the owner's batching request): the engine
// still asks one install question per offer, with every signature, key and trust check unchanged;
// this only lists the pending questions together, ticks them, and answers each one in turn.
// Nothing here decides trust: a row's Yes is exactly the answer its own question would have got.
import { useMemo } from 'react';
import { create } from 'zustand';
import { Dialog } from './Dialog';
import { useUi } from '../../state/stores';
import type { PackageConsent } from '../../api/mudlet';
import { usePackageConsents } from './PackageDialogs';

export interface OfferRow {
  q: PackageConsent;
  /** "Look Federation" */
  name: string;
  id: string;
  version: string;
  /** "Update", "Install", ... */
  verb: string;
  replaces: string;
  trust: string;
  deps: string[];
  /** packages whose code or install this one needs first */
  needs: string[];
  /** warnings shown as markers, each a short word and its full text */
  marks: { key: 'signer' | 'rights' | 'http' | 'other'; short: string; text: string }[];
}

const TITLE = /^(Install|Update|Go back to an older)\s+"(.*)"\s+(\S+)\s+\((.+?)\)\s+in\s/;

/** Reads a install question (title and bullet lines the engine writes in std_install.go and offers.go). */
export function parseOffer(q: PackageConsent): OfferRow {
  const m = TITLE.exec(q.title);
  const lines = q.lines ?? [];
  const row: OfferRow = {
    q,
    name: m?.[2] ?? q.name,
    id: m?.[4] ?? q.name,
    version: m?.[3] ?? '',
    verb: m?.[1] ?? 'Install',
    replaces: '',
    trust: '',
    deps: [],
    needs: [],
    marks: [],
  };
  let rights = '';
  for (const l of lines) {
    let r: RegExpExecArray | null;
    if ((r = /^Replaces version (.+)$/.exec(l))) row.replaces = r[1] ?? '';
    else if ((r = /^Signed with key (\S+) \((.*)\)$/.exec(l))) row.trust = `signed ${r[1]}… (${r[2]})`;
    else if (/^Not signed/.test(l)) row.trust = l;
    else if ((r = /^Also installs (\S+)/.exec(l))) {
      row.deps.push(r[1] ?? '');
      row.needs.push(r[1] ?? '');
    } else if ((r = /^(\S+) uses the code of (.+), which runs/.exec(l))) row.needs.push(...(r[2] ?? '').split(' and '));
    else if (/^May ask to /.test(l) && !/\(already allowed\)/.test(l)) rights += (rights ? '\n' : '') + l;
    else if (/plain http/i.test(l)) row.marks.push({ key: 'http', short: 'plain http', text: l });
  }
  const warn = q.warn ?? '';
  if (rights) row.marks.push({ key: 'rights', short: 'new rights', text: rights });
  if (/KEY CHANGED|Nobody you trust|SOMEONE ELSE|NOT run|^Not signed/.test(warn) || /^Not signed/.test(row.trust))
    row.marks.push({ key: 'signer', short: 'new signer', text: warn || row.trust });
  else if (warn) row.marks.push({ key: 'other', short: 'warning', text: warn });
  return row;
}

/** The order to answer in: what a package needs goes first (core before looks); otherwise the order they arrived in. */
export function installOrder(rows: OfferRow[]): OfferRow[] {
  const left = [...rows];
  const out: OfferRow[] = [];
  const ids = new Set(rows.map((r) => r.id));
  while (left.length) {
    const i = left.findIndex((r) => r.needs.every((n) => !ids.has(n) || n === r.id || out.some((o) => o.id === n)));
    out.push(...left.splice(i < 0 ? 0 : i, 1)); // a cycle: arrival order
  }
  return out;
}

export interface RowState {
  state: 'installing' | 'done' | 'failed' | 'declined';
  error?: string;
}

interface BatchStore {
  ticks: Record<number, boolean>;
  open: number | null;
  status: Record<number, RowState>;
  kept: Record<number, PackageConsent>;
  running: boolean;
  setTick(id: number, on: boolean): void;
  setAll(ids: number[], on: boolean): void;
  open_(id: number | null): void;
  reset(): void;
}

export const useOfferBatch = create<BatchStore>((set, get) => ({
  ticks: {},
  open: null,
  status: {},
  kept: {},
  running: false,
  setTick: (id, on) => set({ ticks: { ...get().ticks, [id]: on } }),
  setAll: (ids, on) => set({ ticks: { ...get().ticks, ...Object.fromEntries(ids.map((i) => [i, on])) } }),
  open_: (id) => set({ open: id }),
  reset: () => set({ ticks: {}, open: null, status: {}, kept: {}, running: false }),
}));

/** The offers a batch dialog lists now: the waiting install questions of one game session. */
export function batchOffers(queue: PackageConsent[], deferred: number[]): PackageConsent[] {
  const first = queue.find((x) => x.offer && !x.question && !deferred.includes(x.id));
  if (!first) return [];
  const sess = first.session ?? first.world;
  return queue.filter((x) => x.offer && !x.question && !deferred.includes(x.id) && (x.session ?? x.world) === sess);
}

const bytes = (n: number): string =>
  n >= 1 << 20 ? `${(n / (1 << 20)).toFixed(1)} MiB` : n >= 1024 ? `${(n / 1024).toFixed(1)} KiB` : `${n} bytes`;

const errText = (e: unknown): string => String(e instanceof Error ? e.message : e).replace(/^Error: /, '');

export function BatchOffersDialog() {
  const engine = useUi((s) => s.engine);
  const queue = usePackageConsents((s) => s.queue);
  const deferred = usePackageConsents((s) => s.deferred);
  const { ticks, open, status, kept, running } = useOfferBatch();
  const live = useMemo(() => batchOffers(queue, deferred), [queue, deferred]);
  const rows = useMemo(() => {
    const byId = new Map<number, PackageConsent>();
    for (const q of Object.values(kept)) byId.set(q.id, q);
    for (const q of live) byId.set(q.id, q);
    return [...byId.values()].map(parseOffer);
  }, [live, kept]);
  const failedOnly = rows.length > 0 && rows.every((r) => status[r.q.id]?.state === 'failed' || status[r.q.id]?.state === 'done');
  const tick = (id: number): boolean => ticks[id] ?? true; // everything is ticked by default
  const actionable = rows.filter((r) => !status[r.q.id]);
  const chosen = actionable.filter((r) => tick(r.q.id));
  const total = chosen.reduce((n, r) => n + r.q.size, 0);
  const attention = chosen.filter((r) => r.marks.length > 0);
  const kinds = [...new Set(attention.flatMap((r) => r.marks.map((m) => m.short)))];
  const openRow = rows.find((r) => r.q.id === open);

  const close = (): void => {
    if (running) return;
    if (failedOnly) {
      useOfferBatch.getState().reset();
      return;
    }
    // closing decides nothing: the questions wait behind the world's banner (Review)
    for (const r of actionable) usePackageConsents.getState().later(r.q.id);
  };

  const run = async (): Promise<void> => {
    if (!engine || running) return;
    const take = installOrder(chosen);
    const skip = actionable.filter((r) => !tick(r.q.id));
    useOfferBatch.setState({ running: true, kept: Object.fromEntries(rows.map((r) => [r.q.id, r.q])) });
    const mark = (id: number, s: RowState): void =>
      useOfferBatch.setState({ status: { ...useOfferBatch.getState().status, [id]: s } });
    for (const r of take) {
      mark(r.q.id, { state: 'installing' });
      try {
        usePackageConsents.getState().remove(r.q.id);
        await engine.answerPackageConsent(r.q.id, true);
        mark(r.q.id, { state: 'done' });
      } catch (e) {
        mark(r.q.id, { state: 'failed', error: errText(e) });
      }
    }
    // unticked ones are declined, as the single question's No would
    for (const r of skip) {
      usePackageConsents.getState().remove(r.q.id);
      await engine.answerPackageConsent(r.q.id, false).catch(() => undefined);
    }
    const st = useOfferBatch.getState().status;
    const bad = Object.values(st).some((s) => s.state === 'failed');
    if (!bad) useOfferBatch.getState().reset();
    else
      useOfferBatch.setState({
        running: false,
        kept: Object.fromEntries(Object.entries(useOfferBatch.getState().kept).filter(([id]) => st[Number(id)])),
      });
  };

  const never = async (): Promise<void> => {
    if (!engine || running) return;
    const worlds = useUi.getState().worlds;
    const q0 = actionable[0]?.q;
    const w = worlds.find((x) => x.id === q0?.world || x.name === q0?.world);
    for (const r of actionable) {
      usePackageConsents.getState().remove(r.q.id);
      await engine.answerPackageConsent(r.q.id, false).catch(() => undefined);
    }
    if (w) await engine.saveWorld({ ...w, mudletPush: 'never' }).catch(() => undefined);
    else useUi.getState().toast('error', 'Declined these packages; set “Packages a game offers” to Never in the world’s settings.');
    useOfferBatch.getState().reset();
  };

  const label = (r: OfferRow): string =>
    `${r.name} ${r.version}${r.replaces ? ` (replaces ${r.replaces})` : ''}`.trim();

  return (
    <Dialog
      title={`The game offers ${rows.length} packages`}
      onClose={close}
      wide
      footer={
        failedOnly ? (
          <button type="button" className="primary" onClick={close}>
            Close
          </button>
        ) : (
          <>
            <button type="button" onClick={() => void never()} disabled={running}>
              Never for this game
            </button>
            <button type="button" onClick={close} disabled={running}>
              Not now
            </button>
            <button
              type="button"
              className="primary"
              disabled={running || chosen.length === 0}
              onClick={() => void run()}
            >
              {chosen.length === actionable.length ? `Accept all (${chosen.length})` : `Install selected (${chosen.length})`}
            </button>
          </>
        )
      }
    >
      <div className="pkg-consent" data-testid="package-batch">
        {!failedOnly && (
          <p>
            <button type="button" onClick={() => useOfferBatch.getState().setAll(actionable.map((r) => r.q.id), true)} disabled={running}>
              Select all
            </button>{' '}
            <button type="button" onClick={() => useOfferBatch.getState().setAll(actionable.map((r) => r.q.id), false)} disabled={running}>
              Select none
            </button>
          </p>
        )}
        <ul className="pkg-batch-rows" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {rows.map((r) => {
            const st = status[r.q.id];
            return (
              <li key={r.q.id} data-testid="batch-row" style={{ margin: '4px 0' }}>
                <label>
                  <input
                    type="checkbox"
                    checked={st ? st.state !== 'declined' && st.state !== 'failed' : tick(r.q.id)}
                    disabled={!!st || running}
                    onChange={(e) => useOfferBatch.getState().setTick(r.q.id, e.target.checked)}
                  />{' '}
                  <strong>{label(r)}</strong> <span className="dim">{r.id !== r.name ? r.id : ''}</span>
                </label>{' '}
                <span className="dim">
                  {r.verb} · {bytes(r.q.size)} · {r.trust || r.q.source}
                </span>
                {r.deps.length > 0 && <span className="dim"> · also installs {r.deps.join(', ')}</span>}{' '}
                {r.marks.map((m) => (
                  <span key={m.key} className="pkg-warn" role="note" title={m.text} style={{ padding: '0 6px', marginRight: 4 }}>
                    {m.short}
                  </span>
                ))}
                {st && (
                  <span role="status" className={st.state === 'failed' ? 'pkg-warn' : 'dim'} style={{ marginLeft: 6 }}>
                    {st.state === 'installing' ? 'installing…' : st.state === 'done' ? 'installed' : st.state === 'failed' ? `failed: ${st.error}` : 'declined'}
                  </span>
                )}{' '}
                <button
                  type="button"
                  aria-expanded={open === r.q.id}
                  onClick={() => useOfferBatch.getState().open_(open === r.q.id ? null : r.q.id)}
                >
                  Details
                </button>
                {openRow?.q.id === r.q.id && (
                  <ul className="pkg-lines" data-testid="batch-details">
                    {r.q.warn && <li>{r.q.warn}</li>}
                    {r.q.lines.map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                    <li>From: {r.q.source}</li>
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        {!failedOnly && (
          <>
            <p data-testid="batch-total">
              {chosen.length} of {actionable.length} selected · total download {bytes(total)}
            </p>
            {attention.length > 0 && (
              <p className="pkg-warn" role="alert" data-testid="batch-attention">
                {attention.length} of these need your attention: {kinds.join(' / ')}. Details shows what each one asks.
              </p>
            )}
            <p className="hint">Closing this dialog decides nothing: Review, above the game’s text, brings it back.</p>
          </>
        )}
      </div>
    </Dialog>
  );
}
