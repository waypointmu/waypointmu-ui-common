// Widget Manager: the player's widget definitions. A list on the left; New, Edit and Delete on the
// right, with what the widget loads (a script file, a package, or a new script written here), the
// region it opens in, the worlds it is on for and the rules that suggest it (a game's message, a
// game type, an exact world, text on ordinary lines). It lists only what is installed: the widgets
// of installed packages that declare one, and the player's own. Every field of a package's widget can
// be edited: what the player changed is marked, each field can go back to the author's value, and
// Apply defaults drops all changes. Installing a package is the Package Manager's job; with nothing
// listed the Manager says so and opens it.
import { useEffect, useState } from 'react';
import { Dialog } from '../components/dialogs/Dialog';
import { parts } from '../parts';
import { can } from '../lib/caps';

// the desktop's code editor where there is one, a plain box where there is not
const CodeEditor: React.ComponentType<any> = (p) => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const C = can('codeEditor') ? parts().CodeEditor : undefined;
  return C ? <C {...p} /> : <textarea value={p.value} rows={9} aria-label={p.ariaLabel} spellCheck={false} onChange={(e) => p.onChange(e.target.value)} />;
};
import { useUi } from '../state/stores';
import { usePkgNav } from '../components/dialogs/PackageDialogs';
import type { UserWidget, UserWidgetDef } from '../api/types';
import type { ExprNode } from '../components/expr/types';
import { frontWorld, setWidgetDefault, switchWidget, titleOf, turnedOffHere, useUserWidgets, widgetStatusText } from './userWidgets';
import { IconPicker } from './IconPicker';
import { PackageDetail, PackagePanels, type Picked } from './PackagePanels';
import type { WorldFact } from './ruleKinds';
import { RulesEditor, rulesProblem } from './RulesEditor';
import './userWidgets.css';

/** A part of the form that a saved widget folds away. */
function Part({ folded, title, open, onToggle, children }: { folded: boolean; title: string; open: boolean; onToggle: (v: boolean) => void; children: React.ReactNode }) {
  if (!folded) return <>{children}</>;
  return (
    <details className="uw-more-part" open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary>{title}</summary>
      {children}
    </details>
  );
}

type Loads = 'script' | 'package' | 'new';
type Scope = 'off' | 'world' | 'all';

interface Draft {
  /** the id it has now; '' for a new one */
  was: string;
  builtIn: boolean;
  id: string;
  name: string;
  icon: string;
  loads: Loads;
  script: string;
  pkg: string;
  lang: 'js' | 'lua';
  region: string;
  when: ExprNode | null;
  never: ExprNode | null;
  scope: Scope;
}

/** The fields the author supplies and the player may change. */
type Field = 'name' | 'icon' | 'region' | 'when' | 'never';
const FIELD_NAMES: Record<Field, string> = { name: 'Name', icon: 'Icon', region: 'Show in', when: 'Suggest when', never: 'Never suggest when' };
const sameTree = (a: ExprNode | null | undefined, b: ExprNode | null | undefined): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const sameField = (f: Field, d: Draft, w: UserWidget | undefined): boolean => {
  const a = w?.defaults;
  if (!a) return true;
  switch (f) {
    case 'name':
      return d.name.trim() === (a.name ?? '');
    case 'icon':
      return d.icon.trim() === (a.icon ?? '');
    case 'region':
      return d.region === (a.region ?? '');
    case 'when':
      return sameTree(d.when, a.when);
    case 'never':
      return sameTree(d.never, a.never);
  }
};

const scopeOf = (w: UserWidget): Scope => (w.all ? 'all' : w.enabled ? 'world' : 'off');
const draftOf = (w?: UserWidget): Draft => ({
  was: w?.id ?? '',
  builtIn: !!w?.builtIn,
  id: w?.id ?? '',
  name: w?.name ?? '',
  icon: w?.icon ?? '',
  loads: w?.package ? 'package' : 'script',
  script: w?.script ?? '',
  pkg: w?.package ?? '',
  lang: 'js',
  region: w?.region || 'right',
  when: w?.when ? (JSON.parse(JSON.stringify(w.when)) as ExprNode) : null,
  never: w?.never ? (JSON.parse(JSON.stringify(w.never)) as ExprNode) : null,
  scope: w ? scopeOf(w) : 'world',
});

