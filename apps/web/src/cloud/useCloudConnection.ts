import { useCallback, useEffect, useRef, useState } from 'react';

import type { Result } from '@opencanvas/document';
import { createFirebaseCloudServices } from './firebaseCloud';
import { ownerFirebaseConfig } from './ownerConfig';
import {
  describeCloudError,
  type CloudAuth,
  type CloudError,
  type CloudServices,
  type CloudUser,
  type FirebaseConfig,
} from './types';

export type CloudPhase = 'idle' | 'starting' | 'unconfigured' | 'signed-out' | 'signed-in';

/**
 * One place for the connect → sign-in state machine, shared by every auth surface so they
 * behave identically. The Firebase config comes exclusively from the deployment's
 * `VITE_FIREBASE_*` environment variables — end users never configure anything. When the
 * deployment has no cloud, surfaces show an honest "not configured" state instead.
 * Auth state lives here (not in the app shell) because services are only created on demand:
 * the local-first bundle never pulls in Firebase until one of these surfaces opens.
 */
export interface CloudConnection {
  phase: CloudPhase;
  busy: boolean;
  error: string | null;
  account: string | null;
  services: CloudServices | null;
  signIn: (email: string, password: string) => void;
  signUp: (email: string, password: string) => void;
  signInWithGoogle: () => void;
  signOut: () => void;
}

export function useCloudConnection(
  createServices?: (config: FirebaseConfig) => Promise<Result<CloudServices, CloudError>>,
  options?: { enabled?: boolean },
): CloudConnection {
  const enabled = options?.enabled ?? true;
  const ownerConfig = ownerFirebaseConfig();

  const [phase, setPhase] = useState<CloudPhase>(() =>
    !enabled ? 'idle' : ownerConfig ? 'starting' : 'unconfigured',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [services, setServices] = useState<CloudServices | null>(null);
  const loadServices = createServices ?? createFirebaseCloudServices;
  const observeRef = useRef<(() => void) | null>(null);

  const connect = useCallback(
    async (config: FirebaseConfig) => {
      setBusy(true);
      setError(null);
      const result = await loadServices(config);
      setBusy(false);
      if (!result.ok) {
        setError(describeCloudError(result.error));
        return;
      }
      setServices(result.value);
      const user = result.value.auth.currentUser();
      setAccount(user?.email ?? null);
      setPhase(user ? 'signed-in' : 'signed-out');
      // Reflect sign-ins made through any other surface (or tab) of this app.
      observeRef.current?.();
      observeRef.current = result.value.auth.observe((next) => {
        setAccount(next?.email ?? null);
        setPhase(next ? 'signed-in' : 'signed-out');
      });
    },
    [loadServices],
  );

  useEffect(() => () => observeRef.current?.(), []);

  useEffect(() => {
    if (!enabled) return;
    // Deferred one tick so connection state updates land outside the effect body.
    void Promise.resolve().then(() => {
      if (!ownerConfig) {
        setPhase('unconfigured');
        return;
      }
      setPhase('starting');
      void connect(ownerConfig);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- env config is stable per build
  }, [connect, enabled]);

  const runAuth = async (
    action: (auth: CloudAuth) => Promise<Result<CloudUser, CloudError>>,
  ) => {
    if (!services) return;
    setBusy(true);
    setError(null);
    const result = await action(services.auth);
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setAccount(result.value.email ?? null);
    setPhase('signed-in');
  };

  const doSignOut = async () => {
    await services?.auth.signOut();
    setAccount(null);
    setPhase('signed-out');
  };

  return {
    phase,
    busy,
    error,
    account,
    services,
    signIn: (email, password) => void runAuth((auth) => auth.signIn(email, password)),
    signUp: (email, password) => void runAuth((auth) => auth.signUp(email, password)),
    signInWithGoogle: () => void runAuth((auth) => auth.signInWithGoogle()),
    signOut: () => void doSignOut(),
  };
}
