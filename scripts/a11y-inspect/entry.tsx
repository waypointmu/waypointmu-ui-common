// The inspection page: the real App on the mock engine with Accessibility mode on and the accessible shell loaded through parts.ts,
// exactly as the desktop app loads it. window.__h gives the driver (run.mjs) the stores and the scenario set-ups.
import { createRoot } from 'react-dom/client';
import { MockEngine } from '../../src/api/mock';
import { App } from '../../src/App';
import { registerParts } from '../../src/parts';
import { loadScreenReader } from '../../packages/wp-screenreader/src/index';
import { testHost } from '../../packages/wp-screenreader/tests/testHost';
import { useA11y } from '../../src/a11y/store';
import { useSessions, useUi } from '../../src/state/stores';
import { setHelpData } from '../../src/help/data';
import topics from '../../src/help/generated/topics.json';
import searchIndex from '../../src/help/generated/search-index.json';
import { runAccessibilityCommand } from '../../src/a11y/commands';
import { announce } from '../../src/a11y/announce';
import { setThemes } from '../../src/themes';
import { standardThemes } from '../../src/api/mock-themes';
import { computeAccessibleDescription, computeAccessibleName, getRole } from 'dom-accessibility-api';

setThemes({ themes: standardThemes(), problems: [] });
// the help content the app reads at run time from the installed help package: here the build of the fixture (npm run help:build)
setHelpData(topics as never, searchIndex as never);
registerParts({ loadScreenReader: () => loadScreenReader(testHost()) });

const q = new URLSearchParams(location.search);
const engine = new MockEngine({ scenario: 'demo', stream: false });
useA11y.getState().set({ enabled: q.get('first') !== '1', asked: q.get('first') !== '1', nativeNotify: q.get('notify') === '1' });
document.documentElement.dataset.a11y = 'on';

const fgId = (): string => useSessions.getState().fg ?? '';
const byName = (n: string): string => Object.values(useSessions.getState().sessions).find((s) => s.name === n)?.id ?? '';
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const api = {
  engine,
  stores: { useSessions, useUi, useA11y },
  runAccessibilityCommand,
  announce,
  name: (e: Element): string => computeAccessibleName(e).replace(/\s+/g, ' ').trim(),
  describe: (e: Element): string => computeAccessibleDescription(e).replace(/\s+/g, ' ').trim(),
  role: (e: Element): string => getRole(e) ?? '',
  fgId,
  byName,
  wait,
  /** game lines into a world, through the engine's own path (the controller buffers and announces them) */
  lines(world: string, texts: string[]): void {
    const id = byName(world);
    for (const t of texts) engine.pushLine(id, [{ s: t }]);
  },
  flood(world: string, n: number): void {
    const id = byName(world);
    for (let i = 0; i < n; i++) engine.pushLine(id, [{ s: `Flood line ${i + 1}: a long stream of ordinary game text that keeps arriving without a pause.` }]);
  },
  sessions(): { id: string; name: string; state: string; unread: number }[] {
    return Object.values(useSessions.getState().sessions).map((s) => ({ id: s.id, name: s.name, state: s.state, unread: s.unread }));
  },
  async send(text: string): Promise<void> {
    await engine.input(fgId(), text);
  },
};
(window as unknown as { __h: typeof api }).__h = api;
createRoot(document.getElementById('root') as HTMLElement).render(<App engine={engine} />);
