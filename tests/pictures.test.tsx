import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MockEngine } from '../src/api/mock';
import { DEFAULT_SETTINGS } from '../src/api/types';
import type { Picture, SessionInfo, Span, WorldConfig } from '../src/api/types';
import { applyHighlights, lineText, spansToRuns } from '../src/lib/runs';
import type { RenderOptions, RenderTheme } from '../src/lib/runs';
import { clearPictures, loadPicture, MAX_ENTRIES, peekPicture } from '../src/lib/pictures';
import { LineBuffer } from '../src/state/buffer';
import { StyledRuns } from '../src/components/output/StyledRuns';
import { SettingsDialog } from '../src/components/dialogs/SettingsDialog';
import { getBuffer, resetBuffers, useSessions, useSettings, useUi } from '../src/state/stores';
import { mkLine } from './helpers';
import { dark } from './themes-fixture';

const theme: RenderTheme = { fg: dark.fg, bg: dark.bg, ansi: dark.ansi };
const opts: RenderOptions = { boldAsBright: false, minContrast: 0, linkify: true };
const pic = (n = 1): Picture => ({ data: `data:image/png;base64,${'A'.repeat(n)}`, mime: 'image/png', w: 10, h: 5 });

describe('spansToRuns: pictures and rules', () => {
  it('keeps a picture apart from its neighbours and from another picture', () => {
    const spans: Span[] = [
      { s: 'a' },
      { s: '[x.png]', img: 'https://e/x.png', imgW: 20, imgH: 10, imgAlign: 'top' },
      { s: '[x.png]', img: 'https://e/x.png' },
      { s: 'b' },
    ];
    const runs = spansToRuns(spans, theme, opts);
    expect(runs).toHaveLength(4);
    expect(runs[1].img).toEqual({ src: 'https://e/x.png', w: 20, h: 10, align: 'top', alt: '[x.png]' });
    expect(runs[2].img?.w).toBeUndefined();
  });

  it('makes a picture inside a link clickable', () => {
    const [send] = spansToRuns([{ s: 'alt', img: 'https://e/x.png', link: 'look', linkKind: 'send', hint: 'Look' }], theme, opts);
    expect(send.action).toEqual({ kind: 'send', text: 'look' });
    expect(send.hint).toBe('Look');
    const [url] = spansToRuns([{ s: 'alt', img: 'https://e/x.png', link: 'https://e/page' }], theme, opts);
    expect(url.link).toBe('https://e/page');
  });

  it('turns a rule span into a rule run', () => {
    const runs = spansToRuns([{ s: '', rule: true }], theme, opts);
    expect(runs).toEqual([{ text: '', rule: true }]);
  });

  it('lineText gives the alternative text for a picture and nothing for a rule, never an address', () => {
    expect(lineText([{ s: 'see ' }, { s: '[map.png]', img: 'https://e/map.png' }])).toBe('see [map.png]');
    expect(lineText([{ s: '', rule: true }])).toBe('');
  });

  it('highlighting never splits a picture', () => {
    const runs = spansToRuns([{ s: 'ab' }, { s: 'alt', img: 'https://e/x.png' }], theme, opts);
    const out = applyHighlights(runs, [{ start: 1, end: 4, current: false }]);
    expect(out.filter((r) => r.img)).toHaveLength(1);
  });
});

