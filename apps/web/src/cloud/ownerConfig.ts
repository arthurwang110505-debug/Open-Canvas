import type { FirebaseConfig } from './types';

const OWNER_ENV_KEYS: Readonly<Record<keyof FirebaseConfig, string>> = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  storageBucket: 'VITE_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'VITE_FIREBASE_APP_ID',
};

/**
 * The deployment's own Firebase project, inlined at build time from `VITE_FIREBASE_*` values
 * (set once in the host's environment settings). When present, end users only sign in — the
 * backend is the operator's business. When absent, the app falls back to the paste-your-own
 * config flow so development and self-hosting keep working. Firebase web configs are public
 * by design (they ship in the bundle either way); access is guarded by Auth + security rules.
 */
export function ownerFirebaseConfig(
  env: Record<string, unknown> = import.meta.env,
): FirebaseConfig | null {
  const read = (key: string): string | null => {
    const value = env[key];
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
  };
  const config = {
    apiKey: read(OWNER_ENV_KEYS.apiKey),
    authDomain: read(OWNER_ENV_KEYS.authDomain),
    projectId: read(OWNER_ENV_KEYS.projectId),
    storageBucket: read(OWNER_ENV_KEYS.storageBucket),
    messagingSenderId: read(OWNER_ENV_KEYS.messagingSenderId),
    appId: read(OWNER_ENV_KEYS.appId),
  };
  if (Object.values(config).some((value) => value === null)) return null;
  return config as FirebaseConfig;
}

/** Where the active Firebase config came from — affects copy and the "forget" action. */
export type ConfigSource = 'owner' | 'pasted' | null;

export function cloudSyncNote(source: ConfigSource): string {
  return source === 'owner'
    ? 'Signing in connects this browser to OpenCanvas cloud sync. Your designs stay on this device until you sync.'
    : 'Signing in connects this browser to your Firebase project for cloud sync. Your designs stay on this device until you sync.';
}
