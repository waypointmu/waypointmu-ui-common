// Listens for the engine's "surface" events (the latest frame of a canvas item's surface), and for
// Esc Esc: every overlay and shell item of scripts is hidden at once, with a notice that says so;
// the same again, or Layout, Show overlays, shows them. Also the notice itself (a status region).
import { useEffect } from 'react';
import { useUi } from '../state/stores';
import { useOverlays } from './store';
import './surfaces.css';

const WINDOW_MS = 600;

export function SurfacesFeed() {
  const engine = useUi((s) => s.engine);
  const notice = useOverlays((s) => s.notice);
  useEffect(() => {
    if (!engine) return undefined;
    return engine.on('surface', (f) => {
      if (f && typeof f.session === 'string') useOverlays.getState().frame(f);
    });
  }, [engine]);
  useEffect(() => {
    let last = 0;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (useUi.getState().dialog) return;
      const now = Date.now();
      if (now - last <= WINDOW_MS) {
        last = 0;
        const o = useOverlays.getState();
        if (o.hiddenAll) o.showAll();
        else o.hideAll();
      } else last = now;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => useOverlays.setState({ notice: '' }), 8000);
    return () => clearTimeout(t);
  }, [notice]);
  return (
    <div className="ov-notice" role="status" aria-live="polite">
      {notice}
    </div>
  );
}
