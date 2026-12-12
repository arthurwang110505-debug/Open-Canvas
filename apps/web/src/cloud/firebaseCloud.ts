/**
 * Firebase-backed cloud services. The SDK is imported lazily so it stays out of the
 * main bundle: the app is local-first and only loads this module once the user
 * connects their own Firebase project.
 */
import {
  SharedProjectStore,
  projectStoreError,
  type AssetBlobStore,
  type ProjectStore,
  type ProjectStoreError,
  type StoredProject,
} from '@opencanvas/storage';
import { err, ok, type Result } from '@opencanvas/document';
import type { FirebaseApp, FirebaseOptions } from 'firebase/app';
import type { Auth, User } from 'firebase/auth';
import type * as FirestoreModule from 'firebase/firestore';
import type { Firestore } from 'firebase/firestore';
import type { FirebaseStorage } from 'firebase/storage';
import { cloudError, type CloudAuth, type CloudErrorCode, type CloudError, type CloudServices, type CloudUser, type FirebaseConfig } from './types';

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
};

export function mapAuthError(cause: unknown): { code: CloudErrorCode; message: string } {
  const code = typeof cause === 'object' && cause !== null && 'code' in cause ? String((cause).code) : '';
  const fallback = cause instanceof Error ? cause.message : String(cause);
  return { code: 'auth-failed', message: AUTH_MESSAGES[code] ?? fallback };
}

/* ------------------------------------------------------------------ */
/* Blob storage on Firebase Storage                                    */
/* ------------------------------------------------------------------ */

function blobPath(projectId: string, assetId: string): string {
  return `projects/${projectId}/assets/${assetId}`;
}

class FirebaseAssetBlobStore implements AssetBlobStore {
  constructor(
    private readonly deps: FirebaseDeps,
    private readonly projectId: string,
  ) {}

  private ref(assetId: string) {
    return this.deps.storageRef(this.deps.storage, this.deps.uid() + '/' + blobPath(this.projectId, assetId));
  }

  async put(assetId: string, blob: Blob): Promise<void> {
    await this.deps.uploadBytes(this.ref(assetId), blob);
  }

  async get(assetId: string): Promise<Blob | undefined> {
    try {
      return await this.deps.getBlob(this.ref(assetId));
    } catch (cause) {
      if (isStorageMissing(cause)) return undefined;
      throw cause;
    }
  }

  async has(assetId: string): Promise<boolean> {
    return (await this.get(assetId)) !== undefined;
  }

  async delete(assetId: string): Promise<void> {
    try {
      await this.deps.deleteObject(this.ref(assetId));
    } catch (cause) {
      if (!isStorageMissing(cause)) throw cause;
    }
  }

  async keys(): Promise<string[]> {
    const listed = await this.deps.listAll(
      this.deps.storageRef(this.deps.storage, this.deps.uid() + '/' + `projects/${this.projectId}/assets`),
    );
    return listed.items.map((item) => item.name);
  }
}

function isStorageMissing(cause: unknown): boolean {
  return (
    typeof cause === 'object' &&
    cause !== null &&
    'code' in cause &&
    String((cause).code) === 'storage/object-not-found'
  );
}

/* ------------------------------------------------------------------ */
/* Firestore project store                                             */
/* ------------------------------------------------------------------ */

/** The pieces of the Firebase SDK the store calls, injected so tests can fake them. */
export interface FirebaseDeps {
  auth: Auth;
  firestore: Firestore;
  storage: FirebaseStorage;
  uid: () => string;
  firestoreSet: (firestore: Firestore, path: string[], data: Record<string, unknown>) => Promise<void>;
  firestoreGet: (firestore: Firestore, path: string[]) => Promise<StoredProject | undefined>;
  firestoreGetAll: (firestore: Firestore, path: string[]) => Promise<StoredProject[]>;
  firestoreDelete: (firestore: Firestore, path: string[]) => Promise<void>;
  storageRef: (storage: FirebaseStorage, path: string) => StorageReferenceLike;
  uploadBytes: (ref: StorageReferenceLike, blob: Blob) => Promise<void>;
  getBlob: (ref: StorageReferenceLike) => Promise<Blob>;
  deleteObject: (ref: StorageReferenceLike) => Promise<void>;
  listAll: (ref: StorageReferenceLike) => Promise<{ items: { name: string }[] }>;
}

