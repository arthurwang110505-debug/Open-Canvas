import { createContext, useContext } from 'react';

import type { AutoSyncApi } from './useAutoSync';
import type { CloudPhase } from './useCloudConnection';

/**
 * App-level cloud state (auth phase + auto-sync status) shared with small surfaces — the
 * editor save status, the sidebar entry — without every one of them opening its own
 * Firebase connection.
 */
export interface CloudSyncInfo {
  phase: CloudPhase;
  account: string | null;
  sync: AutoSyncApi;
}

export const CloudSyncContext = createContext<CloudSyncInfo | null>(null);

/** The app-level cloud state, or null outside the provider (no cloud surfaces there). */
export function useCloudSync(): CloudSyncInfo | null {
  return useContext(CloudSyncContext);
}
