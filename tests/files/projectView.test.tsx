import { act, useEffect, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { vi } from 'vitest';
import { AdaptiveWorkbench, ProjectSidebar, ResultsPane, useProject } from '../../src/files/project';
import { fakePlugin } from './fakeEngine';

const files: Record<string, string> = {
  'p/main.mush': '#include "a.minc"\n#include "gone.minc"\n#ifdef DEBUG\nthink debugging\n#endif\nthink WIDGET/x\n',
  'p/a.minc': 'think <b>a</b>\n',
};
const readFile = async (p: string) => files[p];
const plugin = fakePlugin();

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
function render(ui: ReactNode) {
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  act(() => root.render(ui));
}
const all = (sel: string) => [...container.querySelectorAll<HTMLElement>(sel)];
/** by its accessible name: aria-label, else text */
const get = (sel: string, name: string | RegExp): HTMLElement => {
  const hit = all(sel).find((e) => {
    const n = e.getAttribute('aria-label') ?? (e.closest('label') ?? e).textContent ?? '';
    return typeof name === 'string' ? n === name : name.test(n);
  });
  if (!hit) throw new Error(`no ${sel} named ${name}`);
  return hit;
};
const button = (n: string | RegExp) => get('button', n);
const tab = (n: string | RegExp) => get('[role=tab]', n);
const click = (e: HTMLElement) => act(async () => void e.click());
const until = (f: () => void) => vi.waitFor(async () => (await act(async () => new Promise((r) => setTimeout(r, 20))), f()), 4000);

function View({ jumps }: { jumps: string[] }) {
  const project = useProject({ main: 'p/main.mush', readFile, version: 0, plugin });
  return (
    <>
      <ProjectSidebar project={project} current="p/main.mush" onOpen={(f, l) => jumps.push(`${f}:${l ?? ''}`)} folderTree={<i>folders</i>} actions={{ create: (p) => jumps.push(`create ${p}`), dropIn: () => {} }} />
      <ResultsPane project={project} onJump={(l) => jumps.push(`${l.file}:${l.line}`)} />
    </>
  );
}

describe('project view', () => {
  beforeEach(() => localStorage.setItem('wpmu.files.layout.v2', JSON.stringify({ desktop: { files: true, results: true, output: true } })));
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    localStorage.clear();
  });

  it('shows the tree, lists commands and problems, jumps, and a flag switch brings a block in', async () => {
    const jumps: string[] = [];
    render(<View jumps={jumps} />);
    await until(() => button('Create p/gone.minc'));
    await click(button('Create p/gone.minc'));
    expect(jumps).toContain('create p/gone.minc');

    await click(tab(/Commands/));
    expect(container.textContent).toContain('think <b>a</b>');
    await click(button('p/a.minc:1'));
    expect(jumps).toContain('p/a.minc:1');
    const before = tab(/Commands/).textContent;
    expect(before).toContain('(2)');
  });

  it('keeps the editor mounted through every shape and remembers what is open per shape', async () => {
    let mounts = 0;
    function Editor() {
      useEffect(() => void mounts++, []);
      return <textarea aria-label="ed" />;
    }
    const size = (w: number, h: number) =>
      act(() => {
        Object.assign(window, { innerWidth: w, innerHeight: h });
        window.dispatchEvent(new Event('resize'));
      });
    size(1400, 900);
    const inserted: string[] = [];
    render(<AdaptiveWorkbench files="F" editor={<Editor />} results="R" onInsert={(t) => inserted.push(t)} />);
    const layout = () => container.querySelector<HTMLElement>('.wpa')!.dataset;
    expect(layout().layout).toBe('desktop');
    await click(button('Results'));
    size(800, 1100);
    expect(layout().layout).toBe('side');
    await click(button('Results'));
    expect(layout().view).toBe('results');
    size(390, 844);
    expect(layout().layout).toBe('phone');
    expect(layout().view).toBe('edit');
    await click(button('Insert %'));
    expect(inserted).toEqual(['%']);
    size(800, 1100);
    expect(layout().view).toBe('results');
    size(1400, 900);
    expect(button('Results').getAttribute('aria-pressed')).toBe('false');
    expect(mounts).toBe(1);
  });
});