const idFrom = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[^a-z0-9]+|-+$/g, '')
    .slice(0, 64);

const REGIONS = ['left', 'right', 'top', 'bottom'] as const;
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function WidgetManager() {
  const engine = useUi((s) => s.engine);
  const world = frontWorld();
  const data = useUserWidgets((s) => s.by[world.id]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [code, setCode] = useState<{ path: string; text: string; saved: string } | null>(null);
  const [error, setError] = useState('');
  const [sure, setSure] = useState(false);
  const [panel, setPanel] = useState<Picked | null>(null); // a package's widget, in place of the form
  const [saved, setSaved] = useState<WorldFact[]>([]);
  const [openPart, setOpenPart] = useState<Record<string, boolean>>({}); // the folded parts the player opened
  const keepOpen = (k: string, v: boolean): void => setOpenPart((o) => (!!o[k] === v ? o : { ...o, [k]: v }));
  useEffect(() => {
    let live = true;
    void engine?.listWorlds?.().then((l) => live && setSaved(l.map((w) => ({ id: w.id, name: w.name, gameType: w.gameType, type: w.type }))), () => undefined);
    return () => {
      live = false;
    };
  }, [engine]);
  useEffect(() => {
    const load = (): void => void useUserWidgets.getState().load(world.id);
    load();
    return engine?.on?.('widgets-changed', load);
  }, [engine, world.id]);
  const list = data?.widgets ?? [];
  const close = (): void => useUi.getState().openDialog(null);
  const open = (w?: UserWidget): void => {
    setDraft({ ...draftOf(w), ...(!w && !world.id ? { scope: 'off' as Scope } : {}) });
    setCode(null);
    setError('');
    setSure(false);
    setPanel(null);
  };
  const set = (patch: Partial<Draft>): void => setDraft((d) => (d ? { ...d, ...patch } : d));
  const fail = (e: unknown): void => setError(String(e instanceof Error ? e.message : e));

  const edit = async (path: string): Promise<void> => {
    if (!engine?.userWidgetScriptRead) return;
    try {
      const text = await engine.userWidgetScriptRead(path);
      setCode({ path, text, saved: text });
      setError('');
    } catch (e) {
      fail(e);
    }
  };
  const newScript = async (): Promise<void> => {
    if (!draft || !engine?.userWidgetNewScript) return;
    const id = draft.id || idFrom(draft.name);
    if (!id) return setError('Give the widget a name first: the file is named after it.');
    try {
      const path = await engine.userWidgetNewScript(id, draft.lang);
      set({ script: path, loads: 'script' });
      await edit(path);
    } catch (e) {
      fail(e);
    }
  };
  const browse = async (): Promise<void> => {
    try {
      const path = await engine?.pickWidgetScript?.();
      if (path) set({ script: path });
    } catch (e) {
      fail(e);
    }
  };
  const save = async (): Promise<void> => {
    if (!draft || !engine?.userWidgetSave || !engine.userWidgetSwitch) return;
    const id = draft.was || draft.id || idFrom(draft.name);
    if (!id) return setError('Give the widget a name.');
    const bad = rulesProblem(draft.when, draft.never, data?.choices ?? [], saved);
    if (bad) return setError(bad);
    const def: UserWidgetDef = {
      id,
      name: draft.name.trim() || undefined,
      icon: draft.icon.trim() || undefined,
      region: draft.region,
      when: draft.when,
      never: draft.never,
      ...(draft.loads === 'package' ? { package: draft.pkg } : { script: draft.script }),
    };
    try {
      if (code && code.text !== code.saved && engine.userWidgetScriptSave) await engine.userWidgetScriptSave(code.path, code.text);
      await engine.userWidgetSave(def, draft.was);
      // a widget that is new takes its On-for choice when it is created; an existing one has live
      // switches (below) that act at once
      if (!draft.was) {
        if (draft.scope === 'all') await engine.userWidgetSwitch(world.id, id, true, true);
        else if (draft.scope === 'world') await engine.userWidgetSwitch(world.id, id, true, false);
      }
      await useUserWidgets.getState().load(world.id);
      setDraft(null);
      setCode(null);
      setError('');
    } catch (e) {
      fail(e);
    }
  };
  const remove = async (): Promise<void> => {
    if (!draft?.was || !engine?.userWidgetDelete) return;
    if (!sure) return setSure(true);
    try {
      await engine.userWidgetDelete(draft.was);
      await useUserWidgets.getState().load(world.id);
      setDraft(null);
      setCode(null);
    } catch (e) {
      fail(e);
    }
  };

  const seg = <T extends string>(value: T, options: readonly (readonly [T, string])[], pick: (v: T) => void, locked = false) => (
    <div className="uw-seg" role="group">
      {options.map(([v, label]) => (
        <button key={v} type="button" aria-pressed={v === value} disabled={locked} onClick={() => pick(v)}>
          {label}
        </button>
      ))}
    </div>
  );
  const cur = list.find((w) => w.id === draft?.was);
  const locked = !!cur?.missing && !!cur.package && !cur.enabled; // its package is gone: nothing to switch
  const refresh = async (): Promise<void> => void (await useUserWidgets.getState().load(world.id));
  /** the switches act at once and always apply what was clicked, even on the option that is already lit */
  const here = async (on: boolean): Promise<void> => {
    if (!draft?.was) return;
    await switchWidget(world.id, draft.was, on, false);
    await refresh();
  };
  const everywhere = async (on: boolean): Promise<void> => {
    if (!draft?.was) return;
    await setWidgetDefault(world.id, draft.was, on);
    await refresh();
  };
  const wname = world.name || 'this world';
  /** first in the pane: whether it is on in the world in front, and the one button that changes that */
  const Here = () => {
    if (!cur) return null;
    const on = !!world.id && !!cur.enabled;
    const why = !world.id ? 'Open a world first, then add it there.' : locked ? widgetStatusText(cur, wname) : '';
    return (
      <div className="uw-here" role="group" aria-label={world.id ? `In ${wname}` : 'No world open'}>
        <p className="uw-state" role="status">
          {world.id ? (
            <>
              In {wname}: <strong>{on ? 'On' : 'Off'}</strong>
            </>
          ) : (
            'No world is open'
          )}
        </p>
        <button type="button" className="primary" disabled={!!why} onClick={() => void here(!on)}>
          {!world.id ? 'Add to a world' : on ? `Remove from ${wname}` : `Add to ${wname}`}
        </button>
        {(why || turnedOffHere(cur) || (cur.enabled ? cur.auto : cur.source !== 'off' && cur.label)) && <p className="uw-note">{why || widgetStatusText(cur, wname)}</p>}
      </div>
    );
  };
  const OtherGames = () =>
    cur ? (
      <details className="uw-more-part" open={openPart.other} onToggle={(e) => keepOpen('other', e.currentTarget.open)}>
        <summary>Other games (default: {cur.all ? 'On' : 'Off'})</summary>
        <div className="uw-row" role="group" aria-label="Games that have not chosen">
          <span className="uw-label">Games that have not chosen</span>
          <div className="uw-seg" role="group">
            <button type="button" aria-pressed={!!cur.all} disabled={locked} aria-label="Other games: On" onClick={() => void everywhere(true)}>
              On
            </button>
            <button type="button" aria-pressed={!cur.all} disabled={locked} aria-label="Other games: Off" onClick={() => void everywhere(false)}>
              Off
            </button>
          </div>
        </div>
        <p className="uw-note">This does not change a game where you added or removed it yourself.</p>
      </details>
    ) : null;
  const changed = (f: Field): boolean => !!draft && !!cur?.defaults && !sameField(f, draft, cur);
  const resetField = (f: Field): void => {
    const a = cur?.defaults;
    if (!a) return;
    if (f === 'name') set({ name: a.name ?? '' });
    if (f === 'icon') set({ icon: a.icon ?? '' });
    if (f === 'region') set({ region: a.region ?? '' });
    if (f === 'when') set({ when: a.when ? (JSON.parse(JSON.stringify(a.when)) as ExprNode) : null });
    if (f === 'never') set({ never: a.never ? (JSON.parse(JSON.stringify(a.never)) as ExprNode) : null });
  };
  /** the marker and the per-field reset beside a field the player changed */
  const mark = (f: Field) =>
    changed(f) ? (
      <span className="uw-changed">
        <span className="uw-badge">Changed from the author's</span>
        <button type="button" aria-label={`Reset ${FIELD_NAMES[f]} to the author's value`} onClick={() => resetField(f)}>
          Reset
        </button>
      </span>
    ) : null;
  const anyChanged = (['name', 'icon', 'region', 'when', 'never'] as Field[]).some(changed) || !!cur?.overridden;
  const applyDefaults = async (): Promise<void> => {
    if (!draft?.was || !engine?.userWidgetApplyDefaults) return;
    try {
      await engine.userWidgetApplyDefaults(draft.was);
      await useUserWidgets.getState().load(world.id);
      const fresh = useUserWidgets.getState().by[world.id]?.widgets.find((w) => w.id === draft.was);
      setDraft(fresh ? draftOf(fresh) : null);
      setError('');
    } catch (e) {
      fail(e);
    }
  };
  const keepMine = async (): Promise<void> => {
    if (!draft?.was || !engine?.userWidgetKeepMine) return;
    try {
      await engine.userWidgetKeepMine(draft.was);
      await useUserWidgets.getState().load(world.id);
    } catch (e) {
      fail(e);
    }
  };
  const showIn = draft && (
    <div className="uw-field">
      <span className="uw-label">Show in</span>
      {mark('region')}
      {seg<string>(
        draft.region,
        REGIONS.map((r) => [r, cap(r)] as const),
        (region) => set({ region }),
      )}
    </div>
  );
  return (
    <Dialog title="Widget Manager" onClose={close} wide>
      <div className="uw-manager">
        <div className="uw-list">
          <button type="button" className="uw-new" onClick={() => open()}>
            New widget
          </button>
          {list.map((w) => (
            <button key={w.id} type="button" className="uw-item" aria-current={draft?.was === w.id} onClick={() => open(w)}>
              <span className="uw-icon" aria-hidden="true">
                {w.icon || titleOf(w).slice(0, 1).toUpperCase()}
              </span>
              <span className="uw-name">
                {titleOf(w)}
                <small>{!world.id || w.missing ? widgetStatusText(w, world.name) : `${w.enabled ? 'On' : 'Off'} in ${world.name}`}</small>
              </span>
            </button>
          ))}
          <PackagePanels
            world={world.id}
            data={data}
            picked={panel}
            pick={(x) => {
              setDraft(null);
              setCode(null);
              setPanel(x);
            }}
          />
          {list.length > 0 && (
            <button type="button" className="uw-more" onClick={() => usePkgNav.getState().open('', '', 'widgets')}>
              Get more widgets: open Package Manager
            </button>
          )}
        </div>
        {(panel || draft) && (
          <button
            type="button"
            className="uw-back"
            onClick={() => {
              setDraft(null);
              setCode(null);
              setPanel(null);
            }}
          >
            ← All widgets
          </button>
        )}
        {panel ? (
          <PackageDetail world={world.id} data={data} picked={panel} done={close} />
        ) : !draft ? (
          <div className="uw-empty">
            {list.length === 0 ? (
              <>
                <p>No widgets yet. Install a widget package from the Package Manager, or press New widget.</p>
                <button type="button" onClick={() => usePkgNav.getState().open('', '', 'widgets')}>
                  Open the Package Manager
                </button>
              </>
            ) : (
              <>
                <p>A widget is something of yours that you can put on the screen: a script, or an installed package.</p>
                <p>Nothing of it is loaded until you switch it on.</p>
              </>
            )}
          </div>
        ) : (
          <div className="uw-form" key={draft.was || 'new'}>
            {!!cur?.authorChanged?.length && (
              <div className="uw-install" role="group" aria-label="The author's defaults changed">
                <p className="uw-note">
                  The author's defaults changed for: {cur.authorChanged.map((f) => FIELD_NAMES[f as Field] ?? f).join(', ')}. You changed {cur.authorChanged.length === 1 ? 'it' : 'them'}, so your value is kept. Use Reset beside a field to take the author's new value.
                </p>
                <button type="button" onClick={() => void keepMine()}>
                  Keep mine
                </button>
              </div>
            )}
            {draft.was && Here()}
            {draft.was && showIn}
            <div className="uw-field">
              <label htmlFor="uw-name">Name</label>
              {mark('name')}
              <input id="uw-name" type="text" value={draft.name} placeholder={draft.was || 'Party health'} onChange={(e) => set({ name: e.target.value })} />
            </div>
            <div className="uw-field">
              <label htmlFor="uw-icon">Icon</label>
              {mark('icon')}
              <IconPicker id="uw-icon" value={draft.icon} fallback={(draft.name || draft.id || '?').slice(0, 1).toUpperCase()} onChange={(icon) => set({ icon })} />
            </div>
            {!draft.was && showIn}
            {!draft.was && (
              <div className="uw-field">
                <span className="uw-label">On for</span>
                {seg<Scope>(
                  draft.scope,
                  [['off', 'Off'], ...(world.id ? ([['world', `This world (${world.name})`]] as const) : []), ['all', 'All worlds']],
                  (scope) => set({ scope }),
                )}
              </div>
            )}
            {draft.was && OtherGames()}
            <Part folded={!!draft.was} title="What it loads" open={openPart.loads} onToggle={(v) => keepOpen('loads', v)}>
            <div className="uw-field">
              <span className="uw-label">Loads</span>
              {seg<Loads>(
                draft.loads,
                [
                  ['script', 'Script file'],
                  ['package', 'Package'],
                  ['new', 'New script'],
                ],
                (loads) => {
                  set({ loads });
                  setCode(null);
                },
              )}
              {draft.loads === 'script' && (
                <>
                  <div className="uw-row">
                    <input type="text" aria-label="Script file" value={draft.script} placeholder="A .js or .lua file" onChange={(e) => set({ script: e.target.value })} />
                    <button type="button" onClick={() => void browse()}>
                      Choose...
                    </button>
                    <button type="button" disabled={!draft.script} onClick={() => void edit(draft.script)}>
                      Edit script
                    </button>
                  </div>
                  <p className="uw-note">It runs as your scripts do with /loadjs or /loadlua.</p>
                </>
              )}
              {draft.loads === 'package' && (
                <>
                  <select aria-label="Package" value={draft.pkg} onChange={(e) => set({ pkg: e.target.value })}>
                    <option value="">Choose an installed package</option>
                    {[...new Set([...(data?.packages ?? []), ...(draft.pkg ? [draft.pkg] : [])])].map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  <p className="uw-note">The package keeps the permissions you gave it in the Package Manager.</p>
                </>
              )}
              {draft.loads === 'new' && (
                <div className="uw-row">
                  {seg<'js' | 'lua'>(
                    draft.lang,
                    [
                      ['js', 'JavaScript'],
                      ['lua', 'Lua'],
                    ],
                    (lang) => set({ lang }),
                  )}
                  <button type="button" onClick={() => void newScript()}>
                    Create and open in the editor
                  </button>
                </div>
              )}
              {code && draft.loads === 'script' && (
                <div className="uw-editor">
                  <CodeEditor key={code.path} value={code.text} height={180} ariaLabel="Widget script" balanceMode="lenient" onChange={(text: string) => setCode((c) => (c ? { ...c, text } : c))} />
                </div>
              )}
            </div>
            </Part>
            <Part folded={!!draft.was} title="Suggestions" open={openPart.rules || changed('when') || changed('never')} onToggle={(v) => keepOpen('rules', v)}>
            <div className="uw-field">
              <span className="uw-label">Suggest this widget when</span>
              {mark('when')}
              {mark('never')}
              <RulesEditor name={draft.name || draft.was} when={draft.when} never={draft.never} choices={data?.choices ?? []} worlds={saved} onWhen={(when) => set({ when })} onNever={(never) => set({ never })} />
            </div>
            </Part>
            {error && (
              <p className="uw-note" role="alert">
                {error}
              </p>
            )}
            <div className="uw-row">
              <button type="button" className="primary" onClick={() => void save()}>
                {draft.was ? 'Save' : 'Create widget'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraft(null);
                  setCode(null);
                  setError('');
                }}
              >
                Cancel
              </button>
              {draft.was && cur?.defaults && (
                <button type="button" disabled={!anyChanged} onClick={() => void applyDefaults()}>
                  Apply defaults
                </button>
              )}
              {draft.was && !draft.builtIn && (
                <button type="button" onClick={() => void remove()}>
                  {sure ? 'Click again to delete' : 'Delete'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
