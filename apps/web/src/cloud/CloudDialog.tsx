import { Button } from '@opencanvas/ui';
import { Cloud, CloudOff, LogOut, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { ProjectStore } from '@opencanvas/storage';
import type { Result } from '@opencanvas/document';
import { AuthForm, CLOUD_SYNC_NOTE, CLOUD_SYNC_SIGNIN_NOTE } from './AuthForm';
import { navigate } from '../router';
import {
  createLocalStorageSyncStateStore,
  syncProjectStores,
  type SyncReport,
} from './syncEngine';
import { useCloudConnection } from './useCloudConnection';
import { describeCloudError, type CloudError, type CloudServices, type FirebaseConfig } from './types';
import { Modal } from '../projects/Modal';

interface CloudDialogProps {
  local: ProjectStore;
  onClose: () => void;
  /** Called after a sync so the dashboard can refresh its project list. */
  onSynced?: () => void;
  /** Injectable for tests; defaults to the real lazy Firebase loader. */
  createServices?: (config: FirebaseConfig) => Promise<Result<CloudServices, CloudError>>;
}

/**
 * Sync management over the connected cloud: connect (first run), sign in, sync now with an
 * honest report, sign out. The state machine is shared with the login page via
 * `useCloudConnection`; this dialog adds the sync action on top.
 */
export function CloudDialog({ local, onClose, onSynced, createServices }: CloudDialogProps) {
  const cloud = useCloudConnection(createServices);
  const [report, setReport] = useState<SyncReport | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const stateRef = useRef(createLocalStorageSyncStateStore());

  const busy = cloud.busy || syncing;

  // A sign-in made through this dialog closes it: the user is where they wanted to be.
  const submittedRef = useRef(false);
  useEffect(() => {
    if (submittedRef.current && cloud.phase === 'signed-in') {
      submittedRef.current = false;
      onClose();
    }
  }, [cloud.phase, onClose]);

  const runSync = async () => {
    const services = cloud.services;
    if (!services) return;
    setSyncing(true);
    setSyncError(null);
    setReport(null);
    const result = await syncProjectStores({
      local,
      cloud: services.projects,
      state: stateRef.current,
    });
    setSyncing(false);
    if (!result.ok) {
      setSyncError(describeCloudError(result.error));
      return;
    }
    setReport(result.value);
    onSynced?.();
  };

  const error = syncError ?? cloud.error;

  return (
    <Modal labelledBy="cloud-dialog-title" onClose={onClose} className="max-w-[520px]">
      <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
            {cloud.phase === 'signed-in' ? <Cloud className="size-4" /> : <CloudOff className="size-4" />}
          </span>
          <h2 id="cloud-dialog-title" className="mt-2 text-lg font-semibold">
            {cloud.phase === 'signed-out' ? 'Sign in to enable cloud sync' : 'Cloud sync'}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {cloud.phase === 'signed-out' ? CLOUD_SYNC_SIGNIN_NOTE : CLOUD_SYNC_NOTE} Starred
            flags, folders and trash stay on this device.
          </p>
        </div>
      </header>

      <div className="space-y-4 px-5 py-4">
        {error ? (
          <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        {cloud.phase === 'starting' ? <p className="text-sm text-muted-foreground">Connecting…</p> : null}

        {cloud.phase === 'unconfigured' ? (
          <div className="rounded-xl border border-border bg-muted/30 px-4 py-5 text-center">
            <p className="text-sm font-medium">Cloud sync is not available yet</p>
            <p className="mt-1.5 text-sm text-muted-foreground">
              This deployment has not connected a cloud. You can design, export and present
              without signing in.
            </p>
          </div>
        ) : null}

        {cloud.phase === 'signed-out' ? (
          <AuthForm
            busy={busy}
            onSignIn={(email, password) => {
              submittedRef.current = true;
              cloud.signIn(email, password);
            }}
            onSignUp={(email, password) => {
              submittedRef.current = true;
              cloud.signUp(email, password);
            }}
            onGoogle={() => {
              submittedRef.current = true;
              cloud.signInWithGoogle();
            }}
          />
        ) : null}

        {cloud.phase === 'signed-in' ? (
          <div className="space-y-3">
            <p className="text-sm">
              Signed in as <span className="font-medium">{cloud.account ?? 'your account'}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void runSync()} disabled={busy}>
                <RefreshCw className="size-4" />
                {syncing ? 'Syncing…' : 'Sync now'}
              </Button>
              <Button variant="outline" onClick={cloud.signOut} disabled={busy}>
                <LogOut className="size-4" />
                Sign out
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  onClose();
                  navigate({ name: 'account' });
                }}
              >
                Account dashboard
              </Button>
            </div>
            {report ? (
              <p role="status" className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm">
                Pushed {report.pushed.length}, pulled {report.pulled.length}, conflicts{' '}
                {report.conflicts.length}, removed locally {report.deletedLocally.length}, removed
                from cloud {report.deletedRemotely.length}.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      <footer className="flex items-center justify-between gap-3 border-t border-border px-5 py-4">
        <span />
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      </footer>
    </Modal>
  );
}
