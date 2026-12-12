import { err, ok, type Result } from '@opencanvas/document';
import type { FirebaseConfig } from './types';

const STORAGE_KEY = 'opencanvas.firebase-config';

const FIELDS: readonly (keyof FirebaseConfig)[] = [
  'apiKey',
  'authDomain',
  'projectId',
  'storageBucket',
  'messagingSenderId',
  'appId',
];

/** Firebase ships its web config in the client bundle by design; the guard is shape, not secrecy. */
export function validateFirebaseConfig(value: unknown): Result<FirebaseConfig, string> {
  if (typeof value !== 'object' || value === null) {
    return err('Paste the Firebase web app config as JSON.');
  }
  const record = value as Record<string, unknown>;
  for (const field of FIELDS) {
    const item = record[field as string];
    if (typeof item !== 'string' || item.trim() === '') {
      return err(`The Firebase config is missing "${field}".`);
    }
  }
  return ok({
    apiKey: (record['apiKey'] as string).trim(),
    authDomain: (record['authDomain'] as string).trim(),
    projectId: (record['projectId'] as string).trim(),
    storageBucket: (record['storageBucket'] as string).trim(),
    messagingSenderId: (record['messagingSenderId'] as string).trim(),
    appId: (record['appId'] as string).trim(),
  });
}

function storageOf(storage?: Storage): Storage | undefined {
  return storage ?? (typeof localStorage === 'undefined' ? undefined : localStorage);
}

export function saveFirebaseConfig(
  config: FirebaseConfig,
  storage?: Storage,
): Result<void, string> {
  const target = storageOf(storage);
  if (!target) return err('This browser has no local storage to remember the config in.');
  target.setItem(STORAGE_KEY, JSON.stringify(config));
  return ok(undefined);
}

export function loadFirebaseConfig(storage?: Storage): FirebaseConfig | null {
  const target = storageOf(storage);
  const raw = target?.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = validateFirebaseConfig(JSON.parse(raw));
    return parsed.ok ? parsed.value : null;
  } catch {
    return null;
  }
}

export function clearFirebaseConfig(storage?: Storage): void {
  storageOf(storage)?.removeItem(STORAGE_KEY);
}
