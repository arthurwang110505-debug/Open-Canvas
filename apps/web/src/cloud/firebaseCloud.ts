/**
 * Firebase-backed cloud services. The SDK is imported lazily so it stays out of the
 * main bundle: the app is local-first and only loads this module once the
 * deployment is configured. Everything runs on Firestore alone, so the free Spark
 * plan is enough — no Firebase Storage (Blaze-only) and no billing account.
 */
import { parseDocument, serializeDocument, type DesignDocument } from '@opencanvas/document';

import type { SavedVersion } from '../editor/versions';
import {
  SharedProjectStore,
  projectStoreError,
  type AssetBlobStore,
  type ProjectFolder,
  type ProjectOrganization,
  type ProjectOrganizationSnapshot,
  type ProjectStore,
  type ProjectStoreError,
  type StoredProject,
} from '@opencanvas/storage';
import { err, ok, type Result } from '@opencanvas/document';
import type { FirebaseApp, FirebaseOptions } from 'firebase/app';
import type { Auth, User } from 'firebase/auth';
import type * as FirestoreModule from 'firebase/firestore';
import type { Firestore } from 'firebase/firestore';
import { ownerFirebaseConfig } from './ownerConfig';
import { cloudError, type CloudAuth, type CloudErrorCode, type CloudError, type CloudServices, type CloudUser, type FirebaseConfig } from './types';
import type { OrgMetaStore } from './orgSync';
import type { CloudVersionMeta, VersionArchive } from './versionArchive';
import type {
  PublicShareDraft,
  PublicShareMeta,
  PublicShareStore,
} from '../share/publish';

/* ------------------------------------------------------------------ */
/* Record mapping (pure — unit tested without touching Firebase)        */
/* ------------------------------------------------------------------ */

/** Firestore document shape: the summary fields flattened plus the JSON document. */
export function toFirestoreRecord(record: StoredProject): Record<string, unknown> {
  return { ...record.summary, document: record.document };
}

export function fromFirestoreRecord(data: Record<string, unknown>): StoredProject | null {
  const { id, name, createdAt, updatedAt, size, pageCount, elementCount, document } = data;
  if (
    typeof id !== 'string' ||
    typeof name !== 'string' ||
    typeof createdAt !== 'string' ||
    typeof updatedAt !== 'string' ||
    typeof document !== 'string' ||
    typeof pageCount !== 'number' ||
    typeof elementCount !== 'number' ||
    typeof size !== 'object' ||
    size === null ||
    typeof (size as Record<string, unknown>)['width'] !== 'number' ||
    typeof (size as Record<string, unknown>)['height'] !== 'number'
  ) {
    return null;
  }
  const dims = size as { width: number; height: number };
  return {
    summary: {
      id,
      name,
      createdAt,
      updatedAt,
      size: { width: dims.width, height: dims.height },
      pageCount,
      elementCount,
    },
    document,
  };
}

const AUTH_MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'That email and password combination did not work.',
  'auth/invalid-email': 'That email address does not look right.',
  'auth/email-already-in-use': 'An account already exists for that email address.',
  'auth/weak-password': 'Use a password with at least six characters.',
  'auth/popup-closed-by-user': 'The sign-in window was closed before it finished.',
  'auth/network-request-failed': 'The network did not reach Firebase. Try again.',
  'auth/unauthorized-domain':
    "This site's domain is not authorized for sign-in. The operator needs to add it under Firebase \u2192 Authentication \u2192 Settings \u2192 Authorized domains.",
  'auth/operation-not-allowed': 'That sign-in method is not enabled for this Firebase project.',
  'auth/account-exists-with-different-credential':
    'An account already exists for that email with a different sign-in method.',
  'auth/too-many-requests': 'Too many attempts. Wait a moment and try again.',
};

export function mapAuthError(cause: unknown): { code: CloudErrorCode; message: string } {
  const code = typeof cause === 'object' && cause !== null && 'code' in cause ? String((cause).code) : '';
  const fallback = cause instanceof Error ? cause.message : String(cause);
  return { code: 'auth-failed', message: AUTH_MESSAGES[code] ?? fallback };
}

