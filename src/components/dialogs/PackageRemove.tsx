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
  // the dialog stays open through the run: a line per package, then what came of it
  const [state, setState] = useState<Record<string, { s: 'pending' | 'working' | 'done' | 'failed'; text: string }>>({});
  const [ended, setEnded] = useState<{ text: string; bad: boolean } | null>(null);
  const go = async (): Promise<void> => {
    if (!engine) return;
    setRunning(true);
    const order = [...dependents, { id: m.id, title: m.title }];
    const gone: string[] = [];
    setState(Object.fromEntries(order.map((p) => [p.id, { s: 'pending' as const, text: 'Waiting' }])));
    const mark = (id: string, st: 'working' | 'done' | 'failed', text: string): void => setState((v) => ({ ...v, [id]: { s: st, text } }));
    try {
      for (const p of order) {
        mark(p.id, 'working', 'Uninstalling…');
        try {
          await engine.libraryOp({ op: 'uninstall', id: p.id, keepData: true });
        } catch (e) {
          mark(p.id, 'failed', errText(e));
          throw e;
        }
        mark(p.id, 'done', 'Uninstalled');
        gone.push(p.title);
      }
      const text = `Uninstalled ${gone.join(', ')}.`;
      setEnded({ text, bad: false });
      onDone(text);
    } catch (e) {
      const left = order.slice(gone.length).map((p) => p.title);
      const text = `${errText(e)} Uninstalled: ${gone.join(', ') || 'nothing'}. Not uninstalled: ${left.join(', ')}.`;
      setEnded({ text, bad: true });
      onDone(text, true);
    }
    setRunning(false);
  };
  return (
    <Dialog
      title={`Uninstall ${m.title}`}
      onClose={onClose}
      size="small"
      footer={
        ended ? (
          <>
            {ended.bad && (
              <button type="button" onClick={() => { setEnded(null); setState({}); }}>
                Retry
              </button>
            )}
            {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the finished dialog's next move is closing it */}
            <button type="button" className="primary" onClick={onClose} autoFocus>
              Close
            </button>
          </>
        ) : (
          <>
            {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the dialog opens with focus on its safe control */}
            <button type="button" onClick={onClose} disabled={running} autoFocus>
              Cancel
            </button>
            <button type="button" className="danger" disabled={running} onClick={() => void go()}>
              {running ? 'Working…' : dependents.length ? `Uninstall all ${dependents.length + 1}` : 'Uninstall'}
            </button>
          </>
        )
      }
    >
      <div className="pkg-apply" data-testid="pkg-remove" aria-busy={running}>
        {Object.keys(state).length > 0 && (
          <ol className="pkg-apply-steps" aria-label="Steps" data-testid="pkg-remove-steps">
            {[...dependents, { id: m.id, title: m.title }].map((p) => (
              <li key={p.id} data-state={state[p.id]?.s}>
                <strong>{p.title}</strong> <span className={state[p.id]?.s === 'failed' ? 'err' : 'dim'}>{state[p.id]?.text}</span>
              </li>
            ))}
          </ol>
        )}
        {ended && (
          <p aria-live={ended.bad ? 'assertive' : 'polite'} className={ended.bad ? 'err' : undefined} data-testid="pkg-remove-result">
            {ended.bad ? `Failed: ${ended.text}` : ended.text}
          </p>
        )}
        {!ended && Object.keys(state).length === 0 && dependents.length > 0 ? (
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
        ) : !ended && Object.keys(state).length === 0 ? (
          <p>
            Uninstall {m.title} from this computer? Its settings and data in each world are kept unless you reset them.
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
