import { useCallback, useEffect, useRef, useState } from 'react';

import { onLocalChange } from './syncSignals';

export type AutoSyncStatus = 'idle' | 'syncing' | 'error' | 'offline';

export interface AutoSyncState {
  status: AutoSyncStatus;
  /** Epoch ms of the last completed sync, or null if none ran yet. */
  lastSyncedAt: number | null;
  lastError: string | null;
}

export interface AutoSyncApi extends AutoSyncState {
  /** Runs a sync now (retry button). */
  syncNow: () => void;
}

export interface AutoSyncOptions {
  /** Only true while a cloud is configured and the user is signed in. */
  enabled: boolean;
  /** Performs one full sync; must reject (or throw) when it failed. */
  runSync: () => Promise<void>;
  /** Quiet window after a local change before pushing. */
  debounceMs?: number;
  /** Catch-all bidirectional pass. */
  intervalMs?: number;
}

const RETRY_FLOOR_MS = 30_000;
const RETRY_CAP_MS = 600_000;

/**
 * Continuous cloud sync while signed in: a debounced pass after every local save, a
 * periodic bidirectional pass, and passes after tab focus or network recovery. Runs are
 * single-flight — triggers during a run coalesce into one follow-up pass — and failures
 * back off quietly instead of nagging. Local saving never waits for any of this.
 */
export function useAutoSync(options: AutoSyncOptions): AutoSyncApi {
  const { enabled, runSync, debounceMs = 5_000, intervalMs = 180_000 } = options;
  const [state, setState] = useState<AutoSyncState>({
    status: 'idle',
    lastSyncedAt: null,
    lastError: null,
  });

  const runSyncRef = useRef(runSync);
  const running = useRef(false);
  const pending = useRef(false);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backoffMs = useRef(RETRY_FLOOR_MS);

  useEffect(() => {
    runSyncRef.current = runSync;
  }, [runSync]);

  const perform = useCallback(async function run(): Promise<void> {
    if (running.current) {
      pending.current = true;
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setState((current) => ({ ...current, status: 'offline' }));
      return;
    }
    running.current = true;
    setState((current) => ({ ...current, status: 'syncing' }));
    try {
      await runSyncRef.current();
      running.current = false;
      backoffMs.current = RETRY_FLOOR_MS;
      setState({ status: 'idle', lastSyncedAt: Date.now(), lastError: null });
    } catch (cause) {
      running.current = false;
      const message = cause instanceof Error ? cause.message : String(cause);
      setState((current) => ({ ...current, status: 'error', lastError: message }));
      if (retryTimer.current) clearTimeout(retryTimer.current);
      retryTimer.current = setTimeout(() => {
        retryTimer.current = null;
        void run();
      }, backoffMs.current);
      backoffMs.current = Math.min(backoffMs.current * 2, RETRY_CAP_MS);
    }
    if (pending.current) {
      pending.current = false;
      void run();
    }
  }, []);

  const syncNow = useCallback(() => {
    pending.current = false;
    if (retryTimer.current) {
      clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
    backoffMs.current = RETRY_FLOOR_MS;
    void perform();
  }, [perform]);

  // Debounced pass after every landed local save.
  useEffect(() => {
    if (!enabled) return;
    return onLocalChange(() => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      debounceTimer.current = setTimeout(() => {
        debounceTimer.current = null;
        void perform();
      }, debounceMs);
    });
  }, [enabled, perform, debounceMs]);

  // Periodic catch-all pass (renames, deletes, other devices' changes).
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => {
      void perform();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [enabled, perform, intervalMs]);

  // First pass on enable (sign-in), then passes on tab focus and network recovery.
  useEffect(() => {
    if (!enabled) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') void perform();
    };
    const onOnline = () => void perform();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    // Deferred one tick so state updates land outside the effect body.
    void Promise.resolve().then(() => perform());
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
  }, [enabled, perform]);

  return { ...state, syncNow };
}
