import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CloudSyncProvider } from './CloudSyncProvider';
import { CloudSaveStatus } from './SyncStatus';
import type { AutoSyncApi } from './useAutoSync';
import type { CloudPhase } from './useCloudConnection';

function syncApi(overrides: Partial<AutoSyncApi> = {}): AutoSyncApi {
  return {
    status: 'idle',
    lastSyncedAt: null,
    lastError: null,
    syncNow: () => undefined,
    ...overrides,
  };
}

function renderStatus(phase: CloudPhase, sync: AutoSyncApi = syncApi()) {
  return render(
    <CloudSyncProvider value={{ phase, account: 'me@example.com', sync }}>
      <CloudSaveStatus now={() => 1_700_000_100_000} />
    </CloudSyncProvider>,
  );
}

describe('CloudSaveStatus', () => {
  afterEach(() => {
    window.location.hash = '';
    sessionStorage.clear();
  });

  it('offers sign-in with a return path while signed out', () => {
    window.location.hash = '#/design/doc_a';
    renderStatus('signed-out');
    expect(screen.getByText('Sign in to sync')).toBeTruthy();

    fireEvent.click(screen.getByText('Sign in to sync'));
    expect(window.location.hash).toBe('#/login');
    expect(sessionStorage.getItem('oc:login-next')).toBe('#/design/doc_a');
  });

  it('shows nothing when the deployment has no cloud', () => {
    const { container } = renderStatus('unconfigured');
    expect(container.textContent).toBe('');
  });

  it('reports an in-flight sync', () => {
    renderStatus('signed-in', syncApi({ status: 'syncing' }));
    expect(screen.getByText('Syncing to cloud…')).toBeTruthy();
  });

  it('reports the last successful sync', () => {
    renderStatus('signed-in', syncApi({ status: 'idle', lastSyncedAt: 1_700_000_000_000 }));
    expect(screen.getByText(/Saved to cloud/)).toBeTruthy();
  });

  it('offers a retry with the failure reason when paused', () => {
    const retry = vi.fn();
    renderStatus('signed-in', syncApi({ status: 'error', lastError: 'boom', syncNow: retry }));
    const paused = screen.getByText('Sync paused — retry');
    expect(paused.getAttribute('title')).toBe('boom');
    fireEvent.click(paused);
    expect(retry).toHaveBeenCalled();
  });

  it('says offline saves stay local', () => {
    renderStatus('signed-in', syncApi({ status: 'offline' }));
    expect(screen.getByText(/Offline — saves stay on this device/)).toBeTruthy();
  });
});
