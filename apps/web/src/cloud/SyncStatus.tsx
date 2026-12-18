import { CloudCheck, CloudOff, LoaderCircle, TriangleAlert } from 'lucide-react';

import { navigate } from '../router';
import { useCloudSync } from './CloudSyncContext';
import { rememberLoginNext } from './loginReturn';

function relativeTime(at: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.round(minutes / 60)} h ago`;
}

/**
 * The cloud half of the editor's save status: "Sign in to sync" while signed out (with a
 * return path back to this page), then honest auto-sync status — syncing, saved, offline,
 * or paused with a retry. Local saving status is shown separately and never depends on
 * any of this.
 */
export function CloudSaveStatus({ now = () => Date.now() }: { now?: () => number }) {
  const cloud = useCloudSync();
  if (!cloud || cloud.phase === 'idle' || cloud.phase === 'starting' || cloud.phase === 'unconfigured') {
    return null;
  }

  if (cloud.phase === 'signed-out') {
    return (
      <button
        type="button"
        className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        title="Sign in to turn on cloud sync. Until then, your designs stay saved on this device."
        onClick={() => {
          rememberLoginNext(window.location.hash);
          navigate({ name: 'login' });
        }}
      >
        <CloudOff className="size-3.5" aria-hidden="true" />
        Sign in to sync
      </button>
    );
  }

  const { status, lastSyncedAt, lastError, syncNow } = cloud.sync;
  if (status === 'syncing') {
    return (
      <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
        <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
        Syncing to cloud…
      </span>
    );
  }
  if (status === 'error') {
    return (
      <button
        type="button"
        className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        title={lastError ?? 'Cloud sync paused.'}
        onClick={syncNow}
      >
        <TriangleAlert className="size-3.5" aria-hidden="true" />
        Sync paused — retry
      </button>
    );
  }
  if (status === 'offline') {
    return (
      <span
        className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground"
        title="You are offline. Sync resumes when the connection is back; local saving continues."
      >
        <CloudOff className="size-3.5" aria-hidden="true" />
        Offline — saves stay on this device
      </span>
    );
  }
  return (
    <span
      className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground"
      title={lastSyncedAt ? `Last cloud sync at ${new Date(lastSyncedAt).toLocaleTimeString()}` : 'Cloud sync is on.'}
    >
      <CloudCheck className="size-3.5" aria-hidden="true" />
      {lastSyncedAt ? `Saved to cloud ${relativeTime(lastSyncedAt, now())}` : 'Cloud sync on'}
    </span>
  );
}
