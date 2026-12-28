import { useLayoutEffect, useRef } from 'react';
import { ReviewPane } from '../../a11y/ReviewPane';
import { useA11y } from '../../a11y/store';
import type { SessionInfo } from '../../api/types';
import { HintStrip } from '../../devtools/HintStrip';
import { GfxPane, useGfxPortStore } from '../../gfx/GfxHost';
import { canType } from '../../lib/tfcontrol';
import { useUi } from '../../state/stores';
import { InputLine } from '../input/InputLine';
import { TransferStrip } from './TransferStrip';
import { WindowItems } from '../../surfaces/WindowItems';
import { OutputPane } from '../output/OutputPane';
import { SearchBar } from '../search/SearchBar';
import { EndedBanner } from '../tabs/EndedBanner';
import { EndedNote } from '../tabs/EndedNote';
import { ScreensBanner } from '../tabs/ScreensBanner';
import { LinkOfferPrompt } from './LinkOfferPrompt';
import { ControlRequestPrompt } from './ControlRequestPrompt';
import { ControlStrip } from './ControlStrip';
import { LostGameLine } from './LostGameLine';
import { displayWorldName } from '../../lib/worldName';
import { uiOverrides } from '../../lib/ui';
import { TakeControl } from './TakeControl';

const notElsewhere = (): null => null;

/** The game's output, with its search bar and a scene's text port. */
export function SessionOutput({ session }: { session: SessionInfo }) {
  const searchOpen = useUi((s) => s.searchOpen);
  const store = useGfxPortStore(session.id);
  const out = useRef<HTMLDivElement>(null);
  const ended = session.state === 'ended';
  const useElsewhere = uiOverrides().useElsewhere ?? notElsewhere;
  const away = useElsewhere(session);
  // Accessibility mode: no scene graphics, and the review pane (a plain list of the last lines) over the output
  const a11y = useA11y((s) => s.enabled);
  const review = useA11y((s) => s.enabled && s.reviewOpen);
  // a scene's text port: the text follows the (animated) rectangle by direct style writes, every frame
  useLayoutEffect(() => {
    const el = out.current;
    if (!store || !el) return;
    const apply = (r: { x: number; y: number; w: number; h: number } | null): void => {
      el.classList.toggle('ported', !!r);
      el.style.left = r ? `${r.x}px` : '';
      el.style.top = r ? `${r.y}px` : '';
      el.style.width = r ? `${r.w}px` : '';
      el.style.height = r ? `${r.h}px` : '';
    };
    apply(store.rect);
    const off = store.subscribe(apply);
    return () => {
      off();
      apply(null);
    }; // another session's text port must never leave its inset on this pane
  }, [store]);
  return (
    <div className="lay-mush">
      {searchOpen && <SearchBar sessionId={session.id} />}
      {/* these keys must differ from the output's below: React never removes a sibling whose key repeats */}
      {/* the accessible shell has its own notice (wp-screenreader DisconnectNotice): no time, no icon-only button */}
      {ended && !away && !a11y && <EndedBanner key={`strip:${session.id}`} session={session} />}
      {ended && !away && <EndedNote key={`note:${session.id}`} session={session} />}
      <ScreensBanner sessionId={session.id} />
      <LinkOfferPrompt sessionId={session.id} />
      <ControlRequestPrompt sessionId={session.id} />
      <ControlStrip sessionId={session.id} />
      <LostGameLine sessionId={session.id} />
      {!a11y && <GfxPane sessionId={session.id} />}
      <div
        className={ended ? 'lay-output ended' : 'lay-output'}
        ref={out}
        key={session.id}
        // under the review pane the visual output is out of reach (it is kept, so it keeps its size and its place)
        {...(review ? { inert: '', 'aria-hidden': true } : {})}
      >
        {/* items scripts attach to the text area (window:textport): inside this rectangle only, so the input line below is never under one */}
        <WindowItems session={session.id} windowKey="textport">
          <OutputPane key={session.id} sessionId={session.id} />
        </WindowItems>
      </div>
      {review && <ReviewPane key={`review:${session.id}`} sessionId={session.id} />}
      {/* the accessible shell lays out this output and the input line itself: the strip goes with the output */}
      {a11y && <TransferStrip key={`transfer:${session.id}`} sessionId={session.id} />}
    </div>
  );
}

/** A world between the tab bar and the status bar: its output, then its input line. */
export function SessionView({ session }: { session: SessionInfo }) {
  const a11y = useA11y((s) => s.enabled);
  const useElsewhere = uiOverrides().useElsewhere ?? notElsewhere;
  const away = useElsewhere(session);
  return (
    <main className="workspace lay-app" aria-label={`Session ${displayWorldName(session.name)}`}>
      <SessionOutput session={session} />
      {/* an ended world keeps its command window, as in TinyFugue: /connect (or anything) runs right here */}
      {!a11y && <HintStrip />}
      {!a11y && <TransferStrip key={session.id} sessionId={session.id} />}
      {away ? (
        <TakeControl key={session.id} session={session} label={away.label} />
      ) : (
        <InputLine
          sessionId={session.id}
          remoteEcho={session.remoteEcho}
          disabled={!canType(session)}
          disabledReason={
            canType(session)
              ? undefined
              : 'TinyFugue has the keyboard. Use the control in the status bar to type from here.'
          }
        />
      )}
    </main>
  );
}
