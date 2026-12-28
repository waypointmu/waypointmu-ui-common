import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  QUEUE_MAX,
  disposeChannel,
  registerTranslatorProvider,
  requestTranslation,
  resetTranslation,
  setWorldTranslate,
  startChannel,
  translatableText,
  translationSupported,
  useChannels,
  useTranslateSettings,
} from '../src/translate';
import type { Availability, CreateOptions, TranslatorProvider } from '../src/translate';
import { OutputPane } from '../src/components/output/OutputPane';
import { TranslateSettings } from '../src/components/dialogs/TranslateSettings';
import { getBuffer, useSessions, useUi } from '../src/state/stores';
import { MockEngine } from '../src/api/mock';
import type { SessionInfo } from '../src/api/types';
import { mkLine, stubLayout } from './helpers';

const pair = { source: 'de', target: 'en' };
const state = () => useChannels.getState().by['de>en']?.status;
const tick = async (): Promise<void> => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
};

function fake(over: Partial<TranslatorProvider> & { avail?: Availability } = {}) {
  const log = { created: 0, disposed: 0, asked: [] as string[], hold: false, fail: false, release: [] as (() => void)[], opts: null as CreateOptions | null };
  const provider: TranslatorProvider = {
    id: 'fake',
    priority: 500,
    supported: () => true,
    availability: async () => over.avail ?? 'available',
    create: async (_p, opts) => {
      log.created++;
      log.opts = opts;
      return {
        translate: async (text) => {
          log.asked.push(text);
          if (log.fail) throw new Error('no');
          if (log.hold) await new Promise<void>((r) => log.release.push(r));
          return `EN(${text})`;
        },
        dispose: () => log.disposed++,
      };
    },
    ...over,
  };
  return { log, provider };
}

let undo: (() => void)[] = [];
const use = (over: Parameters<typeof fake>[0] = {}) => {
  const f = fake(over);
  undo.push(registerTranslatorProvider(f.provider));
  return f;
};

beforeEach(() => {
  window.localStorage.clear();
  useTranslateSettings.setState({ worlds: {} });
});
afterEach(() => {
  cleanup();
  resetTranslation();
  undo.forEach((u) => u());
  undo = [];
});

describe('what goes to a translator', () => {
  const t = (s: string) => translatableText(mkLine('s', 1, s));
  it('takes prose in any script, as characters only', () => {
    expect(t('Du stehst in einer dunklen Halle.')).toBe('Du stehst in einer dunklen Halle.');
    expect(t('\x1b[31mEin Drache\x1b[0m kommt.')).toBe('Ein Drache kommt.');
    expect(t('你站在一个黑暗的大厅里。')).not.toBeNull();
    expect(translatableText(mkLine('s', 1, [{ s: 'Ein ', fg: 1 }, { s: 'Drache', b: true }]))).toBe('Ein Drache');
  });
  it('leaves blank lines, rules, box drawing, art and columns', () => {
    for (const s of ['', '   ', '-------------------------', '| Willkommen |'.replace(/\|/g, '│'), '╔════╗', '  /\\_/\\  ( o.o )  > ^ <', ' _ __ ___  _   _  __| |', 'Name      Level     Ort', '> > > <<<']) expect(t(s), s).toBeNull();
  });
  it('never takes what was typed, client messages or a repeated password', () => {
    expect(translatableText({ kind: 'echo', spans: [{ s: 'sage hallo' }] })).toBeNull();
    expect(translatableText({ kind: 'system', spans: [{ s: 'Disconnected from host' }] })).toBeNull();
    expect(t('connect Bob geheim')).toBeNull();
    expect(t('> @password alt=neu')).toBeNull();
  });
});

describe('providers', () => {
  it('are picked by priority, passing over one that cannot do the pair', async () => {
    const low = use({ id: 'low', priority: 200 });
    const high = use({ id: 'high', priority: 600, avail: 'unavailable' });
    await startChannel(pair, true);
    expect([high.log.created, low.log.created, state()]).toEqual([0, 1, 'ready']);
  });
  it('wait for a click before a download, then report progress', async () => {
    let done!: () => void;
    let report!: (n: number) => void;
    const f = use({ avail: 'downloadable' });
    const make = f.provider.create;
    f.provider.create = (p, o) => {
      report = o.onProgress;
      return new Promise((r) => (done = () => r(make(p, o))));
    };
    await startChannel(pair, false);
    expect(state()).toBe('needs-gesture');
    const starting = startChannel(pair, true);
    await tick();
    report(0.4);
    expect(useChannels.getState().by['de>en']).toEqual({ status: 'downloading', progress: 0.4 });
    done();
    await starting;
    expect(state()).toBe('ready');
  });
  it('says unavailable, and fails for good after three bad lines', async () => {
    const f = use({ avail: 'unavailable' });
    await startChannel(pair, true);
    expect(state()).toBe('unavailable');
    disposeChannel('de>en');
    f.provider.availability = async () => 'available';
    await startChannel(pair, true);
    f.log.fail = true;
    for (let i = 0; i < 5; i++) requestTranslation(pair, `Satz ${i}`, i, () => {});
    await tick();
    expect([state(), f.log.asked.length, f.log.disposed]).toEqual(['error', 3, 1]);
  });
});

