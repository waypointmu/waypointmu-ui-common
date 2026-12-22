import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MockEngine } from '../src/api/mock';
import { SLOT_TREE, type SlotEntry, type SlotName } from '../src/api/types';
import { useUi } from '../src/state/stores';
import { SlotRow } from '../src/slots/SlotRow';
import { SlotsFeed } from '../src/slots/SlotsFeed';
import { useSlots } from '../src/slots/store';

let engine: MockEngine;
beforeEach(() => {
  engine = new MockEngine();
  useUi.setState({ engine });
  localStorage.clear();
  useSlots.getState().reset();
});
afterEach(() => {
  cleanup();
  useUi.setState({ engine: null });
});

const buttons = (slot: SlotName, extra: Partial<SlotEntry> = {}): SlotEntry => ({
  package: 'room',
  world: 'w',
  slot,
  id: 'exits',
  order: 0,
  title: 'Exits',
  items: [
    { id: 'n', label: 'North', hint: 'Go north', primary: true },
    { id: 's', label: 'South', disabled: true },
    { id: 'long', label: 'A very long label here' },
  ],
  ...extra,
});
const put = (...e: SlotEntry[]): void => act(() => useSlots.getState().apply('s1', e));

describe('slots', () => {
  it('an empty slot draws nothing', () => {
    const { container } = render(<SlotRow session="s1" slot="input.above" toolbar />);
    expect(container).toBeEmptyDOMElement();
    put(buttons('status.left'));
    expect(container).toBeEmptyDOMElement(); // another slot's entries are not shown here
  });

  it('draws the action bar as a labelled toolbar of buttons with hints, primary and disabled', () => {
    put(buttons('input.above'));
    render(<SlotRow session="s1" slot="input.above" toolbar />);
    const bar = screen.getByRole('toolbar', { name: 'Quick actions' });
    expect(bar).toBeInTheDocument();
    const north = screen.getByRole('button', { name: 'North' });
    expect(north).toHaveAttribute('title', 'Go north');
    expect(north).toHaveClass('primary');
    expect(screen.getByRole('button', { name: 'South' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'A very long label here' })).toHaveAttribute('title', 'A very long label here');
    expect(screen.getByRole('group', { name: 'Exits' })).toBeInTheDocument();
  });

  it('a click goes to the engine as a slot activation and the input line keeps the focus', async () => {
    put(buttons('input.above'));
    render(
      <>
        <input aria-label="input" />
        <SlotRow session="s1" slot="input.above" toolbar />
      </>,
    );
    const input = screen.getByLabelText('input');
    input.focus();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'North' }));
    expect(engine.activations).toEqual([
      { session: 's1', a: { tree: SLOT_TREE, node: '', event: 'click', value: { package: 'room', slot: 'input.above', entry: 'exits', item: 'n' } } },
    ]);
    expect(document.activeElement).toBe(input);
    await user.click(screen.getByRole('button', { name: 'South' }));
    expect(engine.activations).toHaveLength(1); // disabled: no click
  });

  it('is in the tab order after the input line and works with Enter and Space', async () => {
    put(buttons('input.above'));
    render(
      <>
        <input aria-label="input" />
        <SlotRow session="s1" slot="input.above" toolbar />
      </>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByLabelText('input'));
    await user.tab();
    expect(screen.getByRole('button', { name: 'North' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.tab(); // South is disabled: the next stop is the long one
    expect(screen.getByRole('button', { name: 'A very long label here' })).toHaveFocus();
    await user.keyboard(' ');
    expect(engine.activations.map((x) => (x.a.value as { item: string }).item)).toEqual(['n', 'long']);
  });

  it('draws every slot of the shell, each as its own place', () => {
    const names: SlotName[] = ['input.above', 'input.below', 'status.left', 'status.right', 'header.right'];
    put(...names.map((n) => buttons(n, { id: n.replace('.', '-'), title: n })));
    for (const n of names) {
      const { container, unmount } = render(<SlotRow session="s1" slot={n} toolbar={n.startsWith('input')} />);
      expect(container.querySelectorAll('button')).toHaveLength(3);
      expect(container.firstElementChild).toHaveClass(`slot-${n.replace('.', '-')}`);
      unmount();
    }
  });

  it('draws a layout fragment: label, gauge, button; a new binding changes text and gauge, not the structure', async () => {
    const layout: SlotEntry = {
      package: 'vitals',
      world: 'w',
      slot: 'status.left',
      id: 'hp',
      order: 0,
      bindings: { hp: 40 },
      layout: {
        t: 'hbox',
        a: { gap: '2' },
        c: [
          { t: 'label', a: { text: 'HP {hp}' } },
          { t: 'gauge', a: { value: '{hp}', max: '100', tone: 'bad', text: '{hp}%' } },
          { t: 'button', a: { id: 'heal', text: 'Heal' } },
          { t: 'spacer' },
        ],
      },
    };
    put(layout);
    const { container } = render(<SlotRow session="s1" slot="status.left" />);
    expect(screen.getByText('HP 40')).toBeInTheDocument();
    const meter = screen.getByRole('meter');
    expect(meter).toHaveAttribute('aria-valuenow', '40');
    expect(meter).toHaveClass('slot-bad');
    const before = container.querySelector('button');
    put({ ...layout, bindings: { hp: 90 } });
    expect(screen.getByText('HP 90')).toBeInTheDocument();
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '90');
    expect(container.querySelector('button')).toBe(before); // the same element: not laid out again
    await userEvent.setup().click(screen.getByRole('button', { name: 'Heal' }));
    expect(engine.activations[0].a.value).toEqual({ package: 'vitals', slot: 'status.left', entry: 'hp', item: 'heal' });
  });

  it('ignores elements outside the subset and unknown bindings', () => {
    put({ package: 'p', world: 'w', slot: 'status.right', id: 'x', order: 0, layout: { t: 'script', c: [{ t: 'label', a: { text: 'x {nope}' } }] } });
    const { container } = render(<SlotRow session="s1" slot="status.right" />);
    expect(container.querySelector('script')).toBeNull();
  });

  it('the player can turn the action bar off for a world, and it is remembered', () => {
    put(buttons('input.above'));
    const { container } = render(<SlotRow session="s1" slot="input.above" toolbar />);
    expect(screen.getByRole('toolbar')).toBeInTheDocument();
    act(() => useSlots.getState().setShown('s1', false));
    expect(container).toBeEmptyDOMElement();
    expect(JSON.parse(localStorage.getItem('wpmu.slots.hidden') ?? '{}')).toEqual({ s1: true });
    act(() => useSlots.getState().setShown('s1', true));
    expect(screen.getByRole('toolbar')).toBeInTheDocument();
  });

  it('follows the engine: the "slots" event fills a session and an empty list clears it', () => {
    render(
      <>
        <SlotsFeed />
        <SlotRow session="s9" slot="input.above" toolbar />
      </>,
    );
    act(() => engine.setSlots('s9', [buttons('input.above')]));
    expect(screen.getByRole('button', { name: 'North' })).toBeInTheDocument();
    act(() => engine.setSlots('s9', []));
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('asks for the slots a session already has when the window starts after them', async () => {
    engine.setSlots('s7', [buttons('input.above')]);
    engine.listSessions = async () => [{ id: 's7' } as never];
    render(
      <>
        <SlotsFeed />
        <SlotRow session="s7" slot="input.above" toolbar />
      </>,
    );
    expect(await screen.findByRole('button', { name: 'North' })).toBeInTheDocument();
  });
});
