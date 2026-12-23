import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MockEngine } from '../src/api/mock';
import { useUi } from '../src/state/stores';
import { FormHost, checkField, snapRange, useForms, type FormSpec } from '../src/components/dialogs/FormDialog';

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

  const rangeSpec: FormSpec = {
    title: 'me/pkg settings',
    package: 'me/pkg',
    live: true,
    fields: [
      { kind: 'section', label: 'Look' },
      {
        id: 'h',
        kind: 'range',
        label: 'Row height',
        min: 22,
        max: 60,
        step: 1,
        unit: 'px',
        marks: [
          { value: 26, label: 'Compact' },
          { value: 30, label: 'Normal' },
          { value: 38, label: 'Comfortable' },
          { value: 44, label: 'Touch' },
        ],
      },
      { id: 'pv', kind: 'preview', label: 'Preview', height: 30, items: [{ id: 'look', label: 'Look' }, { id: 'inv', label: 'Inventory' }] },
      { kind: 'section', label: 'Show' },
      { id: 'on', kind: 'check', label: 'Show exits', hint: 'The room exits as buttons' },
    ],
    buttons: [
      { id: 'done', label: 'Done', default: true, cancel: true },
      { id: 'reset', label: 'Reset', keepOpen: true },
    ],
  };

  it('a range is a slider: the keyboard moves it, marks snap and are buttons, the value shows with its mark, changes are live', async () => {
    vi.spyOn(engine, 'library').mockResolvedValue([{ id: 'me/pkg', title: 'Quick Actions Bar' } as never]);
    render(<FormHost />);
    act(() => useForms.getState().open({ id: 'r1', owner: 'me/pkg', spec: rangeSpec, values: { h: 30, on: true } }));
    // the title is the package's own, the owner a small subtitle, sections are headings
    expect(await screen.findByRole('heading', { name: 'Quick Actions Bar settings' })).toBeTruthy();
    expect(screen.getByText('From me/pkg')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Look' })).toBeTruthy();
    const slider = screen.getByLabelText('Row height') as HTMLInputElement;
    expect(slider.type).toBe('range');
    expect(slider.min).toBe('22');
    expect(slider.getAttribute('aria-valuetext')).toBe('30 px (Normal)');
    // a value near a mark snaps to it; one away from marks stays
    fireEvent.change(slider, { target: { value: '37' } });
    await waitFor(() => expect(sent.at(-1)).toMatchObject({ event: 'change', field: 'h', values: { h: 38 } }));
    fireEvent.change(slider, { target: { value: '52' } });
    await waitFor(() => expect(sent.at(-1)).toMatchObject({ values: { h: 52 } }));
    expect(screen.getByText('52 px')).toBeTruthy();
    // the marks are buttons (the keyboard route to the named heights)
    await userEvent.click(screen.getByRole('button', { name: 'Touch 44' }));
    await waitFor(() => expect(sent.at(-1)).toMatchObject({ values: { h: 44 } }));
    expect(screen.getByText('44 px (Touch)')).toBeTruthy();
    // a toggle: the label and the checkbox on one row, the hint under it
    expect(screen.getByText('The room exits as buttons')).toBeTruthy();
    // Done (the default) is the last button
    const names = within(screen.getByRole('dialog')).getAllByRole('button').map((b) => b.textContent);
    expect(names.at(-1)).toBe('Done');
  });

  it('a preview is drawn with the shell\'s own row and the script updates it live', async () => {
    render(<FormHost />);
    act(() => useForms.getState().open({ id: 'p1', owner: 'me/pkg', spec: rangeSpec, values: { h: 30 } }));
    const pv = await screen.findByTestId('form-preview-pv');
    expect(within(pv).getByRole('button', { name: 'Look' })).toBeTruthy();
    expect(within(pv).getByRole('button', { name: 'Inventory' })).toBeTruthy();
    act(() => useForms.getState().update({ id: 'p1', fields: { pv: { height: 44, variant: 'pills', items: [{ id: 'who', label: 'Who' }] } } }));
    expect(within(pv).getByRole('button', { name: 'Who' })).toBeTruthy();
    expect(within(pv).queryByRole('button', { name: 'Look' })).toBeNull();
    // clicking the sample does nothing (it is a picture of the row)
    await userEvent.click(within(pv).getByRole('button', { name: 'Who' })).catch(() => undefined);
    expect(sent).toHaveLength(0);
  });

  it('snaps to the nearest mark only when one is in reach', () => {
    const f = { min: 22, max: 60, step: 1, marks: [{ value: 30, label: 'Normal' }, { value: 44, label: 'Touch' }] };
    expect(snapRange(f, 31)).toBe(30);
    expect(snapRange(f, 36)).toBe(36);
    expect(snapRange(f, 100)).toBe(60);
    expect(snapRange(f, 0)).toBe(22);
  });
});
