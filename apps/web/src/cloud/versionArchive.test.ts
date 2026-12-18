import { createBlankDocument, type DesignDocument } from '@opencanvas/document';
import { describe, expect, it } from 'vitest';

import type { SavedVersion } from '../editor/versions';
import {
  CLOUD_MAX_AUTO_VERSIONS,
  cloudEvictions,
  syncVersionArchive,
  VersionArchiveSyncState,
  type CloudVersionMeta,
  type VersionArchive,
} from './versionArchive';

const fixedDate = new Date('2026-12-01T09:00:00.000Z');

function fixture(id = 'doc_archive'): DesignDocument {
  return createBlankDocument({ id, name: 'Archive', now: fixedDate });
}

function version(id: string, source: SavedVersion['source'] = 'manual', at = '2026-12-01T10:00:00.000Z'): SavedVersion {
  return { id, name: `Version ${id}`, createdAt: at, source, document: fixture() };
}

function fakeArchive(initial: CloudVersionMeta[] = []) {
  const cloud: CloudVersionMeta[] = [...initial];
  const calls = { list: 0, upload: 0, remove: 0 };
  const archive: VersionArchive = {
    list: () => {
      calls.list += 1;
      return Promise.resolve([...cloud].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    },
    upload: (_projectId, entry) => {
      calls.upload += 1;
      cloud.push({ id: entry.id, name: entry.name, createdAt: entry.createdAt, source: entry.source });
      return Promise.resolve();
    },
    download: () => Promise.resolve(null),
    remove: (_projectId, id) => {
      calls.remove += 1;
      cloud.splice(0, cloud.length, ...cloud.filter((meta) => meta.id !== id));
      return Promise.resolve();
    },
  };
  return { archive, cloud, calls };
}

describe('syncVersionArchive', () => {
  it('uploads missing versions and remembers the reconcile', async () => {
    const { archive, calls, cloud } = fakeArchive();
    const state = new VersionArchiveSyncState();
    const versions = [version('v2'), version('v1')];

    const first = await syncVersionArchive({ archive, projectId: 'p1', versions, state });
    expect(first.uploaded).toEqual(['v2', 'v1']);
    expect(cloud).toHaveLength(2);

    const second = await syncVersionArchive({ archive, projectId: 'p1', versions, state });
    expect(second.skipped).toBe(true);
    expect(calls.list).toBe(1); // the second pass made no Firestore calls at all
  });

  it('spreads a backlog across passes and finishes it', async () => {
    const { archive, cloud } = fakeArchive();
    const state = new VersionArchiveSyncState();
    const versions = [version('v3'), version('v2'), version('v1')];

    const first = await syncVersionArchive({
      archive,
      projectId: 'p1',
      versions,
      state,
      maxUploadsPerPass: 2,
    });
    expect(first.uploaded).toEqual(['v3', 'v2']);
    expect(cloud).toHaveLength(2);

    const second = await syncVersionArchive({
      archive,
      projectId: 'p1',
      versions,
      state,
      maxUploadsPerPass: 2,
    });
    expect(second.uploaded).toEqual(['v1']);
    expect(cloud).toHaveLength(3);
  });

  it('never re-uploads versions the cloud already has', async () => {
    const existing: CloudVersionMeta = {
      id: 'v1',
      name: 'Version v1',
      createdAt: '2026-12-01T10:00:00.000Z',
      source: 'manual',
    };
    const { archive, calls } = fakeArchive([existing]);
    const state = new VersionArchiveSyncState();
    const report = await syncVersionArchive({
      archive,
      projectId: 'p1',
      versions: [version('v1'), version('v0')],
      state,
    });
    expect(report.uploaded).toEqual(['v0']);
    expect(calls.upload).toBe(1);
  });

  it('keeps local pruning from erasing the cloud archive but applies cloud caps', async () => {
    const autos: CloudVersionMeta[] = Array.from({ length: CLOUD_MAX_AUTO_VERSIONS + 3 }, (_u, i) => ({
      id: `auto${i}`,
      name: `Auto ${i}`,
      createdAt: new Date(Date.UTC(2026, 11, 1, 10, i)).toISOString(),
      source: 'auto',
    }));
    const { archive, cloud } = fakeArchive(autos);
    const state = new VersionArchiveSyncState();
    await syncVersionArchive({ archive, projectId: 'p1', versions: [], state });
    const remaining = cloud.filter((meta) => meta.source === 'auto');
    expect(remaining).toHaveLength(CLOUD_MAX_AUTO_VERSIONS);
    expect(remaining.some((meta) => meta.id === 'auto0')).toBe(false); // oldest autos evicted
    expect(remaining.some((meta) => meta.id === 'auto2')).toBe(false);
    expect(remaining.some((meta) => meta.id === 'auto3')).toBe(true);
  });
});

describe('cloudEvictions', () => {
  it('evicts oldest-first per source beyond the caps and sorts defensively', () => {
    const mixed: CloudVersionMeta[] = [
      { id: 'old-auto', name: 'A', createdAt: '2026-01-01T00:00:00.000Z', source: 'auto' },
      { id: 'named', name: 'N', createdAt: '2026-01-02T00:00:00.000Z', source: 'manual' },
      { id: 'new-auto', name: 'B', createdAt: '2026-01-03T00:00:00.000Z', source: 'auto' },
    ];
    expect(cloudEvictions(mixed)).toEqual([]);
    const many = Array.from({ length: 31 }, (_u, i) => ({
      id: `a${i}`,
      name: `A${i}`,
      createdAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
      source: 'auto' as const,
    }));
    const evicted = cloudEvictions(many);
    expect(evicted).toEqual(['a0']);
  });
});
