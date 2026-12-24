// What the Package Manager does when the player presses Install, Update or Update all: the list of
// what will change, the world it installs into (asked here, not kept in the source bar) and one run
// that stops at the first failure. Each item asks what an install always asks (PackageConsentHost).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog } from './Dialog';
import { useUi } from '../../state/stores';
import { packagesWhere } from '../../lib/host';
import { useWhere, usePkgNav } from './PackageDialogs';
import type { LibraryItem, PackageStep, PkgRequire, RegistryDefaults, RegistryItem } from '../../api/mudlet';
import { installedVersions, planDeps, type DepRow } from '../../lib/pkgDeps';
import { shortName } from '../../lib/pkgState';

const errText = (e: unknown): string => String(e instanceof Error ? e.message : e).replace(/^Error: /, '');
const clean = (m: string): string => m.replace(/^%\s*/, '');

/** One package to install or update, whichever list it came from. */
export interface ApplyEntry {
  id: string;
  title: string;
  description?: string;
  /** the version running now (an update) */
  from?: string;
  /** the version offered */
  to?: string;
  /** registry: installed by asking the registry; library: the library's own copy updated in each world below */
  source: 'registry' | 'library';
  scope?: string;
  widget?: boolean;
  kind: 'package' | 'library';
  /** library entries: the worlds that run an older version */
  worlds: string[];
  /** what it needs (where the engine says), so Update all can put libraries first */
  requires?: PkgRequire[];
  /** registry: what the package says it wants to be by default */
  defaults?: RegistryDefaults;
}

/**
 * A world package whose own manifest says it belongs in every world (and that this client honours): it installs once,
 * for all worlds, and needs no world open. A package that names game types installs the same way and says where it is on.
 */
export const hasDefaults = (e: Pick<ApplyEntry, 'source' | 'defaults'>): boolean => e.source === 'registry' && !!e.defaults?.heard;

const typesText = (d: RegistryDefaults): string => {
  const on = (d.gameTypes ?? []).join(', ');
  const never = (d.never ?? []).join(', ');
  return [on && `on by default in ${on} games`, never && `not in ${never} games`].filter(Boolean).join(', ');
};

/** A library, or any client-wide package, installs once for the whole client: it never asks for a world. */
export const isClientWide = (e: Pick<ApplyEntry, 'kind' | 'scope'>): boolean => e.kind === 'library' || e.scope === 'global';

export type Verb = 'Install' | 'Update' | 'Reinstall';

/** What one entry came to. */
export interface Outcome {
  id: string;
  title: string;
  message?: string;
  error?: string;
}

export const fromRegistry = (i: RegistryItem): ApplyEntry => ({
  id: i.id,
  title: i.title || i.name || shortName(i.id),
  description: i.description,
  from: i.installed ? i.installedVersion : undefined,
  to: i.version,
  source: 'registry',
  scope: i.scope,
  widget: i.widget,
  kind: i.kind,
  worlds: [],
  requires: i.requires,
  defaults: i.defaults,
});

/** The worlds whose copy of a library package is older than the library's newest (a pinned package, or one whose update is refused, is left alone). */
export function outdatedWorlds(p: LibraryItem): string[] {
  if (p.pinned || p.linked || !p.version) return [];
  return p.worlds.filter((w) => w.ver && w.ver.running && w.ver.running !== p.version && !w.ver.updateNo).map((w) => w.world);
}

export const fromLibrary = (p: LibraryItem): ApplyEntry => ({
  id: p.id,
  title: p.title || shortName(p.id),
  description: p.description,
  from: p.worlds.find((w) => w.ver && w.ver.running !== p.version)?.ver?.running,
  to: p.version,
  source: 'library',
  scope: p.scope,
  widget: p.widget,
  kind: p.kind === 'lib' ? 'library' : 'package',
  worlds: outdatedWorlds(p),
  requires: p.requires,
});

/** One thing the run installs: a required library first, then the package itself. */
interface Step {
  id: string;
  title: string;
  verb: Verb;
  source: 'registry' | 'library';
  worlds: string[];
  /** installs for the whole client: asked with no world */
  clientWide?: boolean;
}

type StepState = 'pending' | 'working' | 'asking' | 'done' | 'failed';
interface StepView {
  state: StepState;
  text: string;
}

const sizeText = (n?: number): string => (n ? ` (${n >= 1048576 ? `${(n / 1048576).toFixed(1)} MiB` : `${Math.max(1, Math.round(n / 1024))} KiB`})` : '');

