/*
 * Announcement rules: the accessible dialog that lists a world's rules and builds new ones in three short steps.
 * Written for screen readers first (docs/accessibility-tf-hooks.md, docs/accessibility-nvda-jaws-notes.md):
 *  - native controls only: button, input, select, textarea, checkbox, radio in fieldset/legend; no custom widgets;
 *  - step 1 "What should be announced?" (a radio group of templates), step 2 "Details" (only the fields the template
 *    needs, with sensible values already there), step 3 "Test and save" (sample line, what would be said, the TinyFugue
 *    text, Save), and an Advanced disclosure for match type, scope, category, sound and priority;
 *  - focus goes into the dialog when it opens and to the step's heading (step 3, the list) or first control (steps 1, 2);
 *  - what happened is announced politely; errors are tied to their field and the first one gets the focus.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, ReactNode } from 'react';
import { Dialog } from '../../components/dialogs/Dialog';
import { useSessions, useUi } from '../../state/stores';
import type { A11yRuleInfo } from '../../api/types';
import { announce } from '../announce';
import { CATEGORIES, MATCH_KINDS, MATCH_LABEL, actionSummary, blankDraft, defOf, draftOf, nameFor, nextNumber, parseName, testRule, triggerSummary, validate } from './model';
import type { MatchKind, RuleDraft } from './model';
import { TEMPLATES, defaultValues, missingField, templateById } from './templates';
import type { RuleTemplate, Values } from './templates';
import { addRules, applyPaused, deleteRule, refreshRules, replaceRule, setRuleEnabled } from './ops';
import { useRules } from './store';
import './rules.css';

type View = 'list' | 'pick' | 'details' | 'test' | 'delete' | 'discard';

interface Adv {
  open: boolean;
  scope: 'world' | 'all';
  /** 'template': what the template says */
  priority: 'template' | 'normal' | 'important';
  sound: boolean;
  /** '*' keeps the template's */
  category: string;
  match: MatchKind;
  mute: boolean;
  caseless: boolean;
}

const freshAdv = (): Adv => ({ open: false, scope: 'world', priority: 'template', sound: false, category: '*', match: 'contains', mute: false, caseless: false });