describe('picture cache', () => {
  beforeEach(() => clearPictures());

  it('asks the engine once for a picture, however many rows want it, and never again', async () => {
    const fetchImage = vi.fn(async () => pic());
    const [a, b] = await Promise.all([loadPicture({ fetchImage }, 'w', 'https://e/a.png'), loadPicture({ fetchImage }, 'w', 'https://e/a.png')]);
    expect(a).toBe(b);
    await loadPicture({ fetchImage }, 'w', 'https://e/a.png');
    expect(fetchImage).toHaveBeenCalledTimes(1);
    await loadPicture({ fetchImage }, 'other', 'https://e/a.png');
    expect(fetchImage).toHaveBeenCalledTimes(2);
  });

  it('evicts the least recently used picture past the entry limit', async () => {
    const fetchImage = vi.fn(async () => pic());
    for (let i = 0; i < MAX_ENTRIES; i++) await loadPicture({ fetchImage }, 'w', `s${i}`);
    peekPicture('w', 's0'); // s0 is used again: s1 is now the oldest
    await loadPicture({ fetchImage }, 'w', 'extra');
    expect(peekPicture('w', 's1')).toBeUndefined();
    expect(peekPicture('w', 's0')).toBeDefined();
    expect(peekPicture('w', 'extra')).toBeDefined();
  });

  it('remembers a failure for a while instead of asking again', async () => {
    const fetchImage = vi.fn(async (): Promise<Picture> => {
      throw new Error('too large');
    });
    await expect(loadPicture({ fetchImage }, 'w', 'big')).rejects.toThrow('too large');
    await expect(loadPicture({ fetchImage }, 'w', 'big')).rejects.toThrow('too large');
    expect(fetchImage).toHaveBeenCalledTimes(1);
  });
});

describe('expire', () => {
  it('disables only the named group, in the lines that have it', () => {
    const b = new LineBuffer();
    b.merge([
      mkLine('s', 1, [{ s: 'go', link: 'north', linkKind: 'send', hint: 'N', expire: 'exits' }, { s: ' x' }]),
      mkLine('s', 2, [{ s: 'stay', link: 'wait', linkKind: 'send', expire: 'other' }]),
    ]);
    const v = b.version;
    expect(b.expire('exits')).toBe(1);
    expect(b.version).toBe(v + 1);
    expect(b.lines[0].spans[0]).toEqual({ s: 'go' });
    expect(b.lines[1].spans[0].link).toBe('wait');
    expect(b.expire('exits')).toBe(0);
  });

  it('the controller handles the engine event', async () => {
    const { startController } = await import('../src/state/controller');
    resetBuffers();
    const engine = new MockEngine({ scenario: 'empty' });
    const ctl = await startController(engine);
    getBuffer('s1').merge([mkLine('s1', 1, [{ s: 'go', link: 'n', linkKind: 'send', expire: 'g' }])]);
    (engine as unknown as { emit: (e: string, p: unknown) => void }).emit('expire', { session: 's1', name: 'g' });
    expect(getBuffer('s1').lines[0].spans[0].link).toBeUndefined();
    ctl.dispose();
  });
});

const world: WorldConfig = { id: 'w1', name: 'Game', host: 'h', port: 1, tls: true, tlsVerify: 'strict', encoding: 'utf-8', via: 'direct' };
let engine: MockEngine;

function setup(over: Partial<typeof DEFAULT_SETTINGS> = {}, w: Partial<WorldConfig> = {}): void {
  clearPictures();
  engine = new MockEngine({ scenario: 'empty' });
  useUi.setState({ engine, worlds: [{ ...world, ...w }], dialog: 'settings', prefsTarget: null });
  useSessions.setState({
    sessions: { Game: { id: 'Game', worldId: 'w1', name: 'Game' } as unknown as SessionInfo },
    order: ['Game'],
    fg: 'Game',
  });
  useSettings.setState({ settings: { ...DEFAULT_SETTINGS, ...over }, loaded: true });
}
const runsOf = (spans: Span[]) => spansToRuns(spans, theme, opts);

