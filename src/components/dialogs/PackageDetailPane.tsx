// The Package Manager's detail pane: what the selected package is, who signed it, what it needs, what needs it,
// what it may do and what is new, with the actions for its state and one primary action. It sits beside the list
// (a slide-over when the window is narrow). Every section is left out when the engine did not send its data.
import { useLauncherHidden } from '../chrome/launcherHidden';
import { useId, type ReactNode } from 'react';
import type { LibraryItem, PkgPermission, PkgRequire, PkgSigner, RegistryItem } from '../../api/mudlet';
import { MANAGED_HINT, shortName, worldClosed, worldLine, pkgProblem } from '../../lib/pkgState';
import { bare, dependentsOf, installedVersions, satisfies, sameId } from '../../lib/pkgDeps';
import { Chip, Tabs, panelIds, type ChipSpec, type TabSpec } from './PackageRow';
import { chromeTier, hasContrib, type Contrib } from '../../lib/pkgContrib';
import { noUninstall } from './PackageMenu';
import { displayWorldName } from '../../lib/worldName';

/** One package as the pane shows it: the registry's view and the library's, merged. */
export interface PaneModel {
  id: string;
  title: string;
  version: string;
  kind: 'library' | 'package';
  widget?: boolean;
  scope?: string;
  description?: string;
  installed: boolean;
  installedVersion?: string;
  /** the newest version when it is newer than the installed one */
  updateTo?: string;
  /** failed: broken or failed to start */
  failed: boolean;
  /** switched off (suspended) */
  off: boolean;
  running: boolean;
  stateText?: string;
  pinned?: string;
  shipped?: boolean;
  /** part of the app: no Update, Uninstall, Pin or version control (managedVersion is what the build carries) */
  managed?: boolean;
  managedVersion?: string;
  trust?: string;
  signer?: PkgSigner;
  /** the signer as a bare name (the library report's own field) */
  signerName?: string;
  source?: string;
  requires?: PkgRequire[];
  dependents?: { id: string; title: string }[];
  permissions?: PkgPermission[];
  changelog?: string;
  publishedAt?: string;
  lib?: LibraryItem;
  reg?: RegistryItem;
}

const isFailed = pkgProblem;

/** Merges what the registry and the library know about one id; null when neither lists it. */
export function buildModel(id: string, lib: LibraryItem[] | null, reg: RegistryItem[]): PaneModel | null {
  const l = (lib ?? []).find((p) => sameId(p.id, id));
  const r = reg.find((p) => sameId(p.id, id));
  if (!l && !r) return null;
  const installed = !!l && !l.restorable ? true : !!r?.installed;
  const managed = !!(l?.managed ?? r?.managed);
  const managedVersion = l?.managedVersion ?? r?.managedVersion;
  const installedVersion = managed && managedVersion ? managedVersion : l && !l.restorable ? l.version : r?.installedVersion;
  const newest = managed && managedVersion ? managedVersion : r?.version;
  const updateTo = !managed && r && installed && installedVersion && newest && (r.update || (installedVersion !== newest && cmp(installedVersion, newest))) ? newest : undefined;
  const deps = dependentsOf(id, lib ?? [], reg);
  return {
    id: l?.id ?? r?.id ?? id,
    title: l?.title || r?.title || shortName(id),
    version: newest ?? l?.version ?? '',
    kind: l ? (l.kind === 'lib' ? 'library' : 'package') : (r?.kind ?? 'package'),
    widget: l?.widget ?? r?.widget,
    scope: l?.scope ?? r?.scope,
    description: l?.description ?? r?.description,
    installed,
    installedVersion,
    updateTo,
    failed: !!l && isFailed(l),
    off: !!l && l.state === 'suspended',
    running: !!l && l.state === 'active',
    stateText: l?.stateText,
    pinned: l?.pinned,
    shipped: l?.shipped ?? r?.shipped,
    managed,
    managedVersion,
    trust: l?.trust ?? r?.trust,
    signer: r?.signer,
    signerName: l?.signer,
    source: l?.source ?? l?.origin,
    requires: r?.requires ?? l?.requires,
    dependents: deps.length ? deps : undefined,
    permissions: r?.permissions ?? l?.permissions,
    changelog: r?.changelog,
    publishedAt: r?.publishedAt,
    lib: l,
    reg: r,
  };
}

