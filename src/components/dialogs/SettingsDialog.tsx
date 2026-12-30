// The Preferences window (docs/design/06 "A Preferences window organised like a browser's
// settings"): a sidebar of 13 tabs in four groups, titled sections of rows (label, one-line
// explanation, control), a search box that filters rows across every tab, a scope switch (All
// worlds or This world), changes applied at once with Undo for ten seconds, and a deep-link id for
// every tab and row (prefs://<tab>/<row>; useUi.openPrefs, the `dialog` event "prefs://...").
import { useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useUi } from '../../state/stores';
import { Dialog } from './Dialog';
import { usePrefs } from './prefs/usePrefs';
import type { Scope } from './prefs/tabs';
import { GROUPS, countMatches, filterTab, parseLink, rowDomId, rowState } from './prefs/model';
import type { RowDef } from './prefs/model';
import { displayWorldName } from '../../lib/worldName';

function PrefRow({ tab, row, scope }: { tab: string; row: RowDef; scope: Scope }) {
  const domId = rowDomId(tab, row.id);
  const ctlId = `${domId}-ctl`;
  const inWorld = scope === 'world';
  const { per, dim, why, showControl } = rowState(row, scope);
  const cls = ['pref-row', dim ? 'dim' : '', row.wide ? 'wide' : '', row.notYet ? 'not-yet' : '']
    .filter(Boolean)
    .join(' ');
  return (
    <div className={cls} id={domId} data-link={`prefs://${tab}/${row.id}`}>
      <div className="pref-text">
        <span className="pref-head">
          {showControl && !row.group ? (
            <label htmlFor={ctlId} className="pref-label">
              {row.label}
            </label>
          ) : (
            <span className="pref-label" id={`${domId}-label`}>
              {row.label}
            </span>
          )}
          {inWorld && per === 'both' && row.overridden && <span className="pref-tag">Overridden</span>}
        </span>
        {row.hint && <span className="hint">{row.hint}</span>}
        {why && <span className="hint pref-why">{why}</span>}
      </div>
      {showControl && (
        <div className="pref-ctl">
          {row.group ? (
            <div role="group" aria-labelledby={`${domId}-label`} className="pref-fs">
              {dim ? <fieldset disabled>{row.control?.(ctlId)}</fieldset> : row.control?.(ctlId)}
            </div>
          ) : (
            <fieldset className="pref-fs" disabled={dim}>
              {row.control?.(ctlId)}
            </fieldset>
          )}
          {inWorld && per === 'both' && row.overridden && row.reset && (
            <button type="button" className="pref-reset" onClick={row.reset}>
              Reset to global
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function SettingsDialog() {
  const target = useUi((s) => s.prefsTarget);

  const initial = parseLink(target ?? '');
  const [tab, setTab] = useState<string>(initial.tab ?? 'general');
  const [query, setQuery] = useState('');

  // ---- deep links
  const [focusRow, setFocusRow] = useState(
    initial.row ? rowDomId(initial.tab ?? 'general', initial.row) : '',
  );
  const goTo = (link: string): void => {
    const l = parseLink(link);
    if (!l.tab) return;
    setQuery('');
    setTab(l.tab);
    setFocusRow(l.row ? rowDomId(l.tab, l.row) : '');
  };
  // a deep link asked for while the window is open (or the one it opened with)
  useEffect(() => {
    if (!target) return;
    goTo(target);
    useUi.setState({ prefsTarget: null });
  }, [target]);
  useEffect(() => {
    if (!focusRow) return;
    const el = document.getElementById(focusRow);
    el?.scrollIntoView?.({ block: 'center' });
    el?.querySelector<HTMLElement>('input,select,textarea,button')?.focus();
    setFocusRow('');
  }, [focusRow, tab]);

  const { tabs, scope: effScope, setScope, fgWorld, world, err, canUndo, runUndo } = usePrefs({ goTo });
  const q = query.trim();
  const counts = new Map(tabs.map((t) => [t.id, countMatches(t, q)]));
  const visible = tabs.filter((t) => !q || (counts.get(t.id) ?? 0) > 0);
  // while searching, stay on the chosen tab if it has matches, else show the first tab that does
  const shownTab = visible.find((t) => t.id === tab) ?? visible[0] ?? null;
  const sections = shownTab ? filterTab(shownTab, q) : [];

  const tabKeys = (e: KeyboardEvent<HTMLButtonElement>, id: string): void => {
    const i = visible.findIndex((t) => t.id === id);
    let j = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') j = (i + 1) % visible.length;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') j = (i - 1 + visible.length) % visible.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = visible.length - 1;
    if (j < 0) return;
    e.preventDefault();
    setTab(visible[j].id);
    document.getElementById(`prefs-tab-${visible[j].id}`)?.focus();
  };

  return (
    <Dialog title="Preferences" onClose={() => useUi.getState().openDialog(null)} wide size="prefs">
      <div className="prefs-top">
        <input
          type="search"
          className="prefs-search"
          aria-label="Search settings"
          placeholder="Search settings"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          data-autofocus
        />
        <div className="prefs-scope" role="group" aria-label="Which worlds the settings apply to">
          <button type="button" aria-pressed={effScope === 'global'} onClick={() => setScope('global')}>
            All worlds
          </button>
          <button
            type="button"
            aria-pressed={effScope === 'world'}
            disabled={!fgWorld}
            title={fgWorld ? undefined : 'Open a saved world to change its own settings'}
            onClick={() => setScope('world')}
          >
            {fgWorld ? `This world: ${fgWorld.name}` : 'This world'}
          </button>
        </div>
        <span className="prefs-undo" role="status">
          {canUndo && (
            <>
              Changed.{' '}
              <button type="button" onClick={runUndo}>
                Undo
              </button>
            </>
          )}
        </span>
      </div>
      <div className="prefs">
        <div
          className="prefs-side"
          role="tablist"
          aria-orientation="vertical"
          aria-label="Preferences sections"
        >
          {GROUPS.map((g) => {
            const ts = visible.filter((t) => t.group === g);
            if (ts.length === 0) return null;
            return (
              <div key={g} className="prefs-group" role="presentation">
                <div className="prefs-group-name" role="presentation">
                  {g}
                </div>
                {ts.map((t) => {
                  const sel = shownTab?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      id={`prefs-tab-${t.id}`}
                      type="button"
                      role="tab"
                      aria-selected={sel}
                      aria-controls="prefs-panel"
                      tabIndex={sel ? 0 : -1}
                      className={sel ? 'sel' : ''}
                      data-link={`prefs://${t.id}`}
                      onClick={() => setTab(t.id)}
                      onKeyDown={(e) => tabKeys(e, t.id)}
                    >
                      {t.label}
                      {q && <span className="prefs-count"> ({counts.get(t.id)})</span>}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
        <div
          className="prefs-panel"
          id="prefs-panel"
          role="tabpanel"
          aria-labelledby={shownTab ? `prefs-tab-${shownTab.id}` : undefined}
        >
          {!shownTab && <p className="hint">No setting matches “{q}”.</p>}
          {effScope === 'world' && world && shownTab && (
            <p className="hint prefs-scope-note">
              Showing {displayWorldName(world.name)}: rows marked Overridden differ from all worlds; dimmed rows are the same
              everywhere.
            </p>
          )}
          {shownTab &&
            sections.map((sec) => (
              <section
                key={sec.id}
                className="prefs-section"
                aria-labelledby={`prefs-sec-${shownTab.id}-${sec.id}`}
              >
                <h3 id={`prefs-sec-${shownTab.id}-${sec.id}`}>{sec.title}</h3>
                {sec.rows.map((r) => (
                  <PrefRow key={r.id} tab={shownTab.id} row={r} scope={effScope} />
                ))}
              </section>
            ))}
        </div>
      </div>
      {err && (
        <p role="alert" className="err">
          {err}
        </p>
      )}
    </Dialog>
  );
}
