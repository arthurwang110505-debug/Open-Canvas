import { generateId, validateDocument, type DesignDocument } from '@opencanvas/document';

/**
 * Named versions: snapshots of a design saved in this browser, separate from the undo history.
 * They live in localStorage under one key per design, so they survive reloads without an
 * account — and without touching the document schema. Restoring one goes through the normal
 * `document.replace` command, so it is itself one undo step.
 */
export type VersionSource = 'manual' | 'auto' | 'restore-safety';

export interface SavedVersion {
  id: string;
  name: string;
  /** ISO timestamp of when the snapshot was taken. */
  createdAt: string;
  /**
   * `manual` = named by the user (kept until deleted), `auto` = throttled background
   * snapshot (newest few kept), `restore-safety` = backup taken right before a restore.
   */
  source: VersionSource;
  document: DesignDocument;
}

const KEY_PREFIX = 'opencanvas:versions:';
/** Named versions are never auto-pruned; this is the save-time cap the user can act on. */
export const MAX_SAVED_VERSIONS = 20;
/** Auto snapshots keep a rolling window: the newest few, on a slow cadence. */
export const MAX_AUTO_VERSIONS = 10;
/** Restore-safety backups only need to cover the most recent restores. */
export const MAX_SAFETY_VERSIONS = 3;
export const AUTO_SNAPSHOT_MIN_INTERVAL_MS = 10 * 60 * 1000;
export const AUTO_SNAPSHOT_NAME = 'Auto-saved';
export const MAX_VERSION_NAME_LENGTH = 60;

function storageKey(documentId: string): string {
  return `${KEY_PREFIX}${documentId}`;
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function sanitizeVersion(candidate: unknown, documentId: string): SavedVersion | null {
  if (typeof candidate !== 'object' || candidate === null) return null;
  const record = candidate as {
    id?: unknown;
    name?: unknown;
    createdAt?: unknown;
    source?: unknown;
    document?: unknown;
  };
  if (typeof record.id !== 'string' || record.id.length === 0) return null;
  if (typeof record.name !== 'string' || record.name.trim().length === 0) return null;
  if (typeof record.createdAt !== 'string' || Number.isNaN(Date.parse(record.createdAt))) {
    return null;
  }
  const parsed = validateDocument(record.document);
  if (!parsed.ok || parsed.value.id !== documentId) return null;
  const source: VersionSource =
    record.source === 'auto' || record.source === 'restore-safety' ? record.source : 'manual';
  return {
    id: record.id,
    name: record.name.trim().slice(0, MAX_VERSION_NAME_LENGTH),
    createdAt: record.createdAt,
    source,
    document: parsed.value,
  };
}

/** Newest-first window: named versions are kept, auto and safety versions roll over. */
function pruneVersions(versions: SavedVersion[]): SavedVersion[] {
  const kept: SavedVersion[] = [];
  let auto = 0;
  let safety = 0;
  for (const version of versions) {
    if (version.source === 'auto') {
      auto += 1;
      if (auto > MAX_AUTO_VERSIONS) continue;
    }
    if (version.source === 'restore-safety') {
      safety += 1;
      if (safety > MAX_SAFETY_VERSIONS) continue;
    }
    kept.push(version);
  }
  return kept;
}

/** The saved versions for one design, newest first. Corrupt entries are dropped. */
export function listVersions(
  documentId: string,
  storage: Storage | null = defaultStorage(),
): SavedVersion[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(storageKey(documentId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => sanitizeVersion(entry, documentId))
      .filter((entry): entry is SavedVersion => entry !== null)
      // Ties keep insertion order (the list is persisted newest-first) so same-millisecond
      // saves stay deterministic.
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

function persist(documentId: string, versions: SavedVersion[], storage: Storage | null): boolean {
  if (!storage) return false;
  try {
    storage.setItem(storageKey(documentId), JSON.stringify(versions));
    return true;
  } catch {
    // Quota or private mode: the snapshot simply is not kept.
    return false;
  }
}

/**
 * Saves the current document as a named version. Returns the version, or `null` when the name
 * is empty, the cap is reached, or storage refuses the write.
 */
export function saveVersion(
  document: DesignDocument,
  name: string,
  storage: Storage | null = defaultStorage(),
): SavedVersion | null {
  const trimmed = name.trim().slice(0, MAX_VERSION_NAME_LENGTH);
  if (trimmed.length === 0) return null;
  const existing = listVersions(document.id, storage);
  const named = existing.filter((version) => version.source === 'manual').length;
  if (named >= MAX_SAVED_VERSIONS) return null;
  const version: SavedVersion = {
    id: generateId('version'),
    name: trimmed,
    createdAt: new Date().toISOString(),
    source: 'manual',
    document,
  };
  if (!persist(document.id, [version, ...existing], storage)) return null;
  return version;
}

/**
 * Best-effort background snapshot, at most one per `AUTO_SNAPSHOT_MIN_INTERVAL_MS` per design.
 * Failing silently is acceptable here: it is a bonus layer on top of autosave and named
 * versions, and a quota-full browser simply keeps fewer snapshots.
 */
export function maybeAutoSnapshot(
  document: DesignDocument,
  options: { now?: Date; storage?: Storage | null } = {},
): SavedVersion | null {
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  const now = options.now ?? new Date();
  const existing = listVersions(document.id, storage);
  const latestAuto = existing.find((version) => version.source === 'auto');
  if (
    latestAuto &&
    now.getTime() - Date.parse(latestAuto.createdAt) < AUTO_SNAPSHOT_MIN_INTERVAL_MS
  ) {
    return null;
  }
  const version: SavedVersion = {
    id: generateId('version'),
    name: AUTO_SNAPSHOT_NAME,
    createdAt: now.toISOString(),
    source: 'auto',
    document,
  };
  if (!persist(document.id, pruneVersions([version, ...existing]), storage)) return null;
  return version;
}

/**
 * Durable backup taken right before a restore replaces the working document, so the state
 * being left behind survives even after the undo history is gone (e.g. after a reload).
 */
export function saveSafetyVersion(
  document: DesignDocument,
  label: string,
  storage: Storage | null = defaultStorage(),
): SavedVersion | null {
  const name = `Before ${label}`.trim().slice(0, MAX_VERSION_NAME_LENGTH);
  if (name.length === 0) return null;
  const version: SavedVersion = {
    id: generateId('version'),
    name,
    createdAt: new Date().toISOString(),
    source: 'restore-safety',
    document,
  };
  if (!persist(document.id, pruneVersions([version, ...listVersions(document.id, storage)]), storage)) {
    return null;
  }
  return version;
}

/** Removes one saved version. Returns true when something was removed. */
export function deleteVersion(
  documentId: string,
  versionId: string,
  storage: Storage | null = defaultStorage(),
): boolean {
  const existing = listVersions(documentId, storage);
  const remaining = existing.filter((version) => version.id !== versionId);
  if (remaining.length === existing.length) return false;
  return persist(documentId, remaining, storage);
}
