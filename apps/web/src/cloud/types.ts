import type { Result } from '@opencanvas/document';
import type { ProjectStore } from '@opencanvas/storage';

import type { OrgMetaStore } from './orgSync';
import type { PublicShareStore } from '../share/publish';
import type { VersionArchive } from './versionArchive';

/**
 * The opt-in cloud layer (Milestone 5): the user connects their own Firebase project and gets
 * account-scoped backup and sync. Nothing here changes the local-first default — without a
 * connection the app is exactly the offline, no-account editor it has always been.
 */

/** The signed-in account. Anonymous use is simply `null`. */
export interface CloudUser {
  uid: string;
  email: string | null;
}

export type CloudErrorCode =
  | 'config-invalid'
  | 'not-signed-in'
  | 'auth-failed'
  | 'network'
  | 'unknown';

export interface CloudError {
  code: CloudErrorCode;
  message: string;
  cause?: unknown;
}

export function cloudError(
  code: CloudErrorCode,
  message: string,
  cause?: unknown,
): CloudError {
  return { code, message, ...(cause !== undefined ? { cause } : {}) };
}

export function describeCloudError(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (
    typeof cause === 'object' &&
    cause !== null &&
    'message' in cause &&
    typeof (cause).message === 'string'
  ) {
    return (cause as { message: string }).message;
  }
  return String(cause);
}

/** Account operations. Failures are returned, never thrown. */
export interface CloudAuth {
  currentUser(): CloudUser | null;
  /** Notifies on sign-in/out; returns an unsubscribe function. */
  observe(listener: (user: CloudUser | null) => void): () => void;
  signIn(email: string, password: string): Promise<Result<CloudUser, CloudError>>;
  signUp(email: string, password: string): Promise<Result<CloudUser, CloudError>>;
  signInWithGoogle(): Promise<Result<CloudUser, CloudError>>;
  signOut(): Promise<void>;
}

/**
 * Everything the app needs from a connected cloud: an account, a project store scoped to
 * that account, and the version archive. The project store speaks the exact same contract
 * as the local one (documents plus asset blobs), which is what lets the sync engine treat
 * both sides identically.
 */
export interface CloudServices {
  auth: CloudAuth;
  projects: ProjectStore;
  versions: VersionArchive;
  publicShares: PublicShareStore;
  orgMeta: OrgMetaStore;
}

/** The Firebase web app configuration the user pastes from their own project settings. */
export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}
