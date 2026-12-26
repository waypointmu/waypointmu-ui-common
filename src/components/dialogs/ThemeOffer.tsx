// A package's theme (wpmu.theme.offer): a small "using it, Undo" card, or "Use this theme?" when the player has one of
// their own. Cards in the corner, not modals: they take no focus from the input line.
import { useEffect } from 'react';
import type { EngineAPI } from '../../api/types';
import { useUi } from '../../state/stores';
import { findTheme } from '../../themes';
import { answerThemeOffer, followPackageThemes, undoPackageTheme, useAppliedTheme, useThemeOffers, type AppliedTheme } from '../../themes/packageThemes';
import { displayWorldName } from '../../lib/worldName';
import { dropLayoutNotice, followLayoutNotices, useLayoutNotices, type LayoutNotice } from '../../state/layoutNotices';
import './theme-offer.css';

export function ThemeOfferHost() {
  const engine = useUi((s) => s.engine);
  const offer = useThemeOffers((s) => s.queue[0]);
  const world = useUi((s) => s.worlds.find((w) => w.id === offer?.worldId)?.name);
  const notice = useLayoutNotices((s) => s.queue[0]);
  const applied = useAppliedTheme((s) => s.applied);
  useEffect(() => (engine ? followPackageThemes(engine) : undefined), [engine]);
  useEffect(() => (engine ? followLayoutNotices(engine) : undefined), [engine]);
  if (!engine) return null;
  // one card at a time: the theme first, then the layout
  if (!offer && applied) return <AppliedThemeCard engine={engine} applied={applied} />;
  if (!offer) return notice ? <LayoutNoticeCard engine={engine} notice={notice} /> : null;
  const t = findTheme(offer.themeId);
  const where = offer.unsaved ? 'for this tab' : offer.worldId ? `for ${displayWorldName(world ?? offer.worldId)}` : 'as your theme for all worlds';
  return (
    <div className="theme-offer" role="dialog" aria-label="Theme suggestion" data-testid="theme-offer">
      <p>
        The package <strong>{offer.owner.replace(/^pkg:/, '')}</strong> suggests the theme <strong>{t.name}</strong> {where}.
      </p>
      <div className="theme-offer-swatches" aria-hidden="true">
        {[t.bg, t.fg, t.chrome.panel, t.chrome.text, t.chrome.accent].map((c, i) => (
          <span key={i} style={{ background: c }} />
        ))}
      </div>
      <p className="hint">
        {offer.unsaved
          ? 'This world is not saved, so the theme lasts as long as the tab (its menu has "Use my own theme"). Save the world to keep it. Game text keeps its colours.'
          : 'Game text keeps its colours. You can change back in Preferences, Appearance.'}
      </p>
      <div className="theme-offer-buttons">
        <button type="button" onClick={() => void answerThemeOffer(engine, offer, false)}>
          Keep mine
        </button>
        <button type="button" className="primary" onClick={() => void answerThemeOffer(engine, offer, true)}>
          Use it
        </button>
        {offer.unsaved && (
          <button
            type="button"
            onClick={() => void answerThemeOffer(engine, offer, true).then(() => useUi.getState().openSessionSettings(offer.session))}
          >
            Use it and save the world…
          </button>
        )}
      </div>
    </div>
  );
}

/** A package's theme was put to use: say whose, with the way back. It leaves by itself. */
function AppliedThemeCard({ engine, applied }: { engine: EngineAPI; applied: AppliedTheme }) {
  useEffect(() => {
    const t = setTimeout(() => useAppliedTheme.setState({ applied: undefined }), 10_000);
    return () => clearTimeout(t);
  }, [applied]);
  return (
    <div className="theme-offer" role="status" data-testid="theme-applied">
      <p>
        Using <strong>{findTheme(applied.themeId).name}</strong> from {applied.owner.replace(/^pkg:/, '')}.
      </p>
      <div className="theme-offer-buttons">
        <button type="button" onClick={() => void undoPackageTheme(engine, applied)}>
          Undo
        </button>
        <button type="button" className="primary" onClick={() => useAppliedTheme.setState({ applied: undefined })}>
          OK
        </button>
      </div>
    </div>
  );
}

/** A package's window layout was not put over the player's own: say so, with the way to take it. */
function LayoutNoticeCard({ engine, notice }: { engine: EngineAPI; notice: LayoutNotice }) {
  const use = (): void => {
    void engine.activate('', { tree: 'wpmu-layout', node: '', event: 'activate', value: { event: 'use', session: notice.session } }).catch(() => undefined);
    dropLayoutNotice(notice);
  };
  return (
    <div className="theme-offer" role="dialog" aria-label="Window layout suggestion" data-testid="layout-notice">
      <p>
        The package <strong>{notice.package}</strong> has its own window layout. Yours was kept.
      </p>
      <p className="hint">You can take the package’s layout later from the Layout menu.</p>
      <div className="theme-offer-buttons">
        <button type="button" onClick={() => dropLayoutNotice(notice)}>
          Keep mine
        </button>
        <button type="button" className="primary" onClick={use}>
          Use the package’s
        </button>
      </div>
    </div>
  );
}