/** The rules a world's list shows: its own and the ones for every world. */
export function rulesFor(rules: readonly A11yRuleInfo[], world: string): A11yRuleInfo[] {
  return rules.filter((r) => r.world === '' || r.world.toLowerCase() === world.toLowerCase());
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** The text of the debounced status: updates only after the player stops changing the sample for a moment. */
function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function RulesDialog() {
  const engine = useUi((s) => s.engine);
  const fg = useSessions((s) => s.fg) ?? '';
  const world = fg;
  const allRules = useRules((s) => s.rules);
  const labels = useRules((s) => s.labels);
  const paused = useRules((s) => s.paused);
  const mine = useMemo(() => rulesFor(allRules, world), [allRules, world]);
  const loaded = useRules((s) => s.loaded);

  const [view, setView] = useState<View>(() => (mine.length === 0 ? 'pick' : 'list'));
  const [back, setBack] = useState<View>('list');
  const [tplId, setTplId] = useState<string>(TEMPLATES[0].id);
  const [values, setValues] = useState<Values>(() => defaultValues(TEMPLATES[0]));
  const [adv, setAdv] = useState<Adv>(freshAdv);
  /** a rule being edited (or tested): its macro name and draft */
  const [editing, setEditing] = useState<{ name: string; base: RuleDraft; enabled: boolean; testOnly?: boolean } | null>(null);
  const [victim, setVictim] = useState<A11yRuleInfo | null>(null);
  const [errors, setErrors] = useState<{ id: string; text: string }[]>([]);
  const [alert, setAlert] = useState('');
  const [sample, setSample] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<'close' | 'list'>('close');
  const bodyRef = useRef<HTMLDivElement>(null);
  const descId = useId();
  /** the player did something: the start page stays where it is */
  const touched = useRef(false);

  const tpl: RuleTemplate | undefined = editing ? undefined : templateById(tplId);

  // the engine's list, when the dialog opens
  useEffect(() => {
    if (!engine) return;
    void refreshRules(engine);
  }, [engine]);
  // the rules arrive after the dialog opened on the start page, and nothing was touched yet: show the list instead
  useEffect(() => {
    if (loaded && !touched.current && mine.length > 0) setView((v) => (v === 'pick' ? 'list' : v));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const focusSoon = (sel: string): void => {
    setTimeout(() => bodyRef.current?.querySelector<HTMLElement>(sel)?.focus(), 0);
  };
  // each view puts the focus where its first thing is (before paint of the next key): steps 1 and 2 on the first control,
  // the others on their heading
  useEffect(() => {
    if (view === 'pick') focusSoon('[data-first]');
    else if (view === 'details') focusSoon('[data-first]');
    else if (view === 'delete' || view === 'discard') focusSoon('button[data-autofocus]');
    else focusSoon('[data-heading]');
  }, [view]);

  const drafts: RuleDraft[] = useMemo(() => {
    let out: RuleDraft[];
    if (editing) {
      const b = editing.base;
      out = [{ ...b, pattern: b.hook ? '' : String(values.pattern ?? ''), say: String(values.say ?? ''), match: adv.match }];
    } else if (tpl) out = tpl.build(values);
    else out = [blankDraft()];
    const customLike = editing !== null || tpl?.id === 'custom';
    return out.map((d) => ({
      ...d,
      scope: adv.scope,
      match: customLike && !d.hook ? adv.match : d.match,
      important: adv.priority === 'template' ? d.important : adv.priority === 'important',
      sound: d.sound || adv.sound,
      mute: d.mute || adv.mute,
      caseless: d.caseless || adv.caseless,
      category: adv.category === '*' ? d.category : adv.category,
    }));
  }, [editing, tpl, values, adv]);

  const close = (): void => useUi.getState().openDialog(null);
  const requestClose = (): void => {
    if (dirty && (view === 'pick' || view === 'details' || view === 'test')) {
      setPending('close');
      setBack(view);
      setView('discard');
      return;
    }
    close();
  };
  const toList = (): void => {
    setEditing(null);
    setErrors([]);
    setAlert('');
    setDirty(false);
    setView('list');
  };
  const cancelStep = (): void => {
    if (dirty) {
      setPending('list');
      setBack(view);
      setView('discard');
    } else if (mine.length > 0) toList();
    else close();
  };

  const startNew = (): void => {
    setEditing(null);
    setTplId(TEMPLATES[0].id);
    setValues(defaultValues(TEMPLATES[0]));
    setAdv(freshAdv());
    setErrors([]);
    setAlert('');
    setDirty(false);
    touched.current = true;
    setView('pick');
  };

  const startEdit = (r: A11yRuleInfo, testOnly = false): void => {
    const d = draftOf(r, labels[r.name] ?? '');
    setEditing({ name: r.name, base: d, enabled: r.enabled, testOnly });
    setValues({ pattern: d.pattern, say: d.say });
    setAdv({ ...freshAdv(), scope: d.scope, priority: d.important ? 'important' : 'normal', sound: d.sound, category: d.category, match: d.match, mute: d.mute, caseless: d.caseless, open: false });
    setSample('');
    setErrors([]);
    setAlert('');
    setDirty(false);
    setView(testOnly ? 'test' : 'details');
  };

  const pickTemplate = (id: string): void => {
    const t = templateById(id);
    if (!t) return;
    touched.current = true;
    setTplId(id);
    setValues(defaultValues(t));
    setSample(t.sample);
    setDirty(true);
  };

  const setValue = (id: string, v: string | boolean): void => {
    touched.current = true;
    setValues((o) => ({ ...o, [id]: v }));
    setDirty(true);
    setErrors((e) => e.filter((x) => x.id !== id));
  };
  const setA = (patch: Partial<Adv>): void => {
    touched.current = true;
    setAdv((o) => ({ ...o, ...patch }));
    if (!('open' in patch)) setDirty(true);
  };

  /** Report problems: the summary at the top says them, each field keeps its own, the first gets the focus. */
  const fail = (errs: { id: string; text: string }[]): void => {
    setErrors(errs);
    setAlert(`${plural(errs.length, 'problem')} to fix. ${errs[0].text}`);
    setTimeout(() => bodyRef.current?.querySelector<HTMLElement>(`[data-field="${errs[0].id}"]`)?.focus(), 0);
  };

  const checkDetails = (): { id: string; text: string }[] => {
    const errs: { id: string; text: string }[] = [];
    if (tpl) {
      const m = missingField(tpl, values);
      if (m) errs.push({ id: m.id, text: `${m.label}: enter a value.` });
    } else if (editing && !editing.base.hook && String(values.pattern ?? '').trim() === '')
      errs.push({ id: 'pattern', text: 'Text to look for: enter a value.' });
    if (errs.length) return errs;
    for (const d of drafts) {
      const p = validate(d);
      if (p) {
        const idOf = p.field === 'pattern' ? 'pattern' : p.field === 'say' ? 'say' : p.field === 'category' ? 'category' : 'say';
        const exists = tpl ? tpl.fields.some((f) => f.id === idOf) : true;
        const anyId = exists ? idOf : (tpl?.fields[0].id ?? 'say');
        errs.push({ id: p.field === 'category' ? 'category' : anyId, text: p.text });
        break;
      }
    }
    return errs;
  };

  const next = (): void => {
    if (view === 'pick') {
      setErrors([]);
      setView('details');
      return;
    }
    if (view === 'details') {
      const errs = checkDetails();
      if (errs.length) {
        if (errs[0].id === 'category' && !adv.open) setA({ open: true });
        return fail(errs);
      }
      setAlert('');
      setSample((s) => s || tpl?.sample || '');
      setView('test');
    }
  };

  const save = async (): Promise<void> => {
    if (!engine || busy) return;
    const problem = drafts.map(validate).find(Boolean);
    if (problem) {
      setAlert(problem.text);
      setTimeout(() => bodyRef.current?.querySelector<HTMLElement>('[data-alert]')?.focus(), 0);
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        await replaceRule(engine, editing.name, { ...drafts[0], label: editing.base.label || drafts[0].label }, world, editing.enabled);
        announce(`Rule saved: ${drafts[0].label || actionSummary(drafts[0])}. ${plural(rulesFor(useRules.getState().rules, world).length, 'rule')}.`);
      } else {
        await addRules(engine, drafts, world);
        const n = rulesFor(useRules.getState().rules, world).length;
        announce(drafts.length === 1 ? `Rule added: ${drafts[0].label || actionSummary(drafts[0])}. ${plural(n, 'rule')}.` : `${drafts.length} rules added: ${drafts.map((d) => d.label).join(', ')}. ${plural(n, 'rule')}.`);
      }
      toList();
    } catch (e) {
      setAlert(`The rule could not be saved: ${e instanceof Error ? e.message : String(e)}`);
      setTimeout(() => bodyRef.current?.querySelector<HTMLElement>('[data-alert]')?.focus(), 0);
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async (): Promise<void> => {
    if (!engine || !victim) return;
    const name = labelOf(victim, labels);
    setBusy(true);
    try {
      await deleteRule(engine, victim.name);
      const n = rulesFor(useRules.getState().rules, world).length;
      announce(`Rule deleted: ${name}. ${plural(n, 'rule')} left.`);
    } catch (e) {
      announce(`The rule could not be deleted: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
      setVictim(null);
      toList();
    }
  };

  const toggle = async (r: A11yRuleInfo, on: boolean): Promise<void> => {
    if (!engine) return;
    await setRuleEnabled(engine, r, on);
    announce(`${labelOf(r, labels)} is ${on ? 'on' : 'off'}.`);
  };

  const togglePaused = async (p: boolean): Promise<void> => {
    useRules.getState().setPaused(p);
    if (engine) await applyPaused(engine, p).catch(() => undefined);
    announce(p ? 'All announcement rules are off.' : 'Announcement rules are on.');
  };

  // keys: Escape asks before throwing a form away; Enter on a radio goes on (a radio does not submit by itself everywhere)
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Enter' && view === 'pick' && (e.target as HTMLElement).tagName === 'INPUT') {
      e.preventDefault();
      next();
    }
  };

  const title = 'Announcement rules';
  const subtitle: Record<View, string> = {
    list: `${plural(mine.length, 'rule')}`,
    pick: 'Step 1 of 3: What should be announced?',
    details: 'Step 2 of 3: Details',
    test: editing?.testOnly ? `Test: ${labelOf(findRule(allRules, editing.name), labels)}` : 'Step 3 of 3: Test and save',
    delete: victim ? `Delete rule: ${labelOf(victim, labels)}?` : 'Delete rule?',
    discard: 'Discard this rule?',
  };

  // plain functions, not components: a component made here would be a new type each render and lose the focus
  const heading = (text: string): ReactNode => (
    <h3 tabIndex={-1} data-heading data-autofocus className="rules-heading">
      {text}
    </h3>
  );
  const alertBox = (): ReactNode =>
    alert ? (
      <div role="alert" tabIndex={-1} data-alert className="rules-alert">
        {alert}
      </div>
    ) : null;

  let body: ReactNode;
  if (view === 'list') {
    body = (
      <>
        {heading(`Announcement rules, ${plural(mine.length, 'rule')}`)}
        <div className="rules-row">
          <button type="button" className="primary" onClick={startNew}>
            Add rule
          </button>
          <label className="rules-switch">
            <input type="checkbox" checked={paused} onChange={(e) => void togglePaused(e.target.checked)} /> Disable all announcement rules
          </label>
        </div>
        {mine.length === 0 ? (
          <p>There are no rules yet. Add rule starts from a template.</p>
        ) : (
          <ul className="rules-list" aria-label="Announcement rules">
            {mine.map((r) => {
              const d = draftOf(r);
              const name = labelOf(r, labels);
              return (
                <li key={r.name}>
                  <p className="rules-name">
                    <strong>{name}</strong>
                    {!r.enabled && ' (off)'}
                  </p>
                  <p className="hint">
                    {triggerSummary(d)}. {actionSummary(d)}. {r.world ? 'This world.' : 'All worlds.'}
                  </p>
                  <div className="rules-row">
                    <label className="rules-switch">
                      <input type="checkbox" checked={r.enabled} aria-label={`Enabled: ${name}`} onChange={(e) => void toggle(r, e.target.checked)} /> Enabled
                    </label>
                    <button type="button" aria-label={`Edit rule: ${name}`} onClick={() => startEdit(r)}>
                      Edit
                    </button>
                    <button type="button" aria-label={`Test rule: ${name}`} onClick={() => startEdit(r, true)}>
                      Test
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete rule: ${name}`}
                      onClick={() => {
                        setVictim(r);
                        setView('delete');
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="hint">Rules are TinyFugue triggers named a11y_1, a11y_2 and so on. They are in /list and stay with the world&apos;s scripts.</p>
      </>
    );
  } else if (view === 'pick') {
    body = (
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          next();
        }}
      >
        {heading('Step 1 of 3: What should be announced?')}
        <fieldset className="rules-fieldset">
          <legend>Choose a template</legend>
          {TEMPLATES.map((t, i) => (
            <div key={t.id} className="rules-option">
              <label>
                <input
                  type="radio"
                  name="template"
                  value={t.id}
                  checked={tplId === t.id}
                  data-first={i === 0 ? true : undefined}
                  aria-describedby={`${descId}-${t.id}`}
                  onChange={() => pickTemplate(t.id)}
                />{' '}
                {t.label}
              </label>
              <span className="hint" id={`${descId}-${t.id}`}>
                {t.description}
              </span>
            </div>
          ))}
        </fieldset>
        <p className="hint">The wording of lines differs between games, so a template may need adjusting. Step 3 shows the pattern and tests it.</p>
        <div className="rules-row">
          <button type="submit" className="primary">
            Next
          </button>
          <button type="button" onClick={cancelStep}>
            Cancel
          </button>
        </div>
      </form>
    );
  } else if (view === 'details') {
    const fields = editing
      ? editing.base.hook
        ? [{ id: 'say', label: 'What to say', kind: 'text' as const, hint: 'Leave it empty to only play a sound.', default: '' }]
        : [
            { id: 'pattern', label: 'Text to look for', kind: 'text' as const, hint: 'Matched as described under Advanced, a regular expression to begin with.', default: '' },
            { id: 'say', label: 'What to say', kind: 'text' as const, hint: '{0} is the whole line, {1} and {2} are parts of it.', default: '' },
          ]
      : (tpl?.fields ?? []);
    body = (
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          next();
        }}
        noValidate
      >
        {heading(editing ? `Edit rule: ${labelOf(findRule(allRules, editing.name), labels)}` : 'Step 2 of 3: Details')}
        {alertBox()}
        {errors.length > 0 && (
          <ul className="rules-errors">
            {errors.map((x) => (
              <li key={x.id}>{x.text}</li>
            ))}
          </ul>
        )}
        <fieldset className="rules-fieldset">
          <legend>{editing ? 'Details' : `Step 2 of 3: Details for ${tpl?.label ?? ''}`}</legend>
          {fields.map((f, i) => {
            const err = errors.find((x) => x.id === f.id)?.text ?? '';
            const hintId = `${descId}-h-${f.id}`;
            const errId = `${descId}-e-${f.id}`;
            const common = { 'data-field': f.id, 'data-first': i === 0 ? true : undefined, 'aria-invalid': err ? true : undefined, 'aria-describedby': `${hintId} ${errId}` };
            return (
              <div className="rules-field" key={f.id}>
                {f.kind === 'checkbox' ? (
                  <label>
                    <input type="checkbox" {...common} checked={values[f.id] === true} onChange={(e) => setValue(f.id, e.target.checked)} /> {f.label}
                  </label>
                ) : f.kind === 'select' ? (
                  <>
                    <label htmlFor={`${descId}-f-${f.id}`}>{f.label}</label>
                    <select id={`${descId}-f-${f.id}`} {...common} value={String(values[f.id] ?? '')} onChange={(e) => setValue(f.id, e.target.value)}>
                      {f.options?.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </>
                ) : (
                  <>
                    <label htmlFor={`${descId}-f-${f.id}`}>{f.label}</label>
                    <input id={`${descId}-f-${f.id}`} type="text" autoComplete="off" {...common} value={String(values[f.id] ?? '')} onChange={(e) => setValue(f.id, e.target.value)} />
                  </>
                )}
                <span className="hint" id={hintId}>
                  {f.hint ?? ''}
                </span>
                <span className="rules-error" id={errId}>
                  {err}
                </span>
              </div>
            );
          })}
        </fieldset>
        <AdvancedBox adv={adv} setA={setA} custom={editing !== null || tpl?.id === 'custom'} hook={drafts[0]?.hook !== undefined} errors={errors} descId={descId} world={world} />
        <div className="rules-row">
          <button type="submit" className="primary">
            Next
          </button>
          {!editing && (
            <button type="button" onClick={() => setView('pick')}>
              Back
            </button>
          )}
          <button type="button" onClick={cancelStep}>
            Cancel
          </button>
        </div>
      </form>
    );
  } else if (view === 'test') {
    body = (
      <TestStep
        key={editing?.name ?? tplId}
        drafts={drafts}
        sample={sample}
        setSample={setSample}
        world={world}
        editing={editing}
        existing={allRules}
        alert={alertBox()}
        busy={busy}
        onSave={() => void save()}
        onBack={() => (editing?.testOnly ? toList() : setView('details'))}
        onCancel={() => (editing?.testOnly ? toList() : cancelStep())}
        heading={heading(subtitle.test)}
        descId={descId}
      />
    );
  } else if (view === 'delete') {
    body = (
      <div role="alertdialog" aria-labelledby={`${descId}-dt`} aria-describedby={`${descId}-dd`}>
        <h3 id={`${descId}-dt`} tabIndex={-1} data-heading className="rules-heading">
          {subtitle.delete}
        </h3>
        <p id={`${descId}-dd`}>The rule stops announcing and is removed from the world&apos;s triggers. This cannot be undone.</p>
        <div className="rules-row">
          <button type="button" data-autofocus data-first onClick={() => (setVictim(null), setView('list'))}>
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={() => void confirmDelete()}>
            Delete rule
          </button>
        </div>
      </div>
    );
  } else {
    body = (
      <div role="alertdialog" aria-labelledby={`${descId}-xt`} aria-describedby={`${descId}-xd`}>
        <h3 id={`${descId}-xt`} tabIndex={-1} data-heading className="rules-heading">
          Discard this rule?
        </h3>
        <p id={`${descId}-xd`}>What you entered has not been saved.</p>
        <div className="rules-row">
          <button type="button" data-autofocus onClick={() => setView(back)}>
            Keep editing
          </button>
          <button type="button" onClick={() => (pending === 'close' ? close() : (toList(), undefined))}>
            Discard
          </button>
        </div>
      </div>
    );
  }

  // the Close button and Escape at the end of the list
  const footer = view === 'list' ? (
    <button type="button" onClick={close}>
      Close
    </button>
  ) : undefined;

  return (
    <Dialog
      title={title}
      size="medium"
      onClose={view === 'discard' ? () => setView(back) : requestClose}
      describedBy={descId + '-d'}
      footer={footer}
    >
      <span id={descId + '-d'} className="sr-only">
        Choose what the client says, plays or mutes for lines and events.
      </span>
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- key handling for the steps inside the dialog (focus stays on its controls); one comment added by the accessibility pass */}
      <div ref={bodyRef} onKeyDown={onKeyDown} className="a11y-rules">
        {body}
      </div>
    </Dialog>
  );
}

function findRule(rules: readonly A11yRuleInfo[], name: string): A11yRuleInfo {
  return rules.find((r) => r.name === name) ?? { name, pattern: '', style: '', hook: false, body: '', world: '', enabled: true, priority: 1 };
}

/** What the list calls a rule: the name it was given in the builder, else what it says. */
export function labelOf(r: A11yRuleInfo, labels: Record<string, string>): string {
  if (labels[r.name]) return labels[r.name];
  const d = draftOf(r);
  const nm = parseName(r.name);
  return d.say ? `Say ${d.say}` : nm ? `Rule ${nm.n}` : r.name;
}

function AdvancedBox({
  adv,
  setA,
  custom,
  hook,
  errors,
  descId,
  world,
}: {
  adv: Adv;
  setA(p: Partial<Adv>): void;
  custom: boolean;
  hook: boolean;
  errors: { id: string; text: string }[];
  descId: string;
  world: string;
}) {
  const id = `${descId}-adv`;
  const catErr = errors.find((e) => e.id === 'category')?.text ?? '';
  return (
    <div className="rules-advanced">
      <button type="button" aria-expanded={adv.open} aria-controls={id} onClick={() => setA({ open: !adv.open })}>
        Advanced
      </button>
      <div id={id} hidden={!adv.open}>
        <fieldset className="rules-fieldset">
          <legend>Advanced options</legend>
          {custom && !hook && (
            <div className="rules-field">
              <label htmlFor={`${id}-match`}>A line is matched when it</label>
              <select id={`${id}-match`} value={adv.match} onChange={(e) => setA({ match: e.target.value as MatchKind })}>
                {MATCH_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {MATCH_LABEL[k]}
                  </option>
                ))}
              </select>
            </div>
          )}
          {!hook && (
            <div className="rules-field">
              <label>
                <input type="checkbox" checked={adv.caseless} onChange={(e) => setA({ caseless: e.target.checked })} /> Ignore upper and lower case
              </label>
            </div>
          )}
          <div className="rules-field">
            <label htmlFor={`${id}-scope`}>Applies to</label>
            <select id={`${id}-scope`} value={adv.scope} onChange={(e) => setA({ scope: e.target.value as 'world' | 'all' })}>
              <option value="world">This world{world ? '' : ' (no world is in front: every world)'}</option>
              <option value="all">All worlds</option>
            </select>
          </div>
          <div className="rules-field">
            <label htmlFor={`${id}-prio`}>Priority</label>
            <select id={`${id}-prio`} value={adv.priority} onChange={(e) => setA({ priority: e.target.value as Adv['priority'] })}>
              <option value="template">As the template says</option>
              <option value="normal">Normal: spoken with the other new text</option>
              <option value="important">Important: spoken at once</option>
            </select>
          </div>
          <div className="rules-field">
            <label>
              <input type="checkbox" checked={adv.sound} onChange={(e) => setA({ sound: e.target.checked })} /> Also play a sound
            </label>
          </div>
          <div className="rules-field">
            <label>
              <input type="checkbox" checked={adv.mute} onChange={(e) => setA({ mute: e.target.checked })} /> Do not speak the line itself (it stays on screen)
            </label>
          </div>
          <div className="rules-field">
            <label htmlFor={`${id}-cat`}>Category</label>
            <select
              id={`${id}-cat`}
              data-field="category"
              aria-invalid={catErr ? true : undefined}
              aria-describedby={`${id}-cat-e`}
              value={adv.category}
              onChange={(e) => setA({ category: e.target.value })}
            >
              <option value="*">As the template says</option>
              {CATEGORIES.map((c) => (
                <option key={c || 'none'} value={c}>
                  {c || 'None'}
                </option>
              ))}
            </select>
            <span className="rules-error" id={`${id}-cat-e`}>
              {catErr}
            </span>
          </div>
        </fieldset>
      </div>
    </div>
  );
}

