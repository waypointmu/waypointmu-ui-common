import { useEffect } from 'react';
import { useSessions, useSettings, useUi } from '../state/stores';
import { announce } from './announce';
import { useA11y } from './store';
import { transitions } from './transitions';
import type { Memory, Snap } from './transitions';
import { resetReadCursor } from './commands';
import { REVIEW_KEY } from './keys';

function snap(): Snap {
  const s = useSessions.getState();
  const sessions: Snap['sessions'] = {};
  for (const [id, x] of Object.entries(s.sessions))
    sessions[id] = { name: x.name, state: x.state, link: x.link, unread: x.unread };
  return { fg: s.fg, sessions, paused: s.fg ? s.paused[s.fg] : undefined };
}

/**
 * The parts of Accessibility mode that watch the app and need no markup: the mode's attribute on the page,
 * the old Screen-reader setting adopted and mirrored, announcements of transitions, and the screen reader
 * question at start. Mounted once by the app.
 */
export function A11yWatchers() {
  const enabled = useA11y((s) => s.enabled);
  const engine = useUi((s) => s.engine);
  const legacy = useSettings((s) => s.settings.screenReader);
  const loaded = useSettings((s) => s.loaded);

  // the mode on the page: CSS and tests hang off it (no motion or effects, the focus ring of the output)
  useEffect(() => {
    const root = document.documentElement;
    if (enabled) root.dataset.a11y = 'on';
    else delete root.dataset.a11y;
    resetReadCursor();
    if (enabled) {
      // what the mode does not have is closed when it is turned on
      const ui = useUi.getState();
      if (ui.dialog === 'files' || ui.dialog === 'widget-manager' || ui.dialog === 'gplus') ui.openDialog(null);
      if (ui.view === 'screen') ui.setView('terminal');
    }
    return () => void delete root.dataset.a11y;
  }, [enabled]);

  // the old "Screen-reader mode" setting: adopted once by a profile with no stored choice, and kept in step after
  useEffect(() => {
    useA11y.setState({
      mirror: (on) => {
        const st = useSettings.getState();
        if (st.settings.screenReader === on) return;
        const next = { ...st.settings, screenReader: on };
        st.set(next);
        void useUi
          .getState()
          .engine?.saveSettings(next)
          .catch(() => undefined);
      },
    });
    return () => useA11y.setState({ mirror: null });
  }, []);
  useEffect(() => {
    if (loaded) useA11y.getState().adoptLegacy(legacy);
  }, [loaded, legacy]);

  // transitions: connection, link, switching worlds, pause, activity elsewhere
  useEffect(() => {
    if (!enabled) return;
    let prev = snap();
    const mem: Memory = { at: {} };
    return useSessions.subscribe(() => {
      const next = snap();
      const p = useA11y.getState();
      const said = transitions(prev, next, p, mem, Date.now());
      prev = next;
      for (const t of said) announce(t);
    });
  }, [enabled]);

  // a screen reader running at start: ask once, or turn the mode on by itself (Preferences > Accessibility)
  useEffect(() => {
    if (!engine?.screenReaderActive) return;
    let live = true;
    void engine
      .screenReaderActive()
      .then((on) => {
        const a = useA11y.getState();
        if (!live || !on || a.detect === 'off') return;
        if (a.detect === 'auto') {
          if (!a.enabled) a.setEnabled(true);
          announce(
            `Accessibility mode is on because a screen reader was detected. ${REVIEW_KEY} opens the review pane. Alt+Shift+A turns the mode off. Preferences, Accessibility, can stop this.`,
          );
        } else if (!a.asked && !a.enabled) a.setAskOpen(true);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine]);

  return null;
}
