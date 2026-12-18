import { createMemoryProjectOrganizationStore } from '@opencanvas/storage';
import type { ProjectOrganizationSnapshot } from '@opencanvas/storage';
import { describe, expect, it } from 'vitest';

import { mergeOrgSnapshots, syncOrgMetadata, type OrgMetaStore } from './orgSync';

function meta(over: Partial<ProjectOrganizationSnapshot['projects'][number]> = {}) {
  return {
    projectId: over.projectId ?? 'p1',
    starred: over.starred ?? false,
    folderId: over.folderId ?? null,
    deletedAt: over.deletedAt ?? null,
    updatedAt: over.updatedAt ?? '2026-12-01T10:00:00.000Z',
  };
}

function fakeCloud(initial: ProjectOrganizationSnapshot | null = null) {
  let stored = initial;
  const cloudMeta: OrgMetaStore = {
    get: () => Promise.resolve(stored),
    put: (snapshot) => {
      stored = JSON.parse(JSON.stringify(snapshot)) as ProjectOrganizationSnapshot;
      return Promise.resolve();
    },
  };
  return { cloudMeta, current: () => stored };
}

describe('mergeOrgSnapshots', () => {
  it('keeps stars from either side even when the other side unstarred later', () => {
    const merged = mergeOrgSnapshots(
      { projects: [meta({ starred: true, updatedAt: '2026-12-01T09:00:00.000Z' })], folders: [] },
      { projects: [meta({ starred: false, updatedAt: '2026-12-01T10:00:00.000Z' })], folders: [] },
    );
    expect(merged.projects[0]?.starred).toBe(true);
    expect(merged.projects[0]?.updatedAt).toBe('2026-12-01T10:00:00.000Z');
  });

  it('resolves folder membership and trash by last write, with stars still sticky', () => {
    const merged = mergeOrgSnapshots(
      {
        projects: [
          meta({ folderId: 'f_old', deletedAt: null, updatedAt: '2026-12-01T09:00:00.000Z' }),
          meta({ projectId: 'p2', deletedAt: '2026-12-01T08:00:00.000Z', updatedAt: '2026-12-01T08:00:00.000Z' }),
        ],
        folders: [],
      },
      {
        projects: [
          meta({ folderId: 'f_new', deletedAt: null, updatedAt: '2026-12-01T11:00:00.000Z' }),
          meta({ projectId: 'p2', deletedAt: null, updatedAt: '2026-12-01T12:00:00.000Z' }),
        ],
        folders: [],
      },
    );
    expect(merged.projects.find((p) => p.projectId === 'p1')?.folderId).toBe('f_new');
    expect(merged.projects.find((p) => p.projectId === 'p2')?.deletedAt).toBeNull();
  });

  it('unions folders and lets the newer name win', () => {
    const merged = mergeOrgSnapshots(
      {
        projects: [],
        folders: [
          { id: 'f1', name: 'Old name', createdAt: '2026-12-01T08:00:00.000Z', updatedAt: '2026-12-01T09:00:00.000Z' },
          { id: 'f2', name: 'Only local', createdAt: '2026-12-01T08:00:00.000Z', updatedAt: '2026-12-01T09:00:00.000Z' },
        ],
      },
      {
        projects: [],
        folders: [
          { id: 'f1', name: 'New name', createdAt: '2026-12-01T08:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z' },
        ],
      },
    );
    expect(merged.folders.find((f) => f.id === 'f1')?.name).toBe('New name');
    expect(merged.folders.find((f) => f.id === 'f1')?.createdAt).toBe('2026-12-01T08:00:00.000Z');
    expect(merged.folders.some((f) => f.id === 'f2')).toBe(true);
  });
});

describe('syncOrgMetadata', () => {
  it('pushes local metadata on first contact and reaches a quiet steady state', async () => {
    const organization = createMemoryProjectOrganizationStore();
    await organization.setStarred('p1', true);
    const { cloudMeta, current } = fakeCloud();

    const first = await syncOrgMetadata({ organization, cloudMeta });
    expect(first).toEqual({ applied: false, pushed: true });
    expect(current()?.projects.some((p) => p.projectId === 'p1' && p.starred)).toBe(true);

    const second = await syncOrgMetadata({ organization, cloudMeta });
    expect(second).toEqual({ applied: false, pushed: false });
  });

  it('pulls cloud-only metadata into the local store', async () => {
    const organization = createMemoryProjectOrganizationStore();
    const { cloudMeta } = fakeCloud({
      projects: [meta({ projectId: 'p9', starred: true, updatedAt: '2026-12-01T10:00:00.000Z' })],
      folders: [{ id: 'f9', name: 'Cloud folder', createdAt: '2026-12-01T09:00:00.000Z', updatedAt: '2026-12-01T09:00:00.000Z' }],
    });

    const result = await syncOrgMetadata({ organization, cloudMeta });
    expect(result.applied).toBe(true);
    expect(result.pushed).toBe(false); // merge equals the remote copy

    const loaded = await organization.load();
    if (!loaded.ok) throw new Error('expected load to succeed');
    expect(loaded.value.projects.some((p) => p.projectId === 'p9' && p.starred)).toBe(true);
    expect(loaded.value.folders.some((f) => f.id === 'f9')).toBe(true);
  });

  it('applies both directions in one pass', async () => {
    const organization = createMemoryProjectOrganizationStore();
    await organization.setStarred('local1', true);
    const { cloudMeta, current } = fakeCloud({
      projects: [meta({ projectId: 'cloud1', starred: true, updatedAt: '2026-12-01T10:00:00.000Z' })],
      folders: [],
    });

    const result = await syncOrgMetadata({ organization, cloudMeta });
    expect(result).toEqual({ applied: true, pushed: true });
    const loaded = await organization.load();
    if (!loaded.ok) throw new Error('expected load to succeed');
    expect(loaded.value.projects.map((p) => p.projectId).sort()).toEqual(['cloud1', 'local1']);
    expect(current()?.projects.map((p) => p.projectId).sort()).toEqual(['cloud1', 'local1']);
  });
});
