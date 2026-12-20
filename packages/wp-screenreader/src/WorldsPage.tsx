/*
 * Worlds in the accessible shell: a plain list (Connect or Switch to, Edit, Delete for each world, then Add world) and a short form with
 * only what is needed to play: name, host, port, encryption, character name and password. The standard World manager (groups, relays, login
 * templates, scripting limits, themes) is in the standard window.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { WorldConfig } from '@common/api/types';
import { DEFAULT_TEMPLATE, Dialog, announce, blank, showConnected, useControllerRef, useSessions, useUi, validateWorld } from './deps';
import { say as words, useLevel } from './strings';

export function WorldsPage() {
  useLevel(); // the words follow the Verbosity setting
  const engine = useUi((s) => s.engine);
  const worlds = useUi((s) => s.worlds);
  const sessions = useSessions((s) => s.sessions);
  const controller = useControllerRef();
  const [q, setQ] = useState('');
  const [form, setForm] = useState<{ draft: WorldConfig; isNew: boolean; password: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const id = useId();
  const nameBox = useRef<HTMLInputElement>(null);
  const addBtn = useRef<HTMLButtonElement>(null);
  const say = (t: string): void => {
    setStatus(t);
    announce(t);
  };

  useEffect(() => {
    if (!engine) return;
    void engine.listWorlds().then((w) => useUi.getState().setWorlds(w)).catch(() => undefined);
  }, [engine]);
  useEffect(() => {
    if (form) nameBox.current?.focus();
  }, [form === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return [...worlds].filter((w) => !t || `${w.name} ${w.host}`.toLowerCase().includes(t)).sort((a, b) => a.name.localeCompare(b.name));
  }, [worlds, q]);
  const openSession = (w: WorldConfig): string | undefined => Object.values(sessions).find((s) => s.worldId === w.id && s.state !== 'ended')?.id;

  const refresh = async (): Promise<void> => {
    if (engine) useUi.getState().setWorlds(await engine.listWorlds());
  };
  const close = (): void => {
    setForm(null);
    setErr('');
    requestAnimationFrame(() => addBtn.current?.focus());
  };
  const connect = (w: WorldConfig): void => {
    const open = openSession(w);
    if (open) {
      controller?.switchTo(open);
      if (words('sh.switched')) announce(words('sh.switched', { name: w.name }));
      useUi.getState().openDialog(null);
      return;
    }
    if (!engine) return;
    if (words('sh.connecting', { name: w.name })) announce(words('sh.connecting', { name: w.name }));
    useUi.getState().openDialog(null);
    void engine
      .connect({ worldId: w.id })
      .then((info) => {
        showConnected(engine, info);
        if (words('sh.switched')) announce(words('sh.switched', { name: w.name }));
      })
      .catch((e: unknown) => useUi.getState().toast('error', String(e instanceof Error ? e.message : e)));
  };
  const save = async (e: FormEvent, thenConnect: boolean): Promise<void> => {
    e.preventDefault();
    if (!form || !engine) return;
    const w: WorldConfig = { ...form.draft, name: form.draft.name.trim(), host: form.draft.host.trim(), port: Number(form.draft.port) };
    if (w.login) w.login = { ...w.login, charName: (w.login.charName ?? '').trim(), template: w.login.template || DEFAULT_TEMPLATE };
    const bad = validateWorld(w, worlds);
    if (bad) {
      setErr(bad);
      announce(words('wp.notsaved', { why: bad }));
      return;
    }
    try {
      const saved = await engine.saveWorld(w);
      if (form.password) await engine.setWorldPassword(saved.id, form.password);
      await refresh();
      say(`Saved ${saved.name}.`);
      close();
      if (thenConnect) connect(saved);
    } catch (x) {
      const m = x instanceof Error ? x.message : String(x);
      setErr(m);
      announce(words('wp.notsaved', { why: m }));
    }
  };
  const set = (p: Partial<WorldConfig>): void => setForm((f) => (f ? { ...f, draft: { ...f.draft, ...p } } : f));

  return (
    <Dialog title="Saved worlds" onClose={() => useUi.getState().openDialog(null)} size="large" className="a11y-worlds" describedBy={words('wp.desc') ? `${id}-d` : undefined}>
      {words('wp.desc') && <p id={`${id}-d`} className="sr-only">{words('wp.desc')}</p>}
      <p className="am-status" data-testid="worlds-status">{status || words('wp.status')}</p>
      {!form && (
        <>
          <label htmlFor={`${id}-q`}>{words('wp.find')}</label>
          <input id={`${id}-q`} type="search" value={q} onChange={(e) => setQ(e.target.value)} />
          {list.length === 0 ? (
            <p>{worlds.length === 0 ? words('wp.empty') : words('wp.nomatch')}</p>
          ) : (
            <ul className="am-list" aria-label="Saved worlds">
              {list.map((w) => {
                const open = openSession(w);
                return (
                  <li key={w.id}>
                    <p>
                      {words('wp.row', { name: w.name, host: w.host, port: w.port, tls: w.tls ? words('wp.tls') : '', open: open ? words('wp.open') : '' })}
                    </p>
                    <button type="button" onClick={() => connect(w)}>
                      {open ? `Switch to: ${w.name}` : `Connect: ${w.name}`}
                    </button>{' '}
                    <button type="button" onClick={() => { setErr(''); setForm({ draft: { ...w, login: w.login ?? { template: DEFAULT_TEMPLATE, charName: '', hasPassword: false } }, isNew: false, password: '' }); }}>
                      Edit: {w.name}
                    </button>{' '}
                    {confirm === w.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            void engine?.deleteWorld(w.id).then(refresh).then(() => { setConfirm(null); say(`Deleted ${w.name}.`); addBtn.current?.focus(); }).catch((x: unknown) => say(`Could not delete ${w.name}: ${String(x)}`));
                          }}
                        >
                          Yes, delete: {w.name}
                        </button>{' '}
                        <button type="button" onClick={() => setConfirm(null)}>Keep: {w.name}</button>
                      </>
                    ) : (
                      <button type="button" onClick={() => setConfirm(w.id)}>Delete: {w.name}</button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <button ref={addBtn} type="button" onClick={() => { setErr(''); setForm({ draft: blank(), isNew: true, password: '' }); }}>
            {words('wp.add')}
          </button>
        </>
      )}
      {form && (
        <form aria-labelledby={`${id}-fh`} onSubmit={(e) => void save(e, false)} noValidate>
          <h3 id={`${id}-fh`}>{form.isNew ? words('wp.add') : `Edit ${form.draft.name}`}</h3>
          <div className="am-field">
            <label htmlFor={`${id}-name`}>Name</label>
            <input ref={nameBox} id={`${id}-name`} type="text" value={form.draft.name} onChange={(e) => set({ name: e.target.value })} aria-invalid={err ? true : undefined} aria-describedby={err ? `${id}-err` : undefined} />
          </div>
          <div className="am-field">
            <label htmlFor={`${id}-host`}>{words('wp.host')}</label>
            <input id={`${id}-host`} type="text" value={form.draft.host} onChange={(e) => set({ host: e.target.value })} />
          </div>
          <div className="am-field">
            <label htmlFor={`${id}-port`}>Port</label>
            <input id={`${id}-port`} type="number" min={1} max={65535} value={form.draft.port} onChange={(e) => set({ port: Number(e.target.value) })} />
          </div>
          <label className="am-check">
            <input type="checkbox" checked={form.draft.tls} onChange={(e) => set({ tls: e.target.checked })} /> {words('wp.tlsbox')}
          </label>
          <div className="am-field">
            <label htmlFor={`${id}-char`}>Character name</label>
            <input id={`${id}-char`} type="text" value={form.draft.login?.charName ?? ''} onChange={(e) => set({ login: { template: form.draft.login?.template || DEFAULT_TEMPLATE, hasPassword: form.draft.login?.hasPassword ?? false, charName: e.target.value } })} aria-describedby={words('wp.charhint') ? `${id}-char-h` : undefined} />
            {words('wp.charhint') && <span id={`${id}-char-h`} className="hint">{words('wp.charhint')}</span>}
          </div>
          <div className="am-field">
            <label htmlFor={`${id}-pw`}>Password</label>
            <input id={`${id}-pw`} type="password" autoComplete="off" value={form.password} onChange={(e) => setForm((f) => (f ? { ...f, password: e.target.value } : f))} aria-describedby={words(form.draft.login?.hasPassword ? 'wp.pwhas' : 'wp.pwnew') ? `${id}-pw-h` : undefined} />
            {words(form.draft.login?.hasPassword ? 'wp.pwhas' : 'wp.pwnew') && <span id={`${id}-pw-h`} className="hint">{words(form.draft.login?.hasPassword ? 'wp.pwhas' : 'wp.pwnew')}</span>}
          </div>
          {err && <p id={`${id}-err`} role="alert" className="am-error">{err}</p>}
          <button type="submit">Save world</button>{' '}
          <button type="button" onClick={(e) => void save(e as unknown as FormEvent, true)}>Save and connect</button>{' '}
          <button type="button" onClick={close}>Cancel</button>
        </form>
      )}
    </Dialog>
  );
}
