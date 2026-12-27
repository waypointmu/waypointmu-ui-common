import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TransferStrip, formatBytes } from '../src/components/session/TransferStrip';
import { TRANSFER_LINGER_MS, applyTransfer, resetTransfers, useTransfers } from '../src/state/transfer';
import { useUi } from '../src/state/stores';
import type { PackageTransfer } from '../src/api/mudlet';
import type { EngineAPI } from '../src/api/types';

const base: PackageTransfer = { session: 's1', world: 'w', stage: 'downloading', name: 'core 1.2.0', n: 2, of: 3, done: 512 * 1024, total: 2 * 1024 * 1024, canCancel: true };
const ops: string[] = [];

beforeEach(() => {
  resetTransfers();
  ops.length = 0;
  useUi.setState({ engine: { packageTransferOp: (s: string, op: string) => (ops.push(`${s} ${op}`), Promise.resolve()) } as unknown as EngineAPI });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the package download strip', () => {
  it('shows the package, how far it is and Cancel', () => {
    render(<TransferStrip sessionId="s1" />);
    act(() => applyTransfer(base));
    expect(screen.getByText('core 1.2.0 (2 of 3)')).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('25');
    expect(screen.getByText('512 KB of 2.0 MB')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel package download' }));
    expect(ops).toEqual(['s1 cancel']);
  });

  it('gives no percentage without the sizes', () => {
    render(<TransferStrip sessionId="s1" />);
    act(() => applyTransfer({ ...base, total: 0 }));
    expect(screen.getByRole('progressbar').hasAttribute('aria-valuenow')).toBe(false);
  });

  it('keeps a failure until dismissed, with Retry', () => {
    vi.useFakeTimers();
    render(<TransferStrip sessionId="s1" />);
    act(() => applyTransfer({ session: 's1', world: 'w', stage: 'failed', done: 0, total: 0, message: 'Packages not installed: the server timed out.', canRetry: true }));
    act(() => vi.advanceTimersByTime(TRANSFER_LINGER_MS * 10));
    expect(screen.getByText('Packages not installed: the server timed out.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry package download' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss package download failure' }));
    expect(ops).toEqual(['s1 retry', 's1 dismiss']);
  });

  it('goes away when done, and the status message after a while', () => {
    vi.useFakeTimers();
    const { container } = render(<TransferStrip sessionId="s1" />);
    act(() => applyTransfer(base));
    act(() => applyTransfer({ session: 's1', world: 'w', stage: 'installed', done: 0, total: 0, message: 'Packages installed.' }));
    expect(container.firstChild).toBeNull();
    expect(useTransfers.getState().bySession.s1?.message).toBe('Packages installed.');
    act(() => vi.advanceTimersByTime(TRANSFER_LINGER_MS));
    expect(useTransfers.getState().bySession.s1).toBeUndefined();
  });

  it('formats bytes', () => {
    expect([formatBytes(10), formatBytes(1536), formatBytes(200 * 1024 * 1024)]).toEqual(['10 B', '1.5 KB', '200 MB']);
  });
});
