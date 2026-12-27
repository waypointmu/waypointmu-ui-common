// Every widget the running packages provide in a world: what they declare (their manifest's
// attributes.provides) together with the windows they actually open, so one that declares nothing
// is listed too. The client's own widgets are listed by the Widget Manager already.
import type { PackagePanel, PackageScreen, RoleState } from '../api/types';

const CORE = 'c/waypointmu/';

export interface PanelRow {
  /** the arrangement's id; '' while the package has not opened it */
  id: string;
  title: string;
  role: string;
  /** what the package says of it; nothing for a window it only opens */
  about?: PackagePanel;
}

export interface PackageGroup {
  pkg: string;
  panels: PanelRow[];
}

/** "win:mf-x-quest-cp" is a tab of the window "mf-x-quest"; a "*" at the end takes any that starts so. */
const isOf = (id: string, window: string): boolean =>
  window.endsWith('*') ? id.startsWith(window.slice(0, -1)) : id === window || id.startsWith(`${window}-`);

export function packageGroups(offered: readonly { id: string; title: string; pkg?: string }[], screens: readonly PackageScreen[] = []): PackageGroup[] {
  const out = new Map<string, PanelRow[]>();
  const rows = (pkg: string): PanelRow[] => {
    if (!out.has(pkg)) out.set(pkg, []);
    return out.get(pkg)!;
  };
  for (const s of screens) {
    if (s.package.startsWith(CORE)) continue;
    for (const p of s.panels) {
      // the client's own window named by a package is the client's widget
      if (p.window === 'win:map') continue;
      const open = offered.filter((w) => w.pkg === s.package && isOf(w.id, p.window));
      if (open.length === 0) rows(s.package).push({ id: '', title: p.title || p.window.slice(4), role: p.role, about: p });
      for (const w of open) rows(s.package).push({ id: w.id, title: w.title, role: p.role, about: p });
    }
  }
  for (const w of offered) {
    if (!w.pkg || w.pkg.startsWith(CORE)) continue;
    const list = rows(w.pkg);
    if (!list.some((r) => r.id === w.id)) list.push({ id: w.id, title: w.title, role: 'other' });
  }
  return [...out].filter(([, panels]) => panels.length).map(([pkg, panels]) => ({ pkg, panels }));
}

/** What a row says about its part, and the package a press would hand it to. */
export function standIn(pkg: string, role: string, roles: readonly RoleState[] = []): { note: string; give?: { to: string; label: string } } | null {
  const r = roles.find((x) => x.role === role);
  const others = r?.providers.filter((p) => p !== pkg) ?? [];
  if (!r || others.length === 0) return null;
  const name = (id: string) => (id.startsWith(CORE) ? 'ours' : id);
  if (r.owner === pkg) return { note: `${role}: instead of ${others.map(name).join(', ')}`, give: { to: others[0]!, label: `Use ${name(others[0]!)}` } };
  return {
    note: r.owner ? `${role}: ${name(r.owner)} is used` : `${role}: not picked yet`,
    give: { to: pkg, label: 'Use this one' },
  };
}
