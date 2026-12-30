// The translation under a game line, and what the pane says while there cannot be one yet.
import { useEffect, useMemo, useState } from 'react';
import type { Line } from '../../api/types';
import { useSessions } from '../../state/stores';
import { worldKey } from '../../lib/worldkey';
import {
  active,
  cached,
  languageName,
  pairKey,
  requestTranslation,
  startChannel,
  translatableText,
  translationSupported,
  useChannels,
  useTranslateSettings,
} from '../../translate';
import type { LangPair, WorldTranslate } from '../../translate';
import './translation.css';

/** The pair this tab's world is translated with, or null (off, or nothing here can translate). */
export function useTabTranslation(sessionId: string): (WorldTranslate & { world: string }) | null {
  const key = useSessions((s) => {
    const info = s.sessions[sessionId];
    return info ? worldKey(info) : '';
  });
  const v = useTranslateSettings((s) => (key ? s.worlds[key] : undefined));
  return useMemo(() => (active(v) && translationSupported() ? { ...v, world: key } : null), [v, key]);
}

export function TranslatedLine({ line, pair, onShown }: { line: Line; pair: LangPair & { world?: string }; onShown: () => void }) {
  const text = translatableText(line);
  const key = pairKey(pair);
  const id = `${key}\n${text}`;
  const [got, setGot] = useState<{ id: string; out: string } | null>(null);
  // the cache first, so a row drawn again after scrolling has its full height at once
  const out = text === null ? '' : (cached(pair, text, pair.world) ?? (got?.id === id ? got.out : ''));
  useEffect(() => {
    if (text === null || cached(pair, text, pair.world) !== undefined) return;
    return requestTranslation(pair, text, line.seq, (o) => setGot({ id, out: o }), pair.world);
    // `id` stands for the pair and the text
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, line.seq]);
  const arrived = !!got?.out;
  useEffect(() => {
    if (arrived) onShown();
  }, [arrived, onShown]);
  if (!out) return null;
  return (
    <span className="tr-line" lang={pair.target}>
      {out}
    </span>
  );
}

/** Download, progress and failure. Nothing while it simply works. */
export function TranslationStatus({ pair }: { pair: LangPair }) {
  const state = useChannels((s) => s.by[pairKey(pair)]);
  // a tab whose world is already set to translate: ready what needs no download
  useEffect(() => {
    void startChannel(pair, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pair.source, pair.target]);
  if (!state || state.status === 'ready' || state.status === 'starting') return null;
  const named = `${languageName(pair.source)} to ${languageName(pair.target)}`;
  const retry = (label: string) => (
    <button type="button" onClick={() => void startChannel(pair, true)}>
      {label}
    </button>
  );
  return (
    <div className="tr-status" role="status">
      {state.status === 'needs-gesture' && retry(`Download translation (${named})`)}
      {state.status === 'downloading' && (
        <>
          Downloading {named}
          {state.progress > 0 && ` ${Math.round(state.progress * 100)}%`}
        </>
      )}
      {state.status === 'unavailable' && <>{named} translation is not available here.</>}
      {state.status === 'error' && (
        <>
          Translation failed. {retry('Retry')}
        </>
      )}
    </div>
  );
}
