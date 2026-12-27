// The Package Manager's Browse registry tab and the source bar every tab shows: everything the signed
// WaypointMU registry offers this client, searchable, grouped (widgets, other packages, libraries), with
// what is installed here and one action per row. The engine reads the registry's signed index and checks
// it the way an install does (RegistryPackages); an unreachable registry is said in words, and the last
// list that was read stays on screen (marked as old), never a wait with nothing to look at.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useUi } from "../../state/stores";
import { hostHidesPackageAction } from "../../lib/host";
import type { RegistryItem, RegistryListing } from "../../api/mudlet";
import { MANAGED_HINT, shortName } from "../../lib/pkgState";
import { shortNames } from "../../lib/shortName";
import { Chip, PkgRow, SkeletonRows, type ChipSpec, type MenuItem } from "./PackageRow";
import { fromRegistry, type ApplyEntry, type Verb } from "./PackageApply";

const errText = (e: unknown): string =>
  String(e instanceof Error ? e.message : e).replace(/^Error: /, "");

/** Browse is the desktop's: the web build installs nothing, so its Package Manager leaves the tab out. */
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

/** The state of one row in words: installed (and at which version), update available, not installed. */
export function registryState(i: RegistryItem): string {
  if (!i.installed) return "Not installed";
  const v = i.installedVersion ? ` ${i.installedVersion}` : "";
  return i.update
    ? `Installed${v}, update available: ${i.version}`
    : `Installed${v}`;
}

/** The registry as this window last read it. */
export interface RegistryState {
  list: RegistryListing | null;
  err: string;
  loading: boolean;
  /** when the list was last read successfully (ms); null before the first read */
  checkedAt: number | null;
  /** Reads again; fresh (Check now) asks for the registry's newest answer, not a cached one. */
  reload(fresh?: boolean): void;
}

/** Reads the registry once when it is turned on, and again on reload (Check now, after an install). The last good list is kept when a read fails. */
export function useRegistry(enabled: boolean): RegistryState {
  const engine = useUi((s) => s.engine);
  const [list, setList] = useState<RegistryListing | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [n, setN] = useState(0);
  const freshRef = useRef(false);
  useEffect(() => {
    if (!enabled || !engine) return;
    let dead = false;
    setLoading(true);
    setErr("");
    const fresh = freshRef.current;
    freshRef.current = false;
    void engine
      .registryPackages(fresh)
      .then((l) => {
        if (dead) return;
        setList(l);
        if (l.fromCache) {
          // the engine could not reach the registry and answered with its saved copy
          setErr(l.error || 'Cannot reach the registry.');
          setCheckedAt(l.checkedAt ?? null);
        } else setCheckedAt(Date.now());
      })
      .catch((e: unknown) => {
        if (!dead) setErr(errText(e));
      })
      .finally(() => {
        if (!dead) setLoading(false);
      });
    return () => {
      dead = true;
    };
  }, [engine, enabled, n]);
  const reload = useCallback((fresh?: boolean) => {
    freshRef.current = fresh === true;
    setN((x) => x + 1);
  }, []);
  return { list, err, loading, checkedAt, reload };
}

