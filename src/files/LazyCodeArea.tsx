// CodeMirror-free entry to the editor: it is only fetched when the first file is opened.
import { lazy, Suspense } from 'react';
import type { CodeAreaProps } from './CodeArea';

const Inner = lazy(() => import('./CodeArea'));

export function LazyCodeArea(props: CodeAreaProps) {
  return (
    <Suspense
      fallback={
        <p className="wpf-note" role="status">
          Loading editor...
        </p>
      }
    >
      <Inner {...props} />
    </Suspense>
  );
}
