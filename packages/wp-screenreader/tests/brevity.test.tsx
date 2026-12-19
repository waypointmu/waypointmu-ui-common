import './testHost';
// The spoken length of the accessible shell (docs/accessibility-brevity.md): for each screen, the name and description of every control
// and what a dialog says as it opens, counted in words, against a budget; Minimal says less than Normal, Normal less than Detailed.
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MockEngine } from '../../../src/api/mock';
import { resetAnnouncements } from '../../../src/a11y/announce';
import { FirstRunDialog } from '../../../src/a11y/FirstRun';
import { PRESET_VALUES } from '../../../src/a11y/verbosity';
import type { Preset } from '../../../src/a11y/verbosity';
import { resetA11y, useA11y } from '../../../src/a11y/store';
import { resetStores, useSessions, useUi } from '../../../src/state/stores';
import type { SessionInfo } from '../../../src/api/types';
import { ControllerContext } from '../../../src/state/controller-context';
import type { Controller } from '../../../src/state/controller';
import { ScreenReaderShell } from '../src/ScreenReaderShell';
import { ScreenReaderDialog } from '../src/Dialogs';
import { useShell } from '../src/shellStore';
import { controls, dialogOpen, words } from './readout';

const controller = { switchTo: (id: string) => useSessions.getState().setFg(id), closeEnded: async (id: string) => useSessions.getState().remove(id) } as unknown as Controller;
const sess = (id: string, name: string, over: Partial<SessionInfo> = {}): SessionInfo => ({ id, name, host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1_700_000_000_000, unread: 0, ...over }) as SessionInfo;
const wrap = (ui: React.ReactElement) => render(<ControllerContext.Provider value={controller}>{ui}</ControllerContext.Provider>);
const settle = (ms = 40) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

/** Names that may be longer than 6 words, each with its reason (everything else is checked). */
const LONG_OK: Record<string, string> = {};
const MAX_NAME = 6;
/** The words a dialog may say as it opens, in Normal: name, description, and the field that has the focus. */
const OPEN_BUDGET = 12;

let engine: MockEngine;
beforeEach(async () => {
  resetStores();
  resetAnnouncements();
  resetA11y();
  window.localStorage.clear();
  engine = new MockEngine({ scenario: 'empty' });
  await engine.saveWorld({ id: 'w9', name: 'Dungeon', host: 'd.example', port: 4300, tls: false, tlsVerify: 'strict', encoding: 'auto', via: 'direct' });
  useUi.setState({ engine, consoleOpen: false, worlds: await engine.listWorlds() });
  useSessions.getState().upsert(sess('a', 'Cairn'));
  useSessions.getState().upsert(sess('b', 'Trek', { unread: 12 }));
  useSessions.getState().setFg('a');
  useA11y.getState().set({ enabled: true, asked: true, nativeNotify: false, ...PRESET_VALUES.normal });
  document.documentElement.dataset.a11y = 'on';
});
afterEach(() => {
  cleanup();
  engine.dispose();
  delete document.documentElement.dataset.a11y;
});

async function dialogScreen(id: string): Promise<HTMLElement> {
  wrap(<ScreenReaderDialog id={id} />);
  await settle();
  return screen.getByRole('dialog');
}

