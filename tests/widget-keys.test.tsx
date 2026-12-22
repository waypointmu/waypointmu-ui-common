// Keyboard for a widget's tab strip: Ctrl+number, Alt+arrows, "/" for More, arrows along the strip.
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { widgetKeys } from '../src/widgets/widgetKeys';

function strip(clicks: string[]) {
  const btn = (id: string, pressed: boolean) => (
    <button data-node={id} className="mw-r-tab mw-w-button" aria-pressed={pressed} onClick={() => clicks.push(id)}>
      {id}
    </button>
  );
  return render(
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- the keys bubble from the controls
    <div className="mw-root" onKeyDown={widgetKeys}>
      <div className="mw-r-widget">
        <div className="mw-r-tabs">
          {btn('tab:*', false)}
          {btn('tab:tell', true)}
          {btn('tab:Space', false)}
          {btn('more', false)}
        </div>
        <input data-testid="say" />
      </div>
    </div>,
  );
}

describe('the tab strip keys', () => {
  it('Ctrl+2 presses the second tab and not More', () => {
    const clicks: string[] = [];
    const { getByText } = strip(clicks);
    fireEvent.keyDown(getByText('tab:tell'), { key: '2', ctrlKey: true });
    fireEvent.keyDown(getByText('tab:tell'), { key: '4', ctrlKey: true });
    expect(clicks).toEqual(['tab:tell']);
  });
  it('Alt+Right goes to the next tab and wraps', () => {
    const clicks: string[] = [];
    const { getByText } = strip(clicks);
    fireEvent.keyDown(getByText('tab:tell'), { key: 'ArrowRight', altKey: true });
    expect(clicks).toEqual(['tab:Space']);
  });
  it('"/" opens More unless the player is typing', () => {
    const clicks: string[] = [];
    const { getByText, getByTestId } = strip(clicks);
    fireEvent.keyDown(getByTestId('say'), { key: '/' });
    expect(clicks).toEqual([]);
    fireEvent.keyDown(getByText('tab:tell'), { key: '/' });
    expect(clicks).toEqual(['more']);
  });
  it('arrows move focus along the strip', () => {
    const { getByText } = strip([]);
    const a = getByText('tab:tell');
    a.focus();
    fireEvent.keyDown(a, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(getByText('tab:Space'));
  });
  it('Ctrl+R presses Reply, Up/Down in To walk the people, Esc closes the picker', () => {
    const clicks: string[] = [];
    const b = (id: string, pressed = false) => (
      <button data-node={id} className="mw-r-tab mw-w-button" aria-pressed={pressed} onClick={() => clicks.push(id)}>
        {id}
      </button>
    );
    const { getByText, getByTestId } = render(
      // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- the keys bubble from the controls
      <div className="mw-root" onKeyDown={widgetKeys}>
        <div className="mw-r-widget">
          <div className="mw-r-tabs">
            {b('thr:a', true)}
            {b('thr:b')}
            {b('more', true)}
          </div>
          <span data-node="chat:toin">
            <input data-testid="to" />
          </span>
          <button data-node="chat:reply" onClick={() => clicks.push('reply')}>
            r
          </button>
        </div>
      </div>,
    );
    fireEvent.keyDown(getByText('thr:a'), { key: 'r', ctrlKey: true });
    fireEvent.keyDown(getByTestId('to'), { key: 'ArrowDown' });
    fireEvent.keyDown(getByTestId('to'), { key: 'Escape' });
    expect(clicks).toEqual(['reply', 'thr:b', 'more']);
  });
});
