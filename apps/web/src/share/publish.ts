import {
  collectReferencedAssetIds,
  parseDocument,
  serializeDocument,
  type DesignDocument,
  type Result,
  err,
  ok,
} from '@opencanvas/document';
import type { AssetBlobStore } from '@opencanvas/storage';

/**
 * Published view links: a read-only snapshot of a design under `public/{shareId}` in the
 * owner's Firestore, readable by anyone with the link and writable only by the owner.
 * The sync pass keeps the snapshot mirroring the latest saved version (live mirror), and
 * Unpublish removes it entirely. The same route (`#/share/{id}`) serves browser-only links
 * and published ones — the viewer tries this browser first, then the cloud.
 */
export interface PublicShareMeta {
  shareId: string;
  ownerUid: string;
  projectId: string;
  name: string;
  /** `document.metadata.updatedAt` at snapshot time; the mirror freshness stamp. */
  updatedAt: string;
  publishedAt: string;
  mirroredAt: string;
}

/** What callers supply; the store stamps `ownerUid` from the signed-in account. */
export type PublicShareDraft = Omit<PublicShareMeta, 'ownerUid'>;

export interface PublicShareStore {
  getMeta(shareId: string): Promise<PublicShareMeta | null>;
  /** The serialized snapshot document, or null when missing or unreadable. */
  getDocument(shareId: string): Promise<string | null>;
  /** This account's published shares (registry), newest first. */
  listOwned(): Promise<PublicShareMeta[]>;
  /** Writes the snapshot (meta, document chunks, assets) and the owner registry entry. */
  put(draft: PublicShareDraft, document: string, assets: ReadonlyMap<string, Blob>): Promise<void>;
  /** Removes the snapshot, its asset bytes, and the registry entry. */
  remove(shareId: string): Promise<void>;
  listAssetIds(shareId: string): Promise<string[]>;
  putAsset(shareId: string, assetId: string, blob: Blob): Promise<void>;
  getAsset(shareId: string, assetId: string): Promise<Blob | undefined>;
  hasAsset(shareId: string, assetId: string): Promise<boolean>;
}

export interface PublishError {
  code: 'publish-failed';
  message: string;
  cause?: unknown;
}

/**
 * Recognises the failures we can act on and says something true about each. The generic
 * "check your connection" line is reserved for actual network trouble — a rules denial is
 * a deployment configuration problem, and the message must say so.
 */
export function publishErrorMessage(cause: unknown): string {
  const detail = cause instanceof Error ? cause.message : String(cause);
  const code =
    typeof cause === 'object' && cause !== null && 'code' in cause
      ? String((cause as { code: unknown }).code)
      : '';
  if (code.includes('permission-denied') || /insufficient permissions/i.test(detail)) {
    return 'Publishing is not enabled on this deployment yet: the cloud project\u2019s security rules need the published-links block from docs/firebase-setup.md (Firebase console \u2192 Firestore \u2192 Rules). Nothing was published; your design is safe.';
  }
  if (code.includes('unauthenticated') || /no firebase user|session/i.test(detail)) {
    return 'Your session expired before the link could be published. Sign in again and retry — your design is safe.';
  }
  if (code.includes('unavailable') || /network|offline|fetch|connection/i.test(detail)) {
    return 'The view link could not be published right now. Check your connection and try again — your design is safe.';
  }
  return `The view link could not be published right now (${detail}). Nothing was published; your design is safe.`;
}

function publishError(cause: unknown): PublishError {
  return {
    code: 'publish-failed',
    message: publishErrorMessage(cause),
    cause,
  };
}

/** Only `source: {type:'local'}` assets have bytes to copy; url/bundled ones resolve themselves. */
async function collectLocalAssets(
  document: DesignDocument,
  assets: AssetBlobStore | undefined,
): Promise<Map<string, Blob>> {
  const copies = new Map<string, Blob>();
  if (!assets) return copies;
  for (const assetId of collectReferencedAssetIds(document)) {
    const record = document.assets[assetId];
    if (record?.source.type !== 'local') continue;
    const blob = await assets.get(assetId).catch(() => undefined);
    if (blob) copies.set(assetId, blob);
  }
  return copies;
}

/** Creates a new unlisted share id and writes the full snapshot. */
export async function publishShare(options: {
  store: PublicShareStore;
  document: DesignDocument;
  assets?: AssetBlobStore;
  now?: () => Date;
}): Promise<Result<PublicShareMeta, PublishError>> {
  const { store, document } = options;
  const now = (options.now ?? (() => new Date()))();
  const stamp = now.toISOString();
  const shareId = `shr_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
  const draft: PublicShareDraft = {
    shareId,
    projectId: document.id,
    name: document.name,
    updatedAt: document.metadata.updatedAt,
    publishedAt: stamp,
    mirroredAt: stamp,
  };
  try {
    const blobs = await collectLocalAssets(document, options.assets);
    await store.put(draft, serializeDocument(document), blobs);
    return ok({ ...draft, ownerUid: '' });
  } catch (cause) {
    return err(publishError(cause));
  }
}

/**
 * Live mirror: rewrites the snapshot when the saved design moved on (or when referenced
 * assets are missing from the share), preserving the original publish time.
 */
export async function refreshShare(options: {
  store: PublicShareStore;
  meta: PublicShareMeta;
  document: DesignDocument;
  assets?: AssetBlobStore;
  now?: () => Date;
}): Promise<Result<{ refreshed: boolean; meta: PublicShareMeta }, PublishError>> {
  const { store, meta, document } = options;
  const now = (options.now ?? (() => new Date()))();
  try {
    const blobs = await collectLocalAssets(document, options.assets);
    let missingAsset = false;
    for (const assetId of blobs.keys()) {
      if (!(await store.hasAsset(meta.shareId, assetId))) {
        missingAsset = true;
        break;
      }
    }
    if (meta.updatedAt === document.metadata.updatedAt && !missingAsset) {
      return ok({ refreshed: false, meta });
    }
    const draft: PublicShareDraft = {
      shareId: meta.shareId,
      projectId: meta.projectId,
      name: document.name,
      updatedAt: document.metadata.updatedAt,
      publishedAt: meta.publishedAt,
      mirroredAt: now.toISOString(),
    };
    await store.put(draft, serializeDocument(document), blobs);
    return ok({ refreshed: true, meta: { ...draft, ownerUid: meta.ownerUid } });
  } catch (cause) {
    return err(publishError(cause));
  }
}

export async function unpublishShare(store: PublicShareStore, shareId: string): Promise<void> {
  await store.remove(shareId);
}

/** Viewer-side read: the published snapshot, or null when it never existed or was unpublished. */
export async function loadShareForViewer(
  store: PublicShareStore,
  shareId: string,
): Promise<DesignDocument | null> {
  try {
    const meta = await store.getMeta(shareId);
    if (!meta) return null;
    const raw = await store.getDocument(shareId);
    if (!raw) return null;
    const parsed = parseDocument(raw);
    if (!parsed.ok || parsed.value.document.id !== meta.projectId) return null;
    return parsed.value.document;
  } catch {
    return null;
  }
}

/** Read-only asset access for rendering a published share (public rules allow anonymous reads). */
export function publicAssetReader(store: PublicShareStore, shareId: string): AssetBlobStore {
  return {
    put: () => Promise.reject(new Error('Published shares are read-only.')),
    get: (assetId) => store.getAsset(shareId, assetId),
    has: (assetId) => store.hasAsset(shareId, assetId),
    delete: () => Promise.reject(new Error('Published shares are read-only.')),
    keys: () => store.listAssetIds(shareId),
  };
}
