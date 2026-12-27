// Whose a package's window is. The client says it, from the owner the engine holds for the window,
// so a title cannot: the widget's own title goes first and the package is a small mark beside it.
// Packages in the client's own namespace are the client's and carry no mark.

const OFFICIAL = ['c/waypointmu/', 'waypointmu/'];

/** The package id of a window's owner ("pkg:ns/name"), null for the player's own and the client's. */
export function packageOf(owner: string | undefined): string | null {
  return owner?.startsWith('pkg:') ? owner.slice(4) : null;
}

/**
 * A package window's title without the "[package ...]" marks written into it: the mark beside it says
 * whose it is, and every leading one goes, so a title cannot name another package either.
 */
export function ownTitle(title: string, pkg: string | null): string {
  if (!pkg) return title;
  return title.replace(/^(?:\s*\[package\b[^\]]*\])+\s*/i, '').trim() || pkg.slice(pkg.lastIndexOf('/') + 1);
}

/** `show` is the engine's choice (PanelView.showPackage); a host that says nothing marks every
 * package but the client's own. */
export function PackageMark({ pkg, show }: { pkg: string | null; show?: boolean }) {
  if (!pkg || !(show ?? !OFFICIAL.some((p) => pkg.startsWith(p)))) return null;
  const from = `From package ${pkg}`;
  return (
    <span className="ws-pkg" role="img" aria-label={from} title={from} data-package={pkg}>
      <span className="ws-pkg-name" aria-hidden="true">
        {pkg.slice(pkg.lastIndexOf('/') + 1)}
      </span>
    </span>
  );
}
