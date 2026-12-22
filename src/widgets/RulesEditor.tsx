// The suggestion rules of one widget: a plain-words summary, two expression builders ("Suggest
// when" and "Never suggest when": groups of conditions joined by AND / OR, with NOT), and a test
// panel that shows whether the rules would suggest the widget for a world or for facts typed in.
import { useId, useMemo, useState } from 'react';
import type { WidgetChoice } from '../api/types';
import { ExprBuilder } from '../components/expr/ExprBuilder';
import { treeProblem } from '../components/expr/tree';
import type { ExprNode } from '../components/expr/types';
import { verdictFor, widgetKinds, widgetRecipes, widgetSummary, type WidgetFacts, type WorldFact } from './ruleKinds';

export const rulesProblem = (when: ExprNode | null, never: ExprNode | null, choices: WidgetChoice[], worlds: WorldFact[]): string => {
  const kinds = widgetKinds(choices, worlds);
  return treeProblem(when, kinds) || treeProblem(never, kinds);
};

interface Props {
  /** the widget's name, for the sentences */
  name: string;
  when: ExprNode | null;
  never: ExprNode | null;
  choices: WidgetChoice[];
  /** the player's saved worlds (World Manager) */
  worlds: WorldFact[];
  onWhen(n: ExprNode | null): void;
  onNever(n: ExprNode | null): void;
}

export function RulesEditor({ name, when, never, choices, worlds, onWhen, onNever }: Props) {
  const uid = useId();
  const kinds = useMemo(() => widgetKinds(choices, worlds), [choices, worlds]);
  const [testing, setTesting] = useState(false);
  const [pick, setPick] = useState('');
  const [kind, setKind] = useState('');
  const [tf, setTf] = useState('');
  const [oob, setOob] = useState('');
  const [line, setLine] = useState('');
  const w = worlds.find((x) => x.id === pick);
  const facts: WidgetFacts = {
    worldId: w?.id,
    kind: w ? (w.gameType && w.gameType !== 'auto' ? w.gameType : '') : kind,
    tfType: (w ? w.type : tf)?.toLowerCase() ?? '',
    oob: oob.split(/[,\s]+/).filter(Boolean),
    lines: line.split('\n').filter(Boolean),
  };
  const verdict = testing ? verdictFor(when, never, kinds, facts) : null;
  return (
    <div className="uw-rules">
      <p className="uw-summary" aria-label="Summary of the rules">
        {widgetSummary(when, never, kinds)}
      </p>
      <ExprBuilder<WidgetFacts> label="Suggest when" subject={`Suggest ${name || 'this widget'} when`} value={when} onChange={onWhen} kinds={kinds} recipes={widgetRecipes} marks={verdict?.whenMarks} emptyNote="Never suggested: add a condition." />
      <ExprBuilder<WidgetFacts>
        label="Never suggest when"
        subject={`Never suggest ${name || 'this widget'} when`}
        value={never}
        onChange={onNever}
        kinds={kinds}
        recipes={widgetRecipes.filter((r) => r.id === 'rp' || r.id === 'combat')}
        marks={verdict?.neverMarks}
        emptyNote="No exceptions."
      />
      <div className="uw-test">
        <button type="button" aria-expanded={testing} onClick={() => setTesting(!testing)}>
          {testing ? 'Hide the test' : 'Test these rules'}
        </button>
        {testing && (
          <div className="uw-test-body" role="group" aria-label="Test">
            <div className="uw-row">
              <label htmlFor={`${uid}-world`}>Test with</label>
              <select id={`${uid}-world`} value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">Facts I type in</option>
                {worlds.map((x) => (
                  <option key={x.id} value={x.id}>
                    World: {x.name}
                  </option>
                ))}
              </select>
            </div>
            {!w && (
              <>
                <div className="uw-row">
                  <label htmlFor={`${uid}-kind`}>Game type</label>
                  <select id={`${uid}-kind`} value={kind} onChange={(e) => setKind(e.target.value)}>
                    <option value="">Not known yet</option>
                    {choices
                      .filter((c) => c.group === 'kind')
                      .map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                  </select>
                  <label htmlFor={`${uid}-tf`}>TinyFugue world type</label>
                  <input id={`${uid}-tf`} type="text" value={tf} placeholder="tiny.mush" onChange={(e) => setTf(e.target.value)} />
                </div>
                <div className="uw-row">
                  <label htmlFor={`${uid}-oob`}>Messages the game sent</label>
                  <input id={`${uid}-oob`} type="text" value={oob} placeholder="Room.Info, Char.Vitals" onChange={(e) => setOob(e.target.value)} />
                </div>
              </>
            )}
            <div className="uw-row">
              <label htmlFor={`${uid}-line`}>Sample lines of text</label>
              <textarea id={`${uid}-line`} rows={2} value={line} onChange={(e) => setLine(e.target.value)} />
            </div>
            {verdict && (
              <p className="uw-verdict" role="status" aria-label="Test result">
                {verdict.text}
              </p>
            )}
          </div>
        )}
      </div>
      <p className="uw-note">
        The widget is suggested when the "suggest when" rule holds and the "never suggest when" rule does not. The exception is a world you chose yourself in "suggest when": that wins over "never". A suggestion only offers the widget: it is never switched on or installed for you.
        Join conditions with AND or OR (click the word to switch), group them to nest, and use NOT to turn a condition around.
      </p>
    </div>
  );
}
