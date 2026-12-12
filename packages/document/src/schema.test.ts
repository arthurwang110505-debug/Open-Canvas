import { describe, expect, it } from 'vitest';

import { CURRENT_SCHEMA_VERSION, DEFAULT_IMAGE_FILTERS, LIMITS } from './constants';
import {
  createBlankDocument,
  createEllipseElement,
  createFrameElement,
  createIconElement,
  createImageElement,
  createRectElement,
  createTextElement,
} from './factories';
import { linearFill, radialFill } from './fills';
import { DocumentSchema, ElementSchema, HexColorSchema } from './schema';
import {
  cloneDocument,
  cloneDocumentAs,
  duplicateName,
  parseDocument,
  serializeDocument,
  validateDocument,
} from './serialization';

const fixedDate = new Date('2026-01-02T03:04:05.000Z');

function documentWithElements() {
  const doc = createBlankDocument({ id: 'doc_1', name: 'Fixture', now: fixedDate });
  const page = doc.pages[0];
  if (!page) throw new Error('fixture page missing');
  page.elements.push(
    createRectElement({ id: 'rect_1', x: 10, y: 20, width: 100, height: 50 }),
    createEllipseElement({ id: 'ellipse_1', x: 30, y: 40 }),
    createTextElement({ id: 'text_1', text: 'Hello', x: 0, y: 0 }),
  );
  return doc;
}

describe('HexColorSchema', () => {
  it.each(['#000000', '#FFFFFF', '#1a2B3c', '#1a2b3cff'])('accepts %s', (color) => {
    expect(HexColorSchema.safeParse(color).success).toBe(true);
  });

  it.each(['red', '#fff', '#12345', '1a2b3c', '#1a2b3cf', 'rgb(0,0,0)'])('rejects %s', (color) => {
    expect(HexColorSchema.safeParse(color).success).toBe(false);
  });
});

describe('gradient fills', () => {
  const rect = () => ({
    ...createRectElement({ id: 'r1', width: 200, height: 100 }),
    fill: {
      type: 'linear' as const,
      stops: [
        { offset: 0, color: '#0f172a' },
        { offset: 1, color: '#38bdf8' },
      ],
    },
  });

  it('accepts a linear gradient and defaults its angle', () => {
    const parsed = ElementSchema.parse(rect());
    expect(parsed).toMatchObject({ fill: { type: 'linear', angle: 180 } });
  });

  it('accepts a radial gradient and keeps the stops in order', () => {
    const parsed = ElementSchema.parse({
      ...rect(),
      fill: {
        type: 'radial',
        stops: [
          { offset: 0.2, color: '#fef3c7' },
          { offset: 0.8, color: '#b45309' },
        ],
      },
    });
    if (parsed.type !== 'rect' || parsed.fill.type !== 'radial') throw new Error('wrong shape');
    expect(parsed.fill.stops.map((stop) => stop.offset)).toEqual([0.2, 0.8]);
  });

  it('rejects gradients that would render differently in SVG and on the canvas', () => {
    // SVG clamps decreasing offsets; the canvas does not. Refuse the document instead.
    expect(
      ElementSchema.safeParse({
        ...rect(),
        fill: {
          type: 'linear',
          stops: [
            { offset: 0.8, color: '#000000' },
            { offset: 0.2, color: '#ffffff' },
          ],
        },
      }).success,
    ).toBe(false);

    // One stop is not a gradient; nine is a mess nobody can edit by hand.
    expect(
      ElementSchema.safeParse({
        ...rect(),
        fill: { type: 'linear', stops: [{ offset: 0, color: '#000000' }] },
      }).success,
    ).toBe(false);

    expect(
      ElementSchema.safeParse({
        ...rect(),
        fill: {
          type: 'linear',
          angle: 400,
          stops: [
            { offset: 0, color: '#000000' },
            { offset: 1, color: '#ffffff' },
          ],
        },
      }).success,
    ).toBe(false);
  });

  it('validates gradient page backgrounds with the same schema', () => {
    const doc = createBlankDocument({ id: 'doc_grad', now: fixedDate });
    const page = doc.pages[0];
    if (!page) throw new Error('fixture page missing');
    page.background = {
      type: 'linear',
      angle: 135,
      stops: [
        { offset: 0, color: '#fdf2f8' },
        { offset: 1, color: '#c7d2fe' },
      ],
    };
    const result = validateDocument(doc);
    expect(result.ok, result.ok ? '' : result.error.message).toBe(true);
  });
});