describe('picture rendering', () => {
  afterEach(() => clearPictures());

  it('shows the alternative text while loading, then the picture with its alt, sized as the game said', async () => {
    setup();
    const { container } = render(<StyledRuns session="Game" runs={runsOf([{ s: '[a.png]', img: 'https://e/a.png', imgW: 30 }])} />);
    expect(container.textContent).toBe('[a.png]');
    const img = await waitFor(() => {
      const i = container.querySelector('img');
      expect(i).not.toBeNull();
      return i!;
    });
    expect(img.getAttribute('alt')).toBe('[a.png]');
    expect(img.getAttribute('width')).toBe('30');
    expect(img.getAttribute('height')).toBe('32'); // its own height
    expect(engine.imageFetches).toEqual([{ world: 'Game', src: 'https://e/a.png' }]);
  });

  it('shows the alt text and the reason when it fails, with no broken image', async () => {
    setup();
    const { container } = render(<StyledRuns session="Game" runs={runsOf([{ s: '[fail.png]', img: 'https://e/fail.png' }])} />);
    await waitFor(() => expect(container.querySelector('[data-state="failed"]')).not.toBeNull());
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('[data-state="failed"]')?.getAttribute('title')).toBe('not a picture');
  });

  it("never fetches when the mode is 'off' (global or the world's own)", async () => {
    setup({ images: 'off' });
    const a = render(<StyledRuns session="Game" runs={runsOf([{ s: '[a]', img: 'https://e/a.png' }])} />);
    expect(a.container.querySelector('[data-state="off"]')?.textContent).toBe('[a]');
    a.unmount();
    setup({ images: 'auto' }, { images: 'off' });
    const b = render(<StyledRuns session="Game" runs={runsOf([{ s: '[b]', img: 'https://e/b.png' }])} />);
    expect(b.container.querySelector('[data-state="off"]')).not.toBeNull();
    await act(async () => void (await Promise.resolve()));
    expect(engine.imageFetches).toHaveLength(0);
  });

  it('draws a rule as a separator, and a picture in a link inside the link', async () => {
    setup();
    const { container } = render(
      <StyledRuns
        session="Game"
        runs={runsOf([{ s: '', rule: true }, { s: '[a]', img: 'https://e/a.png', link: 'look', linkKind: 'send' }])}
      />,
    );
    expect(container.querySelector('[role="separator"]')).not.toBeNull();
    expect(container.querySelector('a[role="button"]')).not.toBeNull();
    await waitFor(() => expect(container.querySelector('a img')).not.toBeNull());
  });
});

describe('Preferences: pictures from games', () => {
  it('writes images globally and for a world', () => {
    setup();
    render(<SettingsDialog />);
    fireEvent.click(screen.getByRole('tab', { name: 'Connection' }));
    fireEvent.change(screen.getByLabelText('Pictures from games'), { target: { value: 'off' } });
    expect(useSettings.getState().settings.images).toBe('off');
    expect(screen.getByText(/Pictures over https, and over http from the game’s own site|pictures over https, and over http from the game’s own site/)).toBeTruthy();
  });
});

