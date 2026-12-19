import type { SessionInfo } from '../api/types';

/** A short, static list of the charsets worth offering; any other name the engine knows can be typed. */
export const CHARSET_CHOICES: readonly (readonly [string, string])[] = [
  ['auto', 'Auto-detect (recommended)'],
  ['utf-8', 'UTF-8'],
  ['latin1', 'Latin-1'],
  ['WINDOWS-1252', 'Windows-1252'],
  ['ISO-8859-15', 'ISO-8859-15 (Latin-9)'],
  ['ISO-8859-2', 'ISO-8859-2 (Central European)'],
  ['WINDOWS-1250', 'Windows-1250'],
  ['WINDOWS-1251', 'Windows-1251 (Cyrillic)'],
  ['KOI8-R', 'KOI8-R'],
  ['CP437', 'CP437 (DOS)'],
  ['BIG5', 'Big5'],
  ['GBK', 'GBK'],
  ['SHIFT_JIS', 'Shift_JIS'],
  ['EUC-JP', 'EUC-JP'],
  ['EUC-KR', 'EUC-KR'],
];

export const OTHER_CHARSET = '__other__';

export const ENCODING_HINT =
  'Auto-detect is right for nearly every game. Choose one only if a game shows wrong accented letters and does not tell the client which one it uses. You can also change it for one connection with /charset.';

const SOURCE_LABEL: Record<NonNullable<SessionInfo['charsetSource']>, string> = {
  negotiated: 'negotiated',
  detected: 'detected',
  override: 'world setting',
  chosen: 'set with /charset',
  default: 'default',
};

/** "UTF-8 (negotiated)": the connection's charset and how it was found; '' when the engine did not say. */
export function charsetStatus(s: Pick<SessionInfo, 'charset' | 'utf8' | 'charsetSource'> | undefined): string {
  if (!s) return '';
  const name = s.charset || (s.utf8 === false ? '' : 'UTF-8');
  if (!name) return '';
  const how = s.charsetSource ? SOURCE_LABEL[s.charsetSource] : '';
  return how ? `${name} (${how})` : name;
}
