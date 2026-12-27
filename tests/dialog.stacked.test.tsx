import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AwayDialog } from '../src/components/dialogs/AwayDialog';
import { PermissionPromptHost } from '../src/components/dialogs/PermissionPrompt';
import { MockEngine } from '../src/api/mock';
import { useUi } from '../src/state/stores';

let engine: MockEngine;
const q = { world: '', subject: 'c/waypointmu/waypoint-favlayouts', kind: 'extension' as const, signer: '', cap: 'ui:client', why: '' };

function App() {
  // the shell: a start-up dialog, then the permission host, as App.tsx draws them
  return (
    <div className="app">
      <main>page</main>
      <AwayDialog />
      <PermissionPromptHost />
    </div>
  );
}

beforeEach(() => {
  engine = new MockEngine({ scenario: 'empty' });
  useUi.setState({ engine, worlds: [], dialog: 'away', prefsTarget: null, awayIds: [] });
});

const usable = (el: Element): boolean => !el.closest('[inert],[aria-hidden="true"]');

describe('a dialog opened over another dialog', () => {
  for (const [name, answer] of [
    ['Always allow', 'always'],
    ['Allow once', 'once'],
    ['Deny', 'deny'],
  ] as const) {
    it(`${name} answers ${answer} and closes the permission dialog`, async () => {
      engine.askPermission(q);
      render(<App />);
      const perm = await screen.findByRole('dialog', { name: 'Permission request' });
      expect(usable(perm)).toBe(true);
      const btn = within(perm).getByRole('button', { name });
      expect(usable(btn)).toBe(true);
      fireEvent.click(btn);
      await waitFor(() => expect(engine.permAnswers.map((a) => a.answer)).toEqual([answer]));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Permission request' })).toBeNull());
      // the first dialog is usable again
      const away = screen.getByRole('dialog', { name: 'While you were away' });
      expect(usable(away)).toBe(true);
    });
  }

  it('a question that arrives while the dialog is open is usable too', async () => {
    render(<App />);
    await screen.findByRole('dialog', { name: 'While you were away' });
    act(() => void engine.askPermission(q));
    const perm = await screen.findByRole('dialog', { name: 'Permission request' });
    expect(usable(perm)).toBe(true);
    await waitFor(() => expect(perm.contains(document.activeElement)).toBe(true));
    fireEvent.click(within(perm).getByRole('button', { name: 'Always allow' }));
    await waitFor(() => expect(engine.permAnswers).toHaveLength(1));
  });

  it('Escape denies only the top dialog', async () => {
    engine.askPermission(q);
    render(<App />);
    const perm = await screen.findByRole('dialog', { name: 'Permission request' });
    fireEvent.keyDown(perm, { key: 'Escape' });
    await waitFor(() => expect(engine.permAnswers.map((a) => a.answer)).toEqual(['deny']));
    expect(screen.getByRole('dialog', { name: 'While you were away' })).toBeTruthy();
  });

  it('a failed answer is shown inside the permission dialog, which stays usable', async () => {
    engine.askPermission(q);
    render(<App />);
    const perm = await screen.findByRole('dialog', { name: 'Permission request' });
    const spy = vi.spyOn(engine, 'answerPermission').mockRejectedValueOnce(new Error('engine busy'));
    fireEvent.click(within(perm).getByRole('button', { name: 'Always allow' }));
    expect(await within(perm).findByText(/engine busy/)).toBeTruthy();
    expect(within(perm).getByRole('alert')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Permission request' })).toBeTruthy();
    fireEvent.click(within(perm).getByRole('button', { name: 'Always allow' }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Permission request' })).toBeNull());
  });

  it('says how many more questions wait', async () => {
    engine.askPermission(q);
    engine.askPermission({ ...q, cap: 'notify' });
    render(<App />);
    expect(await screen.findByText(/1 more waiting/)).toBeTruthy();
  });
});
