import { can } from '../../lib/caps';
import { useEffect, useRef, useState } from 'react';
import type { PermAnswer, PermQuestion } from '../../api/types';
import { useUi } from '../../state/stores';
import { Dialog } from './Dialog';
import { displayWorldName } from '../../lib/worldName';

/** What a permission lets a package do, in words (docs/design/06 "Permissions"). */
export function describeCap(cap: string): string {
  const [head, ...rest] = cap.split(':');
  const arg = rest.join(':');
  switch (head) {
    case 'net':
      return `connect to ${arg || 'the network'} (web requests and websockets)`;
    case 'fs':
      return rest[0] === 'write'
        ? `write files in ${rest.slice(1).join(':') || (!can('localFiles') ? 'files you pick in this browser' : 'a folder you pick')}`
        : `read files in ${rest.slice(1).join(':') || (!can('localFiles') ? 'files you pick in this browser' : 'a folder you pick')}`;
    case 'notify':
      return !can('osNotifications') ? 'show notifications' : 'show desktop notifications';
    case 'media':
      return 'play sound';
    case 'clipboard':
      return 'put text on the clipboard';
    case 'session':
      return arg === 'send'
        ? 'send commands to the game'
        : arg === 'lines'
          ? 'read the text the game sends'
          : arg === 'capture'
            ? 'send commands to the game quietly and read their answers (neither is shown)'
            : cap;
    case 'input':
      return 'see everything you type, passwords included, and change it, drop it or send something else in its place';
    case 'gmcp':
      return arg === 'supports'
        ? 'add to the GMCP packages the client supports'
        : `read and send GMCP ${arg}`;
    case 'ui':
      if (arg.startsWith('slot') || arg.startsWith('bar')) return arg.includes(':') ? `put things in the ${arg.split(':')[1]} place on your screen` : 'put things anywhere on your screen';
      if (arg === 'overlay.cover') return 'draw over your game text';
      if (arg.startsWith('overlay.other')) return arg.includes(':') ? `draw over the window ${arg.slice(arg.indexOf(':') + 1)} of another package` : 'draw over any window of any other package';
      if (arg === 'overlay') return 'put items on its own windows';
      return arg === 'client'
        ? 'add menus, toolbars and panes to the client'
        : 'open its own full-screen workspaces';
    case 'store':
      return 'keep its own stored data';
    case 'worlds':
      return 'see and act in every world';
    case 'process':
      return !can('runPrograms') ? 'run a program (not available in the browser)' : 'run a program on this computer';
  }
  return cap;
}

/** The world's name when the question names a saved world by id. */
function worldName(world: string): string {
  const w = useUi.getState().worlds.find((x) => x.id === world || x.name === world);
  return displayWorldName(w?.name ?? (world || 'no world'));
}

/**
 * The permission prompt (docs/design/06 "How a grant is asked"): one question at a time, naming
 * the world, the package or extension, its signer or "unsigned", the permission and why. Questions
 * queue; one answered elsewhere (another window) is dropped. Questions already waiting
 * when the window loads are fetched with pendingPermissions.
 */
