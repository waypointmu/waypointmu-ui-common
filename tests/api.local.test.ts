// The engine base for shells without Wails (the browser client, the phone apps).
import { describe, expect, it } from 'vitest';
import { LocalEngine, Unsupported } from '../src/api/local';
import { MockEngine } from '../src/api/mock';

describe('LocalEngine', () => {
  it('answers every call the mock can answer', () => {
    const local = new LocalEngine() as unknown as Record<string, unknown>;
    const mock = new MockEngine({ scenario: 'empty', demoWorlds: false });
    const api = Object.getOwnPropertyNames(Object.getPrototypeOf(mock)).filter((k) =>
      /^(list|get|save|connect|input|package|gplus|diag|panel|userWidget|mudlet|speech)/.test(k) && k !== 'gplusShow',
    );
    expect(api.length).toBeGreaterThan(60);
    expect(api.filter((k) => typeof local[k] !== 'function')).toEqual([]);
  });

  it('has no demo data', async () => {
    const e = new LocalEngine();
    expect(await e.listWorlds()).toEqual([]);
    expect(await e.listSessions()).toEqual([]);
    expect(await e.listSquatters()).toEqual([]);
    expect(await e.packages('any')).toEqual([]);
    expect(await e.consoleLines(0)).toEqual([]);
    expect((await e.userWidgets('any')).widgets).toEqual([]);
  });

  it('fails what it cannot do and does not pretend', async () => {
    const e = new LocalEngine();
    await expect(e.connect({ host: 'example.org', port: 4201, tls: false })).rejects.toBeInstanceOf(Unsupported);
    await expect(e.pairSquatter(...([] as unknown as Parameters<typeof e.pairSquatter>))).rejects.toThrow('not available');
    await expect(e.tfExec('x', '/quit')).rejects.toBeInstanceOf(Unsupported);
  });

  it('says so when a line has nowhere to go, instead of inventing a reply', async () => {
    const e = new LocalEngine();
    const s = e.wasmOpenSession('example.org', 4201, false);
    await e.input(s.id, 'look');
    const lines = await e.scrollback(s.id, { limit: 10 });
    expect(lines.map((l) => l.spans.map((x) => x.s).join(''))).toEqual(['% Not connected. Nothing was sent.']);
  });

  it('keeps tabs, their lines and their history', async () => {
    const e = new LocalEngine();
    const s = e.wasmOpenSession('example.org', 4201, false, 'Test');
    e.wasmLine(s.id, 'Town Square');
    e.wasmLine(s.id, '\x1b[31mred\x1b[0m door');
    expect((await e.search(s.id, 'door', {})).length).toBe(1);
    await e.recordHistory(s.id, 'north');
    await e.recordHistory(s.id, 'connect Aster hunter2');
    expect((await e.history(s.id, '', {})).entries.map((h) => h.text)).toEqual(['north']);
    e.endSession(s.id, 'client_quit');
    await e.dismiss(s.id);
    expect(await e.listSessions()).toEqual([]);
  });
});
