import { Button, TooltipProvider } from '@opencanvas/ui';
import { LoaderCircle } from 'lucide-react';
import { Suspense, lazy, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';

import { CloudSyncProvider } from './cloud/CloudSyncProvider';
import { createLocalStorageSyncStateStore, syncProjectStores } from './cloud/syncEngine';
import { syncVersionArchive, VersionArchiveSyncState } from './cloud/versionArchive';
import { syncOrgMetadata } from './cloud/orgSync';
import { refreshShare } from './share/publish';
import { describeCloudError } from './cloud/types';
import { listVersions } from './editor/versions';
import { useAutoSync } from './cloud/useAutoSync';
import { useCloudConnection } from './cloud/useCloudConnection';
import { loadCustomFonts } from './fonts/customFonts';
import { useThemeEffect } from './useAppTheme';
import { Dashboard } from './projects/Dashboard';
import type { ProjectsServices } from './projects/ProjectsContext';
import { ProjectsProvider } from './projects/ProjectsProvider';
import { navigate, useRoute } from './router';
import { ProjectsContext } from './projects/ProjectsContext';

// The editor (canvas engine, panels, export pipeline) and the share viewer are split out of
// the entry bundle: the dashboard is the default route and should not pay for them in parse
// time. One megabyte-plus of editor code sat in the initial chunk before this split.
const ProjectEditor = lazy(() =>
  import('./projects/ProjectEditor').then((module) => ({ default: module.ProjectEditor })),
);
const ShareViewer = lazy(() =>
  import('./share/ShareViewer').then((module) => ({ default: module.ShareViewer })),
);
const LoginPage = lazy(() =>
  import('./cloud/LoginPage').then((module) => ({ default: module.LoginPage })),
);
const LandingPage = lazy(() =>
  import('./landing/LandingPage').then((module) => ({ default: module.LandingPage })),
);
const AccountDashboard = lazy(() =>
  import('./cloud/AccountDashboard').then((module) => ({ default: module.AccountDashboard })),
);

function RouteFallback({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="grid h-full place-items-center bg-background p-6"
    >
      <div className="flex flex-col items-center gap-3">
        <LoaderCircle className="size-6 animate-spin text-muted-foreground" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

function UnknownRoute({ path }: { path: string }) {
  return (
    <div className="grid h-full place-items-center bg-background p-6">
      <div className="max-w-md space-y-3 rounded-lg border border-border bg-panel p-6 text-center">
        <h1 className="font-semibold">Nothing here</h1>
        <p className="text-sm text-muted-foreground">
          No view matches <code className="font-mono">#{path}</code>.
        </p>
        <Button variant="secondary" size="sm" onClick={() => navigate({ name: 'dashboard' })}>
          Back to your designs
        </Button>
      </div>
    </div>
  );
}

/**
 * One app-level cloud connection and one auto-sync loop for the whole app, so the editor
 * save status, the sidebar and the sync surfaces all agree. Only app routes connect — the
 * landing page and the share viewer never pull in the Firebase bundle. Auto-sync runs
 * when a cloud is configured and the user is signed in: a debounced pass after every
 * local save, periodic passes, and passes on focus or network recovery.
 */
function CloudSyncRuntime({ children }: { children: ReactNode }) {
  const route = useRoute();
  const projects = useContext(ProjectsContext);
  const enabled =
    route.name === 'dashboard' || route.name === 'editor' || route.name === 'account';
  const cloud = useCloudConnection(undefined, { enabled });
  const stateRef = useRef(createLocalStorageSyncStateStore());
  const archiveStateRef = useRef(new VersionArchiveSyncState());
  const sync = useAutoSync({
    enabled: enabled && cloud.phase === 'signed-in',
    runSync: async () => {
      const services = cloud.services;
      if (!services || !projects) return;
      const result = await syncProjectStores({
        local: projects.store,
        cloud: services.projects,
        state: stateRef.current,
      });
      if (!result.ok) throw new Error(describeCloudError(result.error));
      // Best-effort version archive: failures never block project sync, the next pass retries.
      try {
        const summaries = await projects.store.list();
        if (summaries.ok) {
          for (const summary of summaries.value) {
            const versions = listVersions(summary.id);
            if (versions.length === 0 && archiveStateRef.current.known(summary.id).size === 0) {
              continue;
            }
            await syncVersionArchive({
              archive: services.versions,
              projectId: summary.id,
              versions,
              state: archiveStateRef.current,
            });
          }
        }
      } catch {
        // The archive is a bonus layer on top of project sync; skip quietly this pass.
      }
      // Best-effort organization metadata sync (stars, folders, trash) across devices.
      try {
        await syncOrgMetadata({
          organization: projects.organization,
          cloudMeta: services.orgMeta,
        });
      } catch {
        // Bonus layer as well; the next pass retries.
      }
      // Best-effort live mirror of published view links: viewers see the latest saved design.
      try {
        for (const meta of await services.publicShares.listOwned()) {
          const loaded = await projects.store.load(meta.projectId);
          if (!loaded.ok) continue; // not saved on this device; other devices may still mirror
          await refreshShare({
            store: services.publicShares,
            meta,
            document: loaded.value,
            assets: projects.store.assetBlobStore(meta.projectId),
          });
        }
      } catch {
        // The mirror is a bonus layer too; the next pass retries.
      }
    },
  });
  const value = useMemo(
    () => ({
      phase: cloud.phase,
      account: cloud.account,
      sync,
      archive: cloud.services?.versions ?? null,
      shares: cloud.services?.publicShares ?? null,
    }),
    [cloud.phase, cloud.account, cloud.services, sync],
  );
  return <CloudSyncProvider value={value}>{children}</CloudSyncProvider>;
}

function Routes() {
  const route = useRoute();
  switch (route.name) {
    case 'landing':
      return (
        <Suspense fallback={<RouteFallback label="Opening the homepage…" />}>
          <LandingPage />
        </Suspense>
      );
    case 'dashboard':
      return <Dashboard />;
    case 'login':
      return (
        <Suspense fallback={<RouteFallback label="Opening the sign-in page…" />}>
          <LoginPage />
        </Suspense>
      );
    case 'account':
      return (
        <Suspense fallback={<RouteFallback label="Opening your account…" />}>
          <AccountDashboard />
        </Suspense>
      );
    case 'editor':
      // Keyed by project so switching designs remounts the editor with a fresh store.
      return (
        <Suspense fallback={<RouteFallback label="Opening your design…" />}>
          <ProjectEditor key={route.projectId} projectId={route.projectId} />
        </Suspense>
      );
    case 'share':
      return (
        <Suspense fallback={<RouteFallback label="Opening shared design…" />}>
          <ShareViewer shareId={route.shareId} />
        </Suspense>
      );
    case 'not-found':
      return <UnknownRoute path={route.path} />;
  }
}

export interface AppProps {
  /** Persistence backend override (tests, alternative storage). */
  projects?: ProjectsServices;
}

/**
 * Two views: the local project dashboard (`#/`) and the editor for one design
 * (`#/design/<id>`). No account, server or AI is involved — everything is local.
 */
export function App({ projects }: AppProps = {}) {
  // Uploaded fonts are registered with FontFace as soon as the app starts, so the canvas,
  // Present mode and every exporter measure them from the first frame.
  useEffect(() => {
    void loadCustomFonts();
  }, []);

  useThemeEffect();
  return (
    <TooltipProvider>
      <ProjectsProvider services={projects}>
        <CloudSyncRuntime>
          <Routes />
        </CloudSyncRuntime>
      </ProjectsProvider>
    </TooltipProvider>
  );
}
