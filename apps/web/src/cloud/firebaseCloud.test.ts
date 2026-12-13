import { describe, expect, it } from 'vitest';
import {
  clearFirebaseConfig,
  loadFirebaseConfig,
  saveFirebaseConfig,
  validateFirebaseConfig,
} from './firebaseConfig';
import { fromFirestoreRecord, mapAuthError, toFirestoreRecord } from './firebaseCloud';
import type { StoredProject } from '@opencanvas/storage';

const VALID_CONFIG = {
  apiKey: 'AIza-test',
  authDomain: 'demo.firebaseapp.com',
  projectId: 'demo',
  storageBucket: 'demo.appspot.com',
  messagingSenderId: '123',
  appId: '1:123:web:abc',
};

describe('validateFirebaseConfig', () => {
  it('accepts a complete config and trims fields', () => {
    const result = validateFirebaseConfig({ ...VALID_CONFIG, apiKey: '  AIza-test  ' });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.apiKey).toBe('AIza-test');
  });

  it('names the missing field', () => {
    const { projectId: _drop, ...incomplete } = VALID_CONFIG;
    const result = validateFirebaseConfig(incomplete);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('projectId');
  });

  it('rejects non-objects and empty strings', () => {
    expect(validateFirebaseConfig('nope').ok).toBe(false);
    expect(validateFirebaseConfig(null).ok).toBe(false);
    expect(validateFirebaseConfig({ ...VALID_CONFIG, appId: '   ' }).ok).toBe(false);
  });
});

describe('Firebase config storage', () => {
  it('round-trips through localStorage and clears', () => {
    const saved = validateFirebaseConfig(VALID_CONFIG);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saveFirebaseConfig(saved.value).ok).toBe(true);
    expect(loadFirebaseConfig()).toMatchObject(VALID_CONFIG);
    clearFirebaseConfig();
    expect(loadFirebaseConfig()).toBeNull();
  });

  it('returns null for corrupt stored JSON', () => {
    localStorage.setItem('opencanvas.firebase-config', '{not json');
    expect(loadFirebaseConfig()).toBeNull();
  });
});

describe('Firestore record mapping', () => {
  const record: StoredProject = {
    summary: {
      id: 'doc_a',
      name: 'Poster',
      createdAt: '2026-12-01T09:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      size: { width: 1080, height: 1080 },
      pageCount: 1,
      elementCount: 2,
    },
    document: '{"schemaVersion":13}',
  };

  it('round-trips a stored project', () => {
    expect(fromFirestoreRecord(toFirestoreRecord(record))).toEqual(record);
  });

  it('rejects malformed records instead of fabricating data', () => {
    expect(fromFirestoreRecord({ ...toFirestoreRecord(record), updatedAt: 42 })).toBeNull();
    expect(fromFirestoreRecord({ ...toFirestoreRecord(record), size: { width: 1 } })).toBeNull();
    expect(fromFirestoreRecord({})).toBeNull();
  });
});

describe('mapAuthError', () => {
  it('translates known Firebase auth codes to human messages', () => {
    const mapped = mapAuthError({ code: 'auth/invalid-credential' });
    expect(mapped.code).toBe('auth-failed');
    expect(mapped.message).toContain('email and password');
  });

  it('falls back to the underlying message', () => {
    expect(mapAuthError(new Error('boom')).message).toBe('boom');
    expect(mapAuthError('weird').message).toBe('weird');
  });
});