/* ------------------------------------------------------------------ */
/* Blob storage on Firestore (chunked — free Spark plan friendly)      */
/* ------------------------------------------------------------------ */

/**
 * The document-oriented Firestore facade the store calls, injected so tests can
 * fake it. Paths are segment arrays; `list` returns the direct children of a
 * collection. Missing documents read as `undefined`; deleting one is a no-op.
 */
export interface FirestoreDocs {
  get(path: string[]): Promise<Record<string, unknown> | undefined>;
  set(path: string[], data: Record<string, unknown>): Promise<void>;
  delete(path: string[]): Promise<void>;
  list(path: string[]): Promise<{ id: string; data: Record<string, unknown> }[]>;
}

/**
 * Assets live entirely in Firestore: one meta document per asset plus chunk
 * documents carrying base64 pieces. That keeps image sync working on the free
 * Spark plan — the Firebase Storage product is not used at all.
 *
 * Layout (below the project document):
 *   assets/{assetId}            → { bytes, mime, chunks }
 *   assets/{assetId}/chunks/{i} → { index, data }
 */
export const ASSET_CHUNK_CHARS = 500_000;

interface AssetMeta {
  bytes: number;
  mime: string;
  chunks: number;
}

function parseAssetMeta(data: Record<string, unknown> | undefined): AssetMeta | undefined {
  if (!data) return undefined;
  const { bytes, mime, chunks } = data;
  if (
    typeof bytes !== 'number' ||
    typeof mime !== 'string' ||
    typeof chunks !== 'number' ||
    bytes < 0 ||
    chunks < 0 ||
    !Number.isInteger(chunks)
  ) {
    return undefined;
  }
  return { bytes, mime, chunks };
}

export class FirestoreAssetBlobStore implements AssetBlobStore {
  constructor(
    private readonly docs: FirestoreDocs,
    private readonly uid: string,
    private readonly projectId: string,
    private readonly chunkChars: number = ASSET_CHUNK_CHARS,
  ) {}

  private metaPath(assetId: string): string[] {
    return ['users', this.uid, 'projects', this.projectId, 'assets', assetId];
  }

  private chunkPath(assetId: string, index: number): string[] {
    return [...this.metaPath(assetId), 'chunks', String(index)];
  }

  async put(assetId: string, blob: Blob): Promise<void> {
    const base64 = await blobToBase64(blob);
    const pieces: string[] = [];
    for (let i = 0; i < base64.length; i += this.chunkChars) {
      pieces.push(base64.slice(i, i + this.chunkChars));
    }
    const previous = parseAssetMeta(await this.docs.get(this.metaPath(assetId)));
    for (let index = 0; index < pieces.length; index += 1) {
      await this.docs.set(this.chunkPath(assetId, index), { index, data: pieces[index]! });
    }
    // The meta document is the completion marker: it is written after the chunks.
    await this.docs.set(this.metaPath(assetId), { bytes: blob.size, mime: blob.type, chunks: pieces.length });
    // A previous, longer version of this asset may have left chunks behind.
    if (previous && previous.chunks > pieces.length) {
      for (let index = pieces.length; index < previous.chunks; index += 1) {
        await this.docs.delete(this.chunkPath(assetId, index));
      }
    }
  }

  async get(assetId: string): Promise<Blob | undefined> {
    const meta = parseAssetMeta(await this.docs.get(this.metaPath(assetId)));
    if (!meta) return undefined;
    if (meta.chunks === 0) return meta.bytes === 0 ? new Blob([], { type: meta.mime }) : undefined;
    const parts = await Promise.all(
      Array.from({ length: meta.chunks }, (_unused, index) => this.docs.get(this.chunkPath(assetId, index))),
    );
    let base64 = '';
    for (const part of parts) {
      const data = part?.['data'];
      if (typeof data !== 'string') return undefined; // partial upload: treat as missing
      base64 += data;
    }
    return base64ToBlob(base64, meta.mime, meta.bytes);
  }

