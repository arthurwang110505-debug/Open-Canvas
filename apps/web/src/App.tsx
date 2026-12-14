import { Button, TooltipProvider } from '@opencanvas/ui';
import { LoaderCircle } from 'lucide-react';
import { Suspense, lazy, useEffect } from 'react';

import { loadCustomFonts } from './fonts/customFonts';
import { useThemeEffect } from './useAppTheme';
import { Dashboard } from './projects/Dashboard';
import type { ProjectsServices } from './projects/ProjectsContext';
import { ProjectsProvider } from './projects/ProjectsProvider';
import { navigate, useRoute } from './router';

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
        <Routes />
      </ProjectsProvider>
    </TooltipProvider>
  );
}
