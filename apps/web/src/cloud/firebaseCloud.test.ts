import { describe, expect, it } from 'vitest';

const fixedDate = new Date('2026-12-01T09:00:00.000Z');
import {
  FirestoreAssetBlobStore,
  FirestorePublicShareStore,
  FirestoreVersionArchive,
  fromFirestoreRecord,
  mapAuthError,
  toFirestoreRecord,
  type FirestoreDocs,
} from './firebaseCloud';
import type { StoredProject } from '@opencanvas/storage';
import { createBlankDocument } from '@opencanvas/document';

import type { SavedVersion } from '../editor/versions';

describe('Firestore record mapping', () => {
  const record: StoredProject = {
    summary: {
      id: 'doc_a',
      name: 'Poster',
      createdAt: '2026-12-01T09:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      size: { width: 1080, height: 1080 },
      pageCount: 1,
      elementCount: 2,
    },
    document: '{"schemaVersion":13}',
  };

  it('round-trips a stored project', () => {
    expect(fromFirestoreRecord(toFirestoreRecord(record))).toEqual(record);
  });

  it('rejects malformed records instead of fabricating data', () => {
    expect(fromFirestoreRecord({ ...toFirestoreRecord(record), updatedAt: 42 })).toBeNull();
    expect(fromFirestoreRecord({ ...toFirestoreRecord(record), size: { width: 1 } })).toBeNull();
    expect(fromFirestoreRecord({})).toBeNull();
  });
});

describe('mapAuthError', () => {
  it('translates known Firebase auth codes to human messages', () => {
    const mapped = mapAuthError({ code: 'auth/invalid-credential' });
    expect(mapped.code).toBe('auth-failed');
    expect(mapped.message).toContain('email and password');
  });

  it('explains unauthorized domains actionably', () => {
    const mapped = mapAuthError({ code: 'auth/unauthorized-domain' });
    expect(mapped.message).toContain('Authorized domains');
  });

  it('falls back to the underlying message', () => {
    expect(mapAuthError(new Error('boom')).message).toBe('boom');
    expect(mapAuthError('weird').message).toBe('weird');
  });
});

/* ------------------------------------------------------------------ */
/* Chunked Firestore asset store                                       */
/* ------------------------------------------------------------------ */

function memoryDocs() {
  const store = new Map<string, Record<string, unknown>>();
  const docs: FirestoreDocs = {
    get: (path) => Promise.resolve(store.get(path.join('/'))),
    set: (path, data) => {
      store.set(path.join('/'), { ...data });
      return Promise.resolve();
    },
    delete: (path) => {
      store.delete(path.join('/'));
      return Promise.resolve();
    },
    list: (path) => {
      const prefix = path.join('/') + '/';
      const children: { id: string; data: Record<string, unknown> }[] = [];
      for (const [key, data] of store) {
        if (!key.startsWith(prefix)) continue;
        const rest = key.slice(prefix.length);
        if (rest.includes('/')) continue; // direct children only
        children.push({ id: rest, data });
      }
      return Promise.resolve(children);
    },
  };
  return { docs, store };
}

function bytesBlob(bytes: number[], type = 'image/png'): Blob {
  return new Blob([new Uint8Array(bytes)], { type });
}

async function blobBytes(blob: Blob): Promise<number[]> {
  return [...new Uint8Array(await blob.arrayBuffer())];
}

