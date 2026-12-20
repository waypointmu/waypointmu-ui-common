/*
 * Getting the accessibility log out of the app: copy it, or save it to a file the player chooses (the host's save dialog, the same
 * facility the diagnostics use; a browser gets a download). Always explicit: nothing here runs by itself. See debuglog.ts.
 */
import { useUi } from '../state/stores';
import { getEntries, toJSON, toText } from './debuglog';

export type SaveFormat = 'text' | 'json';

export function logFileName(format: SaveFormat, now = new Date()): string {
  const stamp = now.toISOString().replace(/[:T]/g, '-').slice(0, 16);
  return `waypointmu-a11y-log-${stamp}.${format === 'json' ? 'json' : 'txt'}`;
}

export const logText = (format: SaveFormat): string => (format === 'json' ? toJSON(getEntries()) : toText(getEntries()));

/** Copy the whole log. Returns whether it was copied. */
export async function copyLog(format: SaveFormat = 'text'): Promise<boolean> {
  const text = logText(format);
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('aria-hidden', 'true');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** Save the log to a file. Returns where it was saved, '' when the player cancelled, or throws with the reason. */
export async function saveLog(format: SaveFormat = 'text'): Promise<string> {
  const text = logText(format);
  const name = logFileName(format);
  const engine = useUi.getState().engine;
  if (engine?.saveTextFile) return (await engine.saveTextFile(name, text)) ?? '';
  // no host dialog (a browser): a download
  const url = URL.createObjectURL(new Blob([text], { type: format === 'json' ? 'application/json' : 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
  return name;
}
