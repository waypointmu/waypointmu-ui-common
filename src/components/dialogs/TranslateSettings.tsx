import { worldKey } from '../../lib/worldkey';
import type { SessionInfo } from '../../api/types';
import { LANGUAGES, active, languageName, ownLanguage, setWorldTranslate, translationSupported, useTranslateSettings } from '../../translate';
import type { WorldTranslate } from '../../translate';
import { TranslationStatus } from '../output/Translation';

/** The world's Translate choice; absent where nothing can translate. */
export function TranslateSettings({ session }: { session: SessionInfo }) {
  const key = worldKey(session);
  const stored = useTranslateSettings((s) => s.worlds[key]);
  if (!translationSupported()) return null;
  const v: WorldTranslate = stored ?? { on: false, source: '', target: ownLanguage() };
  const set = (change: Partial<WorldTranslate>): void => setWorldTranslate(key, { ...v, ...change });
  const choice = (label: string, field: 'source' | 'target') => (
    <label>
      {label}{' '}
      <select value={v[field]} onChange={(e) => set({ [field]: e.target.value, ...(field === 'source' ? { auto: false } : {}) })}>
        {!v[field] && <option value="">Choose a language</option>}
        {LANGUAGES.map((l) => (
          <option key={l} value={l}>
            {languageName(l)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <fieldset>
      <legend>Translation</legend>
      <label>
        <input type="checkbox" checked={v.on} onChange={(e) => set({ on: e.target.checked })} /> Translate
      </label>
      {v.on && (
        <p>
          {choice('From', 'source')} {choice('To', 'target')}
        </p>
      )}
      {active(v) && <TranslationStatus pair={v} />}
    </fieldset>
  );
}
