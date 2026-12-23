// The Package Manager's Browse view: everything the signed WaypointMU registry offers this client,
// searchable, grouped (widgets, other packages, libraries), with what is installed here and an
// Install button on each. The engine reads the registry's signed index and checks it the way an
// install does (RegistryPackages); an unreachable registry is a plain message, never a wait with
// nothing on the screen.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useUi } from "../../state/stores";
import { hostHidesPackageAction, packagesWhere } from "../../lib/host";
import type { RegistryItem, RegistryListing } from "../../api/mudlet";

const errText = (e: unknown): string =>
  String(e instanceof Error ? e.message : e).replace(/^Error: /, "");
const clean = (m: string): string => m.replace(/^%\s*/, "");

/** Browse is the desktop's: the web build installs nothing, so its Package Manager leaves the choice out. */
export const canBrowseRegistry = (): boolean =>
  !hostHidesPackageAction("browse");

interface Group {
  key: string;
  title: string;
  items: RegistryItem[];
}

/** Widgets first, then the other packages, then libraries; a group with nothing in it is left out. */
export function groupRegistry(items: RegistryItem[]): Group[] {
  const g: Group[] = [
    {
      key: "widgets",
      title: "Widgets",
      items: items.filter((i) => i.kind === "package" && i.widget),
    },
    {
      key: "packages",
      title: "Other packages",
      items: items.filter((i) => i.kind === "package" && !i.widget),
    },
    {
      key: "libraries",
      title: "Libraries",
      items: items.filter((i) => i.kind === "library"),
    },
  ];
  return g.filter((x) => x.items.length > 0);
}

/** The state line of one row: installed (and at which version), update available, not installed. */
export function registryState(i: RegistryItem): string {
  if (!i.installed) return "Not installed";
  const v = i.installedVersion ? ` ${i.installedVersion}` : "";
  return i.update
    ? `Installed${v}, update available: ${i.version}`
    : `Installed${v}`;
}

export function RegistryBrowse({
  worlds,
  initialWorld,
  worldLabel,
  after,
}: {
  worlds: string[];
  initialWorld: string;
  worldLabel(id: string): string;
  after(): void;
}) {
  const engine = useUi((s) => s.engine);
  const [list, setList] = useState<RegistryListing | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [world, setWorld] = useState(initialWorld);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [instErr, setInstErr] = useState("");
  useEffect(() => setWorld(initialWorld), [initialWorld]);
  const load = useCallback((): (() => void) => {
    let dead = false;
    if (!engine) return () => undefined;
    setErr("");
    void engine
      .registryPackages()
      .then((l) => {
        if (!dead) setList(l);
      })
      .catch((e: unknown) => {
        if (!dead) {
          setList(null);
          setErr(errText(e));
        }
      });
    return () => {
      dead = true;
    };
  }, [engine]);
  useEffect(() => load(), [load]);
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (list?.items ?? []).filter((i) => {
      const hay =
        `${i.id} ${i.title} ${i.description ?? ""} ${i.packageKind} ${i.widget ? "widget" : ""} ${i.scope === "global" ? "client-wide" : ""}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [list, q]);
  const groups = useMemo(() => groupRegistry(shown), [shown]);
  const none = !world;
  const install = async (i: RegistryItem): Promise<void> => {
    if (!engine) return;
    setBusy(i.id);
    setMsg("");
    setInstErr("");
    try {
      setMsg(clean(await engine.packageInstall(world, i.id, "")));
    } catch (e) {
      setInstErr(errText(e));
    } finally {
      setBusy("");
      after();
      load();
    }
  };
  const label = (i: RegistryItem): string =>
    !i.installed ? "Install" : i.update ? "Update" : "Reinstall";
  return (
    <section
      className="pkg-repo"
      aria-label="Browse the registry"
      data-testid="pkg-browse"
    >
      <div className="pkg-repo-bar">
        <input
          type="search"
          aria-label="Search the registry"
          placeholder="Search the WaypointMU registry…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <label>
          Install into{" "}
          <select
            aria-label="Install into world"
            value={world}
            onChange={(e) => setWorld(e.target.value)}
          >
            {!worlds.includes(world) && (
              <option value={world}>
                {(world && worldLabel(world)) || "(choose a world)"}
              </option>
            )}
            {worlds.map((w) => (
              <option key={w} value={w}>
                {worldLabel(w)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" disabled={!!busy} onClick={() => load()}>
          Refresh
        </button>
      </div>
      <p className="dim small">
        Signed packages from the WaypointMU registry. Each asks before it
        installs {packagesWhere()}; client-wide packages are installed once for
        every world.
      </p>
      {none && <p className="hint">Open a world to install into it.</p>}
      {!list && !err && <p aria-busy="true">Reading the registry…</p>}
      {err && (
        <p role="alert" className="err">
          {err}
        </p>
      )}
      {list?.warnings?.map((w) => (
        <p key={w} className="hint">
          {w}
        </p>
      ))}
      {list && shown.length === 0 && (
        <p className="hint">
          {list.items.length === 0
            ? "The registry lists no packages for this client."
            : "No packages match."}
        </p>
      )}
      {groups.map((g) => (
        <div key={g.key} className="pkg-browse-group">
          <h3 id={`pkg-browse-${g.key}`}>
            {g.title} ({g.items.length})
          </h3>
          <ul className="pkg-repo-list" aria-labelledby={`pkg-browse-${g.key}`}>
            {g.items.map((i) => (
              <li
                key={i.id}
                className="pkg-repo-item"
                data-testid={`browse-row-${i.id}`}
              >
                <div className="pkg-repo-text">
                  <div>
                    <strong>{i.title}</strong>{" "}
                    <span className="dim">{i.id}</span>{" "}
                    <span className="dim">{i.version}</span>{" "}
                    {i.widget && <span className="pkg-badge">Widget</span>}
                    {i.scope === "global" && (
                      <span className="pkg-badge">client-wide</span>
                    )}
                    {i.shipped && (
                      <span className="pkg-badge">comes with WaypointMU</span>
                    )}
                  </div>
                  {i.description && (
                    <div className="pkg-desc">{i.description}</div>
                  )}
                </div>
                <div className="pkg-repo-act">
                  <span
                    className="dim small"
                    data-testid={`browse-state-${i.id}`}
                  >
                    {registryState(i)}
                  </span>
                  <button
                    type="button"
                    className="primary"
                    disabled={none || !!busy}
                    title={
                      none
                        ? "Open a world first: packages are installed into a world"
                        : busy
                          ? "Another install is running"
                          : undefined
                    }
                    aria-label={`${label(i)} ${i.title}`}
                    onClick={() => void install(i)}
                  >
                    {busy === i.id ? "Installing…" : label(i)}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {list && (
        <p className="dim small">
          {shown.length} of {list.items.length} packages
        </p>
      )}
      {busy && <p aria-busy="true">Working: installing…</p>}
      {msg && <p role="status">{msg}</p>}
      {instErr && (
        <p role="alert" className="err">
          {instErr}
        </p>
      )}
    </section>
  );
}