export interface StorageReferenceLike {
  readonly fullPath: string;
}

class FirebaseProjectStore extends SharedProjectStore implements ProjectStore {
  constructor(private readonly deps: FirebaseDeps) {
    super();
  }

  private path(projectId: string): string[] {
    return ['users', this.deps.uid(), 'projects', projectId];
  }

  protected readRecord(projectId: string): Promise<StoredProject | undefined> {
    return this.deps.firestoreGet(this.deps.firestore, this.path(projectId));
  }

  protected readAllRecords(): Promise<StoredProject[]> {
    return this.deps.firestoreGetAll(this.deps.firestore, ['users', this.deps.uid(), 'projects']);
  }

  protected async writeRecord(record: StoredProject): Promise<void> {
    await this.deps.firestoreSet(this.deps.firestore, this.path(record.summary.id), toFirestoreRecord(record));
  }

  protected removeRecord(projectId: string): Promise<void> {
    return this.deps.firestoreDelete(this.deps.firestore, this.path(projectId));
  }

  protected async copyBlobs(fromProjectId: string, toProjectId: string): Promise<void> {
    const source = new FirebaseAssetBlobStore(this.deps, fromProjectId);
    const target = new FirebaseAssetBlobStore(this.deps, toProjectId);
    for (const assetId of await source.keys()) {
      const blob = await source.get(assetId);
      if (blob) await target.put(assetId, blob);
    }
  }

  protected async removeBlobs(projectId: string): Promise<void> {
    const blobs = new FirebaseAssetBlobStore(this.deps, projectId);
    for (const assetId of await blobs.keys()) await blobs.delete(assetId);
  }

  assetBlobStore(projectId: string): AssetBlobStore {
    return new FirebaseAssetBlobStore(this.deps, projectId);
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
    const [appMod, authMod, firestoreMod, storageMod] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('firebase/firestore'),
      import('firebase/storage'),
    ]);

    const options: FirebaseOptions = { ...config };
    const app: FirebaseApp =
      appMod.getApps().length > 0 ? appMod.getApps()[0]! : appMod.initializeApp(options);

    const auth = authMod.getAuth(app);
    const firestore = tryFirestore(firestoreMod, app);
    const storage = storageMod.getStorage(app);

    const deps: FirebaseDeps = {
      auth,
      firestore,
      storage,
      uid: () => {
        const user = auth.currentUser;
        if (!user) throw new Error('No Firebase user is signed in.');
        return user.uid;
      },
      firestoreSet: (fs, path, data) =>
        firestoreMod.setDoc(firestoreMod.doc(fs, path.join('/')), data),
      firestoreGet: async (fs, path) => {
        const snapshot = await firestoreMod.getDoc(firestoreMod.doc(fs, path.join('/')));
        return snapshot.exists() ? fromFirestoreRecord(snapshot.data()) ?? undefined : undefined;
      },
      firestoreGetAll: async (fs, path) => {
        const snapshot = await firestoreMod.getDocs(firestoreMod.collection(fs, path.join('/')));
        const records: StoredProject[] = [];
        for (const doc of snapshot.docs) {
          const record = fromFirestoreRecord(doc.data());
          if (record) records.push(record);
        }
        return records;
      },
      firestoreDelete: (fs, path) => firestoreMod.deleteDoc(firestoreMod.doc(fs, path.join('/'))),
      storageRef: (st, refPath) => storageMod.ref(st, refPath),
      uploadBytes: async (ref, blob) => {
        await storageMod.uploadBytes(ref as never, blob);
      },
      getBlob: (ref) => storageMod.getBlob(ref as never),
      deleteObject: (ref) => storageMod.deleteObject(ref as never),
      listAll: (ref) => storageMod.listAll(ref as never),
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
