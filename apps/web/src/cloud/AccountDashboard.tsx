import { Button } from '@opencanvas/ui';
import {
  ArrowLeft,
  Check,
  Cloud,
  HardDrive,
  LogOut,
  RefreshCw,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import type { ProjectStore } from '@opencanvas/storage';
import type { Result } from '@opencanvas/document';
import { navigate } from '../router';
import { formatTimestamp } from '../projects/format';
import { useProjects } from '../projects/useProjects';
import { AuthForm, FirebaseConfigForm } from './AuthForm';
import { cloudSyncNote } from './ownerConfig';
import {
  createLocalStorageSyncStateStore,
  syncProjectStores,
  type SyncReport,
} from './syncEngine';
import { useCloudConnection } from './useCloudConnection';
import { describeCloudError, type CloudError, type CloudServices, type FirebaseConfig } from './types';

interface AccountDashboardProps {
  /** Injectable for tests; defaults to the real lazy Firebase loader. */
  createServices?: (config: FirebaseConfig) => Promise<Result<CloudServices, CloudError>>;
  /** Defaults to the app-wide project store from context. */
  local?: ProjectStore;
}

interface Stats {
  localCount: number | null;
  cloudCount: number | null;
  lastSynced: string | null;
}

function StatCard({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border bg-panel p-5 shadow-card">
      <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
        {icon}
      </span>
      <p className="mt-3 text-2xl font-semibold tracking-tight">{value}</p>
      <p className="mt-1 text-sm text-muted-foreground">{label}</p>
    </div>
  );
}

function reportLine(report: SyncReport): string {
  return (
    `Pushed ${report.pushed.length}, pulled ${report.pulled.length}, ` +
    `conflicts ${report.conflicts.length}, removed locally ${report.deletedLocally.length}, ` +
    `removed from cloud ${report.deletedRemotely.length}.`
  );
}

/**
 * The account dashboard (`#/account`): one place for the signed-in user's account, cloud sync
 * and usage. Signed out, it is the sign-in surface — with a deployment-supplied Firebase config
 * there is nothing to set up first, and users just log in and design.
 */
export function AccountDashboard({ createServices, local }: AccountDashboardProps) {
  const context = useProjects();
  const store = local ?? context.store;
  const cloud = useCloudConnection(createServices);
  const [stats, setStats] = useState<Stats>({ localCount: null, cloudCount: null, lastSynced: null });
  const [report, setReport] = useState<SyncReport | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const stateRef = useRef(createLocalStorageSyncStateStore());

  const refreshStats = useCallback(async () => {
    const localList = await store.list();
    const localCount = localList.ok ? localList.value.length : null;
    let cloudCount: number | null = null;
    let lastSynced: string | null = null;
    if (localList.ok) {
      for (const summary of localList.value) {
        const stamp = stateRef.current.lastSyncedAt(summary.id);
        if (stamp && (lastSynced === null || stamp > lastSynced)) lastSynced = stamp;
      }
      if (cloud.services) {
        const cloudList = await cloud.services.projects.list();
        cloudCount = cloudList.ok ? cloudList.value.length : null;
      }
    }
    setStats({ localCount, cloudCount, lastSynced });
  }, [cloud.services, store]);

  useEffect(() => {
    // Deferred one tick so the stats update lands outside the effect body.
    void Promise.resolve().then(() => refreshStats());
  }, [refreshStats, report]);

  const runSync = async () => {
    const services = cloud.services;
    if (!services) return;
    setSyncing(true);
    setSyncError(null);
    setReport(null);
    const result = await syncProjectStores({
      local: store,
      cloud: services.projects,
      state: stateRef.current,
    });
    setSyncing(false);
    if (!result.ok) {
      setSyncError(describeCloudError(result.error));
      return;
    }
    setReport(result.value);
  };

  const busy = cloud.busy || syncing;
  const error = syncError ?? cloud.error;

  return (
    <div className="min-h-full bg-workspace">
      <header className="border-b border-border bg-panel">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3 px-5 py-5 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-2xl bg-primary/10 text-primary">
              <UserRound className="size-5" />
            </span>
            <div>
              <h1 className="text-lg font-semibold tracking-tight">Your account</h1>
              <p className="text-xs text-muted-foreground">
                {cloud.phase === 'signed-in'
                  ? cloudSyncNote(cloud.configSource)
                  : 'Sign in to turn on cloud sync for your designs.'}
              </p>
            </div>
          </div>
          <Button variant="ghost" onClick={() => navigate({ name: 'dashboard' })}>
            <ArrowLeft className="size-4" />
            Back to designs
          </Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl space-y-5 px-5 py-8 sm:px-8">
        {error ? (
          <p
            role="alert"
            className="rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}

        {cloud.phase === 'starting' ? (
          <p className="text-sm text-muted-foreground">Connecting…</p>
        ) : null}

        {cloud.phase === 'config' ? (
          <section className="rounded-2xl border border-border bg-panel p-6 shadow-card">
            <h2 className="text-base font-semibold tracking-tight">Connect a Firebase project</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              No cloud is configured for this deployment yet. Paste a Firebase web app config to
              enable sign-in and sync.
            </p>
            <div className="mt-4">
              <FirebaseConfigForm busy={busy} connectFromText={cloud.connectFromText} />
            </div>
          </section>
        ) : null}

        {cloud.phase === 'signed-out' ? (
          <section className="rounded-2xl border border-border bg-panel p-6 shadow-card">
            <h2 className="text-base font-semibold tracking-tight">Sign in</h2>
            <p className="mt-1 text-sm text-muted-foreground">{cloudSyncNote(cloud.configSource)}</p>
            <div className="mt-4">
              <AuthForm
                busy={busy}
                onSignIn={cloud.signIn}
                onSignUp={cloud.signUp}
                onGoogle={cloud.signInWithGoogle}
              />
            </div>
          </section>
        ) : null}

        {cloud.phase === 'signed-in' ? (
          <>
            <section className="flex items-center gap-4 rounded-2xl border border-border bg-panel p-6 shadow-card">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary text-lg font-semibold text-primary-foreground">
                {(cloud.account ?? '?').slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="truncate text-base font-semibold tracking-tight">{cloud.account}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5">
                    <Cloud className="size-3" aria-hidden="true" />
                    {cloud.configSource === 'owner'
                      ? 'OpenCanvas cloud sync'
                      : `Firebase · ${cloud.savedConfig?.projectId ?? 'connected'}`}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5">
                    <Check className="size-3 text-success" aria-hidden="true" />
                    Signed in
                  </span>
                </p>
              </div>
            </section>

            <section className="grid gap-4 sm:grid-cols-3">
              <StatCard
                icon={<HardDrive className="size-4.5" />}
                label="Designs on this device"
                value={stats.localCount === null ? '—' : String(stats.localCount)}
              />
              <StatCard
                icon={<Cloud className="size-4.5" />}
                label="Projects in the cloud"
                value={stats.cloudCount === null ? '—' : String(stats.cloudCount)}
              />
              <StatCard
                icon={<RefreshCw className="size-4.5" />}
                label="Last synced"
                value={stats.lastSynced ? formatTimestamp(stats.lastSynced) : 'Never'}
              />
            </section>

            <section className="rounded-2xl border border-border bg-panel p-6 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold tracking-tight">Cloud sync</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Documents and images sync both ways. Starred flags, folders and trash stay on
                    this device.
                  </p>
                </div>
                <Button onClick={() => void runSync()} disabled={busy}>
                  <RefreshCw className="size-4" />
                  {syncing ? 'Syncing…' : 'Sync now'}
                </Button>
              </div>
              {report ? (
                <p
                  role="status"
                  className="mt-4 rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm"
                >
                  {reportLine(report)}
                </p>
              ) : null}
            </section>

            <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-panel p-6 shadow-card">
              <Button onClick={() => navigate({ name: 'dashboard' })}>
                <Sparkles className="size-4" />
                Open the editor
              </Button>
              <Button variant="outline" onClick={cloud.signOut} disabled={busy}>
                <LogOut className="size-4" />
                Sign out
              </Button>
              {cloud.configSource === 'pasted' ? (
                <Button variant="ghost" onClick={cloud.forgetConfig} disabled={busy}>
                  <Trash2 className="size-4" />
                  Forget this Firebase config
                </Button>
              ) : null}
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}
