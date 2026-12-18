import { createContext, useContext } from 'react';

import type { AutoSyncApi } from './useAutoSync';
import type { CloudPhase } from './useCloudConnection';
import type { PublicShareStore } from '../share/publish';
import type { VersionArchive } from './versionArchive';

/**
 * App-level cloud state (auth phase + auto-sync status) shared with small surfaces — the
 * editor save status, the sidebar entry — without every one of them opening its own
 * Firebase connection.
 */
export interface CloudSyncInfo {
  phase: CloudPhase;
  account: string | null;
  sync: AutoSyncApi;
  /** The account's version archive while signed in; null when there is no cloud. */
  archive?: VersionArchive | null;
  /** The account's published-view-link store while signed in; null when there is no cloud. */
  shares?: PublicShareStore | null;
}

export const CloudSyncContext = createContext<CloudSyncInfo | null>(null);

/** The app-level cloud state, or null outside the provider (no cloud surfaces there). */
export function useCloudSync(): CloudSyncInfo | null {
  return useContext(CloudSyncContext);
}
