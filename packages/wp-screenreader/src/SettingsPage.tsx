/*
 * Preferences in the accessible shell: ONE page, not the standard multi-section dialog. A search field ("Find a setting"), a
 * "Jump to a section" list, native controls only, one sentence of help tied to every control (aria-describedby), every change applied
 * at once and said ("Batching interval set to 150 milliseconds."), and "Reset this section" with a confirmation. The settings live in
 * the same stores as the standard Preferences (settingsModel.ts), so both windows always agree.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { SECTION_ORDER, SECTION_TITLES, buildRows } from './settingsModel';
import type { Row, SectionKey } from './settingsModel';
import { ACTIVITY_TEMPLATE, Dialog, WORLD_FREQS, WORLD_FREQ_LABEL, announce, openManager, renderTemplate, useA11y, useFilters, useSettings, useUi, validateTemplate } from './deps';
import { say as words, useLevel } from './strings';
import type { Level } from '@common/a11y/verbosity';
import { COUNT_DEBOUNCE_MS, useDebounced } from './util';

/** The label of a row at this level, and its help: Minimal has none, Normal the short tip, Detailed the longer sentence (a note is content: it always has some). */
const labelOf = (row: Row, level: Level): string => (level === 'detailed' ? row.long ?? row.label : row.label);
const helpOf = (row: Row, level: Level): string => (level === 'detailed' ? row.help : row.kind === 'note' || level === 'normal' ? row.tip ?? row.help : '');

/** The sentence told about activity: only a valid one is kept, the reason is read next to the field, Reset puts the default back. */
function TemplateControl({ row, label, help, say }: { row: Extract<Row, { kind: 'template' }>; label: string; help: string; say(t: string): void }) {
  const id = `set-${row.id}`;
  const saved = row.get();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? saved;
  const bad = validateTemplate(shown);
  const msg = bad ? words('ow.bad', { why: bad }) : words('ow.preview', { text: renderTemplate(shown, 'Trek') });
  return (
    <div className="set-row">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        value={shown}
        maxLength={400}
        aria-invalid={bad ? true : undefined}
        aria-describedby={`${id}-h`}
        onChange={(e) => {
          setDraft(e.target.value);
          if (validateTemplate(e.target.value) === null) row.set(e.target.value);
        }}
        onBlur={() => {
          setDraft(null);
          if (!bad) {
            const t = words('pf.saved', { label });
            if (t) say(t);
          }
        }}
      />{' '}
      <button
        type="button"
        onClick={() => {
          setDraft(null);
          row.reset();
          say(words('ow.reset.said', { text: ACTIVITY_TEMPLATE }));
        }}
      >
        {words('ow.reset', { text: ACTIVITY_TEMPLATE })}
      </button>
      <p id={`${id}-h`} className="hint">
        <span role={bad ? 'alert' : undefined}>{msg}</span>
        {help !== '' && ` ${help}`}
      </p>
    </div>
  );
}

