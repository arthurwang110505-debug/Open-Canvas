import { createBlankDocument, createImageAsset, createImageElement } from '@opencanvas/document';
import { MemoryAssetBlobStore } from '@opencanvas/storage';
import { describe, expect, it } from 'vitest';

import {
  loadShareForViewer,
  publicAssetReader,
  publishShare,
  publishErrorMessage,
  refreshShare,
  unpublishShare,
  type PublicShareDraft,
  type PublicShareMeta,
  type PublicShareStore,
} from './publish';

const fixedDate = new Date('2026-12-02T09:00:00.000Z');

function fixture(updatedAt = '2026-12-02T09:00:00.000Z') {
  const document = createBlankDocument({ id: 'doc_pub', name: 'Poster', now: fixedDate });
  document.metadata.updatedAt = updatedAt;
  return document;
}

function fakeStore() {
  const metas = new Map<string, PublicShareMeta>();
  const documents = new Map<string, string>();
  const assets = new Map<string, Map<string, Blob>>();
  const calls = { put: 0 };
  const store: PublicShareStore = {
    getMeta: (shareId) => Promise.resolve(metas.get(shareId) ?? null),
    getDocument: (shareId) => Promise.resolve(documents.get(shareId) ?? null),
    listOwned: () =>
      Promise.resolve([...metas.values()].sort((a, b) => b.mirroredAt.localeCompare(a.mirroredAt))),
    put: (draft: PublicShareDraft, document, blobs) => {
      calls.put += 1;
      metas.set(draft.shareId, { ...draft, ownerUid: 'u1' });
      documents.set(draft.shareId, document);
      assets.set(draft.shareId, new Map(blobs));
      return Promise.resolve();
    },
    remove: (shareId) => {
      metas.delete(shareId);
      documents.delete(shareId);
      assets.delete(shareId);
      return Promise.resolve();
    },
    listAssetIds: (shareId) => Promise.resolve([...(assets.get(shareId)?.keys() ?? [])]),
    putAsset: (shareId, assetId, blob) => {
      assets.get(shareId)?.set(assetId, blob);
      return Promise.resolve();
    },
    getAsset: (shareId, assetId) => Promise.resolve(assets.get(shareId)?.get(assetId)),
    hasAsset: (shareId, assetId) => Promise.resolve(assets.get(shareId)?.has(assetId) ?? false),
  };
  return { store, metas, documents, assets, calls };
}

describe('publishShare', () => {
  it('publishes a snapshot with its referenced local assets', async () => {
    const { store, metas, assets } = fakeStore();
    const document = fixture();
    const blobs = new MemoryAssetBlobStore();
    const asset = createImageAsset({ id: 'img1', mimeType: 'image/png', width: 8, height: 8 });
    document.assets['img1'] = asset;
    document.pages[0]?.elements.push(createImageElement({ id: 'im1', assetId: 'img1' }));
    await blobs.put('img1', new Blob(['png-bytes'], { type: 'image/png' }));

    const result = await publishShare({ store, document, assets: blobs, now: () => fixedDate });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.projectId).toBe('doc_pub');
    expect(result.value.shareId).toMatch(/^shr_/);
    const meta = metas.get(result.value.shareId);
    expect(meta?.ownerUid).toBe('u1'); // the store stamps the account
    expect(assets.get(result.value.shareId)?.has('img1')).toBe(true);
    expect(await loadShareForViewer(store, result.value.shareId)).not.toBeNull();
  });

  it('round-trips the snapshot for viewers and rejects mismatched ids', async () => {
    const { store, documents } = fakeStore();
    const document = fixture();
    const result = await publishShare({ store, document, now: () => fixedDate });
    if (!result.ok) throw new Error('expected publish to succeed');
    const restored = await loadShareForViewer(store, result.value.shareId);
    expect(restored?.id).toBe('doc_pub');

    documents.set(result.value.shareId, JSON.stringify({ nope: true }));
    expect(await loadShareForViewer(store, result.value.shareId)).toBeNull();
    expect(await loadShareForViewer(store, 'missing')).toBeNull();
  });
});