describe('FirestoreAssetBlobStore (chunked)', () => {
  const assetPath = 'users/u1/projects/p1/assets';

  function storeWith(chunkChars = 16) {
    const mem = memoryDocs();
    return { mem, store: new FirestoreAssetBlobStore(mem.docs, 'u1', 'p1', chunkChars) };
  }

  it('round-trips a small blob with its mime type', async () => {
    const { store } = storeWith();
    await store.put('a', bytesBlob([1, 2, 250, 255], 'image/png'));
    const got = await store.get('a');
    expect(got).toBeDefined();
    expect(got!.type).toBe('image/png');
    expect(await blobBytes(got!)).toEqual([1, 2, 250, 255]);
    expect(await store.has('a')).toBe(true);
  });

  it('round-trips a blob larger than the encode block size', async () => {
    const { store } = storeWith(500_000); // one chunk; exercises the 32K encode loop
    const bytes = Array.from({ length: 40_000 }, (_unused, i) => i % 251);
    await store.put('big', bytesBlob(bytes));
    expect(await blobBytes((await store.get('big'))!)).toEqual(bytes);
  });

  it('splits large blobs across chunk documents and reassembles them', async () => {
    const { mem, store } = storeWith(16);
    const bytes = Array.from({ length: 100 }, (_unused, i) => i);
    await store.put('a', bytesBlob(bytes));

    const meta = mem.store.get(`${assetPath}/a`);
    expect(meta).toEqual({ bytes: 100, mime: 'image/png', chunks: 9 }); // ceil(136 base64 chars / 16)
    const chunkKeys = [...mem.store.keys()].filter((key) => key.includes('/chunks/'));
    expect(chunkKeys).toHaveLength(9);
    expect(await blobBytes((await store.get('a'))!)).toEqual(bytes);
  });

  it('returns undefined for missing assets and partial uploads', async () => {
    const { mem, store } = storeWith();
    expect(await store.get('missing')).toBeUndefined();
    expect(await store.has('missing')).toBe(false);

    await store.put('a', bytesBlob([1, 2, 3], 'image/png'));
    mem.store.delete(`${assetPath}/a/chunks/0`);
    expect(await store.get('a')).toBeUndefined(); // completion marker without chunks
  });

  it('treats malformed meta as missing', async () => {
    const { mem, store } = storeWith();
    mem.store.set(`${assetPath}/bad`, { bytes: 'x', mime: 3, chunks: null });
    expect(await store.get('bad')).toBeUndefined();
    expect(await store.has('bad')).toBe(false);
  });

  it('guards against corrupted lengths', async () => {
    const { mem, store } = storeWith();
    await store.put('a', bytesBlob([1, 2, 3], 'image/png'));
    mem.store.set(`${assetPath}/a`, { bytes: 99, mime: 'image/png', chunks: 1 });
    expect(await store.get('a')).toBeUndefined();
  });

  it('deletes stale chunks when an asset shrinks', async () => {
    const { mem, store } = storeWith(16);
    await store.put('a', bytesBlob(Array.from({ length: 100 }, () => 7)));
    await store.put('a', bytesBlob([9, 9], 'image/png'));

    const chunkKeys = [...mem.store.keys()].filter((key) => key.includes('/chunks/'));
    expect(chunkKeys).toEqual([`${assetPath}/a/chunks/0`]);
    expect(await blobBytes((await store.get('a'))!)).toEqual([9, 9]);
  });

  it('delete removes meta and chunks and is idempotent', async () => {
    const { mem, store } = storeWith(16);
    await store.put('a', bytesBlob(Array.from({ length: 100 }, () => 7)));
    await store.delete('a');
    expect([...mem.store.keys()]).toEqual([]);
    expect(await store.keys()).toEqual([]);
    await store.delete('a'); // no throw
  });

  it('lists asset ids only — never chunk documents', async () => {
    const { store } = storeWith(16);
    await store.put('a', bytesBlob(Array.from({ length: 100 }, () => 1)));
    await store.put('b', bytesBlob([2], 'image/jpeg'));
    expect([...(await store.keys())].sort()).toEqual(['a', 'b']);
  });

  it('round-trips an empty blob', async () => {
    const { store } = storeWith();
    await store.put('empty', new Blob([], { type: 'image/png' }));
    const got = await store.get('empty');
    expect(got).toBeDefined();
    expect(got!.size).toBe(0);
    expect(got!.type).toBe('image/png');
  });
});

