// The suggestion rules of one widget: a list (any rule that matches suggests the widget), Add rule,
// and the list of games it is not suggested in. Plain words, labelled controls, nothing by colour alone.
import { useId, useState } from 'react';
import type { WidgetChoice, WidgetRule } from '../api/types';
import { ruleText } from './userWidgets';

export const MAX_RULES = 16;
export const MAX_PATTERN = 200;

type Kind = WidgetRule['kind'];
const KINDS: readonly (readonly [Kind, string])[] = [
  ['oob', 'The game sends a message'],
  ['game', 'The game is of a type'],
  ['world', 'This exact world'],
  ['text', "The game's text contains"],
];

/** The problem with a rule the player is adding, '' when there is none. */
export function ruleProblem(r: WidgetRule): string {
  const v = r.value.trim();
  if (!v) return r.kind === 'world' ? 'Choose a world.' : 'Fill in the value.';
  if (r.kind === 'oob' && /\s/.test(v)) return 'A message name has no spaces (like Room.Info).';
  if (r.kind === 'game' && !/^[a-z0-9][a-z0-9._-]{0,31}$/i.test(v)) return 'Choose a game type from the list, or type a TinyFugue world type like tiny.mush.';
  if (r.kind === 'text') {
    if (v.length > MAX_PATTERN) return `Up to ${MAX_PATTERN} characters.`;
    if (r.regex) {
      try {
        new RegExp(v);
      } catch {
        return 'That is not a valid pattern.';
      }
    }
  }
  return '';
}

interface Props {
  rules: WidgetRule[];
  notIn: string[];
  choices: WidgetChoice[];
  /** saved worlds by id, for the picker */
  worlds: { id: string; name: string }[];
  onRules(rules: WidgetRule[]): void;
  onNotIn(notIn: string[]): void;
}

export function RulesEditor({ rules, notIn, choices, worlds, onRules, onNotIn }: Props) {
  const uid = useId();
  const [kind, setKind] = useState<Kind>('oob');
  const [value, setValue] = useState('');
  const [regex, setRegex] = useState(false);
  const [problem, setProblem] = useState('');
  const [hold, setHold] = useState('');
  const names = Object.fromEntries(worlds.map((w) => [w.id, w.name]));
  const add = (): void => {
    const r: WidgetRule = { kind, value: value.trim(), ...(kind === 'text' && regex ? { regex: true } : {}), ...(kind === 'world' ? { label: names[value] } : {}) };
    const p = ruleProblem(r) || (rules.length >= MAX_RULES ? `A widget has up to ${MAX_RULES} rules.` : '');
    if (p) return setProblem(p);
    if (r.kind === 'game') r.value = r.value.toLowerCase();
    if (!rules.some((x) => x.kind === r.kind && x.value === r.value && !!x.regex === !!r.regex)) onRules([...rules, r]);
    setValue('');
    setProblem('');
  };
  const addHold = (): void => {
    const v = hold.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{0,31}$/.test(v)) return setProblem('Choose a game type from the list, or type a TinyFugue world type.');
    if (!notIn.includes(v)) onNotIn([...notIn, v]);
    setHold('');
    setProblem('');
  };
  const label = (v: string): string => choices.find((c) => c.value === v)?.label.replace(/ \(every game of the family\)/, ' games') ?? v;
  const game = choices.filter((c) => c.group !== 'tf');
  const tf = choices.filter((c) => c.group === 'tf');
  const list = (id: string) => (
    <datalist id={id}>
      {game.map((c) => (
        <option key={c.value} value={c.value} label={c.label} />
      ))}
      {tf.map((c) => (
        <option key={c.value} value={c.value} label={c.label} />
      ))}
    </datalist>
  );
  return (
    <div className="uw-rules">
      <ul className="uw-rule-list" aria-label="Suggestion rules">
        {rules.length === 0 && <li className="uw-note">No rules: this widget is never suggested.</li>}
        {rules.map((r, i) => (
          <li key={`${r.kind}:${r.value}:${i}`}>
            <span>{ruleText(r, names, choices)}</span>
            <button type="button" aria-label={`Remove rule: ${ruleText(r, names, choices)}`} onClick={() => onRules(rules.filter((_, j) => j !== i))}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <div className="uw-row" role="group" aria-label="Add rule">
        <label htmlFor={`${uid}-kind`} className="uw-label">
          New rule
        </label>
        <select
          id={`${uid}-kind`}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as Kind);
            setValue('');
            setProblem('');
          }}
        >
          {KINDS.map(([k, t]) => (
            <option key={k} value={k}>
              {t}
            </option>
          ))}
        </select>
        {kind === 'world' ? (
          <select aria-label="World" value={value} onChange={(e) => setValue(e.target.value)}>
            <option value="">Choose a world</option>
            {worlds.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        ) : (
          <input
            type="text"
            aria-label={kind === 'oob' ? 'Message name' : kind === 'game' ? 'Game type' : 'Text'}
            value={value}
            placeholder={kind === 'oob' ? 'Room.Info' : kind === 'game' ? 'cobramush, diku, tiny.mush' : 'You are hungry'}
            list={kind === 'game' ? `${uid}-types` : undefined}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
          />
        )}
        {kind === 'text' && (
          <label className="uw-check">
            <input type="checkbox" checked={regex} onChange={(e) => setRegex(e.target.checked)} /> Pattern (regular expression)
          </label>
        )}
        <button type="button" onClick={add}>
          Add rule
        </button>
      </div>
      {list(`${uid}-types`)}
      <div className="uw-field">
        <label htmlFor={`${uid}-hold`}>Do not suggest in</label>
        <ul className="uw-rule-list" aria-label="Do not suggest in">
          {notIn.length === 0 && <li className="uw-note">Nowhere: any game that matches a rule is offered it.</li>}
          {notIn.map((n) => (
            <li key={n}>
              <span>{label(n)}</span>
              <button type="button" aria-label={`Remove ${label(n)} from the do-not-suggest list`} onClick={() => onNotIn(notIn.filter((x) => x !== n))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
        <div className="uw-row">
          <input
            id={`${uid}-hold`}
            type="text"
            value={hold}
            placeholder="mush, circlemud, tiny.mud"
            list={`${uid}-types`}
            onChange={(e) => setHold(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addHold();
              }
            }}
          />
          <button type="button" onClick={addHold}>
            Add
          </button>
        </div>
      </div>
      {problem && (
        <p className="uw-note" role="alert">
          {problem}
        </p>
      )}
      <p className="uw-note">
        Any one rule that matches suggests the widget; a suggestion only offers it, nothing is switched on or installed for you. A game that is in the do-not-suggest list is not offered it, unless a rule names the game more
        specifically. From most to least specific: an exact world, then a game type (cobramush), then a family (mush) or a TinyFugue world type (tiny.mush). A message or text rule names no game, so the list holds those back.
      </p>
    </div>
  );
}