describe('ElementSchema', () => {
  it('applies defaults for optional styling properties', () => {
    const parsed = ElementSchema.parse({
      type: 'rect',
      id: 'r1',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      fill: { type: 'solid', color: '#ff0000' },
    });
    expect(parsed).toMatchObject({
      rotation: 0,
      opacity: 1,
      locked: false,
      visible: true,
      cornerRadius: 0,
    });
  });

  it('accepts an empty frame and applies its defaults', () => {
    const frame = createFrameElement({ id: 'f1' });
    const parsed = ElementSchema.parse({ ...frame, shape: undefined });
    expect(parsed).toMatchObject({
      type: 'frame',
      shape: 'rect',
      cornerRadius: 0,
      fit: 'cover',
      fill: { type: 'solid', color: '#e5e7eb' },
    });
    // A frame with no photo is a placeholder, not an invalid element.
    expect(parsed).not.toHaveProperty('assetId');
    expect(ElementSchema.safeParse({ ...frame, shape: 'star' }).success).toBe(false);
  });

  it('rejects unknown element types', () => {
    const result = ElementSchema.safeParse({
      type: 'video',
      id: 'v1',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
    });
    expect(result.success).toBe(false);
  });

  it('rejects out-of-range values', () => {
    const base = createRectElement({ id: 'r1' });
    expect(ElementSchema.safeParse({ ...base, opacity: 1.5 }).success).toBe(false);
    expect(ElementSchema.safeParse({ ...base, width: 0 }).success).toBe(false);
    expect(ElementSchema.safeParse({ ...base, x: Number.POSITIVE_INFINITY }).success).toBe(false);
    expect(ElementSchema.safeParse({ ...base, x: Number.NaN }).success).toBe(false);
    expect(ElementSchema.safeParse({ ...base, id: 'has spaces' }).success).toBe(false);
  });

  it('accepts an icon and applies its defaults', () => {
    const parsed = ElementSchema.parse({
      type: 'icon',
      id: 'i1',
      x: 0,
      y: 0,
      width: 96,
      height: 96,
      iconId: 'arrow-right',
    });
    expect(parsed).toMatchObject({ color: '#111827', strokeWidth: 2 });
  });

  it('rejects an icon id that could not be looked up', () => {
    const icon = createIconElement({ id: 'i1', iconId: 'heart' });
    expect(ElementSchema.safeParse(icon).success).toBe(true);
    for (const iconId of ['', 'Heart', 'heart ', '../heart', 'x'.repeat(65)]) {
      expect(ElementSchema.safeParse({ ...icon, iconId }).success).toBe(false);
    }
    expect(ElementSchema.safeParse({ ...icon, strokeWidth: 0 }).success).toBe(false);
    expect(ElementSchema.safeParse({ ...icon, strokeWidth: 12 }).success).toBe(false);
  });

  it('validates typography constraints', () => {
    const text = createTextElement({ id: 't1' });
    expect(ElementSchema.safeParse(text).success).toBe(true);
    expect(ElementSchema.safeParse({ ...text, fontWeight: 450 }).success).toBe(false);
    expect(ElementSchema.safeParse({ ...text, fontSize: 0 }).success).toBe(false);
    expect(ElementSchema.safeParse({ ...text, textAlign: 'middle' }).success).toBe(false);
    expect(
      ElementSchema.safeParse({ ...text, text: 'x'.repeat(LIMITS.maxTextLength + 1) }).success,
    ).toBe(false);
  });
});

