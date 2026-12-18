import { createBlankDocument, createRectElement, type DesignDocument } from '@opencanvas/document';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  AUTO_SNAPSHOT_MIN_INTERVAL_MS,
  deleteVersion,
  listVersions,
  MAX_AUTO_VERSIONS,
  MAX_SAFETY_VERSIONS,
  MAX_SAVED_VERSIONS,
  maybeAutoSnapshot,
  saveSafetyVersion,
  saveVersion,
} from './versions';

const fixedDate = new Date('2026-10-21T09:30:00.000Z');

function fixture(id = 'doc_versions'): DesignDocument {
  const document = createBlankDocument({ id, name: 'Versions', now: fixedDate });
  document.pages[0]?.elements.push(createRectElement({ id: 'r1', x: 10, y: 10 }));
  return document;
}

describe('saved versions', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('saves and lists versions newest first', () => {
    const document = fixture();
    const first = saveVersion(document, 'First');
    expect(first).not.toBeNull();
    const second = saveVersion(document, 'Second');
    expect(second).not.toBeNull();

    const listed = listVersions(document.id);
    expect(listed.map((version) => version.name)).toEqual(['Second', 'First']);
    expect(listed[0]?.document.pages[0]?.elements).toHaveLength(1);
  });

  it('keeps versions separate per design', () => {
    saveVersion(fixture('doc_a'), 'A');
    saveVersion(fixture('doc_b'), 'B');
    expect(listVersions('doc_a').map((version) => version.name)).toEqual(['A']);
    expect(listVersions('doc_b').map((version) => version.name)).toEqual(['B']);
  });

  it('rejects empty names and enforces the cap', () => {
    const document = fixture();
    expect(saveVersion(document, '   ')).toBeNull();
    for (let index = 0; index < MAX_SAVED_VERSIONS; index += 1) {
      expect(saveVersion(document, `v${index}`)).not.toBeNull();
    }
    expect(saveVersion(document, 'one too many')).toBeNull();
    expect(listVersions(document.id)).toHaveLength(MAX_SAVED_VERSIONS);
  });

  it('deletes a version by id', () => {
    const document = fixture();
    const saved = saveVersion(document, 'Keep me');
    if (!saved) throw new Error('expected a saved version');
    expect(deleteVersion(document.id, saved.id)).toBe(true);
    expect(listVersions(document.id)).toEqual([]);
    expect(deleteVersion(document.id, saved.id)).toBe(false);
  });

  it('drops corrupt entries and snapshots of other designs', () => {
    const document = fixture();
    const saved = saveVersion(document, 'Good');
    if (!saved) throw new Error('expected a saved version');
    const key = `opencanvas:versions:${document.id}`;
    const raw = JSON.parse(localStorage.getItem(key) ?? '[]') as unknown[];
    raw.push({ id: 'bad', name: 'Broken', createdAt: 'not-a-date', document: { nope: true } });
    raw.push({
      id: 'other',
      name: 'Other design',
      createdAt: new Date().toISOString(),
      document: fixture('doc_other'),
    });
    localStorage.setItem(key, JSON.stringify(raw));

    expect(listVersions(document.id).map((version) => version.name)).toEqual(['Good']);
  });
});

describe('auto snapshots', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('snapshots at most once per interval', () => {
    const document = fixture();
    const start = new Date('2026-10-21T09:00:00.000Z');
    expect(maybeAutoSnapshot(document, { now: start })).not.toBeNull();
    expect(maybeAutoSnapshot(document, { now: start })).toBeNull();
    const afterThrottle = new Date(start.getTime() + AUTO_SNAPSHOT_MIN_INTERVAL_MS + 1);
    expect(maybeAutoSnapshot(document, { now: afterThrottle })).not.toBeNull();
    const listed = listVersions(document.id);
    expect(listed).toHaveLength(2);
    expect(listed.every((version) => version.source === 'auto')).toBe(true);
    expect(listed[0]?.name).toBe('Auto-saved');
  });

  it('keeps only the newest auto snapshots and never touches named versions', () => {
    const document = fixture();
    saveVersion(document, 'Keep me');
    const start = new Date('2026-10-21T09:00:00.000Z');
    for (let index = 0; index < MAX_AUTO_VERSIONS + 4; index += 1) {
      const at = new Date(start.getTime() + index * AUTO_SNAPSHOT_MIN_INTERVAL_MS);
      maybeAutoSnapshot(document, { now: at });
    }
    const listed = listVersions(document.id);
    expect(listed.filter((version) => version.source === 'auto')).toHaveLength(MAX_AUTO_VERSIONS);
    expect(listed.some((version) => version.name === 'Keep me')).toBe(true);
  });
});

describe('restore-safety backups', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('is saved before a restore and survives the named-version cap', () => {
    const document = fixture();
    for (let index = 0; index < MAX_SAVED_VERSIONS; index += 1) {
      saveVersion(document, `Named ${index}`);
    }
    const backup = saveSafetyVersion(document, 'restoring "First"');
    expect(backup).not.toBeNull();
    expect(backup?.source).toBe('restore-safety');
    expect(backup?.name).toBe('Before restoring "First"');
    expect(listVersions(document.id)).toHaveLength(MAX_SAVED_VERSIONS + 1);
  });

  it('keeps only the newest safety backups', () => {
    const document = fixture();
    for (let index = 0; index < MAX_SAFETY_VERSIONS + 2; index += 1) {
      saveSafetyVersion(document, `restore ${index}`);
    }
    const listed = listVersions(document.id);
    expect(listed.filter((version) => version.source === 'restore-safety')).toHaveLength(
      MAX_SAFETY_VERSIONS,
    );
    expect(listed[0]?.name).toBe(`Before restore ${MAX_SAFETY_VERSIONS + 1}`);
  });

  it('reads legacy entries without a source as named versions', () => {
    const document = fixture();
    const saved = saveVersion(document, 'Legacy');
    if (!saved) throw new Error('expected a saved version');
    const key = `opencanvas:versions:${document.id}`;
    const raw = JSON.parse(localStorage.getItem(key) ?? '[]') as Record<string, unknown>[];
    delete raw[0]?.['source'];
    localStorage.setItem(key, JSON.stringify(raw));
    expect(listVersions(document.id)[0]?.source).toBe('manual');
  });
});
