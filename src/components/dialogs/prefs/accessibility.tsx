/** Preferences > Accessibility: a plain form, every control labelled by its row. See docs/accessibility-mode.md. */
import { useState } from 'react';
import type { A11yPrefs, DetectMode, TimestampMode } from '../../../a11y/store';
import { LIMITS, useA11y } from '../../../a11y/store';
import { setMode } from '../../../a11y/commands';
import { A11Y_KEYS } from '../../../a11y/keys';
import type { RowDef, SectionDef } from './model';
import type { Settings } from '../../../api/types';

type BoolKey = {
  [K in keyof A11yPrefs]: A11yPrefs[K] extends boolean ? K : never;
}[keyof A11yPrefs];
type NumKey = 'batchMs' | 'maxLines' | 'reviewLines' | 'readLast';

function Check({ id, k }: { id: string; k: BoolKey }) {
  const v = useA11y((s) => s[k]);
  return <input id={id} type="checkbox" checked={v} onChange={(e) => useA11y.getState().set({ [k]: e.target.checked })} />;
}

function Num({ id, k }: { id: string; k: NumKey }) {
  const v = useA11y((s) => s[k]);
  const [draft, setDraft] = useState<string | null>(null);
  const [lo, hi] = LIMITS[k];
  return (
    <input
      id={id}
      type="number"
      min={lo}
      max={hi}
      value={draft ?? String(v)}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value.trim() !== '' && Number.isFinite(n)) useA11y.getState().set({ [k]: n });
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

function Pick<T extends string>({ id, k, options }: { id: string; k: 'detect' | 'timestamps'; options: [T, string][] }) {
  const v = useA11y((s) => s[k]) as string;
  return (
    <select id={id} value={v} onChange={(e) =>
        useA11y.getState().set({
          [k]: e.target.value as DetectMode | TimestampMode,
          // choosing "ask" again is resetting the answer
          ...(k === 'detect' && e.target.value === 'ask' ? { asked: false } : {}),
        })
      }>
      {options.map(([o, l]) => (
        <option key={o} value={o}>
          {l}
        </option>
      ))}
    </select>
  );
}

function Mode({ id }: { id: string }) {
  const on = useA11y((s) => s.enabled);
  return <input id={id} type="checkbox" checked={on} onChange={(e) => setMode(e.target.checked)} />;
}

function Mute({ id }: { id: string }) {
  const v = useA11y((s) => s.mutePatterns);
  return <textarea id={id} rows={4} value={v} onChange={(e) => useA11y.getState().set({ mutePatterns: e.target.value })} />;
}

function Keys() {
  return (
    <ul className="plain a11y-keylist">
      {Object.values(A11Y_KEYS).map((k) => (
        <li key={k.action}>
          <strong>{k.label}</strong>: {k.what}
        </li>
      ))}
    </ul>
  );
}

const row = (r: RowDef): RowDef => r;

export function accessibilitySections(update: (patch: Partial<Settings>) => void, tell: Settings['tellScreenReader']): SectionDef[] {
  return [
    {
      id: 'mode',
      title: 'Accessibility mode',
      rows: [
        row({
          id: 'enabled',
          label: 'Accessibility mode',
          hint: 'One simple layout for a screen reader: new game text is read as it arrives, a review pane reads back through earlier text, and the File Manager, editors, maps, widgets, animations and clocks are switched off. Shortcut Alt+Shift+A; command /accessibility on or off.',
          keys: ['accessibility.enabled', 'screen reader', 'screenReader', 'a11y'],
          control: (cid) => <Mode id={cid} />,
        }),
        row({
          id: 'detect',
          label: 'When a screen reader is detected',
          hint: 'The system reports a screen reader at start. Detection is only advisory (other software can set the flag; Linux is less reliable). The switches above always work.',
          keys: ['detect', 'first run'],
          control: (cid) => (
            <Pick
              id={cid}
              k="detect"
              options={[
                ['off', 'Off: never ask'],
                ['ask', 'Ask me (once)'],
                ['auto', 'Turn Accessibility mode on automatically'],
              ]}
            />
          ),
        }),
        row({
          id: 'tell-games',
          label: 'Tell games I use a screen reader',
          hint: 'Sent to games with the MTTS terminal type bits. Automatic follows Accessibility mode. Applies to new connections.',
          keys: ['tellScreenReader', 'mtts'],
          control: (cid) => (
            <select
              id={cid}
              value={tell ?? 'auto'}
              onChange={(e) => update({ tellScreenReader: e.target.value as 'auto' | 'always' | 'never' })}
            >
              <option value="auto">Automatic (follows Accessibility mode)</option>
              <option value="always">Always</option>
              <option value="never">Never</option>
            </select>
          ),
        }),
        row({
          id: 'keys',
          label: 'Shortcuts',
          hint: 'None of them uses an Insert, CapsLock or VoiceOver (Control+Option) key.',
          keys: ['shortcuts', 'keys'],
          group: true,
          wide: true,
          control: () => <Keys />,
        }),
      ],
    },
    {
      id: 'speech',
      title: 'What is spoken',
      rows: [
        row({ id: 'speak-new', label: 'Speak new game text', keys: ['speakNewLines'], control: (c) => <Check id={c} k="speakNewLines" /> }),
        row({ id: 'speak-echo', label: 'Speak my own commands', hint: 'The echo of what you send.', keys: ['speakEcho'], control: (c) => <Check id={c} k="speakEcho" /> }),
        row({ id: 'speak-others', label: 'Say when other worlds have new text', keys: ['speakOtherWorlds'], control: (c) => <Check id={c} k="speakOtherWorlds" /> }),
        row({ id: 'speak-conn', label: 'Announce connection changes', hint: 'Connected, disconnected, link lost or restored, switching worlds.', keys: ['announceConnection'], control: (c) => <Check id={c} k="announceConnection" /> }),
        row({ id: 'speak-pause', label: 'Announce when output pauses and resumes', keys: ['announcePause', '--More--'], control: (c) => <Check id={c} k="announcePause" /> }),
        row({ id: 'silence-decoration', label: 'Skip decoration', hint: 'Box drawing, rules and runs of punctuation are not spoken.', keys: ['silenceDecoration', 'ascii art'], control: (c) => <Check id={c} k="silenceDecoration" /> }),
        row({
          id: 'timestamps',
          label: 'Timestamps',
          hint: 'On request: Alt+Shift+T says the time. Or put the time before every spoken line.',
          keys: ['timestamps'],
          control: (c) => (
            <Pick
              id={c}
              k="timestamps"
              options={[
                ['request', 'Only when I ask'],
                ['every', 'Before every line'],
                ['off', 'Never'],
              ]}
            />
          ),
        }),
        row({
          id: 'mute',
          label: 'Do not speak lines containing',
          hint: 'One per row: text, or a /regular expression/. The lines stay in the review pane. Game-side gags already remove their lines before they get here.',
          keys: ['mutePatterns', 'gag'],
          control: (c) => <Mute id={c} />,
        }),
      ],
    },
    {
      id: 'pace',
      title: 'Pace and review',
      rows: [
        row({ id: 'batch', label: 'Batch interval (milliseconds)', hint: 'New lines are collected this long and spoken together.', keys: ['batchMs'], control: (c) => <Num id={c} k="batchMs" /> }),
        row({ id: 'max-lines', label: 'Most lines in one announcement', hint: 'More than this are counted ("12 more lines") and left for the review pane.', keys: ['maxLines'], control: (c) => <Num id={c} k="maxLines" /> }),
        row({ id: 'review-lines', label: 'Lines the review pane keeps', keys: ['reviewLines'], control: (c) => <Num id={c} k="reviewLines" /> }),
        row({ id: 'read-last', label: 'Lines read by "read last lines"', hint: 'Alt+Shift+B.', keys: ['readLast'], control: (c) => <Num id={c} k="readLast" /> }),
        row({ id: 'native', label: "Use the browser's notification call when it has one", hint: 'ariaNotify; the hidden live region is used otherwise.', keys: ['nativeNotify', 'ariaNotify'], control: (c) => <Check id={c} k="nativeNotify" /> }),
      ],
    },
  ];
}
