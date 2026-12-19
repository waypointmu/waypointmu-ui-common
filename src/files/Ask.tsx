// The files panel's own question box: confirmations and the name prompts.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

export interface Choice {
  id: string;
  label: string;
  kind?: 'primary' | 'danger';
}
export interface Question {
  title: string;
  message?: string;
  /** shows a text field holding this */
  input?: string;
  inputLabel?: string;
  /** Cancel is always there and comes first */
  choices: Choice[];
}
export interface Answer {
  id: string;
  value: string;
}

/** answer(null) means cancelled. */
export function Ask({ q, answer }: { q: Question; answer(a: Answer | null): void }) {
  const [value, setValue] = useState(q.input ?? '');
  const box = useRef<HTMLFormElement>(null);

  // a question starts on its field, or on Cancel: Enter alone never destroys anything
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('input, button')?.focus();
  }, []);

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      answer(null);
    } else if (e.key === 'Tab') {
      const items = [...(box.current?.querySelectorAll<HTMLElement>('input, button') ?? [])];
      const at = items.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      items[(at + (e.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
    }
  };

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- pointer or key handling delegated to a container whose focusable children carry the semantics; there is a keyboard route (Esc, arrows) for every action here
    <div className="wpf-ask" onKeyDown={onKeyDown}>
      <form
        ref={box}
        className="wpf-ask-card"
        role="alertdialog"
        aria-modal="true"
        aria-label={q.title}
        onSubmit={(e) => {
          e.preventDefault();
          // Enter in the text field means the first choice
          if (q.input !== undefined) answer({ id: q.choices[0].id, value });
        }}
      >
        <h3>{q.title}</h3>
        {q.message && <p>{q.message}</p>}
        {q.input !== undefined && (
          <input
            type="text"
            aria-label={q.inputLabel ?? q.title}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
        )}
        <div className="wpf-ask-actions">
          <button type="button" onClick={() => answer(null)}>
            Cancel
          </button>
          {q.choices.map((c) => (
            <button key={c.id} type="button" className={c.kind} onClick={() => answer({ id: c.id, value })}>
              {c.label}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
