import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MockEngine } from '../src/api/mock';
import type { SlotEntry, SlotItem } from '../src/api/types';
import { useUi } from '../src/state/stores';
import { SlotRow } from '../src/slots/SlotRow';
import { useSlots } from '../src/slots/store';
import { ICON_NAMES, isIconName } from '../src/slots/icons';
import { DENSITY_PX, rowHeight } from '../src/slots/RichRow';
import { TIGHT_AT, isRich, runsOf, splitItems } from '../src/slots/RichRow';
import { fallbackTheme, themeTokens } from '../src/themes';

let engine: MockEngine;
beforeEach(() => {
  engine = new MockEngine();
  useUi.setState({ engine });
  useSlots.getState().reset();
});
afterEach(() => {
  cleanup();
  useUi.setState({ engine: null });
});

const items: SlotItem[] = [
  { id: 'look', label: 'Look', icon: 'L', group: 'commands', role: 'secondary', hue: 'accent', hint: 'look' },
  { id: 'inv', label: 'Inventory', icon: 'I', group: 'commands', fold: true },
  { id: 'd1', kind: 'divider' },
  { id: 'n', label: 'N', icon: '↑', group: 'compass', hue: 'tertiary', active: true, hint: 'n' },
  { id: 'e', label: 'E', icon: '→', group: 'compass', hue: 'tertiary' },
  { id: 'd2', kind: 'divider' },
  { id: 'gate', label: 'Gate', group: 'exits', hue: 'warn', disabled: true },
  { id: 'sp', kind: 'spacer' },
  { id: 'set', label: 'Settings', menu: true },
];
const entry = (extra: Partial<SlotEntry> = {}): SlotEntry => ({ package: 'qb', world: 'w', slot: 'input.above', id: 'bar', order: 0, title: 'Quick actions', items, ...extra });
const put = (e: SlotEntry): void => act(() => useSlots.getState().apply('s1', [e]));