  async has(assetId: string): Promise<boolean> {
    return parseAssetMeta(await this.docs.get(this.metaPath(assetId))) !== undefined;
  }

  async delete(assetId: string): Promise<void> {
    const meta = parseAssetMeta(await this.docs.get(this.metaPath(assetId)));
    if (meta) {
      for (let index = 0; index < meta.chunks; index += 1) {
        await this.docs.delete(this.chunkPath(assetId, index));
      }
    }
    await this.docs.delete(this.metaPath(assetId));
  }

  async keys(): Promise<string[]> {
    const listed = await this.docs.list(['users', this.uid, 'projects', this.projectId, 'assets']);
    return listed.map((entry) => entry.id);
  }
}

/* ------------------------------------------------------------------ */
/* Chunked Firestore version archive                                   */
/* ------------------------------------------------------------------ */

interface CloudVersionRecord extends CloudVersionMeta {
  bytes: number;
  mime: string;
  chunks: number;
}

function parseVersionRecord(
  id: string,
  data: Record<string, unknown> | undefined,
): CloudVersionRecord | undefined {
  if (!data) return undefined;
  const { name, createdAt, source, bytes, mime, chunks } = data;
  if (typeof name !== 'string' || name.trim().length === 0) return undefined;
  if (typeof createdAt !== 'string' || Number.isNaN(Date.parse(createdAt))) return undefined;
  if (source !== 'manual' && source !== 'auto' && source !== 'restore-safety') return undefined;
  const meta = parseAssetMeta({ bytes, mime, chunks });
  if (!meta) return undefined;
  return {
    id,
    name: name.trim().slice(0, 60),
    createdAt,
    source,
    bytes: meta.bytes,
    mime: meta.mime,
    chunks: meta.chunks,
  };
}

/**
 * Version snapshots live in Firestore next to the project: one meta document per version
 * plus chunk documents carrying base64 pieces of the serialized document. Same Spark-plan
 * layout as assets — the meta document is written last and marks a complete upload.
 *
 * Layout (below the project document):
 *   versions/{versionId}            → { name, createdAt, source, bytes, mime, chunks }
 *   versions/{versionId}/chunks/{i} → { index, data }
 */
export class FirestoreVersionArchive implements VersionArchive {
  constructor(
    private readonly docs: FirestoreDocs,
    private readonly uid: () => string,
    private readonly chunkChars: number = ASSET_CHUNK_CHARS,
  ) {}

  private metaPath(projectId: string, versionId: string): string[] {
    return ['users', this.uid(), 'projects', projectId, 'versions', versionId];
  }

  private chunkPath(projectId: string, versionId: string, index: number): string[] {
    return [...this.metaPath(projectId, versionId), 'chunks', String(index)];
  }

  private versionsPath(projectId: string): string[] {
    return ['users', this.uid(), 'projects', projectId, 'versions'];
  }

  async list(projectId: string): Promise<CloudVersionMeta[]> {
    const listed = await this.docs.list(this.versionsPath(projectId));
    return listed
      .map((entry) => parseVersionRecord(entry.id, entry.data))
      .filter((entry): entry is CloudVersionRecord => entry !== undefined)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((entry) => ({
        id: entry.id,
        name: entry.name,
        createdAt: entry.createdAt,
        source: entry.source,
      }));
  }

  async upload(projectId: string, version: SavedVersion): Promise<void> {
    const json = serializeDocument(version.document);
    const blob = new Blob([json], { type: 'application/json' });
    const base64 = await blobToBase64(blob);
    const pieces: string[] = [];
    for (let i = 0; i < base64.length; i += this.chunkChars) {
      pieces.push(base64.slice(i, i + this.chunkChars));
    }
    for (let index = 0; index < pieces.length; index += 1) {
      await this.docs.set(this.chunkPath(projectId, version.id, index), { index, data: pieces[index]! });
    }
    // The meta document is the completion marker: written after the chunks.
    await this.docs.set(this.metaPath(projectId, version.id), {
      name: version.name,
      createdAt: version.createdAt,
      source: version.source,
      bytes: blob.size,
      mime: blob.type,
      chunks: pieces.length,
    });
  }