describe('DocumentSchema', () => {
  it('accepts documents produced by the factories', () => {
    const result = DocumentSchema.safeParse(documentWithElements());
    expect(result.success).toBe(true);
  });

  it('requires at least one page', () => {
    const doc = { ...createBlankDocument({ now: fixedDate }), pages: [] };
    expect(DocumentSchema.safeParse(doc).success).toBe(false);
  });

  it('rejects duplicate element ids across pages', () => {
    const doc = documentWithElements();
    const first = doc.pages[0];
    if (!first) throw new Error('missing page');
    doc.pages.push({ ...first, id: 'page_2', elements: [createRectElement({ id: 'rect_1' })] });
    const result = validateDocument(doc);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('invalid-document');
      expect(result.error.issues?.some((issue) => issue.message.includes('rect_1'))).toBe(true);
    }
  });

  it('rejects canvases larger than the supported maximum', () => {
    const doc = createBlankDocument({ now: fixedDate, width: LIMITS.maxCanvasDimension + 1 });
    expect(DocumentSchema.safeParse(doc).success).toBe(false);
  });

  it('rejects documents with too many elements on a page', () => {
    const doc = createBlankDocument({ now: fixedDate });
    const page = doc.pages[0];
    if (!page) throw new Error('missing page');
    for (let i = 0; i <= LIMITS.maxElementsPerPage; i += 1) {
      page.elements.push(createRectElement({ id: `r${i}` }));
    }
    expect(DocumentSchema.safeParse(doc).success).toBe(false);
  });
});

describe('serialization', () => {
  it('round-trips through JSON without losing supported content', () => {
    const doc = documentWithElements();
    const json = serializeDocument(doc, { pretty: true });
    const parsed = parseDocument(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.document).toEqual(doc);
      expect(parsed.value.sourceVersion).toBe(CURRENT_SCHEMA_VERSION);
      expect(parsed.value.migrated).toBe(false);
    }
  });

  it('rejects invalid JSON safely', () => {
    const result = parseDocument('{ not json');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('invalid-json');
  });

  it('rejects non-object payloads', () => {
    for (const payload of [null, 42, 'text', [], true]) {
      const result = parseDocument(JSON.stringify(payload));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe('invalid-structure');
    }
  });

  it('rejects documents without a schema version', () => {
    const { schemaVersion: _omitted, ...rest } = documentWithElements();
    const result = parseDocument(rest);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('invalid-structure');
  });

  it('rejects documents from a newer schema version', () => {
    const doc = { ...documentWithElements(), schemaVersion: CURRENT_SCHEMA_VERSION + 1 };
    const result = parseDocument(doc);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('unsupported-version');
      expect(result.error.message).toContain('newer');
    }
  });

  it('reports a readable path for structural errors', () => {
    const doc = documentWithElements();
    const page = doc.pages[0];
    const rect = page?.elements[0];
    if (rect?.type !== 'rect') throw new Error('fixture mismatch');
    rect.fill = { type: 'solid', color: 'blue' };
    const result = parseDocument(doc);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('invalid-document');
      expect(result.error.issues?.[0]?.path).toBe('pages.0.elements.0.fill.color');
    }
  });

  it('strips unknown properties instead of keeping arbitrary data', () => {
    const doc = documentWithElements() as Record<string, unknown>;
    doc['__proto_payload'] = { evil: true };
    const result = parseDocument(doc);
    expect(result.ok).toBe(true);
    if (result.ok) expect('__proto_payload' in result.value.document).toBe(false);
  });

  it('clones documents deeply', () => {
    const doc = documentWithElements();
    const copy = cloneDocument(doc);
    expect(copy).toEqual(doc);
    expect(copy).not.toBe(doc);
    expect(copy.pages[0]).not.toBe(doc.pages[0]);
  });
});

describe('cloneDocumentAs', () => {
  it('copies a document under a new identity without sharing state', () => {
    const now = new Date('2026-03-04T05:06:07.000Z');
    const doc = createBlankDocument({ id: 'doc_src', name: 'Poster' });
    doc.pages[0]?.elements.push(createRectElement({ id: 'r1' }));
    const copy = cloneDocumentAs(doc, { id: 'doc_copy', now });
    expect(copy.id).toBe('doc_copy');
    expect(copy.name).toBe('Poster copy');
    expect(copy.metadata.createdAt).toBe(now.toISOString());
    expect(copy.metadata.updatedAt).toBe(now.toISOString());
    expect(copy.pages[0]?.elements[0]?.id).toBe('r1');
    copy.pages[0]?.elements.push(createRectElement({ id: 'r2' }));
    expect(doc.pages[0]?.elements).toHaveLength(1);
    expect(validateDocument(copy).ok).toBe(true);
  });

  it('keeps duplicate names within the length limit', () => {
    const long = 'x'.repeat(LIMITS.maxNameLength);
    expect(duplicateName(long)).toHaveLength(LIMITS.maxNameLength);
    expect(duplicateName(long).endsWith(' copy')).toBe(true);
    expect(duplicateName('Flyer')).toBe('Flyer copy');
  });
});

