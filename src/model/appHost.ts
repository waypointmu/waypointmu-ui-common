// What the app gives the shared renderer (packages/model-view): package pictures, web links through
// the app's opener, and Mudlet's links.
import { createElement, type ReactNode } from 'react';
import { ModelHostProvider, type ModelHost } from '../../packages/model-view/src';
import { openExternal } from '../api/wails';
import { renderScene3d } from './scene3d';
import { mudletImage } from '../mudlet/images';
import { useSessions, useSettings, useUi } from '../state/stores';
import { findTheme, themeIdFor } from '../themes';
import { effectiveOutputColours, fixesUnreadable, outputAnsi } from '../themes/outputColours';
import { resolveStyle } from '../lib/runs';
import { worldOf } from '../lib/worldof';
import { useTabThemes } from '../themes/tabThemes';
import { useA11y } from '../a11y/store';

export const appHost: ModelHost = {
  // only a Mudlet world has files the window can ask for (App.MudletFile)
  resolveImage: (session, path) =>
    useSessions.getState().sessions[session]?.mudlet ? mudletImage(session, path) : undefined,
  // the engine draws 3D ships; the app serves them (mud3d.go)
  modelPicture: (_session, picture) => `mud3d/${picture}`,
  // a "mud3d" node's 3D view is drawn in WebGL (wp-mudart-render, from the Studio's checkout beside this one)
  renderWidget: renderScene3d,
  // the colours of a messages row's runs go through the main output's own resolver
  gameStyle: (s) => {
    const st = useSettings.getState().settings;
    const sess = useSessions.getState();
    const world = sess.fg ? worldOf(sess.sessions[sess.fg]) || undefined : undefined;
    const theme = findTheme(themeIdFor(useUi.getState().worlds.find((w) => w.id === world)?.theme ?? useTabThemes.getState().by[sess.fg ?? ''], st.theme));
    const own = useUi.getState().worlds.find((w) => w.id === world)?.outputColours;
    const mode = effectiveOutputColours(st.outputColours, own);
    const a = useA11y.getState();
    const readable = a.enabled ? a.readableColours : a.readableColoursStandard;
    const r = resolveStyle(
      { s: '', fg: s.fg, bg: s.bg, b: s.b || undefined, rev: s.rev || undefined },
      { fg: theme.fg, bg: theme.bg, ansi: outputAnsi(theme, mode) },
      { boldAsBright: st.boldAsBright, minContrast: st.minContrast, readable, fixUnreadable: fixesUnreadable(mode) },
    );
    return { fg: r.fg, bg: r.bg, b: r.b };
  },
  openLink: (_session, href) => openExternal(href),
  runLink: (session, link) => {
    const engine = useUi.getState().engine;
    if (!link.startsWith('mudlet:') || !engine) return false;
    void engine
      .mudletLink(session, link, 0)
      .catch((e: unknown) => useUi.getState().toast('error', String(e)));
    return true;
  },
};

export const AppHost = ({ children }: { children: ReactNode }) =>
  createElement(ModelHostProvider, { host: appHost, children });
