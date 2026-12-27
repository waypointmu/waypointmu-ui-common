// The widgets packages provide, in the Widget Manager: one row each with its switch for this world
// (the package keeps running), and the detail of the one picked.
import { useUi } from '../state/stores';
import { usePkgNav } from '../components/dialogs/PackageDialogs';
import type { PackageScreen, UserWidgets } from '../api/types';
import { useWidgets } from './store';
import { useOfferedWidgets } from './sources';
import { activate, close, defaultArrangement, dropInto, EDGES, edgeName, place, regionEdge, regions, reopen, setEdge, type Arrangement } from './tree';
import { packageGroups, standIn, type PanelRow } from './providedPanels';

/** The row picked: its package, and its window's id or its title while it has none. */
export interface Picked {
  pkg: string;
  key: string;
}

const keyOf = (p: PanelRow): string => p.id || p.title;

function usePanels(world: string, data: UserWidgets | undefined) {
  const offered = useOfferedWidgets(world);
  const a = useWidgets((s) => s.by[world]) ?? defaultArrangement();
  const ids = offered.map((w) => w.id);
  const change = (f: (x: Arrangement) => Arrangement): void => useWidgets.getState().change(world, (x) => f(place(x, ids)));
  return {
    groups: packageGroups(offered, data?.screens),
    a,
    isOn: (p: PanelRow): boolean => !!p.id && !a.closed.includes(p.id),
    show: (id: string, on: boolean): void => change((x) => (on ? reopen(x, id) : close(x, id))),
    /** into the region on that side of the output, which is made when there is none */
    dock: (id: string, edge: (typeof EDGES)[number]): void =>
      change((x) => {
        const root = setEdge(x.root, edge, true);
        const to = regions(root).find((r) => regionEdge(r.id) === edge);
        return to ? activate(dropInto({ ...reopen(x, id), root }, id, to.id), id) : x;
      }),
    front: (id: string): void => change((x) => activate(reopen(x, id), id)),
  };
}

function Switch({ name, on, disabled, flip }: { name: string; on: boolean; disabled: boolean; flip: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={name} disabled={disabled} onClick={flip}>
      <span className={`uw-switch${on ? ' on' : ''}`} aria-hidden="true" />
    </button>
  );
}

export function PackagePanels({ world, data, picked, pick }: { world: string; data: UserWidgets | undefined; picked: Picked | null; pick: (p: Picked) => void }) {
  const panels = usePanels(world, data);
  return (
    <>
      {panels.groups.map((g) => (
        <div key={g.pkg} className="uw-pkg" role="group" aria-label={g.pkg}>
          <div className="ws-menu-head">{data?.screens?.find((s) => s.package === g.pkg)?.title || g.pkg}</div>
          {g.panels.map((p) => {
            const on = panels.isOn(p);
            const part = standIn(g.pkg, p.role, data?.roles);
            return (
              <div key={keyOf(p)} className="uw-panel">
                <button type="button" className="uw-item" aria-current={picked?.pkg === g.pkg && picked.key === keyOf(p)} onClick={() => pick({ pkg: g.pkg, key: keyOf(p) })}>
                  <span className="uw-icon" aria-hidden="true">
                    {p.about?.icon || p.title.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="uw-name">
                    {p.title}
                    <small>{!p.id ? 'Not opened yet' : (part?.note ?? (on ? 'On in this world' : 'Off in this world'))}</small>
                  </span>
                </button>
                <Switch name={p.title} on={on} disabled={!p.id} flip={() => panels.show(p.id, !on)} />
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}

/** The picked widget, shown as the client's own are. */
export function PackageDetail({ world, data, picked, done }: { world: string; data: UserWidgets | undefined; picked: Picked; done: () => void }) {
  const panels = usePanels(world, data);
  const engine = useUi((s) => s.engine);
  const p = panels.groups.find((g) => g.pkg === picked.pkg)?.panels.find((x) => keyOf(x) === picked.key);
  const pkg: PackageScreen = data?.screens?.find((s) => s.package === picked.pkg) ?? { package: picked.pkg, panels: [] };
  if (!p) return <div className="uw-empty">That widget is gone.</div>;
  const on = panels.isOn(p);
  const part = standIn(picked.pkg, p.role, data?.roles);
  const choose = (to: string): void =>
    void engine
      ?.activate?.('', { tree: 'wpmu-layout', node: '', event: 'activate', value: { event: 'choose', session: world, role: p.role, package: to } })
      ?.catch(() => undefined);
  const fact = (label: string, value: string | undefined) =>
    value ? (
      <div className="uw-row">
        <span className="uw-label">{label}</span>
        <span>{value}</span>
      </div>
    ) : null;
  return (
    <div className="uw-form" role="region" aria-label={`About ${p.title}`}>
      <div className="uw-head">
        <span className="uw-icon" aria-hidden="true">
          {p.about?.icon || p.title.slice(0, 1).toUpperCase()}
        </span>
        <h3>{p.title}</h3>
      </div>
      {p.about?.description && <p className="uw-note">{p.about.description}</p>}
      <div className="uw-row">
        <span className="uw-label">On in this world</span>
        <Switch name={`${p.title} on in this world`} on={on} disabled={!p.id} flip={() => panels.show(p.id, !on)} />
      </div>
      {!p.id && <p className="uw-note">The package has not opened this widget yet. It can be placed once it has.</p>}
      {p.id && (
        <div className="uw-field">
          <span className="uw-label">Show in</span>
          <div className="uw-seg" role="group" aria-label="Show in">
            {EDGES.map((e) => (
              <button key={e} type="button" aria-pressed={regions(panels.a.root).some((r) => regionEdge(r.id) === e && r.tabs.includes(p.id))} onClick={() => panels.dock(p.id, e)}>
                {edgeName(e)}
              </button>
            ))}
          </div>
          <div className="uw-row">
            <button
              type="button"
              onClick={() => {
                panels.front(p.id);
                done();
              }}
            >
              Show it
            </button>
          </div>
        </div>
      )}
      {p.role !== 'other' && fact('Plays the part of', p.role)}
      {part && (
        <div className="uw-row">
          <span className="uw-note">{part.note}</span>
          {part.give && (
            <button type="button" onClick={() => choose(part.give!.to)}>
              {part.give.label}
            </button>
          )}
        </div>
      )}
      {fact('Game messages', p.about?.handles?.join(', '))}
      {fact('Package', `${pkg.title || pkg.package}${pkg.version ? ` ${pkg.version}` : ''}`)}
      {fact('Part', p.about?.source?.plugin)}
      {fact('From', pkg.source)}
      {pkg.description && <p className="uw-note">{pkg.description}</p>}
      {!!pkg.permissions?.length && (
        <div className="uw-field">
          <span className="uw-label">Permissions the package asks for</span>
          <ul>
            {pkg.permissions.map((x) => (
              <li key={x.name}>
                {x.name}
                {x.reason ? `: ${x.reason}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="uw-row">
        <button type="button" onClick={() => usePkgNav.getState().open(world, pkg.package)}>
          Open in Package Manager
        </button>
      </div>
    </div>
  );
}
