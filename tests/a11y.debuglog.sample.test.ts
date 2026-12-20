// The sample log in docs/accessibility-debug-log.md is made by this scripted scenario (invented text); the test keeps the two the same.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { announce, announceAlert, resetAnnouncements, speakGame } from '../src/a11y/announce';
import { logDom, logDrop, logEvent, logFilter, logFocus, logMark, resetDebugLog, setClock, setLogOn, withSource } from '../src/a11y/debuglog';
import { toText } from '../src/a11y/debuglog';
import { resetA11y, useA11y } from '../src/a11y/store';

export function scenario(): string {
  let mono = 5000;
  const tick = (ms: number): void => void (mono += ms);
  resetAnnouncements();
  resetA11y();
  resetDebugLog();
  useA11y.getState().set({ enabled: true, nativeNotify: false });
  setClock(() => mono, () => Date.UTC(2026, 11, 19, 18, 30, 0) + (mono - 5000));
  setLogOn(true);
  tick(1200);
  logEvent('world', 'world switched: Home -> Starlight', 'Starlight');
  logEvent('dialog', 'dialog opened: worlds');
  logFocus({ role: 'button', name: 'Connect', path: 'dialog "Worlds"', cause: 'user key: Enter' });
  tick(800);
  logEvent('connection', 'Starlight: connecting -> connected', 'Starlight');
  withSource('status transition', () => announce('Connected to Starlight.'));
  tick(400);
  logFilter({ world: 'Starlight', raw: 'HP [#####-----] MP [########--]', spoken: 'Health 50 percent. Magic 80 percent.', rules: ['T1-3'], explain: 'One rule changed this line (confidence 80 percent).\nT1-3: A bar became a percentage.', silenced: false });
  tick(20);
  speakGame(['Health 50 percent. Magic 80 percent.']);
  logDom('live region (polite) "New game text"', 'Health 50 percent. Magic 80 percent.');
  tick(300);
  logFilter({ world: 'Starlight', raw: '=-=-=-=-=-=-=-=-=-=-=', spoken: '', rules: ['T0-2'], explain: 'One rule changed this line (confidence 100 percent).\nT0-2: A line of decoration is not spoken.', silenced: true });
  tick(2000);
  for (let i = 1; i <= 3; i++) {
    speakGame([`The crowd shouts number ${i}, a long line of cheering that goes on for some time.`]);
    tick(60);
  }
  logDrop('flood cap', 12, '12 of 15 lines over the cap of 3 were not spoken');
  speakGame(['12 more lines, review with Alt+Shift+R']);
  tick(1500);
  logMark('VoiceOver read the cheering twice');
  tick(900);
  announceAlert('Connection lost.');
  return toText();
}

describe('the sample log in the documentation', () => {
  beforeEach(() => undefined);
  it('is what the scripted scenario writes', () => {
    const doc = readFileSync('docs/accessibility-debug-log.md', 'utf8');
    const m = /<!-- sample:start -->\n```text\n([\s\S]*?)```\n<!-- sample:end -->/.exec(doc);
    expect(m, 'the sample markers are in the document').not.toBeNull();
    // the wall clock is shown in local time: compare with the zone left out
    const strip = (t: string): string => t.replace(/ \d\d:\d\d:\d\d\.\d{3} /g, ' HH:MM:SS.mmm ');
    expect(strip(m?.[1] ?? '')).toBe(strip(scenario()));
  });
});
