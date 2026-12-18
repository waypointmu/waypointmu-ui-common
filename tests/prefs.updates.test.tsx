import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SettingsDialog } from '../src/components/dialogs/SettingsDialog';
import { MockEngine } from '../src/api/mock';
import { DEFAULT_SETTINGS } from '../src/api/types';
import { useSessions, useSettings, useUi } from '../src/state/stores';
import { can } from '../src/lib/caps';

let engine: MockEngine;

beforeEach(() => {
  engine = new MockEngine({ scenario: 'empty' });
  useUi.setState({ engine, worlds: [], dialog: 'settings', prefsTarget: null });
  useSessions.setState({ sessions: {}, order: [], fg: null });
  useSettings.setState({ settings: { ...DEFAULT_SETTINGS }, loaded: true });
});

describe('Settings > General > Updates', () => {
  it('is a desktop ability, in General, and says where the version stands', async () => {
    expect(can('appUpdate')).toBe(true);
    render(<SettingsDialog />);
    expect((await screen.findAllByText('Updates')).length).toBeGreaterThan(0);
    expect(await screen.findByText(/This is version 0\.4\.1\./)).toBeTruthy();
  });

  it('checks, installs and restarts to use the new version', async () => {
    render(<SettingsDialog />);
    fireEvent.click(await screen.findByRole('button', { name: 'Check for updates' }));
    expect(await screen.findByText(/Version 0\.4\.2 is available \(this is 0\.4\.1\)/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Install 0.4.2' }));
    expect(await screen.findByText(/Version 0\.4\.2 is installed\. Restart to use it\./)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Install 0.4.2' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Restart to use 0.4.2' }));
    await waitFor(() => expect(engine.restarted).toBe(1));
  });

  it('asks before a restart that would end a game, and Cancel changes nothing', async () => {
    engine.restartEnds = ['Typhon Accords', 'Nexus'];
    render(<SettingsDialog />);
    fireEvent.click(await screen.findByRole('button', { name: 'Restart WaypointMU' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Restart' });
    expect(ask.textContent).toContain('these 2 game connections: Typhon Accords, Nexus');
    expect(engine.restarted).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog', { name: 'Restart' })).toBeNull();
    expect(engine.restarted).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Restart WaypointMU' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Restart anyway' }));
    await waitFor(() => expect(engine.restarted).toBe(1));
  });

  it('keeps the channel and the daily look', async () => {
    render(<SettingsDialog />);
    const channel = (await screen.findByLabelText(/Channel/)) as HTMLSelectElement;
    expect(channel.value).toBe('prerelease');
    fireEvent.change(channel, { target: { value: 'stable' } });
    await waitFor(() => expect(engine.updateInfo().then((i) => i.channel)).resolves.toBe('stable'));
    fireEvent.click(screen.getByLabelText(/Look for an update by itself/));
    await waitFor(() => expect(engine.updateInfo().then((i) => i.auto)).resolves.toBe(false));
  });

  it('finds the row by searching', async () => {
    render(<SettingsDialog />);
    fireEvent.change(await screen.findByRole('searchbox'), {
      target: { value: 'restart' },
    });
    expect((await screen.findAllByText('Updates')).length).toBeGreaterThan(0);
  });
});
