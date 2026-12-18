import { Button } from '@opencanvas/ui';
import { ArrowLeft, CloudOff } from 'lucide-react';
import { useEffect } from 'react';

import type { Result } from '@opencanvas/document';
import { navigate } from '../router';
import { AuthForm, CLOUD_SYNC_SIGNIN_NOTE } from './AuthForm';
import { consumeLoginNext } from './loginReturn';
import { useCloudConnection } from './useCloudConnection';
import type { CloudError, CloudServices, FirebaseConfig } from './types';

interface LoginPageProps {
  /** Injectable for tests; defaults to the real lazy Firebase loader. */
  createServices?: (config: FirebaseConfig) => Promise<Result<CloudServices, CloudError>>;
}

/**
 * The sign-in page (`#/login`): the single place users authenticate. Google sign-in leads,
 * email/password follows. There is no configuration step — the deployment supplies the
 * cloud. Once signed in, the user lands on the account dashboard (`#/account`).
 */
export function LoginPage({ createServices }: LoginPageProps) {
  const cloud = useCloudConnection(createServices);

  useEffect(() => {
    if (cloud.phase !== 'signed-in') return;
    // Return to wherever the user came from ("Sign in to sync"); the default is their
    // designs, not an account page.
    const next = consumeLoginNext();
    if (next && next.startsWith('#/') && !next.startsWith('#/login')) {
      window.location.hash = next;
    } else {
      navigate({ name: 'dashboard' });
    }
  }, [cloud.phase]);

  return (
    <div className="grid min-h-full place-items-center bg-background p-6">
      <div className="w-full max-w-[420px] space-y-6 rounded-2xl border border-border bg-panel p-6 shadow-sm">
        <header className="space-y-2 text-center">
          <span
            aria-hidden="true"
            className="mx-auto grid size-11 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm"
          >
            <svg viewBox="0 0 32 32" className="size-6" fill="currentColor">
              <rect x="5" y="5" width="12" height="12" rx="3" />
              <circle cx="21" cy="21" r="7" opacity="0.85" />
            </svg>
          </span>
          <h1 className="text-xl font-semibold tracking-tight">Sign in to OpenCanvas</h1>
          <p className="text-sm text-muted-foreground">{CLOUD_SYNC_SIGNIN_NOTE}</p>
        </header>

        {cloud.error ? (
          <p
            role="alert"
            className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {cloud.error}
          </p>
        ) : null}

        {cloud.phase === 'starting' ? (
          <p className="text-sm text-muted-foreground">Connecting…</p>
        ) : null}

        {cloud.phase === 'unconfigured' ? (
          <div className="rounded-xl border border-border bg-muted/30 px-4 py-5 text-center">
            <span className="mx-auto grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
              <CloudOff className="size-5" aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-medium">Cloud sync is not available yet</p>
            <p className="mt-1.5 text-sm text-muted-foreground">
              This deployment has not connected a cloud. You can design, export and present
              without signing in.
            </p>
          </div>
        ) : null}

        {cloud.phase === 'signed-out' ? (
          <AuthForm
            busy={cloud.busy}
            onSignIn={cloud.signIn}
            onSignUp={cloud.signUp}
            onGoogle={cloud.signInWithGoogle}
          />
        ) : null}

        {cloud.phase === 'signed-in' ? (
          <div className="space-y-3 text-center">
            <p className="text-sm">
              Signed in as <span className="font-medium">{cloud.account ?? 'your account'}</span>
            </p>
            <Button className="w-full" onClick={() => navigate({ name: 'dashboard' })}>
              Continue to your designs
            </Button>
          </div>
        ) : null}

        <footer className="flex justify-center border-t border-border pt-4">
          <Button variant="ghost" onClick={() => navigate({ name: 'dashboard' })}>
            <ArrowLeft className="size-4" />
            Back to your designs
          </Button>
        </footer>
      </div>
    </div>
  );
}