/** The choice of each saved world: Inherit, Every time, Once until I visit, At most every N seconds, Never, Important only. */
function WorldsControl({ row, label, help, say }: { row: Extract<Row, { kind: 'worlds' }>; label: string; help: string; say(t: string): void }) {
  const engine = useUi((s) => s.engine);
  const saved = useUi((s) => s.worlds);
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    void engine
      ?.listWorlds()
      .then((w) => live && setNames([...new Set(w.map((x) => x.name))].sort((a, b) => a.localeCompare(b))))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine, saved]);
  const per = row.get();
  const id = `set-${row.id}`;
  return (
    <fieldset className="set-row" aria-describedby={help !== '' ? `${id}-h` : undefined}>
      <legend>{label}</legend>
      {help !== '' && <p id={`${id}-h`} className="hint">{help}</p>}
      {names.length === 0 ? (
        <p>{words('ow.noworlds')}</p>
      ) : (
        <ul className="plain">
          {names.map((n, i) => (
            <li key={n}>
              <label htmlFor={`${id}-${i}`}>{n}</label>{' '}
              <select
                id={`${id}-${i}`}
                value={per[n] ?? 'inherit'}
                onChange={(e) => {
                  const next = { ...row.get() };
                  if (e.target.value === 'inherit') delete next[n];
                  else next[n] = e.target.value;
                  row.set(next);
                  say(words('ow.worldset', { name: n, value: e.target.selectedOptions[0]?.text ?? '' }));
                }}
              >
                {WORLD_FREQS.map((f) => (
                  <option key={f} value={f}>{WORLD_FREQ_LABEL[f]}</option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}

function Control({ row, say }: { row: Exclude<Row, { kind: 'note' } | { kind: 'action' }>; say(t: string): void }) {
  const id = `set-${row.id}`;
  const hid = `${id}-h`;
  const level = useLevel();
  const label = labelOf(row, level);
  const help = helpOf(row, level);
  const hint = help !== '' && <p id={hid} className="hint">{help}</p>;
  const described = help !== '' ? hid : undefined;
  // re-render when either store changes (the standard Preferences, the manager and this page share them)
  useSettings((s) => s.settings);
  useA11y();
  useFilters((s) => s.suggest);
  if (row.kind === 'template') return <TemplateControl row={row} label={label} help={help} say={say} />;
  if (row.kind === 'worlds') return <WorldsControl row={row} label={label} help={help} say={say} />;
  if (row.kind === 'bool')
    return (
      <div className="set-row">
        <label htmlFor={id}>
          <input id={id} type="checkbox" checked={row.get()} aria-describedby={described} onChange={(e) => { row.set(e.target.checked); say(row.said(e.target.checked)); }} /> {label}
        </label>
        {hint}
      </div>
    );
  if (row.kind === 'number')
    return (
      <div className="set-row">
        <label htmlFor={id}>{label}</label>
        <input
          id={id}
          type="number"
          min={row.min}
          max={row.max}
          value={row.get()}
          aria-describedby={described}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (e.target.value.trim() !== '' && Number.isFinite(n)) row.set(n);
          }}
          onBlur={() => say(words('pf.setnum', { label, value: row.get(), unit: row.unit }))}
        />
        {help !== '' && <p id={hid} className="hint">{help} {words('pf.range', { min: row.min, max: row.max })}</p>}
      </div>
    );
  if (row.kind === 'text')
    return (
      <div className="set-row">
        <label htmlFor={id}>{label}</label>
        <input id={id} type="text" value={row.get()} aria-describedby={described} onChange={(e) => row.set(e.target.value)} onBlur={() => { const t = words('pf.saved', { label }); if (t) say(t); }} />
        {hint}
      </div>
    );
  const opts = row.options();
  return (
    <div className="set-row">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={row.get()} aria-describedby={described} onChange={(e) => { row.set(e.target.value); say(words('pf.setsel', { label, value: e.target.selectedOptions[0]?.text ?? '' })); }}>
        {opts.map(([v, l]) => (
          <option key={v} value={v}>{l}</option>
        ))}
      </select>
      {hint}
    </div>
  );
}

export function SettingsPage() {
  const engine = useUi((s) => s.engine);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [confirm, setConfirm] = useState<SectionKey | null>(null);
  const descId = useId();
  const level = useLevel();
  const confirmRef = useRef<HTMLButtonElement>(null);
  const say = (t: string): void => {
    setStatus(t);
    announce(t);
  };
  const rows = buildRows({
    checkForUpdates: () => {
      say(words('sh.updating'));
      void engine
        ?.checkForUpdate?.()
        .then((i) => say(i && (i as { available?: boolean }).available ? (level === 'detailed' ? 'An update is available. It is in Preferences, Updates, in the standard window.' : 'Update available.') : level === 'detailed' ? 'You have the newest version.' : 'Up to date.'))
        .catch((e: unknown) => say(words('sh.updatefail', { why: String(e instanceof Error ? e.message : e) })));
    },
    openAbout: () => useUi.getState().openDialog('about'),
    openManager: () => openManager(),
  });
  const term = q.trim().toLowerCase();
  const match = (r: Row): boolean => !term || term.split(/\s+/).every((p) => `${r.label} ${r.long ?? ''} ${r.help} ${r.words ?? ''} ${SECTION_TITLES[r.section]}`.toLowerCase().includes(p));
  const shown = rows.filter(match);
  const sections = SECTION_ORDER.filter((s) => shown.some((r) => r.section === s));
  // the count of matches is said once the typing has stopped, never before
  const settled = useDebounced(q, COUNT_DEBOUNCE_MS);
  const settledTerm = settled.trim().toLowerCase();
  const count = settledTerm === '' || settledTerm !== term ? '' : shown.length === 0 ? words('pf.none') : words('pf.count', { n: shown.length, settings: shown.length === 1 ? 'setting' : 'settings' });
  const jump = (s: SectionKey): void => document.getElementById(`set-h-${s}`)?.focus();
  useEffect(() => {
    if (confirm) confirmRef.current?.focus();
  }, [confirm]);
  const resettable = useMemo(() => new Set(rows.filter((r) => r.kind !== 'note' && r.kind !== 'action').map((r) => r.section)), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Dialog title="Preferences" onClose={() => useUi.getState().openDialog(null)} size="large" className="a11y-settings" describedBy={words('pf.desc') !== '' ? descId : undefined}>
      {words('pf.desc') !== '' && (
        <p id={descId} className="sr-only">
          {words('pf.desc')}
        </p>
      )}
      <p className="am-status" data-testid="settings-status">
        {status || words('pf.status')}
      </p>
      <label htmlFor="set-find">{words('pf.find')}</label>
      <input id="set-find" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
      <p className="hint" role="status">
        {count}
      </p>
      <nav aria-labelledby="set-jump">
        <h3 id="set-jump">{words('pf.jump')}</h3>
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
                  <p><strong>{labelOf(r, level)}.</strong> {helpOf(r, level)}</p>
                </div>
              ) : r.kind === 'action' ? (
                <div key={r.id} className="set-row">
                  {helpOf(r, level) !== '' && <p id={`set-${r.id}-h`} className="hint">{helpOf(r, level)}</p>}
                  <button type="button" aria-describedby={helpOf(r, level) !== '' ? `set-${r.id}-h` : undefined} onClick={r.run}>{level === 'detailed' ? r.longButton ?? r.button : r.button}</button>
                </div>
              ) : (
                <Control key={r.id} row={r} say={say} />
              ),
            )}
          {resettable.has(s) && !term &&
            (confirm === s ? (
              <p role="group" aria-label={words('pf.reset', { name: SECTION_TITLES[s] })}>
                {words('pf.confirm', { name: SECTION_TITLES[s] })}{' '}
                <button
                  ref={confirmRef}
                  type="button"
                  onClick={() => {
                    for (const r of rows) if (r.section === s && r.kind !== 'note' && r.kind !== 'action') r.reset();
                    setConfirm(null);
                    say(words('pf.done', { name: SECTION_TITLES[s] }));
                  }}
                >
                  {words('pf.yes', { name: SECTION_TITLES[s] })}
                </button>{' '}
                <button type="button" onClick={() => setConfirm(null)}>{words('pf.no')}</button>
              </p>
            ) : (
              <button type="button" onClick={() => setConfirm(s)}>{words('pf.reset', { name: SECTION_TITLES[s] })}</button>
            ))}
        </section>
      ))}
    </Dialog>
  );
}
