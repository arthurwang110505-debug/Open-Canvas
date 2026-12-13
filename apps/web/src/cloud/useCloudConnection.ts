import { useCallback, useEffect, useState } from 'react';

import type { Result } from '@opencanvas/document';
import {
  clearFirebaseConfig,
  loadFirebaseConfig,
  saveFirebaseConfig,
  validateFirebaseConfig,
} from './firebaseConfig';
import { createFirebaseCloudServices } from './firebaseCloud';
import { ownerFirebaseConfig, type ConfigSource } from './ownerConfig';
import {
  describeCloudError,
  type CloudAuth,
  type CloudError,
  type CloudServices,
  type CloudUser,
  type FirebaseConfig,
} from './types';

export type CloudPhase = 'starting' | 'config' | 'signed-out' | 'signed-in';

/**
 * One place for the config → connect → sign-in state machine, shared by the login page and
 * the cloud sync dialog so both surfaces behave identically. Auth state lives here (not in the
 * app shell) because services are only created on demand: the local-first bundle never pulls
 * in Firebase until the user opens one of these surfaces with a saved config.
 */
export interface CloudConnection {
  phase: CloudPhase;
  busy: boolean;
  error: string | null;
  account: string | null;
  savedConfig: FirebaseConfig | null;
  /** Where the active config came from: the deployment's env, a pasted one, or none yet. */
  configSource: ConfigSource;
  services: CloudServices | null;
  /** Parses, validates and saves the pasted config, then connects. Returns false when invalid. */
  connectFromText: (text: string) => boolean;
  signIn: (email: string, password: string) => void;
  signUp: (email: string, password: string) => void;
  signInWithGoogle: () => void;
  signOut: () => void;
  forgetConfig: () => void;
}

export function useCloudConnection(
  createServices?: (config: FirebaseConfig) => Promise<Result<CloudServices, CloudError>>,
): CloudConnection {
  /** The deployment's own config wins; the pasted one is the dev/self-host fallback. */
  const resolveStartupConfig = (): { config: FirebaseConfig; source: ConfigSource } | null => {
    const owner = ownerFirebaseConfig();
    if (owner) return { config: owner, source: 'owner' };
    const pasted = loadFirebaseConfig();
    return pasted ? { config: pasted, source: 'pasted' } : null;
  };

  const [phase, setPhase] = useState<CloudPhase>(() =>
    resolveStartupConfig() ? 'starting' : 'config',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [savedConfig, setSavedConfig] = useState<FirebaseConfig | null>(null);
  const [configSource, setConfigSource] = useState<ConfigSource>(null);
  const [services, setServices] = useState<CloudServices | null>(null);
  const loadServices = createServices ?? createFirebaseCloudServices;

  const connect = useCallback(
    async (config: FirebaseConfig, source: ConfigSource) => {
      setBusy(true);
      setError(null);
      setSavedConfig(config);
      setConfigSource(source);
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
    },
    [loadServices],
  );

  useEffect(() => {
    const startup = resolveStartupConfig();
    if (startup) {
      // Deferred one tick so connection state updates land outside the effect body.
      void Promise.resolve().then(() => connect(startup.config, startup.source));
    }
  }, [connect]);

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
  const connectFromText = useCallback(
    (text: string): boolean => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        setError('That is not valid JSON. Paste the config object from the Firebase console.');
        return false;
      }
      const validated = validateFirebaseConfig(parsed);
      if (!validated.ok) {
        setError(validated.error);
        return false;
      }
      saveFirebaseConfig(validated.value);
      void connect(validated.value, 'pasted');
      return true;
    },
    [connect],
  );

  const doSignOut = async () => {
    await services?.auth.signOut();
    setAccount(null);
    setPhase('signed-out');
  };

  const forgetConfig = () => {
    clearFirebaseConfig();
    setServices(null);
    setSavedConfig(null);
    setError(null);
    const owner = ownerFirebaseConfig();
    if (owner) {
      // A deployment-supplied config cannot be forgotten; fall back to it.
      setPhase('starting');
      void connect(owner, 'owner');
      return;
    }
    setConfigSource(null);
    setPhase('config');
  };

  return {
    phase,
    busy,
    error,
    account,
    savedConfig,
    configSource,
    services,
    connectFromText,
    signIn: (email, password) => void runAuth((auth) => auth.signIn(email, password)),
    signUp: (email, password) => void runAuth((auth) => auth.signUp(email, password)),
    signInWithGoogle: () => void runAuth((auth) => auth.signInWithGoogle()),
    signOut: () => void doSignOut(),
    forgetConfig,
  };
}
