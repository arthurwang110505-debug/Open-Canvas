import type { ReactNode } from 'react';

import { CloudSyncContext, type CloudSyncInfo } from './CloudSyncContext';

export function CloudSyncProvider({
  value,
  children,
}: {
  value: CloudSyncInfo;
  children: ReactNode;
}) {
  return <CloudSyncContext.Provider value={value}>{children}</CloudSyncContext.Provider>;
}