/** "just now", "4 minutes ago", "2 hours ago". */
export function ago(then: number, now: number): string {
  const s = Math.max(0, Math.round((now - then) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} ${m === 1 ? "minute" : "minutes"} ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} ${h === 1 ? "hour" : "hours"} ago`;
  const d = Math.round(h / 24);
  return `${d} days ago`;
}

function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

/**
 * The source bar, the same on every tab: which registry this is, that it is signed, whether it can be reached
 * (a word, not only a colour), when it was last read, and Check now. Only what the client knows is shown.
 */
export function SourceBar({ reg }: { reg: RegistryState }) {
  const now = useNow(30000);
  const offline = !!reg.err;
  const state = reg.loading && !reg.list ? "Checking…" : offline ? "Offline" : "Online";
  return (
    <section className="pkg-source" aria-label="Registry" data-testid="pkg-source">
      <span className={`pkg-dot ${reg.loading && !reg.list ? "" : offline ? "warn" : "ok"}`} aria-hidden="true" />
      <strong>WaypointMU registry</strong>
      <Chip text="Signed" tone="ok" title="Its index is signed, and each package is checked the way an install checks it" />
      <span data-testid="pkg-source-state">{state}</span>
      {reg.checkedAt !== null && (
        <span className="dim" data-testid="pkg-source-checked">
          {offline ? `last read ${ago(reg.checkedAt, now)}` : `checked ${ago(reg.checkedAt, now)}`}
        </span>
      )}
      <span className="grow" />
      <button type="button" className="ghost" disabled={reg.loading} onClick={() => reg.reload(true)}>
        {reg.loading ? "Checking…" : "Check now"}
      </button>
    </section>
  );
}

const initial = (t: string): string => (t.trim().charAt(0) || "?").toUpperCase();

/** The chips of a registry row: what it is, and (by colour and by word) what state it is in. */
export function registryChips(i: RegistryItem): ChipSpec[] {
  const c: ChipSpec[] = [];
  // a managed package is part of the app: "Managed" says it all, there is no Installed or Update beside it
  if (i.managed) c.push({ text: "Managed", tone: "ok", title: MANAGED_HINT });
  else if (i.installed) c.push({ text: i.update ? "Update available" : "Installed", tone: i.update ? "update" : "ok" });
  if (i.widget) c.push({ text: "Widget", title: "This package puts a window or panel on screen" });
  if (i.scope === "global") c.push({ text: "Client-wide", title: "Installed once for every world" });
  if (i.shipped) c.push({ text: "Comes with WaypointMU" });
  return c;
}

/** For a managed package the registry has a newer release of: information only, nothing to press. */
export function managedNote(i: RegistryItem): string {
  const have = i.managedVersion || i.installedVersion;
  if (!i.managed || !have || !i.version || i.version === have || !isNewer(i.version, have)) return "";
  return `Registry has ${i.version}. Managed: this version is part of the app and updates when the app updates.`;
}

const isNewer = (a: string, b: string): boolean => {
  const x = a.split(".").map((n) => parseInt(n, 10) || 0);
  const y = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let k = 0; k < Math.max(x.length, y.length); k++) if ((x[k] ?? 0) !== (y[k] ?? 0)) return (x[k] ?? 0) > (y[k] ?? 0);
  return false;
};

export function RegistryBrowse({
  reg,
  onApply,
  busy,
  selected,
  onSelect,
  menuFor,
}: {
  reg: RegistryState;
  onApply(entries: ApplyEntry[], verb: Verb): void;
  /** another change is running */
  busy: boolean;
  /** the package the detail pane shows, and how a row picks one */
  selected?: string;
  onSelect?(id: string): void;
  /** the row's right-click and More menu */
  menuFor?(id: string): MenuItem[];
}) {
  const { list, err, loading } = reg;
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (list?.items ?? []).filter((i) => {
      const hay =
        `${i.id} ${i.title} ${i.description ?? ""} ${i.packageKind} ${i.widget ? "widget" : ""} ${i.scope === "global" ? "client-wide" : ""}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [list, q]);
  const groups = useMemo(() => groupRegistry(shown), [shown]);
  const offline = !!err;
  const off = (why: string): string | undefined => (offline ? "Cannot reach the registry" : busy ? why : undefined);
  const named = shortNames((list?.items ?? []).map((i) => i.id));
  return (
    <section className="pkg-pane" aria-label="Browse the registry" data-testid="pkg-browse">
      <div className="pkg-toolbar">
        <input
          type="search"
          aria-label="Search the registry"
          placeholder={list ? `Search the registry (${list.items.length} packages)` : "Search the WaypointMU registry…"}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {offline && (
        <div className="pkg-banner pkg-banner-warn" data-testid="pkg-offline">
          <p id="pkg-offline-why">
            {list
              ? "Cannot reach the registry. Showing the list read earlier; installing and updating need a connection. Installed packages keep working."
              : "Cannot reach the registry. Installed packages keep working; Install from a file still works."}
          </p>
          <p role="alert" className="err small">
            {err}
          </p>
          <button type="button" onClick={() => reg.reload(true)} disabled={loading}>
            Try again
          </button>
        </div>
      )}
      {!list && !offline && (
        <>
          <p aria-busy="true">Reading the registry…</p>
          <SkeletonRows label="Reading the registry" />
        </>
      )}
      {list?.warnings?.map((w) => (
        <p key={w} className="hint">
          {w}
        </p>
      ))}
      {list && shown.length === 0 && (
        <div className="pkg-empty">
          {list.items.length === 0 ? (
            <p>The registry lists no packages for this client.</p>
          ) : (
            <>
              <p>No packages match “{q}”.</p>
              <button type="button" onClick={() => setQ("")}>
                Clear search
              </button>
            </>
          )}
        </div>
      )}
      {groups.map((g) => (
        <div key={g.key} className="pkg-group">
          <h3 id={`pkg-browse-${g.key}`}>
            {g.title} ({g.items.length})
          </h3>
          <ul className="pkg-list" aria-labelledby={`pkg-browse-${g.key}`}>
            {g.items.map((i) => {
              const verb: Verb = !i.installed ? "Install" : i.update ? "Update" : "Reinstall";
              const managed = !!i.managed;
              const entry = fromRegistry(i);
              return (
                <PkgRow
                  key={i.id}
                  testId={`browse-row-${i.id}`}
                  icon={i.kind === "library" ? "▦" : initial(i.title || i.name || shortName(i.id))}
                  lib={i.kind === "library"}
                  title={i.title || i.name || shortName(i.id)}
                  id={named(i.id)}
                  chips={registryChips(i)}
                  onSelect={onSelect ? () => onSelect(i.id) : undefined}
                  selected={selected === i.id}
                  line={managedNote(i) ? `${i.description ?? ""} ${managedNote(i)}`.trim() : i.description}
                  version={
                    managed ? (
                      <span title={MANAGED_HINT}>{i.managedVersion || i.installedVersion || i.version}</span>
                    ) : i.update && i.installedVersion ? (
                      <span title={registryState(i)}>
                        {i.installedVersion} <span aria-hidden="true">→</span>
                        <span className="sr-only"> to </span> {i.version}
                      </span>
                    ) : (
                      <span title={registryState(i)}>{i.version}</span>
                    )
                  }
                  action={
                    managed || (i.installed && !i.update) ? (
                      <span className="pkg-state-ok" title={managed ? MANAGED_HINT : undefined}>
                        {managed ? "Managed" : "Installed"}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="primary"
                        disabled={offline || busy}
                        aria-describedby={offline ? "pkg-offline-why" : undefined}
                        title={off("Another change is running")}
                        aria-label={`${verb} ${i.title}`}
                        onClick={() => onApply([entry], verb)}
                      >
                        {verb}
                      </button>
                    )
                  }
                  menuItems={menuFor ? menuFor(i.id) : undefined}
                />
              );
            })}
          </ul>
        </div>
      ))}
      {list && (
        <p className="dim small" data-testid="pkg-browse-count">
          {shown.length} of {list.items.length} packages
        </p>
      )}
    </section>
  );
}
