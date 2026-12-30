// What a world offers the widget container: the docked windows of its packages (base GMCP) and its
// GMCP+ widgets, as one list. Only here do the two differ. Where a game or a package asked for
// them to be is not read: placement is the player's.
import { useMemo, type ReactNode } from 'react';
import { useModel, treeById } from '../model/store';
import type { Layout, Placement } from '../model/types';
import type { PanelView } from '../api/types';
import { edgeOf, floatFrac } from '../model/dock';
import { attentionMark, modelWindows } from '../model/ModelWindows';
import { ServerWidgetBody, WidgetBody } from './WidgetBody';
import { arrange, isHidden, removeWidget, useGplus } from '../gplus/store';
import type { SourceActions } from './WidgetMenu';
import { useUserWidgets } from './userWidgets';
import { placePanel, popOutPanel } from '../devtools/winnav';
import { ownTitle, PackageMark, packageOf } from './attribution';
import '../../packages/model-view/src/model.css';
import '../model/model.css';
import '../../packages/model-view/src/gplus/gplus.css';
import '../gplus/gplus.css';
import './userWidgets.css';

/** A phone or tablet app has one window: there is nothing for a widget to pop out into. */
const oneWindow = (): boolean => document.documentElement.hasAttribute('data-wpmu-tablet') || ['phone', 'tablet'].includes(document.documentElement.dataset.wpmuForm ?? '');

export interface OfferedWidget {
  /** unique in the world, and the same next session: what the arrangement holds */
  id: string;
  title: string;
  /** the package whose window it is */
  pkg?: string;
  mark?: ReactNode;
  popOut?: () => void;
  /** its package asked for no title bar (the player's own choice wins) */
  bare?: boolean;
  /** the package's picture, before the name */
  icon?: ReactNode;
  /** a script floats it: where, as fractions of the space, until the player moves it */
  float?: { x: number; y: number; w: number; h: number };
  /** the size its script asked for, in pixels: a float is drawn at it, capped to the space */
  px?: { w: number; h: number };
  /** closes the script's window; without it the close button only hides the widget */
  dismiss?: () => void;
  /** it floats and is never docked */
  floatOnly?: boolean;
  /** what only its source can do for it, for the widget's menu */
  actions?: SourceActions;
  content: ReactNode;
}

/** Whether a package's window goes in the container: a docked, titled, movable one. A float, a
 * locked adjustable or a chromeless strip stays where the window manager has it. */
export function containable(p: Placement, panels: readonly PanelView[] | undefined): boolean {
  const v = panels?.find((x) => x.window === p.window);
  // a window a script floats is a floating widget, and one without chrome is such a widget with no title bar
  return !v?.fixed && (!v?.chrome || v.chrome === 'title' || (v.chrome === 'none' && edgeOf(p) === 'float'));
}

export function containedWindows(layout: Layout | undefined, panels: readonly PanelView[] | undefined): Placement[] {
  // The window manager's room is the game text's size. The container places these itself, so a window it
  // found no room for stays: dropping it would change that size, which brings it back, without end.
  return modelWindows(layout, true).filter((p) => containable(p, panels));
}

const floatBox = (l: Layout, p: Placement): { x: number; y: number; w: number; h: number } => {
  const f = floatFrac(l, p);
  return { x: f.X, y: f.Y, w: f.W, h: f.H };
};

/** A package marks a panel that draws its own header with the style -wpmu-titlebar: off, on it or just inside. */
function untitled(n: { props?: Record<string, unknown>; children?: unknown[] }, depth = 0): boolean {
  const css = (n.props?.style as { css?: Record<string, unknown> } | undefined)?.css;
  if (css?.['-wpmu-titlebar'] === 'off') return true;
  return depth < 2 && (n.children ?? []).some((c) => untitled(c as Parameters<typeof untitled>[0], depth + 1));
}

