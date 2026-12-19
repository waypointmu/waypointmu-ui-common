/*
 * The Accessibility manager: ONE accessible page (a dialog) for what the screen reader is told. Headings and a "Jump to a section"
 * list at the top, no tabs; native controls only; every change applies at once and is announced (and written in the status line
 * under the title, for a braille display). Sections: what is spoken, my filters, announcement rules, other worlds, verbosity and
 * speech, sounds, reset. docs/accessibility-manager.md.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Dialog } from '../../components/dialogs/Dialog';
import { useUi } from '../../state/stores';
import { announce } from '../announce';
import { playCue } from '../cue';
import { CATEGORIES, DEFAULT_A11Y, LIMITS, ROUTES, useA11y } from '../store';
import type { CategoryRoute } from '../store';
import { BUILTIN_RULES, CATALOGUE_VERSION, GROUP_ORDER, GROUP_TITLES, onByDefault } from '../filter/catalog';
import type { BuiltinRule } from '../filter/catalog';
import { filterOptions, ruleOn, useFilters, waitingRuleIds } from '../filter/settings';
import { useReviewView } from '../filter/view';
import { testRules } from '../speechfilter';
import { PRESETS, PRESET_TEXT, PRESET_VALUES, presetOf } from '../verbosity';
import type { Preset } from '../verbosity';
import { FiltersSection } from './FiltersSection';
import { plural } from './util';
import './manager.css';

const SECTIONS = [
  ['spoken', 'What is spoken'],
  ['filters', 'My filters'],
  ['rules', 'Announcement rules'],
  ['worlds', 'Other worlds'],
  ['verbosity', 'Verbosity and speech'],
  ['sounds', 'Sounds'],
  ['reset', 'Reset'],
] as const;
type SectionId = (typeof SECTIONS)[number][0];

const ROUTE_LABEL: Record<CategoryRoute, string> = { speak: 'Speak', sound: 'Sound only', mute: 'Mute' };
const CATEGORY_LABEL: Record<string, string> = {
  channel: 'Channel lines',
  page: 'Pages and tells',
  combat: 'Combat',
  system: 'System messages',
  room: 'Room descriptions',
  other: 'Everything else',
};

const sample = (r: BuiltinRule): string => `Before: ${r.example.before.join(' / ') || '(no example)'}. After: ${r.example.after.map((a) => a ?? '(silent)').join(' / ') || '(no example)'}.`;

/** The lines the "Speak a sample" button speaks: the examples of every rule that is on, through the filter as it is set now. */
export function sampleSpeech(): string[] {
  const f = useFilters.getState();
  const lines = BUILTIN_RULES.filter((r) => r.tier < 2 && ruleOn(f, r)).flatMap((r) => r.example.before);
  const res = testRules(lines.join('\n'), f.userRules, filterOptions(f));
  return res.lines.map((l) => l.speech).filter((s): s is string => s !== null && s.trim() !== '');
}

function Section({ id, title, children }: { id: SectionId; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`am-h-${id}`} className="am-section" id={`am-${id}`}>
      <h3 id={`am-h-${id}`} tabIndex={-1}>
        {title}
      </h3>
      {children}
    </section>
  );
}