function TestStep({
  drafts,
  sample,
  setSample,
  world,
  editing,
  existing,
  alert,
  busy,
  onSave,
  onBack,
  onCancel,
  heading,
  descId,
}: {
  drafts: RuleDraft[];
  sample: string;
  setSample(s: string): void;
  world: string;
  editing: { name: string; testOnly?: boolean } | null;
  existing: readonly A11yRuleInfo[];
  alert: ReactNode;
  busy: boolean;
  onSave(): void;
  onBack(): void;
  onCancel(): void;
  heading: ReactNode;
  descId: string;
}) {
  const result = useMemo(() => {
    const lines = drafts.map((d) => {
      const t = d.hook || sample.trim() !== '' ? testRule(d, sample).text : 'Type a sample line to test it.';
      return drafts.length > 1 ? `${d.label}: ${t}` : t;
    });
    return lines.join(' ');
  }, [drafts, sample]);
  const shown = useDebounced(result, 400);
  const first = nextNumber(existing);
  const defs = drafts.map((d, i) => defOf(d, editing ? editing.name : nameFor(first + i, d.hook), world)).join('\n');
  const [copied, setCopied] = useState(false);
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(defs);
      setCopied(true);
      announce('Copied the TinyFugue text.');
    } catch {
      announce('Copying is not available here. The text is in the box: select it and copy.');
    }
  };
  return (
    <div>
      {heading}
      {alert}
      <p>
        {editing?.testOnly ? 'Try a sample line to see what this rule would do.' : 'Check what the rule would do, then save it.'} The wording of lines differs between games: if the result is not what you expect,
        go back and adjust it.
      </p>
      <div className="rules-row">
        {!editing?.testOnly && (
          <button type="button" className="primary" disabled={busy} onClick={onSave}>
            Save rule
          </button>
        )}
        <button type="button" onClick={onBack}>
          {editing?.testOnly ? 'Back to the list' : 'Back'}
        </button>
        {!editing?.testOnly && (
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
      <div className="rules-field">
        <label htmlFor={`${descId}-sample`}>Test with a sample line</label>
        <input id={`${descId}-sample`} type="text" autoComplete="off" aria-describedby={`${descId}-sample-h`} value={sample} onChange={(e) => setSample(e.target.value)} />
        <span className="hint" id={`${descId}-sample-h`}>
          Type a line as the game would send it. The result is below.
        </span>
      </div>
      <p role="status" className="rules-result" data-testid="rules-result">
        {shown}
      </p>
      <button type="button" onClick={() => announce(result)}>
        Speak preview
      </button>
      <div className="rules-field">
        <label htmlFor={`${descId}-tf`}>TinyFugue text for {drafts.length === 1 ? 'this rule' : 'these rules'} (read only)</label>
        <textarea id={`${descId}-tf`} readOnly rows={Math.min(8, drafts.length * 2 + 1)} value={defs} aria-describedby={`${descId}-tf-h`} />
        <span className="hint" id={`${descId}-tf-h`}>
          This is what is stored as {drafts.length === 1 ? 'a trigger' : 'triggers'} in the world. You can copy it, learn from it, or change it with /def.
        </span>
        <button type="button" onClick={() => void copy()}>
          {copied ? 'Copied' : 'Copy TinyFugue text'}
        </button>
      </div>
    </div>
  );
}