const cmp = (a: string, b: string): boolean => {
  const x = a.split('.').map((n) => parseInt(n, 10) || 0);
  const y = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
};

/** The state chip and the kind chips of the pane's header. */
export function paneChips(m: PaneModel): ChipSpec[] {
  const c: ChipSpec[] = [];
  if (m.failed) c.push({ text: 'Failed', tone: 'bad' });
  else if (m.off) c.push({ text: 'Off', tone: 'warn', title: 'Switched off: it does nothing until you switch it on' });
  else if (m.updateTo) c.push({ text: 'Update available', tone: 'update' });
  else if (m.running) c.push({ text: 'Running', tone: 'ok' });
  else if (m.installed) c.push({ text: 'Installed', tone: 'ok' });
  else c.push({ text: 'Not installed' });
  c.push(m.kind === 'library' ? { text: 'Library', title: 'Shared code other packages need; it does nothing alone' } : m.widget ? { text: 'Widget' } : { text: 'Package' });
  if (m.scope === 'global') c.push({ text: 'Client-wide', title: 'Installed once for every world' });
  if (m.pinned) c.push({ text: 'Pinned', tone: 'warn', title: `Pinned at ${m.pinned}: updates leave it alone` });
  if (m.managed) c.push({ text: 'Managed', tone: 'ok', title: MANAGED_HINT });
  if (m.shipped) c.push({ text: 'Comes with WaypointMU' });
  return c;
}

const signedLine = (m: PaneModel): { chip: ChipSpec; text: string } | null => {
  if (m.signer) {
    const who = m.signer.name ? `${m.signer.name} (key ${m.signer.keyId})` : `key ${m.signer.keyId}`;
    return {
      chip: m.signer.certified ? { text: 'Signed', tone: 'ok' } : { text: 'Signed, not certified', tone: 'warn' },
      text: m.signer.certified ? `Signed by ${who}. The registry vouches for this key.` : `Signed by ${who}. The registry does not vouch for this key.`,
    };
  }
  if (m.signerName) return { chip: { text: 'Signed', tone: 'ok' }, text: `Signed by ${m.signerName}.` };
  return null;
};

/** The detail pane's tabs: Overview, then the parts of the old Manage page. */
export type PaneTab = 'overview' | 'settings' | 'worlds' | 'permissions' | 'versions';

/** Which tabs a package has: a library has only an overview and its permissions; an extension has no versions. */
export function paneTabs(m: PaneModel): TabSpec[] {
  const t: TabSpec[] = [{ key: 'overview', label: 'Overview' }];
  const l = m.lib;
  if (!l || l.restorable) return t;
  if (l.kind !== 'lib') t.push({ key: 'settings', label: 'Settings' });
  t.push({ key: 'worlds', label: l.kind === 'lib' ? 'Where it runs' : 'Worlds' });
  t.push({ key: 'permissions', label: 'Permissions' });
  if (l.kind !== 'lib' && l.kind !== 'extension' && !m.managed) t.push({ key: 'versions', label: 'Versions' });
  return t;
}

export interface PaneActions {
  /** Install, Update or Reinstall through the install dialog */
  apply(verb: 'Install' | 'Update' | 'Reinstall'): void;
  remove(): void;
  setOff(off: boolean): void;
  pin(on: boolean): void;
  /** the full page (worlds, settings, versions): only for a package in the library */
  manage(): void;
  /** opens one of the pane's tabs; clientWide asks the client-wide question in it */
  openTab(tab: PaneTab, opts?: { clientWide?: boolean }): void;
  /** select another package (a dependency or a dependent) */
  pick(id: string): void;
  copyId(): void;
  /** opens the pane on the "Where it runs" section */
  showWhere(): void;
  close(): void;
}

