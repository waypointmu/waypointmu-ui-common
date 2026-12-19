// The editor's status bar segments (cursor, language, encoding, line ends) and the first-use hint strip.
// The cursor is followed here, not in the panel, so that moving it does not draw the whole panel again.
import { useEffect, useState, type ReactNode } from 'react';
import { IconClose } from './icons';

export interface CursorFeed {
  (cb: (c: { path: string; line: number; col: number }) => void): () => void;
}

function Caret({ feed, path, initial }: { feed: CursorFeed; path: string; initial?: { line: number; col: number } }) {
  const [at, setAt] = useState(initial ?? { line: 1, col: 1 });
  useEffect(() => {
    setAt(initial ?? { line: 1, col: 1 });
    return feed((c) => c.path === path && setAt({ line: c.line, col: c.col }));
  }, [feed, path]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span className="wpa-seg" title="Line and column of the cursor">Ln {at.line}, Col {at.col}</span>;
}

export interface EditorStatusProps {
  feed: CursorFeed;
  /** where the cursor was, when the file comes back */
  initial?: { line: number; col: number };
  path: string;
  /** the language's name ("MUSH code"); null: not a text file */
  language: string | null;
  onLanguage?(el: HTMLElement): void;
  eol: '\n' | '\r\n';
  readOnly?: boolean;
  unsaved?: boolean;
  /** what a project adds, e.g. the defines indicator */
  extra?: ReactNode;
}

export function EditorStatus({ feed, initial, path, language, onLanguage, eol, readOnly, unsaved, extra }: EditorStatusProps) {
  return (
    <>
      {language !== null && <Caret feed={feed} path={path} initial={initial} />}
      {language !== null && (
        <button type="button" className="wpa-sbtn" aria-label={`Language: ${language}`} title="The language was found from the file's name and start. Click to change it." aria-haspopup="menu" onClick={(e) => onLanguage?.(e.currentTarget)}>
          {language}
        </button>
      )}
      {language !== null && <span className="wpa-seg wpa-hide-narrow">UTF-8</span>}
      {language !== null && <span className="wpa-seg wpa-hide-narrow" title="How lines end in this file">{eol === '\r\n' ? 'CRLF' : 'LF'}</span>}
      {readOnly && <span className="wpa-seg">Read only</span>}
      {unsaved && <span className="wpa-seg">Unsaved changes</span>}
      {extra}
    </>
  );
}

/** A one-line strip with what to do next; dismissing it is remembered. */
export function Hint({ id, children, action, onDismiss }: { id: string; children: ReactNode; action?: { label: string; run(): void }; onDismiss(): void }) {
  return (
    <div className="wpf-hint" role="note" data-hint={id}>
      <span className="wpf-hint-text">{children}</span>
      {action && (
        <button type="button" className="wpf-hint-act" onClick={action.run}>
          {action.label}
        </button>
      )}
      <button type="button" className="wpf-hint-x" aria-label="Dismiss this tip" title="Dismiss" onClick={onDismiss}>
        <IconClose size={14} />
      </button>
    </div>
  );
}
