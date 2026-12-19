// Shared bits of the capability and seam tests: mount the panel, find buttons and menu items.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FilesPanel, type FilesPanelProps } from '../../src/files/FilesPanel';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 1))));
};

export const DROPDOWNS = ['File actions', 'Go to', 'View', 'Places', 'Editor actions'];

export function mounter() {
  let host: HTMLDivElement;
  let root: Root;
  return {
    start() {
      host = document.createElement('div');
      document.body.append(host);
      root = createRoot(host);
      sessionStorage.clear();
    },
    stop() {
      act(() => root.unmount());
      host.remove();
      document.body.querySelectorAll('.wpf-menu').forEach((m) => m.remove());
    },
    get host() {
      return host;
    },
    async mount(props: FilesPanelProps) {
      act(() => root.render(<FilesPanel {...props} />));
      await settle();
    },
    labels(): string[] {
      return [...host.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') ?? b.textContent ?? '');
    },
    has(label: string): boolean {
      return this.labels().some((l) => l === label || l.startsWith(`${label} (`));
    },
    async click(label: string, last = false) {
      const all = [...host.querySelectorAll('button')];
      const b = (last ? all.reverse() : all).find((x) => (x.getAttribute('aria-label') ?? x.querySelector('.wpf-name')?.textContent ?? x.textContent)?.trim() === label);
      if (!b) throw new Error(`no button ${label}: ${this.labels()}`);
      act(() => b.click());
      await settle();
    },
    /** Opens one of the toolbar's dropdowns ("File actions", "Go to", "View", "Places", "Editor actions") and returns what it lists. */
    async openMenu(opener = 'File actions'): Promise<string[]> {
      await this.click(opener);
      return this.menu();
    },
    /** Chooses an item of a dropdown by its label (a start of it is enough); without an opener, the first dropdown that has it. */
    async pick(label: string, opener?: string) {
      for (const o of opener ? [opener] : DROPDOWNS) {
        const b = [...host.querySelectorAll<HTMLButtonElement>('button')].find((x) => x.getAttribute('aria-label') === o);
        if (!b) continue;
        act(() => b.click());
        await settle();
        const it = [...document.body.querySelectorAll<HTMLElement>('[role^=menuitem]')].find((e) => (e.querySelector('.wpf-menu-label')?.textContent ?? '').startsWith(label));
        if (it) {
          act(() => it.click());
          await settle();
          return;
        }
        act(() => void document.body.querySelector<HTMLElement>('.wpf-menu')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
        await settle();
      }
      throw new Error(`no menu item ${label}`);
    },
    async rightClick(el: Element) {
      act(() => void el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 })));
      await settle();
    },
    menu(): string[] {
      return [...document.body.querySelectorAll<HTMLElement>('[role^=menuitem] .wpf-menu-label')].map((e) => e.textContent ?? '');
    },
    row(path: string): HTMLElement {
      return host.querySelector<HTMLElement>(`[data-path="${path}"]`)!;
    },
  };
}
