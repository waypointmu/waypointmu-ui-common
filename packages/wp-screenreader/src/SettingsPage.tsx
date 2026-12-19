/*
 * Preferences in the accessible shell: ONE page, not the standard multi-section dialog. A search field ("Find a setting"), a
 * "Jump to a section" list, native controls only, one sentence of help tied to every control (aria-describedby), every change applied
 * at once and said ("Batching interval set to 150 milliseconds."), and "Reset this section" with a confirmation. The settings live in
 * the same stores as the standard Preferences (settingsModel.ts), so both windows always agree.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { SECTION_ORDER, SECTION_TITLES, buildRows } from './settingsModel';
import type { Row, SectionKey } from './settingsModel';
import { Dialog, announce, openManager, useA11y, useSettings, useUi } from './deps';

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

function Control({ row, say }: { row: Exclude<Row, { kind: 'note' } | { kind: 'action' }>; say(t: string): void }) {
  const id = `set-${row.id}`;
  const hid = `${id}-h`;
  // re-render when either store changes (the standard Preferences, the manager and this page share them)
  useSettings((s) => s.settings);
  useA11y();
  if (row.kind === 'bool')
    return (
      <div className="set-row">
        <label htmlFor={id}>
          <input id={id} type="checkbox" checked={row.get()} aria-describedby={hid} onChange={(e) => { row.set(e.target.checked); say(row.said(e.target.checked)); }} /> {row.label}
        </label>
        <p id={hid} className="hint">{row.help}</p>
      </div>
    );
  if (row.kind === 'number')
    return (
      <div className="set-row">
        <label htmlFor={id}>{row.label}</label>
        <input
          id={id}
          type="number"
          min={row.min}
          max={row.max}
          value={row.get()}
          aria-describedby={hid}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (e.target.value.trim() !== '' && Number.isFinite(n)) row.set(n);
          }}
          onBlur={() => say(`${row.label} set to ${row.get()} ${row.unit}.`)}
        />
        <p id={hid} className="hint">{row.help} From {row.min} to {row.max}.</p>
      </div>
    );
  if (row.kind === 'text')
    return (
      <div className="set-row">
        <label htmlFor={id}>{row.label}</label>
        <input id={id} type="text" value={row.get()} aria-describedby={hid} onChange={(e) => row.set(e.target.value)} onBlur={() => say(`${row.label} saved.`)} />
        <p id={hid} className="hint">{row.help}</p>
      </div>
    );
  const opts = row.options();
  return (
    <div className="set-row">
      <label htmlFor={id}>{row.label}</label>
      <select id={id} value={row.get()} aria-describedby={hid} onChange={(e) => { row.set(e.target.value); say(`${row.label} set to ${e.target.selectedOptions[0]?.text}.`); }}>
        {opts.map(([v, l]) => (
          <option key={v} value={v}>{l}</option>
        ))}
      </select>
      <p id={hid} className="hint">{row.help}</p>
    </div>
  );
}

export function SettingsPage() {
  const engine = useUi((s) => s.engine);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [confirm, setConfirm] = useState<SectionKey | null>(null);
  const descId = useId();
  const confirmRef = useRef<HTMLButtonElement>(null);
  const say = (t: string): void => {
    setStatus(t);
    announce(t);
  };
  const rows = buildRows({
    checkForUpdates: () => {
      say('Checking for updates.');
      void engine
        ?.checkForUpdate?.()
        .then((i) => say(i && (i as { available?: boolean }).available ? 'An update is available. It is in Preferences, Updates, in the standard window.' : 'You have the newest version.'))
        .catch((e: unknown) => say(`The update check failed: ${String(e instanceof Error ? e.message : e)}`));
    },
    openAbout: () => useUi.getState().openDialog('about'),
    openManager: () => openManager(),
  });
  const term = q.trim().toLowerCase();
  const match = (r: Row): boolean => !term || term.split(/\s+/).every((p) => `${r.label} ${r.help} ${r.words ?? ''} ${SECTION_TITLES[r.section]}`.toLowerCase().includes(p));
  const shown = rows.filter(match);
  const sections = SECTION_ORDER.filter((s) => shown.some((r) => r.section === s));
  const jump = (s: SectionKey): void => document.getElementById(`set-h-${s}`)?.focus();
  useEffect(() => {
    if (confirm) confirmRef.current?.focus();
  }, [confirm]);
  const resettable = useMemo(() => new Set(rows.filter((r) => r.kind !== 'note' && r.kind !== 'action').map((r) => r.section)), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Dialog title="Preferences" onClose={() => useUi.getState().openDialog(null)} size="large" className="a11y-settings" describedBy={descId}>
      <p id={descId}>Every setting on one page. Find a setting by typing, or use the list to jump to a section. Changes apply at once.</p>
      <p className="am-status" data-testid="settings-status">{status || 'No changes yet.'}</p>
      <label htmlFor="set-find">Find a setting</label>
      <input id="set-find" type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-describedby="set-count" />
      <p id="set-count" className="hint" role="status">
        {term ? (shown.length === 0 ? 'No setting matches.' : `${plural(shown.length, 'setting')} match.`) : `${plural(rows.length, 'setting')}.`}
      </p>
      <nav aria-label="Jump to a section">
        <h3>Jump to a section</h3>
        <ul className="am-jump">
          {sections.map((s) => (
            <li key={s}>
              <a href={`#set-h-${s}`} onClick={(e) => { e.preventDefault(); jump(s); }}>{SECTION_TITLES[s]}</a>
            </li>
          ))}
        </ul>
      </nav>
      {sections.map((s) => (
        <section key={s} aria-labelledby={`set-h-${s}`} className="am-section">
          <h3 id={`set-h-${s}`} tabIndex={-1}>{SECTION_TITLES[s]}</h3>
          {shown
            .filter((r) => r.section === s)
            .map((r) =>
              r.kind === 'note' ? (
                <div key={r.id} className="set-row">
                  <p><strong>{r.label}.</strong> {r.help}</p>
                </div>
              ) : r.kind === 'action' ? (
                <div key={r.id} className="set-row">
                  <p id={`set-${r.id}-h`} className="hint">{r.help}</p>
                  <button type="button" aria-describedby={`set-${r.id}-h`} onClick={r.run}>{r.button}</button>
                </div>
              ) : (
                <Control key={r.id} row={r} say={say} />
              ),
            )}
          {resettable.has(s) && !term &&
            (confirm === s ? (
              <p role="group" aria-label={`Confirm: reset ${SECTION_TITLES[s]}`}>
                Put every setting in {SECTION_TITLES[s]} back to its default?{' '}
                <button
                  ref={confirmRef}
                  type="button"
                  onClick={() => {
                    for (const r of rows) if (r.section === s && r.kind !== 'note' && r.kind !== 'action') r.reset();
                    setConfirm(null);
                    say(`${SECTION_TITLES[s]} is back to its defaults.`);
                  }}
                >
                  Yes, reset {SECTION_TITLES[s]}
                </button>{' '}
                <button type="button" onClick={() => setConfirm(null)}>No, keep these settings</button>
              </p>
            ) : (
              <button type="button" onClick={() => setConfirm(s)}>Reset section: {SECTION_TITLES[s]}</button>
            ))}
        </section>
      ))}
    </Dialog>
  );
}
