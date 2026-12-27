/** Preferences > Accessibility: a plain form, every control labelled by its row. See docs/accessibility-mode.md. */
import { pinnedFirst } from '../../../lib/pinned';
import { useEffect, useState } from 'react';
import type { A11yPrefs, DetectMode, TimestampMode } from '../../../a11y/store';
import { LIMITS, useA11y } from '../../../a11y/store';
import { openManager, setMode } from '../../../a11y/commands';
import { A11Y_KEYS } from '../../../a11y/keys';
import { CUES, DEFAULT_TEMPLATE, FREQS, FREQ_LABEL, renderTemplate, validateTemplate, WORLD_FREQS, WORLD_FREQ_LABEL } from '../../../a11y/activity';
import type { Cue, Freq, WorldFreq } from '../../../a11y/activity';
import { playCue } from '../../../a11y/cue';
import { useUi } from '../../../state/stores';
import type { RowDef, SectionDef } from './model';
import type { Settings } from '../../../api/types';

type BoolKey = {
  [K in keyof A11yPrefs]: A11yPrefs[K] extends boolean ? K : never;
}[keyof A11yPrefs];
type NumKey = 'batchMs' | 'maxLines' | 'reviewLines' | 'readLast' | 'activityEvery' | 'cueVolume';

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

function ManagerLink({ id }: { id: string }) {
  const on = useA11y((s) => s.enabled);
  return on ? (
    <button id={id} type="button" onClick={() => openManager()}>
      Open the Accessibility manager
    </button>
  ) : (
    <span id={id}>Turn Accessibility mode on to open the Accessibility manager.</span>
  );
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

const CUE_LABEL: Record<Cue, string> = { speak: 'Speak', sound: 'Sound', both: 'Both' };

function FreqPick({ id }: { id: string }) {
  const v = useA11y((s) => s.activityFreq);
  return (
    <select id={id} value={v} onChange={(e) => useA11y.getState().set({ activityFreq: e.target.value as Freq })}>
      {FREQS.map((f) => (
        <option key={f} value={f}>
          {FREQ_LABEL[f]}
        </option>
      ))}
    </select>
  );
}

function CuePick({ id }: { id: string }) {
  const v = useA11y((s) => s.activityCue);
  return (
    <select id={id} value={v} onChange={(e) => useA11y.getState().set({ activityCue: e.target.value as Cue })}>
      {CUES.map((c) => (
        <option key={c} value={c}>
          {CUE_LABEL[c]}
        </option>
      ))}
    </select>
  );
}

/** The sentence: only a valid one is kept; the reason is shown (and read) next to the field. */
function Template({ id }: { id: string }) {
  const saved = useA11y((s) => s.activityTemplate);
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? saved;
  const bad = validateTemplate(shown);
  return (
    <span className="a11y-template">
      <input
        id={id}
        type="text"
        value={shown}
        maxLength={400}
        aria-invalid={bad ? true : undefined}
        aria-describedby={`${id}-msg`}
        onChange={(e) => {
          setDraft(e.target.value);
          if (validateTemplate(e.target.value) === null) useA11y.getState().set({ activityTemplate: e.target.value });
        }}
        onBlur={() => setDraft(null)}
      />{' '}
      <button
        type="button"
        onClick={() => {
          setDraft(null);
          useA11y.getState().set({ activityTemplate: DEFAULT_TEMPLATE });
        }}
      >
        Reset to "{DEFAULT_TEMPLATE}"
      </button>
      <span id={`${id}-msg`} role={bad ? 'alert' : undefined}>
        {bad ?? `It will say: ${renderTemplate(shown, 'Trek')}`}
      </span>
    </span>
  );
}

function ImportantWords({ id }: { id: string }) {
  const v = useA11y((s) => s.importantWords);
  return <textarea id={id} rows={3} value={v} onChange={(e) => useA11y.getState().set({ importantWords: e.target.value })} />;
}

function CueTest({ id }: { id: string }) {
  return (
    <button id={id} type="button" onClick={() => playCue() || useUi.getState().toast('info', 'The sound did not play: Accessibility mode is off, the volume is 0, sound is muted or this view has no WebAudio.')}>
      Play the sound
    </button>
  );
}

/** Each saved world with its own choice (default: inherit the global one). */
function WorldList() {
  const engine = useUi((s) => s.engine);
  const per = useA11y((s) => s.worldFreq);
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    void engine
      ?.listWorlds()
      .then((w) => live && setNames([...new Set(pinnedFirst([...w].sort((a, b) => a.name.localeCompare(b.name))).map((x) => x.name))]))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine]);
  if (names.length === 0) return <p>No saved worlds. Worlds you save appear here.</p>;
  return (
    <ul className="plain a11y-worldfreq">
      {names.map((n, i) => (
        <li key={n}>
          <label htmlFor={`wf-${i}`}>{n}</label>{' '}
          <select
            id={`wf-${i}`}
            value={per[n] ?? 'inherit'}
            onChange={(e) => {
              const next = { ...useA11y.getState().worldFreq };
              if (e.target.value === 'inherit') delete next[n];
              else next[n] = e.target.value as WorldFreq;
              useA11y.getState().set({ worldFreq: next });
            }}
          >
            {WORLD_FREQS.map((f) => (
              <option key={f} value={f}>
                {WORLD_FREQ_LABEL[f]}
              </option>
            ))}
          </select>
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
          id: 'readable-colours',
          label: 'Make game colours readable',
          hint: 'In Accessibility mode, a game colour under 4.5 to 1 on the background is made lighter or darker, keeping its hue. Text and logs are not touched.',
          keys: ['readableColours', 'colours', 'readable'],
          control: (c) => <Check id={c} k="readableColours" />,
        }),
        row({
          id: 'readable-colours-standard',
          label: 'Also make game colours readable when the mode is off',
          hint: 'The same in the standard window. Off by default.',
          keys: ['readableColoursStandard', 'readable'],
          control: (c) => <Check id={c} k="readableColoursStandard" />,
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
        row({ id: 'speak-others', label: 'Say when other worlds have new text', hint: 'The master switch for the section "Other worlds" below; off means nothing is said about other worlds, important lines included.', keys: ['speakOtherWorlds'], control: (c) => <Check id={c} k="speakOtherWorlds" /> }),
        row({ id: 'speak-conn', label: 'Announce connection changes', hint: 'Connected, disconnected, link lost or restored, switching worlds.', keys: ['announceConnection'], control: (c) => <Check id={c} k="announceConnection" /> }),
        row({ id: 'speak-pause', label: 'Announce when output pauses and resumes', keys: ['announcePause', '--More--'], control: (c) => <Check id={c} k="announcePause" /> }),
        row({
          id: 'filters',
          label: 'Filters: decoration, tables, bars and lines you keep quiet',
          hint: 'What is left out or reworded before it is spoken is now a set of filters with their own page, the Accessibility manager (Alt+Shift+F, /accessibility manager).',
          keys: ['filters', 'decoration', 'mutePatterns', 'silenceDecoration', 'gag', 'ascii art'],
          control: (c) => <ManagerLink id={c} />,
        }),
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
      ],
    },
    {
      id: 'other-worlds',
      title: 'Other worlds',
      rows: [
        row({
          id: 'activity-freq',
          label: 'How often to announce activity in another world',
          hint: '"Every time" says it for each batch of new text and can be noisy. A world can have its own choice below. Alt+Shift+W reads what is waiting in every world.',
          keys: ['activityFreq', 'activity', 'other worlds'],
          control: (c) => <FreqPick id={c} />,
        }),
        row({ id: 'activity-every', label: 'Seconds between announcements (for "At most once every N seconds")', hint: '5 to 600.', keys: ['activityEvery'], control: (c) => <Num id={c} k="activityEvery" /> }),
        row({
          id: 'activity-template',
          label: 'The sentence',
          hint: '{world} is replaced by the world name.',
          keys: ['activityTemplate', 'activity detected'],
          control: (c) => <Template id={c} />,
        }),
        row({
          id: 'activity-cue',
          label: 'Activity cue',
          hint: 'Speak the sentence, play a short sound, or both. Important lines are always spoken.',
          keys: ['activityCue', 'sound', 'beep'],
          control: (c) => <CuePick id={c} />,
        }),
        row({ id: 'cue-volume', label: 'Cue volume (0 to 100)', hint: 'The sound is a short generated beep; it is silent while the client\'s sound is muted.', keys: ['cueVolume'], control: (c) => <Num id={c} k="cueVolume" /> }),
        row({ id: 'cue-test', label: 'Try the sound', keys: ['cue test'], control: (c) => <CueTest id={c} /> }),
        row({
          id: 'important-words',
          label: 'Important words',
          hint: 'One per row or separated by commas. A line from another world with one of these words, your character name, or a page or whisper is announced at once, whatever the world\'s choice, with the world name. At most one every 2 seconds per world, then summarised.',
          keys: ['importantWords', 'mention', 'page'],
          control: (c) => <ImportantWords id={c} />,
        }),
        row({
          id: 'world-freq',
          label: 'Each world',
          hint: 'The default is to inherit the global choice. "Important lines only" says nothing else about that world.',
          keys: ['worldFreq', 'per world'],
          group: true,
          wide: true,
          control: () => <WorldList />,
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
