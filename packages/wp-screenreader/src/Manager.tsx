/*
 * The Accessibility manager: ONE accessible page (a dialog) for what the screen reader is told. Headings and a "Jump to a section"
 * list at the top, no tabs; native controls only; every change applies at once and is announced (and written in the status line
 * under the title, for a braille display). Sections: what is spoken, my filters, announcement rules, other worlds, verbosity and
 * speech, sounds, reset. docs/accessibility-manager.md.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { CategoryRoute } from '@common/a11y/store';
import type { BuiltinRule } from '@common/a11y/filter/catalog';
import type { Preset } from '@common/a11y/verbosity';
import { FiltersSection } from './FiltersSection';
import { SuggestSection, useRefreshSuggestions, useSuggestionCount } from './SuggestSection';
import { DebugLogSection } from './DebugLogSection';
import { say as words, useLevel } from './strings';
import { PacingFields } from './PacingFields';
import { splitHelp } from './util';
import './manager.css';
import { BUILTIN_RULES, CATALOGUE_VERSION, CATEGORIES, DEFAULT_A11Y, Dialog, GROUP_ORDER, GROUP_TITLES, LIMITS, PRESETS, PRESET_TEXT, PRESET_VALUES, ROUTES, announce, filterOptions, onByDefault, playCue, presetOf, ruleOn, testRules, useA11y, useFilters, useReviewView, useUi, waitingRuleIds, useDebugLog, useSuggestions } from './deps';

const SECTIONS = [
  ['spoken', 'What is spoken'],
  ['suggested', 'Suggested filters'],
  ['filters', 'My filters'],
  ['rules', 'Announcement rules'],
  ['worlds', 'Other worlds'],
  ['verbosity', 'Verbosity and speech'],
  ['sounds', 'Sounds'],
  ['debuglog', 'Debug log'],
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
  const level = useLevel();
  useRefreshSuggestions();
  const suggested = useSuggestionCount();
  /** the hint under a control: Minimal has none; it is described to the control by id, never part of its name */
  const hint = (id: string, text: string): ReactNode => (level === 'minimal' || text === '' ? null : <span id={id} className="hint">{text}</span>);
  const descBy = (id: string, text: string): string | undefined => (level === 'minimal' || text === '' ? undefined : id);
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

  // `/accessibility log show` opens the manager at this section
  const showLog = useDebugLog((s) => s.showRequested);
  useEffect(() => {
    if (!showLog) return;
    useDebugLog.setState({ showRequested: false });
    requestAnimationFrame(() => jump('debuglog'));
  }, [showLog]);

  const waiting = useMemo(() => new Set(waitingRuleIds(f)), [f]);
  const close = (): void => useUi.getState().openDialog(null);

  const toggle = (r: BuiltinRule, on: boolean): void => {
    const st = useFilters.getState();
    const dflt = st.mode === 'custom' && r.since > st.customBase ? null : onByDefault(r);
    st.setRule(r.id, dflt === on ? null : on);
    say(`${r.title} ${on ? 'on' : 'off'}.`);
  };

  const doReset = (what: NonNullable<typeof confirm>): void => {
    const st = useFilters.getState();
    if (what === 'spoken' || what === 'all') st.patch({ mode: 'follow', enabled: {}, filtering: true, seen: CATALOGUE_VERSION });
    if (what === 'filters' || what === 'all') st.patch({ suggest: { on: true, dismissed: [] }, userRules: [], enabled: what === 'all' ? {} : Object.fromEntries(Object.entries(st.enabled).filter(([k]) => BUILTIN_RULES.some((b) => b.id === k))) });
    if (what === 'verbosity' || what === 'all') useA11y.getState().set({ ...PRESET_VALUES.normal, reviewLines: DEFAULT_A11Y.reviewLines, categories: {}, readLast: DEFAULT_A11Y.readLast, batchMaxMs: DEFAULT_A11Y.batchMaxMs, paceSeconds: DEFAULT_A11Y.paceSeconds, paceWpm: DEFAULT_A11Y.paceWpm, staleSeconds: DEFAULT_A11Y.staleSeconds, interruptOnSend: DEFAULT_A11Y.interruptOnSend });
    if (what === 'sounds' || what === 'all') useA11y.getState().set({ cueVolume: DEFAULT_A11Y.cueVolume, activityCue: DEFAULT_A11Y.activityCue });
    setConfirm(null);
    say(
      what === 'all'
        ? 'Everything in the Accessibility manager is back to its defaults.'
        : `${{ spoken: 'What is spoken', filters: 'My filters', verbosity: 'Verbosity and speech', sounds: 'Sounds' }[what]} is back to its defaults.`,
    );
  };

  const current = presetOf(a);
  const num = (key: 'batchMs' | 'maxLines' | 'reviewLines' | 'readLast' | 'cueVolume', label: string, hintId: 'am.hint.batch' | 'am.hint.max' | 'am.hint.review' | 'am.hint.last' | 'am.hint.cue', unit: string) => {
    const text = words(hintId);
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
          aria-describedby={text ? `${id}-h` : undefined}
          onChange={(e) => useA11y.getState().set({ [key]: Number(e.target.value) })}
          onBlur={() => announce(`${label} set to ${useA11y.getState()[key]} ${unit}.`)}
        />
        {text && (
          <span id={`${id}-h`} className="hint">
            {text}
            {level === 'detailed' ? ` From ${lo} to ${hi}.` : ''}
          </span>
        )}
      </div>
    );
  };

  return (
    <Dialog title="Accessibility manager" onClose={close} size="large" className="a11y-manager" describedBy={words('am.desc') ? descId : undefined}>
      {words('am.desc') && (
        <p id={descId} className="sr-only">
          {words('am.desc')}
        </p>
      )}
      <p className="am-status" data-testid="manager-status">
        {status || words('am.status')}
      </p>
      <nav aria-labelledby="am-jump-h">
        <h3 id="am-jump-h">{level === 'detailed' ? 'Jump to a section' : 'Sections'}</h3>
        <ul className="am-jump">
          {SECTIONS.filter(([id]) => id !== 'suggested' || suggested > 0).map(([id, label]) => (
            <li key={id}>
              <a
                href={`#am-h-${id}`}
                onClick={(e) => {
                  e.preventDefault();
                  jump(id);
                }}
              >
                {id === 'suggested' ? `${label} (${suggested})` : label}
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
              aria-describedby={descBy('am-h-follow', words('am.follow'))}
              checked={f.mode === 'follow'}
              onChange={() => {
                useFilters.getState().setMode('follow');
                say(words('am.follow.said'));
              }}
            />{' '}
            Follow recommended rules
          </label>
          {hint('am-h-follow', words('am.follow'))}
          <label className="am-opt">
            <input
              type="radio"
              name="am-mode"
              aria-describedby={descBy('am-h-custom', words('am.custom'))}
              checked={f.mode === 'custom'}
              onChange={() => {
                useFilters.getState().setMode('custom');
                say(words('am.custom.said'));
              }}
            />{' '}
            Custom: use only my choices
          </label>
          {hint('am-h-custom', words('am.custom'))}
        </fieldset>
        {waiting.size > 0 && <p className="am-new">{words('am.newrules', { n: waiting.size, rules: waiting.size === 1 ? 'rule' : 'rules' })}</p>}
        <label className="am-opt">
          <input
            type="checkbox"
            aria-describedby={descBy('am-h-nofilter', words('am.nofilter'))}
            checked={!f.filtering}
            onChange={(e) => {
              useFilters.getState().setFiltering(!e.target.checked);
              say(words(e.target.checked ? 'am.nofilter.on' : 'am.nofilter.off'));
            }}
          />{' '}
          Turn off all filtering
        </label>
        {hint('am-h-nofilter', words('am.nofilter'))}
        <button
          type="button"
          onClick={() => {
            const lines = sampleSpeech();
            const text = lines.length ? lines.slice(0, 12).join('. ') : words('am.sample.none');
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
                      <input id={idr} type="checkbox" checked={ruleOn(f, r)} disabled={!f.filtering} aria-describedby={level === 'minimal' ? undefined : `${idr}-h`} onChange={(e) => toggle(r, e.target.checked)} /> {r.title}
                    </label>
                    {isNew && <span className="am-badge"> new</span>}
                    <span className="am-src"> (built-in)</span>
                    {level !== 'minimal' && (
                      <p id={`${idr}-h`} className="hint">
                        {splitHelp(r.explain).short}
                        {level === 'detailed' ? ` ${splitHelp(r.explain).rest} ${sample(r)}` : ''}
                      </p>
                    )}
                  </div>
                );
              })}
            </fieldset>
          );
        })}
      </Section>

      {suggested > 0 && (
        <Section id="suggested" title={`Suggested filters (${suggested})`}>
          <SuggestSection say={say} afterLast={() => jump('filters')} />
        </Section>
      )}

      <Section id="filters" title="My filters">
        <label className="am-opt">
          <input
            type="checkbox"
            aria-describedby={descBy('am-h-suggest', words('sg.switch.h'))}
            checked={f.suggest.on}
            onChange={(e) => {
              useFilters.getState().patch({ suggest: { ...useFilters.getState().suggest, on: e.target.checked } });
              useSuggestions.getState().refresh();
              say(words(e.target.checked ? 'sg.on' : 'sg.off'));
            }}
          />{' '}
          {words('sg.switch')}
        </label>
        {hint('am-h-suggest', words('sg.switch.h'))}
        <FiltersSection say={say} prefill={prefill} />
      </Section>

      <Section id="rules" title="Announcement rules">
        {words('am.rulesintro') && <p>{words('am.rulesintro')}</p>}
        <button type="button" onClick={() => useUi.getState().openDialog('a11y-rules')}>
          {words('am.rulesopen')}
        </button>
      </Section>

      <Section id="worlds" title="Other worlds">
        <label className="am-opt">
          <input
            type="checkbox"
            aria-describedby={descBy('am-h-others', words('am.others'))}
            checked={a.speakOtherWorlds}
            onChange={(e) => {
              useA11y.getState().set({ speakOtherWorlds: e.target.checked });
              say(`Other worlds ${e.target.checked ? 'on' : 'off'}.`);
            }}
          />{' '}
          {words('am.otherslabel')}
        </label>
        {hint('am-h-others', words('am.others'))}
        <button type="button" onClick={() => useUi.getState().openPrefs('accessibility')}>
          {words('am.othersopen')}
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
                aria-describedby={level === 'detailed' ? `am-h-preset-${p}` : undefined}
                checked={current === p}
                onChange={() => {
                  useA11y.getState().set(PRESET_VALUES[p]);
                  say(level === 'detailed' ? `${PRESET_TEXT[p].label} verbosity. ${PRESET_TEXT[p].help}` : `${PRESET_TEXT[p].label}.`);
                }}
              />{' '}
              {PRESET_TEXT[p].label}
            </label>
          ))}
          {level === 'detailed' &&
            PRESETS.map((p: Preset) => (
              <span key={`h-${p}`} id={`am-h-preset-${p}`} className="hint">
                {PRESET_TEXT[p].help}
              </span>
            ))}
          {current === null && words('am.custompreset') && <p className="hint">{words('am.custompreset')}</p>}
        </fieldset>
        {num('batchMs', 'Batching interval', 'am.hint.batch', 'milliseconds')}
        {num('maxLines', level === 'detailed' ? 'Most lines in one announcement' : 'Most lines per announcement', 'am.hint.max', 'lines')}
        {num('reviewLines', 'Review buffer size', 'am.hint.review', 'lines')}
        {num('readLast', level === 'detailed' ? 'Lines read by Read last lines' : 'Lines for Read last', 'am.hint.last', 'lines')}
        <PacingFields />
        <label className="am-opt">
          <input
            type="checkbox"
            checked={a.speakEcho}
            onChange={(e) => {
              useA11y.getState().set({ speakEcho: e.target.checked });
              say(e.target.checked ? 'Commands repeated.' : 'Commands not repeated.');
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
          {level !== 'minimal' && <p className="hint">{words('am.category')}</p>}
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
        {num('cueVolume', 'Beep volume', 'am.hint.cue', 'percent')}
        <button
          type="button"
          onClick={() => {
            const ok = playCue();
            say(words(ok ? 'am.beep.ok' : 'am.beep.no'));
          }}
        >
          Play the beep
        </button>
      </Section>

      <Section id="debuglog" title="Debug log">
        <DebugLogSection say={say} />
      </Section>

      <Section id="reset" title="Reset">
        {words('am.resetintro') && <p>{words('am.resetintro')}</p>}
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
                {k === 'all' ? words('am.resetall') : words('am.resetone', { label })}{' '}
                <button ref={confirmRef} type="button" onClick={() => doReset(k)}>
                  Yes, {label.toLowerCase()}
                </button>{' '}
                <button type="button" onClick={() => setConfirm(null)}>
                  {words('am.no')}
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