/**
 * The question before the change: what happens, into which world, and one button. A registry item installs into a
 * world (a client-wide one is installed once for every world); a library update acts on the worlds that run the older copy.
 * What the package needs is listed as a checklist: a library it needs and you lack is checked and locked, one you have is
 * marked, an optional one is yours to tick. The run installs those first, one call each, and stops at the first failure.
 */
export function ApplyDialog({
  entries,
  verb,
  worlds,
  initialWorld,
  worldLabel,
  registry = [],
  installed = [],
  onClose,
  onDone,
}: {
  entries: ApplyEntry[];
  verb: Verb;
  worlds: string[];
  initialWorld: string;
  worldLabel(id: string): string;
  /** the registry's list (what each package needs) and the library (what is installed); both may be empty */
  registry?: RegistryItem[];
  installed?: LibraryItem[];
  onClose(): void;
  onDone(results: Outcome[], notTried: number, notTriedTitles?: string[]): void;
}) {
  const engine = useUi((s) => s.engine);
  const [world, setWorld] = useState(initialWorld);
  const [step, setStep] = useState(0);
  const [running, setRunning] = useState(false);
  const [extra, setExtra] = useState<Set<string>>(new Set());
  // "Only certain worlds": the worlds a package that belongs in every world is kept on in
  const [narrow, setNarrow] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  // the run: a status per step, then the outcome (the dialog stays open through all of it)
  const [view, setView] = useState<Record<string, StepView>>({});
  const [phase, setPhase] = useState<'ask' | 'run' | 'end'>('ask');
  const [ended, setEnded] = useState<Outcome[]>([]);
  const [resolving, setResolving] = useState(false);
  useEffect(() => setWorld(initialWorld), [initialWorld]);
  const where = useWhere(world);
  // a registry package installs into a world only when nothing says otherwise: a library, a client-wide package and
  // one whose own defaults put it in every world install once, with no world open
  const needsWorld = entries.some((e) => e.source === 'registry' && !isClientWide(e) && !hasDefaults(e));
  const allClientWide = entries.every((e) => e.source === 'library' || isClientWide(e));
  const withDefaults = entries.filter((e) => hasDefaults(e) && !isClientWide(e));
  const everyWorld = withDefaults.filter((e) => e.defaults?.scope === 'all');
  const noWorld = needsWorld && !world;
  const narrowNone = narrow && everyWorld.length > 0 && picked.size === 0;
  const one = entries.length === 1 ? entries[0] : null;
  const deps = useMemo<DepRow[]>(() => {
    const have = installedVersions(installed, registry);
    const out: DepRow[] = [];
    const own = new Set(entries.map((e) => e.id.toLowerCase()));
    for (const e of entries) {
      const item = e.source === 'registry' ? registry.find((r) => r.id === e.id) : undefined;
      if (!item) continue;
      for (const d of planDeps(item, registry, have))
        if (!own.has(d.id.toLowerCase()) && !out.some((x) => x.id === d.id)) out.push(d);
    }
    return out;
  }, [entries, registry, installed]);
  const blocked = deps.filter((d) => d.missing && !d.optional);
  const todo = deps.filter((d) => !d.have && !d.missing && (!d.optional || extra.has(d.id)));
  const steps: Step[] = [
    ...todo.map((d): Step => ({ id: d.id, title: d.title, verb: d.tooOld ? 'Update' : 'Install', source: 'registry', worlds: [], clientWide: true })),
    ...entries.map((e): Step => ({ id: e.id, title: e.title, verb, source: e.source, worlds: e.worlds, clientWide: isClientWide(e) || hasDefaults(e) })),
  ];
  const title = one ? `${verb} ${one.title}` : `${verb} ${entries.length} packages`;
  const mark = (id: string, state: StepState, text: string): void => setView((v) => ({ ...v, [id]: { state, text } }));
  // what the engine says about the install that is running now: downloading, verifying, asking, installing
  const current = useRef('');
  useEffect(() => {
    if (phase !== 'run' || !engine?.on) return undefined;
    return engine.on('package-step', (ev: PackageStep) => {
      if (ev.arg.toLowerCase() !== current.current.toLowerCase()) return;
      const id = ev.id || current.current;
      switch (ev.step) {
        case 'resolving':
          setResolving(true);
          break;
        case 'downloaded':
          setResolving(false);
          mark(id, 'working', `Downloaded and checked the signature${ev.version ? ` of ${ev.version}` : ''}${sizeText(ev.size)}`);
          break;
        case 'asking':
          mark(current.current, 'asking', 'Waiting for your answer to the permission question');
          break;
        case 'installing':
          mark(id, 'working', `Installing${ev.version ? ` ${ev.version}` : ''}…`);
          break;
        case 'activating':
          mark(current.current, 'working', `Switching it on${ev.detail ? ` in ${ev.detail}` : ''}…`);
          break;
        default:
      }
    });
  }, [phase, engine]);
  const go = async (): Promise<void> => {
    if (!engine) return;
    setRunning(true);
    setPhase('run');
    const init: Record<string, StepView> = {};
    for (const x of steps) init[x.id] = { state: 'pending', text: 'Waiting' };
    setView(init);
    const results: Outcome[] = [];
    let tried = 0;
    for (const e of steps) {
      setStep(tried);
      tried++;
      current.current = e.id;
      mark(e.id, 'working', e.source === 'registry' ? 'Looking it up and downloading…' : 'Updating…');
      try {
        if (e.source === 'registry') {
          const msg = clean(await engine.packageInstall(e.clientWide ? '' : world, e.id, ''));
          let more = '';
          const entry = entries.find((x) => x.id === e.id);
          // narrowed to some worlds: the package is switched off in the others (its default stays for any world added later)
          if (entry && narrow && picked.size > 0 && entry.defaults?.scope === 'all') {
            mark(e.id, 'working', 'Choosing the worlds…');
            const off = worlds.filter((w) => !picked.has(w));
            for (const w of off) await engine.libraryOp({ op: 'deactivate', id: e.id, world: w });
            more = ` It is on in ${[...picked].map(worldLabel).join(', ')} only.`;
          }
          results.push({ id: e.id, title: e.title, message: msg + more });
          mark(e.id, 'done', 'Done');
        } else {
          const msgs: string[] = [];
          for (const w of e.worlds) msgs.push(clean(await engine.libraryOp({ op: 'update', id: e.id, world: w })));
          results.push({ id: e.id, title: e.title, message: msgs.join(' ') || `${e.title} is up to date.` });
          mark(e.id, 'done', 'Done');
        }
      } catch (err) {
        // stop here: what is already installed stays, and the rest is not tried; the reason is shown, whole
        results.push({ id: e.id, title: e.title, error: errText(err) });
        mark(e.id, 'failed', errText(err));
        break;
      }
    }
    current.current = '';
    setResolving(false);
    setRunning(false);
    setEnded(results);
    setPhase('end');
    onDone(results, steps.length - tried, steps.slice(tried).map((x) => x.title));
  };
  const retry = (): void => {
    setPhase('ask');
    setEnded([]);
    setView({});
  };
  const reason = running
    ? 'Working'
    : noWorld
      ? 'Open a world first: packages are installed into a world'
      : narrowNone
        ? 'Tick at least one world, or untick Only certain worlds'
        : blocked.length
          ? `The registry does not list ${blocked.map((d) => d.title).join(', ')}`
          : undefined;
  const label = steps.length > entries.length ? (one ? `${verb} with ${todo.length} ${todo.length === 1 ? 'library' : 'libraries'}` : `${verb} ${steps.length} packages`) : one ? verb : `${verb} ${entries.length} packages`;
  const failed = ended.find((r) => r.error);
  const doneText = ended.length > 0 && !failed ? doneSentence(entries, verb, ended, narrow ? picked : null, worldLabel) : '';
  return (
    <Dialog
      title={title}
      onClose={onClose}
      size="small"
      footer={
        phase === 'ask' ? (
          <>
            {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the dialog opens with focus on its safe control; the dialog restores focus when it closes */}
            <button type="button" onClick={onClose} autoFocus>
              Cancel
            </button>
            <button type="button" className="primary" disabled={noWorld || narrowNone || blocked.length > 0} title={reason} onClick={() => void go()}>
              {label}
            </button>
          </>
        ) : phase === 'run' ? (
          <button type="button" className="primary" disabled title="Working">
            {`Working, ${step + 1} of ${steps.length}…`}
          </button>
        ) : failed ? (
          <>
            <button type="button" onClick={onClose}>
              Close
            </button>
            {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the failed dialog's next move is trying again */}
            <button type="button" className="primary" onClick={retry} autoFocus>
              Retry
            </button>
          </>
        ) : (
          <>
            {one && (
              <button
                type="button"
                onClick={() => {
                  usePkgNav.getState().set({ selected: one.id });
                  onClose();
                }}
              >
                Open settings
              </button>
            )}
            {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the finished dialog's next move is closing it */}
            <button type="button" className="primary" onClick={onClose} autoFocus>
              Close
            </button>
          </>
        )
      }
    >
      <div className="pkg-apply" data-testid="pkg-apply" aria-busy={running}>
        {phase !== 'ask' && (
          <div data-testid="pkg-progress">
            {resolving && (
              <p className="dim small" aria-live="polite">
                Resolving what it needs…
              </p>
            )}
            <ol className="pkg-apply-steps" aria-label="Steps">
              {steps.map((x) => {
                const v = view[x.id] ?? { state: 'pending' as StepState, text: 'Waiting' };
                const mark_ = v.state === 'done' ? '✓' : v.state === 'failed' ? '✗' : v.state === 'pending' ? '·' : '…';
                return (
                  <li key={x.id} data-testid={`pkg-step-${x.id}`} data-state={v.state}>
                    <span aria-hidden="true">{mark_}</span> <strong>{x.title}</strong>{' '}
                    <span className={v.state === 'failed' ? 'err' : 'dim'}>
                      {x.verb === 'Install' && x.source === 'registry' ? '' : `${x.verb}: `}
                      {v.text}
                    </span>
                  </li>
                );
              })}
            </ol>
            {phase === 'run' && view[current.current]?.state === 'asking' && (
              <p className="hint" aria-live="polite">
                A question about this package is on screen: answer it to go on. Nothing is installed without your yes.
              </p>
            )}
            {phase === 'end' && failed && (
              <p aria-live="assertive" className="err" data-testid="pkg-failed">
                Failed: {failed.error}
              </p>
            )}
            {phase === 'end' && !failed && (
              <p aria-live="polite" data-testid="pkg-done">
                {doneText}
              </p>
            )}
            {phase === 'end' && failed && steps.length > ended.length && (
              <p className="hint">Not installed, not tried after the failure: {steps.slice(ended.length).map((x) => x.title).join(', ')}. Nothing already installed was undone.</p>
            )}
          </div>
        )}
        {phase === 'ask' && (
          <>
            <ul className="pkg-apply-list" aria-label="Packages">
              {entries.map((e) => (
                <li key={e.id}>
                  <strong>{e.title}</strong> <span className="dim">{e.id}</span>{' '}
                  <span className="dim">{e.from && e.to && e.from !== e.to ? `${e.from} to ${e.to}` : (e.to ?? '')}</span>
                  {e.source === 'library' && e.worlds.length > 0 && <span className="dim"> in {e.worlds.map(worldLabel).join(', ')}</span>}
                </li>
              ))}
            </ul>
            {deps.length > 0 && (
              <fieldset className="pkg-deps" data-testid="pkg-deps">
                <legend>
                  {one ? `${one.title} needs` : 'These packages need'} {deps.length === 1 ? 'this library' : 'these libraries'}
                </legend>
                <ul>
                  {deps.map((d) => {
                    const locked = !d.optional || d.have || d.missing;
                    const on = d.have || (!d.missing && (!d.optional || extra.has(d.id)));
                    const note = d.have
                      ? `Already installed${d.installedVersion ? ` (${d.installedVersion})` : ''}`
                      : d.missing
                        ? 'Not in the registry'
                        : d.tooOld
                          ? `Updated first: ${d.installedVersion} is too old${d.range ? `, needs ${d.range}` : ''}`
                          : d.optional
                            ? 'Optional'
                            : 'Required';
                    return (
                      <li key={d.id} data-testid={`pkg-dep-${d.id}`}>
                        <label>
                          <input
                            type="checkbox"
                            checked={on}
                            disabled={locked || running}
                            onChange={(ev) => {
                              const n = new Set(extra);
                              if (ev.target.checked) n.add(d.id);
                              else n.delete(d.id);
                              setExtra(n);
                            }}
                          />{' '}
                          <strong>{d.title}</strong> <span className="dim">{d.version ?? ''}</span>
                        </label>
                        <span className={d.missing ? 'err' : 'dim'}> {note}</span>
                      </li>
                    );
                  })}
                </ul>
                {todo.length > 0 && <p className="dim small">Installed in this order, before {one ? one.title : 'the rest'}.</p>}
              </fieldset>
            )}
            {!needsWorld && allClientWide && withDefaults.length === 0 && (
              <p className="dim small" data-testid="pkg-install-where">
                Installs for all worlds {packagesWhere()}.
              </p>
            )}
            {withDefaults.map((e) => (
              <p key={e.id} className="dim small" data-testid="pkg-install-defaults">
                {e.defaults?.scope === 'all'
                  ? `Installs for all worlds ${packagesWhere()}${e.defaults.reason ? `: ${e.defaults.reason}` : '.'}`
                  : `Installs once ${packagesWhere()}, ${typesText(e.defaults as RegistryDefaults) || 'on by default where it fits'}${e.defaults?.reason ? `: ${e.defaults.reason}` : '.'}`}
              </p>
            ))}
            {everyWorld.length > 0 && (
              <fieldset className="pkg-only-worlds" data-testid="pkg-only-worlds">
                <label>
                  <input
                    type="checkbox"
                    checked={narrow}
                    onChange={(ev) => {
                      setNarrow(ev.target.checked);
                      if (ev.target.checked && picked.size === 0 && initialWorld && worlds.includes(initialWorld)) setPicked(new Set([initialWorld]));
                    }}
                  />{' '}
                  Only certain worlds…
                </label>
                {narrow &&
                  (worlds.length > 0 ? (
                    <ul aria-label="Worlds">
                      {worlds.map((w) => (
                        <li key={w}>
                          <label>
                            <input
                              type="checkbox"
                              checked={picked.has(w)}
                              onChange={(ev) => {
                                const n = new Set(picked);
                                if (ev.target.checked) n.add(w);
                                else n.delete(w);
                                setPicked(n);
                              }}
                            />{' '}
                            {worldLabel(w)}
                          </label>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="hint">No worlds yet: it will be on in every world you add. Untick to install it for all.</p>
                  ))}
              </fieldset>
            )}
            {needsWorld && (
              <>
                <p>
                  <label>
                    Install into world{' '}
                    <select aria-label="Install into world" value={world} onChange={(e) => setWorld(e.target.value)}>
                      {!worlds.includes(world) && <option value={world}>{(world && worldLabel(world)) || '(choose a world)'}</option>}
                      {worlds.map((w) => (
                        <option key={w} value={w}>
                          {worldLabel(w)}
                        </option>
                      ))}
                    </select>
                  </label>
                </p>
                <p className="dim small" data-testid="pkg-install-where">
                  {where ? `${where.text.charAt(0).toUpperCase()}${where.text.slice(1)}.` : `Installs ${packagesWhere()}.`}
                  {entries.some(isClientWide) && ' A library or client-wide package is installed once, for all worlds ' + packagesWhere() + '.'}
                </p>
              </>
            )}
            {noWorld && (
              <p className="hint">
                Open a world to install into it.
                {worlds.length === 0 && ' You have no worlds yet: add one (Worlds, then New connection), then come back.'}
              </p>
            )}
            <p className="dim small">Each package asks before it installs {packagesWhere()}; nothing is installed without your yes.</p>
          </>
        )}
      </div>
    </Dialog>
  );
}

/** The sentence the finished dialog says: what is installed and where it is on. */
function doneSentence(entries: ApplyEntry[], verb: Verb, results: Outcome[], only: Set<string> | null, worldLabel: (id: string) => string): string {
  const past = verb === 'Install' ? 'Installed' : verb === 'Update' ? 'Updated' : 'Reinstalled';
  if (entries.length === 1) {
    const e = entries[0];
    if (hasDefaults(e) && e.defaults?.scope === 'all')
      return `${past}. ${e.title} is now active in ${only && only.size > 0 ? [...only].map(worldLabel).join(', ') : 'all worlds'}.`;
    return `${past}. ${results[0]?.message ?? e.title}`;
  }
  return `${past} ${results.length} ${results.length === 1 ? 'package' : 'packages'}: ${results.map((r) => r.title).join(', ')}.`;
}

/** What the last install, update or Update all said: messages as a status, a failure as an alert, with what was left alone. */
export function Results({ results, notTried, notTriedTitles }: { results: Outcome[]; notTried: number; notTriedTitles?: string[] }) {
  if (results.length === 0) return null;
  const ok = results.filter((r) => !r.error);
  const bad = results.filter((r) => r.error);
  return (
    <div className="pkg-results" data-testid="pkg-results">
      {ok.length === 1 && bad.length === 0 ? (
        <p role="status">{ok[0].message}</p>
      ) : (
        ok.length > 0 && (
          <ul role="status" aria-label="Done">
            {ok.map((r) => (
              <li key={r.id}>{r.message}</li>
            ))}
          </ul>
        )
      )}
      {bad.map((r) => (
        <p key={r.id} role="alert" className="err">
          {bad.length === 1 && results.length === 1 ? r.error : `${r.title}: ${r.error}`}
        </p>
      ))}
      {bad.length > 0 && notTried > 0 && (
        <p className="hint">
          {ok.length > 0 && <>Installed: {ok.map((r) => r.title).join(', ')}. </>}Failed: {bad.map((r) => r.title).join(', ')}. Not installed:{' '}
          {notTriedTitles?.length ? notTriedTitles.join(', ') : `${notTried} more`} ({notTried === 1 ? 'it was' : 'they were'} not tried after the failure). Nothing already installed was undone.
        </p>
      )}
    </div>
  );
}
