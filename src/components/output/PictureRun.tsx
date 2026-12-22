import { useEffect, useState } from 'react';
import type { ImageMode } from '../../api/types';
import type { Run } from '../../lib/runs';
import { loadPicture, peekFailure, peekPicture } from '../../lib/pictures';
import { useSessions, useSettings, useUi } from '../../state/stores';
import { useA11yOn } from '../../a11y/store';
import { worldOf } from '../../lib/worldof';

/** The picture mode in force for a session's world: the world's own choice, else the global one, else auto. */
export function useImageMode(session: string | undefined): ImageMode {
  const global = useSettings((s) => s.settings.images);
  const worldMode = useUi((s) => {
    const id = session ? worldOf(useSessions.getState().sessions[session]) || undefined : undefined;
    return id ? s.worlds.find((w) => w.id === id)?.images : undefined;
  });
  // Accessibility mode shows a picture's alternative text, never the picture (MXP and Pueblo images included)
  return useA11yOn() ? 'off' : worldMode || global || 'auto';
}

type View = { pic: ReturnType<typeof peekPicture>; failure?: string };

/**
 * A picture a game sent. It is drawn from what the engine fetched (a data: URI), never from the game's address.
 * While it loads, and if it cannot be shown (or pictures are off), the alternative text stands in. Only a row
 * that has a picture pays for this component.
 */
export function PictureRun({ img, session }: { img: NonNullable<Run['img']>; session?: string }) {
  const engine = useUi((s) => s.engine);
  const mode = useImageMode(session);
  const enabled = mode !== 'off' && !!engine && !!session;
  const [view, setView] = useState<View>(() => (enabled ? { pic: peekPicture(session!, img.src), failure: peekFailure(session!, img.src) } : { pic: undefined }));
  useEffect(() => {
    if (!enabled || !engine || !session) {
      setView({ pic: undefined });
      return;
    }
    const hit = peekPicture(session, img.src);
    if (hit) {
      setView({ pic: hit });
      return;
    }
    let live = true;
    setView({ pic: undefined, failure: peekFailure(session, img.src) });
    loadPicture(engine, session, img.src).then(
      (pic) => live && setView({ pic }),
      (e: unknown) => live && setView({ pic: undefined, failure: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      live = false;
    };
  }, [enabled, engine, session, img.src]);

  const { pic, failure } = view;
  if (pic) {
    const w = img.w ?? pic.w;
    const h = img.h ?? pic.h;
    return (
      <img
        className="pic"
        data-align={img.align}
        src={pic.data}
        alt={img.alt}
        width={w || undefined}
        height={h || undefined}
        draggable={false}
      />
    );
  }
  const reserve = enabled && !failure && (img.w || img.h) ? { minWidth: img.w, minHeight: img.h } : undefined;
  return (
    <span className="pic-alt" data-state={enabled ? (failure ? 'failed' : 'loading') : 'off'} title={failure} style={reserve}>
      {img.alt}
    </span>
  );
}