  async download(projectId: string, versionId: string): Promise<DesignDocument | null> {
    const record = parseVersionRecord(
      versionId,
      await this.docs.get(this.metaPath(projectId, versionId)),
    );
    if (!record) return null;
    const parts = await Promise.all(
      Array.from({ length: record.chunks }, (_unused, index) =>
        this.docs.get(this.chunkPath(projectId, versionId, index)),
      ),
    );
    let base64 = '';
    for (const part of parts) {
      const data = part?.['data'];
      if (typeof data !== 'string') return null; // partial upload: treat as missing
      base64 += data;
    }
    const blob = base64ToBlob(base64, record.mime, record.bytes);
    if (!blob) return null;
    const parsed = parseDocument(await blob.text());
    if (!parsed.ok || parsed.value.document.id !== projectId) return null;
    return parsed.value.document;
  }

  async remove(projectId: string, versionId: string): Promise<void> {
    const record = parseVersionRecord(
      versionId,
      await this.docs.get(this.metaPath(projectId, versionId)),
    );
    if (record) {
      for (let index = 0; index < record.chunks; index += 1) {
        await this.docs.delete(this.chunkPath(projectId, versionId, index));
      }
    }
    await this.docs.delete(this.metaPath(projectId, versionId));
  }
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function base64ToBlob(base64: string, mime: string, expectedBytes: number): Blob | undefined {
  try {
    const binary = atob(base64);
    if (binary.length !== expectedBytes) return undefined; // corruption guard
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  } catch {
    return undefined;
  }
}

/* ------------------------------------------------------------------ */
/* Organization metadata (stars, folders, trash at users/{uid}/org)    */
/* ------------------------------------------------------------------ */

function parseOrgRecord(value: unknown): ProjectOrganization | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record['projectId'] !== 'string' || typeof record['updatedAt'] !== 'string') {
    return null;
  }
  return {
    projectId: record['projectId'],
    starred: record['starred'] === true,
    folderId: typeof record['folderId'] === 'string' ? record['folderId'] : null,
    deletedAt: typeof record['deletedAt'] === 'string' ? record['deletedAt'] : null,
    updatedAt: record['updatedAt'],
  };
}

function parseOrgFolder(value: unknown): ProjectFolder | null {
  if (typeof value !== 'object' || value === null) return null;
  const folder = value as Record<string, unknown>;
  if (
    typeof folder['id'] !== 'string' ||
    typeof folder['name'] !== 'string' ||
    typeof folder['createdAt'] !== 'string' ||
    typeof folder['updatedAt'] !== 'string'
  ) {
    return null;
  }
  return {
    id: folder['id'],
    name: folder['name'],
    createdAt: folder['createdAt'],
    updatedAt: folder['updatedAt'],
  };
}

/** One document per account holding the merged organization snapshot. */
export class FirestoreOrgMetaStore implements OrgMetaStore {
  constructor(
    private readonly docs: FirestoreDocs,
    private readonly uid: () => string,
  ) {}

  private metaPath(): string[] {
    return ['users', this.uid(), 'org', 'meta'];
  }

  async get(): Promise<ProjectOrganizationSnapshot | null> {
    const data = await this.docs.get(this.metaPath());
    if (!data) return null;
    const projects = Array.isArray(data['projects'])
      ? data['projects'].map(parseOrgRecord).filter((r): r is ProjectOrganization => r !== null)
      : [];
    const folders = Array.isArray(data['folders'])
      ? data['folders'].map(parseOrgFolder).filter((f): f is ProjectFolder => f !== null)
      : [];
    return { projects, folders };
  }

