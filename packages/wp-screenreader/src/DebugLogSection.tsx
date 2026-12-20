/*
 * The Debug log section of the Accessibility manager: what the app handed to the screen reader, as text, to compare with what the
 * reader said. Native controls, a list, a table for the timeline; no live regions of its own, and it never announces its own entries
 * (the status of a button press goes through the manager's say, once, like every other button there). It is marked so the log does not
 * record the viewer (data-debuglog-ignore). docs/accessibility-debug-log.md in waypointmu-ui-common.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { LogChannel, LogEntry } from '@common/a11y/debuglog';
import './debuglog.css';
import { useLevel } from './strings';
import { CAPACITY_LIMITS, clearLog, clock, copyLog, filterEntries, getEntries, handedColumn, heardColumn, markLog, pacerText, saveLog, setCapacity, setCaption, setLogOn, stamp, timeline, useDebugLog, worldsOf } from './deps';

const CHANNELS: Array<[LogChannel | 'all', string]> = [
  ['all', 'All channels'],
  ['polite', 'Live region, polite (status)'],
  ['game', 'Live region, game text'],
  ['alert', 'Live region, alert'],
  ['ariaNotify', 'ariaNotify'],
  ['native', 'Native announcement'],
];
/** How many rows are drawn at most (the newest); Save has them all. */
export const SHOWN = 500;

function Row({ e }: { e: LogEntry }) {
  const heard = heardColumn(e);
  const state = handedColumn(e);
  const meta = [e.kind, e.channel, e.priority === 'assertive' ? 'assertive' : e.channel ? 'polite' : undefined, e.world, e.source ? `source: ${e.source}` : undefined].filter(Boolean).join(', ');
  return (
    <li className={`dl-row dl-${e.kind}`} data-kind={e.kind} data-n={e.n}>
      <span className="dl-time">
        #{e.n} {stamp(e)} {clock(e.wall)}
      </span>{' '}
      <span className="dl-meta">{meta}.</span>{' '}
      {e.kind === 'mark' ? <strong className="dl-text">{e.text}</strong> : <span className="dl-text">{e.text}</span>}
      {heard !== '' && e.kind !== 'mark' && (
        <span className="dl-hear">
          {' '}
          Would hear: {heard}.
        </span>
      )}
      {state !== '' && <span className="dl-state"> {state}.</span>}
      {e.pacer && <span className="dl-pacer"> Pacer: {pacerText(e.pacer)}.</span>}
    </li>
  );
}

