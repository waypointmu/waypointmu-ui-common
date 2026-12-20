/*
 * Verbosity and speech, the part about how fast speech is handed to the screen reader (a11y/pacer.ts) and the room summary
 * (speech filter rule T2-3). Native controls only; every change applies at once and is announced. Names are short and the hints are
 * described to the controls by id, at the level of the Verbosity setting (strings.ts), like the rest of the manager.
 */
import { memo, useId, useState } from 'react';
import { BUILTIN_RULES, DEFAULT_ROOM, DEFAULT_TABLE, LIMITS, ROOM_DETAILS, TABLE_MODE_LABEL, TABLE_ROWS_LIMITS, TABLE_SPEAK_LABEL, announce, ruleOn, useA11y, useFilters, validateRoomTemplate } from './deps';
import { say, useLevel } from './strings';
import type { StringId } from './strings';

type NumKey = 'paceSeconds' | 'paceWpm' | 'staleSeconds' | 'batchMaxMs';

const DETAIL_LABEL: Record<string, string> = { brief: 'Brief', normal: 'Normal', detailed: 'Detailed' };

/** memo: the manager re-renders on every keystroke elsewhere on the page; these fields only when their own stores change. */
export const PacingFields = memo(function PacingFields() {
  useLevel();
  const a = useA11y();
  const f = useFilters();
  const base = useId();
  const repeatRule = BUILTIN_RULES.find((r) => r.id === 'T1-11');
  const [tpl, setTpl] = useState(f.room.template);
  const [roomOpen, setRoomOpen] = useState(false);
  const tplError = validateRoomTemplate(tpl);

  const hintOf = (id: string, key: StringId | null, text = key ? say(key) : ''): { by: string | undefined; node: React.ReactNode } => ({
    by: text ? `${id}-h` : undefined,
    node: text ? (
      <span id={`${id}-h`} className="hint">
        {text}
      </span>
    ) : null,
  });

  const num = (key: NumKey, name: StringId, hint: StringId, unit: string) => {
    const [lo, hi] = LIMITS[key];
    const id = `${base}-${key}`;
    const h = hintOf(id, hint);
    return (
      <div className="am-field" key={key}>
        <label htmlFor={id}>{say(name)}</label>
        <input
          id={id}
          type="number"
          min={lo}
          max={hi}
          value={a[key]}
          aria-describedby={h.by}
          onChange={(e) => useA11y.getState().set({ [key]: Number(e.target.value) })}
          onBlur={() => announce(`${say(name)} set to ${useA11y.getState()[key]} ${unit}.`)}
        />
        {h.node}
      </div>
    );
  };
  const check = (id: string, name: StringId, hint: StringId, checked: boolean, onChange: (on: boolean) => void) => {
    const h = hintOf(`${base}-${id}`, hint);
    return (
      <div className="am-opt">
        <input id={`${base}-${id}`} type="checkbox" checked={checked} aria-describedby={h.by} onChange={(e) => onChange(e.target.checked)} />{' '}
        <label htmlFor={`${base}-${id}`}>{say(name)}</label>
        {h.node}
      </div>
    );
  };
  const room = (patch: Partial<typeof f.room>): void => useFilters.getState().patch({ room: { ...useFilters.getState().room, ...patch } });
  const intro = say('pc.intro');
  const roomIntro = say('rm.intro');
  const field = (id: string, name: StringId, hint: StringId | null, control: (describedBy: string | undefined, htmlId: string) => React.ReactNode, hintText?: string | null) => {
    const hid = `${base}-${id}`;
    const h = hintOf(hid, hint, hintText ?? undefined);
    return (
      <div className="am-field">
        <label htmlFor={hid}>{say(name)}</label>
        {control(h.by, hid)}
        {h.node}
      </div>
    );
  };

  return (
    <>
      <fieldset>
        <legend>{say('pc.legend')}</legend>
        {intro && <p className="hint">{intro}</p>}
        {num('paceSeconds', 'pc.seconds', 'pc.seconds.h', 'seconds')}
        {num('paceWpm', 'pc.wpm', 'pc.wpm.h', 'words per minute')}
        {num('staleSeconds', 'pc.stale', 'pc.stale.h', 'seconds')}
        {num('batchMaxMs', 'pc.maxwait', 'pc.maxwait.h', 'milliseconds')}
        {check('int', 'pc.interrupt', 'pc.interrupt.h', a.interruptOnSend, (on) => {
          useA11y.getState().set({ interruptOnSend: on });
          announce(`When I send a command, waiting speech is ${on ? 'dropped' : 'kept'}.`);
        })}
        {repeatRule &&
          check('same', 'pc.same', 'pc.same.h', ruleOn(f, repeatRule), (on) => {
            useFilters.getState().setRule('T1-11', on);
            announce(`Repeated blocks are ${on ? 'said as "same as before"' : 'read every time'}.`);
          })}
        {a.nativeAvailable &&
          check('native', 'pc.native', 'pc.native.h', a.nativeAnnounce, (on) => {
            useA11y.getState().set({ nativeAnnounce: on });
            announce(`Speaking through VoiceOver announcements is ${on ? 'on' : 'off'}.`);
          })}
      </fieldset>

      <fieldset>
        <legend>{say('tbl.legend')}</legend>
        {field('tmode', 'tbl.mode', 'tbl.mode.h', (by, id) => (
          <select
            id={id}
            value={f.table.mode}
            aria-describedby={by}
            onChange={(e) => {
              useFilters.getState().patch({ table: { ...useFilters.getState().table, mode: e.target.value as typeof f.table.mode } });
              announce(`Table rows: ${e.target.selectedOptions[0]?.text}.`);
            }}
          >
            {(Object.keys(TABLE_MODE_LABEL) as (keyof typeof TABLE_MODE_LABEL)[]).map((m) => (
              <option key={m} value={m}>
                {TABLE_MODE_LABEL[m]}
              </option>
            ))}
          </select>
        ))}
        {field('trows', 'tbl.rows', 'tbl.rows.h', (by, id) => (
          <select
            id={id}
            value={f.table.speak}
            aria-describedby={by}
            onChange={(e) => {
              useFilters.getState().patch({ table: { ...useFilters.getState().table, speak: e.target.value as typeof f.table.speak } });
              announce(`Rows spoken: ${e.target.selectedOptions[0]?.text}.`);
            }}
          >
            {(Object.keys(TABLE_SPEAK_LABEL) as (keyof typeof TABLE_SPEAK_LABEL)[]).map((m) => (
              <option key={m} value={m}>
                {TABLE_SPEAK_LABEL[m]}
              </option>
            ))}
          </select>
        ))}
        {f.table.speak === 'first' &&
          field('tn', 'tbl.n', 'tbl.n.h', (by, id) => (
            <input
              id={id}
              type="number"
              min={TABLE_ROWS_LIMITS[0]}
              max={TABLE_ROWS_LIMITS[1]}
              value={f.table.rows}
              aria-describedby={by}
              onChange={(e) => useFilters.getState().patch({ table: { ...useFilters.getState().table, rows: Number(e.target.value) || DEFAULT_TABLE.rows } })}
              onBlur={() => announce(`First ${useFilters.getState().table.rows} rows are spoken.`)}
            />
          ))}
      </fieldset>

      <details open={roomOpen} onToggle={(e) => setRoomOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary>{say('rm.summary')}</summary>
        {roomOpen && (
          <fieldset>
            <legend>{say('rm.summary')}</legend>
            {roomIntro && <p className="hint">{roomIntro}</p>}
            {field('rd', 'rm.detail', null, (_by, id) => (
              <select
                id={id}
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
            ))}
            {field('rs', 'rm.sentences', 'rm.sentences.h', (by, id) => (
              <input id={id} type="number" min={0} max={20} value={f.room.descriptionSentences} aria-describedby={by} onChange={(e) => room({ descriptionSentences: Number(e.target.value) })} />
            ))}
            {field('rc', 'rm.contents', 'rm.contents.h', (by, id) => (
              <input id={id} type="text" value={f.room.contentsWords} aria-describedby={by} onChange={(e) => room({ contentsWords: e.target.value })} />
            ))}
            {field('re', 'rm.exits', 'rm.exits.h', (by, id) => (
              <input id={id} type="text" value={f.room.exitsWords} aria-describedby={by} onChange={(e) => room({ exitsWords: e.target.value })} />
            ))}
            {field(
              'rt',
              'rm.layout',
              'rm.layout.h',
              (by, id) => (
                <input
                  id={id}
                  type="text"
                  value={tpl}
                  aria-invalid={tplError !== null}
                  aria-describedby={by}
                  onChange={(e) => {
                    setTpl(e.target.value);
                    if (validateRoomTemplate(e.target.value) === null) room({ template: e.target.value.trim() });
                  }}
                />
              ),
              tplError,
            )}
            {field('rp', 'rm.start', 'rm.start.h', (by, id) => (
              <textarea id={id} rows={2} value={f.room.startPatterns} aria-describedby={by} onChange={(e) => room({ startPatterns: e.target.value })} />
            ))}
            <button
              type="button"
              onClick={() => {
                setTpl(DEFAULT_ROOM.template);
                room({ ...DEFAULT_ROOM });
                announce('Room summary settings are back to their defaults.');
              }}
            >
              {say('rm.reset')}
            </button>
          </fieldset>
        )}
      </details>
    </>
  );
});
