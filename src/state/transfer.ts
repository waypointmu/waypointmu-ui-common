// A game's package download, by the session it is shown in (event 'package-transfer'): the progress strip over
// the input line and the status bar's message. A screen reader hears the start and how it ended, once each.
import { create } from 'zustand';
import type { EngineAPI } from '../api/types';
import type { PackageTransfer } from '../api/mudlet';
import { announce } from '../a11y/announce';

/** How long "installed" and "cancelled" stay in the status bar. A failure stays until dismissed. */
export const TRANSFER_LINGER_MS = 6000;

export const useTransfers = create<{ bySession: Record<string, PackageTransfer> }>(() => ({ bySession: {} }));

const timers = new Map<string, ReturnType<typeof setTimeout>>();
/** what was last said per session, so a stage that comes again is not said again */
const said = new Map<string, string>();

function drop(session: string): void {
  useTransfers.setState((s) => {
    const next = { ...s.bySession };
    delete next[session];
    return { bySession: next };
  });
}

function speech(t: PackageTransfer): [key: string, text: string] | undefined {
  switch (t.stage) {
    case 'downloading':
    case 'retrying':
      return ['downloading', `Downloading ${t.of === 1 ? 'a package' : `${t.of ?? ''} packages`} from the game.`];
    case 'installed':
    case 'cancelled':
      return [t.stage, t.message ?? ''];
    case 'failed':
      return [t.stage, `${t.message ?? ''} Retry and Dismiss are above the input line.`];
  }
  return undefined;
}

export function applyTransfer(t: PackageTransfer): void {
  const id = t.session;
  clearTimeout(timers.get(id));
  timers.delete(id);
  if (!t.stage) {
    said.delete(id);
    drop(id);
    return;
  }
  useTransfers.setState((s) => ({ bySession: { ...s.bySession, [id]: t } }));
  const say = speech(t);
  if (say && said.get(id) !== say[0]) {
    said.set(id, say[0]);
    announce(say[1]);
  }
  if (t.stage === 'installed' || t.stage === 'cancelled' || t.stage === 'failed') said.delete(id);
  if (t.stage === 'installed' || t.stage === 'cancelled') {
    timers.set(
      id,
      setTimeout(() => {
        timers.delete(id);
        drop(id);
      }, TRANSFER_LINGER_MS),
    );
  }
}

export function resetTransfers(): void {
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
  said.clear();
  useTransfers.setState({ bySession: {} });
}

export function followTransfers(engine: EngineAPI): () => void {
  const off = engine.on('package-transfer', applyTransfer);
  // what began or failed before this window was listening
  void engine
    .packageTransfers()
    .then((ts) => ts.filter((t) => !useTransfers.getState().bySession[t.session]).forEach(applyTransfer))
    .catch(() => undefined);
  return off;
}
