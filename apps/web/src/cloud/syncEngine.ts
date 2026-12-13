import { cloneDocumentAs, err, ok, type Result } from '@opencanvas/document';
import type { ProjectStore, ProjectSummary } from '@opencanvas/storage';

/**
 * Syncs two project stores: the local (IndexedDB) one and the user's cloud one.
 *
 * The rules are deliberately small and lossless. Every project compares the moment it was
 * last synced with the `updatedAt` of each side:
 *
 * - changed on one side only → that side wins and overwrites the other;
 * - changed on both sides → the local version stays in place and the cloud version is
 *   preserved locally under "(conflicted copy)" before local is pushed up — no version is
 *   ever destroyed by a sync;
 * - deleted on one side, untouched on the other → the deletion propagates;
 * - deleted on one side, modified on the other → the modification wins (work beats deletion).
 */

/** Per-project sync bookkeeping, kept on the device (never inside the document). */
export interface SyncStateStore {
  /** The `updatedAt` of the project version that both sides shared at the last sync. */
  lastSyncedAt(projectId: string): string | null;
  /** Records the version stamp both sides now agree on (not the wall-clock time). */
  markSynced(projectId: string, version: string): void;
  forget(projectId: string): void;
}

export interface SyncReport {
  /** Local projects uploaded (created or updated). */
  pushed: string[];
  /** Cloud projects downloaded (created or updated). */
  pulled: string[];
  /** Both sides changed: the cloud version was kept locally as a conflicted copy. */
  conflicts: string[];
  /** Removed locally because the cloud copy was deleted. */
  deletedLocally: string[];
  /** Removed from the cloud because the local copy was deleted. */
  deletedRemotely: string[];
}

export interface SyncOptions {
  local: ProjectStore;
  cloud: ProjectStore;
  state: SyncStateStore;
  now?: () => Date;
}

export interface SyncFailure {
  code: 'sync-failed';
  message: string;
  cause?: unknown;
}

function syncFailure(message: string, cause?: unknown): SyncFailure {
  return { code: 'sync-failed', message, ...(cause !== undefined ? { cause } : {}) };
}

export function createMemorySyncStateStore(): SyncStateStore {
  const entries = new Map<string, string>();
  return {
    lastSyncedAt: (projectId) => entries.get(projectId) ?? null,
    markSynced: (projectId, syncedAt) => {
      entries.set(projectId, syncedAt);
    },
    forget: (projectId) => {
      entries.delete(projectId);
    },
  };
}

const STORAGE_KEY = 'opencanvas.sync-state';

/** Survives reloads so the first sync after opening the app is still incremental. */
export function createLocalStorageSyncStateStore(
  storage: Pick<Storage, 'getItem' | 'setItem'> = globalThis.localStorage,
): SyncStateStore {
  const read = (): Record<string, string> => {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return {};
    try {
      const parsed: unknown = JSON.parse(raw);
      return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, string>) : {};
    } catch {
      return {};
    }
  };
  return {
    lastSyncedAt: (projectId) => read()[projectId] ?? null,
    markSynced: (projectId, syncedAt) => {
      const entries = read();
      entries[projectId] = syncedAt;
      storage.setItem(STORAGE_KEY, JSON.stringify(entries));
    },
    forget: (projectId) => {
      const entries = read();
      delete entries[projectId];
      storage.setItem(STORAGE_KEY, JSON.stringify(entries));
    },
  };
}

/** Copies one project's document and asset blobs from `source` to `target` verbatim. */
async function copyProject(
  source: ProjectStore,
  target: ProjectStore,
  projectId: string,
): Promise<SyncFailure | null> {
  const loaded = await source.load(projectId);
  if (!loaded.ok) return syncFailure(loaded.error.message, loaded.error.cause);
  const saved = await target.save(loaded.value);
  if (!saved.ok) return syncFailure(saved.error.message, saved.error.cause);
  const sourceBlobs = source.assetBlobStore(projectId);
  const targetBlobs = target.assetBlobStore(projectId);
  for (const assetId of await sourceBlobs.keys()) {
    const blob = await sourceBlobs.get(assetId);
    if (blob) await targetBlobs.put(assetId, blob);
  }
  // Assets deleted on the source side should not linger on the target.
  const keep = new Set(await sourceBlobs.keys());
  for (const assetId of await targetBlobs.keys()) {
    if (!keep.has(assetId)) await targetBlobs.delete(assetId);
  }
  return null;
}

