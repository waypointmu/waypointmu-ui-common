// What a row's menu offers (right-click, the ContextMenu key, Shift+F10 or the More button): the same actions as the
// detail pane's buttons, by the package's state. Uninstall is last, set apart and in the danger colour; a package that comes
// with WaypointMU (or is a client extension) is switched off, not uninstalled, and the menu says why.
import type { PaneModel, PaneActions } from './PackageDetailPane';
import type { MenuItem } from './PackageRow';

/** Why a package cannot be uninstalled, or '' when it can. */
export function noUninstall(m: PaneModel): string {
  if (!m.installed || !m.lib) return 'It is not installed';
  if (m.managed) return 'It is part of the app and is updated when the app is';
  if (m.shipped || m.lib.builtin) return 'It comes with WaypointMU: switch it off instead';
  if (m.lib.kind === 'extension') return 'A client extension is switched off, not uninstalled';
  return '';
}

export interface MenuCtx {
  /** the registry cannot be reached */
  offline: boolean;
  /** another change is running */
  busy: boolean;
}

export function rowMenu(m: PaneModel, a: PaneActions, x: MenuCtx): MenuItem[] {
  const wait = x.offline ? 'Cannot reach the registry' : x.busy ? 'Another change is running' : undefined;
  const regOk = !x.offline && !x.busy;
  const out: MenuItem[] = [{ label: 'Open details', onClick: () => a.pick(m.id) }];
  if (m.updateTo) out.push({ label: `Update to ${m.updateTo}`, onClick: () => a.apply('Update'), disabled: !regOk, title: wait });
  if (!m.installed) out.push({ label: 'Install', onClick: () => a.apply('Install'), disabled: !regOk, title: wait });
  if (m.installed && m.lib && !m.managed) out.push(m.off ? { label: 'Switch on', onClick: () => a.setOff(false), disabled: x.busy } : { label: 'Switch off', onClick: () => a.setOff(true), disabled: x.busy });
  if (m.installed && m.lib && !m.lib.linked && !m.managed) out.push({ label: m.pinned ? 'Unpin' : 'Pin', onClick: () => a.pin(!m.pinned), disabled: x.busy, title: m.pinned ? `Pinned at ${m.pinned}` : 'Updates leave it alone' });
  if (m.installed && m.reg && !m.managed) out.push({ label: 'Reinstall', onClick: () => a.apply('Reinstall'), disabled: !regOk, title: wait });
  if (m.lib && m.lib.kind !== 'lib') out.push({ label: 'Settings and configuration…', onClick: () => a.openTab('settings') });
  if (m.lib?.canGlobal && m.lib.kind !== 'extension')
    out.push(
      m.lib.scope === 'global'
        ? { label: 'Client-wide settings…', onClick: () => a.openTab('worlds'), title: 'Opens its Worlds tab' }
        : { label: 'Run client-wide…', onClick: () => a.openTab('worlds', { clientWide: true }), title: 'Asks in its Worlds tab, where you confirm it' },
    );
  if (m.lib) out.push({ label: 'Show where it runs', onClick: a.showWhere });
  out.push({ label: 'Copy id', onClick: a.copyId });
  if (m.installed) {
    const why = noUninstall(m);
    out.push(why ? { label: `Cannot uninstall: ${why}`, onClick: () => undefined, note: true, separator: true } : { label: 'Uninstall…', onClick: a.remove, danger: true, separator: true, disabled: x.busy });
  }
  return out;
}