type Screen = { name: string; open(): Promise<HTMLElement>; dialog: boolean };
const screens: Screen[] = [
  { name: 'shell', dialog: false, open: async () => wrap(<ScreenReaderShell />).container },
  {
    name: 'Switch world',
    dialog: true,
    open: async () => {
      wrap(<ScreenReaderShell />);
      await userEvent.setup().click(screen.getByRole('button', { name: /^Switch world/ }));
      const d = await screen.findByRole('dialog', { name: 'Switch world' });
      await settle();
      return d;
    },
  },
  {
    name: 'Quick Access',
    dialog: true,
    open: async () => {
      wrap(<ScreenReaderShell />);
      useShell.getState().openFinder('commands');
      const d = await screen.findByRole('dialog', { name: 'Quick Access' });
      await settle();
      return d;
    },
  },
  { name: 'Preferences', dialog: true, open: () => dialogScreen('settings') },
  { name: 'Worlds', dialog: true, open: () => dialogScreen('worlds') },
  { name: 'Accessibility manager', dialog: true, open: () => dialogScreen('a11y-manager') },
  {
    name: 'Disconnected',
    dialog: false,
    open: async () => {
      useSessions.getState().upsert(sess('a', 'Cairn', { state: 'ended', endedAt: 1, endReason: 'remote_closed' }));
      wrap(<ScreenReaderShell />);
      return screen.getByTestId('disconnect-notice');
    },
  },
  {
    name: 'First run',
    dialog: true,
    open: async () => {
      useA11y.getState().setAskOpen(true);
      wrap(<FirstRunDialog />);
      await settle(500);
      return screen.getByRole('dialog');
    },
  },
];

const total = (root: HTMLElement): number => controls(root).reduce((n, c) => n + words(c.name) + words(c.description), 0);
const readouts: Record<string, Record<string, unknown>> = {};

describe('spoken length, Normal', () => {
  for (const s of screens) {
    it(`${s.name}: control names are short${s.dialog ? `, and it opens in ${OPEN_BUDGET} words or fewer` : ''}`, async () => {
      const root = await s.open();
      const c = controls(root);
      for (const x of c) expect(words(x.name) <= MAX_NAME || x.name in LONG_OK, `"${x.name}" has ${words(x.name)} words`).toBe(true);
      if (s.dialog) {
        const o = dialogOpen(root);
        readouts[s.name] = { ...readouts[s.name], normal: o.text, normalWords: o.words };
        expect(o.words, o.text).toBeLessThanOrEqual(OPEN_BUDGET);
      }
    });
  }
});

describe('the three levels', () => {
  const levelWords = async (s: Screen, level: Preset): Promise<number> => {
    cleanup();
    resetAnnouncements();
    useShell.setState({ finder: null, opener: null });
    useA11y.getState().set({ ...PRESET_VALUES[level] });
    const root = await s.open();
    const n = total(root) + (s.dialog ? dialogOpen(root).words : 0);
    if (s.dialog) readouts[s.name] = { ...readouts[s.name], [level]: dialogOpen(root).text, [`${level}Words`]: dialogOpen(root).words };
    return n;
  };
  for (const s of screens) {
    it(`${s.name}: Minimal says no more than Normal, and Normal less than Detailed`, async () => {
      const min = await levelWords(s, 'minimal');
      const nor = await levelWords(s, 'normal');
      const det = await levelWords(s, 'detailed');
      expect(min, 'minimal').toBeLessThanOrEqual(nor);
      expect(nor, 'normal').toBeLessThanOrEqual(det);
      if (s.name !== 'shell' && s.name !== 'Disconnected') expect(nor, 'Normal is shorter than Detailed').toBeLessThan(det);
    });
  }
  it('Minimal gives no descriptions at all: nothing is read after a name', async () => {
    for (const s of screens.filter((x) => !['First run'].includes(x.name))) {
      cleanup();
      useShell.setState({ finder: null, opener: null });
      useA11y.getState().set({ ...PRESET_VALUES.minimal });
      const root = await s.open();
      // the input line's own buttons (Emoji, Open history, ...) are the standard window's: their tooltips are not this shell's to drop
      const described = controls(root).filter((x) => x.description !== '' && !/^(Emoji|Open history|Multi-line)/.test(x.name));
      expect(described.map((x) => `${x.name} | ${x.description}`), s.name).toEqual([]);
    }
  });
  it('writes the readouts when asked (the numbers in docs/accessibility-brevity.md)', () => {
    if (process.env.READOUT_OUT) writeFileSync(process.env.READOUT_OUT, JSON.stringify(readouts, null, 1));
    expect(true).toBe(true);
  });
});
