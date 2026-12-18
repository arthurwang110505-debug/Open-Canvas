import type { DesignDocument } from '@opencanvas/document';

import type { SavedVersion, VersionSource } from '../editor/versions';

/**
 * Cloud archive for version snapshots. Local history keeps a working set; the archive keeps
 * the durable copy in Firestore (chunked documents on the free Spark plan — no Firebase
 * Storage). Cloud retention is its own policy: previously archived versions outlive local
 * pruning, so a lost device or a tidied-up browser does not erase the past.
 */
export interface CloudVersionMeta {
  id: string;
  name: string;
  createdAt: string;
  source: VersionSource;
}

export interface VersionArchive {
  /** Archived versions of one project, newest first. */
  list(projectId: string): Promise<CloudVersionMeta[]>;
  /** Uploads one snapshot (idempotent per version id). */
  upload(projectId: string, version: SavedVersion): Promise<void>;
  /** Reads one archived snapshot back, or null when missing or unreadable. */
  download(projectId: string, versionId: string): Promise<DesignDocument | null>;
  /** Removes one archived snapshot. */
  remove(projectId: string, versionId: string): Promise<void>;
}

/** Cloud retention bounds: generous enough to be an archive, bounded enough to be affordable. */
export const CLOUD_MAX_AUTO_VERSIONS = 30;
export const CLOUD_MAX_MANUAL_VERSIONS = 20;
export const CLOUD_MAX_SAFETY_VERSIONS = 10;
/** Uploads per project per sync pass, so a large backlog spreads over several passes. */
export const MAX_UPLOADS_PER_PASS = 8;

/** Remembers what was already reconciled so unchanged projects cost no Firestore reads. */
export class VersionArchiveSyncState {
  private readonly signatures = new Map<string, string>();
  private readonly knownIds = new Map<string, Set<string>>();

  isUpToDate(projectId: string, signature: string): boolean {
    return this.signatures.get(projectId) === signature && this.knownIds.has(projectId);
  }

  known(projectId: string): ReadonlySet<string> {
    return this.knownIds.get(projectId) ?? new Set();
  }

  record(projectId: string, signature: string, ids: ReadonlySet<string>): void {
    this.signatures.set(projectId, signature);
    this.knownIds.set(projectId, new Set(ids));
  }
}

/**
 * Archive eviction: newest-first per source within cloud caps. Local pruning never deletes
 * cloud copies — only these caps do, oldest first.
 */
export function cloudEvictions(cloud: readonly CloudVersionMeta[]): string[] {
  const caps: Record<VersionSource, number> = {
    auto: CLOUD_MAX_AUTO_VERSIONS,
    manual: CLOUD_MAX_MANUAL_VERSIONS,
    'restore-safety': CLOUD_MAX_SAFETY_VERSIONS,
  };
  const seen: Record<VersionSource, number> = { auto: 0, manual: 0, 'restore-safety': 0 };
  const newestFirst = [...cloud].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const evict: string[] = [];
  for (const meta of newestFirst) {
    seen[meta.source] += 1;
    if (seen[meta.source] > caps[meta.source]) evict.push(meta.id);
  }
  return evict;
}

export interface VersionArchiveSyncReport {
  uploaded: string[];
  removed: string[];
  /** True when nothing changed since the last reconcile and no Firestore call was made. */
  skipped: boolean;
}

/**
 * One reconcile of a project's archive: upload snapshots the cloud is missing (bounded per
 * pass), then enforce cloud retention. Best-effort by design — a failure here never blocks
 * project sync or the editor; the next pass tries again.
 */
export async function syncVersionArchive(options: {
  archive: VersionArchive;
  projectId: string;
  versions: readonly SavedVersion[];
  state: VersionArchiveSyncState;
  maxUploadsPerPass?: number;
}): Promise<VersionArchiveSyncReport> {
  const { archive, projectId, versions, state } = options;
  const maxUploads = options.maxUploadsPerPass ?? MAX_UPLOADS_PER_PASS;
  const signature = versions.map((version) => version.id).join('\n');
  if (state.isUpToDate(projectId, signature)) {
    return { uploaded: [], removed: [], skipped: true };
  }

  const cloud = await archive.list(projectId);
  const cloudIds = new Set(cloud.map((meta) => meta.id));
  const pending = versions.filter((version) => !cloudIds.has(version.id));
  const uploads = pending.slice(0, maxUploads);

  const uploaded: string[] = [];
  for (const version of uploads) {
    await archive.upload(projectId, version);
    cloudIds.add(version.id);
    uploaded.push(version.id);
  }

  const removed: string[] = [];
  for (const id of cloudEvictions([
    ...cloud,
    ...uploads.map((version) => ({
      id: version.id,
      name: version.name,
      createdAt: version.createdAt,
      source: version.source,
    })),
  ])) {
    await archive.remove(projectId, id);
    cloudIds.delete(id);
    removed.push(id);
  }

  // Only mark the project reconciled when every missing version made it up; a partial pass
  // leaves the signature stale so the next pass finishes the backlog.
  if (uploads.length >= pending.length) {
    state.record(projectId, signature, cloudIds);
  }
  return { uploaded, removed, skipped: false };
}