export function PermissionPromptHost() {
  const engine = useUi((s) => s.engine);
  const [queue, setQueue] = useState<PermQuestion[]>([]);

  useEffect(() => {
    if (!engine) return;
    let live = true;
    const add = (qs: PermQuestion[]): void =>
      setQueue((cur) => [...cur, ...qs.filter((q) => !cur.some((c) => c.id === q.id))]);
    const offAsk = engine.on('perm-ask', (q) => add([q]));
    const offDone = engine.on('perm-answered', (p) => setQueue((cur) => cur.filter((q) => q.id !== p.id)));
    void engine
      .pendingPermissions()
      .then((qs) => live && add(qs))
      .catch(() => undefined);
    return () => {
      live = false;
      offAsk();
      offDone();
    };
  }, [engine]);

  const q = queue[0];
  // an answer on its way, and what went wrong with the last one: both shown INSIDE the dialog (a toast would sit under it)
  const [sending, setSending] = useState<PermAnswer | null>(null);
  const [slow, setSlow] = useState(false);
  const [failed, setFailed] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    // a new question starts clean
    setSending(null);
    setSlow(false);
    setFailed('');
  }, [q?.id]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  if (!q) return null;

  const answer = (a: PermAnswer): void => {
    if (sending && !slow) return; // one answer at a time; after a few seconds without a reply the buttons work again
    const id = q.id;
    setSending(a);
    setSlow(false);
    setFailed('');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSlow(true), 6000);
    const done = (): void => {
      if (timer.current) clearTimeout(timer.current);
      setSending(null);
    };
    void Promise.resolve(engine?.answerPermission(id, a))
      .then(() => {
        done();
        setQueue((cur) => cur.filter((x) => x.id !== id));
      })
      .catch((e: unknown) => {
        done();
        const msg = e instanceof Error ? e.message : String(e);
        if (/already answered|no permission question/i.test(msg)) {
          // answered elsewhere (another window): nothing to ask any more
          setQueue((cur) => cur.filter((x) => x.id !== id));
          return;
        }
        setFailed(msg); // stays open: the player can try again or answer another way
      });
  };
  const busy = !!sending && !slow;

  const what = q.kind === 'extension' ? 'extension' : 'package';
  return (
    <Dialog
      key={q.id}
      title="Permission request"
      onClose={() => answer('deny')}
      footer={
        <>
          <button type="button" data-autofocus disabled={busy} onClick={() => answer('deny')}>
            Deny
          </button>
          <button type="button" disabled={busy} onClick={() => answer('once')}>
            Allow once
          </button>
          <button type="button" className="primary" disabled={busy} onClick={() => answer('always')}>
            {q.world ? 'Always allow in this world' : 'Always allow'}
          </button>
          {q.everyWorld && (
            <button type="button" disabled={busy} onClick={() => answer('everyworld')}>
              Allow in every world
            </button>
          )}
        </>
      }
    >
      <p>
        The {what} <strong>{q.subject}</strong>
        {q.world ? (
          <>
            {' '}
            in <strong>{worldName(q.world)}</strong>
          </>
        ) : (
          ' (for the whole client)'
        )}{' '}
        asks to{' '}
        <strong>{q.wording || describeCap(q.cap)}</strong>.
      </p>
      {q.warning && (
        // a package that is not the client's own asking to affect the screen beyond its own windows (perm.Warning)
        <p role="alert" className={`perm-warning perm-warning-${q.warnLevel ?? 1}`} data-testid="perm-warning">
          <strong>{q.warnLevel === 2 ? 'Warning: this is a broad permission. ' : 'Warning. '}</strong>
          {q.warning}
        </p>
      )}
      <dl className="perm-facts">
        <dt>World</dt>
        <dd>{q.world ? worldName(q.world) : 'all of them'}</dd>
        <dt>{what === 'extension' ? 'Extension' : 'Package'}</dt>
        <dd>{q.subject}</dd>
        <dt>Signed by</dt>
        <dd>{q.signer ? <code>{q.signer}</code> : 'unsigned'}</dd>
        <dt>Permission</dt>
        <dd>
          <code>{q.cap}</code>
        </dd>
        {q.why && (
          <>
            <dt>Why</dt>
            <dd>{q.why}</dd>
          </>
        )}
      </dl>
      {(failed || slow) && (
        <p role="alert" className="perm-error">
          {failed
            ? `The answer was not accepted: ${failed}. Try again.`
            : 'The client has not confirmed the answer yet. Try again.'}
        </p>
      )}
      <p className="hint">
        Allow once: until it stops. Always: remembered{q.world ? ' for this world and' : ' for'} this signer (revoke it in
        Preferences, Security). Deny: for this session; it may ask once more next time.
        {queue.length > 1 ? ` ${queue.length - 1} more waiting: they come one after another, after this one.` : ''}
      </p>
    </Dialog>
  );
}