/** True when `updatedAt` moved past the last successful sync of that project. */
function changedSince(updatedAt: string, lastSyncedAt: string | null): boolean {
  return lastSyncedAt === null || updatedAt > lastSyncedAt;
}

export async function syncProjectStores(
  options: SyncOptions,
): Promise<Result<SyncReport, SyncFailure>> {
  const { local, cloud, state } = options;
  const now = options.now ?? (() => new Date());

  const localList = await local.list();
  if (!localList.ok) return err(syncFailure(localList.error.message, localList.error.cause));
  const cloudList = await cloud.list();
  if (!cloudList.ok) return err(syncFailure(cloudList.error.message, cloudList.error.cause));

  const byId = (list: readonly ProjectSummary[]): Map<string, ProjectSummary> =>
    new Map(list.map((project) => [project.id, project]));
  const localById = byId(localList.value);
  const cloudById = byId(cloudList.value);

  const report: SyncReport = {
    pushed: [],
    pulled: [],
    conflicts: [],
    deletedLocally: [],
    deletedRemotely: [],
  };
  const ids = [...new Set([...localById.keys(), ...cloudById.keys()])].sort();

  for (const projectId of ids) {
    const localEntry = localById.get(projectId);
    const cloudEntry = cloudById.get(projectId);
    const last = state.lastSyncedAt(projectId);

    if (localEntry && !cloudEntry) {
      if (last && !changedSince(localEntry.updatedAt, last)) {
        // Synced before and untouched here: the cloud copy was deleted, so it goes here too.
        const removed = await local.remove(projectId);
        if (!removed.ok) return err(syncFailure(removed.error.message, removed.error.cause));
        state.forget(projectId);
        report.deletedLocally.push(projectId);
        continue;
      }
      // New here (or edited after the cloud copy disappeared): keep the work and upload it.
      const failure = await copyProject(local, cloud, projectId);
      if (failure) return err(failure);
      state.markSynced(projectId, localEntry.updatedAt);
      report.pushed.push(projectId);
      continue;
    }

    if (!localEntry && cloudEntry) {
      if (last && !changedSince(cloudEntry.updatedAt, last)) {
        // Deleted here and untouched in the cloud: propagate the deletion.
        const removed = await cloud.remove(projectId);
        if (!removed.ok) return err(syncFailure(removed.error.message, removed.error.cause));
        state.forget(projectId);
        report.deletedRemotely.push(projectId);
        continue;
      }
      const failure = await copyProject(cloud, local, projectId);
      if (failure) return err(failure);
      state.markSynced(projectId, cloudEntry.updatedAt);
      report.pulled.push(projectId);
      continue;
    }

    if (!localEntry || !cloudEntry) continue;

    const localChanged = changedSince(localEntry.updatedAt, last);
    const cloudChanged = changedSince(cloudEntry.updatedAt, last);
    if (!localChanged && !cloudChanged) continue;

    if (localChanged && !cloudChanged) {
      const failure = await copyProject(local, cloud, projectId);
      if (failure) return err(failure);
      state.markSynced(projectId, localEntry.updatedAt);
      report.pushed.push(projectId);
      continue;
    }

    if (!localChanged && cloudChanged) {
      const failure = await copyProject(cloud, local, projectId);
      if (failure) return err(failure);
      state.markSynced(projectId, cloudEntry.updatedAt);
      report.pulled.push(projectId);
      continue;
    }

    // Both sides changed since the last sync: keep the local version in place, preserve the
    // cloud version as a local "(conflicted copy)" under a fresh id, then upload local.
    const cloudDoc = await cloud.load(projectId);
    if (!cloudDoc.ok) return err(syncFailure(cloudDoc.error.message, cloudDoc.error.cause));
    const preserved = cloneDocumentAs(cloudDoc.value, {
      name: `${cloudDoc.value.name} (conflicted copy)`,
      now: now(),
    });
    const saved = await local.save(preserved);
    if (!saved.ok) return err(syncFailure(saved.error.message, saved.error.cause));
    const cloudBlobs = cloud.assetBlobStore(projectId);
    const copyBlobs = local.assetBlobStore(preserved.id);
    for (const assetId of await cloudBlobs.keys()) {
      const blob = await cloudBlobs.get(assetId);
      if (blob) await copyBlobs.put(assetId, blob);
    }
    const failure = await copyProject(local, cloud, projectId);
    if (failure) return err(failure);
    state.markSynced(projectId, localEntry.updatedAt);
    report.conflicts.push(projectId);
    report.pushed.push(projectId);
  }

  return ok(report);
}
