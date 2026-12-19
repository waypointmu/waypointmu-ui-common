import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SettingsDialog } from '../src/components/dialogs/SettingsDialog';
import { MockEngine } from '../src/api/mock';
import { applyTfVar, tfVars } from '../src/lib/tfvars';
import { DEFAULT_SETTINGS } from '../src/api/types';
import { useSettings } from '../src/state/stores';

describe('TinyFugue variables in the window', () => {
  it('wrap, wrapsize and wrapspace become CSS the panes follow', () => {
    const root = document.createElement('div');
    applyTfVar('wrapsize', '80', root);
    expect(root.style.getPropertyValue('--tf-wrapsize')).toBe('80ch');
    applyTfVar('wrap', 'off', root);
    expect(root.dataset.tfWrap).toBe('off');
    applyTfVar('wrap', 'on', root);
    expect(root.dataset.tfWrap).toBe('on');
    applyTfVar('wrapsize', '0', root);
    expect(root.style.getPropertyValue('--tf-wrapsize')).toBe('none');
    applyTfVar('wrapspace', '2', root);
    expect(root.style.getPropertyValue('--tf-wrapspace')).toBe('2ch');
    applyTfVar('wrappunct', '-_', root); // accepted, and not a layout setting here
    expect(tfVars.wrapsize).toBe(0);
  });

  it('the engine api has the pull a late window uses', async () => {
    const engine = new MockEngine({ scenario: 'empty' });
    await expect(engine.tfVars()).resolves.toEqual({});
  });

  it('Preferences: the wrap width is a setting and defaults to 80 columns', () => {
    useSettings.setState({ settings: { ...DEFAULT_SETTINGS } });
    expect(DEFAULT_SETTINGS.wrapSize).toBe(80);
    render(<SettingsDialog />);
    fireEvent.click(screen.getByRole('tab', { name: 'Display' }));
    const input = screen.getByLabelText(/Wrap long lines at/) as HTMLInputElement;
    expect(input.value).toBe('80');
    // typing replaces the number: what is typed stays as typed until the field is left (it once became "080")
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '1' } });
    fireEvent.change(input, { target: { value: '100' } });
    expect(input.value).toBe('100');
    expect(useSettings.getState().settings.wrapSize).toBe(100);
    fireEvent.blur(input);
    expect(input.value).toBe('100');
  });
});