describe('fill helpers', () => {
  it('spaces stops evenly and keeps the ends exact', () => {
    const fill = linearFill(90, ['#000000', '#808080', '#ffffff']);
    expect(fill.stops).toEqual([
      { offset: 0, color: '#000000' },
      { offset: 0.5, color: '#808080' },
      { offset: 1, color: '#ffffff' },
    ]);
    expect(ElementSchema.safeParse({ ...createRectElement({ id: 'r1' }), fill }).success).toBe(
      true,
    );
  });

  it('refuses a one-colour gradient', () => {
    expect(() => linearFill(180, ['#000000'])).toThrow(/two colours/);
    expect(() => radialFill([])).toThrow(/two colours/);
  });
});

describe('schema v13 additions', () => {
  it('accepts http, https and mailto links and rejects other schemes', () => {
    const base = createRectElement({ id: 'r1' });
    for (const link of ['https://example.com', 'http://example.com/a?b=c', 'mailto:a@b.co']) {
      expect(ElementSchema.safeParse({ ...base, link }).success).toBe(true);
    }
    for (const link of ['javascript:alert(1)', 'ftp://example.com', '/relative', 'example.com']) {
      expect(ElementSchema.safeParse({ ...base, link }).success).toBe(false);
    }
  });

  it('keeps text color and accepts an optional gradient fill', () => {
    const text = createTextElement({ id: 't1', text: 'Hi', color: '#112233' });
    const parsed = ElementSchema.parse({
      ...text,
      gradientFill: {
        type: 'linear',
        stops: [
          { offset: 0, color: '#0f172a' },
          { offset: 1, color: '#38bdf8' },
        ],
      },
    });
    expect(parsed.type).toBe('text');
    if (parsed.type === 'text') {
      expect(parsed.color).toBe('#112233');
      expect(parsed.gradientFill?.type).toBe('linear');
    }
    // Without the optional field the text is exactly the same as in schema v12.
    const plain = ElementSchema.parse(text);
    if (plain.type === 'text') expect(plain.gradientFill).toBeUndefined();
  });

  it('defaults the extended image filters to neutral and validates ranges', () => {
    const image = createImageElement({ id: 'i1', assetId: 'a1' });
    const parsed = ElementSchema.parse(image);
    if (parsed.type === 'image') {
      expect(parsed.filters).toEqual(DEFAULT_IMAGE_FILTERS);
    }
    expect(
      ElementSchema.safeParse({
        ...image,
        filters: { ...DEFAULT_IMAGE_FILTERS, grayscale: 50, sepia: 25, hueRotate: 90 },
      }).success,
    ).toBe(true);
    expect(
      ElementSchema.safeParse({
        ...image,
        filters: { ...DEFAULT_IMAGE_FILTERS, grayscale: 101 },
      }).success,
    ).toBe(false);
  });

  it('accepts page notes, duration and transition, and rejects bad values', () => {
    const doc = createBlankDocument({ id: 'doc_1', name: 'Fixture', now: fixedDate });
    const page = { ...doc.pages[0], notes: 'Say hello', duration: 4, transition: 'fade' };
    const parsed = DocumentSchema.safeParse({ ...doc, pages: [page] });
    expect(parsed.success).toBe(true);
    expect(
      DocumentSchema.safeParse({ ...doc, pages: [{ ...page, transition: 'bounce' }] }).success,
    ).toBe(false);
    expect(
      DocumentSchema.safeParse({ ...doc, pages: [{ ...page, duration: 0.1 }] }).success,
    ).toBe(false);
  });
});