  async put(snapshot: ProjectOrganizationSnapshot): Promise<void> {
    await this.docs.set(this.metaPath(), {
      projects: snapshot.projects,
      folders: snapshot.folders,
      updatedAt: new Date().toISOString(),
    });
  }
}

/* ------------------------------------------------------------------ */
/* Public view links (read-only snapshots at public/{shareId})         */
/* ------------------------------------------------------------------ */

function parseShareMeta(data: Record<string, unknown> | undefined, shareId: string): PublicShareMeta | undefined {
  if (!data) return undefined;
  const { ownerUid, projectId, name, updatedAt, publishedAt, mirroredAt } = data;
  if (typeof ownerUid !== 'string' || ownerUid.length === 0) return undefined;
  if (typeof projectId !== 'string' || projectId.length === 0) return undefined;
  if (typeof name !== 'string') return undefined;
  if (
    typeof updatedAt !== 'string' ||
    typeof publishedAt !== 'string' ||
    typeof mirroredAt !== 'string'
  ) {
    return undefined;
  }
  return { shareId, ownerUid, projectId, name, updatedAt, publishedAt, mirroredAt };
}

interface ShareBlobMeta {
  bytes: number;
  mime: string;
  chunks: number;
}

function parseShareBlobMeta(data: Record<string, unknown> | undefined): ShareBlobMeta | undefined {
  return parseAssetMeta(data);
}

/**
 * Published view links in Firestore: `public/{shareId}` carries the snapshot meta plus
 * chunked document bytes, `public/{shareId}/assets/{assetId}` the referenced image bytes,
 * and `users/{uid}/publicShares/{shareId}` the owner's registry (for mirroring). Every
 * document carries `ownerUid` so the security rules can enforce owner-only writes without
 * extra reads. Anyone can read a share; only its owner can write or delete it.
 */
export class FirestorePublicShareStore implements PublicShareStore {
  constructor(
    private readonly docs: FirestoreDocs,
    private readonly uid: () => string,
    private readonly chunkChars: number = ASSET_CHUNK_CHARS,
  ) {}

  private root(shareId: string): string[] {
    return ['public', shareId];
  }

  private chunkPath(shareId: string, index: number): string[] {
    return [...this.root(shareId), 'chunks', String(index)];
  }

  private assetPath(shareId: string, assetId: string): string[] {
    return [...this.root(shareId), 'assets', assetId];
  }

  private assetChunkPath(shareId: string, assetId: string, index: number): string[] {
    return [...this.assetPath(shareId, assetId), 'chunks', String(index)];
  }

  private registryPath(shareId: string): string[] {
    return ['users', this.uid(), 'publicShares', shareId];
  }

  private async writeBlob(
    metaPath: string[],
    chunkPath: (index: number) => string[],
    blob: Blob,
    extraMeta: Record<string, unknown> = {},
  ): Promise<void> {
    const base64 = await blobToBase64(blob);
    const pieces: string[] = [];
    for (let i = 0; i < base64.length; i += this.chunkChars) {
      pieces.push(base64.slice(i, i + this.chunkChars));
    }
    for (let index = 0; index < pieces.length; index += 1) {
      await this.docs.set(chunkPath(index), {
        ownerUid: this.uid(),
        index,
        data: pieces[index]!,
      });
    }
    // The meta document is the completion marker: written after the chunks.
    await this.docs.set(metaPath, {
      ownerUid: this.uid(),
      ...extraMeta,
      bytes: blob.size,
      mime: blob.type,
      chunks: pieces.length,
    });
  }

  private async readBlob(metaPath: string[], chunkPath: (index: number) => string[]): Promise<Blob | undefined> {
    const meta = parseShareBlobMeta(await this.docs.get(metaPath));
    if (!meta) return undefined;
    if (meta.chunks === 0) return meta.bytes === 0 ? new Blob([], { type: meta.mime }) : undefined;
    const parts = await Promise.all(
      Array.from({ length: meta.chunks }, (_unused, index) => this.docs.get(chunkPath(index))),
    );
    let base64 = '';
    for (const part of parts) {
      const data = part?.['data'];
      if (typeof data !== 'string') return undefined;
      base64 += data;
    }
    return base64ToBlob(base64, meta.mime, meta.bytes);
  }

