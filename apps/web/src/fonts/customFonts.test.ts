import { describe, expect, it } from 'vitest';

import { resolveFontFaces, resolveTtfFont } from './embed';
import {
  addCustomFont,
  customFontFormatFor,
  customFontsSnapshot,
  lookupCustomFont,
  normalizeFontFamily,
} from './customFonts';

const TINY_TTF = new Uint8Array(256).fill(42);

describe('custom font upload', () => {
  it('accepts font extensions and rejects anything else', () => {
    expect(customFontFormatFor('Fancy.ttf')).toBe('truetype');
    expect(customFontFormatFor('Fancy.OTF')).toBe('opentype');
    expect(customFontFormatFor('fancy.woff2')).toBe('woff2');
    expect(customFontFormatFor('fancy.woff')).toBe('woff');
    expect(customFontFormatFor('notes.txt')).toBeNull();
  });

  it('derives a readable family name from the file name', () => {
    expect(normalizeFontFamily('My_Fancy-Font.ttf')).toBe('My Fancy Font');
    expect(normalizeFontFamily('.ttf')).toBe('Uploaded font');
  });

  it('stores an uploaded face and finds it back for export embedding', async () => {
    const family = await addCustomFont({
      family: 'Test Uploaded',
      fileName: 'test-uploaded.ttf',
      bytes: TINY_TTF,
      weight: 400,
      style: 'normal',
    });
    expect(family).toBe('Test Uploaded');
    expect(customFontsSnapshot().fonts.map((font) => font.family)).toContain('Test Uploaded');

    // The export pipeline embeds the uploaded bytes without touching the bundled catalog.
    const faces = await resolveFontFaces([
      { family: 'Test Uploaded', weight: 400, style: 'normal' },
    ]);
    expect(faces).toHaveLength(1);
    expect(faces[0]?.family).toBe('Test Uploaded');
    expect(faces[0]?.format).toBe('truetype');
    expect(faces[0]?.data.length).toBeGreaterThan(0);

    // A TTF needs no conversion for the vector-text PDF.
    const ttf = await resolveTtfFont({
      fontFamily: 'Test Uploaded',
      fontWeight: 400,
      fontStyle: 'normal',
    });
    expect(ttf).toBe(TINY_TTF);

    // A weight the upload did not carry falls back to the nearest stored face.
    const near = await lookupCustomFont('Test Uploaded', 700, 'normal');
    expect(near?.weight).toBe(400);
  });
});