describe('refreshShare', () => {
  it('skips a fresh snapshot and mirrors a changed one', async () => {
    const { store, metas, calls } = fakeStore();
    const document = fixture();
    const published = await publishShare({ store, document, now: () => fixedDate });
    if (!published.ok) throw new Error('expected publish to succeed');

    const fresh = await refreshShare({
      store,
      meta: published.value,
      document,
      now: () => new Date('2026-12-02T10:00:00.000Z'),
    });
    expect(fresh.ok && fresh.value.refreshed).toBe(false);
    expect(calls.put).toBe(1);

    document.metadata.updatedAt = '2026-12-02T11:00:00.000Z';
    const mirrored = await refreshShare({
      store,
      meta: published.value,
      document,
      now: () => new Date('2026-12-02T11:30:00.000Z'),
    });
    expect(mirrored.ok && mirrored.value.refreshed).toBe(true);
    expect(calls.put).toBe(2);
    const meta = metas.get(published.value.shareId);
    expect(meta?.updatedAt).toBe('2026-12-02T11:00:00.000Z');
    expect(meta?.publishedAt).toBe('2026-12-02T09:00:00.000Z'); // publish time preserved
    expect(meta?.mirroredAt).toBe('2026-12-02T11:30:00.000Z');
  });

  it('mirrors when a referenced asset is missing from the share', async () => {
    const { store, assets, calls } = fakeStore();
    const document = fixture();
    const blobs = new MemoryAssetBlobStore();
    const asset = createImageAsset({ id: 'img1', mimeType: 'image/png', width: 8, height: 8 });
    document.assets['img1'] = asset;
    document.pages[0]?.elements.push(createImageElement({ id: 'im1', assetId: 'img1' }));
    await blobs.put('img1', new Blob(['png-bytes'], { type: 'image/png' }));

    const published = await publishShare({ store, document, assets: blobs, now: () => fixedDate });
    if (!published.ok) throw new Error('expected publish to succeed');
    assets.get(published.value.shareId)?.delete('img1'); // simulate a torn mirror

    const mirrored = await refreshShare({
      store,
      meta: published.value,
      document,
      assets: blobs,
      now: () => new Date('2026-12-02T10:00:00.000Z'),
    });
    expect(mirrored.ok && mirrored.value.refreshed).toBe(true);
    expect(calls.put).toBe(2);
    expect(assets.get(published.value.shareId)?.has('img1')).toBe(true);
  });
});

describe('unpublish and read-only access', () => {
  it('removes the snapshot entirely', async () => {
    const { store, metas } = fakeStore();
    const document = fixture();
    const published = await publishShare({ store, document, now: () => fixedDate });
    if (!published.ok) throw new Error('expected publish to succeed');
    await unpublishShare(store, published.value.shareId);
    expect(metas.size).toBe(0);
    expect(await loadShareForViewer(store, published.value.shareId)).toBeNull();
  });

  it('exposes assets read-only to viewers', async () => {
    const { store } = fakeStore();
    const reader = publicAssetReader(store, 'shr_x');
    await expect(reader.put('a', new Blob([]))).rejects.toThrow(/read-only/);
    await expect(reader.delete('a')).rejects.toThrow(/read-only/);
  });
});

describe('publishErrorMessage', () => {
  it('calls out outdated security rules instead of blaming the connection', () => {
    const denied = Object.assign(new Error('Missing or insufficient permissions.'), {
      code: 'permission-denied',
    });
    expect(publishErrorMessage(denied)).toContain('security rules');
    expect(publishErrorMessage(denied)).toContain('firebase-setup.md');
    expect(publishErrorMessage(denied)).not.toContain('connection');
    expect(publishErrorMessage(new Error('PERMISSION_DENIED: Missing or insufficient permissions.'))).toContain(
      'security rules',
    );
  });

  it('separates expired sessions and network trouble', () => {
    const expired = Object.assign(new Error('No Firebase user is signed in.'), {
      code: 'unauthenticated',
    });
    expect(publishErrorMessage(expired)).toContain('Sign in again');

    const offline = Object.assign(new Error('Failed to fetch'), { code: 'unavailable' });
    expect(publishErrorMessage(offline)).toContain('Check your connection');
  });

  it('keeps unknown failures honest and includes the detail', () => {
    expect(publishErrorMessage(new Error('quota exceeded somehow'))).toContain(
      'quota exceeded somehow',
    );
    expect(publishErrorMessage(new Error('quota exceeded somehow'))).toContain('Nothing was published');
  });
});