describe('FirestoreVersionArchive (chunked)', () => {
  const doc = createBlankDocument({ id: 'p1', name: 'Archive', now: fixedDate });

  it('round-trips a version through meta + chunks and lists newest first', async () => {
    const { docs, store } = memoryDocs();
    const archive = new FirestoreVersionArchive(docs, () => 'u1', 16); // tiny chunks on purpose
    const older: SavedVersion = {
      id: 'v_old',
      name: 'Older',
      createdAt: '2026-12-01T09:00:00.000Z',
      source: 'auto',
      document: doc,
    };
    const newer: SavedVersion = {
      id: 'v_new',
      name: 'Before launch',
      createdAt: '2026-12-01T10:00:00.000Z',
      source: 'manual',
      document: doc,
    };
    await archive.upload('p1', older);
    await archive.upload('p1', newer);

    expect(store.has('users/u1/projects/p1/versions/v_new')).toBe(true);
    expect(store.has('users/u1/projects/p1/versions/v_new/chunks/0')).toBe(true);
    expect([...store.keys()].some((key) => key.includes('v_new/chunks/'))).toBe(true);

    const listed = await archive.list('p1');
    expect(listed.map((meta) => meta.id)).toEqual(['v_new', 'v_old']);
    expect(listed[0]?.source).toBe('manual');

    const restored = await archive.download('p1', 'v_new');
    expect(restored?.id).toBe('p1');
    expect(restored?.pages[0]?.id).toBe(doc.pages[0]?.id);

    await archive.remove('p1', 'v_new');
    expect((await archive.list('p1')).map((meta) => meta.id)).toEqual(['v_old']);
    expect([...store.keys()].some((key) => key.includes('v_new'))).toBe(false);
  });

  it('returns null for missing versions and for documents of another design', async () => {
    const { docs } = memoryDocs();
    const archive = new FirestoreVersionArchive(docs, () => 'u1');
    expect(await archive.download('p1', 'nope')).toBeNull();

    const foreign = createBlankDocument({ id: 'p_other', name: 'X', now: fixedDate });
    await archive.upload('p1', {
      id: 'v_bad',
      name: 'Mismatched',
      createdAt: '2026-12-01T10:00:00.000Z',
      source: 'manual',
      document: foreign,
    });
    expect(await archive.download('p1', 'v_bad')).toBeNull();
  });
});

describe('FirestorePublicShareStore (chunked)', () => {
  it('round-trips a published snapshot with assets and cleans up on remove', async () => {
    const { docs, store } = memoryDocs();
    const shares = new FirestorePublicShareStore(docs, () => 'u1', 16);
    const document = createBlankDocument({ id: 'p1', name: 'Poster', now: fixedDate });
    const draft = {
      shareId: 'shr_abc',
      projectId: 'p1',
      name: 'Poster',
      updatedAt: '2026-12-02T09:00:00.000Z',
      publishedAt: '2026-12-02T09:00:00.000Z',
      mirroredAt: '2026-12-02T09:00:00.000Z',
    };
    await shares.put(
      draft,
      JSON.stringify(document),
      new Map([['img1', new Blob(['image-bytes'], { type: 'image/png' })]]),
    );

    expect(await shares.getMeta('shr_abc')).toEqual({ ...draft, ownerUid: 'u1' });
    const restored: unknown = JSON.parse((await shares.getDocument('shr_abc')) ?? 'null');
    expect((restored as { id?: string }).id).toBe('p1');
    expect(await shares.hasAsset('shr_abc', 'img1')).toBe(true);
    expect((await shares.getAsset('shr_abc', 'img1'))?.size).toBe(11);
    expect((await shares.listOwned()).map((meta) => meta.shareId)).toEqual(['shr_abc']);

    // Anonymous readers see the same bytes through the public paths.
    expect(store.has('public/shr_abc')).toBe(true);
    expect(store.has('public/shr_abc/assets/img1')).toBe(true);

    await shares.remove('shr_abc');
    expect(await shares.getMeta('shr_abc')).toBeNull();
    expect(await shares.getDocument('shr_abc')).toBeNull();
    expect(await shares.listOwned()).toEqual([]);
    expect([...store.keys()].some((key) => key.startsWith('public/shr_abc'))).toBe(false);
    expect([...store.keys()].some((key) => key.includes('publicShares'))).toBe(false);
  });
});
