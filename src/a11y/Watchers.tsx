import { useEffect } from 'react';
import { getBuffer, useSessions, useSettings, useUi } from '../state/stores';
import { lineText } from '../lib/runs';
import { newerThan } from '../components/output/LiveRegion';
import { ActivityTracker, importantReason, wordList } from './activity';
import { playCue } from './cue';
import { announce } from './announce';
import { withSource } from './debuglog';
import { useA11y } from './store';
import { say } from './words';
import { levelOf } from './verbosity';
import { transitions } from './transitions';
import { AutoReconnector, reconnecting } from './reconnect';
import type { Memory, Snap } from './transitions';
import { resetReadCursor } from './commands';
import { REVIEW_KEY } from './keys';
import { useRules } from './rules/store';
import { applyPaused } from './rules/ops';
import { migrateFilters, newRuleIds, useFilters } from './filter/settings';
import { newRulesNotice } from './filter/notice';
import { setNativeHost } from './nativeAnnounce';
import { lookForNew, markTold } from './filter/suggestions';

function snap(): Snap {
  const s = useSessions.getState();
  const sessions: Snap['sessions'] = {};
  for (const [id, x] of Object.entries(s.sessions))
    sessions[id] = { name: x.name, state: x.state, link: x.link, unread: x.unread, endReason: x.endReason };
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
  const rulesPaused = useRules((s) => s.paused);

  // "Disable all announcement rules" is kept by the window and told to the engine again whenever it starts
  useEffect(() => {
    if (engine && rulesPaused) void applyPaused(engine, true).catch(() => undefined);
  }, [engine, rulesPaused]);

  // the older quiet list and decoration setting become filters once; a release that added rules says so once
  useEffect(() => {
    if (!enabled) return;
    const a = useA11y.getState();
    migrateFilters({ silenceDecoration: a.silenceDecoration, mutePatterns: a.mutePatterns });
    const f = useFilters.getState();
    const fresh = newRuleIds(f);
    if (fresh.length > 0) {
      announce(newRulesNotice(fresh.length));
      f.markSeen();
    }
  }, [enabled]);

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

  // the native menu follows the shell that is showing (desktop: the menus of the accessible shell have only what it has)
  useEffect(() => {
    void engine?.setAccessibleShell?.(enabled).catch(() => undefined);
    return () => void engine?.setAccessibleShell?.(false).catch(() => undefined);
  }, [engine, enabled]);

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

  // transitions: connection, link, switching worlds, pause
  useEffect(() => {
    if (!enabled) return;
    let prev = snap();
    const mem: Memory = { at: {} };
    const auto = new AutoReconnector();
    const stop = useSessions.subscribe(() => {
      const next = snap();
      const p = useA11y.getState();
      const said = transitions(prev, next, { announceConnection: p.announceConnection, announcePause: p.announcePause, level: levelOf(p), autoReconnect: p.autoReconnect, quiet: reconnecting }, mem, Date.now());
      auto.see(prev, next, p.autoReconnect);
      prev = next;
      for (const t of said) withSource('status transition', () => announce(t));
    });
    return () => {
      stop();
      auto.dispose();
    };
  }, [enabled]);

  // activity in the worlds that are not in front: frequency, per-world choice, important lines (a11y/activity.ts)
  useEffect(() => {
    if (!enabled) return;
    const tracker = new ActivityTracker(
      {
        say: (t: string) => withSource('activity in another world', () => announce(t)),
        cue: (sentence) => {
          if (!playCue() && useA11y.getState().activityCue === 'sound') withSource('activity in another world', () => announce(sentence));
        },
      },
      () => useA11y.getState(),
      Date.now,
      () => levelOf(useA11y.getState()),
    );
    const chars = new Map<string, string>();
    const loadChars = (): void => {
      const eng = useUi.getState().engine;
      void eng
        ?.listWorlds()
        .then((ws) => {
          chars.clear();
          for (const w of ws) if (w.login?.charName) chars.set(w.name, w.login.charName);
        })
        .catch(() => undefined);
    };
    loadChars();
    const seen = new Map<string, { unread: number; seq: number }>();
    const first = useSessions.getState();
    for (const [id, x] of Object.entries(first.sessions)) seen.set(id, { unread: x.unread, seq: getBuffer(id).last });
    let fg = first.fg;
    if (fg) tracker.visit(fg);
    let count = Object.keys(first.sessions).length;
    const off = useSessions.subscribe((s) => {
      const p = useA11y.getState();
      if (s.fg !== fg) {
        fg = s.fg;
        if (fg) tracker.visit(fg);
      }
      const n = Object.keys(s.sessions).length;
      if (n !== count) {
        count = n;
        loadChars();
      }
      for (const [id, x] of Object.entries(s.sessions)) {
        const was = seen.get(id);
        const buf = getBuffer(id);
        seen.set(id, { unread: x.unread, seq: buf.last });
        if (!was || id === s.fg || !p.speakOtherWorlds) continue;
        let important = false;
        if (buf.last > was.seq) {
          const ctx = { charName: chars.get(x.name), words: wordList(p.importantWords) };
          for (const l of newerThan(buf.lines, was.seq).slice(-50)) {
            if (l.kind !== 'game' || l.a11y?.mute) continue; // a muted line (a TinyFugue rule) is not important either
            const text = lineText(l.spans).trim();
            if (text && importantReason(text, ctx)) {
              important = true;
              tracker.important(id, x.name, text);
              window.dispatchEvent(new CustomEvent('wpmu:a11y-important', { detail: { session: id } })); // the accessible shell marks the world in its list
            }
          }
        }
        if (!important && x.unread > was.unread) tracker.text(id, x.name);
      }
    });
    return () => {
      off();
      tracker.dispose();
    };
  }, [enabled]);

  // what the host offers for speaking through the system (macOS VoiceOver announcements): the setting is shown only when it does
  useEffect(() => {
    if (!engine?.announceNativeAvailable || !engine.announceNative) return setNativeHost(null);
    let live = true;
    void engine
      .announceNativeAvailable()
      .then((ok) => {
        if (live && ok) setNativeHost((text, priority) => engine.announceNative!(text, priority));
      })
      .catch(() => undefined);
    return () => {
      live = false;
      setNativeHost(null);
    };
  }, [engine]);

  // suggested filters: now and then the recent output is looked at (in memory, nothing leaves); a count is said once when there is something new
  useEffect(() => {
    if (!enabled) return;
    let lastSaid = 0;
    const look = (): void => {
      if (!useFilters.getState().suggest.on) return;
      if (useUi.getState().dialog === 'a11y-manager') return;
      const { n, fresh } = lookForNew();
      if (fresh.length > 0 && Date.now() - lastSaid > 10 * 60 * 1000) {
        lastSaid = Date.now();
        markTold(fresh);
        announce(say('sg.told', { n, filters: n === 1 ? 'filter' : 'filters', key: 'Alt+Shift+F' }));
      }
    };
    const first = setTimeout(look, 30_000);
    const every = setInterval(look, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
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
          announce(say('mode.detected', { key: REVIEW_KEY }));
        } else if (!a.asked && !a.enabled) a.setAskOpen(true);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine]);

  return null;
}
