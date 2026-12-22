// A messages log's rows may carry coloured runs; without usable runs the plain text is drawn.
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TreeView } from '../packages/model-view/src/WindowView';
import { ModelHostProvider } from '../packages/model-view/src/host';
import { MAX_MESSAGE_RUNS, messageRuns } from '../packages/model-view/src/widgets/parts';
import type { TreeSnapshot } from '../packages/model-view/src/types';

const tree = (rows: unknown[]): TreeSnapshot =>
  ({
    id: 't',
    session: 's',
    surface: { kind: 'dock' },
    root: {
      id: 'root',
      widget: 'stack',
      props: { role: 'widget' },
      children: [{ id: 'log', widget: 'log', props: { role: 'messages', rows } }],
    },
  }) as unknown as TreeSnapshot;

const said = (container: HTMLElement) => container.querySelector('.mw-part-said')!;

describe('messages runs', () => {
  it('draws runs as styled spans, colours through the host', () => {
    const rows = [
      {
        who: 'Bram',
        text: ' hi red',
        runs: [{ text: ' hi ', dim: true }, { text: 'red', fg: 1, bg: '#102030', bold: true, italic: true, underline: true }],
      },
    ];
    const host = {
      gameStyle: (s: { fg?: number | string; bg?: number | string; b?: boolean }) => ({
        fg: s.fg === 1 ? '#cc0000' : undefined,
        bg: typeof s.bg === 'string' ? s.bg : undefined,
        b: s.b,
      }),
    };
    const { container } = render(
      <ModelHostProvider host={host}>
        <TreeView activate={() => {}} tree={tree(rows)} />
      </ModelHostProvider>,
    );
    const spans = [...said(container).querySelectorAll('span')].filter((s) => !s.className);
    expect(said(container).textContent).toBe('Bram hi red');
    expect(spans).toHaveLength(2);
    expect(spans[0].style.opacity).toBe('0.65');
    expect(spans[1].style.color).toBe('rgb(204, 0, 0)');
    expect(spans[1].style.backgroundColor).toBe('rgb(16, 32, 48)');
    expect(spans[1].style.fontWeight).toBe('700');
    expect(spans[1].style.fontStyle).toBe('italic');
    expect(spans[1].style.textDecorationLine).toBe('underline');
  });

  it('without a host draws only #rrggbb colours', () => {
    const rows = [{ text: 'ab', runs: [{ text: 'a', fg: 2 }, { text: 'b', fg: '#00ff00' }] }];
    const { container } = render(<TreeView activate={() => {}} tree={tree(rows)} />);
    const spans = [...said(container).querySelectorAll('span')];
    expect(spans).toHaveLength(1);
    expect(spans[0].style.color).toBe('rgb(0, 255, 0)');
  });

  it('falls back to the plain text when runs are absent, empty, malformed or do not add up', () => {
    for (const runs of [undefined, [], 'x', [1], [{ fg: 1 }], [{ text: 'hellO' }], [{ text: 'hel' }]]) {
      const { container, unmount } = render(<TreeView activate={() => {}} tree={tree([{ text: 'hello', runs }])} />);
      expect(said(container).textContent).toBe('hello');
      expect(said(container).querySelector('span')).toBeNull();
      unmount();
    }
  });

  it('never makes HTML of a run', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const { container } = render(
      <TreeView activate={() => {}} tree={tree([{ text: evil, runs: [{ text: evil, fg: '#ff0000' }] }])} />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(said(container).textContent).toBe(evil);
  });

  it('caps the runs and ignores bad colours and unknown fields', () => {
    const many = Array.from({ length: MAX_MESSAGE_RUNS + 1 }, () => ({ text: 'x' }));
    expect(messageRuns(many, 'x'.repeat(many.length))).toBeUndefined();
    expect(messageRuns([{ text: 'x'.repeat(9000) }], 'x'.repeat(9000))).toBeUndefined();
    const r = messageRuns([{ text: 'a', fg: 'red', bg: 999, junk: 1 }, { text: 'b', fg: -4 }], 'ab')!;
    expect(r[0].fg).toBeUndefined();
    expect(r[0].bg).toBe(255);
    expect(r[1].fg).toBe(0);
  });
});
