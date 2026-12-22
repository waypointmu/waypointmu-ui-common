import { useEffect } from 'react';
import { useUi } from '../../state/stores';
import { describeLink, linkOf, refreshLinks, useRelayLinks } from '../../state/relayLinks';

/** A world's link state in the World manager's list: a short word for a screen reader and the eye. Nothing for a world with no link. */
export function RelayLinkBadge({ worldId }: { worldId: string }) {
  const link = useRelayLinks((s) => linkOf(s.links, worldId));
  if (!link) return null;
  const d = describeLink(link);
  return (
    <span className={d.problem ? 'wm-kind warn' : 'wm-kind'} data-testid={`link-${worldId}`} title={d.detail}>
      <span className="sr-only">Relay link: </span>
      {d.label}
    </span>
  );
}

/** The editor's account of a world's link, with Unlink. A broken link is explained and kept: no data is removed. */
export function RelayLinkSection({ worldId }: { worldId: string }) {
  const engine = useUi((s) => s.engine);
  const link = useRelayLinks((s) => linkOf(s.links, worldId));
  useEffect(() => {
    if (engine) void refreshLinks(engine);
  }, [engine]);
  if (!link) return null;
  const d = describeLink(link);
  return (
    <div className="wide" data-testid="link-section">
      <p className={d.problem ? 'hint warn' : 'hint'} role={d.problem ? 'alert' : 'status'}>
        {d.detail}
      </p>
      {engine?.unlinkWorld && (
        <button
          type="button"
          onClick={() =>
            void engine
              .unlinkWorld?.(worldId)
              .then(() => refreshLinks(engine))
              .then(() => useUi.getState().toast('info', 'Unlinked. The world and its data are kept.'))
              .catch((e) => useUi.getState().toast('error', String(e).replace(/^Error: /, '')))
          }
        >
          Unlink from relay world
        </button>
      )}
    </div>
  );
}
