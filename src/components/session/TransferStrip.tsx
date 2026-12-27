// The strip directly above the input line while a game's packages are downloaded and installed: which package,
// how far, and Cancel; after a failure, why, with Retry and Dismiss. It takes its height from the output above,
// so the input line never moves, and keeps one height in every state.
import { useTransfers } from '../../state/transfer';
import { useUi } from '../../state/stores';
import type { PackageTransferOp } from '../../api/mudlet';
import './transfer.css';

const UNITS = ['B', 'KB', 'MB', 'GB'];

export function formatBytes(n: number): string {
  let i = 0;
  while (n >= 1024 && i < UNITS.length - 1) {
    n /= 1024;
    i++;
  }
  return `${i === 0 || n >= 100 ? Math.round(n) : n.toFixed(1)} ${UNITS[i]}`;
}

const SHOWN = new Set(['connecting', 'downloading', 'retrying', 'checking', 'installing', 'failed']);

export function TransferStrip({ sessionId }: { sessionId: string }) {
  const t = useTransfers((s) => s.bySession[sessionId]);
  const engine = useUi((s) => s.engine);
  if (!t || !SHOWN.has(t.stage)) return null;
  const failed = t.stage === 'failed';
  const op = (o: PackageTransferOp) => () => {
    void engine?.packageTransferOp(sessionId, o).catch((e: unknown) => useUi.getState().toast('error', e instanceof Error ? e.message : String(e)));
    // the button goes away with the strip: keep the keyboard on the input line
    if (o !== 'retry') document.querySelector<HTMLElement>('.inputline textarea, .inputline input')?.focus();
  };
  // checking and installing have every byte; without the sizes there is nothing to measure by
  const full = t.stage === 'checking' || t.stage === 'installing';
  const known = full || (t.total > 0 && t.stage === 'downloading');
  const percent = full ? 100 : known ? Math.floor((100 * t.done) / t.total) : 0;
  const label = t.stage === 'downloading' && t.name ? `${t.name} (${t.n} of ${t.of})` : t.message;
  const bytes = t.done > 0 ? `${formatBytes(t.done)}${t.total > 0 ? ` of ${formatBytes(t.total)}` : ''}` : '';
  return (
    <section className={`transferstrip ${t.stage}`} aria-label="Package download">
      <span className="transfer-name" title={label}>
        {label}
      </span>
      {!failed && (
        <>
          <div
            className={known ? 'transfer-bar' : 'transfer-bar unknown'}
            role="progressbar"
            aria-label="Package download progress"
            aria-valuemin={0}
            aria-valuemax={100}
            {...(known ? { 'aria-valuenow': percent } : {})}
            {...(bytes ? { 'aria-valuetext': known ? `${percent}%, ${bytes}` : bytes } : {})}
          >
            <div style={known ? { width: `${percent}%` } : undefined} />
          </div>
          <span className="transfer-bytes">{bytes}</span>
        </>
      )}
      {t.canCancel && (
        <button type="button" onClick={op('cancel')} aria-label="Cancel package download">
          Cancel
        </button>
      )}
      {failed && t.canRetry && (
        <button type="button" onClick={op('retry')} aria-label="Retry package download">
          Retry
        </button>
      )}
      {failed && (
        <button type="button" onClick={op('dismiss')} aria-label="Dismiss package download failure">
          Dismiss
        </button>
      )}
    </section>
  );
}
