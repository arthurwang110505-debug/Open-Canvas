import {
  cloneDocumentAs,
  createBlankDocument,
  err,
  ok,
  type DesignDocument,
  type Result,
} from '@opencanvas/document';
import { applyCommand } from '@opencanvas/editor-core';
import type {
  ProjectOrganization,
  ProjectOrganizationError,
  ProjectOrganizationStore,
  ProjectStore,
  ProjectStoreError,
  ProjectSummary,
} from '@opencanvas/storage';

/** A rename can also be rejected by the reducer (empty name), which is not a storage failure. */
export type ProjectActionError =
  ProjectStoreError | { code: 'command-rejected'; message: string; projectId: string };

export interface CreateProjectOptions {
  name?: string;
  width?: number;
  height?: number;
  now?: Date;
}

/** Creates a blank design and persists it so the editor always opens an existing project. */
export async function createProject(
  store: ProjectStore,
  options: CreateProjectOptions = {},
): Promise<Result<ProjectSummary, ProjectActionError>> {
  const document = createBlankDocument(options);
  return store.save(document);
}

/**
 * Renames a saved design through the command layer, so validation and `metadata.updatedAt`
 * follow exactly the same rules as renaming inside the editor.
 */
export async function renameProject(
  store: ProjectStore,
  projectId: string,
  name: string,
  now?: Date,
): Promise<Result<ProjectSummary, ProjectActionError>> {
  const loaded: Result<DesignDocument, ProjectActionError> = await store.load(projectId);
  if (!loaded.ok) return loaded;
  const renamed = applyCommand(
    loaded.value,
    { type: 'document.rename', name },
    { now: () => now ?? new Date() },
  );
  if (!renamed.ok) {
    return err({ code: 'command-rejected', message: renamed.error.message, projectId });
  }
  return store.save(renamed.value);
}

export async function duplicateProject(
  store: ProjectStore,
  projectId: string,
): Promise<Result<ProjectSummary, ProjectActionError>> {
  return store.duplicate(projectId);
}

/** How long a design stays in the Trash before the purge removes it for good. */
export const TRASH_RETENTION_DAYS = 30;

/** Union of everything trash operations can trip over. */
export type TrashActionError = ProjectActionError | ProjectOrganizationError;

/**
 * Moves a design to the Trash. The document itself is untouched — only local organization
 * metadata records when it was deleted — so restoring is always lossless.
 */
export async function softDeleteProject(
  organization: ProjectOrganizationStore,
  projectId: string,
  now: Date = new Date(),
): Promise<Result<ProjectOrganization, TrashActionError>> {
  return organization.setDeleted(projectId, now.toISOString());
}

/** Takes a design back out of the Trash. */
export async function restoreProject(
  organization: ProjectOrganizationStore,
  projectId: string,
): Promise<Result<ProjectOrganization, TrashActionError>> {
  return organization.setDeleted(projectId, null);
}

/** Deletes the document and its local metadata for good — the action the Trash warns about. */
export async function deleteProjectForever(
  store: ProjectStore,
  organization: ProjectOrganizationStore,
  projectId: string,
): Promise<Result<void, TrashActionError>> {
  const removed = await store.remove(projectId);
  if (!removed.ok) return removed;
  return organization.removeProject(projectId);
}

/**
 * Removes every design whose Trash window has passed (`TRASH_RETENTION_DAYS`). The dashboard
 * runs this when it loads, so the 30-day rule holds without a background job.
 */
export async function purgeDeletedProjects(
  store: ProjectStore,
  organization: ProjectOrganizationStore,
  options: { now?: Date; retentionDays?: number } = {},
): Promise<Result<string[], TrashActionError>> {
  const now = options.now ?? new Date();
  const retentionDays = options.retentionDays ?? TRASH_RETENTION_DAYS;
  const snapshot = await organization.load();
  if (!snapshot.ok) return snapshot;
  const cutoff = now.getTime() - retentionDays * 24 * 60 * 60 * 1000;
  const purged: string[] = [];
  for (const record of snapshot.value.projects) {
    if (!record.deletedAt) continue;
    const deletedAt = Date.parse(record.deletedAt);
    if (!Number.isFinite(deletedAt) || deletedAt > cutoff) continue;
    const removed = await store.remove(record.projectId);
    if (!removed.ok) return removed;
    await organization.removeProject(record.projectId);
    purged.push(record.projectId);
  }
  return ok(purged);
}

export async function createProjectFromTemplate(
  store: ProjectStore,
  templateDoc: DesignDocument,
  options: { name?: string } = {},
): Promise<Result<ProjectSummary, ProjectActionError>> {
  const doc = cloneDocumentAs(templateDoc, { name: options.name ?? templateDoc.name });
  return store.save(doc);
}
