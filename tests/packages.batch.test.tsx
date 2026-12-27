import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockEngine } from '../src/api/mock';
import type { PackageConsent } from '../src/api/mudlet';
import { useUi } from '../src/state/stores';
import { PackageConsentHost, usePackageConsents } from '../src/components/dialogs/PackageDialogs';
import { installOrder, parseOffer, useOfferBatch } from '../src/components/dialogs/BatchOffers';

let engine: MockEngine;

const offer = (id: number, pkg: string, extra: Partial<PackageConsent> = {}): PackageConsent => ({
  id,
  world: 'mud',
  session: 'mud',
  title: `Update "${pkg}" 0.1.13 (mu/typhon/${pkg}) in your library?`,
  lines: ['From: game:127.0.0.1:24401', 'Replaces version 0.1.12', 'Signed with key abcdef0123456789 (game)', `Package: mu/typhon/${pkg} 0.1.13`],
  kind: 'std',
  name: `mu/typhon/${pkg}`,
  source: 'game:127.0.0.1:24401',
  size: 2048 * id,
  offer: true,
  ...extra,
});

beforeEach(() => {
  engine = new MockEngine();
  useUi.setState({ engine });
});
afterEach(() => {
  cleanup();
  act(() => {
    useUi.setState({ engine: null, dialog: null });
    usePackageConsents.getState().set([]);
    useOfferBatch.getState().reset();
  });
});

describe('the batched offers dialog', () => {
  it('parses the engine text', () => {
    const r = parseOffer(offer(1, 'looks', { lines: ['Replaces version 0.1.12', 'Also installs mu/typhon/core 0.1.13', 'May ask to send commands (allowed by installing): x', 'Fetched over plain http from this computer (developer mode): x'], warn: 'Nobody you trust vouches for mu/typhon/looks: x' }));
    expect(r.version).toBe('0.1.13');
    expect(r.replaces).toBe('0.1.12');
    expect(r.marks.map((m) => m.key).sort()).toEqual(['http', 'rights', 'signer']);
    expect(installOrder([r, parseOffer(offer(2, 'core', { title: 'Update "core" 0.1.13 (mu/typhon/core) in your library?' }))]).map((x) => x.id)).toEqual(['mu/typhon/core', 'mu/typhon/looks']);
  });

  it('lists every offer ticked, accepts all in dependency order, and shows a failure per row', async () => {
    const calls: [number, boolean][] = [];
    vi.spyOn(engine, 'answerPackageConsent').mockImplementation(async (id, yes) => {
      calls.push([id, yes]);
      if (id === 3) throw new Error('disk full');
    });
    render(<PackageConsentHost />);
    act(() => {
      usePackageConsents.getState().add(offer(1, 'looks', { lines: ['Also installs mu/typhon/core 0.1.13'] }));
      usePackageConsents.getState().add(offer(2, 'core', { title: 'Update "core" 0.1.13 (mu/typhon/core) in your library?' }));
    });
    expect(screen.getAllByTestId('batch-row')).toHaveLength(2);
    act(() => usePackageConsents.getState().add(offer(3, 'art', { warn: 'ITS AUTHOR KEY CHANGED since you last trusted it.' })));
    expect(screen.getAllByTestId('batch-row')).toHaveLength(3);
    expect((screen.getAllByRole('checkbox') as HTMLInputElement[]).every((c) => c.checked)).toBe(true);
    expect(screen.getByTestId('batch-attention').textContent).toContain('1 of these need your attention: new signer');
    expect(screen.getByTestId('batch-total').textContent).toContain('total download 12.0 KiB');
    await userEvent.click(screen.getByRole('button', { name: 'Accept all (3)' }));
    expect(calls.map((c) => c[0])).toEqual([2, 1, 3]);
    expect(calls.every((c) => c[1])).toBe(true);
    expect(screen.getByText('failed: disk full')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('untick declines that one, Details shows the bullets, closing decides nothing', async () => {
    const calls: [number, boolean][] = [];
    vi.spyOn(engine, 'answerPackageConsent').mockImplementation(async (id, yes) => void calls.push([id, yes]));
    render(<PackageConsentHost />);
    act(() => {
      usePackageConsents.getState().add(offer(1, 'a'));
      usePackageConsents.getState().add(offer(2, 'b'));
    });
    await userEvent.click(within(screen.getAllByTestId('batch-row')[1]!).getByRole('button', { name: 'Details' }));
    expect(screen.getByTestId('batch-details').textContent).toContain('Signed with key');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls).toEqual([]);
    act(() => usePackageConsents.getState().review(1));
    await userEvent.click(screen.getAllByRole('checkbox')[1]!);
    await userEvent.click(screen.getByRole('button', { name: 'Install selected (1)' }));
    expect(calls).toEqual([[1, true], [2, false]]);
  });
});
