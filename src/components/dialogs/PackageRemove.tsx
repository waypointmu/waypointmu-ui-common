// Remove a package: a plain question when nothing needs it; when other installed packages need it, they are listed and
// the player picks "Remove all" (they go first, then it) or Cancel. One engine call per package, stopping at the first failure.
import { useState } from 'react';
import { Dialog } from './Dialog';
import { useUi } from '../../state/stores';
import type { PaneModel } from './PackageDetailPane';

const errText = (e: unknown): string => String(e instanceof Error ? e.message : e).replace(/^Error: /, '');

export function RemoveDialog({
  m,
  dependents,
  onClose,
  onDone,
}: {
  m: PaneModel;
  /** the installed packages that need it, furthest first (they go before it) */
  dependents: { id: string; title: string }[];
  onClose(): void;
  onDone(text: string, bad?: boolean): void;
}) {
  const engine = useUi((s) => s.engine);
  const [running, setRunning] = useState(false);
  const go = async (): Promise<void> => {
    if (!engine) return;
    setRunning(true);
    const order = [...dependents, { id: m.id, title: m.title }];
    const gone: string[] = [];
    try {
      for (const p of order) {
        await engine.libraryOp({ op: 'uninstall', id: p.id, keepData: true });
        gone.push(p.title);
      }
      onDone(`Uninstalled ${gone.join(', ')}.`);
    } catch (e) {
      const left = order.slice(gone.length).map((p) => p.title);
      onDone(`${errText(e)} Uninstalled: ${gone.join(', ') || 'nothing'}. Not uninstalled: ${left.join(', ')}.`, true);
    }
    setRunning(false);
    onClose();
  };
  return (
    <Dialog
      title={`Uninstall ${m.title}`}
      onClose={onClose}
      size="small"
      footer={
        <>
          {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the dialog opens with focus on its safe control */}
          <button type="button" onClick={onClose} disabled={running} autoFocus>
            Cancel
          </button>
          <button type="button" className="danger" disabled={running} onClick={() => void go()}>
            {dependents.length ? `Uninstall all ${dependents.length + 1}` : 'Uninstall'}
          </button>
        </>
      }
    >
      <div className="pkg-apply" data-testid="pkg-remove">
        {dependents.length > 0 ? (
          <>
            <p role="alert" className="pkg-warn">
              {dependents.length === 1 ? `${dependents[0].title} needs` : `${dependents.length} installed packages need`} {m.title}.
            </p>
            <p>If you uninstall {m.title}, these stop working, so they are uninstalled too:</p>
            <ul className="pkg-apply-list" aria-label="Packages that need it" data-testid="pkg-remove-dependents">
              {dependents.map((d) => (
                <li key={d.id}>
                  <strong>{d.title}</strong> <span className="dim">{d.id}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>
            Uninstall {m.title} from this computer? Its settings and data in each world are kept unless you reset them.
          </p>
        )}
      </div>
    </Dialog>
  );
}
