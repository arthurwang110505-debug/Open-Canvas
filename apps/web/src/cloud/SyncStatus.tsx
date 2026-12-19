import type { CloudSyncInfo } from './CloudSyncContext';

/**
 * The cloud half of the editor's save status, as data. The editor's single status pill
 * combines this with local saving; the honest detail sentences live in the pill's tooltip.
 * Local saving status is shown separately and never depends on any of this.
 */
export interface CloudStatusInfo {
  /** Short phrase appended to the settled local status ('synced', 'offline', …). */
  suffix: string;
  /** The honest detail sentence, shown as the pill tooltip. */
  title: string;
  /** `sign-in` navigates to login (with a return path); `retry` re-runs the sync now. */
  action: 'sign-in' | 'retry' | null;
}

function relativeTime(at: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.round(minutes / 60)} h ago`;
}

export function cloudStatusInfo(
  cloud: CloudSyncInfo | null,
  nowMs: number = Date.now(),
): CloudStatusInfo | null {
  if (!cloud || cloud.phase === 'idle' || cloud.phase === 'starting' || cloud.phase === 'unconfigured') {
    return null;
  }

  if (cloud.phase === 'signed-out') {
    return {
      suffix: 'sign in to sync',
      title: 'Sign in to turn on cloud sync. Until then, your designs stay saved on this device.',
      action: 'sign-in',
    };
  }

  const { status, lastSyncedAt, lastError } = cloud.sync;
  if (status === 'syncing') {
    return {
      suffix: 'syncing…',
      title: 'Changes are also being written to your cloud account.',
      action: null,
    };
  }
  if (status === 'error') {
    return {
      suffix: 'sync paused',
      title: lastError ?? 'Cloud sync paused.',
      action: 'retry',
    };
  }
  if (status === 'offline') {
    return {
      suffix: 'offline',
      title: 'You are offline. Sync resumes when the connection is back; local saving continues.',
      action: null,
    };
  }
  return {
    suffix: 'synced',
    title: lastSyncedAt
      ? `Last cloud sync at ${new Date(lastSyncedAt).toLocaleTimeString()} (${relativeTime(lastSyncedAt, nowMs)}).`
      : 'Cloud sync is on.',
    action: null,
  };
}