describe('the queue', () => {
  it('goes one at a time in line order, drops what scrolled away, shares repeats and caches', async () => {
    const f = use();
    await startChannel(pair, false);
    f.log.hold = true;
    const got: string[] = [];
    const ask = (text: string, seq: number) => requestTranslation(pair, text, seq, (o) => got.push(o));
    ask('drei', 3);
    ask('eins', 1);
    const cancel = ask('zwei', 2);
    ask('eins', 4);
    await tick();
    expect(f.log.asked).toEqual(['eins']);
    cancel();
    f.log.hold = false;
    f.log.release.forEach((r) => r());
    await tick();
    expect(f.log.asked).toEqual(['eins', 'drei']);
    expect(got).toEqual(['EN(eins)', 'EN(eins)', 'EN(drei)']);
  });
  it('is bounded: a flood drops the oldest', async () => {
    const f = use();
    // asked before the engine is ready: they wait
    for (let i = 0; i < QUEUE_MAX + 50; i++) requestTranslation(pair, `Satz ${i}`, i, () => {});
    await startChannel(pair, false);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(f.log.asked.length).toBe(QUEUE_MAX);
    expect(f.log.asked[0]).toBe('Satz 50');
  });
});

const info = (over: Partial<SessionInfo> = {}): SessionInfo =>
  ({ id: 's1', name: 'w', host: 'mud.example', port: 4000, tls: false, state: 'connected', startedAt: 0, firstSeq: 1, lastSeq: 1, unread: 0, attached: 1, remoteEcho: false, via: 'direct', ...over }) as SessionInfo;

describe('the world setting', () => {
  it('is hidden where nothing can translate', () => {
    expect(translationSupported()).toBe(false);
    const { container } = render(<TranslateSettings session={info()} />);
    expect(container).toBeEmptyDOMElement();
  });
  it('is off at first, is kept per world, and lets the engine go when turned off', async () => {
    const f = use();
    render(<TranslateSettings session={info()} />);
    const box = screen.getByRole('checkbox', { name: 'Translate' });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    fireEvent.change(screen.getByLabelText('From'), { target: { value: 'de' } });
    await tick();
    expect(state()).toBe('ready');
    expect(window.localStorage.getItem('waypointmu.translate')).toContain('h-mud.example:4000');
    fireEvent.click(box);
    expect([state(), f.log.disposed]).toEqual([undefined, 1]);
  });
});

describe('the output pane', () => {
  let restore: () => void;
  beforeEach(() => {
    restore = stubLayout();
    useUi.setState({ engine: new MockEngine() });
    useSessions.getState().upsert(info());
  });
  afterEach(() => {
    restore();
    getBuffer('s1').clear();
    useUi.setState({ engine: null });
  });

  it('shows the original at once and the translation under it when it comes', async () => {
    const f = use();
    f.log.hold = true;
    getBuffer('s1').merge([mkLine('s1', 1, 'Hallo Welt'), { ...mkLine('s1', 2, 'sage hallo'), kind: 'echo' }]);
    render(<OutputPane sessionId="s1" />);
    expect(screen.queryByText(/EN\(/)).toBeNull();
    act(() => setWorldTranslate('h-mud.example:4000', { on: true, ...pair }));
    await tick();
    expect(screen.getByText('Hallo Welt')).toBeInTheDocument();
    expect(screen.queryByText(/EN\(/)).toBeNull();
    f.log.release.forEach((r) => r());
    await tick();
    const tr = screen.getByText('EN(Hallo Welt)');
    expect(tr).toHaveAttribute('lang', 'en');
    expect(tr.closest('.row')).toHaveTextContent('Hallo WeltEN(Hallo Welt)');
    expect(f.log.asked).toEqual(['Hallo Welt']);
  });
  it('offers the download when a saved world needs one', async () => {
    use({ avail: 'downloadable' });
    useTranslateSettings.setState({ worlds: { 'h-mud.example:4000': { on: true, ...pair } } });
    render(<OutputPane sessionId="s1" />);
    await tick();
    fireEvent.click(screen.getByRole('button', { name: 'Download translation (German to English)' }));
    await tick();
    expect(state()).toBe('ready');
  });
});