  private async readBlobText(metaPath: string[], chunkPath: (index: number) => string[]): Promise<string | null> {
    const blob = await this.readBlob(metaPath, chunkPath);
    if (!blob) return null;
    return new TextDecoder().decode(await blob.arrayBuffer());
  }

  async getMeta(shareId: string): Promise<PublicShareMeta | null> {
    return parseShareMeta(await this.docs.get(this.root(shareId)), shareId) ?? null;
  }

  async getDocument(shareId: string): Promise<string | null> {
    return this.readBlobText(this.root(shareId), (index) => this.chunkPath(shareId, index));
  }

  async listOwned(): Promise<PublicShareMeta[]> {
    const listed = await this.docs.list(['users', this.uid(), 'publicShares']);
    return listed
      .map((entry) => parseShareMeta({ ...entry.data, ownerUid: this.uid() }, entry.id))
      .filter((entry): entry is PublicShareMeta => entry !== undefined)
      .sort((a, b) => b.mirroredAt.localeCompare(a.mirroredAt));
  }

  async put(draft: PublicShareDraft, document: string, assets: ReadonlyMap<string, Blob>): Promise<void> {
    const shareId = draft.shareId;
    const blob = new Blob([document], { type: 'application/json' });
    const meta = {
      projectId: draft.projectId,
      name: draft.name,
      updatedAt: draft.updatedAt,
      publishedAt: draft.publishedAt,
      mirroredAt: draft.mirroredAt,
    };
    // One meta write carries the share fields AND the blob completion marker together.
    await this.writeBlob(this.root(shareId), (index) => this.chunkPath(shareId, index), blob, meta);
    await this.docs.set(this.registryPath(shareId), { ownerUid: this.uid(), ...meta });
    for (const [assetId, assetBlob] of assets) {
      await this.writeBlob(
        this.assetPath(shareId, assetId),
        (index) => this.assetChunkPath(shareId, assetId, index),
        assetBlob,
      );
    }
  }

  async remove(shareId: string): Promise<void> {
    for (const assetId of await this.listAssetIds(shareId)) {
      const meta = parseShareBlobMeta(await this.docs.get(this.assetPath(shareId, assetId)));
      for (let index = 0; index < (meta?.chunks ?? 0); index += 1) {
        await this.docs.delete(this.assetChunkPath(shareId, assetId, index));
      }
      await this.docs.delete(this.assetPath(shareId, assetId));
    }
    const rootMeta = parseShareBlobMeta(await this.docs.get(this.root(shareId)));
    for (let index = 0; index < (rootMeta?.chunks ?? 0); index += 1) {
      await this.docs.delete(this.chunkPath(shareId, index));
    }
    await this.docs.delete(this.root(shareId));
    await this.docs.delete(this.registryPath(shareId));
  }

  async listAssetIds(shareId: string): Promise<string[]> {
    const folder = await this.docs.list([...this.root(shareId), 'assets']);
    return folder.map((entry) => entry.id);
  }

  async putAsset(shareId: string, assetId: string, blob: Blob): Promise<void> {
    await this.writeBlob(
      this.assetPath(shareId, assetId),
      (index) => this.assetChunkPath(shareId, assetId, index),
      blob,
    );
  }

  async getAsset(shareId: string, assetId: string): Promise<Blob | undefined> {
    return this.readBlob(this.assetPath(shareId, assetId), (index) =>
      this.assetChunkPath(shareId, assetId, index),
    );
  }

  async hasAsset(shareId: string, assetId: string): Promise<boolean> {
    return parseShareBlobMeta(await this.docs.get(this.assetPath(shareId, assetId))) !== undefined;
  }
}

/** Reads published shares without signing in; null when this deployment has no cloud. */
export async function createCloudPublicShareReader(): Promise<PublicShareStore | null> {
  const config = ownerFirebaseConfig();
  if (!config) return null;
  const result = await createFirebaseCloudServices(config);
  return result.ok ? result.value.publicShares : null;
}