export function useOfferedWidgets(session: string): OfferedWidget[] {
  const layout = useModel((s) => s.layouts[session]);
  const trees = useModel((s) => s.trees);
  const panels = useModel((s) => s.panels[session]);
  const popped = useModel((s) => s.popped);
  const model = useGplus((s) => s.by[session]?.model);
  const hidden = useGplus((s) => isHidden(s, session));
  const mine = useUserWidgets((s) => s.by[session]?.widgets);
  return useMemo(() => {
    const out: OfferedWidget[] = [];
    const seen = new Set<string>();
    for (const p of containedWindows(layout, panels)) {
      if (!layout || seen.has(p.window)) continue;
      // the window manager's own tab groups come apart here: tabs are the player's
      for (const win of p.tabs?.length ? p.tabs : [p.window]) {
        if (seen.has(win) || popped.includes(`${session}\u0000${win}`)) continue;
        const tid = layout.trees?.[win] ?? '';
        const t = treeById(trees, tid);
        if (!t?.root) continue;
        seen.add(win);
        const panel = panels?.find((v) => v.window === win);
        const pkg = packageOf(panel?.owner);
        const title = ownTitle(layout.titles?.[win] || t.surface.title || win, pkg);
        const m = attentionMark(panel);
        out.push({
          id: `win:${win}`,
          title,
          pkg: pkg ?? undefined,
          icon: panel?.icon?.startsWith('data:image/') ? <img className="ws-icon" src={panel.icon} alt="" /> : undefined,
          bare: panel?.chrome === 'none' || untitled(t.root),
          ...(edgeOf(p) === 'float' ? { float: floatBox(layout, p), dismiss: () => void placePanel(win, 'hide') } : {}),
          ...(panel?.floatOnly ? { floatOnly: true } : {}),
          ...(panel?.width && panel.height ? { px: { w: panel.width, h: panel.height } } : {}),
          mark: (
            <>
              {panel?.icon ? null : <PackageMark pkg={pkg} show={panel?.showPackage} />}
              {m && (
                <span role="img" className={`mw-attn ${m.cls}`} title={m.label} aria-label={m.label}>
                  {m.mark}
                </span>
              )}
            </>
          ),
          popOut: oneWindow() ? undefined : () => popOutPanel(session, win, title),
          content: <WidgetBody source={{ from: 'package', session, window: win, tree: tid, root: t.root, theme: layout.theme, state: layout.state }} />,
        });
      }
    }
    if (model && model.presentation !== 'text' && !hidden) {
      for (const w of model.widgets ?? []) {
        if (w.window) continue;
        out.push({
          id: `gp:${w.id}`,
          title: w.name || w.id,
          mark: w.pinned && (
            <span className="ws-pin" role="img" aria-label="Kept at every place" title="Kept at every place">
              ●
            </span>
          ),
          actions: {
            styles: w.styles ?? undefined,
            style: w.style,
            setStyle: (id) => void arrange(session, { op: 'style', id: w.id, value: id }),
            pinned: !!w.pinned,
            setPinned: (on) => void arrange(session, { op: 'pin', id: w.id, on }),
            remove: () => void removeWidget(session, w.id),
          },
          popOut: oneWindow() ? undefined : () => void arrange(session, { op: 'options', id: w.id, window: true }),
          content: <ServerWidgetBody session={session} widget={w} />,
        });
      }
    }
    // a widget that is on and has not been sent its data yet still has its window, saying so
    for (const u of mine ?? []) {
      const id = u.expect?.[0] ? `win:${u.expect[0]}` : '';
      if (!id || !u.enabled || seen.has(id.slice(4)) || out.some((w) => w.id === id) || popped.includes(`${session}\u0000${id.slice(4)}`)) continue;
      out.push({
        id,
        title: u.name || u.id,
        content: (
          <p className="uw-waiting" role="status">
            Waiting for data…
          </p>
        ),
      });
    }
    return out;
  }, [session, layout, trees, panels, popped, model, hidden, mine]);
}
