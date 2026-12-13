import { describe, expect, it } from 'vitest';

import { cloudSyncNote, ownerFirebaseConfig } from './ownerConfig';

const FULL_ENV = {
  VITE_FIREBASE_API_KEY: ' AIza-test ',
  VITE_FIREBASE_AUTH_DOMAIN: 'demo.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'demo',
  VITE_FIREBASE_STORAGE_BUCKET: 'demo.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
};

describe('ownerFirebaseConfig', () => {
  it('assembles and trims a complete VITE_FIREBASE_* set', () => {
    expect(ownerFirebaseConfig(FULL_ENV)).toEqual({
      apiKey: 'AIza-test',
      authDomain: 'demo.firebaseapp.com',
      projectId: 'demo',
      storageBucket: 'demo.appspot.com',
      messagingSenderId: '123',
      appId: '1:123:web:abc',
    });
  });

  it('returns null when any field is missing, blank or non-string', () => {
    for (const key of Object.keys(FULL_ENV)) {
      const partial: Record<string, unknown> = { ...FULL_ENV };
      partial[key] = '   ';
      expect(ownerFirebaseConfig(partial)).toBeNull();
      delete partial[key];
      expect(ownerFirebaseConfig(partial)).toBeNull();
    }
    expect(ownerFirebaseConfig({})).toBeNull();
    expect(ownerFirebaseConfig({ ...FULL_ENV, VITE_FIREBASE_APP_ID: 42 })).toBeNull();
  });
});

describe('cloudSyncNote', () => {
  it('names the right backend for the config source', () => {
    expect(cloudSyncNote('owner')).toContain('OpenCanvas cloud sync');
    expect(cloudSyncNote('owner')).not.toContain('your Firebase project');
    expect(cloudSyncNote('pasted')).toContain('your Firebase project');
    expect(cloudSyncNote(null)).toContain('your Firebase project');
  });
});
