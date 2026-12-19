/*
 * My filters: the player's own speech filters. A list (use / edit / delete each), "Add a filter" as a guided form in plain
 * words (contains, starts with, wildcard, then a JavaScript regular expression), a test box whose status updates when the
 * typing stops, and import / export of filter packs as text. Native controls only; every change is announced.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { announce } from '../announce';
import { useSessions } from '../../state/stores';
import { useFilters } from '../filter/settings';
import { KIND_LABEL, draftToRule, emptyDraft, pcreWarnings, ruleId, ruleToDraft, sourceOf } from '../filter/draft';
import type { FilterDraft, MatchKind } from '../filter/draft';
import { CATEGORIES } from '../store';
import { exportRules, importRules, testRules, validateRule } from '../speechfilter';
import type { RuleAction, UserRule } from '../speechfilter';
import { plural, useDebounced } from './util';
import { listSources } from '../filter/sources';

const ACTION_LABEL: Record<RuleAction, string> = {
  ignore: 'Do not speak the line',
  replace: 'Replace the matched text with other words',
  speak: 'Speak other words instead of the line',
  sound: 'Play a sound',
  category: 'Put the line in a category',
};

export function describeRule(r: UserRule): string {
  const bare = r.match.regex.replace(/^\^\\s\*/, '').replace(/\\./g, '');
  const how = r.match.regex.startsWith('^\\s*') && !/[.*+?^${}()|[\]]/.test(bare) ? 'starts with' : /^[^.*+?^${}()|[\]]*$/.test(bare) ? 'contains' : 'matches';
  const act =
    r.action === 'ignore' ? 'not spoken' : r.action === 'replace' ? `replaced with "${r.replace ?? ''}"` : r.action === 'speak' ? `spoken as "${r.speak === '$&' ? 'the line' : r.speak}"` : r.action === 'sound' ? 'plays a sound' : `category ${r.category}`;
  const where = r.scope && r.scope !== 'all' ? `in ${r.scope.slice(6)}` : 'in every world';
  return `When a line ${how} "${r.match.regex.replace(/^\^\\s\*/, '').replace(/\\(.)/g, '$1')}": ${act}, ${where}.`;
}

interface Form {
  editing: string | null;
  draft: FilterDraft;
}

