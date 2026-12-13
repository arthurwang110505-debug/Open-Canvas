import {
  createBlankDocument,
  createRectElement,
  ok,
  type DesignDocument,
} from '@opencanvas/document';
import { createMemoryProjectStore, type ProjectStore } from '@opencanvas/storage';
import { describe, expect, it } from 'vitest';

import {
  createMemorySyncStateStore,
  syncProjectStores,
  type SyncReport,
} from './syncEngine';

function makeDocument(id: string, name: string, updatedAt: string): DesignDocument {
  const document = createBlankDocument({ id, name, width: 200, height: 100 });
  document.pages[0]?.elements.push(createRectElement({ id: `${id}_rect` }));
  document.metadata.updatedAt = updatedAt;
  return document;
}

async function seed(store: ProjectStore, documents: readonly DesignDocument[]): Promise<void> {
  for (const document of documents) {
    const saved = await store.save(document);
    if (!saved.ok) throw new Error(saved.error.message);
  }
}

async function names(store: ProjectStore): Promise<string[]> {
  const list = await store.list();
  if (!list.ok) throw new Error(list.error.message);
  return list.value.map((project) => project.name).sort();
}

/** One state store per test: sync must remember what it did between runs. */
function harness() {
  const state = createMemorySyncStateStore();
  return {
    state,
    sync: async (local: ProjectStore, cloud: ProjectStore): Promise<SyncReport> => {
      const result = await syncProjectStores({
        local,
        cloud,
        state,
        now: () => new Date('2026-12-12T12:00:00.000Z'),
      });
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
  };
}

describe('syncProjectStores', () => {
  it('uploads local projects the cloud has never seen', async () => {
    const local = createMemoryProjectStore();
    const cloud = createMemoryProjectStore();
    await seed(local, [makeDocument('doc_a', 'Poster', '2026-12-01T10:00:00.000Z')]);

    const { sync } = harness();
    const report = await sync(local, cloud);

    expect(report.pushed).toEqual(['doc_a']);
    expect(await names(cloud)).toEqual(['Poster']);
  });

  it('downloads cloud projects the device has never seen', async () => {
    const local = createMemoryProjectStore();
    const cloud = createMemoryProjectStore();
    await seed(cloud, [makeDocument('doc_b', 'Flyer', '2026-12-01T10:00:00.000Z')]);

    const { sync } = harness();
    const report = await sync(local, cloud);

    expect(report.pulled).toEqual(['doc_b']);
    expect(await names(local)).toEqual(['Flyer']);
  });

  it('copies asset blobs with the project in both directions', async () => {
    const local = createMemoryProjectStore();
    const cloud = createMemoryProjectStore();
    await seed(local, [makeDocument('doc_a', 'Poster', '2026-12-01T10:00:00.000Z')]);
    await local.assetBlobStore('doc_a').put('asset_1', new Blob(['pixels'], { type: 'image/png' }));

    await harness().sync(local, cloud);

    const uploaded = await cloud.assetBlobStore('doc_a').get('asset_1');
    expect(uploaded?.size).toBe(6);

    // And back down to a fresh device — which has its own sync bookkeeping.
    const fresh = createMemoryProjectStore();
    await harness().sync(fresh, cloud);
    const downloaded = await fresh.assetBlobStore('doc_a').get('asset_1');
    expect(downloaded?.size).toBe(6);
  });

  it('overwrites the cloud when only the local copy changed', async () => {
    const local = createMemoryProjectStore();
    const cloud = createMemoryProjectStore();
    await seed(local, [makeDocument('doc_a', 'Poster', '2026-12-01T10:00:00.000Z')]);
    const { sync } = harness();
    await sync(local, cloud);

    await seed(local, [makeDocument('doc_a', 'Poster v2', '2026-12-05T10:00:00.000Z')]);
    const report = await sync(local, cloud);

    expect(report.pushed).toEqual(['doc_a']);
    expect(report.conflicts).toEqual([]);
    expect(await names(cloud)).toEqual(['Poster v2']);
  });

  it('overwrites the local copy when only the cloud changed', async () => {
    const local = createMemoryProjectStore();
    const cloud = createMemoryProjectStore();
    await seed(local, [makeDocument('doc_a', 'Poster', '2026-12-01T10:00:00.000Z')]);
    const { sync } = harness();
    await sync(local, cloud);

    await seed(cloud, [makeDocument('doc_a', 'Poster from phone', '2026-12-05T10:00:00.000Z')]);
    const report = await sync(local, cloud);

    expect(report.pulled).toEqual(['doc_a']);
    expect(await names(local)).toEqual(['Poster from phone']);
  });

  it('preserves the cloud version as a conflicted copy when both sides changed', async () => {
    const local = createMemoryProjectStore();
    const cloud = createMemoryProjectStore();
    await seed(local, [makeDocument('doc_a', 'Poster', '2026-12-01T10:00:00.000Z')]);
    const { sync } = harness();
    await sync(local, cloud);

    await seed(local, [makeDocument('doc_a', 'Poster (laptop)', '2026-12-05T10:00:00.000Z')]);
    await seed(cloud, [makeDocument('doc_a', 'Poster (phone)', '2026-12-06T10:00:00.000Z')]);
    const report = await sync(local, cloud);

    expect(report.conflicts).toEqual(['doc_a']);
    expect(report.pushed).toEqual(['doc_a']);
    // Local keeps working on its version and the cloud gets it…
    expect(await names(cloud)).toEqual(['Poster (laptop)']);
    // …while the cloud version survives locally as its own project.
    expect(await names(local)).toEqual(['Poster (laptop)', 'Poster (phone) (conflicted copy)']);
    const localList = await local.list();
    if (!localList.ok) throw new Error('list failed');
    const copy = localList.value.find((project) => project.name.includes('conflicted'));
    expect(copy?.id).not.toBe('doc_a');
  });

  it('propagates a deletion to the untouched other side', async () => {
    const local = createMemoryProjectStore();
    const cloud = createMemoryProjectStore();
    await seed(local, [makeDocument('doc_a', 'Poster', '2026-12-01T10:00:00.000Z')]);
    const { sync } = harness();
    await sync(local, cloud);

    // Deleted on the laptop…
    await local.remove('doc_a');
    const first = await sync(local, cloud);
    expect(first.deletedRemotely).toEqual(['doc_a']);
    expect(await names(cloud)).toEqual([]);

    // …and symmetrically, deleted in the cloud.
    await seed(local, [makeDocument('doc_b', 'Flyer', '2026-12-01T10:00:00.000Z')]);
    await sync(local, cloud);
    await cloud.remove('doc_b');
    const second = await sync(local, cloud);
    expect(second.deletedLocally).toEqual(['doc_b']);
    expect(await names(local)).toEqual([]);
  });

  it('lets a modification win over a deletion on the other side', async () => {
    const local = createMemoryProjectStore();
    const cloud = createMemoryProjectStore();
    await seed(local, [makeDocument('doc_a', 'Poster', '2026-12-01T10:00:00.000Z')]);
    const { sync } = harness();
    await sync(local, cloud);

    await cloud.remove('doc_a');
    await seed(local, [makeDocument('doc_a', 'Poster rescued', '2026-12-05T10:00:00.000Z')]);
    const report = await sync(local, cloud);

    expect(report.pushed).toEqual(['doc_a']);
    expect(await names(cloud)).toEqual(['Poster rescued']);
  });

  it('treats the first sync of a same-id pair as a conflict, not an overwrite', async () => {
    const local = createMemoryProjectStore();
    const cloud = createMemoryProjectStore();
    await seed(local, [makeDocument('doc_a', 'Mine', '2026-12-01T10:00:00.000Z')]);
    await seed(cloud, [makeDocument('doc_a', 'Theirs', '2026-12-02T10:00:00.000Z')]);

    const { sync } = harness();
    const report = await sync(local, cloud);

    expect(report.conflicts).toEqual(['doc_a']);
    expect(await names(cloud)).toEqual(['Mine']);
    expect(await names(local)).toEqual(['Mine', 'Theirs (conflicted copy)']);
  });

  it('is incremental: a second sync with nothing new is a no-op', async () => {
    const local = createMemoryProjectStore();
    const cloud = createMemoryProjectStore();
    await seed(local, [makeDocument('doc_a', 'Poster', '2026-12-01T10:00:00.000Z')]);
    const { sync } = harness();
    await sync(local, cloud);

    const second = await sync(local, cloud);
    expect(second).toEqual({
      pushed: [],
      pulled: [],
      conflicts: [],
      deletedLocally: [],
      deletedRemotely: [],
    });
  });

  it('prunes assets that were deleted on the pushing side', async () => {
    const local = createMemoryProjectStore();
    const cloud = createMemoryProjectStore();
    await seed(local, [makeDocument('doc_a', 'Poster', '2026-12-01T10:00:00.000Z')]);
    await local.assetBlobStore('doc_a').put('asset_1', new Blob(['a']));
    await local.assetBlobStore('doc_a').put('asset_2', new Blob(['b']));
    const { sync } = harness();
    await sync(local, cloud);
    expect((await cloud.assetBlobStore('doc_a').keys()).sort()).toEqual(['asset_1', 'asset_2']);

    await local.assetBlobStore('doc_a').delete('asset_2');
    await seed(local, [makeDocument('doc_a', 'Poster', '2026-12-02T10:00:00.000Z')]);
    await sync(local, cloud);
    expect(await cloud.assetBlobStore('doc_a').keys()).toEqual(['asset_1']);
  });

  it('surfaces a storage failure instead of losing the report half-done', async () => {
    const local = createMemoryProjectStore();
    const cloud: ProjectStore = {
      ...createMemoryProjectStore(),
      list: () =>
        Promise.resolve({
          ok: false as const,
          error: { code: 'storage-unavailable' as const, message: 'the cloud is unreachable' },
        }),
    };
    const result = await syncProjectStores({
      local,
      cloud,
      state: createMemorySyncStateStore(),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.message).toBe('the cloud is unreachable');
    expect(result.error.code).toBe('sync-failed');
    // The failure must not be an OK result pretending nothing happened.
    expect(ok(result)).toBeDefined();
  });
});
