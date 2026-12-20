/*
 * Verbosity and speech, the part about how fast speech is handed to the screen reader (a11y/pacer.ts) and the room summary
 * (speech filter rule T2-3). Native controls only; every change applies at once and is announced.
 */
import { memo, useId, useState } from 'react';
import { BUILTIN_RULES, DEFAULT_A11Y, DEFAULT_ROOM, LIMITS, ROOM_DETAILS, announce, ruleOn, useA11y, useFilters, validateRoomTemplate } from './deps';

type NumKey = 'paceSeconds' | 'paceWpm' | 'staleSeconds' | 'batchMaxMs';

const DETAIL_LABEL: Record<string, string> = { brief: 'Brief: names, objects counted, exit codes', normal: 'Normal: also object and exit names', detailed: 'Detailed: also where exits lead, the area, the whole description' };

/** memo: the manager re-renders on every keystroke elsewhere on the page; these fields only when their own stores change. */
export const PacingFields = memo(function PacingFields() {
  const a = useA11y();
  const f = useFilters();
  const base = useId();
  const repeatRule = BUILTIN_RULES.find((r) => r.id === 'T1-11');
  const [tpl, setTpl] = useState(f.room.template);
  const [roomOpen, setRoomOpen] = useState(false);
  const tplError = validateRoomTemplate(tpl);

  const num = (key: NumKey, label: string, hint: string, unit: string) => {
    const [lo, hi] = LIMITS[key];
    const id = `${base}-${key}`;
    return (
      <div className="am-field" key={key}>
        <label htmlFor={id}>{label}</label>
        <input
          id={id}
          type="number"
          min={lo}
          max={hi}
          value={a[key]}
          aria-describedby={`${id}-h`}
          onChange={(e) => useA11y.getState().set({ [key]: Number(e.target.value) })}
          onBlur={() => announce(`${label} set to ${useA11y.getState()[key]} ${unit}.`)}
        />
        <span id={`${id}-h`} className="hint">
          {hint} From {lo} to {hi}. Default {DEFAULT_A11Y[key]}.
        </span>
      </div>
    );
  };
  const room = (patch: Partial<typeof f.room>): void => useFilters.getState().patch({ room: { ...useFilters.getState().room, ...patch } });

  return (
    <>
      <fieldset>
        <legend>Pacing: how much is handed to the screen reader at once</legend>
        <p className="hint">
          A screen reader cannot be told to forget what it was given, so a long burst of text is still being read minutes later. The client keeps what it has not handed over yet, and drops what has become old.
        </p>
        {num('paceSeconds', 'Most speech handed over at once', 'The rest waits in the client, where it can still be dropped.', 'seconds')}
        {num('paceWpm', 'Speaking rate to assume', 'Set it to about what your screen reader speaks.', 'words per minute')}
        {num('staleSeconds', 'Drop waiting text older than', 'It is replaced by a count of the lines skipped. Pages to you and lines with your important words are never dropped. 0 keeps everything.', 'seconds')}
        {num('batchMaxMs', 'Longest wait for a burst to finish', 'A burst of lines is one announcement: the client waits until the output has been quiet for the batching interval, but no longer than this.', 'milliseconds')}
        <label className="am-opt">
          <input
            type="checkbox"
            checked={a.interruptOnSend}
            onChange={(e) => {
              useA11y.getState().set({ interruptOnSend: e.target.checked });
              announce(`When I send a command, waiting speech is ${e.target.checked ? 'dropped' : 'kept'}.`);
            }}
          />{' '}
          Interrupt speech when I send a command
          <span className="hint">Text still waiting in the client when you press Enter is skipped, with a count. A live region cannot interrupt a screen reader that is already speaking; this only stops text piling up behind it.</span>
        </label>
        {repeatRule && (
          <label className="am-opt">
            <input
              type="checkbox"
              checked={ruleOn(f, repeatRule)}
              onChange={(e) => {
                useFilters.getState().setRule('T1-11', e.target.checked);
                announce(`Repeated blocks are ${e.target.checked ? 'said as "same as before"' : 'read every time'}.`);
              }}
            />{' '}
            Say "Same as before" for a block identical to the one before it
            <span className="hint">A room look, table or list that did not change. The review pane still has every line.</span>
          </label>
        )}
        {a.nativeAvailable && (
          <label className="am-opt">
            <input
              type="checkbox"
              checked={a.nativeAnnounce}
              onChange={(e) => {
                useA11y.getState().set({ nativeAnnounce: e.target.checked });
                announce(`Speaking through VoiceOver announcements is ${e.target.checked ? 'on' : 'off'}.`);
              }}
            />{' '}
            Speak through VoiceOver announcements (macOS)
            <span className="hint">Uses the system's own announcement call instead of the hidden live region, never both. The first text after a command interrupts VoiceOver. If a call fails, the live region takes over.</span>
          </label>
        )}
      </fieldset>

      <details open={roomOpen} onToggle={(e) => setRoomOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary>Room summary wording</summary>
        {roomOpen && (
      <fieldset>
        <legend>Room summary</legend>
        <p className="hint">Switch the rule on or off in What is spoken (room summary). Here is how it reads. Alt+Shift+G reads the newest room in full.</p>
        <div className="am-field">
          <label htmlFor={`${base}-rd`}>Detail</label>
          <select
            id={`${base}-rd`}
            value={f.room.detail}
            onChange={(e) => {
              room({ detail: e.target.value as typeof f.room.detail });
              announce(`Room summary detail: ${e.target.selectedOptions[0]?.text}.`);
            }}
          >
            {ROOM_DETAILS.map((d) => (
              <option key={d} value={d}>
                {DETAIL_LABEL[d]}
              </option>
            ))}
          </select>
        </div>
        <div className="am-field">
          <label htmlFor={`${base}-rs`}>Sentences of the description to read</label>
          <input id={`${base}-rs`} type="number" min={0} max={20} value={f.room.descriptionSentences} aria-describedby={`${base}-rs-h`} onChange={(e) => room({ descriptionSentences: Number(e.target.value) })} />
          <span id={`${base}-rs-h`} className="hint">More than this is "More description in review". 0 leaves the description out. Detailed reads it all.</span>
        </div>
        <div className="am-field">
          <label htmlFor={`${base}-rc`}>Words that start the contents list</label>
          <input id={`${base}-rc`} type="text" value={f.room.contentsWords} aria-describedby={`${base}-rc-h`} onChange={(e) => room({ contentsWords: e.target.value })} />
          <span id={`${base}-rc-h`} className="hint">Comma separated, for example Room Contents, You see. Match your game's wording.</span>
        </div>
        <div className="am-field">
          <label htmlFor={`${base}-re`}>Words that start the exits list</label>
          <input id={`${base}-re`} type="text" value={f.room.exitsWords} aria-describedby={`${base}-re-h`} onChange={(e) => room({ exitsWords: e.target.value })} />
          <span id={`${base}-re-h`} className="hint">Comma separated, for example Possible Routes, Obvious Exits.</span>
        </div>
        <div className="am-field">
          <label htmlFor={`${base}-rt`}>Sentence layout</label>
          <input
            id={`${base}-rt`}
            type="text"
            value={tpl}
            aria-invalid={tplError !== null}
            aria-describedby={`${base}-rt-h`}
            onChange={(e) => {
              setTpl(e.target.value);
              if (validateRoomTemplate(e.target.value) === null) room({ template: e.target.value.trim() });
            }}
          />
          <span id={`${base}-rt-h`} className="hint" role={tplError ? 'alert' : undefined}>
            {tplError ?? 'Fields: {name} {area} {description} {here} {exits}.'}
          </span>
        </div>
        <div className="am-field">
          <label htmlFor={`${base}-rp`}>Lines that start a room description (optional)</label>
          <textarea id={`${base}-rp`} rows={2} value={f.room.startPatterns} aria-describedby={`${base}-rp-h`} onChange={(e) => room({ startPatterns: e.target.value })} />
          <span id={`${base}-rp-h`} className="hint">Regular expressions, one per row, for games whose room look has no room number. Most games need none.</span>
        </div>
        <button type="button" onClick={() => { setTpl(DEFAULT_ROOM.template); room({ ...DEFAULT_ROOM }); announce('Room summary settings are back to their defaults.'); }}>
          Reset the room summary wording
        </button>
      </fieldset>
        )}
      </details>
    </>
  );
});