/* ------------------------------------------------------------------ */
/* Firestore project store                                             */
/* ------------------------------------------------------------------ */

/** The pieces of the Firebase SDK the store calls, injected so tests can fake them. */
export interface FirebaseDeps {
  auth: Auth;
  uid: () => string;
  docs: FirestoreDocs;
}

class FirebaseProjectStore extends SharedProjectStore implements ProjectStore {
  constructor(private readonly deps: FirebaseDeps) {
    super();
  }

  private path(projectId: string): string[] {
    return ['users', this.deps.uid(), 'projects', projectId];
  }

  protected readRecord(projectId: string): Promise<StoredProject | undefined> {
    return this.deps.docs
      .get(this.path(projectId))
      .then((data) => (data ? (fromFirestoreRecord(data) ?? undefined) : undefined));
  }

  protected async readAllRecords(): Promise<StoredProject[]> {
    const listed = await this.deps.docs.list(['users', this.deps.uid(), 'projects']);
    const records: StoredProject[] = [];
    for (const entry of listed) {
      const record = fromFirestoreRecord(entry.data);
      if (record) records.push(record);
    }
    return records;
  }

  protected async writeRecord(record: StoredProject): Promise<void> {
    await this.deps.docs.set(this.path(record.summary.id), toFirestoreRecord(record));
  }

  protected removeRecord(projectId: string): Promise<void> {
    return this.deps.docs.delete(this.path(projectId));
  }

  protected async copyBlobs(fromProjectId: string, toProjectId: string): Promise<void> {
    const source = new FirestoreAssetBlobStore(this.deps.docs, this.deps.uid(), fromProjectId);
    const target = new FirestoreAssetBlobStore(this.deps.docs, this.deps.uid(), toProjectId);
    for (const assetId of await source.keys()) {
      const blob = await source.get(assetId);
      if (blob) await target.put(assetId, blob);
    }
  }

  protected async removeBlobs(projectId: string): Promise<void> {
    const blobs = new FirestoreAssetBlobStore(this.deps.docs, this.deps.uid(), projectId);
    for (const assetId of await blobs.keys()) await blobs.delete(assetId);
  }

  assetBlobStore(projectId: string): AssetBlobStore {
    return new FirestoreAssetBlobStore(this.deps.docs, this.deps.uid(), projectId);
  }

  protected override failure(cause: unknown, projectId?: string): ProjectStoreError {
    const code = typeof cause === 'object' && cause !== null && 'code' in cause ? String((cause).code) : '';
    if (code === 'auth/user-not-found' || code === 'auth/invalid-user-token') {
      return projectStoreError('storage-unavailable', 'You are signed out of the cloud. Sign in and try again.', projectId ? { projectId } : {});
    }
    return super.failure(cause, projectId);
  }
}

/** Creates the Firestore-backed `ProjectStore` half of the cloud services. */
export function createFirebaseProjectStore(deps: FirebaseDeps): ProjectStore {
  return new FirebaseProjectStore(deps);
}

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

function toCloudUser(user: User): CloudUser {
  return { uid: user.uid, email: user.email };
}

class FirebaseCloudAuth implements CloudAuth {
  constructor(
    private readonly auth: Auth,
    private readonly api: {
      signInWithEmail: (email: string, password: string) => Promise<User>;
      signUpWithEmail: (email: string, password: string) => Promise<User>;
      signInWithGoogle: () => Promise<User>;
      signOut: () => Promise<void>;
      onChange: (auth: Auth, listener: (user: User | null) => void) => () => void;
    },
  ) {}

  currentUser(): CloudUser | null {
    return this.auth.currentUser ? toCloudUser(this.auth.currentUser) : null;
  }

  observe(listener: (user: CloudUser | null) => void): () => void {
    return this.api.onChange(this.auth, (user) => listener(user ? toCloudUser(user) : null));
  }