export function DetailPane({
  m,
  lib,
  reg,
  actions,
  busy,
  offline,
  note,
  tab = 'overview',
  onTab,
  tabBody,
  contrib,
}: {
  m: PaneModel;
  lib: LibraryItem[] | null;
  reg: RegistryItem[];
  actions: PaneActions;
  /** another change is running */
  busy: boolean;
  /** the registry cannot be reached: installing and updating wait */
  offline: boolean;
  /** what the last action said */
  note?: { text: string; bad?: boolean };
  /** the tab on show (Overview unless the host says otherwise), and a way to change it */
  tab?: PaneTab;
  onTab?(t: PaneTab): void;
  /** what the Settings, Worlds, Permissions and Versions tabs hold (the controls of the old Manage page) */
  tabBody?: ReactNode;
  /** what the package adds to the launcher, toolbar and menus */
  contrib?: Contrib;
}) {
  const head = useId();
  const tabsId = useId();
  const tabs = paneTabs(m);
  const cur: PaneTab = tabs.some((t) => t.key === tab) ? tab : 'overview';
  const have = installedVersions(lib, reg);
  const signed = signedLine(m);
  const regOk = !offline && !busy;
  const wait = offline ? 'Cannot reach the registry' : busy ? 'Another change is running' : undefined;
  const primary: { label: string; run(): void; disabled?: boolean; title?: string } | null = m.updateTo
    ? { label: 'Update', run: () => actions.apply('Update'), disabled: !regOk, title: wait }
    : !m.installed
      ? { label: 'Install', run: () => actions.apply('Install'), disabled: !regOk, title: wait }
      : m.failed && m.reg && !m.managed
        ? { label: 'Reinstall', run: () => actions.apply('Reinstall'), disabled: !regOk, title: wait }
        : m.off && !m.managed
          ? { label: 'Switch on', run: () => actions.setOff(false), disabled: busy }
          : null;
  return (
    <aside className="pkg-detail" aria-labelledby={head} data-testid="pkg-detail">
      <header className="pkg-detail-head">
        <span className={`pkg-tile pkg-tile-big${m.kind === 'library' ? ' pkg-tile-lib' : ''}`} aria-hidden="true">
          {m.kind === 'library' ? '▦' : (m.title.trim().charAt(0) || '?').toUpperCase()}
        </span>
        <div className="pkg-detail-title">
          <h3 id={head}>{m.title}</h3>
          <div className="pkg-detail-id dim">
            {m.id}
            {m.version ? ` · ${m.installed && m.installedVersion && m.updateTo ? `${m.installedVersion} → ${m.updateTo}` : m.installedVersion || m.version}` : ''}
          </div>
        </div>
        <button type="button" className="ghost pkg-detail-close" aria-label="Close details" title="Close details" onClick={actions.close}>
          <span aria-hidden="true">×</span>
        </button>
      </header>
      <div className="pkg-detail-chips">
        {paneChips(m).map((c) => (
          <Chip key={c.text} {...c} />
        ))}
      </div>
      {m.description && <p className="pkg-detail-desc">{m.description}</p>}
      {m.failed && m.stateText && (
        <p className="pkg-detail-fail" role="alert">
          {m.stateText}
        </p>
      )}
      <div className="pkg-detail-actions">
        {primary && (
          <button type="button" className="primary" disabled={primary.disabled} title={primary.title} onClick={primary.run} aria-label={`${primary.label} ${m.title}`}>
            {primary.label}
          </button>
        )}
        {m.installed && !m.off && !m.managed && (
          <button type="button" disabled={busy} onClick={() => actions.setOff(true)} aria-label={`Switch off ${m.title}`}>
            Switch off
          </button>
        )}
        {m.installed && m.lib && !m.lib.linked && !m.managed && (
          <button type="button" disabled={busy} onClick={() => actions.pin(!m.pinned)} aria-label={`${m.pinned ? 'Unpin' : 'Pin'} ${m.title}`}>
            {m.pinned ? 'Unpin' : 'Pin'}
          </button>
        )}
        {m.installed && !m.updateTo && !m.failed && m.reg && !m.managed && (
          <button type="button" disabled={!regOk} title={wait} onClick={() => actions.apply('Reinstall')} aria-label={`Reinstall ${m.title}`}>
            Reinstall
          </button>
        )}
        {m.lib && (
          <button type="button" className="ghost" onClick={actions.manage} aria-label={`Manage ${m.title}: worlds, settings, versions`}>
            Manage…
          </button>
        )}
        {m.installed && !noUninstall(m) && (
          <button type="button" className="danger" disabled={busy} onClick={actions.remove} aria-label={`Uninstall ${m.title}`}>
            Uninstall
          </button>
        )}
      </div>
      {offline && primary && primary.disabled && (
        <p className="dim small" data-testid="pkg-detail-offline">
          Cannot reach the registry, so {primary.label.toLowerCase()} waits for a connection.
        </p>
      )}
      {note && (
        <p role={note.bad ? 'alert' : 'status'} className={note.bad ? 'err' : 'dim'}>
          {note.text}
        </p>
      )}

      {tabs.length > 1 && <Tabs tabs={tabs} active={cur} onPick={(k) => onTab?.(k as PaneTab)} label={`${m.title} details`} idBase={tabsId} />}
      {cur !== 'overview' ? (
        <div className="pkg-detail-tab" role="tabpanel" {...panelIds(tabsId, cur)} data-testid={`pkg-pane-${cur}`}>
          {tabBody}
        </div>
      ) : (
        <div role={tabs.length > 1 ? 'tabpanel' : undefined} {...(tabs.length > 1 ? panelIds(tabsId, cur) : {})} data-testid="pkg-pane-overview">
      {m.lib && (
        <section className="pkg-detail-sec" aria-label="Where it runs" id="pkg-where" tabIndex={-1}>
          <h4>Where it runs</h4>
          <p data-testid="pkg-where-text">{m.lib.where}</p>
          {m.lib.defaultState && (m.lib.defaultState.declared || m.lib.defaultState.on) ? (
            <p data-testid="pkg-default">
              {m.lib.defaultState.text}
              {m.lib.defaultState.reason ? `: ${m.lib.defaultState.reason}` : ''}
            </p>
          ) : null}
          {m.lib.worlds.length > 0 && (
            <ul className="pkg-detail-list" data-testid="pkg-where-list">
              {m.lib.worlds.map((w) => (
                <li key={w.world}>
                  {worldClosed(w) ? (
                    <span className="dim" data-testid="pkg-world-closed">{displayWorldName(w.world)} (not open)</span>
                  ) : (
                    <>
                      {displayWorldName(w.world)}{' '}
                      <span className={worldLine(w).tone === 'bad' ? 'err' : 'dim'}>{worldLine(w).state}{w.ver?.running ? `, ${w.ver.running}` : ''}</span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {m.lib && contrib && hasContrib(contrib) && <ContribSection m={m} contrib={contrib} />}
      {signed && (
        <section className="pkg-detail-sec" aria-label="Source and trust">
          <h4>Source and trust</h4>
          <p>
            <Chip {...signed.chip} /> {signed.text}
          </p>
          {m.source && <p className="dim small pkg-break">From {m.source}</p>}
        </section>
      )}
      {m.requires && m.requires.length > 0 && (
        <section className="pkg-detail-sec" aria-label="What it needs">
          <h4>What it needs</h4>
          <ul className="pkg-detail-list" data-testid="pkg-needs">
            {m.requires.map((r) => {
              const cur = have.get(bare(r.id));
              const ri = reg.find((x) => sameId(x.id, r.id));
              const state = cur === undefined ? { t: 'Not installed', tone: 'warn' as const } : satisfies(cur, r.range) ? { t: `Installed ${cur}`, tone: 'ok' as const } : { t: `Installed ${cur}, too old`, tone: 'warn' as const };
              return (
                <li key={r.id}>
                  <button type="button" className="linkish" onClick={() => actions.pick(r.id)}>
                    {ri?.title ?? r.id}
                  </button>
                  {r.range && <span className="dim"> {r.range}</span>}
                  {r.kind === 'optional' && <span className="dim"> (optional)</span>} <Chip text={state.t} tone={state.tone} />
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {m.dependents && m.dependents.length > 0 && (
        <section className="pkg-detail-sec" aria-label="What uses it">
          <h4>Used by</h4>
          <ul className="pkg-detail-list" data-testid="pkg-usedby">
            {m.dependents.map((d) => (
              <li key={d.id}>
                <button type="button" className="linkish" onClick={() => actions.pick(d.id)}>
                  {d.title}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {m.permissions && m.permissions.length > 0 && (
        <section className="pkg-detail-sec" aria-label="What it may do">
          <h4>Allowed to</h4>
          {m.lib?.signedByWaypointMU && (
            <p className="dim" data-testid="pkg-perms-signed">
              Signed by WaypointMU: allowed without asking. Switching one off keeps it off.
            </p>
          )}
          <ul className="pkg-detail-list pkg-perms" data-testid="pkg-perms">
            {m.permissions.map((p) => (
              <li key={p.name}>
                <code>{p.name}</code>
                {p.reason && <span className="dim"> {p.reason}</span>}
                {m.lib?.switchedOff?.includes(p.name) && <strong> (switched off)</strong>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {m.changelog && (
        <section className="pkg-detail-sec" aria-label="What is new">
          <h4>What is new{m.publishedAt ? ` (${m.publishedAt.slice(0, 10)})` : ''}</h4>
          <p className="pkg-detail-log">{m.changelog}</p>
        </section>
      )}
        </div>
      )}
    </aside>
  );
}

/** Used by / Where it runs, the app-chrome half: the launcher, toolbar and menu items a package contributes, and its chrome tier. */
function ContribSection({ m, contrib }: { m: PaneModel; contrib: Contrib }) {
  const tier = chromeTier(m.id, m.trust ?? m.lib?.trust, m.permissions);
  const { hidden: hiddenIds, unhide } = useLauncherHidden(); // hidden in the launcher and the native menus alike
  return (
    <section className="pkg-detail-sec" aria-label="In the app's menus" data-testid="pkg-contrib">
      <h4>In the app&apos;s menus</h4>
      <ul className="pkg-detail-list">
        {contrib.launcher.map((l) => (
          <li key={l.title}>
            Launcher, {l.title}:{' '}
            {l.entries.length === 0 ? (
              <span className="dim">no items yet</span>
            ) : (
              l.entries.map((e, i) => (
                <span key={e.key} data-testid="pkg-launcher-item">
                  {i > 0 && ', '}
                  {hiddenIds.includes(e.key) ? (
                    <>
                      <span className="dim">{e.label} (hidden)</span>{' '}
                      <button type="button" className="linkish" aria-label={`Unhide ${e.label} in the launcher`} onClick={() => unhide(e.key)}>
                        Unhide
                      </button>
                    </>
                  ) : (
                    <span className="dim">{e.label}</span>
                  )}
                </span>
              ))
            )}
          </li>
        ))}
        {contrib.commands.map((c) => (
          <li key={`${c.label}-${c.where}`}>
            {c.label} <span className="dim">in the {c.where}</span>
          </li>
        ))}
        {contrib.hides.length > 0 && <li>Hides or replaces built-in: <span className="dim">{contrib.hides.join(', ')}</span></li>}
      </ul>
      <p className="dim small" data-testid="pkg-chrome-tier">
        <Chip text={tier.firstParty ? 'First-party' : 'Third-party'} tone={tier.firstParty ? 'ok' : 'neutral'} /> {tier.text}
      </p>
    </section>
  );
}
