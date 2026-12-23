import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MockEngine } from '../src/api/mock';
import { useUi } from '../src/state/stores';
import { FormHost, checkField, useForms, type FormSpec } from '../src/components/dialogs/FormDialog';

const spec: FormSpec = {
  title: 'Greeting',
  description: 'Say hello',
  live: true,
  fields: [
    { id: 'name', kind: 'text', label: 'Name', required: true, pattern: '^[A-Za-z]+$', patternMessage: 'Letters only' },
    { id: 'n', kind: 'number', label: 'Times', min: 1, max: 5 },
    { id: 'loud', kind: 'check', label: 'Loud' },
    { id: 'mode', kind: 'choice', label: 'Mode', options: [{ value: 'a', label: 'Aye' }, { value: 'b', label: 'Bee' }] },
  ],
  buttons: [
    { id: 'ok', label: 'Say it', default: true },
    { id: 'more', label: 'More', keepOpen: true },
    { id: 'cancel', label: 'Cancel', cancel: true },
  ],
};

describe('the form dialog (wpmu.dialog.form)', () => {
  let engine: MockEngine;
  let sent: Array<Record<string, unknown>>;
  beforeEach(() => {
    engine = new MockEngine();
    sent = [];
    vi.spyOn(engine, 'activate').mockImplementation(async (_s, a) => {
      sent.push(a.value as Record<string, unknown>);
    });
    useUi.setState({ engine });
    useForms.setState({ forms: [] });
  });

  it('draws the spec labelled with its package, reports live changes and validates before a button closes it', async () => {
    render(<FormHost />);
    act(() => useForms.getState().open({ id: 'form-1', owner: 'waypoint-quickbar', spec, values: { name: '', n: 2, loud: false, mode: 'a' } }));
    expect(await screen.findByText('From waypoint-quickbar')).toBeTruthy();
    expect(screen.getByText('Say hello')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    // a wrong value shows its message and is not reported
    await userEvent.type(screen.getByLabelText(/Name/), '12');
    expect(await screen.findByText('Letters only')).toBeTruthy();
    expect(sent.filter((m) => m.event === 'change')).toHaveLength(0);
    // a good value is reported live, with the field and all the values
    await userEvent.clear(screen.getByLabelText(/Name/));
    await userEvent.type(screen.getByLabelText(/Name/), 'Ana');
    await waitFor(() => expect(sent.at(-1)).toMatchObject({ id: 'form-1', event: 'change', field: 'name', values: { name: 'Ana' } }));
    await userEvent.click(screen.getByLabelText('Loud'));
    await waitFor(() => expect(sent.at(-1)).toMatchObject({ field: 'loud', values: { loud: true } }));
    await userEvent.selectOptions(screen.getByLabelText('Mode'), 'b');
    await waitFor(() => expect(sent.at(-1)).toMatchObject({ field: 'mode', values: { mode: 'b' } }));
    // a keepOpen button reports its id and leaves the dialog open
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(sent.at(-1)).toMatchObject({ event: 'change', field: 'more' });
    expect(screen.getByRole('dialog')).toBeTruthy();
    // the script's own errors and messages show; clearing one removes it
    act(() => useForms.getState().update({ id: 'form-1', errors: { n: 'Too many' }, message: 'Checked' }));
    expect(screen.getByText('Too many')).toBeTruthy();
    expect(screen.getByText('Checked')).toBeTruthy();
    // a required field that is empty stops the default button; Enter in a field presses the default
    await userEvent.clear(screen.getByLabelText(/Name/));
    await userEvent.click(screen.getByRole('button', { name: 'Say it' }));
    expect(await screen.findByText('Required')).toBeTruthy();
    expect(sent.some((m) => m.event === 'close')).toBe(false);
    await userEvent.type(screen.getByLabelText(/Name/), 'Bo{Enter}');
    await waitFor(() => expect(sent.at(-1)).toMatchObject({ event: 'close', button: 'ok', cancelled: false, values: { name: 'Bo' } }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Esc and the Close control cancel with the cancel button; the engine can update and close a form', async () => {
    render(<FormHost />);
    act(() => useForms.getState().open({ id: 'form-2', owner: 'p', spec, values: { name: 'x' } }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(sent.at(-1)).toMatchObject({ id: 'form-2', event: 'close', button: 'cancel', cancelled: true }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(dlg).toBeTruthy();
    // an update that changes a field, and the engine closing a form
    act(() => useForms.getState().open({ id: 'form-3', owner: 'p', spec, values: {} }));
    await screen.findByRole('dialog');
    act(() => useForms.getState().update({ id: 'form-3', values: { name: 'Zed' }, fields: { name: { label: 'Who' } } }));
    expect((within(screen.getByRole('dialog')).getByLabelText(/Who/) as HTMLInputElement).value).toBe('Zed');
    act(() => useForms.getState().close('form-3'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('checks fields the way the engine does', () => {
    expect(checkField({ kind: 'text', required: true }, '')).toBe('Required');
    expect(checkField({ kind: 'number', min: 1, max: 5 }, 9)).toBe('At most 5');
    expect(checkField({ kind: 'number', min: 1, max: 5 }, 0)).toBe('At least 1');
    expect(checkField({ kind: 'text', pattern: '^a+$' }, 'b')).toBe('Not in the expected form');
    expect(checkField({ kind: 'text', pattern: '^a+$' }, 'aa')).toBe('');
    expect(checkField({ kind: 'list', required: true }, [])).toBe('Required');
  });
});