describe('Pueblo clear=links and clear=text', () => {
  it('expireAll drops send and prompt links, keeps web links, and leaves pictures alone', () => {
    const b = new LineBuffer();
    b.merge([
      mkLine('s', 1, [
        { s: 'a', link: 'north', linkKind: 'send', hint: 'h', expire: 'x' },
        { s: 'b', link: 'say ', linkKind: 'prompt' },
        { s: 'c', link: 'https://e/p', linkKind: 'url' },
        { s: '[i]', img: 'https://e/i.png' },
      ]),
    ]);
    expect(b.expireAll()).toBe(1);
    const sp = b.lines[0].spans;
    expect(sp[0]).toEqual({ s: 'a' });
    expect(sp[1]).toEqual({ s: 'b' });
    expect(sp[2].link).toBe('https://e/p');
    expect(sp[3].img).toBe('https://e/i.png');
    expect(b.expireAll()).toBe(0);
  });

  it('the controller: all clears links without a reload or touching the picture cache; reset shows only what the engine returns', async () => {
    const { startController } = await import('../src/state/controller');
    resetBuffers();
    clearPictures();
    const engine = new MockEngine({ scenario: 'empty' });
    const ctl = await startController(engine);
    const emit = (e: string, p: unknown) => (engine as unknown as { emit: (e: string, p: unknown) => void }).emit(e, p);
    const scroll = vi.spyOn(engine, 'scrollback');
    await loadPicture(engine, 's1', 'https://e/keep.png');
    getBuffer('s1').merge([mkLine('s1', 1, [{ s: 'go', link: 'n', linkKind: 'send' }]), mkLine('s1', 2, 'text')]);
    emit('expire', { session: 's1', name: '', all: true });
    expect(getBuffer('s1').lines[0].spans[0].link).toBeUndefined();
    expect(scroll).not.toHaveBeenCalled();
    expect(getBuffer('s1').lines).toHaveLength(2);
    expect(peekPicture('s1', 'https://e/keep.png')).toBeDefined();
    // the engine moved the page boundary: it now returns nothing for this session
    scroll.mockResolvedValue([]);
    emit('reset', { session: 's1' });
    await waitFor(() => expect(getBuffer('s1').lines).toHaveLength(0));
    expect(peekPicture('s1', 'https://e/keep.png')).toBeDefined();
    ctl.dispose();
  });

  it('the controller: lines queued but not yet shown do not come back after a page clear', async () => {
    const { startController } = await import('../src/state/controller');
    resetBuffers();
    const engine = new MockEngine({ scenario: 'empty' });
    const ctl = await startController(engine);
    const emit = (e: string, p: unknown) => (engine as unknown as { emit: (e: string, p: unknown) => void }).emit(e, p);
    vi.spyOn(engine, 'scrollback').mockResolvedValue([mkLine('s2', 5, 'after the clear')]);
    // the banner and the connect notices are on their way to the buffer when the game clears the page
    emit('line', mkLine('s2', 1, 'This world is Pueblo 1.10 Enhanced.'));
    emit('line', mkLine('s2', 2, '% Connected'));
    emit('reset', { session: 's2' });
    await waitFor(() => expect(getBuffer('s2').lines.map((l) => l.spans[0].s)).toEqual(['after the clear']));
    await new Promise((r) => setTimeout(r, 60)); // the batched flush has run by now
    expect(getBuffer('s2').lines.map((l) => l.spans[0].s)).toEqual(['after the clear']);
    ctl.dispose();
  });
});

describe('text encoding', () => {
  it('status text for each charsetSource', async () => {
    const { charsetStatus } = await import('../src/lib/charsets');
    expect(charsetStatus({ charset: 'UTF-8', charsetSource: 'negotiated' })).toBe('UTF-8 (negotiated)');
    expect(charsetStatus({ charset: 'WINDOWS-1252', charsetSource: 'detected' })).toBe('WINDOWS-1252 (detected)');
    expect(charsetStatus({ charset: 'ISO-8859-1', charsetSource: 'override' })).toBe('ISO-8859-1 (world setting)');
    expect(charsetStatus({ charset: 'CP437', charsetSource: 'chosen' })).toBe('CP437 (set with /charset)');
    expect(charsetStatus({ charset: 'UTF-8', charsetSource: 'default' })).toBe('UTF-8 (default)');
    expect(charsetStatus({})).toBe('UTF-8');
    expect(charsetStatus({ utf8: false })).toBe('');
  });

  it('Preferences: auto is the default, the select writes the value, Other takes any name', () => {
    setup();
    render(<SettingsDialog />);
    fireEvent.click(screen.getByRole('tab', { name: 'Connection' }));
    const sel = screen.getByLabelText('Text encoding') as HTMLSelectElement;
    expect(sel.value).toBe('auto');
    expect(sel.options[0].textContent).toBe('Auto-detect (recommended)');
    fireEvent.change(sel, { target: { value: 'latin1' } });
    expect(useSettings.getState().settings.defaultEncoding).toBe('latin1');
    fireEvent.change(screen.getByLabelText('Text encoding'), { target: { value: '__other__' } });
    fireEvent.change(screen.getByLabelText('Text encoding: charset name'), { target: { value: 'ISO-8859-7' } });
    expect(useSettings.getState().settings.defaultEncoding).toBe('ISO-8859-7');
  });
});
