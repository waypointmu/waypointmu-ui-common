// An input that submitted its line shows the engine's value afterwards: empty when the script took the line, the text again when it
// put it back (a refused send). The prop value stays "" when the script accepts, so the box must not keep the typed text.
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TreeView } from '../packages/model-view/src/WindowView';
import type { TreeSnapshot } from '../packages/model-view/src/types';

const tree = (value: string): TreeSnapshot =>
  ({
    id: 't',
    session: 's',
    surface: { kind: 'dock' },
    root: { id: 'root', widget: 'stack', props: {}, children: [{ id: 'say', widget: 'input', props: { role: 'say', value, placeholder: 'Say on Public' } }] },
  }) as unknown as TreeSnapshot;

describe('input submit', () => {
  it('clears the typed line when the engine value stays empty', () => {
    const sent: unknown[] = [];
    const { container } = render(<TreeView activate={(_s, a) => sent.push(a)} tree={tree('')} />);
    const input = container.querySelector('input')!;
    fireEvent.change(input, { target: { value: 'adjusting my client :)' } });
    expect(input.value).toBe('adjusting my client :)');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input.value).toBe('');
    expect(JSON.stringify(sent)).toContain('adjusting my client :)');
  });

  it('shows the text again when the script puts it back (a refused send)', () => {
    const view = render(<TreeView activate={() => {}} tree={tree('')} />);
    const input = view.container.querySelector('input')!;
    fireEvent.change(input, { target: { value: 'hello' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input.value).toBe('');
    view.rerender(<TreeView activate={() => {}} tree={tree('hello')} />);
    expect(view.container.querySelector('input')!.value).toBe('hello');
  });
});
