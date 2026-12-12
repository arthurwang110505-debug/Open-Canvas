import { describe, expect, it } from 'vitest';

import {
  FONT_CATEGORIES,
  FONT_FAMILIES,
  FONT_FAMILY_NAMES,
  findFontFamily,
  fontFacesFor,
  fontWeightsFor,
} from './catalog';

describe('the bundled font catalogue', () => {
  it('offers a wide, unique family list in every picker group', () => {
    expect(FONT_FAMILIES.length).toBeGreaterThanOrEqual(45);
    expect(new Set(FONT_FAMILY_NAMES).size).toBe(FONT_FAMILIES.length);
    const grouped = FONT_CATEGORIES.flatMap((group) => group.families.map((font) => font.family));
    expect(grouped).toHaveLength(FONT_FAMILIES.length);
    expect(new Set(grouped).size).toBe(FONT_FAMILIES.length);
    for (const label of ['Sans serif', 'Serif', 'Display', 'Mono', 'Handwriting'] as const) {
      expect(
        FONT_CATEGORIES.find((group) => group.label === label)?.families.length,
        label,
      ).toBeGreaterThan(0);
    }
  });

  it('gives every family at least one real face and a sane weight list', () => {
    for (const font of FONT_FAMILIES) {
      expect(font.faces.length, font.family).toBeGreaterThan(0);
      expect(font.weights.length, font.family).toBeGreaterThan(0);
      for (const face of font.faces) {
        expect(face.url, `${font.family} ${face.weight} ${face.style}`).toMatch(/\.woff2(\?|$)/);
        expect(face.weight, font.family).toMatch(/^\d{3,4}( \d{3,4})?$/);
        expect(['normal', 'italic']).toContain(face.style);
      }
      for (const weight of font.weights) {
        expect(weight, font.family).toBeGreaterThanOrEqual(100);
        expect(weight, font.family).toBeLessThanOrEqual(900);
      }
    }
  });

  it('resolves lookup helpers for the picker', () => {
    expect(findFontFamily('JetBrains Mono')?.category).toBe('Mono');
    expect(findFontFamily('Archivo Black')?.category).toBe('Display');
    expect(findFontFamily('Not A Font')).toBeUndefined();
    expect(fontWeightsFor('Archivo Black')).toEqual([400]);
    // An out-of-range current weight is kept rather than silently jumping.
    expect(fontWeightsFor('Archivo Black', 700)).toEqual([400, 700]);
    expect(fontFacesFor('Missing Family')).toEqual([]);
  });
});
