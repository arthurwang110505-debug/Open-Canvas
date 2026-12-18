import type {
  ProjectFolder,
  ProjectOrganization,
  ProjectOrganizationSnapshot,
  ProjectOrganizationStore,
} from '@opencanvas/storage';

/**
 * Cross-device sync for organization metadata (stars, folders, trash). The merge rules are
 * deliberately forgiving rather than clever:
 *   - starred: union — a star set anywhere survives (un-starring propagates only after the
 *     other devices have seen the star, i.e. it is sticky on purpose);
 *   - folder membership and trash: last-write-wins per project on `updatedAt`;
 *   - folders: existence is a union, names resolve by last-write-wins.
 * The merged result is written back both locally (timestamps preserved) and to the cloud.
 */
export interface OrgMetaStore {
  get(): Promise<ProjectOrganizationSnapshot | null>;
  put(snapshot: ProjectOrganizationSnapshot): Promise<void>;
}

function newerOf(a: { updatedAt: string }, b: { updatedAt: string }): boolean {
  return Date.parse(a.updatedAt) >= Date.parse(b.updatedAt);
}

export function mergeOrgSnapshots(
  local: ProjectOrganizationSnapshot,
  remote: ProjectOrganizationSnapshot,
): ProjectOrganizationSnapshot {
  const projects = new Map<string, ProjectOrganization>();
  for (const record of [...local.projects, ...remote.projects]) {
    const existing = projects.get(record.projectId);
    if (!existing) {
      projects.set(record.projectId, { ...record });
      continue;
    }
    const newer = newerOf(record, existing) ? record : existing;
    const older = newer === record ? existing : record;
    projects.set(record.projectId, {
      projectId: record.projectId,
      starred: newer.starred || older.starred,
      folderId: newer.folderId ?? null,
      deletedAt: newer.deletedAt ?? null,
      updatedAt: newer.updatedAt,
    });
  }

  const folders = new Map<string, ProjectFolder>();
  for (const folder of [...local.folders, ...remote.folders]) {
    const existing = folders.get(folder.id);
    if (!existing) {
      folders.set(folder.id, { ...folder });
      continue;
    }
    const newer = newerOf(folder, existing) ? folder : existing;
    folders.set(folder.id, {
      id: folder.id,
      name: newer.name,
      createdAt: folder.createdAt < existing.createdAt ? folder.createdAt : existing.createdAt,
      updatedAt: newer.updatedAt,
    });
  }

  return {
    projects: [...projects.values()].sort((a, b) => a.projectId.localeCompare(b.projectId)),
    folders: [...folders.values()].sort((a, b) => a.id.localeCompare(b.id)),
  };
}

/**
 * Canonical form for change detection: field-normalized, order-insensitive, and blind to
 * "empty" project records (no star, no folder, no trash) because the stores drop those —
 * comparing them would make every pass look like a change.
 */
function snapshotKey(snapshot: ProjectOrganizationSnapshot): string {
  const projects = snapshot.projects
    .map((record) => ({
      projectId: record.projectId,
      starred: record.starred === true,
      folderId: record.folderId ?? null,
      deletedAt: record.deletedAt ?? null,
      updatedAt: record.updatedAt,
    }))
    .filter((record) => record.starred || record.folderId !== null || record.deletedAt !== null)
    .sort((a, b) => a.projectId.localeCompare(b.projectId));
  const folders = [...snapshot.folders].sort((a, b) => a.id.localeCompare(b.id));
  return JSON.stringify({ projects, folders });
}

/**
 * One reconcile: merge local with the cloud copy, then write the merged result wherever it
 * differs. Unchanged on both sides means no writes at all.
 */
export async function syncOrgMetadata(options: {
  organization: ProjectOrganizationStore;
  cloudMeta: OrgMetaStore;
}): Promise<{ applied: boolean; pushed: boolean }> {
  const local = await options.organization.load();
  if (!local.ok) throw new Error(local.error.message);
  const remote = await options.cloudMeta.get();
  const merged = mergeOrgSnapshots(local.value, remote ?? { projects: [], folders: [] });

  let pushed = false;
  if (!remote || snapshotKey(merged) !== snapshotKey(remote)) {
    await options.cloudMeta.put(merged);
    pushed = true;
  }

  let applied = false;
  if (snapshotKey(merged) !== snapshotKey(local.value)) {
    const appliedResult = await options.organization.applySnapshot(merged);
    if (!appliedResult.ok) throw new Error(appliedResult.error.message);
    applied = true;
  }

  return { applied, pushed };
}
