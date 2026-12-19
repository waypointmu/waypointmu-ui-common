// The gutter of findings in the real editor: one mark per line, the worst finding's kind, all messages on hover.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CodeArea from '../../src/files/CodeArea';
import type { Finding } from '../../src/files/extensions';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const hosts: HTMLElement[] = [];
afterEach(() => hosts.splice(0).forEach((h) => h.remove()));

async function show(findings: Finding[] | undefined) {
  const host = document.body.appendChild(document.createElement('div'));
  hosts.push(host);
  const root = createRoot(host);
  const el = (f?: Finding[]) => <CodeArea id={1} open={[1]} value={'one\ntwo\nthree\n'} typeId="text" ariaLabel="Contents" onChange={() => {}} findings={f} />;
  await act(async () => root.render(el(findings)));
  await vi.waitFor(() => expect(host.querySelector('.cm-content')).not.toBeNull());
  return { host, again: (f?: Finding[]) => act(async () => root.render(el(f))) };
}

describe('the findings gutter', () => {
  it('marks each line once, with the worst kind and every message', async () => {
    const { host } = await show([
      { severity: 'warning', message: 'w one', line: 2 },
      { severity: 'error', message: 'e two', line: 2 },
      { severity: 'info', message: 'i', line: 3 },
    ]);
    await vi.waitFor(() => expect(host.querySelectorAll('.wpf-find').length).toBe(2));
    const marks = [...host.querySelectorAll<HTMLElement>('.wpf-find')];
    expect(marks[0].className).toContain('wpf-find-error');
    expect(marks[0].title).toBe('w one\ne two');
    expect(marks[0].getAttribute('aria-label')).toBe('error: w one\ne two');
    expect(marks[1].className).toContain('wpf-find-info');
    expect(host.querySelectorAll('.cm-line.wpf-line-error').length).toBe(1);
  });

  it('follows the list, and a line 0 finding goes on the first line', async () => {
    const { host, again } = await show([{ severity: 'error', message: 'top', line: 0 }]);
    await vi.waitFor(() => expect(host.querySelectorAll('.wpf-find').length).toBe(1));
    await again([]);
    await vi.waitFor(() => expect(host.querySelectorAll('.wpf-find').length).toBe(0));
    await again(undefined);
    expect(host.querySelectorAll('.wpf-line-error').length).toBe(0);
  });
});
