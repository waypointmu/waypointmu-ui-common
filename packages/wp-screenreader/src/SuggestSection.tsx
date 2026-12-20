/*
 * Suggested filters: noise found in the recent output of each world, offered as filters. A plain list; each item has its sample
 * line, how often, what the filter would do, a test result, and Accept / Dismiss. Hidden when there is nothing to offer. Accept
 * makes an ordinary filter of your own (My filters); Dismiss remembers a hash, never the text. Nothing applies by itself.
 */
import { useEffect, useRef } from 'react';
import type { Suggestion } from '@common/a11y/filter/suggest';
import { say as words } from './strings';
import { allSuggestions, useSuggestions } from './deps';

const label = (s: Suggestion): string => `${s.world ? `${s.world}: ` : ''}${s.draft.name}`;

export function SuggestSection({ say, afterLast }: { say(t: string): void; afterLast(): void }) {
  const by = useSuggestions((s) => s.bySession);
  const list = allSuggestions(by);
  const box = useRef<HTMLUListElement>(null);
  const move = (i: number): void => {
    requestAnimationFrame(() => {
      const next = box.current?.querySelectorAll<HTMLButtonElement>('button[data-accept]')[Math.max(0, i)];
      if (next) next.focus();
      else afterLast();
    });
  };
  return (
    <>
      {words('sg.intro') !== '' && <p className="hint">{words('sg.intro')}</p>}
      <ul ref={box} className="plain am-suggest" aria-label={words('sg.list')}>
        {list.map((s, i) => (
          <li key={`${s.world}-${s.id}`}>
            <p>
              <strong>{label(s)}</strong>
            </p>
            <p>{words('sg.sample', { text: s.sample })}</p>
            <p>{words('sg.often', { often: s.often })}</p>
            <p>{words('sg.does', { does: s.does })}</p>
            <p>{words('sg.test', { m: s.test.matched, n: s.test.of })}</p>
            <button
              type="button"
              data-accept=""
              onClick={() => {
                const bad = useSuggestions.getState().accept(s);
                if (bad.length > 0) return say(words('sg.bad', { why: bad[0] }));
                say(words('sg.accepted', { name: s.draft.name }));
                move(i);
              }}
            >
              {words('sg.accept', { name: label(s) })}
            </button>{' '}
            <button
              type="button"
              onClick={() => {
                useSuggestions.getState().dismiss(s);
                say(words('sg.dismissed'));
                move(i);
              }}
            >
              {words('sg.dismiss', { name: label(s) })}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The count of suggestions, for the jump list. */
export function useSuggestionCount(): number {
  return useSuggestions((s) => allSuggestions(s.bySession).length);
}

/** Look again when the manager opens (the analysis is in memory only and cheap: the last 2,000 lines of each world). */
export function useRefreshSuggestions(): void {
  useEffect(() => {
    useSuggestions.getState().refresh();
  }, []);
}
