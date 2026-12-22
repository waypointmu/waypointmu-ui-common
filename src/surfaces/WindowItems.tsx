// Items scripts attach to a window or one of its regions (wpmu.ui.target, docs/design 38):
//   inline  a strip on a side of the region; the content gets less room
//   edge    a strip on an edge of the window; the content gets less room, nothing is covered
//   over    drawn over the content, clipped to the region, never over the window's own chrome or the
//           input line (the layer lives inside the content rectangle only), click-through except on
//           its buttons and declared hit regions, never takes the keyboard focus, with an owner badge.
// The element tree is the same whether there are items or not (the frame is `display: contents`
// until there are), so wrapping a window's content never remounts it.
import type { ReactNode } from 'react';
import type { SlotEntry } from '../api/types';
import { Entry, useSlotClick } from '../slots/SlotRow';
import { useWindowEntries } from '../slots/store';
import { overStyle, regionBand, stripSide } from './placement';
import { useItemsShown, useOverlays } from './store';
import './surfaces.css';

type Side = 'top' | 'bottom' | 'left' | 'right';

export function WindowItems({
  session,
  windowKey,
  ownerOnly = false,
  children,
}: {
  session: string;
  /** the window's key ("textport", "pkg:x/y/z"); with ownerOnly an owner ("pkg:x/y") */
  windowKey: string;
  ownerOnly?: boolean;
  children: ReactNode;
}) {
  const all = useWindowEntries(session, windowKey, ownerOnly);
  const shown = useItemsShown(session);
  const allowDim = useOverlays((s) => s.allowDim);
  const click = useSlotClick(session);
  const entries = shown ? all : [];
  const strips: Record<Side, SlotEntry[]> = { top: [], bottom: [], left: [], right: [] };
  const over: SlotEntry[] = [];
  for (const e of entries) {
    if (e.mode === 'over') over.push(e);
    else strips[stripSide(e)].push(e);
  }
  const strip = (side: Side): ReactNode =>
    strips[side].length === 0 ? null : (
      <div className={`ov-strip ov-strip-${side}`} role="group" aria-label={side === 'top' || side === 'bottom' ? `Items ${side === 'top' ? 'above' : 'below'}` : `Items on the ${side}`}>
        {strips[side].map((e) => (
          <Entry key={`${e.package}/${e.target}/${e.id}`} e={e} click={click} session={session} />
        ))}
      </div>
    );
  const regions = [...new Set(over.map((e) => e.region ?? 'content'))];
  return (
    <div className={`ov-frame${entries.length ? ' ov-on' : ''}`} data-window={windowKey}>
      <div className="ov-edge ov-edge-top">{strip('top')}</div>
      <div className="ov-mid">
        <div className="ov-edge ov-edge-left">{strip('left')}</div>
        <div className="ov-content">
          {children}
          {over.length > 0 && (
            // after the content in the document: a screen reader reads them after the main text, and the input line follows the whole window
            <div className="ov-layer" data-testid="ov-layer">
              {regions.map((r) => {
                const b = regionBand(r);
                return (
                  <div key={r} className="ov-region" data-region={r} style={{ left: `${b.left}%`, top: `${b.top}%`, width: `${b.width}%`, height: `${b.height}%` }}>
                    {over
                      .filter((e) => (e.region ?? 'content') === r)
                      .map((e) => (
                        <div
                          key={`${e.package}/${e.id}`}
                          className={`ov-item ov-over${e.interactive ? ' ov-int' : ''}`}
                          style={overStyle(e, allowDim)}
                          data-package={e.package}
                        >
                          <Entry e={e} click={click} session={session} />
                          <span className="ov-badge" tabIndex={0} title={`From ${e.package}`} aria-label={`From ${e.package}`}>
                            <span aria-hidden="true">◈</span>
                            <span className="ov-from">From {e.package}</span>
                          </span>
                        </div>
                      ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="ov-edge ov-edge-right">{strip('right')}</div>
      </div>
      <div className="ov-edge ov-edge-bottom">{strip('bottom')}</div>
    </div>
  );
}