export function ManagerDialog() {
  const descId = useId();
  const [status, setStatus] = useState('');
  const [confirm, setConfirm] = useState<'spoken' | 'filters' | 'verbosity' | 'sounds' | 'all' | null>(null);
  const draft = useReviewView((s) => s.draft);
  const [prefill, setPrefill] = useState(draft);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const say = (t: string): void => {
    setStatus(t);
    announce(t);
  };
  const a = useA11y();
  const f = useFilters();
  const jump = (id: SectionId): void => document.getElementById(`am-h-${id}`)?.focus();

  // "Make a filter from a line" opens here with the form filled in
  useEffect(() => {
    if (!draft) return;
    setPrefill(draft);
    useReviewView.getState().setDraft(null);
    requestAnimationFrame(() => jump('filters'));
  }, [draft]);
  useEffect(() => {
    if (confirm) confirmRef.current?.focus();
  }, [confirm]);

  const waiting = useMemo(() => new Set(waitingRuleIds(f)), [f]);
  const close = (): void => useUi.getState().openDialog(null);

  const toggle = (r: BuiltinRule, on: boolean): void => {
    const st = useFilters.getState();
    const dflt = st.mode === 'custom' && r.since > st.customBase ? null : onByDefault(r);
    st.setRule(r.id, dflt === on ? null : on);
    say(`${r.title} turned ${on ? 'on' : 'off'}.`);
  };

  const doReset = (what: NonNullable<typeof confirm>): void => {
    const st = useFilters.getState();
    if (what === 'spoken' || what === 'all') st.patch({ mode: 'follow', enabled: {}, filtering: true, seen: CATALOGUE_VERSION });
    if (what === 'filters' || what === 'all') st.patch({ userRules: [], enabled: what === 'all' ? {} : Object.fromEntries(Object.entries(st.enabled).filter(([k]) => BUILTIN_RULES.some((b) => b.id === k))) });
    if (what === 'verbosity' || what === 'all') useA11y.getState().set({ ...PRESET_VALUES.normal, reviewLines: DEFAULT_A11Y.reviewLines, categories: {}, readLast: DEFAULT_A11Y.readLast });
    if (what === 'sounds' || what === 'all') useA11y.getState().set({ cueVolume: DEFAULT_A11Y.cueVolume, activityCue: DEFAULT_A11Y.activityCue });
    setConfirm(null);
    say(
      what === 'all'
        ? 'Everything in the Accessibility manager is back to its defaults.'
        : `${{ spoken: 'What is spoken', filters: 'My filters', verbosity: 'Verbosity and speech', sounds: 'Sounds' }[what]} is back to its defaults.`,
    );
  };

  const current = presetOf(a);
  const num = (key: 'batchMs' | 'maxLines' | 'reviewLines' | 'readLast' | 'cueVolume', label: string, hint: string, unit: string) => {
    const [lo, hi] = LIMITS[key];
    const id = `am-n-${key}`;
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
          {hint} From {lo} to {hi}.
        </span>
      </div>
    );
  };

  return (
    <Dialog title="Accessibility manager" onClose={close} size="large" className="a11y-manager" describedBy={descId}>
      <p id={descId}>What the screen reader is told, in one page. Use the list below to jump to a section. Every change applies at once.</p>
      <p className="am-status" data-testid="manager-status">
        {status || 'No changes yet.'}
      </p>
      <nav aria-label="Jump to a section">
        <h3>Jump to a section</h3>
        <ul className="am-jump">
          {SECTIONS.map(([id, label]) => (
            <li key={id}>
              <a
                href={`#am-h-${id}`}
                onClick={(e) => {
                  e.preventDefault();
                  jump(id);
                }}
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <Section id="spoken" title="What is spoken">
        <fieldset>
          <legend>Which filter rules apply</legend>
          <label className="am-opt">
            <input
              type="radio"
              name="am-mode"
              checked={f.mode === 'follow'}
              onChange={() => {
                useFilters.getState().setMode('follow');
                say('Follow recommended rules. New recommended rules arrive with app updates; the rules you turned off stay off.');
              }}
            />{' '}
            Follow recommended rules
            <span className="hint">The recommended rules of this version of the app apply. Rules you turn off stay off. New recommended rules arrive with updates.</span>
          </label>
          <label className="am-opt">
            <input
              type="radio"
              name="am-mode"
              checked={f.mode === 'custom'}
              onChange={() => {
                useFilters.getState().setMode('custom');
                say('Custom: only your choices. New rules from updates wait, marked new, until you turn them on.');
              }}
            />{' '}
            Custom: use only my choices
            <span className="hint">New rules from updates are shown as new and stay off until you turn them on.</span>
          </label>
        </fieldset>
        {waiting.size > 0 && <p className="am-new">{plural(waiting.size, 'new rule')} waiting for your decision.</p>}
        <label className="am-opt">
          <input
            type="checkbox"
            checked={!f.filtering}
            onChange={(e) => {
              useFilters.getState().setFiltering(!e.target.checked);
              say(e.target.checked ? 'All built-in filtering is off. Lines are spoken as they come. Your own filters still apply.' : 'Built-in filtering is on again.');
            }}
          />{' '}
          Turn off all filtering
          <span className="hint">Lines are spoken as the game sends them. Your own filters (My filters) still apply.</span>
        </label>
        <button
          type="button"
          onClick={() => {
            const lines = sampleSpeech();
            const text = lines.length ? lines.slice(0, 12).join('. ') : 'The sample has nothing to speak with the rules as they are.';
            say(`Sample: ${text}`);
          }}
        >
          Speak a sample
        </button>
        {GROUP_ORDER.map((g) => {
          const rules = BUILTIN_RULES.filter((r) => r.group === g);
          if (rules.length === 0) return null;
          return (
            <fieldset key={g} className="am-group">
              <legend>{GROUP_TITLES[g]}</legend>
              {rules.map((r) => {
                const idr = `am-r-${r.id}`;
                const isNew = waiting.has(r.id);
                return (
                  <div key={r.id} className="am-rule">
                    <label htmlFor={idr}>
                      <input id={idr} type="checkbox" checked={ruleOn(f, r)} disabled={!f.filtering} aria-describedby={`${idr}-h`} onChange={(e) => toggle(r, e.target.checked)} /> {r.title}
                    </label>
                    {isNew && <span className="am-badge"> new</span>}
                    <span className="am-src"> (built-in)</span>
                    <p id={`${idr}-h`} className="hint">
                      {r.explain} {sample(r)}
                    </p>
                  </div>
                );
              })}
            </fieldset>
          );
        })}
      </Section>

      <Section id="filters" title="My filters">
        <FiltersSection say={say} prefill={prefill} />
      </Section>

      <Section id="rules" title="Announcement rules">
        <p>Announcement rules say or mute lines, pages and events with a few guided steps. They are kept in the world and also work with TinyFugue.</p>
        <button type="button" onClick={() => useUi.getState().openDialog('a11y-rules')}>
          Open the announcement rules
        </button>
      </Section>

      <Section id="worlds" title="Other worlds">
        <label className="am-opt">
          <input
            type="checkbox"
            checked={a.speakOtherWorlds}
            onChange={(e) => {
              useA11y.getState().set({ speakOtherWorlds: e.target.checked });
              say(`Activity in other worlds turned ${e.target.checked ? 'on' : 'off'}.`);
            }}
          />{' '}
          Tell me about new text in other worlds
          <span className="hint">One short sentence when a world you are not looking at has new text. How often, and for important lines, is in Preferences.</span>
        </label>
        <button type="button" onClick={() => useUi.getState().openPrefs('accessibility')}>
          Open the activity settings in Preferences
        </button>
      </Section>

      <Section id="verbosity" title="Verbosity and speech">
        <fieldset>
          <legend>How much is spoken</legend>
          {PRESETS.map((p: Preset) => (
            <label key={p} className="am-opt">
              <input
                type="radio"
                name="am-preset"
                checked={current === p}
                onChange={() => {
                  useA11y.getState().set(PRESET_VALUES[p]);
                  say(`${PRESET_TEXT[p].label} verbosity. ${PRESET_TEXT[p].help}`);
                }}
              />{' '}
              {PRESET_TEXT[p].label}
              <span className="hint">{PRESET_TEXT[p].help}</span>
            </label>
          ))}
          {current === null && <p className="hint">The values below were set one by one: none of the three presets.</p>}
        </fieldset>
        {num('batchMs', 'Batching interval', 'How long lines are gathered into one announcement.', 'milliseconds')}
        {num('maxLines', 'Most lines in one announcement', 'The rest are counted, and are in the review pane.', 'lines')}
        {num('reviewLines', 'Review buffer size', 'How many lines the review pane keeps.', 'lines')}
        {num('readLast', 'Lines read by Read last lines', 'How many lines Alt+Shift+B reads again.', 'lines')}
        <label className="am-opt">
          <input
            type="checkbox"
            checked={a.speakEcho}
            onChange={(e) => {
              useA11y.getState().set({ speakEcho: e.target.checked });
              say(`Your own commands will ${e.target.checked ? '' : 'not '}be repeated.`);
            }}
          />{' '}
          Repeat my own commands
        </label>
        <div className="am-field">
          <label htmlFor="am-ts">Times on lines</label>
          <select
            id="am-ts"
            value={a.timestamps}
            onChange={(e) => {
              useA11y.getState().set({ timestamps: e.target.value as 'request' | 'every' | 'off' });
              say(`Times: ${e.target.selectedOptions[0]?.text}.`);
            }}
          >
            <option value="request">Only when I ask</option>
            <option value="every">Before every line</option>
            <option value="off">Never</option>
          </select>
        </div>
        <fieldset>
          <legend>Speech by category of line</legend>
          <p className="hint">A category comes from a TinyFugue annotation or from one of your filters. Muted lines are still in the review pane.</p>
          {CATEGORIES.map((c) => (
            <div className="am-field" key={c}>
              <label htmlFor={`am-c-${c}`}>{CATEGORY_LABEL[c]}</label>
              <select
                id={`am-c-${c}`}
                value={a.categories[c] ?? 'speak'}
                onChange={(e) => {
                  const next = { ...useA11y.getState().categories };
                  if (e.target.value === 'speak') delete next[c];
                  else next[c] = e.target.value as CategoryRoute;
                  useA11y.getState().set({ categories: next });
                  say(`${CATEGORY_LABEL[c]}: ${ROUTE_LABEL[e.target.value as CategoryRoute]}.`);
                }}
              >
                {ROUTES.map((r) => (
                  <option key={r} value={r}>
                    {ROUTE_LABEL[r]}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </fieldset>
      </Section>

      <Section id="sounds" title="Sounds">
        {num('cueVolume', 'Beep volume', 'The loudness of the short beep used for activity and sound rules. 0 is silent.', 'percent')}
        <button
          type="button"
          onClick={() => {
            const ok = playCue();
            say(ok ? 'Played the beep.' : 'The beep did not play: the volume is 0, sound is muted or this window has no audio.');
          }}
        >
          Play the beep
        </button>
      </Section>

      <Section id="reset" title="Reset">
        <p>Each button asks you to confirm first.</p>
        {(
          [
            ['spoken', 'Reset what is spoken'],
            ['filters', 'Reset my filters'],
            ['verbosity', 'Reset verbosity and speech'],
            ['sounds', 'Reset sounds'],
            ['all', 'Reset everything'],
          ] as const
        ).map(([k, label]) => (
          <div key={k}>
            {confirm === k ? (
              <p role="group" aria-label={`Confirm: ${label}`}>
                {k === 'all' ? 'Put everything in this manager back to its defaults? Your own filters are deleted.' : `${label}? This cannot be undone.`}{' '}
                <button ref={confirmRef} type="button" onClick={() => doReset(k)}>
                  Yes, {label.toLowerCase()}
                </button>{' '}
                <button type="button" onClick={() => setConfirm(null)}>
                  No, keep things as they are
                </button>
              </p>
            ) : (
              <button type="button" onClick={() => setConfirm(k)}>
                {label}
              </button>
            )}
          </div>
        ))}
      </Section>
    </Dialog>
  );
}
