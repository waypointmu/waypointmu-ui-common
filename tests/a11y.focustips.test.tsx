import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { FocusTips } from '../src/a11y/FocusTips';

afterEach(cleanup);

const mount = () =>
  render(
    <>
      <FocusTips />
      <button type="button" title="Search the output (Ctrl+F)" aria-label="Search">
        S
      </button>
      <button type="button">Plain</button>
      <input aria-label="Name" title="Your name" />
    </>,
  );

describe('tips on keyboard focus', () => {
  it('shows a titled control\'s title when the keyboard focuses it, hidden from the tree, and removes it on blur', async () => {
    mount();
    await userEvent.tab();
    const tip = document.querySelector('.focus-tip');
    expect(tip?.textContent).toBe('Search the output (Ctrl+F)');
    expect(tip).toHaveAttribute('aria-hidden', 'true');
    await userEvent.tab();
    expect(document.querySelector('.focus-tip')).toBeNull();
  });
  it('Escape dismisses it without moving the focus', async () => {
    mount();
    await userEvent.tab();
    expect(document.querySelector('.focus-tip')).not.toBeNull();
    await userEvent.keyboard('{Escape}');
    expect(document.querySelector('.focus-tip')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Search' }));
  });
  it('a click focus shows none, and a text box needs none', async () => {
    mount();
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(document.querySelector('.focus-tip')).toBeNull();
    await userEvent.tab();
    await userEvent.tab();
    fireEvent.focusIn(screen.getByLabelText('Name'));
    expect(document.querySelector('.focus-tip')).toBeNull();
  });
});