  private async run(action: () => Promise<User>): Promise<Result<CloudUser, CloudError>> {
    try {
      return ok(toCloudUser(await action()));
    } catch (cause) {
      const mapped = mapAuthError(cause);
      return err(cloudError(mapped.code, mapped.message));
    }
  }

  signIn(email: string, password: string): Promise<Result<CloudUser, CloudError>> {
    return this.run(() => this.api.signInWithEmail(email, password));
  }

  signUp(email: string, password: string): Promise<Result<CloudUser, CloudError>> {
    return this.run(() => this.api.signUpWithEmail(email, password));
  }

  signInWithGoogle(): Promise<Result<CloudUser, CloudError>> {
    return this.run(() => this.api.signInWithGoogle());
  }

  async signOut(): Promise<void> {
    await this.api.signOut();
  }
}

/* ------------------------------------------------------------------ */
/* Assembly                                                            */
/* ------------------------------------------------------------------ */

export async function createFirebaseCloudServices(
  config: FirebaseConfig,
): Promise<Result<CloudServices, CloudError>> {
  try {
    const [appMod, authMod, firestoreMod] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('firebase/firestore'),
    ]);

    const options: FirebaseOptions = { ...config };
    const app: FirebaseApp =
      appMod.getApps().length > 0 ? appMod.getApps()[0]! : appMod.initializeApp(options);

    const auth = authMod.getAuth(app);
    const firestore = tryFirestore(firestoreMod, app);

    const deps: FirebaseDeps = {
      auth,
      uid: () => {
        const user = auth.currentUser;
        if (!user) throw new Error('No Firebase user is signed in.');
        return user.uid;
      },
      docs: {
        get: async (path) => {
          const snapshot = await firestoreMod.getDoc(firestoreMod.doc(firestore, path.join('/')));
          return snapshot.exists() ? snapshot.data() : undefined;
        },
        set: (path, data) => firestoreMod.setDoc(firestoreMod.doc(firestore, path.join('/')), data),
        delete: (path) => firestoreMod.deleteDoc(firestoreMod.doc(firestore, path.join('/'))),
        list: async (path) => {
          const snapshot = await firestoreMod.getDocs(firestoreMod.collection(firestore, path.join('/')));
          return snapshot.docs.map((one) => ({ id: one.id, data: one.data() }));
        },
      },
    };

    const authApi = {
      signInWithEmail: (email: string, password: string) =>
        authMod.signInWithEmailAndPassword(auth, email, password).then((credential) => credential.user),
      signUpWithEmail: (email: string, password: string) =>
        authMod.createUserWithEmailAndPassword(auth, email, password).then((credential) => credential.user),
      signInWithGoogle: () =>
        authMod.signInWithPopup(auth, new authMod.GoogleAuthProvider()).then((credential) => credential.user),
      signOut: () => authMod.signOut(auth),
      onChange: (target: Auth, listener: (user: User | null) => void) => {
        const unsubscribe = authMod.onAuthStateChanged(target, listener);
        return () => unsubscribe();
      },
    };

    return ok({
      auth: new FirebaseCloudAuth(auth, authApi),
      projects: createFirebaseProjectStore(deps),
      versions: new FirestoreVersionArchive(deps.docs, deps.uid),
      publicShares: new FirestorePublicShareStore(deps.docs, deps.uid),
      orgMeta: new FirestoreOrgMetaStore(deps.docs, deps.uid),
    });
  } catch (cause) {
    return err(
      cloudError(
        'network',
        `Firebase could not start: ${cause instanceof Error ? cause.message : String(cause)}`,
      ),
    );
  }
}

function tryFirestore(firestoreMod: typeof FirestoreModule, app: FirebaseApp): Firestore {
  try {
    return firestoreMod.initializeFirestore(app, {
      localCache: firestoreMod.persistentLocalCache({ tabManager: firestoreMod.persistentMultipleTabManager() }),
    });
  } catch {
    return firestoreMod.getFirestore(app);
  }
}