export function FiltersSection({ say, prefill }: { say(t: string): void; prefill: FilterDraft | null }) {
  const rules = useFilters((s) => s.userRules);
  const enabled = useFilters((s) => s.enabled);
  const store = useFilters.getState;
  const worldName = useSessions((s) => (s.fg ? s.sessions[s.fg]?.name : undefined));
  const [form, setForm] = useState<Form | null>(prefill ? { editing: null, draft: prefill } : null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [sample, setSample] = useState('');
  const [pack, setPack] = useState('');
  const [packText, setPackText] = useState('');
  const first = useRef<HTMLInputElement>(null);
  const addBtn = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (form) first.current?.focus();
  }, [form === null]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (prefill) {
      setForm({ editing: null, draft: prefill });
      setSample((prefill.kind === 'starts' ? prefill.text : '') + (prefill.text ? ' (the line you chose)' : ''));
    }
  }, [prefill]);

  const draft = form?.draft;
  const set = (p: Partial<FilterDraft>): void => setForm((f) => (f ? { ...f, draft: { ...f.draft, ...p } } : f));
  const rule = useMemo(() => (draft && draft.text ? draftToRule(draft, 'test') : null), [draft]);
  const warnings = draft?.kind === 'regex' ? pcreWarnings(draft.text) : [];
  const problems = rule ? validateRule(rule) : [];

  const testInput = useDebounced(`${sample}\u0000${JSON.stringify(rule)}`, 400);
  const result = useMemo(() => {
    const [text] = testInput.split('\u0000');
    if (!rule || problems.length > 0 || text.trim() === '') return null;
    const r = testRules(text, [rule], { tier0: false, tier1: false });
    const hit = r.lines.filter((l) => l.matched.length > 0).length;
    return { r, hit, total: r.lines.length };
  }, [testInput]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = (f: Form): void => {
    setErrors([]);
    setSample('');
    setForm(f);
  };
  const close = (): void => {
    setForm(null);
    setErrors([]);
    requestAnimationFrame(() => addBtn.current?.focus());
  };

  const save = (e: FormEvent): void => {
    e.preventDefault();
    if (!form) return;
    const d = form.draft;
    const errs: string[] = [];
    if (d.text.trim() === '') errs.push('Type the text to look for.');
    const taken = new Set(rules.map((r) => r.id));
    const rid = form.editing ?? ruleId(d.name || d.text, taken);
    const r = draftToRule(d, rid);
    if (errs.length === 0) errs.push(...validateRule(r));
    if (errs.length > 0) {
      setErrors(errs);
      announce(`The filter was not saved. ${errs[0]}`);
      return;
    }
    const bad = form.editing ? store().updateUserRule(form.editing, r) : store().addUserRule(r);
    if (bad.length > 0) {
      setErrors(bad);
      announce(`The filter was not saved. ${bad[0]}`);
      return;
    }
    say(`${form.editing ? 'Saved changes to' : 'Added'} the filter ${r.name ?? r.id}.`);
    close();
  };

  const exported = useMemo(() => exportRules(rules, { name: 'My filters' }), [rules]);
  const doImport = (): void => {
    const res = importRules(packText);
    if (res.errors.length > 0) return say(`Nothing was imported: ${res.errors[0]}.`);
    const n = store().addUserRules(res.rules);
    say(`Imported ${plural(n, 'filter')}${res.rejected.length ? `, ${res.rejected.length} could not be used` : ''}.`);
    setPackText('');
  };

  return (
    <div>
      <p id={`${id}-d`}>
        Your own filters decide what is spoken for lines you choose: leave a line out, say other words, play a sound, or put it in a category. They apply while Accessibility
        mode is on, and run after the built-in rules.
      </p>
      {rules.length === 0 && !form && <p>You have no filters yet.</p>}
      {rules.length > 0 && (
        <ul className="am-list" aria-label="Your filters">
          {rules.map((r) => {
            const name = r.name ?? r.id;
            const on = enabled[r.id] ?? r.enabled ?? true;
            return (
              <li key={r.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={(e) => {
                      store().setRule(r.id, e.target.checked ? null : false);
                      say(`Filter ${name} turned ${e.target.checked ? 'on' : 'off'}.`);
                    }}
                  />{' '}
                  Use filter: {name}
                </label>
                <span className="am-src"> (yours)</span>
                <p className="hint">{describeRule(r)}</p>
                <button type="button" onClick={() => open({ editing: r.id, draft: ruleToDraft(r) })}>
                  Edit filter: {name}
                </button>{' '}
                {confirm === r.id ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        store().removeUserRule(r.id);
                        setConfirm(null);
                        say(`Deleted the filter ${name}.`);
                      }}
                    >
                      Yes, delete filter: {name}
                    </button>{' '}
                    <button type="button" onClick={() => setConfirm(null)}>
                      Keep filter: {name}
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => setConfirm(r.id)}>
                    Delete filter: {name}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {listSources(rules)
        .filter((s) => s.label.startsWith('pack:'))
        .map((s) => (
          <p key={s.label} className="hint">
            {s.label}: {s.rules?.length ?? 0} filters from a pack. They rank below yours.
          </p>
        ))}
      {!form && (
        <button ref={addBtn} type="button" onClick={() => open({ editing: null, draft: emptyDraft() })}>
          Add a filter
        </button>
      )}
      {form && draft && (
        <form className="am-form" onSubmit={save} aria-label={form.editing ? 'Edit the filter' : 'Add a filter'} noValidate>
          <h4>{form.editing ? 'Edit the filter' : 'Add a filter'}</h4>
          <p className="hint">Four steps: what to look for, what to do, where, and a test. Nothing is saved until you choose Save filter.</p>
          <div className="am-field">
            <label htmlFor={`${id}-name`}>Name of the filter</label>
            <input id={`${id}-name`} type="text" value={draft.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div className="am-field">
            <label htmlFor={`${id}-kind`}>Match a line when</label>
            <select id={`${id}-kind`} value={draft.kind} onChange={(e) => set({ kind: e.target.value as MatchKind })}>
              {(['contains', 'starts', 'wildcard', 'regex'] as MatchKind[]).map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="am-field">
            <label htmlFor={`${id}-text`}>{draft.kind === 'regex' ? 'Regular expression' : draft.kind === 'wildcard' ? 'Pattern' : 'Text to look for'}</label>
            <input
              ref={first}
              id={`${id}-text`}
              type="text"
              value={draft.text}
              aria-invalid={errors.length > 0 || problems.length > 0 ? true : undefined}
              aria-describedby={`${id}-text-h ${errors.length ? `${id}-err` : ''}`.trim()}
              onChange={(e) => set({ text: e.target.value })}
            />
            <span id={`${id}-text-h`} className="hint">
              {draft.kind === 'regex'
                ? 'This is a JavaScript regular expression (the dialect of web browsers), not PCRE like TinyFugue rules. Everything between the slashes in /text/i.'
                : draft.kind === 'wildcard'
                  ? 'An asterisk stands for any text and a question mark for one character.'
                  : 'Letters and punctuation exactly as they appear. Nothing in it needs a backslash.'}
            </span>
            {warnings.length > 0 && (
              <ul className="am-warn" aria-label="Warnings about this expression">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
          </div>
          <label className="am-check">
            <input type="checkbox" checked={draft.ignoreCase} onChange={(e) => set({ ignoreCase: e.target.checked })} /> Ignore capital letters
          </label>
          <div className="am-field">
            <label htmlFor={`${id}-act`}>Then</label>
            <select id={`${id}-act`} value={draft.action} onChange={(e) => set({ action: e.target.value as RuleAction })}>
              {(Object.keys(ACTION_LABEL) as RuleAction[]).map((a) => (
                <option key={a} value={a}>
                  {ACTION_LABEL[a]}
                </option>
              ))}
            </select>
          </div>
          {(draft.action === 'replace' || draft.action === 'speak') && (
            <div className="am-field">
              <label htmlFor={`${id}-with`}>{draft.action === 'replace' ? 'Say this instead of the matched text' : 'Say this instead of the line (empty: the line itself)'}</label>
              <input id={`${id}-with`} type="text" value={draft.with} onChange={(e) => set({ with: e.target.value })} />
            </div>
          )}
          {draft.action === 'sound' && (
            <div className="am-field">
              <label htmlFor={`${id}-snd`}>Sound name</label>
              <input id={`${id}-snd`} type="text" value={draft.sound} onChange={(e) => set({ sound: e.target.value })} />
            </div>
          )}
          {draft.action === 'category' && (
            <div className="am-field">
              <label htmlFor={`${id}-cat`}>Category</label>
              <select id={`${id}-cat`} value={draft.category} onChange={(e) => set({ category: e.target.value })}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="am-field">
            <label htmlFor={`${id}-world`}>Where</label>
            <select id={`${id}-world`} value={draft.world} onChange={(e) => set({ world: e.target.value })}>
              <option value="all">In every world</option>
              {worldName && <option value={worldName}>Only in {worldName}</option>}
              {draft.world !== 'all' && draft.world !== worldName && <option value={draft.world}>Only in {draft.world}</option>}
            </select>
          </div>
          <div className="am-field">
            <label htmlFor={`${id}-sample`}>Sample lines to test (one per row)</label>
            <textarea id={`${id}-sample`} rows={3} value={sample} onChange={(e) => setSample(e.target.value)} aria-describedby={`${id}-res`} />
            <p id={`${id}-res`} className="am-result" role="status">
              {result
                ? `${plural(result.hit, 'line')} of ${result.total} would be changed. ${result.r.lines.map((l, i) => `Line ${i + 1}: ${l.matched.length ? (l.speech === null ? 'not spoken' : `spoken as ${l.speech}`) : 'unchanged'}.`).join(' ')}`
                : problems.length > 0
                  ? `This filter cannot be used yet: ${problems[0]}.`
                  : 'Type some sample lines to see what this filter would do.'}
            </p>
          </div>
          {errors.length > 0 && (
            <ul id={`${id}-err`} className="am-error" role="alert">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
          <p className="hint">The regular expression this makes: {draft.text ? sourceOf(draft.kind, draft.text) : '(none yet)'}</p>
          <button type="submit">Save filter</button>{' '}
          <button type="button" onClick={close}>
            Cancel
          </button>
        </form>
      )}
      <h4>Share your filters</h4>
      <p className="hint">A filter pack is plain text you can copy, keep or send. It holds data only, never code.</p>
      <button
        type="button"
        onClick={() => {
          setPack(exported);
          say(`Your filters are in the text box below, ${plural(rules.length, 'filter')}.`);
        }}
      >
        Export my filters
      </button>
      <div className="am-field">
        <label htmlFor={`${id}-pack`}>Exported filters (copy this text)</label>
        <textarea id={`${id}-pack`} rows={4} readOnly value={pack} />
      </div>
      <div className="am-field">
        <label htmlFor={`${id}-imp`}>Paste a filter pack to import</label>
        <textarea id={`${id}-imp`} rows={4} value={packText} onChange={(e) => setPackText(e.target.value)} />
      </div>
      <div className="am-field">
        <label htmlFor={`${id}-file`}>Or choose a filter pack file</label>
        <input
          id={`${id}-file`}
          type="file"
          accept=".json,application/json,text/plain"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void f.text().then((t) => setPackText(t));
          }}
        />
      </div>
      <button type="button" onClick={() => (packText.trim() === '' ? say('Paste a filter pack or choose a file first.') : doImport())}>
        Import filters
      </button>
    </div>
  );
}
