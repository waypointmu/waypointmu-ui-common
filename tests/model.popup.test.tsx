import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NodeView } from '../packages/model-view/src';

const label = (props: Record<string, unknown>) =>
  render(<NodeView node={{ id: 'n', widget: 'label', props: { text: 'x', ...props } }} tree="t" window="w" session="s" activate={() => undefined} />).container.firstElementChild!;

describe('bare popup marks', () => {
  it('reads them from a class or the -wpmu-popup style property', () => {
    expect(label({ class: 'mine wm-drag' }).classList.contains('wm-drag')).toBe(true);
    expect(label({ style: { css: { '-wpmu-popup': 'close' } } }).classList.contains('wm-close')).toBe(true);
    expect(label({ style: { css: { '-wpmu-popup': 'drag fit' } } }).className).toContain('wm-drag wm-fit');
    expect(label({ class: 'mine' }).className).not.toContain('wm-');
  });
});
