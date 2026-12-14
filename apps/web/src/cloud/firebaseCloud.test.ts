import { describe, expect, it } from 'vitest';
import { fromFirestoreRecord, mapAuthError, toFirestoreRecord } from './firebaseCloud';
import type { StoredProject } from '@opencanvas/storage';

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
