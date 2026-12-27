import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { TrustDialog } from '../src/components/dialogs/TrustDialog';
import { MockEngine } from '../src/api/mock';
import { useUi } from '../src/state/stores';

let engine: MockEngine;

beforeEach(() => {
  engine = new MockEngine({ scenario: 'empty' });
  engine.trust = {
    roots: [
      { keyId: 'rootfromfile', version: 1, reserved: [], from: 'repository.json' },
      { keyId: 'rootbuiltin', version: 1, reserved: ['c/waypointmu/*'], from: 'built-in' },
    ],
    repository: 'https://packages.invalid',
    list: { present: false, expired: true, problem: 'the saved trust list is missing' },
    names: [
      { namespace: 'dev/alice', keyId: 'newkey', movedFrom: 'oldkey' },
      { namespace: 'dev/bob', keyId: 'bobkey' },
    ],
    revoked: [{ keyId: 'badkey', reason: 'stolen', effective: '2026-01-01T00:00:00Z', by: 'root' }],
    remembered: [{ id: 'anchor1', sequence: 4, current: true }],
    repositories: [{ name: 'extra', location: 'https://extra.invalid' }],
    games: [{ origin: 'game.invalid:4201', trusted: true }],
    files: [{ id: 'dev/carol/tool', keyId: 'carolkey' }],
    developer: false,
    certificates: [{ fingerprint: 'AA:BB', host: 'web.invalid', port: '443', added: '2026-01-02T00:00:00Z' }],
  };
  useUi.setState({ engine, dialog: 'trust' });
});

const confirm = async (): Promise<HTMLElement> => screen.findByRole('dialog', { name: 'Please confirm' });

describe('the Package trust window', () => {
  it('shows what is trusted and offers no change to what cannot be changed', async () => {
    render(<TrustDialog />);
    await screen.findByText('rootfromfile');
    for (const s of ['badkey', 'extra', 'game.invalid:4201', 'dev/carol/tool', 'web.invalid:443', 'anchor1']) expect(screen.getByText(s)).toBeTruthy();
    expect(screen.getByText(/No trust list has been accepted/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /rootbuiltin/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Accept dev/bob' })).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Revocations' })).queryByRole('button')).toBeNull();
  });

  it('accepts a moved name only after a yes', async () => {
    render(<TrustDialog />);
    fireEvent.click(await screen.findByRole('button', { name: 'Accept dev/alice' }));
    fireEvent.click(within(await confirm()).getByRole('button', { name: 'Cancel' }));
    expect(engine.trust.names[0].movedFrom).toBe('oldkey');
    fireEvent.click(screen.getByRole('button', { name: 'Accept dev/alice' }));
    fireEvent.click(within(await confirm()).getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Accept dev/alice' })).toBeNull());
    expect(engine.trust.names[0].movedFrom).toBeUndefined();
  });

  const actions: [string, string, () => number][] = [
    ['Remove root key rootfromfile', 'Remove', () => engine.trust.roots.length - 1],
    ['Forget what is remembered of root anchor1', 'Forget', () => engine.trust.remembered.length],
    ['Forget repository extra', 'Forget', () => engine.trust.repositories.length],
    ['Forget game game.invalid:4201', 'Forget', () => engine.trust.games.length],
    ['Forget the author of dev/carol/tool', 'Forget', () => engine.trust.files.length],
    ['Forget the certificate of web.invalid:443', 'Forget', () => engine.trust.certificates.length],
  ];
  for (const [name, yes, left] of actions) {
    it(`${name}: asks, then does it`, async () => {
      render(<TrustDialog />);
      fireEvent.click(await screen.findByRole('button', { name }));
      expect(left()).toBe(1);
      fireEvent.click(within(await confirm()).getByRole('button', { name: yes }));
      await waitFor(() => expect(left()).toBe(0));
      await waitFor(() => expect(screen.queryByRole('button', { name })).toBeNull());
    });
  }

  it('says why a change failed', async () => {
    engine.forgetGame = () => Promise.reject(new Error('Error: the disk is full'));
    render(<TrustDialog />);
    fireEvent.click(await screen.findByRole('button', { name: 'Forget game game.invalid:4201' }));
    fireEvent.click(within(await confirm()).getByRole('button', { name: 'Forget' }));
    expect((await screen.findByRole('alert')).textContent).toBe('the disk is full');
  });
});
