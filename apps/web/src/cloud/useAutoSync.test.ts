import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { notifyLocalChange } from './syncSignals';
import { useAutoSync } from './useAutoSync';

function deferred() {
  let resolve!: () => void;
  let reject!: (cause?: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flush() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

describe('useAutoSync', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  it('runs a first sync when enabled and nothing when disabled', async () => {
    const enabledRun = vi.fn(() => Promise.resolve());
    const disabledRun = vi.fn(() => Promise.resolve());
    const { unmount } = renderHook(() => useAutoSync({ enabled: true, runSync: enabledRun }));
    renderHook(() => useAutoSync({ enabled: false, runSync: disabledRun }));
    await flush();
    expect(enabledRun).toHaveBeenCalledTimes(1);
    expect(disabledRun).not.toHaveBeenCalled();
    unmount();
  });

  it('debounces local changes into one pass', async () => {
    const runSync = vi.fn(() => Promise.resolve());
    renderHook(() => useAutoSync({ enabled: true, runSync, debounceMs: 5_000 }));
    await flush();
    expect(runSync).toHaveBeenCalledTimes(1);

    await act(async () => {
      notifyLocalChange();
      notifyLocalChange();
      notifyLocalChange();
      await vi.advanceTimersByTimeAsync(4_999);
    });
    expect(runSync).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2);
    });
    expect(runSync).toHaveBeenCalledTimes(2);
  });

  it('never runs two syncs at once and coalesces queued triggers', async () => {
    const gates = [deferred(), deferred(), deferred()];
    let concurrent = 0;
    let maxConcurrent = 0;
    let call = 0;
    const runSync = vi.fn(() => {
      concurrent += 1;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      const gate = gates[call]!;
      call += 1;
      return gate.promise.then(() => {
        concurrent -= 1;
      });
    });
    renderHook(() => useAutoSync({ enabled: true, runSync, debounceMs: 5_000 }));
    await flush();
    expect(runSync).toHaveBeenCalledTimes(1);

    // Two triggers while the first run is still in flight.
    await act(async () => {
      notifyLocalChange();
      await vi.advanceTimersByTimeAsync(5_000);
      notifyLocalChange();
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(runSync).toHaveBeenCalledTimes(1);

    await act(async () => {
      gates[0]!.resolve();
      await vi.advanceTimersByTimeAsync(0);
    });
    // Exactly one follow-up pass for the coalesced triggers.
    expect(runSync).toHaveBeenCalledTimes(2);
    expect(maxConcurrent).toBe(1);

    await act(async () => {
      gates[1]!.resolve();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(runSync).toHaveBeenCalledTimes(2);
  });

  it('retries failures with exponential backoff', async () => {
    const runSync = vi.fn(() => Promise.reject(new Error('nope')));
    const { result } = renderHook(() => useAutoSync({ enabled: true, runSync }));
    await flush();
    expect(runSync).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('error');
    expect(result.current.lastError).toBe('nope');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(29_999);
    });
    expect(runSync).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2);
    });
    expect(runSync).toHaveBeenCalledTimes(2);

    // Second failure doubles the delay: nothing at +30 s after run 2, the retry lands
    // around +60 s instead.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(35_000);
    });
    expect(runSync).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(35_000);
    });
    expect(runSync).toHaveBeenCalledTimes(3);
  });

  it('runs periodic passes and clears everything on unmount', async () => {
    const runSync = vi.fn(() => Promise.resolve());
    const { unmount } = renderHook(() => useAutoSync({ enabled: true, runSync, intervalMs: 10_000 }));
    await flush();
    expect(runSync).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(runSync).toHaveBeenCalledTimes(2);
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(runSync).toHaveBeenCalledTimes(2);
  });

  it('syncNow runs immediately and resets backoff', async () => {
    const runSync = vi.fn(() => Promise.resolve());
    const { result } = renderHook(() => useAutoSync({ enabled: true, runSync }));
    await flush();
    act(() => {
      result.current.syncNow();
    });
    await flush();
    expect(runSync).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('idle');
    expect(result.current.lastSyncedAt).not.toBeNull();
  });

  it('reports offline and skips syncing until the network returns', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    const runSync = vi.fn(() => Promise.resolve());
    const { result } = renderHook(() => useAutoSync({ enabled: true, runSync }));
    await flush();
    expect(runSync).not.toHaveBeenCalled();
    expect(result.current.status).toBe('offline');

    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(runSync).toHaveBeenCalledTimes(1);
  });
});