export function DebugLogSection({ say }: { say: (text: string) => void }) {
  const id = useId();
  const level = useLevel();
  const enabled = useDebugLog((s) => s.enabled);
  const caption = useDebugLog((s) => s.caption);
  const capacity = useDebugLog((s) => s.capacity);
  const rev = useDebugLog((s) => s.rev);
  const [channel, setChannel] = useState<LogChannel | 'all'>('all');
  const [world, setWorld] = useState('all');
  const [onlyDropped, setOnlyDropped] = useState(false);
  const [onlyFocus, setOnlyFocus] = useState(false);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'list' | 'timeline'>('list');
  const [follow, setFollow] = useState(true);
  const [note, setNote] = useState('');
  // typed digits are applied once they are in range (a number cannot be fixed while it is clamped on every key)
  const [capText, setCapText] = useState(String(capacity));
  const scroller = useRef<HTMLDivElement>(null);

  // rev changes with every entry: the list is read again from the ring
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const all = useMemo(() => [...getEntries()], [rev]);
  const shown = useMemo(() => filterEntries(all, { channel, world, onlyDropped, onlyFocus, query }), [all, channel, world, onlyDropped, onlyFocus, query]);
  const rows = shown.slice(-SHOWN);
  const buckets = useMemo(() => timeline(shown), [shown]);
  const worlds = useMemo(() => worldsOf(all), [all]);
  const peak = Math.max(1, ...buckets.map((b) => b.waiting));

  // follow the newest: the scroll position only, never the focus
  useEffect(() => {
    const el = scroller.current;
    if (follow && el) el.scrollTop = el.scrollHeight;
  }, [follow, rows.length, rev, view]);

  const mark = (): void => {
    markLog(note);
    setNote('');
  };

  return (
    <div data-debuglog-ignore="" className="dl">
      <p>
        The log records what the app hands to your screen reader, with the game text in it. It is kept in memory on this computer only, is never sent anywhere
        and is empty again when you quit. It does not record which screen reader you use. Recording starts off at every start.
      </p>
      <span id={`${id}-priv`} className="sr-only">
        Kept in memory on this computer only, never sent.
      </span>
      <label className="am-opt">
        <input type="checkbox" checked={enabled} aria-describedby={level === 'minimal' ? undefined : `${id}-priv`} onChange={(e) => (setLogOn(e.target.checked), say(`Accessibility log ${e.target.checked ? 'on' : 'off'}.`))} /> Record an accessibility log
      </label>
      <label className="am-opt">
        <input type="checkbox" checked={caption} onChange={(e) => (setCaption(e.target.checked), say(`Caption strip ${e.target.checked ? 'on' : 'off'}.`))} /> Caption of the last announcement
      </label>
      <span className="hint">The caption is a strip at the bottom of the window for someone who can see; a screen reader does not read it.</span>
      <div className="am-field">
        <label htmlFor={`${id}-cap`}>Entries kept</label>
        <input id={`${id}-cap`} type="number" min={CAPACITY_LIMITS[0]} max={CAPACITY_LIMITS[1]} 
          value={capText}
          onChange={(e) => {
            setCapText(e.target.value);
            const n = Number(e.target.value);
            if (Number.isInteger(n) && n >= CAPACITY_LIMITS[0] && n <= CAPACITY_LIMITS[1]) setCapacity(n);
          }}
          onBlur={() => setCapText(String(useDebugLog.getState().capacity))}
        />
      </div>

      <div className="dl-actions">
        <label htmlFor={`${id}-note`}>Marker note</label>
        <input
          id={`${id}-note`}
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              mark();
            }
          }}
        />
        <button type="button" onClick={mark}>
          Mark
        </button>
        <button
          type="button"
          onClick={() =>
            void copyLog().then((ok) => say(ok ? `Copied ${getEntries().length} entries.` : 'Could not copy the log.'))
          }
        >
          Copy all
        </button>
        {(['text', 'json'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() =>
              void saveLog(f).then(
                (p) => say(p ? `Saved to ${p}.` : 'Save cancelled.'),
                (e: unknown) => say(`Could not save: ${e instanceof Error ? e.message : String(e)}`),
              )
            }
          >
            {f === 'text' ? 'Save as text' : 'Save as JSON'}
          </button>
        ))}
        <button type="button" onClick={() => (clearLog(), say('Accessibility log cleared.'))}>
          Clear
        </button>
      </div>
      <p className="hint">The Mark key is Alt+Shift+J. Press it when the screen reader says something wrong; the marker lines up what you heard with the log.</p>

      <fieldset className="dl-filters">
        <legend>Show</legend>
        <label>
          Channel{' '}
          <select value={channel} onChange={(e) => setChannel(e.target.value as LogChannel | 'all')}>
            {CHANNELS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>{' '}
        <label>
          World{' '}
          <select value={world} onChange={(e) => setWorld(e.target.value)}>
            <option value="all">All worlds</option>
            {worlds.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </label>{' '}
        <label>
          <input type="checkbox" checked={onlyDropped} onChange={(e) => setOnlyDropped(e.target.checked)} /> Only dropped or silenced
        </label>{' '}
        <label>
          <input type="checkbox" checked={onlyFocus} onChange={(e) => setOnlyFocus(e.target.checked)} /> Only focus
        </label>{' '}
        <label>
          Search <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </fieldset>
      <fieldset className="dl-filters">
        <legend>View</legend>
        <label>
          <input type="radio" name={`${id}-view`} checked={view === 'list'} onChange={() => setView('list')} /> List
        </label>{' '}
        <label>
          <input type="radio" name={`${id}-view`} checked={view === 'timeline'} onChange={() => setView('timeline')} /> Timeline
        </label>{' '}
        <label>
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Follow the newest entry
        </label>
      </fieldset>
      <p className="hint">
        {shown.length} of {all.length} entries match.{shown.length > SHOWN ? ` The newest ${SHOWN} are shown; Save has all of them.` : ''}
      </p>

      {/* a scrollable area must be reachable by keyboard, or it cannot be scrolled without a mouse */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div ref={scroller} className="dl-scroll" role="region" aria-label={view === 'list' ? 'Log entries, newest last' : 'Timeline'} tabIndex={0}>
        {view === 'list' ? (
          rows.length === 0 ? (
            <p>{enabled ? 'Nothing recorded yet.' : 'Nothing recorded. Turn on Record an accessibility log.'}</p>
          ) : (
            <ol className="dl-list">
              {rows.map((e) => (
                <Row key={e.n} e={e} />
              ))}
            </ol>
          )
        ) : buckets.length === 0 ? (
          <p>Nothing to show yet.</p>
        ) : (
          <table className="dl-timeline">
            <caption>One row for every second in which something was handed over or dropped. Seconds of speech waiting rising means a pile-up.</caption>
            <thead>
              <tr>
                <th scope="col">Second</th>
                <th scope="col">Items handed over</th>
                <th scope="col">Estimated seconds of speech waiting</th>
                <th scope="col">Dropped</th>
              </tr>
            </thead>
            <tbody>
              {buckets.map((b) => (
                <tr key={b.second}>
                  <th scope="row">+{b.second}s</th>
                  <td>{b.items}</td>
                  <td>
                    {b.waiting}
                    <span aria-hidden="true" className="dl-bar" style={{ width: `${Math.round((b.waiting / peak) * 100)}%` }} />
                  </td>
                  <td>{b.dropped}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
