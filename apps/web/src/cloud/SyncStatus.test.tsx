import { describe, expect, it } from 'vitest';

import type { CloudSyncInfo } from './CloudSyncContext';
import { cloudStatusInfo } from './SyncStatus';

function sync(
  over: Partial<{ status: string; lastSyncedAt: number | null; lastError: string | null }> = {},
): CloudSyncInfo {
  return {
    phase: 'signed-in',
    account: 'you@example.com',
    sync: {
      status: over.status ?? 'idle',
      lastSyncedAt: over.lastSyncedAt ?? null,
      lastError: over.lastError ?? null,
      syncNow: () => undefined,
    } as never,
  };
}

function signedOut(): CloudSyncInfo {
  return { phase: 'signed-out', account: null, sync: {} as never };
}

describe('cloudStatusInfo', () => {
  it('stays invisible without a cloud (local status stands alone)', () => {
    expect(cloudStatusInfo(null)).toBeNull();
    expect(cloudStatusInfo({ phase: 'unconfigured', account: null, sync: {} as never })).toBeNull();
    expect(cloudStatusInfo({ phase: 'starting', account: null, sync: {} as never })).toBeNull();
  });

  it('asks for sign-in with the honest sentence and an action', () => {
    const info = cloudStatusInfo(signedOut())!;
    expect(info.suffix).toBe('sign in to sync');
    expect(info.title).toBe(
      'Sign in to turn on cloud sync. Until then, your designs stay saved on this device.',
    );
    expect(info.action).toBe('sign-in');
  });

  it('describes syncing, paused, offline, and synced states honestly', () => {
    const syncing = cloudStatusInfo(sync({ status: 'syncing' }))!;
    expect(syncing.suffix).toBe('syncing…');
    expect(syncing.action).toBeNull();

    const paused = cloudStatusInfo(
      sync({ status: 'error', lastError: 'The network cut out.' }),
    )!;
    expect(paused.suffix).toBe('sync paused');
    expect(paused.title).toBe('The network cut out.');
    expect(paused.action).toBe('retry');

    const offline = cloudStatusInfo(sync({ status: 'offline' }))!;
    expect(offline.suffix).toBe('offline');
    expect(offline.title).toBe(
      'You are offline. Sync resumes when the connection is back; local saving continues.',
    );
    expect(offline.action).toBeNull();

    const synced = cloudStatusInfo(
      sync({ status: 'idle', lastSyncedAt: Date.parse('2026-12-12T10:00:00.000Z') }),
      Date.parse('2026-12-12T10:05:00.000Z'),
    )!;
    expect(synced.suffix).toBe('synced');
    expect(synced.title).toContain('Last cloud sync at');
    expect(synced.action).toBeNull();

    const on = cloudStatusInfo(sync({ status: 'idle' }))!;
    expect(on.title).toBe('Cloud sync is on.');
  });
});
