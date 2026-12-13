import { Button } from '@opencanvas/ui';
import { ArrowLeft, LogOut, Trash2 } from 'lucide-react';

import type { Result } from '@opencanvas/document';
import { navigate } from '../router';
import { AuthForm, FirebaseConfigForm } from './AuthForm';
import { cloudSyncNote } from './ownerConfig';
import { useCloudConnection } from './useCloudConnection';
import type { CloudError, CloudServices, FirebaseConfig } from './types';

interface LoginPageProps {
  /** Injectable for tests; defaults to the real lazy Firebase loader. */
  createServices?: (config: FirebaseConfig) => Promise<Result<CloudServices, CloudError>>;
}

/**
 * The sign-in page (`#/login`). Google sign-in leads, email/password follows, and the first
 * visit pastes the user's own Firebase web config. Everything about what signing in does and
 * does not affect is stated on the page — local designs never require an account.
 */
export function LoginPage({ createServices }: LoginPageProps) {
  const cloud = useCloudConnection(createServices);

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
          <h1 className="text-xl font-semibold tracking-tight">
            {cloud.phase === 'signed-in' ? 'Your account' : 'Sign in to OpenCanvas'}
          </h1>
          <p className="text-sm text-muted-foreground">{cloudSyncNote(cloud.configSource)}</p>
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

        {cloud.phase === 'config' ? (
          <FirebaseConfigForm busy={cloud.busy} connectFromText={cloud.connectFromText} />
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
          <div className="space-y-4">
            <p className="text-sm">
              Signed in as <span className="font-medium">{cloud.account ?? 'your account'}</span>
            </p>
            <Button className="w-full" onClick={() => navigate({ name: 'dashboard' })}>
              Continue to OpenCanvas
            </Button>
            <Button
              variant="outline"
              className="w-full"
              disabled={cloud.busy}
              onClick={cloud.signOut}
            >
              <LogOut className="size-4" />
              Sign out
            </Button>
            <Button
              variant="ghost"
              className="w-full"
              onClick={() => navigate({ name: 'account' })}
            >
              Account dashboard
            </Button>
          </div>
        ) : null}

        <footer className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <Button variant="ghost" onClick={() => navigate({ name: 'dashboard' })}>
            <ArrowLeft className="size-4" />
            Back to your designs
          </Button>
          {cloud.savedConfig ? (
            <Button variant="ghost" onClick={cloud.forgetConfig} disabled={cloud.busy}>
              <Trash2 className="size-4" />
              Forget config
            </Button>
          ) : null}
        </footer>
      </div>
    </div>
  );
}