describe('rich rows', () => {
  it('only an entry that asks for the look is drawn as one', () => {
    expect(isRich(entry())).toBe(true);
    expect(isRich({ ...entry(), items: [{ id: 'a', label: 'A' }] })).toBe(false);
    expect(isRich({ ...entry(), items: [{ id: 'a', label: 'A' }], caption: 'x' })).toBe(true);
  });

  it('splits what sits on the row from the overflow menu, and drops separators that separate nothing', () => {
    const wide = splitItems(items, 900);
    expect(wide.menu.map((i) => i.id)).toEqual(['set']);
    expect(wide.bar.map((i) => i.id)).toEqual(['look', 'inv', 'd1', 'n', 'e', 'd2', 'gate']); // trailing spacer dropped
    const tight = splitItems(items, TIGHT_AT - 1);
    expect(tight.menu.map((i) => i.id)).toEqual(['inv', 'set']);
    const odd = splitItems([{ id: 'd', kind: 'divider' }, { id: 'a', label: 'A' }, { id: 'd2', kind: 'divider' }, { id: 'd3', kind: 'divider' }, { id: 'b', label: 'B' }], 0);
    expect(odd.bar.map((i) => i.id)).toEqual(['a', 'd2', 'b']);
  });

  it('runs: a group is one run, separators are their own', () => {
    expect(runsOf(splitItems(items, 900).bar).map((r) => r.map((i) => i.id).join('+'))).toEqual(['look+inv', 'd1', 'n+e', 'd2', 'gate']);
  });

  it('draws groups, separators, roles, hues, the active item and the caption; disabled is disabled', () => {
    put(entry({ caption: 'Cobranet', variant: 'pills', fill: true }));
    const { container } = render(<SlotRow session="s1" slot="input.above" toolbar />);
    expect(container.querySelector('.slot-row')).toHaveClass('has-rich');
    expect(container.querySelectorAll('[role=separator]')).toHaveLength(2);
    expect(container.querySelectorAll('.slot-rgroup')).toHaveLength(3);
    expect(container.querySelector('.slot-rich')).toHaveClass('slot-v-pills', 'is-fill');
    const n = screen.getByRole('button', { name: 'N' });
    expect(n).toHaveAttribute('aria-pressed', 'true');
    expect(n).toHaveClass('is-active', 'h-tertiary');
    expect(n).toHaveAttribute('title', 'n');
    expect(screen.getByRole('button', { name: 'Gate' })).toBeDisabled();
    expect(screen.getByText('Cobranet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More quick actions' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('a click goes to the engine; the overflow menu lists menu items and closes on Escape', async () => {
    put(entry());
    render(<SlotRow session="s1" slot="input.above" toolbar />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Look' }));
    await user.click(screen.getByRole('button', { name: 'More quick actions' }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getAllByRole('menuitem').map((b) => b.getAttribute('aria-label'))).toEqual(['Settings']);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'More quick actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    expect(engine.activations.map((x) => (x.a.value as { item: string }).item)).toEqual(['look', 'set']);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('arrow keys move among the buttons; disabled ones are skipped', async () => {
    put(entry());
    render(<SlotRow session="s1" slot="input.above" toolbar />);
    const user = userEvent.setup();
    screen.getByRole('button', { name: 'Look' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: 'Inventory' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('button', { name: 'More quick actions' })).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('button', { name: 'E' })).toHaveFocus(); // Gate is disabled
    await user.keyboard('{Home}');
    expect(screen.getByRole('button', { name: 'Look' })).toHaveFocus();
  });

  it('an empty bar takes no room', () => {
    const { container } = render(<SlotRow session="s1" slot="input.above" toolbar />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('row height', () => {
  it('the density tokens are 26, 30 (default), 38 and 44 px; a height in px wins and is held to 22 to 60', () => {
    expect(DENSITY_PX).toEqual({ compact: 26, normal: 30, comfortable: 38, touch: 44 });
    expect(rowHeight({})).toBe(30);
    expect(rowHeight({ density: 'compact' })).toBe(26);
    expect(rowHeight({ density: 'touch', height: 34 })).toBe(34);
    expect(rowHeight({ height: 5 })).toBe(22);
    expect(rowHeight({ height: 400 })).toBe(60);
    expect(rowHeight({ height: Number.NaN })).toBe(30);
  });
  it.each([['compact', 26], ['normal', 30], ['comfortable', 38], ['touch', 44]] as const)('a %s row renders with --row-h %i px and every part of it', (d, px) => {
    put(entry({ density: d }));
    const { container } = render(<SlotRow session="s1" slot="input.above" toolbar />);
    const root = container.querySelector('.slot-rich') as HTMLElement;
    expect(root.style.getPropertyValue('--row-h')).toBe(`${px}px`);
    expect(root.dataset.density).toBe(d);
    expect(container.querySelectorAll('.slot-rbtn').length).toBeGreaterThan(3);
    expect(container.querySelectorAll('[role=separator]')).toHaveLength(2);
  });
  it('a custom height and the default', () => {
    put(entry({ height: 27 }));
    const a = render(<SlotRow session="s1" slot="input.above" toolbar />);
    expect((a.container.querySelector('.slot-rich') as HTMLElement).style.getPropertyValue('--row-h')).toBe('27px');
    expect((a.container.querySelector('.slot-rich') as HTMLElement).dataset.density).toBe('custom');
    a.unmount();
    put(entry());
    const b = render(<SlotRow session="s1" slot="input.above" toolbar />);
    expect((b.container.querySelector('.slot-rich') as HTMLElement).style.getPropertyValue('--row-h')).toBe('30px');
  });
  it('the stylesheet sizes buttons, text, gaps, dividers and the active mark from --row-h, text not under 12px, a finger keeps 44px', () => {
    const css = readFileSync(join(__dirname, '../src/slots/slots.css'), 'utf8');
    expect(css).toMatch(/min-height: var\(--row-h, 30px\)/);
    expect(css).toMatch(/font-size: max\(12px, calc\(var\(--row-h, 30px\)/);
    expect(css).toMatch(/margin: calc\(var\(--row-h, 30px\)/);
    expect(css).toMatch(/min-height: max\(44px, var\(--row-h, 30px\)\)/);
  });
});

describe('icons and the row label', () => {
  it('a named icon is an SVG drawn in currentColor; any other icon text stays text; the title is a name, not visible text', () => {
    put(entry({ items: [{ id: 'a', label: 'Look', icon: 'look', group: 'g' }, { id: 'b', label: 'Boom', icon: '\u{1F4A5}', group: 'g' }, { id: 'c', label: 'North', icon: 'arrow-n', group: 'g' }, { id: 'd', label: 'Unknown', icon: 'nosuch', group: 'g' }] }));
    const { container } = render(<SlotRow session="s1" slot="input.above" toolbar />);
    const svgs = container.querySelectorAll('svg.slot-svg');
    expect(svgs).toHaveLength(2);
    expect(svgs[0]!.getAttribute('stroke')).toBe('currentColor');
    expect(screen.getByRole('button', { name: 'Boom' })).toHaveTextContent('\u{1F4A5}');
    expect(screen.getByRole('button', { name: 'Unknown' })).toHaveTextContent('nosuch');
    expect(container.querySelector('.slot-rtitle')).toBeNull();
    expect(screen.queryByText('Quick actions')).toBeNull();
    expect(screen.getByRole('group', { name: 'Quick actions' })).toBeInTheDocument();
  });
  it('the icon set has the common commands, the twelve directions and no duplicates', () => {
    for (const n of ['look', 'inventory', 'who', 'score', 'settings', 'arrow-n', 'arrow-ne', 'arrow-e', 'arrow-se', 'arrow-s', 'arrow-sw', 'arrow-w', 'arrow-nw', 'arrow-up', 'arrow-down', 'arrow-in', 'arrow-out']) expect(isIconName(n), n).toBe(true);
    expect(new Set(ICON_NAMES).size).toBe(ICON_NAMES.length);
  });
});

describe('the stylesheet', () => {
  const css = readFileSync(join(__dirname, '../src/slots/slots.css'), 'utf8');
  it('every row token it reads exists in themeTokens', () => {
    const have = new Set(Object.keys(themeTokens(fallbackTheme)));
    const used = new Set([...css.matchAll(/var\((--ui-row-[a-z0-9-]+)/g)].map((m) => m[1]!));
    expect(used.size).toBeGreaterThan(10);
    for (const t of used) expect(have.has(t), t).toBe(true);
  });
  it('respects reduced motion and has focus, hover, pressed and disabled states', () => {
    for (const s of ['prefers-reduced-motion: reduce', ':focus-visible', ':hover', ':active', ':disabled', 'pointer: coarse', 'forced-colors']) expect(css).toContain(s);
  });
  it('the bar surface has hairlines top and bottom and spans the box', () => {
    expect(css).toMatch(/\.slot-row\.has-rich \{[^}]*border-top: 1px solid var\(--ui-row-edge[^}]*border-bottom: 1px solid var\(--ui-row-edge[^}]*width: 100%/s);
  });
});
